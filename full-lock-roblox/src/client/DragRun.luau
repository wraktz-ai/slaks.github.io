--!nonstrict
--!native
-- A drag race: burnout, staging, the light tree, the run down the strip and the braking area.
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Util = require(Shared.Util)
local Physics = require(Shared.Physics)
local Drag = require(Shared.Drag)
local Drive = require(script.Parent.Drive)
local Snd = require(script.Parent.Snd)
local S = require(script.Parent.MeshKit).S
local clamp, damp, lerp, smooth = Util.clamp, Util.damp, Util.lerp, Util.smooth
local abs, max, min, floor, sqrt, sin, cos = math.abs, math.max, math.min, math.floor, math.sqrt, math.sin, math.cos
local DT, HEAT = Physics.DT, Drag.HEAT

local LANE, BOX = 3.6, -13.6 -- lane centres either side of the middle line, and where the rear tyres stand for the burnout
local DragRun = setmetatable({ SOLO = { 1.09, 1.045, 1.015 } }, { __index = Drive }) -- bronze, silver and gold as shares of a perfect run
DragRun.__index = DragRun

function DragRun.new(app, cfg)
	local self = Drive.new(app, cfg, DragRun)
	self.laps, self.drift, self.dist, self.pro = 0, false, cfg.dist or 402.34, cfg.pro == true
	return self
end
function DragRun:lines()
	self.line = nil
end
-- Works out the perfect run for this car, and how strong the other car has to be to meet its target time.
function DragRun:prepare()
	local me, cfg, D = self.me, self.cfg, self.dist
	self.best, self.lp = Drag.shiftPoints(me.car.d), Drag.launchPoint(me.car.d)
	self.ideal = Drag.run(me.def, self.std, D).et
	if #self.others == 0 then
		cfg.times = {}
		for i, k in DragRun.SOLO do
			cfg.times[i] = floor(self.ideal * k * 1000 + 0.5) / 1000
		end
	end
	self.wide = ({ [0] = 1, [0.5] = 1.2, [1] = 1.45 })[self.app.opt.assist] or 1
	for _, o in self.others do
		local slack = 1 - o.skill
		o.lq, o.miss = -0.12 * slack, -0.07 * slack
		local want, a, b = cfg.par or self.ideal * (cfg.edge or 1.02), 0.35, 3
		for _ = 1, 11 do
			local m = sqrt(a * b)
			local et = Drag.run(o.def, o.setup, D, { pw = m, lq = o.lq, miss = function()
				return o.miss
			end }).et
			if et > want then
				a = m
			else
				b = m
			end
			task.wait()
		end
		o.pw = sqrt(a * b)
	end
	self.ready = true
end
function DragRun:reset()
	if not self.ready then
		self:prepare()
	end
	local me, T, again = self.me, self.track, self.warm ~= nil
	self.T, self.clock, self.acc, self.over, self.cd, self.state, self.auto, self.told, self.result, self.kick, self.orb, self.orbY = 0, 0, 0, 0, 9, "count", nil, false, nil, 0, 0, 0
	self.taps, self.wait_, self.tree, self.green, self.beat, self.perfect, self.shot, self.cut, self.held = 0, nil, nil, nil, nil, 0, if again then "line" else "box", true, false
	self.lamps = table.create(14, false)
	local function up(e, lane: number)
		local c = e.car
		local L = { e = e, c = c, lane = lane, z0 = -e.def.WB / 2, ph = if again then "line" else "box", t = 0, idle = 0, spin = 0, heat = if again then max(self.warm, 88) else HEAT.cold, rv = c.d.idle / c.d.red, at = {}, foul = false, v = 0, burn = { 0.35 + math.random() * 0.5, 2.3 + math.random() * 0.8 }, lim = 0 }
		e.L = L
		c:reset(lane, if again then L.z0 else BOX + e.def.WB / 2, 0)
		c.opt.auto, c.opt.tcs, c.opt.abs, c.opt.assist = false, true, true, 0
		c.strip = Drag.flag()
		e.q = T:locate(c.x, c.z, {}, true)
		e.fx:clear()
		e.prog, e.done = 0, 0
		return L
	end
	self.lanes = { up(me, LANE) }
	local ez = self.cfg.ease or 0
	for _, o in self.others do
		table.insert(self.lanes, up(o, -LANE))
		local s = max(0.05, o.skill - 0.06 * ez)
		local function r()
			return math.random() - 0.5
		end
		o.car.strip.pw = o.pw * (1 - 0.03 * ez)
		o.pilot = Drag.Pilot.new(o.car, { lq = o.lq + r() * 0.05, miss = function()
			return o.miss + r() * 0.05
		end })
		o.wantRt = max(0.02, lerp(0.42, 0.09, s) + r() * lerp(0.16, 0.05, s))
	end
	if self.world.setTree then
		self.world:setTree(self.lamps)
		self.world:setBoards(self.dist, {})
	end
	self.hud:clear()
	self:hint()
end
-- What to do next, for the first few runs.
function DragRun:hint()
	local app, L, hud = self.app, self.me.L, self.hud
	if not L then
		return
	end
	local touch, own = app.input.touch, app.opt.autogas
	local gas, tap = if touch then "GAS" else "W", if touch then "SHIFT" else "E or Space"
	local t = ""
	if (app.profile().seen.drag or 0) < 3 then
		if L.ph == "box" then
			t = `Hold {gas} to warm the tyres. Let go in the green.`
		elseif L.ph == "line" then
			t = if self.tree then `Tap {tap} when the light goes green.` elseif own then `The revs hold themselves. Tap {tap} on green.` else `Hold {gas} to bring the needle into the green, and keep it there.`
		elseif L.ph == "run" and L.c.gear == 0 then
			t = `Tap {tap} each time the needle reaches the green.`
		end
	end
	hud:say(t, if t ~= "" then 30 else 0.01)
end
function DragRun:tap()
	if self.state ~= "done" and not self.held then
		self.taps += 1
	end
end
function DragRun:recover() end

-- ---------- one step of one lane ----------
function DragRun:tick()
	self.clock += DT
	local tap = self.taps > 0
	if tap then
		self.taps -= 1
	end
	for _, L in self.lanes do
		local c = L.c
		c.px, c.pz, c.ppsi = c.x, c.z, c.psi
		L.t += DT
		local me = L.e == self.me
		self[L.ph](self, L, me, me and tap, DT)
		self.track:locate(c.x, c.z, L.e.q)
		c.off, c.hit = false, 0
		L.e.prog = c.z - L.z0
	end
	self:lights()
	if self.state == "run" then
		self.T += DT
	end
end
-- Tyres spinning in the water box with the front brakes locked.
function DragRun:box(L, me: boolean, tap: boolean, dt: number)
	local c, auto = L.c, self.app.opt.autogas
	local d = c.d
	local on
	if me then
		on = if auto then L.t > 0.6 and L.heat < 94 else self.inp.gas > 0.5
	else
		on = L.t > L.burn[1] and L.t < L.burn[2]
	end
	L.spin = clamp(L.spin + (if on then 3.4 else -2.8) * dt, 0, 1)
	if on then
		L.used, L.idle = true, 0
	else
		L.idle += dt
	end
	L.heat = min(HEAT.max, L.heat + (L.spin * 30 - (if L.heat > 40 then 2 else 0)) * dt)
	if not me then
		L.heat = min(L.heat, 96)
	end
	c.inp.gas, c.inp.brake = if on then 1 else 0, if on then 0.6 else 0.2
	c.wr, c.slipR, c.slipF, c.vx = 17 * L.spin, 14 * L.spin, if d.awdF > 0 then 9 * L.spin else 0, 0.3 * L.spin
	c.z += c.vx * dt
	c.angR += c.wr / c.def.tyre.rR * dt
	c.angF += (c.vx + (if d.awdF > 0 then c.wr else 0)) / c.def.tyre.rF * dt
	c.rpm = damp(c.rpm, lerp(d.idle, d.red * (0.84 + sin(L.t * 23) * 0.02), L.spin), 9, dt)
	c.boost = damp(c.boost, L.spin, 2, dt)
	c.pitch = damp(c.pitch, 0.012 * L.spin + sin(L.t * 31) * 0.0016 * L.spin, 12, dt)
	c.roll = sin(L.t * 17) * 0.004 * L.spin
	if tap or (L.used and L.idle > 0.4) or (not L.used and L.t > 9) or L.heat >= HEAT.max then
		L.ph, L.t = "roll", 0
		if me then
			local h = L.heat
			self.warm, self.shot, self.cut = h, "line", true
			if L.used then
				self.hud:pop(if h < 60 then "COLD TYRES" elseif h < HEAT.lo then "WARM TYRES" elseif h <= HEAT.hi then "TYRES READY" else "OVERHEATED", 0, if h < 60 or h > HEAT.hi + 8 then "bad" elseif h >= HEAT.lo then "gold" else "")
			end
			self:hint()
		end
	end
end
-- Creeps up to the beams.
function DragRun:roll(L, me: boolean, _: boolean, dt: number)
	local c = L.c
	local left = L.z0 - c.z
	local v = min(6.6, sqrt(max(0, left - 0.02) * 5.2) + 0.12)
	c.inp.gas, c.inp.brake = if left > 6 then 0.3 else 0, if left < 3.5 then 0.4 else 0
	c.vx = damp(c.vx, v, 5, dt)
	c.z += min(left, c.vx * dt)
	c.wr, c.wf, c.slipR, c.slipF = c.vx, c.vx, damp(c.slipR, 0, 6, dt), 0
	c.angF += c.vx / c.def.tyre.rF * dt
	c.angR += c.vx / c.def.tyre.rR * dt
	c.rpm, c.boost = damp(c.rpm, c.d.idle * 1.15 + c.vx * 130, 5, dt), damp(c.boost, 0, 4, dt)
	c.pitch, c.roll = damp(c.pitch, if left < 2 then 0.006 else -0.004, 5, dt), damp(c.roll, 0, 6, dt)
	if L.heat > 70 then
		L.heat -= dt * 0.8
	end
	if left < 0.012 then
		L.ph, L.t, c.vx, c.wr, c.wf = "line", 0, 0, 0, 0
		L.rv = c.rpm / c.d.red
		if me then
			self:hint()
		end
	end
end
-- Waiting on the beams with the clutch in.
function DragRun:line(L, me: boolean, tap: boolean, dt: number)
	local c, opt = L.c, self.app.opt
	local idle, best = c.d.idle / c.d.red, if me then self.lp else Drag.launchPoint(c.d)
	local gas
	if me and not opt.autogas then
		gas = self.inp.gas > 0.5
	else
		gas = L.t > (if me then 0.1 else 0.5) and L.rv < best + (if me then 0 else L.e.lq) + sin(self.clock * 2.3 + L.lane) * 0.02
	end
	local near = if me and abs(L.rv - best) < 0.04 * self.wide then 1 - 0.42 * opt.assist else 1
	L.rv += (if gas then (1.06 - L.rv) * 1.02 else (idle - L.rv) * 0.72) * near * dt
	if gas and L.rv > 0.985 then
		L.rv = 0.955
	end
	c.rpm = L.rv * c.d.red * (1 + sin(self.clock * 61) * 0.004)
	c.inp.gas, c.inp.brake, c.inp.nos, c.vx, c.wr, c.wf, c.slipR = if gas then 0.75 else 0, 0.4, 0, 0, 0, 0, 0
	c.boost = damp(c.boost, if gas then 0.5 * smooth(0.4, 0.8, L.rv) else 0, 3, dt)
	c.pitch = damp(c.pitch, -0.004 * L.rv + sin(self.clock * 44) * 0.0007, 8, dt)
	c.roll = damp(c.roll, sin(self.clock * 38) * 0.0022 * L.rv, 14, dt)
	if if me then tap and self.tree ~= nil else self.green ~= nil and self.clock - self.green >= L.e.wantRt then
		self:leave(L, me)
	end
end
local LAUNCH = { perfect = { "PERFECT LAUNCH", "gold" }, good = { "GOOD LAUNCH", "good" }, spin = { "WHEELSPIN", "bad" }, bog = { "BOGGED DOWN", "bad" } }
function DragRun:leave(L, me: boolean)
	local c, early = L.c, self.green == nil
	L.rt, L.foul, L.t0, L.t, L.ph = if early then nil else self.clock - self.green, early, self.clock, 0, "run"
	c.inp.brake, c.inp.gas = 0, 1
	c.pitch *= 0.5
	if not me then
		L.e.pilot:leave()
		return
	end
	local e = L.rv - self.lp
	local how = Drag.launch(c, self.lp + Util.sign(e) * max(0, abs(e) - 0.035 * (self.wide - 1)), self.lp)
	L.how = how
	if early then
		self.lamps[7] = true
		self.hud:shout("RED LIGHT", "foul")
		Snd.ui("bad")
		self.app.input:buzz(1)
		self:finish()
		return
	end
	self.kick = 0.25
	self.app.input:buzz(if how == "perfect" then 0.8 else 0.4)
	self.hud:pop(LAUNCH[how][1], 0, LAUNCH[how][2])
	self.hud:react(L.rt)
	if how == "perfect" then
		self.perfect += 1
		Snd.ui("good")
	end
	self:hint()
end
function DragRun:run(L, me: boolean, tap: boolean, dt: number)
	local c = L.c
	local z = c.z
	if me then
		c.inp.gas, c.inp.brake, c.inp.nos = 1, 0, self.inp.nos
		Drag.settle(c, dt, L.heat / 95)
		L.lim = if c.shiftT <= 0 and c.gear < c.d.gears - 1 and c.rpm > c.d.red * 0.965 then L.lim + dt else 0
		if tap or (self.app.opt.assist == 1 and L.lim > 0.4) then
			self:change(L, not tap)
		end
	else
		L.e.pilot:think(dt)
	end
	c.inp.steer = 0
	c:step(dt)
	c.x, c.vy, c.r, c.delta = L.lane, 0, 0, 0
	c.psi = sin(self.clock * 8.3 + L.lane) * 0.0045 * min(4, c.strip.spin)
	for i, m in Drag.MARKS do
		if m <= self.dist + 1 and z - L.z0 < m and c.z - L.z0 >= m then
			L.at[i] = self.clock - L.t0 - (c.z - L.z0 - m) / max(1, c.vx)
			if abs(m - self.dist) < 0.1 then
				L.et = L.at[i]
			end
		end
	end
	if c.z - L.z0 >= self.dist then
		L.et = L.et or self.clock - L.t0
		L.v, L.over, L.ph = c.vx, L.t0 + L.et, "stop"
		self:post()
		if me then
			self:finish()
		end
	end
end
local HOW = { perfect = { "PERFECT", "gold" }, good = { "GOOD", "good" }, late = { "LATE", "bad" }, early = { "EARLY", "bad" } }
-- How far below the ideal revs a change still counts as perfect. The first gears fly by, so they get more room.
function DragRun:slack(g: number): number
	return 0.022 * self.wide + (if g == 0 then 0.034 elseif g == 1 then 0.014 else 0)
end
function DragRun:change(L, auto: boolean)
	local c = L.c
	local x, k, B = c.rpm / c.d.red, self:slack(c.gear), {}
	for i, v in self.best do
		B[i] = if x >= v then v elseif x >= v - k then x else v - k + 0.022
	end
	local how = Drag.shiftUp(c, B)
	if not how then
		return
	end
	if auto then
		how = "late"
		c.shiftT = c.d.shift * 1.25
	end
	if how == "perfect" then
		self.perfect += 1
		self.app.input:buzz(0.4)
	end
	self.hud:pop(HOW[how][1], 0, HOW[how][2])
	if c.gear == 1 then
		self:hint()
	end
end
-- Past the finish: off the gas and onto the brakes.
function DragRun:stop(L, _: boolean, _2: boolean, dt: number)
	local c = L.c
	c.inp.gas, c.inp.nos, c.inp.brake = 0, 0, if c.vx > 3 then 0.42 else 0
	if c.vx > 3 then
		c:step(dt)
	else
		c.vx = damp(c.vx, 0, 2, dt)
		c.z += c.vx * dt
		c.wr, c.wf, c.rpm = c.vx, c.vx, damp(c.rpm, c.d.idle, 4, dt)
	end
	c.x, c.psi, c.vy, c.r = L.lane, 0, 0, 0
	while c.gear > 0 and c.vx < c.d.vg[c.gear] * 0.6 do
		c.gear -= 1
	end
end

-- ---------- the tree ----------
-- Lamps per lane: pre-stage, stage, three ambers, green, red.
function DragRun:lights()
	local lanes, lamps = self.lanes, self.lamps
	local was = table.clone(lamps)
	for k, L in lanes do
		local at, d = (k - 1) * 7, L.z0 - L.c.z
		lamps[at + 1], lamps[at + 2] = d < 0.2 and d > -0.35, d < 0.02 and d > -0.3
	end
	if not self.tree then
		local all = true
		for _, L in lanes do
			all = all and L.ph == "line"
		end
		if all then
			self.wait_ = (self.wait_ or 0.9 + math.random() * 0.9) - DT
			if self.wait_ <= 0 then
				self.tree = self.clock
				self:hint()
			end
		end
	elseif self.green == nil or self.clock - self.green < 4 then
		local t, full = self.clock - self.tree, if self.pro then 0.4 else 1.5
		for k in lanes do
			for j = 0, 2 do
				lamps[(k - 1) * 7 + 3 + j] = t < full and (self.pro or (t >= j * 0.5 and t < (j + 1) * 0.5))
			end
		end
		local step = if self.pro then 0 else floor(t / 0.5)
		if t < full and step ~= self.beat then
			self.beat = step
			Snd.ui("count")
		end
		if t >= full and self.green == nil then
			self.green = self.clock
			if self.state ~= "done" then
				self.state = "run"
			end
			Snd.ui("green")
		end
		for k, L in lanes do
			lamps[(k - 1) * 7 + 6] = self.green ~= nil and not L.foul
		end
	else
		for k in lanes do
			lamps[(k - 1) * 7 + 6] = false
		end
	end
	for i, v in lamps do
		if v ~= was[i] then
			if self.world.setTree then
				self.world:setTree(lamps)
			end
			break
		end
	end
end
-- Times on the big boards.
function DragRun:post()
	if not self.world.setBoards then
		return
	end
	local mph, first, out = self.app.opt.unit == "mph", 1e9, {}
	for _, L in self.lanes do
		if L.et then
			first = min(first, L.over)
		end
	end
	for k, L in self.lanes do
		out[k] = if L.et then { et = string.format("%.3f", L.et), v = string.format("%.1f %s", L.v * (if mph then 2.23694 else 3.6), if mph then "MPH" else "KM/H"), win = #self.lanes > 1 and L.over == first and not L.foul } else false
	end
	self.world:setBoards(self.dist, out)
end
function DragRun:finish()
	if self.state == "done" then
		return
	end
	self.state, self.over, self.shot = "done", 0, "end"
	local L = self.me.L
	self.ahead = #self.others == 0 or self.others[1].L.et == nil
	if L.foul then
		return
	end
	self.hud:shout(if #self.others == 0 then string.format("%.3f", L.et) elseif self.ahead then "WINNER" else "BEATEN", if self.ahead then "win" else "")
	Snd.cheer(if self.ahead then 1 else 0.4)
end
-- The time slip.
function DragRun:slip()
	local cfg, L, o = self.cfg, self.me.L, self.others[1]
	local O = o and o.L
	if O and not O.et then
		local left = max(0, self.dist - (O.c.z - O.z0))
		local est = left / max(12, O.c.vx * 1.08)
		O.et, O.v, O.over = (if O.t0 then self.clock - O.t0 else 0) + est, O.c.vx * 1.02, self.clock + est
	end
	local function side(x)
		return { rt = x.rt, et = if x.foul then nil else x.et, v = x.v, at = table.clone(x.at), foul = x.foul }
	end
	local win, gap = not L.foul and (not O or L.over < O.over), if O and not L.foul then O.over - L.over else nil
	local ot = if O then side(O) else nil
	if ot then
		ot.name, ot.id = o.name, o.id
	end
	return { mode = "drag", cfg = cfg, dist = self.dist, me = side(L), ot = ot, win = win, gap = gap, lengths = if gap then gap * (if gap > 0 then O.v else L.v) / 4.5 else 0, perfect = self.perfect, shifts = max(1, self.me.car.gear), how = L.how, ideal = self.ideal }
end

-- ---------- each frame ----------
function DragRun:frame(dt: number)
	local app, me = self.app, self.me
	local I = app.input:read(dt)
	if self.held then
		self:view(0)
		return
	end
	self.inp = { gas = I.gas, nos = I.nos, steer = 0, brake = I.brake, hand = 0 }
	self.acc = min(self.acc + dt, DT * 11)
	while self.acc >= DT do
		self:tick()
		self.acc -= DT
	end
	if self.state == "done" then
		self.over += dt
		local all = true
		for _, o in self.others do
			all = all and o.L.et ~= nil
		end
		if not self.told and self.over > (if me.L.foul then 1.7 else 2.1) and (all or self.over > 4 or me.L.foul) then
			self.told = true
			self.result = self:slip()
			if app.onFinish then
				task.spawn(app.onFinish, self.result)
			end
		end
	end
	self:view(dt)
	self.hud:update(dt)
	self:sounds(dt)
end
function DragRun:camera(dt: number)
	local app, me, cam = self.app, self.me, workspace.CurrentCamera
	if app.vr and app.vr.on then
		app.vr:drive(self, dt)
		return
	end
	local L, c, look, mode = me.L, me.car, app.input.look, app.opt.cam % 4
	local v, gx, gz, x = c.vx, me.x, me.z, L.lane
	local D = self.dist + L.z0
	if look.held then
		self.orb, self.orbY, self.orbT = clamp(self.orb - look.x * 0.006, -3.4, 3.4), clamp(self.orbY + look.y * 0.004, -0.2, 1), 0.9
	else
		self.orbT -= dt
		if self.orbT < 0 then
			self.orb, self.orbY = damp(self.orb, 0, 5, dt), damp(self.orbY, 0, 5, dt)
		end
	end
	look.x, look.y = 0, 0
	self.kick, self.nk = damp(self.kick, 0, 5, dt), damp(self.nk, if c.nosOn then 1 else 0, 5, dt)
	local p, l, fov, rate
	local s = Util.sign(x)
	if self.shot == "box" then
		local b = 0.62 + sin(self.clock * 0.35) * 0.1
		p, l, fov, rate = Vector3.new(x - s * sin(b) * 6.4, 0.95, gz + cos(b) * 6.4), Vector3.new(x + s * 0.1, 0.75, gz - 0.4), 44, 6
	elseif self.shot == "end" then
		p, l, fov, rate = Vector3.new(0, 1.7, D - 8), Vector3.new(0, 3.5, D + 34), 48, 5
	elseif L.ph == "run" then
		local f = smooth(8, 85, v)
		p = if mode == 1 then Vector3.new(x * 0.55, 3.1, gz - 9.4 - f) elseif mode == 3 then Vector3.new(x * 0.1, 7.6, gz - 10) else Vector3.new(x * 0.16, 1.66, gz - 7 - f * 0.7 + self.nk * 0.4)
		l, fov, rate = Vector3.new(x * 0.12, if mode == 3 then 0 else 0.95, gz + (if mode == 3 then 6 else 9)), 58 + f * 17 + self.nk * 8, 14
		if mode == 2 then
			p, l, fov, rate = Vector3.new(x, 1.04 + c.pitch * 0.5, gz + c.d.WB / 2 + 0.15), Vector3.new(x * 0.9, 0.7, gz + 24), fov + 9, 60
		end
	else
		p, l, fov, rate = Vector3.new(x * 0.14, if mode == 1 then 2.5 else 1.7, gz - (if mode == 1 then 9.1 else 7.5)), Vector3.new(x * 0.1, 1, gz + 8), 58, 2.6
	end
	if self.orb ~= 0 then
		local ox, oz, C, Q = p.X - gx, p.Z - gz, cos(self.orb), sin(self.orb)
		p = Vector3.new(gx + ox * C + oz * Q, p.Y + max(0, self.orbY) * 3, gz - ox * Q + oz * C)
		l = l:Lerp(Vector3.new(gx, 0.7, gz), min(1, abs(self.orb)))
	end
	-- smoothed relative to the car, so speed does not pull the camera away
	local rel = Vector3.new(0, 0, if self.shot == "end" then 0 else gz)
	if self.cut or dt == 0 or not self.cp then
		self.cp, self.cl = p - rel, l - rel
		self.cut = false
	else
		if self.rel ~= rel and (self.shot == "end") ~= (self.wasEnd == true) then
			self.cp += self.rel - rel
			self.cl += self.rel - rel
		end
		local k = 1 - math.exp(-rate * dt)
		self.cp, self.cl = self.cp:Lerp(p - rel, k), self.cl:Lerp(l - rel, k)
	end
	self.rel, self.wasEnd = rel, self.shot == "end"
	local eye = self.cp + rel
	if app.opt.shake then
		local sh, n = self.kick * 0.1 + (if L.ph == "run" then smooth(45, 100, v) * 0.016 else 0) + self.nk * 0.014 + (if L.ph == "box" then L.spin * 0.012 else 0), os.clock()
		eye += Vector3.new(sin(n * 71), sin(n * 83 + 2) * 0.7, 0) * sh
	end
	self.fov = if dt > 0 then damp(self.fov or fov, fov, 4, dt) else fov
	self.sheet = if self.held then 1 else damp(self.sheet or 0, if self.told then 1 else 0, 5, dt)
	cam.CameraType = Enum.CameraType.Scriptable
	cam.CFrame = CFrame.lookAt(eye * S, (self.cl + rel) * S) * CFrame.Angles(0, -0.2 * self.sheet, 0)
	cam.Focus, cam.FieldOfView = CFrame.new(gx * S, 0, gz * S), clamp(self.fov, 20, 110)
end

return DragRun
