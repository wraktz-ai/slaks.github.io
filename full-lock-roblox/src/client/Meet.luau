--!nonstrict
--!native
-- Everything with other players in it: the car meet, races that start together, and free runs on the same course.
-- Each device drives its own car and tells the others where it is, fifteen times a second.
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Util = require(Shared.Util)
local Physics = require(Shared.Physics)
local Career = require(Shared.Career)
local Net = require(Shared.Net)
local Courses = require(Shared.Data.Courses)
local Sounds = require(Shared.Data.Sounds)
local Drive = require(script.Parent.Drive)
local Hud = require(script.Parent.Hud)
local Scenes = require(script.Parent.Scenes)
local Snd = require(script.Parent.Snd)
local Ui = require(script.Parent.Ui)
local S = require(script.Parent.MeshKit).S
local new, label, btn, C = Ui.new, Ui.label, Ui.btn, Ui.C
local clamp, lerp, wrapPi, damp = Util.clamp, Util.lerp, Util.wrapPi, Util.damp
local abs, floor, max, min, sin, cos, sqrt, pi, atan2 = math.abs, math.floor, math.max, math.min, math.sin, math.cos, math.sqrt, math.pi, math.atan2
local DT, CAR = Physics.DT, Physics.CAR

local Meet = { LAPS = { park = 3, minami = 2, sakura = 1, harbor = 2, neon = 1, canyon = 1, snow = 2 }, LINES = { "Hello!", "Nice ride!", "Nice slide!", "Follow me", "Line up?", "One more?", "Good race", "Too close!", "Thanks!", "Be right back", "Yes", "No" } }

-- ---------- the wire ----------
-- One car in 24 bytes: time, place, heading, speed, wheels, revs and pedals.
local BYTES, LATE, WRAP = 24, 130, 2 ^ 32
local function now(): number
	return floor(workspace:GetServerTimeNow() * 1000) % WRAP
end
local function age(a: number, b: number): number
	return (a - b + WRAP / 2) % WRAP - WRAP / 2
end
local function pack(c, o): buffer
	local b = buffer.create(BYTES)
	local wx, wz = c:vel()
	buffer.writeu32(b, 0, now())
	buffer.writef32(b, 4, c.x)
	buffer.writef32(b, 8, c.z)
	buffer.writeu16(b, 12, floor(c.psi % (2 * pi) / (2 * pi) * 65536) % 65536)
	buffer.writei16(b, 14, clamp(floor(wx * 100 + 0.5), -32767, 32767))
	buffer.writei16(b, 16, clamp(floor(wz * 100 + 0.5), -32767, 32767))
	buffer.writei8(b, 18, clamp(floor(c.delta * 100 + 0.5), -127, 127))
	buffer.writeu8(b, 19, clamp(floor(c.rpm / c.d.red * 200 + 0.5), 0, 255))
	buffer.writeu8(b, 20, (if c.inp.brake > 0.1 then 1 else 0) + (if c.reverse then 2 else 0) + (if c.off then 4 else 0) + (if c.nosOn then 8 else 0) + (if o.flash then 16 else 0))
	buffer.writeu8(b, 21, clamp(floor(c.slipR * 12 + 0.5), 0, 255))
	buffer.writeu8(b, 22, floor(clamp(c.inp.gas, 0, 1) * 15 + 0.5) + floor(clamp(c.slipF, 0, 15)) * 16)
	buffer.writeu8(b, 23, c.gear)
	return b
end
local function unpack_(b: buffer, o: number)
	local f, g = buffer.readu8(b, o + 20), buffer.readu8(b, o + 22)
	return {
		t = buffer.readu32(b, o), x = buffer.readf32(b, o + 4), z = buffer.readf32(b, o + 8), psi = buffer.readu16(b, o + 12) / 65536 * 2 * pi, vx = buffer.readi16(b, o + 14) / 100, vz = buffer.readi16(b, o + 16) / 100,
		delta = buffer.readi8(b, o + 18) / 100, rpm = buffer.readu8(b, o + 19) / 200, brake = bit32.btest(f, 1), reverse = bit32.btest(f, 2), off = bit32.btest(f, 4), nos = bit32.btest(f, 8), flash = bit32.btest(f, 16), slipR = buffer.readu8(b, o + 21) / 12, gas = g % 16 / 15, slipF = g // 16, gear = buffer.readu8(b, o + 23),
	}
end
Meet.pack, Meet.unpack, Meet.BYTES = pack, unpack_, BYTES

-- Adds other players to a kind of outing.
local function online(Base)
	local K = setmetatable({}, { __index = Base })
	K.__index = K
	function K:load(step)
		self.peers, self.conns, self.sendT = {}, {}, 0
		Base.load(self, step)
		local function on(ev, f)
			table.insert(self.conns, ev.OnClientEvent:Connect(function(...)
				if not self.gone then
					f(...)
				end
			end))
		end
		on(Net.Move, function(b)
			for i = 0, buffer.len(b) // (BYTES + 1) - 1 do
				local at = i * (BYTES + 1)
				local p = self.peers[buffer.readu8(b, at)]
				if p then
					local s = unpack_(b, at + 1)
					local last = p.buf[#p.buf]
					if s.x == s.x and s.z == s.z and abs(s.x) < 20000 and abs(s.z) < 20000 and (not last or age(s.t, last.t) > 0) then
						table.insert(p.buf, s)
						if #p.buf > 8 then
							table.remove(p.buf, 1)
						end
					end
				end
			end
		end)
		on(Net.Crowd, function(what, a)
			if what == "in" then
				self:join(a)
			elseif what == "out" then
				self:part(a)
			end
		end)
		on(Net.News, function(what, ...)
			local f = self["on_" .. what]
			if f then
				f(self, ...)
			end
		end)
	end
	-- Somebody has come in, or has a new look.
	function K:join(card)
		if not CAR[card.id] or card.slot == self.app.slot then
			return
		end
		local p = self.peers[card.slot]
		if p then
			if p.e and (p.card.id ~= card.id or not self.fixed) then
				self:part(card.slot)
			else
				p.card = card
				return
			end
		end
		p = { card = card, buf = {} }
		self.peers[card.slot] = p
		task.spawn(function()
			local e = self:addCar({ id = card.id, setup = card.setup, name = card.name })
			if self.gone or self.peers[card.slot] ~= p then
				e.view:destroy()
				return
			end
			self:adopt(e, card, p)
			table.insert(self.others, e)
			if self.hud and self.hud.dot and self.hud.mapBox then
				self.hud:dot(e)
			end
		end)
	end
	function K:adopt(e, card, p)
		e.remote, e.slot, e.card, p.e = true, card.slot, card, e
		e.car:reset(0, 0, 0)
		e.view.model.Parent = nil
	end
	function K:part(slot: number)
		local p = self.peers[slot]
		self.peers[slot] = nil
		if p and p.e then
			local i = table.find(self.others, p.e)
			if i then
				table.remove(self.others, i)
			end
			if self.hud and self.hud.undot and self.hud.mapBox then
				self.hud:undot(p.e)
			end
			p.e.view:destroy()
		end
	end
	-- Puts the others where they were a moment ago, so there is always a newer place to move towards.
	function K:follow(dt: number)
		local t = now() - LATE
		for _, p in self.peers do
			local e, B = p.e, p.buf
			if e and #B > 0 then
				while #B > 2 and age(t, B[2].t) >= 0 do
					table.remove(B, 1)
				end
				local a, b, c = B[1], B[2], e.car
				local x, z, psi, q
				if b and age(t, a.t) >= 0 then
					local h = max(1, age(b.t, a.t)) / 1000
					local k = clamp(age(t, a.t) / 1000 / h, 0, 1.6)
					local k2, k3 = k * k, k * k * k
					if h > 1.5 or (b.x - a.x) ^ 2 + (b.z - a.z) ^ 2 > 3600 then
						x, z, psi = b.x, b.z, b.psi -- a jump: a new start or a reset
					elseif k <= 1 then
						local h0, h1, h2, h3 = 2 * k3 - 3 * k2 + 1, k3 - 2 * k2 + k, -2 * k3 + 3 * k2, k3 - k2
						x, z = h0 * a.x + h1 * h * a.vx + h2 * b.x + h3 * h * b.vx, h0 * a.z + h1 * h * a.vz + h2 * b.z + h3 * h * b.vz
						psi = a.psi + wrapPi(b.psi - a.psi) * k
					else
						local u = min(0.25, (k - 1) * h)
						x, z, psi = b.x + b.vx * u, b.z + b.vz * u, b.psi + wrapPi(b.psi - a.psi) * min(0.6, k - 1)
					end
					q = if k > 0.5 then b else a
				else
					local u = clamp(age(t, a.t) / 1000, 0, 0.25)
					x, z, psi, q = a.x + a.vx * u, a.z + a.vz * u, a.psi, a
				end
				local turn = if dt > 0 and p.psi then wrapPi(psi - p.psi) / dt else 0
				p.psi = psi
				c.x, c.z, c.psi, c.px, c.pz, c.ppsi = x, z, psi, x, z, psi
				c:setVel(q.vx, q.vz)
				c.delta, c.rpm, c.reverse, c.off, c.nosOn, c.slipR, c.slipF, c.gear, c.r = q.delta, damp(c.rpm, q.rpm * c.d.red, 14, dt), q.reverse, q.off, q.nos, q.slipR, q.slipF, q.gear, clamp(turn, -4, 4)
				c.inp.gas, c.inp.brake = q.gas, if q.brake then 0.8 else 0
				local v = c:speed()
				c.beta = if v > 1.5 and c.vx > 0 then atan2(-c.vy, c.vx) else 0
				local spin = if q.slipR > 1.5 then v + q.slipR else v
				c.angF += (if q.reverse then -v else v) / c.def.tyre.rF * dt
				c.angR += (if q.reverse then -v else spin) / c.def.tyre.rR * dt
				c.dist = (c.dist or 0) + v * dt
				local push = if dt > 0 then (v - (p.v or v)) / dt else 0
				p.v = v
				c.roll, c.pitch = damp(c.roll, clamp(v * c.r * 0.0042, -0.06, 0.06), 8, dt), damp(c.pitch, clamp(-push * 0.003, -0.03, 0.03), 6, dt)
				e.flash = q.flash
				if not e.view.model.Parent then
					e.view.model.Parent = workspace
				end
			end
		end
	end
	function K:frame(dt: number)
		self:follow(dt)
		Base.frame(self, dt)
		self.sendT -= dt
		if self.sendT <= 0 and self.me then
			self.sendT = 1 / 15
			Net.Move:FireServer(pack(self.me.car, self))
		end
	end
	function K:view(dt: number)
		Base.view(self, dt)
		for _, o in self.others do
			if o.remote and o.view.model.Parent then
				self:show(o, 1, dt)
			end
		end
	end
	-- Words and horns of the others.
	function K:peer(slot: number)
		if slot == self.app.slot then
			return self.me
		end
		local p = self.peers[slot]
		return p and p.e
	end
	function K:on_horn(slot: number, on: boolean)
		local e = self:peer(slot)
		if e and on then
			Snd.once(Sounds.HORN, e.view.body, 1, 0.96 + slot % 7 * 0.02)
		end
	end
	function K:on_line(slot: number, i: number)
		local e = self:peer(slot)
		if e and Meet.LINES[i] then
			self:bubble(e, Meet.LINES[i])
		end
	end
	-- Words over a car.
	function K:bubble(e, text: string)
		if e.words then
			e.words:Destroy()
		end
		local b = Instance.new("BillboardGui")
		b.Size, b.StudsOffsetWorldSpace, b.AlwaysOnTop, b.MaxDistance = UDim2.fromOffset(Ui.px(170), Ui.px(38)), Vector3.new(0, (e.def.H + 1.5) * S, 0), true, 260
		new("Frame", { bg = C.white, auto = "XY", round = 9, pad = { 5, 12, 6, 12 }, pos = { 0.5, 0, 0.5, 0 }, at = { 0.5, 0.5 } }, { label(text, { font = "bold", ts = 17, ink = C.bg }) }).Parent = b
		b.Parent = e.view.base
		e.words = b
		task.delay(3.5, function()
			b:Destroy()
		end)
	end
	function K:destroy()
		self.gone = true
		for _, c in self.conns or {} do
			c:Disconnect()
		end
		for _, p in self.peers or {} do
			if p.e then
				p.e.view:destroy()
			end
		end
		Base.destroy(self)
	end
	return K
end

local Company = online(Drive)

-- ---------- a free run with company ----------
-- The others are there to be seen and followed. Cars pass through each other, so nobody can spoil a run.
Meet.Free = Company
function Company.new(app, cfg)
	return Drive.new(app, cfg, Company)
end

-- ---------- a race against players ----------
-- cfg: { mode = "race", online = true, track, rev, laps, grid = cards, slot = place on the grid, startAt = server time }
local Race = setmetatable({}, { __index = Company })
Race.__index = Race
Meet.Race = Race
function Race.new(app, cfg)
	return Drive.new(app, cfg, Race)
end
function Race:load(step)
	Company.load(self, function(k: number, t: string?)
		step(k * 0.9, t)
	end)
	self.fixed = true
	for i, c in self.cfg.grid do
		if c.slot ~= self.app.slot then
			step(0.9 + 0.1 * i / #self.cfg.grid, "Everybody is rolling in")
			local p = { card = c, buf = {} }
			self.peers[c.slot] = p
			local e = self:addCar({ id = c.id, setup = c.setup, name = c.name })
			self:adopt(e, c, p)
			e.seat = i - 1
			table.insert(self.others, e)
		end
	end
	if self.hud then
		self.hud:destroy()
	end
	self.hud = self.app.hud(self)
	self:reset()
	step(1, "Ready")
end
function Race:reset()
	Drive.reset(self)
	for _, o in self.others do
		local i, lat = self:grid(o.seat or 0)
		self:put(o, i, lat)
		o.view.model.Parent = workspace
	end
	self.told, self.sent = false, false
end
function Race:join() end
function Race:part(slot: number)
	local p = self.peers[slot]
	if p and p.e and p.e.done == 0 then
		p.e.out = true
		p.e.view.model.Parent = nil
		p.buf = {}
		self.hud:say(p.card.name .. " has left the race.")
	end
	self.peers[slot] = nil
end
function Race:on_done(slot: number, t: number)
	local e = self:peer(slot)
	if e and e ~= self.me then
		e.done = t
	end
	if self.result then
		self:rank()
	end
end
-- The table at the end. Whoever is still driving is placed by how far they have come.
function Race:rank()
	local r = self.result
	r.table = {}
	for _, o in { self.me, table.unpack(self.others) } do
		if not o.out then
			table.insert(r.table, { name = o.name, id = o.id, me = o == self.me or nil, t = if o.done > 0 then o.done else self.T + max(0.4, (self.laps * self.track.len - o.prog) / max(12, self.track.len * self.laps / self.T)) })
		end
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
function Race:finish()
	if self.state == "done" then
		return
	end
	Net.Shout:FireServer("done", self.T)
	Drive.finish(self)
	self:rank()
end
function Race:recover()
	Drive.recover(self)
end

-- ---------- the lot ----------
local Lot = setmetatable({}, { __index = Company })
Lot.__index = Lot
Meet.Lot = Lot
function Lot.new(app)
	local self = Drive.new(app, { mode = "meet", track = "meet", laps = 0, rivals = {} }, Lot)
	self.laps, self.drift, self.parked, self.calls = 0, true, {}, {}
	return self
end
function Lot:lines() end
-- Regulars who are here every night: different ones every day, the same for everybody.
function Lot:load(step)
	Company.load(self, function(k: number, t: string?)
		step(k * 0.8, t)
	end)
	local app = self.app
	local n = if app.quality.id == "low" then 6 elseif app.quality.id == "med" then 9 else 13
	local day = floor(os.time() / 86400)
	local rnd, bays = Util.rng(day * 31 + 5), Scenes.bays(self.track)
	local L = Career.rivals(min(n, 7), 480, day, 0.6)
	if n > 7 then
		for _, r in Career.rivals(n - 7, 640, day + 1, 0.7) do
			table.insert(L, r)
		end
	end
	for i, r in L do
		step(0.8 + 0.2 * i / #L, "The regulars are parking")
		local b = table.remove(bays, floor(rnd() * #bays) + 1)
		local e = self:addCar({ id = r.id, setup = r.setup, name = r.name, skill = r.skill })
		e.car:reset(b[1], b[2], b[3] + (if rnd() < 0.5 then pi else 0))
		e.car.px, e.car.pz, e.car.ppsi, e.q = e.car.x, e.car.z, e.car.psi, self.track:locate(e.car.x, e.car.z, {}, true)
		e.q.y, e.q.slope = 0, 0
		self:show(e, 1, 0)
		e.view:lights(self.world.night == true and rnd() < 0.4, false, false)
		e.regular, e.rival = true, r
		local c = Physics.boxOf(e.car)
		table.insert(self.parked, { e = e, box = c })
	end
	-- what stands in the way: the edge of the lot and the lamp posts
	local M, B = self.world.limits, {}
	local cx, cz, w, h = (M[1] + M[2]) / 2, (M[3] + M[4]) / 2, (M[2] - M[1]) / 2, (M[4] - M[3]) / 2
	table.insert(B, Physics.block(cx, M[4] + 5, 0, 5, w + 10))
	table.insert(B, Physics.block(cx, M[3] - 5, 0, 5, w + 10))
	table.insert(B, Physics.block(M[1] - 5, cz, 0, h + 10, 5))
	table.insert(B, Physics.block(M[2] + 5, cz, 0, h + 10, 5))
	local ring, hw = self.track.def.ring, self.track.w
	for i = -2, 2 do
		for s = -1, 1, 2 do
			table.insert(B, Physics.block(ring[1] + s * (ring[3] + hw + 6.6), i * 19, 0, 0.18, 0.18))
		end
		table.insert(B, Physics.block(ring[1], i * 15 + 1.3, 0, 0.18, 0.18))
	end
	for _, p in self.parked do
		table.insert(B, p.box)
	end
	self.blocks = B
	step(1, "Ready")
end
function Lot:reset()
	local T, me = self.track, self.me
	self.T, self.acc, self.cd, self.lit, self.state, self.over, self.lapT, self.lapsDone = 0, 0, 0, -1, "run", 0, 0, {}
	self.stuck, self.wrong, self.orb, self.orbY, self.auto, self.held, self.told, self.gap, self.passK, self.kick = 0, 0, 0, 0, nil, false, false, 99, 0, 0
	-- everybody rolls in at a place of their own on the lane round the middle
	self:put(me, floor((self.app.slot * 11 + 6) / T.step) % T.n, 0, 3)
	self.camA, self.swoop, self.cy = me.car.psi, 0, nil
	if self.hud then
		self.hud:clear()
	end
end
function Lot:recover()
	self:reset()
end
function Lot:place(c, q)
	self.track:locate(c.x, c.z, q)
	q.y, q.slope = 0, 0
	c.off, c.surf, c.slope = false, 1, 0
	for _, b in self.blocks or {} do
		Physics.hitBlock(c, b)
	end
end
function Lot:tick()
	local c = self.me.car
	c.guide = nil
	self:place(c, self.me.q)
	c:step(DT)
	-- other players give way a little, so two cars never sit inside each other
	for _, o in self.others do
		if o.remote and o.view.model.Parent then
			local k = o.car
			local x, z, vx, vy, r = k.x, k.z, k.vx, k.vy, k.r
			Physics.collide(c, k)
			k.x, k.z, k.vx, k.vy, k.r, k.hit = x, z, vx, vy, r, 0
			k.px, k.pz = x, z
			self.track:locate(k.x, k.z, o.q)
			o.q.y, o.q.slope = 0, 0
		end
	end
	if c.hit > 0.8 then
		self:bump(c)
	end
	c.hit = 0
	c.touch = 0
	self.T += DT
end
-- The nearest car to a player who has stopped.
function Lot:nearest()
	local c, best, d0 = self.me.car, nil, 49
	if c:speed() > 3 then
		return nil
	end
	local function try(e)
		local d = (e.car.x - c.x) ^ 2 + (e.car.z - c.z) ^ 2
		if d < d0 then
			best, d0 = e, d
		end
	end
	for _, p in self.parked do
		try(p.e)
	end
	for _, o in self.others do
		if o.view.model.Parent then
			try(o)
		end
	end
	return best
end
function Lot:tips() end
function Lot:on_calls(L)
	self.calls = L
	self.callT = os.clock()
	self.hud:board()
end
function Lot:on_say(t: string)
	self.hud:say(t)
end
function Lot:on_respect(name: string, n: number)
	self.app.d.respect = n
	self.hud:pop(name .. " respects you", 0, "gold")
	Snd.ui("good")
end
function Lot:on_gave(name: string)
	self.hud:pop("Respect for " .. name, 0, "good")
end
function Lot:on_race(R)
	self.app:drive({ mode = "race", online = true, track = R.track, rev = R.rev, laps = R.laps, grid = R.grid, slot = R.slot, startAt = R.go, rivals = {} })
end
function Lot:destroy()
	for _, p in self.parked do
		p.e.view:destroy()
	end
	Company.destroy(self)
end

-- ---------- what is drawn over the lot ----------
local LotHud = setmetatable({}, { __index = Hud.Calls })
LotHud.__index = LotHud
function Meet.hud(s)
	local self: any = setmetatable({ s = s, k = 0 }, LotHud)
	local app = s.app
	self.gui = Ui.layer("FullLockHud", 1, "DeviceSafeInsets")
	local lead = min(Ui.lead(), Ui.W * 0.3)
	self.who = label("", { font = "semi", ts = 16 })
	Hud.glass({ auto = "XY", row = 9, pad = { 6, 13, 7, 11 }, pos = { 0, max(15, lead), 0, 11 } }, { Ui.icon("people", 18, C.dim), self.who }).Parent = self.gui
	self.dash = Hud.Dash.new(s, self.gui)
	self:buttons(app, { { "horn", function()
		app.input:call("horn")
	end }, { "talk", function()
		self.lines.Visible = not self.lines.Visible
	end }, { "flag", function()
		self:call()
	end }, { "cam", function()
		app:camera()
	end }, { "pause", function()
		app:pause()
	end } })
	-- things to say
	local L = {}
	for i, t in Meet.LINES do
		L[i] = btn(t, function()
			self.lines.Visible = false
			Net.Shout:FireServer("say", i)
			s:bubble(s.me, t)
		end, { h = 38, ts = 15, p = 11 })
	end
	self.lines = Hud.glass({ size = { 0, 322, 0, 0 }, auto = "Y", pos = { 1, -11, 0, 60 }, at = { 1, 0 }, pad = 9, row = 7, wraps = true, z = 9, Visible = false, alpha = 0.12 }, L)
	self.lines.Parent = self.gui
	self.list = new("Frame", { size = { 0, 300, 0, 0 }, auto = "Y", pos = { 0, 15, 0, 62 }, col = 6 })
	self.list.Parent = self.gui
	self.cardBox = new("Frame", { auto = "XY", pos = { 0.5, 0, 0, 62 }, at = { 0.5, 0 }, z = 6 })
	self.cardBox.Parent = self.gui
	self:calls({ pops = 0.4, big = 0.3, note = 0.3 })
	self:say("Drive up to a car to look at it. The flag calls a race.", 6)
	return self
end
-- Calls a race: everybody in the lot can join it for half a minute.
function LotHud:call()
	local q = self.want or { track = "minami", rev = false, laps = 2 }
	self.want = q
	local tracks, cells, draw = {}, new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", grid = { { 1 / 3, -7 }, 44, 8, 8 } }), nil
	for i, t in Courses.TRACKS do
		tracks[i] = t
	end
	function draw()
		local L = {}
		for i, t in tracks do
			L[i] = Ui.press(new("TextButton", { bg = C.ctl2, round = 6, line = if t.id == q.track then C.red else C.ctl2, lw = 2, Name = t.id }, { label(t.name, { font = "semi", ts = 14.5, size = { 1, -8, 1, 0 }, pos = { 0, 4, 0, 0 }, auto = "None", xa = "Center", wrapped = true }) }), function()
				q.track, q.laps = t.id, Meet.LAPS[t.id]
				draw()
			end)
		end
		Ui.fill(cells, L)
	end
	draw()
	local body = new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 9 }, { cells, (Ui.seg({ { false, "Forward" }, { true, "Reverse" } }, q.rev, function(v)
		q.rev = v
	end)) })
	if Ui.ask({ title = "Call a race", text = "Everybody in the lot can join for half a minute. Then all start together.", body = body, yes = "Call it", w = 430 }) and not self.s.gone then
		Net.Shout:FireServer("call", { track = q.track, rev = q.rev, laps = Meet.LAPS[q.track] })
		Snd.ui("go")
	end
end
-- Races that are being called right now.
function LotHud:board()
	local L = {}
	for i, c in self.s.calls do
		local mine, inn = c.slot == self.s.app.slot, table.find(c.who, self.s.app.name) ~= nil
		local def = nil
		for _, t in Courses.TRACKS do
			def = if t.id == c.track then t else def
		end
		L[i] = Hud.glass({ size = { 1, 0, 0, 0 }, auto = "Y", row = 10, pad = { 9, 9, 9, 13 }, alpha = 0.18 }, {
			new("Frame", { size = { 0, 0, 0, 0 }, auto = "Y", grow = 1, col = 1 }, { label(if mine then "Your race" else c.by .. " calls a race", { font = "bold", ts = 16 }), label(`{def.name}{if c.rev then ", reversed" else ""}, {c.laps} {if c.laps == 1 then "lap" else "laps"}. {#c.who} in.`, { ts = 14, ink = C.dim, wrapped = true }), label("", { font = "num", ts = 13, ink = C.amb, Name = "Left" }) }),
			btn(if mine then "Start" elseif inn then "Leave" else "Join", function()
				Net.Shout:FireServer(if mine then "go" else "join", c.id)
			end, { kind = if inn and not mine then "line" else "red", h = 40 }),
		})
		L[i]:SetAttribute("left", c.left)
	end
	Ui.fill(self.list, L)
end
function LotHud:update(dt: number)
	local s = self.s
	self.k += 1
	self.dash:update()
	if self.k % 20 == 0 then
		local n = 0
		for _, o in s.others do
			n += if o.remote then 1 else 0
		end
		Hud.set(self.who, if n == 0 then "Regulars only" elseif n == 1 then "1 other player" else n .. " other players")
		for _, f in self.list:GetChildren() do
			local l = f:FindFirstChild("Left", true)
			if l then
				Hud.set(l, `Starts in {max(0, floor((f:GetAttribute("left") or 0) - (os.clock() - (s.callT or 0))))} s`)
			end
		end
	end
	if self.k % 12 == 0 then
		local e = s:nearest()
		if e ~= self.near then
			self.near = e
			self:card(e)
		end
	end
	self:fade(dt)
end
-- Who is parked next to you.
function LotHud:card(e)
	Ui.empty(self.cardBox)
	if not e then
		return
	end
	local app, s = self.s.app, self.s
	local r = Physics.rating(e.def, e.setup)
	Hud.glass({ auto = "XY", row = 13, pad = { 8, 9, 8, 15 }, alpha = 0.16 }, {
		new("Frame", { auto = "XY", col = 0 }, { label(e.name .. (if e.card and (e.card.respect or 0) > 0 then `, {e.card.respect} respect` else ""), { font = "bold", ts = 17 }), label(`{e.def.make} {e.def.name}`, { ts = 14, ink = C.dim }) }), Ui.badge(r),
		if e.regular then btn("Race", function()
			local t = Courses.TRACKS[math.random(#Courses.TRACKS)]
			if Ui.ask({ title = `Race {e.name}?`, text = `{t.name}, {Meet.LAPS[t.id]} {if Meet.LAPS[t.id] == 1 then "lap" else "laps"}. {e.name} never turns down a race.`, yes = "Line up" }) and not s.gone then
				app:drive({ mode = "race", track = t.id, laps = Meet.LAPS[t.id], rivals = { { name = e.name, id = e.id, setup = e.setup, skill = e.skill } }, band = 0.12, pace = 0.95, quick = true, lot = true })
			end
		end, { kind = "red", h = 40 }) else btn("Respect", function()
			Net.Shout:FireServer("respect", e.slot)
		end, { kind = "red", icon = "star", h = 40 }),
	}).Parent = self.cardBox
end
Meet.sin, Meet.cos, Meet.sqrt, Meet.lerp = sin, cos, sqrt, lerp

return Meet
