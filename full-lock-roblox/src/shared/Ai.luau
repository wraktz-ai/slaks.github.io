--!nonstrict
--!native
--!optimize 2
-- Computer drivers. Racers use the same physics as the player; the tandem partner follows a drawn drift line.
local Util = require(script.Parent.Util)
local Physics = require(script.Parent.Physics)

local clamp, lerp, smooth, damp, wrapPi, sign = Util.clamp, Util.lerp, Util.smooth, Util.damp, Util.wrapPi, Util.sign
local abs, sqrt, sin, cos, atan2, min, max, floor, rad, exp = math.abs, math.sqrt, math.sin, math.cos, math.atan2, math.min, math.max, math.floor, math.rad, math.exp
local get, set = buffer.readf32, buffer.writef32
local G, DT, Car = Physics.G, Physics.DT, Physics.Car

local Ai = {}

local function round(x: number): number
	return floor(x + 0.5)
end

-- Shared per-track line data, worked out once.
local function lineFor(track)
	if not track.line then
		local e = track:racingLine(1.5)
		track.line = { e = e, k = track:lineCurvature(e) }
	end
	return track.line
end
Ai.lineFor = lineFor

-- Sideways acceleration that would carry the car along a line up ahead. Feeds the drift line aid.
local gt: any = {}
function Ai.guideFor(track, line, c, q): number?
	local v = c:speed()
	if v < 5 then
		return nil
	end
	local f = q.fi + (6 + v * 0.55) / track.step
	track:fill(gt, f)
	local off = get(line.e, round(f) % track.n * 4)
	local tx, tz = gt.x + gt.tz * off - c.x, gt.z - gt.tx * off - c.z
	local wx, wz = c:vel()
	local err = wrapPi(atan2(tx, tz) - atan2(wx, wz))
	return 2 * sin(clamp(err, -1.3, 1.3)) / sqrt(tx * tx + tz * tz) * v * v
end

-- ---------- racers ----------
local Racer = {}
Racer.__index = Racer
Ai.Racer = Racer

function Racer.new(car, track, opt)
	local o = opt or {}
	local self: any = setmetatable({ car = car, track = track, skill = o.skill or 0.9, name = o.name, line = lineFor(track), q = {}, t = {}, lane = 0, laneT = 0, stuck = 0, wob = math.random() * 9, boost = 1, lap = 0, prog = 0, go = nil }, Racer)
	self:plan()
	return self
end
function Racer:plan()
	local d, tg, sk = self.car.d, self.track.grip, self.skill
	local mu = min(d.muF, d.muR) * tg
	self.v = self.track:speedProfile(self.line.k, {
		ay = mu * G * lerp(0.58, 0.88, sk) * (if tg < 0.8 then 0.9 else 1),
		brake = mu * G * lerp(0.55, 0.82, sk),
		top = d.top,
		acc = function(v)
			return min(mu * G * (if d.awdF == 1 then 0.5 elseif d.awdF ~= 0 then 0.9 else 0.55), max(0.3, (d.hp * 745.7 * 0.8 / max(v, 6) - d.drag * v * v) / d.kg))
		end,
	})
end
-- cars: everything on the track
function Racer:think(dt: number, cars)
	local c, tr = self.car, self.track
	local q, v = tr:locate(c.x, c.z, self.q), c:speed()
	local cvx, cvz = c:vel()
	self.wob += dt
	-- ---- room to pass ----
	local want, slow, base = 0, 1, get(self.line.e, q.i * 4)
	for _, o in cars do
		if o == c then
			continue
		end
		local dx, dz = o.x - c.x, o.z - c.z
		local al, side = dx * q.tx + dz * q.tz, dx * q.tz - dz * q.tx
		if al < -4 or al > 6 + v * 0.75 then
			continue
		end
		local ox, oz = o:vel()
		local cl = v - (ox * q.tx + oz * q.tz)
		if al > 5 and cl < 0.3 then
			continue
		end
		if abs(side) < 2.5 then
			local sg = if side < 0 then -1 else 1
			local room = if side > 0 then q.lat - 1.2 + q.hw else q.hw - q.lat - 1.2
			want = side + (if room > 2.2 then -sg else sg) * 2.7 + q.lat - base
			if al < 7 + cl and abs(side) < 1.9 and al > 2 then
				slow = min(slow, 0.86)
			end
		elseif abs(al) < 4.8 and abs(side) < 3.1 then
			want = q.lat - base - sign(side) * 0.8
		end
	end
	self.laneT = want
	self.lane = damp(self.lane, want, if want ~= 0 then 2.2 else 0.8, dt)
	-- ---- steer at a point up the road ----
	local a = q.fi + clamp(4.5 + v * 0.42, 6, 26) / tr.step
	local t = tr:fill(self.t, a)
	local ia, lim = round(a) % tr.n, t.hw - 1.3
	local off = clamp(get(self.line.e, ia * 4) + self.lane + sin(self.wob * 0.5) * 0.25 * (1 - self.skill), -lim, lim)
	local tx, tz = t.x + t.tz * off - c.x, t.z - t.tx * off - c.z
	local dist, course = sqrt(tx * tx + tz * tz), if v > 2 then atan2(cvx, cvz) else c.psi
	local err = wrapPi(atan2(tx, tz) - course)
	local ay = clamp(2 * sin(clamp(err, -1.4, 1.4)) / dist * v * v, -30, 30)
	local qx = clamp(ay / (c.d.muF * tr.grip * G), -1, 1)
	local st = sign(qx) * (1 - sqrt(1 - abs(qx))) * 0.98 + err * 0.35 * (1 - smooth(6, 16, v)) * 3
	-- ---- speed ----
	local look, edge = round(q.fi + (1.5 + v * 0.12) / tr.step) % tr.n, if abs(q.lat) > q.hw then 0.8 else 1
	local vt, gas, brake = get(self.v, look * 4) * slow * edge * self.boost, 0, 0
	local dv = vt - v
	if dv > -0.4 then
		gas = clamp(0.35 + dv * 0.7, 0, 1)
	elseif dv < -1 then
		brake = clamp(-dv * 0.28, 0, 1)
	end
	gas *= 1 - 0.75 * clamp(c.d.hp / c.d.kg / 0.4, 0, 1) * abs(qx) ^ 1.5
	if abs(err) > 0.5 and v > 9 then
		gas = min(gas, 0.35)
	end
	local u = c.inp
	u.steer, u.gas, u.brake, u.hand = clamp(st, -1, 1), gas, brake, 0
	u.nos = if c.d.nitro ~= 0 and gas > 0.95 and abs(get(self.line.k, look * 4)) < 0.004 and v > 18 then 1 else 0
	-- ---- unstick ----
	local along = cvx * q.tx + cvz * q.tz
	self.stuck = if along < 1.5 and self.go ~= false then self.stuck + dt else max(0, self.stuck - dt * 2)
	if self.stuck > 2.2 then
		local px, _, pz = tr:beside(q, clamp(q.lat, -q.hw + 1.5, q.hw - 1.5))
		local free = true
		for _, k in cars do
			if k ~= c and (k.x - px) ^ 2 + (k.z - pz) ^ 2 < 25 then
				free = false
			end
		end
		if free then
			c:reset(px, pz, atan2(q.tx, q.tz), 7)
			self.stuck = 0
		end
	end
end

-- ---------- drift line ----------
-- Lateral position, slip angle and speed for a car sliding the whole lap. Angle leads each bend and swaps sides between them.
local function smoothed(a: buffer, n: number, r: number): buffer
	local o, s = buffer.create(n * 4), 0
	for i = -r, r do
		s += get(a, i % n * 4)
	end
	for i = 0, n - 1 do
		set(o, i * 4, s / (2 * r + 1))
		s += get(a, (i + r + 1) % n * 4) - get(a, (i - r) % n * 4)
	end
	return o
end
local function driftLine(track, o_)
	local o = o_ or {}
	local angle, ay, vMax, vMin, n, step = o.angle or rad(38), o.ay or 8.2, o.vMax or 27, o.vMin or 8.5, track.n, track.step
	if not track.wide then
		track.wide = track:racingLine(1.9)
	end
	local e0, raw, e = track.wide, buffer.create(n * 4), buffer.create(n * 4)
	local lead = round(5 / step)
	for _, c in track.corners do
		local N, A = (c.i1 - c.i0) % n, angle * clamp(1.2 - c.R / 170, 0.45, 1)
		for j = -lead, N - round(3 / step) - 1 do
			set(raw, (c.i0 + j) % n * 4, c.dir * A)
		end
	end
	-- short gaps between bends are carried through as a held slide or a quick switch
	local b = smoothed(smoothed(raw, n, round(7 / step)), n, round(5 / step))
	for i = 0, n - 1 do
		set(e, i * 4, get(e0, i * 4) * 0.85)
	end
	local es = smoothed(e, n, 4)
	local k = track:lineCurvature(es)
	local v = track:speedProfile(k, { ay = ay * track.grip, brake = 5.5, top = vMax, acc = function()
		return 3.6
	end })
	for i = 0, n - 1 do
		set(v, i * 4, max(get(v, i * 4), vMin))
	end
	return { e = es, b = b, v = smoothed(v, n, 3), k = k }
end
Ai.driftLine = driftLine

-- The tandem partner. As lead it runs the line at its own pace; as chaser it hangs off the player's door.
local Tandem = {}
Tandem.__index = Tandem
Ai.Tandem = Tandem

function Tandem.new(car, track, opt)
	local sk = (opt and opt.skill) or 0.7
	return setmetatable({ car = car, track = track, skill = sk, line = driftLine(track, { angle = lerp(rad(28), rad(44), sk), ay = lerp(7, 9.2, sk), vMax = lerp(21, 29, sk) }), fi = 0, v = 0, lat = 0, b = 0, bv = 0, push = 0, q = {}, scale = 1 }, Tandem)
end
function Tandem:place(fi: number, lat: number?)
	self.fi, self.lat, self.v, self.b = fi, lat or 0, 0, 0
	self:move(0)
end
function Tandem:sample(A: buffer, fi: number): number
	local i, n = floor(fi), self.track.n
	local a, b = get(A, i % n * 4), get(A, (i + 1) % n * 4)
	return a + (b - a) * (fi - i)
end
function Tandem:lead(dt: number, go: boolean)
	local L = self.line
	local vt = if go then self:sample(L.v, self.fi + self.v * 0.1 / self.track.step) * self.scale else 0
	self.v += clamp(vt - self.v, -7 * dt, 4.6 * dt)
	self:run(dt, self:sample(L.e, self.fi), self:sample(L.b, self.fi), 2.2)
end
-- p: player's place on track { fi, lat, hw }, pv: speed, pb: slip angle; gap in metres (centre to centre)
function Tandem:chase(dt: number, p, pv: number, pb: number, gap: number)
	local n = self.track.n
	local d = (p.fi - self.fi + n / 2) % n - n / 2
	d *= self.track.step
	local vt = clamp(pv + clamp((d - gap) * 0.9, -7, 9), 0, 40)
	self.v += clamp(vt - self.v, -11 * dt, lerp(6.5, 9, self.skill) * dt)
	local own, side = self:sample(self.line.b, self.fi), self:sample(self.line.e, self.fi)
	self:run(dt, clamp(lerp(side, p.lat, 0.35), -p.hw + 1.5, p.hw - 1.5), lerp(own, pb, 0.45), 1.8)
end
function Tandem:run(dt: number, lat: number, b: number, kl: number)
	self.push = damp(self.push, 0, 1.5, dt)
	self.lat = damp(self.lat, lat + self.push, kl, dt)
	self.bv = lerp(self.bv, (b * smooth(5, 11, self.v) - self.b) * 6.5, 1 - exp(-7 * dt))
	self.b += self.bv * dt
	self:move(dt)
end
function Tandem:move(dt: number)
	local tr, c = self.track, self.car
	local q = tr:fill(self.q, self.fi)
	local cur = 1 - self.lat * q.k
	self.fi += self.v * dt / (max(0.3, cur) * tr.step)
	if self.fi > tr.n then
		self.fi -= tr.n
	end
	tr:fill(q, self.fi)
	local px, pz = q.x + q.tz * self.lat, q.z - q.tx * self.lat
	local dx, dz = px - c.x, pz - c.z
	local course = if dt > 0 and dx * dx + dz * dz > 0.0004 then atan2(dx, dz) else atan2(q.tx, q.tz)
	local psi, v, b = course + self.b, self.v, self.b
	c.px, c.pz, c.ppsi = c.x, c.z, c.psi
	c.r = if dt > 0 then clamp(wrapPi(psi - c.psi) / dt, -4, 4) else 0
	c.x, c.z, c.psi, c.vx, c.vy, c.beta, c.ay, c.slope = px, pz, psi, v * cos(b), -v * sin(b), b, v * v * q.k, q.slope
	q.lat = self.lat
	local ab, hold = abs(b), v / max(0.5, cos(b))
	c.wr, c.wf = lerp(v, hold * 1.25 + 1, smooth(0.1, 0.35, ab)), c.vx
	c.slipR, c.slipF, c.sliding = sqrt((c.wr - c.vx) ^ 2 + c.vy ^ 2), ab * 2, smooth(rad(9), rad(20), ab) * smooth(2.5, 7, v)
	c.delta = damp(c.delta, clamp(-b * 0.85 + q.k * 2.6 * (1 - c.sliding), -c.d.lock, c.d.lock), 14, dt)
	c.angF += c.wf / c.def.tyre.rF * dt
	c.angR += c.wr / c.def.tyre.rR * dt
	c.roll, c.pitch = damp(c.roll, clamp(c.ay * 0.008, -0.08, 0.08), 6, dt), damp(c.pitch, -0.008, 5, dt)
	local g = 0
	while g < c.d.gears - 1 and hold > c.d.vg[g + 1] * 0.86 do
		g += 1
	end
	c.gear, c.rpm, c.inp.gas, c.boost = g, clamp(c.wr / c.d.vg[g + 1], 0.15, 1) * c.d.red, if v > 1 then 0.8 else 0, 0.7
end

-- Drives a car round in a slide using only the normal controls. Takes over after the finish and in the title show.
local DriftBot = {}
DriftBot.__index = DriftBot
Ai.DriftBot = DriftBot

function DriftBot.new(car, track, opt)
	local o = opt or {}
	return setmetatable({ car = car, track = track, line = driftLine(track, { angle = min(car.d.lock * 0.9, rad(46)), ay = o.ay or 7.6, vMax = o.vMax or 26 }), q = {}, t = {}, stuck = 0, hb = 0, st = 0, resets = 0 }, DriftBot)
end
function DriftBot:think(dt: number)
	local c, tr, L = self.car, self.track, self.line
	local n, step = tr.n, tr.step
	local q, v = tr:locate(c.x, c.z, self.q), c:speed()
	local cvx, cvz = c:vel()
	local b, vt = get(L.b, round(q.fi + (1 + v * 0.3) / step) % n * 4), get(L.v, round(q.fi + (1 + v * 0.18) / step) % n * 4)
	local f = q.fi + (5 + v * 0.5) / step
	local t, off = tr:fill(self.t, f), get(L.e, round(f) % n * 4)
	local tx, tz = t.x + t.tz * off - c.x, t.z - t.tx * off - c.z
	local err = wrapPi(atan2(tx, tz) - (if v > 2 then atan2(cvx, cvz) else c.psi)) -- + = need to go left
	local st, gas, hand, brake, big = 0, 1, 0, 0, min(c.d.lock * 0.98, rad(56))
	if abs(b) > 0.12 and v > 7 then
		local g = sign(b)
		st = g * clamp(abs(b) / big + 0.12, 0, 1) ^ 1.25 + g * clamp(err * g * 1.6, -0.6, 0.3)
		if c.beta * g < 0.16 and v > 11 and self.hb < -1.2 then
			self.hb = 0.26
		end
	else
		st = clamp(err * 2.6, -1, 1)
	end
	st = clamp(st, -1, 1)
	self.st += clamp(st - self.st, -6 * dt, 6 * dt)
	self.hb -= dt
	if self.hb > 0 and v > 9 then
		hand = 1
	end
	local dv = vt - v
	if dv < -0.8 then
		gas = clamp(1 + dv * 0.3, 0.25, 1)
		if dv < -3 then
			brake = clamp(-dv * 0.1, 0, 0.7)
		end
	end
	local u = c.inp
	u.steer, u.gas, u.brake, u.hand, u.nos = self.st, gas, brake, hand, 0
	self.stuck = if cvx * q.tx + cvz * q.tz < 1.5 then self.stuck + dt else 0
	if self.stuck > 1.6 then
		c:reset(q.x, q.z, atan2(q.tx, q.tz), 8)
		self.stuck = 0
		self.resets += 1
	end
end

-- One flying lap by a tidy computer driver: sets the medal times. Laps are remembered. `rest` is called now and then so the picture keeps moving.
local laps: { [string]: number } = {}
function Ai.refLap(def, setup, track, rest: (() -> ())?): number
	local key = Ai.setupKey(def, setup) .. "|" .. track.def.id .. tostring(not not track.def.reverse)
	if laps[key] then
		return laps[key]
	end
	local c = Car.new(def, setup)
	local r, q, s = Racer.new(c, track, { skill = 0.86 }), {}, track:fill({}, track.n - 40)
	r.wob = 0
	c:reset(s.x, s.z, atan2(s.tx, s.tz), 15)
	local t, n, from, last, lap = 0, 0, nil, nil, 120
	while t < 400 do
		r:think(DT, { c })
		track:locate(c.x, c.z, q)
		c:walls(q)
		local over = abs(q.lat) - q.hw - 0.9
		c.surf = track.grip * (if over > 0 then track.def.off else 1)
		c.slope = q.slope * cos(c.psi - atan2(q.tx, q.tz))
		c:step(DT)
		c.hit = 0
		t += DT
		if last and last > track.len * 0.75 and q.s < track.len * 0.25 then
			if from then
				lap = t - from
				break
			end
			from = t
		end
		last = q.s
		n += 1
		if rest and n % 200 == 0 then
			rest()
		end
	end
	laps[key] = lap
	return lap
end
-- A name for a set-up: the same text for the same parts and tune.
function Ai.setupKey(def, setup): string
	local out = { def.id, tostring(setup.swap) }
	for _, k in { "parts", "tune", "kit", "stance" } do
		local t, keys = setup[k] or {}, {}
		for name in t do
			table.insert(keys, name)
		end
		table.sort(keys)
		for _, name in keys do
			table.insert(out, k .. name .. "=" .. tostring(t[name]))
		end
	end
	return table.concat(out, ",")
end

return Ai
