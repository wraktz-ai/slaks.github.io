--!nonstrict
--!native
--!optimize 2
-- How a car drives. Planar rigid body on two axles with combined-slip tyres, engine, gearbox and driver aids.
-- Body frame: vx forward, vy left, r = yaw rate (left positive). Runs at a fixed 120 steps a second, in metres.
-- The same model as the web game, number for number.
local Util = require(script.Parent.Util)
local Engines = require(script.Parent.Data.Engines)
local CarList = require(script.Parent.Data.Cars)

local clamp, lerp, smooth, damp, curve, wrapPi, sign = Util.clamp, Util.lerp, Util.smooth, Util.damp, Util.curve, Util.wrapPi, Util.sign
local abs, sqrt, sin, cos, atan2, min, max, floor, rad, deg, pi, exp, log = math.abs, math.sqrt, math.sin, math.cos, math.atan2, math.min, math.max, math.floor, math.rad, math.deg, math.pi, math.exp, math.log

local G, DT = 9.81, 1 / 120
local ENGINES, SWAPS, PARTS = Engines.ENGINES, Engines.SWAPS, Engines.PARTS

local Physics = { G = G, DT = DT, ENGINES = ENGINES, SWAPS = SWAPS, PARTS = PARTS, CARS = CarList, CAR = {} :: { [string]: any } }
for _, c in CarList do
	Physics.CAR[c.id] = c
end

export type Setup = { [string]: any }
export type Input = { steer: number, gas: number, brake: number, hand: number, nos: number }

local PRICE = { 0, 1, 2.1, 3.8, 6.2 }
function Physics.partPrice(def, key: string, lv: number): number
	local p = PARTS[key]
	return floor((p.base + p.cost * min(def.price, 400000)) * PRICE[lv + 1] / 50 + 0.5) * 50
end
function Physics.defaultTune()
	return { gear = 0, bal = 0, bias = 0, steer = 0.5, boost = 0.5 }
end

local HP, TB, EC, KG = { 1, 1.12, 1.26, 1.42, 1.62 }, { 1, 1.12, 1.27, 1.46 }, { 1, 1.04, 1.085, 1.14 }, { 1, 0.95, 0.9, 0.84 }
local TYRE, LOCK, SHIFT, NITRO, NOSHP = { 0, 0.07, 0.14, 0.21, 0.3 }, { 40, 47, 54, 62 }, { 0.26, 0.19, 0.12, 0.06 }, { 0, 1, 1.5, 2.2 }, { 0, 70, 130, 230 }
local WING = { none = 0, stock = 0.18, duck = 0.12, street = 0.22, gt = 0.55, swan = 0.65, mega = 0.95 }
local FRONT = { stock = 0, lip = 0.12, split = 0.4 }
local WIDE = { stock = 0, wide = 0.02, bolt = 0.03 }
local NONE = {}

-- Turns a car and its setup into the numbers the simulation runs on.
local function derive(def, setup: Setup?, drift: boolean?)
	local s: any = setup or NONE
	local p, st, kit = s.parts or NONE, s.stance or NONE, s.kit or NONE
	local t = Physics.defaultTune()
	for k, v in s.tune or NONE do
		t[k] = v
	end
	local function lv(k: string): number
		return p[k] or 0
	end
	local sp = def.spec
	local eng = ENGINES[s.swap or sp.engine]
	local base, stockE = if s.swap then eng else sp, ENGINES[sp.engine]
	local mul = HP[lv("engine") + 1] * TB[lv("turbo") + 1] * EC[lv("ecu") + 1] * lerp(0.96, 1.04, if lv("turbo") ~= 0 or eng.turbo ~= 0 then t.boost else 0.5)
	local hp, nm = base.hp * mul, base.nm * mul
	local help = if drift then 1 + 0.35 * clamp(1 - hp / sp.kg / 0.24, 0, 1) else 1.06
	local kgFix = if s.swap then eng.kg - stockE.kg else 0
	local kg, turbo = (sp.kg + kgFix) * KG[lv("weight") + 1] + 75, clamp((eng.turbo or 0) + lv("turbo") * 0.1, 0, 0.6)
	local bal = clamp(sp.bal + (if sp.bal > 0.48 then kgFix / 9000 else -kgFix / 9000), 0.38, 0.6)
	local wing, frontAero, wide = WING[kit.wing or "none"] or 0, FRONT[kit.front or "stock"] or 0, WIDE[kit.wide or "stock"] or 0
	local tierGrip = 0.98 + (def.tier - 1) * 0.045
	local mu = tierGrip + TYRE[lv("tyres") + 1] + lv("susp") * 0.022 + wide - abs((st.camber or 1.5) - 2) * 0.006
	-- A race setup with worn stock parts still needs somewhere to go: top speed follows the cube root of power.
	local top, red = sp.top / 3.6 * (hp / sp.hp) ^ (1 / 3), eng.red + lv("engine") * 120
	local w = red * pi / 30
	local n = sp.gears or (if def.tier >= 4 then 7 elseif def.year < 1995 then 5 else 6)
	local v1, vg = lerp(16.5, 21, clamp((top - 55) / 50, 0, 1)), {}
	for i = 0, n - 1 do
		vg[i + 1] = v1 * (top * 1.06 / v1) ^ ((i / (n - 1)) ^ 0.92) * (1 + t.gear * 0.14)
	end
	local Tmax = nm
	local Tp, xt = min(Tmax * 1.02, hp * 745.7 / (0.9 * w)), if eng.turbo ~= 0 then 0.5 else 0.62
	local Tq, Tm = min(Tp, Tmax) * help, Tmax * help
	local torque = curve({ { 0, Tm * 0.45 }, { 0.18, Tm * 0.66 }, { xt, Tm }, { 0.9, Tq }, { 1, Tq * 0.9 }, { 1.05, 0 } })
	local muF, muR = if drift then 1.08 + (mu - 1) * 0.55 else mu, if drift then 0.92 + (mu - 1) * 0.4 else mu * 1.06
	return {
		hp = hp, nm = nm, kg = kg, bal = bal, drive = sp.drive, engine = s.swap or sp.engine, eng = eng, turbo = turbo, red = red, idle = 900, vg = vg, gears = n, torque = torque, top = top,
		a = def.WB * (1 - bal), b = def.WB * bal, WB = def.WB, h = 0.46 + (def.H - 1.2) * 0.3 - (st.height or 0) * 0.5, L = def.L, W = def.W, FO = def.FO,
		mu = mu, muF = muF * (1 + t.bal * 0.03), muR = muR * (1 - t.bal * 0.03), lock = rad(LOCK[lv("angle") + 1]), drag = hp * 745.7 * 0.86 / top ^ 3, downF = 0.25 + frontAero, downR = 0.3 + wing,
		shift = SHIFT[lv("gearbox") + 1], brake = (if drift then 1.0 else 1.1) + lv("brakes") * 0.16, bias = 0.6 + t.bias * 0.08, diff = lv("diff"), susp = lv("susp"),
		nitro = NITRO[lv("nitro") + 1], nosHp = NOSHP[lv("nitro") + 1], steer = t.steer, drift = not not drift, awdF = if sp.drive == "AWD" then (if drift then 0.05 else 0.38) elseif sp.drive == "FWD" and not drift then 1 else 0, stiff = lv("susp") / 3, spin = 1.14 + 0.3 * clamp(hp / kg / 0.42, 0, 1) + 0.02 * lv("diff"),
	}
end
Physics.derive = derive

-- One number for how quick a car is, used for matchmaking and the class badge.
function Physics.rating(def, setup: Setup?): number
	local d = derive(def, setup)
	local pw = d.hp / d.kg * 1000
	-- pulling with the steered wheels costs two per cent of a lap
	return floor(clamp((100 + 260 * log(1 + pw / 130) + (d.mu - 1) * 520 + (d.brake - 1.1) * 90 + (d.downF + d.downR - 0.55) * 28 + (if d.drive == "AWD" then 18 else 0) + d.nosHp * 0.12) * (if d.drive == "FWD" then 0.9 else 1), 100, 999) + 0.5)
end
function Physics.klass(r: number): string
	local c = "D"
	for _, k in Engines.CLASSES do
		if r >= k[2] then
			c = k[1]
		end
	end
	return c
end

-- Tyre force from slip, as a share of load. Peaks at a normalised slip of 1 and falls away gently so slides can be held.
local function grip(s: number, fall: number): number
	return if s < 1 then s * (2 - s) else 1 - fall * (1 - 1 / (1 + (s - 1) * 0.4))
end
-- Forces of one axle: along the wheel, across it, and the slip.
local function tyre(w: number, vl: number, vt: number, N: number, mu: number, kp: number, ap: number, fall: number, LX: number): (number, number, number)
	local vr = max(abs(vl), 2.6)
	local sx, sy = (w - vl) / vr / kp, -vt / vr / ap
	local s = sqrt(sx * sx + sy * sy)
	local f = if s > 1e-6 then mu * N * grip(s, fall) / s else 0
	return sx * f * LX, sy * f, s
end
-- New wheel speed after a step; semi-implicit so stiff tyres stay stable.
local function spinUp(w: number, F: number, Fb: number, vl: number, vt: number, N: number, mu: number, kp: number, ap: number, fall: number, M: number, lockable: boolean, LX: number, dt: number): number
	local a = tyre(w, vl, vt, N, mu, kp, ap, fall, LX)
	local b = tyre(w + 0.05, vl, vt, N, mu, kp, ap, fall, LX)
	local K = max(0, (b - a) / 0.05)
	local D = M + dt * K
	local nw = w + dt * (F - a) / D
	if Fb > 0 then
		local dv = dt * Fb / D
		nw = if abs(nw) <= dv then 0 else nw - sign(nw) * dv
		if not lockable and abs(vl) > 3 then
			local lim = vl * (1 - kp * 1.15)
			if (if vl > 0 then nw < lim else nw > lim) then
				nw = lim
			end
		end
	end
	return nw
end

local Car = {}
Car.__index = Car
Physics.Car = Car
local ID = 0

function Car.new(def, setup: Setup?, drift: boolean?, opt: { [string]: any }?)
	ID += 1
	local o = { assist = 1, tcs = true, abs = true, auto = true }
	for k, v in opt or NONE do
		o[k] = v
	end
	local d = derive(def, setup, drift)
	local self: any = setmetatable({ id = ID, def = def, opt = o, d = d, I = d.kg * d.a * d.b * (0.98 - d.stiff * 0.06) + 60, inp = { steer = 0, gas = 0, brake = 0, hand = 0, nos = 0 }, lastGas = 0 }, Car)
	self:reset(0, 0, 0)
	return self
end

function Car:reset(x: number, z: number, psi: number, v: number?)
	local v0 = v or 0
	self.x, self.z, self.psi, self.y, self.vx, self.vy, self.r, self.wf, self.wr = x, z, psi, 0, v0, 0, 0, v0, v0
	self.delta, self.s, self.gear, self.rpm, self.shiftT, self.boost, self.nos, self.nosOn, self.ax, self.ay = 0, 0, 0, self.d.idle, 0, 0, 1, false, 0, 0
	self.beta, self.dbeta, self.aF, self.aR, self.slipR, self.slipF, self.roll, self.pitch, self.rollV, self.pitchV = 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
	self.surf, self.off, self.hit, self.hitX, self.hitZ, self.reverse, self.rev, self.limiter, self.rub, self.touch = 1, false, 0, 0, 0, false, 0, false, 0, 0
	self.angF, self.angR, self.slope, self.bank, self.loadF, self.loadR, self.bov, self.dist, self.px, self.pz, self.ppsi = 0, 0, 0, 0, 0, 0, 0, 0, x, z, psi
	self.cut, self.guide, self.sliding, self.strip, self.Fyr, self.shifted = 0, nil, 0, nil, 0, 0
	while self.gear < self.d.gears - 1 and v0 > self.d.vg[self.gear + 1] * 0.8 do
		self.gear += 1
	end
end

function Car:speed(): number
	return sqrt(self.vx * self.vx + self.vy * self.vy)
end
function Car:kmh(): number
	return self:speed() * 3.6
end
-- World velocity
function Car:vel(): (number, number)
	local s, c = sin(self.psi), cos(self.psi)
	return s * self.vx + c * self.vy, c * self.vx - s * self.vy
end
function Car:setVel(x: number, z: number)
	local s, c = sin(self.psi), cos(self.psi)
	self.vx, self.vy = s * x + c * z, c * x - s * z
end

function Car:step(dt_: number?)
	local dt = dt_ or DT
	local d, u, o = self.d, self.inp, self.opt
	local m, A, vx, vy, r = d.kg, o.assist, self.vx, self.vy, self.r
	local v = sqrt(vx * vx + vy * vy)
	self.px, self.pz, self.ppsi = self.x, self.z, self.psi
	-- ---- pedals and direction ----
	local gas, brk, dir = clamp(u.gas, 0, 1), clamp(u.brake, 0, 1), 1
	if self.reverse then
		if gas > 0.1 and vx > -1.5 then
			self.reverse = false
		else
			gas, brk, dir = brk, gas, -1
		end
	elseif brk > 0.2 and gas < 0.1 and vx < 0.6 and v < 1.5 then
		self.rev += dt
		if self.rev > 0.18 then
			self.reverse = true
		end
	else
		self.rev = 0
	end
	local hand = u.hand > 0.3

	-- ---- slip angle of the whole car: + = sliding right, pointing left of travel ----
	local moving = smooth(2.5, 7, v)
	local beta = if v > 1 and vx > -v * 0.5 then atan2(-vy, max(0.01, vx)) else 0
	self.dbeta = lerp(self.dbeta, clamp(wrapPi(beta - self.beta) / dt, -9, 9), 0.25)
	self.beta = beta
	local ab = abs(beta)
	local sliding = smooth(rad(9), rad(20), ab) * moving
	self.sliding = sliding

	-- ---- steering: the front wheels trail towards the direction of travel, the player adds slip on top ----
	local s = clamp(u.steer, -1, 1)
	self.s = s
	local drift = d.drift
	local apF = if drift then 0.185 else 0.165
	local vf = atan2(vy + d.a * r, max(abs(vx), 3)) * (if vx < -1 then -1 else 1)
	local ask = s * (apF * (if drift then 1.12 else 1.02) + 0.62 * (1 - clamp(v / 15, 0, 1)) ^ 2) * lerp(0.94, 1.08, d.steer)
	-- In a slide the driver aid steers for a target angle: full steer into the drift = big stable angle, released = straighten up, opposite = switch sides.
	local bMax, sg, NF0, hold1 = d.lock * 0.98, if beta < 0 then -1 else 1, m * G * d.bal, A * sliding
	if hold1 > 0.01 then
		local into, big = s * sg, min(bMax, rad(56))
		local goal = sg * (if into > 0 then lerp(rad(if drift then 7 * gas else 0), big, into ^ 0.8) else big * into)
		local acc = clamp((goal - beta) * 17 - self.dbeta * 6.5, -14, 14)
		local q = clamp((self.I * acc + d.b * self.Fyr) / (d.a * d.muF * self.surf * NF0), -1, 1)
		ask = lerp(ask, sign(q) * apF * (1 - sqrt(1 - abs(q))), hold1)
	end
	local trail, fade = if A > 0 then lerp(0.55, 1, A) else 0.45, smooth(1.5, 5, v)
	local want = vf * trail * fade + ask
	if vx < -1 then
		want = s * 0.5
	end
	want = clamp(want, -d.lock, d.lock)
	local rate = (if drift then 9 else 6.5) * dt
	self.delta += clamp(want - self.delta, -rate, rate)

	-- ---- loads ----
	local aero, wt = 0.6 * vx * vx, m * G
	local shiftL = clamp(m * self.ax * d.h / d.WB, -wt * 0.28, wt * 0.28)
	local NF, NR = max(wt * d.bal - shiftL + aero * d.downF, wt * 0.08), max(wt * (1 - d.bal) + shiftL + aero * d.downR, wt * 0.08)

	-- ---- engine and gearbox ----
	if self.shiftT > 0 then
		self.shiftT -= dt
	end
	local awdF = d.awdF
	local vg, wd = d.vg[self.gear + 1], if awdF ~= 0 then lerp(self.wr, self.wf, awdF) else self.wr
	local x = abs(wd) / vg
	local S = self.strip -- a standing start on the drag strip, see Drag
	local free, hang = (not S and self.shiftT > 0) or hand, 0
	if S and S.clutch > 0 then
		hang = S.rl * S.clutch
		S.clutch = max(0, S.clutch - dt / 1.05)
	end
	local target = if free then d.idle + (d.red - d.idle) * gas * 0.9 else clamp(max(x * d.red, hang, d.idle + gas * 1900 * (1 - smooth(0, 9, abs(wd)))), d.idle, d.red * 1.03)
	self.rpm = damp(self.rpm, target, if free then 9 else 34, dt)
	local xr = self.rpm / d.red
	self.limiter = xr > 0.985 and not free
	if self.limiter then
		self.cut = 0.035
	elseif self.cut > 0 then
		self.cut -= dt
	end
	local spool, pb = gas * smooth(0.25, 0.6, xr), self.boost
	self.boost = damp(pb, spool, if spool > pb then 3.2 - d.turbo * 2.2 else 6, dt)
	if pb > 0.45 and gas < 0.2 and self.lastGas > 0.5 and d.turbo ~= 0 then
		self.bov = pb -- the sound code clears it
	end
	self.lastGas = gas
	local T = d.torque(max(xr, 0.12)) * gas * (1 - d.turbo * (1 - self.boost) * 0.75)
	self.nosOn = false
	if u.nos > 0.3 and d.nitro ~= 0 and self.nos > 0 and gas > 0.3 and not self.reverse then
		self.nosOn = true
		self.nos = max(0, self.nos - dt / (2.6 + d.nitro))
		T += d.nosHp * 745.7 / max(self.rpm * pi / 30, 350)
	end
	if S then
		T *= S.pw * (1 - S.bog)
	end
	if self.cut > 0 or hand then
		T = 0
	elseif self.shiftT > 0 then
		T *= sliding * 0.6
	end
	local k = (d.red * pi / 30) / vg * (if self.reverse then 1.2 else 1)
	local engBrake = if gas < 0.05 and not free then d.nm * 0.13 * xr * k else 0
	local drive = T * k * 0.88 * dir

	-- ---- contact patch velocities ----
	local cd, sd, vyf, vtr = cos(self.delta), sin(self.delta), vy + d.a * r, vy - d.b * r
	local vlf, vtf, vlr = vx * cd + vyf * sd, -vx * sd + vyf * cd, vx

	-- ---- traction control: hold a useful amount of wheelspin instead of lighting the tyres up ----
	local surf = self.surf
	local muF = d.muF * surf
	local kick = if drift then 1 - 0.13 * abs(s) * gas * smooth(4, 10, v) * (1 - sliding) * (1 + d.diff * 0.12) else 1
	local muR = d.muR * surf * kick * (if hand then 0.86 else 1)
	local hold = v / max(0.42, cos(beta)) -- wheel speed that keeps a slide going at constant pace
	if o.tcs and gas > 0 then
		local sp
		if S then
			sp = abs(vlr) * 1.05 + 0.75 + S.spin
		elseif drift then
			sp = lerp(abs(vlr) * 1.1 + 2.4, hold * (d.spin + 0.35 * (1 - smooth(7, 19, v))) + 1.4, max(sliding, 0.35 * abs(s)))
		else
			sp = lerp(abs(vlr) * 1.12 + 1.5, hold * 1.12 + 1, sliding)
		end
		local over = abs(self.wr) - sp
		if over > -0.6 then
			drive *= clamp(1 - (over + 0.6) * 0.9, 0.02, 1)
		end
		if awdF ~= 0 then
			local of = abs(self.wf) - abs(vlf) * 1.1 - 1.2
			if of > 0 then
				drive *= clamp(1 - of * 0.5, 0.1, 1)
			end
		end
	end

	-- ---- wheels ----
	local kpR, apR, fallR, fallF, kpF = if drift then 0.17 else 0.13, if drift then 0.165 else 0.135, if drift then 0.1 elseif S then 0.34 else 0.16, 0.1, 0.13
	local Me, brakeF, LX = 0.16 * (if d.nm > 700 then 1.8 else 1) * k * k * (if hand or (free and sliding == 0) then 0 else 1), m * G * d.brake * 1.05 * brk, if drift then 1 else 1.16
	local wf = spinUp(self.wf, drive * awdF, brakeF * d.bias + (if awdF == 1 then engBrake else 0) + 30, vlf, vtf, NF, muF, kpF, apF, fallF, 30 + Me * awdF, not o.abs, LX, dt)
	local wr = spinUp(self.wr, drive * (1 - awdF), brakeF * (1 - d.bias) + (if awdF == 1 then 0 else engBrake) + (if hand then m * 26 else 0) + 30, vlr, vtr, NR, muR, kpR, apR, fallR, 34 + Me * (1 - awdF), hand or not o.abs, LX, dt)
	if awdF ~= 0 and awdF < 1 and not hand and brk == 0 then
		local c = (wr - wf) * dt * 6 * awdF
		wf += c
		wr -= c * 0.5
	end
	self.wf, self.wr = wf, wr
	local fxf, fyf, af = tyre(wf, vlf, vtf, NF, muF, kpF, apF, fallF, LX)
	local Fxr, Fyr, ar = tyre(wr, vlr, vtr, NR, muR, kpR, apR, fallR, LX)
	self.Fyr = Fyr
	local Fxf, Fyf = fxf * cd - fyf * sd, fxf * sd + fyf * cd
	self.slipF, self.slipR, self.aF, self.aR, self.loadR, self.loadF = sqrt((wf - vlf) ^ 2 + vtf * vtf), sqrt((wr - vlr) ^ 2 + vtr * vtr), af, ar, NR, NF

	-- ---- body ----
	local dragF = d.drag * v + (if self.off then m * (if drift then 0.2 else 0.4) else 0) + (if v < 0.5 then m * 0.6 else 0)
	local roll = 0.012 * wt * sign(vx) * smooth(0, 1, abs(vx))
	local gx, gy = Fxf + Fxr, Fyf + Fyr
	if drift and A > 0 and sliding > 0.05 and v > 5 then
		-- Line control: in a slide, more steering into the bend tightens the arc and less lets the car float wide.
		-- guide is the sideways acceleration that would follow the road; the aid leans towards it but never invents grip.
		local ux, uy = vx / v, vy / v
		local al, pe, into = gx * ux + gy * uy, -gx * uy + gy * ux, clamp(s * sg, -0.2, 1)
		local q = pe * lerp(0.62, 1.14, smooth(-0.1, 1, into))
		if self.guide ~= nil then
			local g = clamp(self.guide * m, min(pe * 0.1, pe * 1.32), max(pe * 0.1, pe * 1.32))
			q = lerp(q, g, 0.62 * A)
		end
		q = lerp(pe, q, sliding * A)
		gx, gy = al * ux - q * uy, al * uy + q * ux
	end
	local Fx, Fy = gx - dragF * vx - roll - wt * self.slope, gy - dragF * vy + wt * self.bank
	local Mz = d.a * Fyf - d.b * Fyr
	if A > 0 then -- catch the last few degrees before a spin, and settle the car when it is nearly straight
		local over = ab - bMax * 1.02
		if over > 0 then
			Mz -= sign(beta) * self.I * A * moving * (over * 26 + max(0, sign(beta) * self.dbeta) * 3.2)
		end
		Mz -= self.I * A * r * (if drift then 0.55 else 0.9) * (1 - sliding) * smooth(6, 20, v)
	end
	local axn, ayn = Fx / m, Fy / m
	-- one after the other on purpose, like the web game: the sideways step already sees the new forward speed
	vx += (axn + r * vy) * dt
	vy += (ayn - r * vx) * dt
	r += Mz / self.I * dt
	if v < 1.2 and gas == 0 then
		r *= 1 - 6 * dt
	end
	r = clamp(r, -5.5, 5.5)
	self.vx, self.vy, self.r = vx, vy, r
	self.psi += r * dt
	local sn, c = sin(self.psi), cos(self.psi)
	self.x += (sn * vx + c * vy) * dt
	self.z += (c * vx - sn * vy) * dt
	self.dist += v * dt
	self.ax, self.ay = damp(self.ax, axn, 12, dt), damp(self.ay, ayn, 14, dt)
	self.angF += wf / self.def.tyre.rF * dt
	self.angR += wr / self.def.tyre.rR * dt

	-- ---- automatic gearbox works from road speed so wheelspin does not cause hunting ----
	if o.auto and self.shiftT <= 0 and not self.reverse then
		local ref = max(abs(vx), if drift then hold * sliding * 1.02 else min(abs(wd), abs(vx) * 1.12))
		local up = d.vg[self.gear + 1] * (if drift then 0.86 else lerp(0.8, 0.965, gas))
		if ref > up and self.gear < d.gears - 1 then
			self:shift(1)
		elseif self.gear > 0 and ref < d.vg[self.gear] * (if drift then 0.66 else 0.72) then
			self:shift(-1)
		end
	end
	if self.reverse then
		self.gear = 0
	end

	-- ---- body movement for the eye: sprung roll and pitch ----
	local kS, cS = lerp(95, 190, d.stiff), lerp(9, 17, d.stiff)
	local rT, pT = clamp(self.ay * lerp(0.0105, 0.0055, d.stiff), -0.1, 0.1), clamp(-self.ax * lerp(0.0062, 0.0035, d.stiff), -0.06, 0.06)
	self.rollV += ((rT - self.roll) * kS - self.rollV * cS) * dt
	self.roll += self.rollV * dt
	self.pitchV += ((pT - self.pitch) * kS - self.pitchV * cS) * dt
	self.pitch += self.pitchV * dt
end

function Car:shift(n: number): boolean
	local g = clamp(self.gear + n, 0, self.d.gears - 1)
	if g == self.gear or (n < 0 and abs(self.vx) > self.d.vg[g + 1] * 1.02) then
		return false
	end
	self.gear, self.shiftT, self.shifted = g, self.d.shift * (if n > 0 then 1 else 0.6), n
	return true
end

-- Impulse at a world point. n points away from the obstacle; other is a second car or nil for a wall.
local function pointVel(c, px: number, pz: number): (number, number, number, number)
	local rx, rz, wx, wz = px - c.x, pz - c.z, c:vel()
	return wx + c.r * rz, wz - c.r * rx, rx, rz
end
local function push(c, sx: number, sz: number, ox: number, oz: number)
	local wx, wz = c:vel()
	c:setVel(wx + sx / c.d.kg, wz + sz / c.d.kg)
	c.r += (oz * sx - ox * sz) / (c.I * 1.6)
end
function Car:impulse(px: number, pz: number, nx: number, nz: number, e: number, mu: number, other: any?): number
	local ax, az, rx, rz = pointVel(self, px, pz)
	local bx, bz, qx, qz = 0, 0, 0, 0
	if other then
		bx, bz, qx, qz = pointVel(other, px, pz)
	end
	local rvx, rvz = ax - bx, az - bz
	local vn = rvx * nx + rvz * nz
	if vn >= 0 then
		return 0
	end
	local cr, cq = rz * nx - rx * nz, qz * nx - qx * nz
	local im = 1 / self.d.kg + (if other then 1 / other.d.kg else 0)
	local k = im + cr * cr / (self.I * 1.6) + (if other then cq * cq / (other.I * 1.6) else 0)
	local j, tx, tz = -(1 + e) * vn / k, -nz, nx
	local vt = rvx * tx + rvz * tz
	local jt = clamp(-vt / (im * 2.5), -mu * j, mu * j)
	local ix, iz = nx * j + tx * jt, nz * j + tz * jt
	push(self, ix, iz, rx, rz)
	if other then
		push(other, -ix, -iz, qx, qz)
	end
	local h = -vn
	if h > self.hit then
		self.hit, self.hitX, self.hitZ = h, px, pz
	end
	if other and h > other.hit then
		other.hit, other.hitX, other.hitZ = h, px, pz
	end
	return h
end

-- Keeps the car between the barriers. q is where the car is on the track: { lat, tx, tz, k, wl, wr }.
function Car:walls(q)
	if q.lat + 3.4 < q.wl and q.lat - 3.4 > -q.wr then
		return
	end
	local nx, nz, s, c = q.tz, -q.tx, sin(self.psi), cos(self.psi)
	local hw, f = self.d.W / 2, self.d.WB / 2 + self.d.FO
	local b = self.d.L - f
	for i = 1, 4 do
		local ex, ez = if i % 2 == 1 then hw else -hw, if i < 3 then f else -b
		local ox, oz = c * ex + s * ez, -s * ex + c * ez
		local al = ox * q.tx + oz * q.tz
		local lat = q.lat + ox * nx + oz * nz - 0.5 * q.k * al * al
		local pen = if lat > q.wl then lat - q.wl elseif lat < -q.wr then lat + q.wr else 0
		if pen ~= 0 then
			self.touch = 1
			local sg = sign(pen)
			self.x -= nx * pen
			self.z -= nz * pen
			q.lat -= pen
			self:impulse(self.x + ox, self.z + oz, -nx * sg, -nz * sg, 0.12, 0.12)
		end
	end
end

-- Boxes seen from above: centre, forward and left directions, half length and half width.
export type Box = { cx: number, cz: number, fx: number, fz: number, lx: number, lz: number, hl: number, hw: number }
function Physics.block(x: number, z: number, psi: number, hl: number, hw: number): Box
	local s, k = sin(psi), cos(psi)
	return { cx = x, cz = z, fx = s, fz = k, lx = k, lz = -s, hl = hl, hw = hw }
end
local function boxOf(c): Box
	local s, k = sin(c.psi), cos(c.psi)
	local off = c.d.WB / 2 + c.d.FO - c.d.L / 2
	return { cx = c.x + s * off, cz = c.z + k * off, fx = s, fz = k, lx = k, lz = -s, hl = c.d.L / 2 - 0.06, hw = c.d.W / 2 }
end
Physics.boxOf = boxOf
local function reach(q: Box, ax: number, az: number): number
	return q.hl * abs(q.fx * ax + q.fz * az) + q.hw * abs(q.lx * ax + q.lz * az)
end
local function inside(q: Box, x: number, z: number): boolean
	local ux, uz = x - q.cx, z - q.cz
	return abs(ux * q.fx + uz * q.fz) <= q.hl + 0.05 and abs(ux * q.lx + uz * q.lz) <= q.hw + 0.05
end
-- Where two boxes overlap (separating axis test): direction from b to a, depth, contact point. Nothing if they do not.
local function overlap(a: Box, b: Box): (number?, number, number, number, number)
	local rx, rz, best, nx, nz = b.cx - a.cx, b.cz - a.cz, 1e9, 0, 0
	for i = 1, 4 do
		local ax, az
		if i == 1 then ax, az = a.fx, a.fz elseif i == 2 then ax, az = a.lx, a.lz elseif i == 3 then ax, az = b.fx, b.fz else ax, az = b.lx, b.lz end
		local p = rx * ax + rz * az
		local o = reach(a, ax, az) + reach(b, ax, az) - abs(p)
		if o <= 0 then
			return nil, 0, 0, 0, 0
		end
		if o < best then
			best = o
			local g = if p < 0 then 1 else -1
			nx, nz = ax * g, az * g
		end
	end
	-- contact point: average of the corners of each box that lie inside the other
	local px, pz, k = 0, 0, 0
	for t = 1, 2 do
		local p, q = if t == 1 then a else b, if t == 1 then b else a
		for i = 1, -1, -2 do
			for j = 1, -1, -2 do
				local x, z = p.cx + p.fx * p.hl * i + p.lx * p.hw * j, p.cz + p.fz * p.hl * i + p.lz * p.hw * j
				if inside(q, x, z) then
					px, pz, k = px + x, pz + z, k + 1
				end
			end
		end
	end
	if k > 0 then
		px, pz = px / k, pz / k
	else
		px, pz = (a.cx + b.cx) / 2, (a.cz + b.cz) / 2
	end
	return best, nx, nz, px, pz
end
-- Pushes two overlapping cars apart. Returns how hard they met.
function Physics.collide(A, B): number
	local dx, dz, r = B.x - A.x, B.z - A.z, (A.d.L + B.d.L) / 2 + 1
	if dx * dx + dz * dz > max(30, r * r) then
		return 0
	end
	local d, nx, nz, px, pz = overlap(boxOf(A), boxOf(B))
	if not d then
		return 0
	end
	local mt = A.d.kg + B.d.kg
	local sa, sb = d * B.d.kg / mt, d * A.d.kg / mt
	A.x += nx * sa
	A.z += nz * sa
	B.x -= nx * sb
	B.z -= nz * sb
	return A:impulse(px, pz, nx, nz, 0.1, 0.12, B)
end
-- Pushes a car out of something that never moves.
function Physics.hitBlock(A, b: Box): number
	local dx, dz, r = b.cx - A.x, b.cz - A.z, b.hl + b.hw + 3.4
	if dx * dx + dz * dz > r * r then
		return 0
	end
	local d, nx, nz, px, pz = overlap(boxOf(A), b)
	if not d then
		return 0
	end
	A.x += nx * d
	A.z += nz * d
	A.touch = 1
	return A:impulse(px, pz, nx, nz, 0.1, 0.12)
end

-- Seconds to 100 km/h, taken from the real simulation, and the figures shown in the garage.
function Physics.sprint(def, setup: Setup?): number
	local c, t = Car.new(def, setup), 0
	c.inp.gas = 1
	while c:kmh() < 100 and t < 25 do
		c:step()
		t += DT
	end
	return t
end
function Physics.stats(def, setup: Setup?)
	local d = derive(def, setup)
	return { power = d.hp, weight = d.kg - 75, top = d.top * 3.6, zero = Physics.sprint(def, setup), grip = d.mu, lock = deg(d.lock), rating = Physics.rating(def, setup), brake = d.brake, nm = d.nm, drift = clamp((d.lock / rad(62)) * 55 + clamp(d.hp / d.kg / 0.35, 0, 1) * 30 + d.diff * 5 + (if d.drive == "AWD" then -12 elseif d.drive == "FWD" then -20 else 0) + (if d.bal > 0.48 then 5 else 0), 5, 100) }
end

return Physics
