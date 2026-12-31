--!nonstrict
--!native
-- Drag racing: how a car leaves the line, when to change gear, the driver in the other lane, and what a run is worth.
local Util = require(script.Parent.Util)
local Physics = require(script.Parent.Physics)
local clamp, lerp, smooth = Util.clamp, Util.lerp, Util.smooth
local abs, max, min, pi = math.abs, math.max, math.min, math.pi

local Drag = {
	GRIP = 1.3, -- glue on the start line makes the strip stickier than any road
	DIST = { { 201.17, "1/8 mile" }, { 402.34, "1/4 mile" }, { 804.67, "1/2 mile" } },
	MARKS = { 18.29, 100.58, 201.17, 304.8, 402.34, 804.67 }, -- 60 ft, 330 ft, 1/8, 1000 ft, 1/4, 1/2 mile
	HEAT = { cold = 30, lo = 84, hi = 106, max = 136 }, -- tyre temperature in °C; best grip between lo and hi
	HALF = { launch = { 0.035, 0.09 }, shift = { 0.022, 0.06 } }, -- half widths of the perfect and the good window
}

function Drag.flag()
	return { rl = 0, clutch = 0, spin = 0, bog = 0, pw = 1 }
end
-- Engine speed for the best start, as a share of the redline. Big power on two wheels wants a gentle hand, small engines need every rev.
function Drag.launchPoint(d): number
	local k = d.red * pi / 30 / d.vg[1]
	local push, hold = d.nm * 1.06 * k * 0.88 / d.kg / 9.81, d.muR * Drag.GRIP * (if d.awdF ~= 0 then 0.98 else 0.66)
	return clamp(0.8 - 0.3 * smooth(0.75, 2.4, push / hold) + (if d.turbo > 0.2 then 0.03 else 0), 0.46, 0.8)
end
-- Where the next gear starts to pull harder than this one. One entry per gear, first gear first.
function Drag.shiftPoints(d): { number }
	local out = {}
	for g = 1, d.gears - 1 do
		local v, w = d.vg[g], d.vg[g + 1]
		out[g] = 0.955
		local x = 0.6
		while x < 0.955 do
			if d.torque(x) / v <= d.torque(x * v / w) / w then
				out[g] = x
				break
			end
			x += 0.005
		end
	end
	return out
end
-- Puts what the driver did into the car. rl: revs at the start, best: where they should have been.
function Drag.launch(car, rl: number, best: number): string
	local S, H = car.strip, Drag.HALF.launch
	local e = rl - best
	local over, under = clamp((e - H[1]) / 0.22, 0, 1), clamp((-e - H[1]) / 0.3, 0, 1)
	S.rl, S.clutch = rl * car.d.red, 1
	S.spin = if over > 0 then 1.5 + over * 12 else 0
	S.bog = if under > 0 then 0.18 + under * 0.52 elseif over > 0 then 0.1 + over * 0.24 else 0
	car.gear = 0
	car.boost = max(car.boost, smooth(0.3, 0.7, rl))
	return if abs(e) <= H[1] then "perfect" elseif abs(e) <= H[2] then "good" elseif e > 0 then "spin" else "bog"
end
-- Warm rubber sticks best; cold slides and cooked goes greasy.
function Drag.tyreGrip(w: number): number
	return lerp(0.84, 1, smooth(0, 0.85, w)) * (1 - 0.1 * smooth(1.12, 1.4, w))
end
-- The trouble a bad start causes fades over the first two seconds.
function Drag.settle(car, dt: number, warm: number?)
	local S = car.strip
	S.spin = max(0, S.spin - dt * (2.2 + S.spin * 0.7))
	S.bog = max(0, S.bog - dt * 0.42)
	car.surf = Drag.GRIP * Drag.tyreGrip(warm or 1) * (if S.spin > 1 then 0.9 else 1)
end
local QUICK = { perfect = 0.55, good = 0.8, late = 1.15, early = 1 }
function Drag.shiftUp(car, best: { number }): string?
	local g = car.gear
	if g >= car.d.gears - 1 or car.shiftT > 0 then
		return nil
	end
	local H, x = Drag.HALF.shift, car.rpm / car.d.red
	local e = x - best[g + 1]
	local a = abs(e)
	local how = if a <= H[1] or (e > 0 and x < 0.975) then "perfect" elseif a <= H[2] then "good" elseif e > 0 then "late" else "early"
	car:shift(1)
	car.shiftT = car.d.shift * QUICK[how]
	return how
end

-- The driver in the other lane, also used to work out what a car can do.
-- rt: reaction, lq: how far off the ideal revs, miss: how far off each change
local Pilot = {}
Pilot.__index = Pilot
Drag.Pilot = Pilot
function Pilot.new(car, o)
	o = o or {}
	local miss = o.miss or function(_)
		return 0
	end
	return setmetatable({ car = car, rt = o.rt or 0, lq = o.lq or 0, miss = miss, best = Drag.shiftPoints(car.d), lp = Drag.launchPoint(car.d), go = false, m = miss(0), warm = o.warm or 1 }, Pilot)
end
function Pilot:leave(): string
	self.go = true
	return Drag.launch(self.car, clamp(self.lp + self.lq, 0.3, 0.99), self.lp)
end
function Pilot:think(dt: number)
	local c = self.car
	local u = c.inp
	u.gas, u.brake, u.nos = 1, 0, if c.d.nitro ~= 0 and c.gear >= 1 and c.nos > 0 then 1 else 0
	Drag.settle(c, dt, self.warm)
	if c.shiftT <= 0 and c.gear < c.d.gears - 1 and c.rpm / c.d.red >= min(0.975, self.best[c.gear + 1] + self.m) then
		Drag.shiftUp(c, self.best)
		self.m = self.miss(c.gear)
	end
end

-- Drives a car down the strip on paper. Returns the time and speed at each mark.
function Drag.run(def, setup, dist_: number?, opt)
	local dist, o = dist_ or 402.34, opt or {}
	local c = Physics.Car.new(def, setup, false, { auto = false, tcs = true, assist = 0 })
	c.strip = Drag.flag()
	c.strip.pw = o.pw or 1
	local p = Pilot.new(c, o)
	p.warm = o.warm or 1
	p:leave()
	local t, dt, at = 0, o.dt or Physics.DT, {}
	while c.z < dist and t < 40 do
		p:think(dt)
		local z = c.z
		c:step(dt)
		t += dt
		for i, m in Drag.MARKS do
			if z < m and c.z >= m and m <= dist + 1 then
				at[i] = t - (c.z - m) / max(1, c.vx)
			end
		end
	end
	return { at = at, et = t - (c.z - dist) / max(1, c.vx), v = c.vx }
end

return Drag
