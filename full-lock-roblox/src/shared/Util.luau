--!strict
--!native
--!optimize 2
-- Small maths helpers shared by every module.
local Util = {}

local floor, exp, abs, sqrt, pi = math.floor, math.exp, math.abs, math.sqrt, math.pi
local TAU = pi * 2
Util.TAU = TAU

local function clamp(x: number, a: number, b: number): number
	return if x < a then a elseif x > b then b else x
end
local function lerp(a: number, b: number, t: number): number
	return a + (b - a) * t
end
Util.clamp = clamp
Util.lerp = lerp

function Util.smooth(a: number, b: number, x: number): number
	local t = clamp((x - a) / (b - a), 0, 1)
	return t * t * (3 - 2 * t)
end

-- Moves a towards b, the same amount at any frame rate.
function Util.damp(a: number, b: number, k: number, dt: number): number
	return a + (b - a) * (1 - exp(-k * dt))
end

function Util.wrapPi(a: number): number
	return (a + pi) % TAU - pi
end

function Util.sign(x: number): number
	return if x > 0 then 1 elseif x < 0 then -1 else 0
end

function Util.round(x: number): number
	return floor(x + 0.5)
end

function Util.hypot(a: number, b: number): number
	return sqrt(a * a + b * b)
end

-- Seeded random numbers, so rivals and scenery are the same for everyone.
local bxor, bor, rshift = bit32.bxor, bit32.bor, bit32.rshift
local function imul(a: number, b: number): number
	return (((a // 65536) * b % 65536) * 65536 + (a % 65536) * b) % 4294967296
end
function Util.rng(seed: number): () -> number
	local s = seed % 4294967296
	if s == 0 then
		s = 1
	end
	return function(): number
		s = (s + 0x6D2B79F5) % 4294967296
		local t = imul(bxor(s, rshift(s, 15)), bor(1, s))
		t = bxor((t + imul(bxor(t, rshift(t, 7)), bor(61, t))) % 4294967296, t)
		return bxor(t, rshift(t, 14)) / 4294967296
	end
end

-- Monotone cubic through {x, y} points. A third element makes that point a hard corner.
export type Curve = (number) -> number
function Util.curve(pts: { { any } }): Curve
	local n = #pts
	local X: { number }, Y: { number }, d: { number }, mL: { number }, mR: { number } = {}, {}, {}, {}, {}
	for i = 1, n do
		X[i], Y[i] = pts[i][1], pts[i][2]
	end
	for i = 1, n - 1 do
		d[i] = (Y[i + 1] - Y[i]) / (X[i + 1] - X[i])
	end
	for i = 1, n do
		if i == 1 then
			mL[i], mR[i] = d[1], d[1]
		elseif i == n then
			mL[i], mR[i] = d[n - 1], d[n - 1]
		elseif pts[i][3] then
			mL[i], mR[i] = d[i - 1], d[i]
		else
			local a, b = d[i - 1], d[i]
			if a * b <= 0 then
				mL[i], mR[i] = 0, 0
			else
				local h0, h1 = X[i] - X[i - 1], X[i + 1] - X[i]
				local w1, w2 = 2 * h1 + h0, h1 + 2 * h0
				local m = (w1 + w2) / (w1 / a + w2 / b)
				mL[i], mR[i] = m, m
			end
		end
	end
	return function(x: number): number
		if x <= X[1] then
			return Y[1]
		elseif x >= X[n] then
			return Y[n]
		end
		local i = 1
		while x > X[i + 1] do
			i += 1
		end
		local h = X[i + 1] - X[i]
		local t = (x - X[i]) / h
		local t2 = t * t
		local t3 = t2 * t
		return (2 * t3 - 3 * t2 + 1) * Y[i] + (t3 - 2 * t2 + t) * h * mR[i] + (-2 * t3 + 3 * t2) * Y[i + 1] + (t3 - t2) * h * mL[i + 1]
	end
end

-- Words
function Util.ordinal(n: number): string
	local s = if n % 100 > 10 and n % 100 < 14 then "th" else ({ [1] = "st", [2] = "nd", [3] = "rd" } :: { [number]: string })[n % 10] or "th"
	return n .. s
end

-- 12345 -> 12,345
function Util.fmt(n: number): string
	local s = tostring(abs(floor(n + 0.5)))
	local out = s:reverse():gsub("(%d%d%d)", "%1,"):reverse()
	if out:sub(1, 1) == "," then
		out = out:sub(2)
	end
	return (if n < -0.5 then "-" else "") .. out
end
function Util.money(n: number): string
	return "$" .. Util.fmt(n)
end
function Util.time(t: number): string
	local m = floor(t / 60)
	return string.format("%d:%05.2f", m, t - m * 60)
end

function Util.copy<T>(t: T): T
	if type(t) ~= "table" then
		return t
	end
	local o = {}
	for k, v in t :: any do
		o[k] = Util.copy(v)
	end
	return o :: any
end

return Util
