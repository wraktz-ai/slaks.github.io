--!nonstrict
--!native
-- Drift scoring. Drift pays points for free runs; Judge marks a tandem pass out of 100.
local Util = require(script.Parent.Util)
local clamp, smooth, wrapPi, sign = Util.clamp, Util.smooth, Util.wrapPi, Util.sign
local abs, max, min, floor, deg, sin, atan2, sqrt = math.abs, math.max, math.min, math.floor, math.deg, math.sin, math.atan2, math.sqrt

local STEPS = { 0, 2.6, 6, 10.5, 16 } -- seconds of chain needed for x1..x5
local GRADES = { { "S", 0.86, 900 }, { "A", 0.68, 500 }, { "B", 0.46, 220 }, { "C", 0.24, 60 } }
local Score = { GRADES = GRADES, STEPS = STEPS }

local function round(x: number): number
	return floor(x + 0.5)
end

local Drift = {}
Drift.__index = Drift
Score.Drift = Drift

function Drift.new(track)
	local self: any = setmetatable({ track = track, total = 0, best = 0, ev = {}, clips = 0, top = 0, long = 0, mark = {}, corner = nil, slideT = 0, runT = 0, on = false, angle = 0 }, Drift)
	self:drop()
	return self
end
function Drift:drop()
	self.run, self.t, self.gap, self.mult, self.dir, self.wall, self.big = 0, 0, 9, 1, 0, 0, 0
end
function Drift:say(kind: string, pts: number?, extra: any?)
	self.run += pts or 0
	table.insert(self.ev, { type = kind, pts = pts or 0, extra = extra })
end
function Drift:pending(): number
	return round(self.run * self.mult)
end
function Drift:bank()
	local p = self:pending()
	if p >= 50 then
		self.total += p
		self.best = max(self.best, p)
		table.insert(self.ev, { type = "bank", pts = p })
	end
	self:drop()
end
-- q: place on the track, hit: impact speed since the last call
function Drift:update(dt: number, c, q, hit: number)
	local ab, v = abs(c.beta), c:speed()
	local a = deg(ab)
	local on = a > 11 and a < 100 and v > 5.5 and not c.off
	self.runT += dt
	self.on, self.angle = on, if on then a else 0
	if hit > 4.2 and self.gap < 2 then
		local keep = round(self.run * 0.3)
		self.total += keep
		local lost = self:pending() - keep
		self:drop()
		if lost > 200 then
			table.insert(self.ev, { type = "crash", pts = -lost })
		end
	end
	if a >= 100 and v > 3 and self.gap < 2 then
		local had = self:pending()
		self:drop()
		if had > 200 then
			table.insert(self.ev, { type = "spin", pts = -had })
		end
	end
	if on then
		self.t += dt
		self.gap = 0
		self.slideT += dt
		self.long, self.top = max(self.long, self.t), max(self.top, a)
		local g = sign(c.beta)
		if self.dir ~= 0 and g ~= self.dir and a > 16 then
			self:say("switch", 200)
			self.dir = g
		elseif self.dir == 0 then
			self.dir = g
		end
		local f, sp = clamp((a - 8) / 30, 0, 1) + clamp((a - 38) / 55, 0, 0.5), clamp(v / 16, 0.3, 1.9)
		self.run += 165 * f * sp * dt
		local m = 1
		while m < 5 and self.t >= STEPS[m + 1] do
			m += 1
		end
		if m > self.mult then
			self.mult = m
			table.insert(self.ev, { type = "mult", pts = 0, extra = m })
		end
		self.big = if a > 52 then self.big + dt else 0
		if self.big > 0.9 then
			self.big = -4
			self:say("angle", 300)
		end
		local room = min(q.wl - q.lat, q.lat + q.wr) - abs(sin(c.psi - atan2(q.tx, q.tz))) * 2.3 - 0.9
		self.wall = if room < 0.75 and v > 9 then self.wall + dt else min(0, self.wall)
		if self.wall > 0.22 then
			self.wall = -2.5
			self:say("wall", 350)
		end
	elseif self.gap < 9 then
		self.gap += dt
		if self.gap > 1.5 then
			self:bank()
		end
	end
	self:corners(dt, c, q, on, a)
end
-- Marks each bend for angle and for how close the car passes the clipping point.
function Drift:corners(dt: number, c, q, on: boolean, a: number)
	local T = self.track
	local k = 0
	for i, z in T.corners do
		if (q.i - z.i0) % T.n <= (z.i1 - z.i0) % T.n then
			k = i
			break
		end
	end
	if self.corner and self.corner.k ~= k then
		local z = self.corner
		self.corner = nil
		if z.d > 6 then
			local s, g = z.s / z.d, nil
			for _, x in GRADES do
				if s >= x[2] then
					g = x
					break
				end
			end
			if g and self.gap < 1.5 then
				self:say("corner", g[3], { grade = g[1], n = z.k })
			end
			self.mark[z.k] = if g then g[1] else "D"
		end
	end
	if k == 0 then
		return
	end
	local z = T.corners[k]
	if not self.corner then
		self.corner = { k = k, s = 0, d = 0, clip = false }
	end
	local w, step = self.corner, c:speed() * dt
	w.d += step
	if on and sign(c.beta) == z.dir then
		w.s += step * clamp((a - 8) / 27, 0, 1)
	end
	if not w.clip and abs(((q.i - z.apex + T.n * 1.5) % T.n) - T.n / 2) <= 4 then
		local d = q.hw - q.lat * z.dir - 1.1 - abs(sin(c.beta)) * 1.1
		if on and d < 2 then
			w.clip = true
			self.clips += 1
			self:say("clip", round((150 + 350 * clamp(1 - max(0, d) / 2, 0, 1)) / 10) * 10, { k = k })
		end
	end
end
function Drift:finish(): number
	self:bank()
	return self.total
end

-- Tandem judging. line: the drift line both cars are compared with.
local Judge = {}
Judge.__index = Judge
Score.Judge = Judge
function Judge.new(track, line, role: string, form: number?)
	return setmetatable({ track = track, line = line, role = role, form = form or 1, w = 0, A = 0, L = 0, S = 0, pen = 0, ev = {}, near = 0, cool = 0, spun = false }, Judge)
end
-- me/other: { v, beta, x, z }, q: my place
function Judge:update(dt: number, me, q, other, hit: number?, off: boolean?)
	self.cool = max(0, self.cool - dt)
	local h = hit or 0
	if h > 3 and self.cool == 0 then
		self.cool = 1.6
		self.pen += clamp(h * 0.55, 2, 5)
		table.insert(self.ev, "hit")
	end
	if abs(me.beta) > 1.75 and me.v > 2 and not self.spun then
		self.spun = true
		self.pen += 18
		table.insert(self.ev, "spin")
	end
	if abs(me.beta) < 0.3 then
		self.spun = false
	end
	if off then
		self.pen += dt * 6
	end
	local T, z = self.track, nil
	for _, c in T.corners do
		if (q.i - c.i0) % T.n <= (c.i1 - c.i0) % T.n then
			z = c
			break
		end
	end
	if not z then
		return
	end
	local st, a, same = max(me.v, 3) * dt, abs(deg(me.beta)), sign(me.beta) == z.dir
	self.w += st
	local ang = if same then clamp((a - 8) / 26, 0, 1) else 0
	if self.role == "lead" then
		local i = q.i % T.n * 4
		self.A += st * ang
		self.L += st * clamp(1.25 - abs(q.lat - buffer.readf32(self.line.e, i)) / (q.hw * 0.95), 0, 1) * (if same or a < 10 then 1 else 0.4)
		self.S += st * clamp(me.v / max(8, buffer.readf32(self.line.v, i)) * 1.02, 0, 1)
	else
		local d = sqrt((me.x - other.x) ^ 2 + (me.z - other.z) ^ 2)
		self.near = clamp(1.12 - max(0, d - 5.5) / 13, 0, 1)
		self.A += st * ang
		self.L += st * self.near
		self.S += st * clamp(1.2 - abs(deg(wrapPi(me.beta - other.beta))) / 46, 0, 1) * smooth(4, 14, a)
	end
end
function Judge:score(): number
	local w = self.w
	if w < 1 then
		return 0
	end
	local s = if self.role == "lead" then 0.42 * self.A + 0.28 * self.L + 0.3 * self.S else 0.28 * self.A + 0.46 * self.L + 0.26 * self.S
	return clamp(round((s / w * 100 * self.form - self.pen) * 10) / 10, 0, 100)
end

return Score
