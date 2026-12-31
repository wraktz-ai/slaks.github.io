--!nonstrict
--!native
-- One outing on a course: builds the place and the cars, runs the simulation, scores it and drives the camera.
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Util = require(Shared.Util)
local Physics = require(Shared.Physics)
local Track = require(Shared.Track)
local Ai = require(Shared.Ai)
local Score = require(Shared.Score)
local Career = require(Shared.Career)
local Tuner = require(Shared.Tuner)
local World = require(script.Parent.World)
local CarView = require(script.Parent.CarView)
local Fx = require(script.Parent.Fx)
local Snd = require(script.Parent.Snd)
local S = require(script.Parent.MeshKit).S

local clamp, lerp, smooth, damp, wrapPi, sign = Util.clamp, Util.lerp, Util.smooth, Util.damp, Util.wrapPi, Util.sign
local abs, max, min, floor, sqrt, sin, cos, atan, atan2, pi, rad, exp = math.abs, math.max, math.min, math.floor, math.sqrt, math.sin, math.cos, math.atan, math.atan2, math.pi, math.rad, math.exp
local get = buffer.readf32
local G, DT, CAR, Car = Physics.G, Physics.DT, Physics.CAR, Physics.Car

local Drive = {
	PASS = { park = 1.9, minami = 0.98, sakura = 0.6, harbor = 0.94, neon = 0.64, canyon = 0.42, snow = 0.92 }, -- how much of a lap each tandem pass lasts
	CAMS = { "Chase", "Far", "Bonnet", "Drone" },
	MEDALS = { 1.26, 1.13, 1.03 }, -- bronze, silver and gold as shares of the reference lap
}
Drive.__index = Drive

function Drive.isDrift(m: string): boolean
	return m ~= "race" and m ~= "time" and m ~= "drag"
end

-- cfg: { mode, track, rev, laps, rivals = { { name, id, setup, skill, boss } }, goals, event, online }
-- app: { opt, profile(), input, quality, world, hud(session) }
function Drive.new(app, cfg, class: any?)
	return setmetatable({
		app = app, cfg = cfg, others = {}, state = "load", acc = 0, laps = if cfg.mode == "free" or cfg.mode == "tandem" then 0 else cfg.laps or 1, drift = Drive.isDrift(cfg.mode),
		camA = 0, orb = 0, orbY = 0, orbT = 0, kick = 0, nk = 0, swoop = 0, pops = {}, gone = false,
	}, class or Drive)
end

-- Loads everything. step(share, words) moves the loading bar. Waits.
function Drive:load(step)
	local app, cfg = self.app, self.cfg
	local key = cfg.track .. (if cfg.rev then "r" else "") .. app.quality.id
	if not app.world or app.world.key ~= key then
		if app.world then
			app.world.w:destroy()
			app.world = nil
		end
		local t = Track.new(Track.byId[cfg.track], cfg.rev)
		app.world = { key = key, t = t, w = World.make(t, app.quality.world, function(k, text)
			step(k * 0.6, text)
		end) }
	else
		World.light(app.world.w.e)
	end
	self.track, self.world = app.world.t, app.world.w
	step(0.62, "Warming the tyres")
	self:lines()
	local p = app.profile()
	local id = cfg.car or p.cur
	self.me = self:addCar({ id = id, setup = self:tuneUp(CAR[id], cfg.setup or p.cars[p.cur]), name = app.name, me = true })
	for k, r in cfg.rivals or {} do
		step(0.66 + 0.26 * k / #cfg.rivals, "Rivals are rolling in")
		table.insert(self.others, self:addCar(r))
	end
	if cfg.match then
		local o = self.others[1]
		cfg.pace = clamp(Ai.refLap(o.def, o.setup, self.track, task.wait) / Ai.refLap(self.me.def, self.std, self.track, task.wait) * lerp(0.84, 0.97, o.skill), 0.55, 1.02)
	end
	if cfg.mode == "time" then
		step(0.93, "Timing the reference lap")
		cfg.ref = Ai.refLap(self.me.def, self.std, self.track, task.wait)
	end
	self.score = if cfg.mode == "drift" or cfg.mode == "free" then Score.Drift.new(self.track) else nil
	if self.score then
		self:markers()
	end
	self.hud = app.hud(self)
	self:reset()
	step(1, "Ready")
	Snd.music(if app.vrMusic then "MENU" else "DRIVE")
end
-- The set-up to drive with. With the option on, every event gets the best tune for its course; the one in the garage stays as it is.
-- std is the same car on the standard tune: targets are set with it, so a good tune really pays.
function Drive:tuneUp(def, own)
	local app, cfg = self.app, self.cfg
	self.std = Tuner.standard(own)
	local goal = if app.opt.autotune and not cfg.setup then Tuner.goalOf(cfg.mode) else nil
	if not goal then
		return own
	end
	local r = Tuner.best(def, own, goal, { tracks = { self.track }, dist = cfg.dist, help = app.opt.assist, rest = task.wait, quick = true })
	local s = table.clone(own)
	s.tune = r.tune
	self.tuned = goal
	return s
end
function Drive:lines()
	self.line, self.dline = Ai.lineFor(self.track), Ai.driftLine(self.track)
end
function Drive:addCar(o)
	local app, q = self.app, self.app.quality
	local def, me, night = CAR[o.id], o.me == true, self.world.night == true
	local a = app.opt.assist
	local car = Car.new(def, o.setup, self.drift, if me then { assist = a, tcs = a > 0, abs = a > 0, auto = not app.opt.manual } else nil)
	local view = CarView.new(def, o.setup, { lod = if me and not q.small then "hi" else "lo", lamps = me or q.beams, shadows = me and q.shadows, parent = workspace })
	view:lights(night, false, false)
	local e = { name = o.name, id = o.id, setup = o.setup, skill = o.skill or 0.5, boss = o.boss, me = me, def = def, car = car, view = view, q = {}, lap = -1, maxLap = 0, prog = 0, place = 1, done = 0, line = o.line }
	e.fx = Fx.new(view, { smoke = o.setup.smoke, rate = q.fx * (if me then 1 else 0.5), env = self.track.def.env, marks = me or q.fx >= 1 })
	if not me then
		e.tag = self:tag(e)
	end
	return e
end
-- Floating name above a rival.
function Drive:tag(e)
	local b = Instance.new("BillboardGui")
	b.Size, b.StudsOffsetWorldSpace, b.AlwaysOnTop, b.MaxDistance, b.LightInfluence = UDim2.fromScale(7, 1.7), Vector3.new(0, (e.def.H + 0.55) * S, 0), false, 300, 0
	local l = Instance.new("TextLabel")
	l.Size, l.BackgroundColor3, l.BackgroundTransparency, l.BorderSizePixel = UDim2.fromScale(1, 1), if e.boss then Color3.fromRGB(224, 16, 44) else Color3.fromRGB(20, 21, 26), if e.boss then 0 else 0.25, 0
	l.TextColor3, l.TextScaled, l.FontFace, l.Text = Color3.new(1, 1, 1), true, World.FACE, e.name
	l.Parent = b
	b.Parent = e.view.base
	return b
end
-- Flags on every clipping point.
function Drive:markers()
	local T, w = self.track, self.world
	self.flags = {}
	local f = Instance.new("Folder")
	f.Name = "Flags"
	f.Parent = w.folder
	self.flagBox = f
	local keep = w.folder
	w.folder = f
	for i, c in T.corners do
		local x, y, z = w:P(c.apex, c.dir * (T:val("HL", c.apex) + 0.25))
		w:box(x, y, z, 0.34, 0.07, 0.34, 0, { Enum.Material.Rubber, Color3.fromRGB(20, 21, 26) }, true)
		local p = w:box(x, y, z, 0.1, 1.05, 0.1, 0, { Enum.Material.Neon, Color3.fromRGB(255, 200, 0) }, true)
		self.flags[i] = { p = p, t = 0, cf = p.CFrame }
	end
	w.folder = keep
end

-- ---------- starting ----------
function Drive:grid(k: number): (number, number)
	return -floor((12 + k * 8) / self.track.step + 0.5), if k % 2 == 1 then 2.3 else -2.3
end
function Drive:put(e, i: number, lat: number, v: number?)
	local T = self.track
	local q = T:fill({}, i)
	local x, _, z = T:beside(q, clamp(lat, -q.hw + 1.4, q.hw - 1.4))
	e.car:reset(x, z, atan2(q.tx, q.tz), v)
	e.lap, e.maxLap, e.done, e.prog, e.ls = if i < 0 then -1 else 0, 0, 0, 0, (i % T.n) * T.step
	e.q = T:locate(x, z, {}, true)
	e.fx:clear()
end
function Drive:reset()
	local cfg, T, me, n = self.cfg, self.track, self.me, #self.others
	self.T, self.lapT, self.bestLap, self.lapsDone, self.cd, self.lit, self.state, self.acc, self.over = 0, 0, nil, {}, 3.6, -1, "count", 0, 0
	self.stuck, self.wrong, self.orb, self.orbY, self.auto, self.rec, self.recT, self.passK, self.gap = 0, 0, 0, 0, nil, {}, 0, 0, 99
	self.told, self.result, self.next, self.passed, self.cy, self.held = false, nil, nil, false, nil, false
	for _, o in self.others do
		o.skill0 = o.skill0 or o.skill
		o.skill = max(0.1, o.skill0 - (if cfg.mode == "tandem" then 0.06 * (cfg.ease or 0) else 0))
	end
	if cfg.ref then
		cfg.times = {}
		for k, m in Drive.MEDALS do
			cfg.times[k] = floor(cfg.ref * (m + (if k == 1 then 0.025 * (cfg.ease or 0) else 0)) * 100 + 0.5) / 100
		end
	end
	if self.score then
		self.score = Score.Drift.new(T)
		for _, f in self.flags do
			f.p.Color = Color3.fromRGB(255, 200, 0)
		end
	end
	if cfg.mode == "race" then
		for k, o in self.others do
			local i, lat = self:grid(k - 1)
			self:put(o, i, lat)
			if not o.remote then
				o.ai = Ai.Racer.new(o.car, T, { skill = o.skill, name = o.name })
				o.ai.go = false
			end
			o.place = k
		end
		local i, lat = self:grid(cfg.slot or n)
		self:put(me, i, lat)
		me.place = n + 1
	elseif cfg.mode == "tandem" then
		self.round, self.marksT = 0, { me = {}, ot = {} }
		self:startPass()
	else
		self:put(me, -floor(16 / T.step + 0.5), 0)
	end
	self.camA, self.swoop = me.car.psi + (if cfg.mode == "free" then 0 else 2.5), if cfg.mode == "free" then 0 else 1
	if cfg.startAt then
		self.cd = max(0.2, cfg.startAt - workspace:GetServerTimeNow())
	end
	if cfg.mode == "free" then
		self.cd = 0
		self:go()
	end
	self.world:setStart(0, false)
	self.hud:clear()
end
function Drive:startPass()
	local T, me, o = self.track, self.me, self.others[1]
	local lead = self.round % 2 == 0
	self.role = if lead then "lead" else "chase"
	local i0, back = -floor(10 / T.step + 0.5), floor(8 / T.step + 0.5)
	self:put(me, if lead then i0 else i0 - back, 0)
	self:put(o, if lead then i0 - back else i0, 0)
	o.lap, o.ls = -1, nil
	o.ai = o.ai or Ai.Tandem.new(o.car, T, { skill = o.skill })
	o.ai.scale = lerp(0.8, 0.97, o.skill)
	o.ai:place((if lead then i0 - back else i0) % T.n)
	self.judge = { me = Score.Judge.new(T, self.dline, self.role), ot = Score.Judge.new(T, self.dline, if lead then "chase" else "lead", lerp(0.48, 0.97, o.skill) + (math.random() - 0.5) * 0.05) }
	self.passLen, self.passK, self.cd, self.lit, self.state, self.T = Drive.PASS[T.def.id] * T.len, 0, 3.6, -1, "count", 0
	self.camA, self.swoop, self.passed = me.car.psi + 2.2, 1, false
end
function Drive:go()
	self.state = "run"
	self.world:setStart(5, true)
	self.goT = 2.5
	for _, o in self.others do
		if o.ai and o.ai.go == false then
			o.ai.go, o.ai.stuck = true, 0
		end
	end
end

-- ---------- simulation ----------
function Drive:place(c, q)
	local T = self.track
	T:locate(c.x, c.z, q)
	c:walls(q)
	local over = abs(q.lat) - q.hw - 0.9
	c.off = over > 0 and T.def.off < 0.9
	c.surf = T.grip * (if over > 0 then T.def.off else 1)
	c.slope = q.slope * cos(c.psi - atan2(q.tx, q.tz))
end
function Drive:tick()
	local me, others, T, cfg = self.me, self.others, self.track, self.cfg
	local c, run = me.car, self.state ~= "count"
	local list = { c }
	for _, o in others do
		table.insert(list, o.car)
	end
	if self.auto then
		self.auto:think(DT, list)
	end
	self:place(c, me.q)
	c.guide = if self.drift then Ai.guideFor(T, if self.auto and self.auto.line then self.auto.line else self.dline, c, me.q) else nil
	if run and not self.auto and not self.drift then
		self:aid(c, me.q)
	end
	if run then
		c:step(DT)
	else
		c.px, c.pz, c.ppsi = c.x, c.z, c.psi
		local rev = c.inp.gas > 0.5 and self.cd < 1.2
		c.rpm = damp(c.rpm, lerp(c.d.idle, c.d.red * 0.93, c.inp.gas) * (1 + sin(self.cd * 60) * 0.012), 7, DT)
		c.angR += if rev then 22 * DT else 0
		c.slipR = if rev then 6 else 0
	end
	self:count(me)
	if cfg.mode == "tandem" then
		self:tandem(DT, run)
	else
		for _, o in others do
			if o.remote then
				T:locate(o.car.x, o.car.z, o.q)
			else
				if run then
					o.ai:think(DT, list)
				end
				self:place(o.car, o.q)
				if run then
					o.car:step(DT)
				end
			end
			self:count(o)
		end
	end
	if run and cfg.mode == "race" and not cfg.online then
		for i, o in others do
			Physics.collide(c, o.car)
			for j = i + 1, #others do
				Physics.collide(o.car, others[j].car)
			end
		end
	end
	if run and self.score then
		self.score:update(DT, c, me.q, c.hit)
		for _, e in self.score.ev do
			self:event(e)
		end
		table.clear(self.score.ev)
	end
	if c.hit > 0.8 then
		self:bump(c)
	end
	c.hit = 0
	c.rub = if c.touch > 0 then c:speed() else c.rub * 0.93
	c.touch = 0
	for _, o in others do
		o.car.hit = 0
	end
	if run then
		self.T += DT
		if me.lap >= 0 then
			self.lapT += DT
		end
	end
end
-- Help for race driving: the car follows the bend by itself up to a point, and slows for corners it could not make. The player's steering is added on top.
function Drive:aid(c, q)
	local k, v, T, I = c.opt.assist, c:speed(), self.track, self.inp
	if k == 0 or not I or v < 5 or c.inp.hand > 0 then
		return
	end
	local Ld = 4 + v * 0.42
	self.at = self.at or {}
	local t = T:fill(self.at, q.fi + Ld / T.step)
	local wx, wz = c:vel()
	local err = clamp(wrapPi(atan2(t.tx, t.tz) - atan2(wx, wz)), -1, 1)
	local x = clamp(v * v * err / Ld / (c.d.muF * T.grip * G), -0.94, 0.94)
	local a = sign(x) * (1 - sqrt(1 - abs(x))) * 0.98 * 0.8 * k
	if a * I.steer < 0 then
		a *= 1 - abs(I.steer)
	end
	c.inp.steer = clamp(I.steer + a * (1 - 0.45 * abs(I.steer)), -1, 1)
	if k < 1 then
		return
	end
	self.vA = self.vA or Ai.Racer.new(c, T, { skill = 1 }).v
	local over = v / (get(self.vA, floor(q.fi + (2 + v * 0.14) / T.step + 0.5) % T.n * 4) * 1.05) - 1
	c.inp.gas = if over > 0 then min(I.gas, clamp(1 - over * 14, 0, 1)) else I.gas
	c.inp.brake = if over > 0.03 then max(I.brake, clamp((over - 0.03) * 6, 0, 0.9)) else I.brake
end
-- Keeps the field together. Rivals drive at the pace of the event, ease off when they get away and push on when left behind.
function Drive:pack()
	local cfg, me, others = self.cfg, self.me, self.others
	local ez = cfg.ease or 0
	local P, n = (cfg.pace or 1) - 0.025 * ez, max(1, #others - 1)
	for i, o in others do
		if o.ai then
			local g = o.prog - me.prog
			local p = P * (if #others > 1 then 1.025 - lerp(0.13, 0.055, clamp((P - 0.8) / 0.2, 0, 1)) * (i - 1) / n else 1)
			o.ai.boost = if g > 0 then p * (1 - clamp(g / 75, 0, 1) * ((cfg.band or 0.16) + 0.02 * ez)) else min(1.045, p * (1 + clamp(-g / 60, 0, 1) * 0.12))
		end
	end
end
-- Counts laps by watching the start line go by.
function Drive:count(e)
	local L, s = self.track.len, e.q.s
	if e.ls then
		if e.ls > L * 0.75 and s < L * 0.25 then
			e.lap += 1
			if self.state == "run" then
				self:onLap(e)
			end
		elseif e.ls < L * 0.25 and s > L * 0.75 then
			e.lap -= 1
		end
	end
	e.ls = s
	e.prog = e.lap * L + s
end
function Drive:onLap(e)
	if e.lap < 1 or e.lap <= e.maxLap then
		return
	end
	e.maxLap = e.lap
	if e.me then
		local t = self.lapT
		self.lapT = 0
		table.insert(self.lapsDone, t)
		local best = not self.bestLap or t < self.bestLap
		if best then
			self.bestLap = t
		end
		if self.cfg.mode == "time" then
			if e.lap < self.laps then
				self.hud:pop(if best then "BEST LAP" else "LAP", 0, if best then "good" else "")
				self.hud:say(Util.time(t))
			end
			Snd.ui(if best then "good" else "tap")
		elseif self.cfg.mode == "race" and e.lap == self.laps - 1 then
			self.hud:shout("FINAL LAP", "sm")
		elseif self.cfg.mode == "free" then
			self.hud:say("Lap " .. Util.time(t))
		end
	end
	if self.laps > 0 and e.lap >= self.laps and e.done == 0 then
		e.done = self.T
		if e.me then
			self:finish()
		end
	end
end

function Drive:tandem(dt: number, run: boolean)
	local me, T, o = self.me, self.track, self.others[1]
	local a, c, lead = o.ai, me.car, self.role == "lead"
	if lead then
		a:chase(dt, me.q, if run then c:speed() else 0, c.beta, lerp(9.5, 6.4, o.skill) + (if self.T < 3 then 2 else 0))
	else
		a.scale = damp(a.scale, lerp(0.8, 0.97, o.skill) * (1 + clamp((8.5 - self.gap) * 0.03, -0.18, 0.14)), 2.5, dt)
		a:lead(dt, (run and self.state == "run") or self.state == "done")
	end
	o.q = a.q
	if not run then
		return
	end
	local h = Physics.collide(c, o.car)
	if h > 0 then
		a.push += clamp((o.car.x - c.x) * a.q.tz - (o.car.z - c.z) * a.q.tx, -1, 1) * 0.6
		a.v *= 0.97
		if lead then
			a.v *= 0.9
			self.judge.ot.pen += 1.5
			c.hit = min(c.hit, 1)
		end
	end
	o.car.hit = 0
	self.gap = sqrt((o.car.x - c.x) ^ 2 + (o.car.z - c.z) ^ 2)
	if self.state ~= "run" then
		return
	end
	local mine, his = { v = c:speed(), beta = c.beta, x = c.x, z = c.z }, { v = o.car:speed(), beta = o.car.beta, x = o.car.x, z = o.car.z }
	self.judge.me:update(dt, mine, me.q, his, c.hit, c.off)
	self.judge.ot:update(dt, his, a.q, mine)
	for _, e in self.judge.me.ev do
		self.hud:pop(if e == "hit" then "CONTACT" else "SPIN", 0, "bad")
	end
	table.clear(self.judge.me.ev)
	-- the pass ends when the lead car has covered its distance
	if not lead then
		local s, L = a.q.s, T.len
		if o.ls and o.ls > L * 0.75 and s < L * 0.25 then
			o.lap += 1
		end
		o.ls = s
		o.prog = o.lap * L + s
		local ahead = ((me.q.fi - a.q.fi + T.n / 2) % T.n - T.n / 2) * T.step
		if ahead > 2.5 and not self.passed then
			self.passed = true
			self.judge.me.pen += 8
			self.hud:pop("OVERTAKE", 0, "bad")
		elseif ahead < 0 then
			self.passed = false
		end
	end
	self.passK = (if lead then me else o).prog / self.passLen
	if self.passK >= 1 or (self.gap > 75 and self.T > 12) or self.T > 150 then
		self:endPass()
	end
end
local function sum(a)
	local s = 0
	for _, v in a do
		s += v
	end
	return s
end
function Drive:endPass()
	local J, M = self.judge, self.marksT
	table.insert(M.me, J.me:score())
	table.insert(M.ot, J.ot:score())
	self.state, self.holdT, self.auto = "hold", 0, Ai.DriftBot.new(self.me.car, self.track)
	self.hud:shout(if self.role == "lead" then "LEAD PASS DONE" else "CHASE PASS DONE", "sm")
	local even = self.round % 2 == 1
	self.next = if not even or (abs(sum(M.me) - sum(M.ot)) < 2 and self.round < 3) then "pass" else "stop"
	if self.app.onPass then
		self.app.onPass({ round = self.round, role = self.role, me = J.me:score(), ot = J.ot:score(), omt = even and self.next == "pass", next = self.next })
	end
end
function Drive:nextPass()
	if self.next == "stop" then
		self:finish()
		return
	end
	self.round += 1
	self.auto = nil
	self:startPass()
end

function Drive:finish()
	if self.state == "done" then
		return
	end
	self.state = "done"
	local cfg, me = self.cfg, self.me
	local r: any = { mode = cfg.mode, cfg = cfg, time = self.T, laps = self.lapsDone, best = self.bestLap }
	if cfg.mode == "race" then
		r.table = { { name = me.name, id = me.id, t = self.T, me = true } }
		for _, o in self.others do
			table.insert(r.table, { name = o.name, id = o.id, boss = o.boss, t = if o.done > 0 then o.done else self.T + max(0.4, (self.laps * self.track.len - o.prog) / max(12, self.track.len * self.laps / self.T)) })
		end
		table.sort(r.table, function(a, b)
			return a.t < b.t
		end)
		for i, x in r.table do
			if x.me then
				r.place = i
			end
		end
	end
	if self.score then
		r.score = floor(self.score:finish() + 0.5)
		for _, e in self.score.ev do
			self:event(e)
		end
		table.clear(self.score.ev)
		r.top, r.clips, r.chain, r.long, r.marks = self.score.top, self.score.clips, self.score.best, self.score.long, self.score.mark
	end
	if cfg.mode == "tandem" then
		r.me, r.ot, r.sumMe, r.sumOt = self.marksT.me, self.marksT.ot, sum(self.marksT.me), sum(self.marksT.ot)
		r.win = r.sumMe > r.sumOt
	end
	self.auto = if self.drift then Ai.DriftBot.new(me.car, self.track) else Ai.Racer.new(me.car, self.track, { skill = 0.7 })
	self.hud:shout(if cfg.mode == "race" and r.place == 1 then "WINNER" else "FINISH", if r.place == 1 or r.win then "win" else "")
	Snd.ui("green")
	Snd.cheer(0.8)
	self.result, self.over = r, 0
end
local GRADE = { S = { "PERFECT", "gold", 0.7 }, A = { "GREAT", "", 0.4 }, B = { "GOOD", "", 0.15 }, C = { "OK", "", 0 } }
function Drive:event(e)
	local hud = self.hud
	if e.type == "clip" then
		hud:pop("CLIP", e.pts, "good")
		Snd.ui("good")
		local f = self.flags and self.flags[e.extra.k]
		if f then
			f.p.Color, f.t = Color3.fromRGB(24, 194, 90), 4
		end
	elseif e.type == "corner" then
		local g = GRADE[e.extra.grade]
		hud:pop(g[1], e.pts, g[2])
		Snd.cheer(g[3])
	elseif e.type == "switch" then
		hud:pop("SWITCH", e.pts, "")
	elseif e.type == "wall" then
		hud:pop("WALL RIDE", e.pts, "good")
		Snd.cheer(0.5)
	elseif e.type == "angle" then
		hud:pop("BIG ANGLE", e.pts, "good")
		Snd.cheer(0.35)
	elseif e.type == "mult" then
		hud:pop("×" .. e.extra .. " CHAIN", 0, "gold")
		Snd.ui("good", 0.8 + e.extra * 0.12)
	elseif e.type == "bank" and e.pts > 400 then
		hud:pop("BANKED", e.pts, "bank")
		Snd.cheer(clamp(e.pts / 4000, 0.15, 0.9))
	elseif e.type == "crash" then
		hud:pop("CHAIN LOST", e.pts, "bad")
		Snd.ui("bad")
	elseif e.type == "spin" then
		hud:pop("SPUN OUT", e.pts, "bad")
		Snd.ui("bad")
	end
end
function Drive:bump(c)
	local v = c.hit
	self.me.fx:sparks(Vector3.new(c.hitX, self.me.q.y + 0.42, c.hitZ) * S, min(16, floor(v * 2 + 0.5)))
	Snd.crash(v, self.me.view.body)
	if v > 2 then
		self.kick = min(1, self.kick + v / 13)
		self.app.input:buzz(min(1, v / 10))
	end
end
function Drive:recover()
	local me, T = self.me, self.track
	local q = T:fill({}, me.q.fi)
	me.car:reset(q.x, q.z, atan2(q.tx, q.tz), if self.state == "run" then 6 else 0)
	me.fx:clear()
	if self.score then
		self.score:drop()
	end
	self.camA, self.stuck = me.car.psi, 0
end

-- ---------- each frame ----------
function Drive:frame(dt: number)
	local app, me, others, cfg = self.app, self.me, self.others, self.cfg
	local I, c, live = app.input:read(dt), me.car, self.state == "run" or self.state == "count"
	if self.held then
		self:view(0)
		return
	end
	self.inp = { steer = I.steer, gas = I.gas, brake = I.brake, hand = I.hand, nos = I.nos }
	if not self.auto and live then
		for k, v in self.inp do
			c.inp[k] = v
		end
	end
	if self.state == "count" then
		self:counting(dt)
	end
	self.acc = min(self.acc + dt, DT * 11)
	while self.acc >= DT do
		self:tick()
		self.acc -= DT
	end
	if cfg.mode == "race" and self.state ~= "count" then
		local all = { me }
		for _, o in others do
			table.insert(all, o)
		end
		table.sort(all, function(a, b)
			if a.done > 0 and b.done > 0 then
				return a.done < b.done
			elseif a.done > 0 or b.done > 0 then
				return a.done > 0
			end
			return a.prog > b.prog
		end)
		for i, e in all do
			e.place = i
		end
		if self.state == "run" and not cfg.online then
			self:pack()
		end
	end
	if self.state == "run" then
		local wx, wz = c:vel()
		local along, was = wx * me.q.tx + wz * me.q.tz, self.wrong
		self.wrong = if along < -3 then was + dt else 0
		if was <= 1.2 and self.wrong > 1.2 then
			self.hud:say("WRONG WAY")
		end
		self.stuck = if c:speed() < 1 and I.gas > 0.5 and self.T > 3 then self.stuck + dt else 0
		if self.stuck > 2.6 then
			self:recover()
		end
		self:tips(dt, I)
	elseif self.state == "done" then
		self.over += dt
		if self.over > (if cfg.mode == "race" then 2.2 else 1.9) and not self.told then
			self.told = true
			if app.onFinish then
				task.spawn(app.onFinish, self.result)
			end
		end
	end
	if self.goT and self.goT > 0 then
		self.goT -= dt
		if self.goT <= 0 then
			self.world:setStart(0, false)
		end
	end
	for _, f in self.flags or {} do
		if f.t > 0 then
			f.t -= dt
			f.p.CFrame = f.cf * CFrame.Angles(sin(f.t * 22) * 0.35 * max(0, f.t - 3), 0, 0)
			if f.t <= 0 then
				f.p.Color = Color3.fromRGB(255, 200, 0)
			end
		end
	end
	self:view(dt)
	self.hud:update(dt)
	self:sounds(dt)
end
function Drive:counting(dt: number)
	self.cd -= dt
	local n = if self.cd > 3 then 0 elseif self.cd > 2 then 1 elseif self.cd > 1 then 3 else 5
	if n ~= self.lit then
		self.lit = n
		if n > 0 then
			Snd.ui("count")
			self.hud:shout(if n == 1 then "3" elseif n == 3 then "2" else "1", "num")
		end
		self.world:setStart(n, false)
	end
	if self.cd <= 0 then
		Snd.ui("green")
		Snd.cheer(0.55)
		self.hud:shout("GO", "win")
		self:go()
	end
end
-- First-run coaching. cfg.tips: { { t = words, done = function(session, input), max = seconds } }
function Drive:tips(dt: number, I)
	local L = self.cfg.tips
	if not L then
		return
	end
	self.tip, self.tipT = self.tip or 1, (self.tipT or 0) + dt
	local t = L[self.tip]
	if not t then
		return
	end
	if self.tipT > 0.4 and self.tipOn ~= self.tip then
		self.tipOn = self.tip
		self.hud:say(t.t, 60)
	end
	if (self.tipT > 1.6 and t.done(self, I)) or self.tipT > (t.max or 14) then
		self.tip += 1
		self.tipT = 0
		if L[self.tip] then
			self.hud:say("", 0.01)
		else
			self.hud:say("Nice. Keep the chain alive.", 2.5)
			if self.cfg.taught then
				self.cfg.taught()
			end
		end
	end
end

-- Puts a car where the simulation has it, k of the way between the last two steps.
function Drive:show(e, k: number, dt: number)
	local c, q = e.car, e.q
	local x, z, psi = lerp(c.px, c.x, k), lerp(c.pz, c.z, k), c.ppsi + wrapPi(c.psi - c.ppsi) * k
	local y = q.y + q.slope * ((x - q.x) * q.tx + (z - q.z) * q.tz)
	local cs, sn = sin(psi) * q.tx + cos(psi) * q.tz, cos(psi) * q.tx - sin(psi) * q.tz
	local bumpy = if c.off then sin(c.dist * 2.1) * 0.02 * clamp(c:speed() / 12, 0, 1) else 0
	e.x, e.y, e.z, e.psi = x, y, z, psi
	local cf = CFrame.new(x * S, (y + bumpy) * S, z * S) * CFrame.fromEulerAnglesYXZ(atan(q.slope * cs), psi + pi, -atan(q.slope * sn))
	e.view:pose(cf, c.delta, c.angF, c.angR, c.roll + (if c.off then sin(c.dist * 3.3) * 0.01 else 0), c.pitch, 0)
	e.view:lights(self.world.night == true, c.inp.brake > 0.1 and not c.reverse, c.reverse)
	local far = e ~= self.me and (x - self.me.car.x) ^ 2 + (z - self.me.car.z) ^ 2 > 12100
	if dt > 0 and e.fx:update(c, far) and e.me then
		Snd.once({ id = require(Shared.Data.Sounds).CRASH[1], vol = 0.12 }, e.view.body, 1, 2.6)
	end
end
function Drive:view(dt: number)
	local k = self.acc / DT
	self:show(self.me, k, dt)
	for _, o in self.others do
		if not o.remote then
			self:show(o, k, dt)
		end
	end
	self:camera(dt)
	self.world:update(dt, workspace.CurrentCamera.CFrame.Position)
end

function Drive:camera(dt: number)
	local app, me, c = self.app, self.me, self.me.car
	local v, cam, L, mode = c:speed(), workspace.CurrentCamera, app.input.look, app.opt.cam % #Drive.CAMS
	local done = self.state == "done" or self.state == "hold"
	local gx, gy, gz = me.x, me.y, me.z
	if app.vr and app.vr.on then
		app.vr:drive(self, dt)
		return
	end
	if L.held then
		self.orb, self.orbY, self.orbT = clamp(self.orb - L.x * 0.006, -3.4, 3.4), clamp(self.orbY + L.y * 0.004, -0.25, 1), 0.9
	else
		self.orbT -= dt
		if self.orbT < 0 then
			self.orb, self.orbY = damp(self.orb, 0, 5, dt), damp(self.orbY, 0, 5, dt)
		end
	end
	L.x, L.y = 0, 0
	self.kick = damp(self.kick, 0, 7, dt)
	local wx, wz = c:vel()
	local course = if v > 3 then atan2(wx, wz) else c.psi
	local want = c.psi + wrapPi(course - c.psi) * (if self.drift then 0.72 else 0.45) * smooth(3, 9, v) * (if abs(c.beta) > 1.7 then 0 else 1)
	self.swoop = max(0, self.swoop - dt / 2.4)
	local sw = self.swoop * self.swoop * (3 - 2 * self.swoop)
	if done then
		self.camA = if self.state == "hold" then want else self.camA + dt * 0.35
	elseif dt > 0 then
		self.camA += wrapPi(want + sw * 2.5 - self.camA) * (1 - exp(-(if sw > 0 then 9 else lerp(4.6, 7.5, smooth(5, 30, v))) * dt))
	end
	self.nk = damp(self.nk, if c.nosOn then 1 else 0, 5, dt)
	local dist, up, ahead, look, fov = 5.9, 2.05, 4.2, 0.95, 60
	if mode == 1 then
		dist, up, ahead, look, fov = 8.6, 3.3, 5, 0.9, 58
	elseif mode == 3 then
		dist, up, ahead, look, fov = 11.5, 11.5, 4.5, 0, 52
	end
	if done then
		dist, up, ahead, look = 6.6, 1.7, 0, 0.6
	end
	dist, up, ahead, look = lerp(dist, 4.9, sw), lerp(up, 1.05, sw), lerp(ahead, 0, sw), look + 0.25
	fov += smooth(12, 75, v) * 15 + self.nk * 9
	dist += smooth(0, 60, v) * 0.7 - self.nk * 0.5
	local a = self.camA + self.orb
	local s, t = sin(a), cos(a)
	local slope = me.q.slope * (s * me.q.tx + t * me.q.tz)
	local eye, aim
	if mode == 2 and not done and sw <= 0 then
		local p, r, f = sin(c.psi), cos(c.psi), c.d.WB / 2 + 0.15
		eye = Vector3.new(gx + p * f, gy + 1.02 + c.pitch * 0.5, gz + r * f)
		aim = Vector3.new(gx + p * 20 + sin(want + self.orb) * 8, gy + 0.5 + slope * 20, gz + r * 20 + cos(want + self.orb) * 8)
		fov += 8
	else
		self.cy = if not self.cy or dt == 0 or abs(self.cy - gy) > 4 then gy else damp(self.cy, gy, 14, dt)
		local y = self.cy + up * (1 + self.orbY * 1.6) - slope * dist * 0.72
		eye = Vector3.new(gx - s * dist, max(y, gy + 0.6), gz - t * dist)
		aim = Vector3.new(gx + s * ahead, self.cy + look + slope * ahead, gz + t * ahead)
	end
	if app.opt.shake then
		local sh, n = self.kick * 0.16 + smooth(45, 100, v) * 0.018 + (if c.off then smooth(4, 20, v) * 0.03 else 0) + self.nk * 0.015, os.clock()
		eye += Vector3.new(sin(n * 71), sin(n * 83 + 2) * 0.7, sin(n * 67 + 4)) * sh
	end
	local cf = CFrame.lookAt(eye * S, aim * S)
	if not done and sw <= 0 and app.opt.shake then
		cf *= CFrame.Angles(0, 0, clamp(c.beta * 0.045 + c.r * 0.012, -0.06, 0.06))
	end
	self.fov = if dt > 0 then damp(self.fov or fov, fov, 5, dt) else fov
	-- with a results sheet open the car moves into the free part of the screen
	local open = if self.state == "hold" or self.held or (self.state == "done" and self.told) then 1 else 0
	self.sheet = if self.held then open else damp(self.sheet or 0, open, 5, dt)
	if self.sheet > 0.01 then
		cf *= CFrame.Angles(0, -0.24 * self.sheet, 0)
	end
	cam.CameraType = Enum.CameraType.Scriptable
	cam.CFrame, cam.Focus, cam.FieldOfView = cf, CFrame.new(gx * S, gy * S, gz * S), clamp(self.fov, 20, 110)
end

function Drive:sounds(dt: number)
	local me = self.me
	if not self.eng then
		local P = me.setup.parts or {}
		self.eng = Snd.engine(Physics.ENGINES[me.setup.swap or me.def.spec.engine], { at = me.view.body, own = true, loud = P.ecu or 0, turbo = P.turbo or 0 })
		Snd.road(me.view.body)
		self.rv = {}
	end
	self.eng:set(me.car, dt, 1)
	-- the two nearest rivals are heard
	local near = {}
	for _, o in self.others do
		local d = (o.car.x - me.car.x) ^ 2 + (o.car.z - me.car.z) ^ 2
		if d < 4900 then
			table.insert(near, { o, d })
		end
	end
	table.sort(near, function(a, b)
		return a[2] < b[2]
	end)
	local keep = {}
	for i = 1, min(2, #near) do
		local o = near[i][1]
		keep[o] = true
		if not self.rv[o] then
			self.rv[o] = Snd.engine(Physics.ENGINES[o.setup.swap or o.def.spec.engine], { at = o.view.body })
		end
		self.rv[o]:set(o.car, dt, 0.7)
	end
	for o, e in self.rv do
		if not keep[o] then
			e:stop()
			self.rv[o] = nil
		end
	end
	Snd.drive(me.car, dt, { snow = self.track.def.env == "snow", crowd = if self.track.def.env == "day" or self.track.def.env == "park" then 0.12 else 0 })
end
function Drive:hush()
	if self.eng then
		self.eng:stop()
		self.eng = nil
	end
	for _, e in self.rv or {} do
		e:stop()
	end
	self.rv = {}
	Snd.hush()
end
function Drive:destroy()
	self.gone = true
	self:hush()
	if self.hud then
		self.hud:destroy()
	end
	if self.flagBox then
		self.flagBox:Destroy()
	end
	for _, o in self.others do
		if not o.remote then
			o.view:destroy()
		end
	end
	if self.me then
		self.me.view:destroy()
	end
end
Drive.Career = Career

return Drive
