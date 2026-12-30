--!nonstrict
--!native
--!optimize 2
-- Paint: designs, race numbers, sponsors and carbon parts, drawn on the flat views of a car and handed over as one picture.
-- On the flanks and from above, x runs from the nose (0) to the tail (L) and y is the height or the distance from the centre line, in metres.
local AssetService = game:GetService("AssetService")
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Util = require(Shared.Util)
local clamp, lerp, rng = Util.clamp, Util.lerp, Util.rng
local floor, ceil, min, max, sin, cos, pi, sqrt, abs = math.floor, math.ceil, math.min, math.max, math.sin, math.cos, math.pi, math.sqrt, math.abs
local w32, sort = buffer.writeu32, table.sort

local Livery = {}
-- The sheet the car models were unwrapped on, 270 pixels to the metre: x, y, width, height of every view.
local SHEET_W, SHEET_H, PPM = 2048, 1536, 270
local CHART = { left = { 8, 8, 1377, 405 }, right = { 8, 421, 1377, 405 }, top = { 8, 834, 1377, 605 }, front = { 1393, 8, 605, 405 }, rear = { 1393, 421, 605, 405 }, wing = { 1393, 834, 605, 220 }, flat = { 1393, 1070, 605, 350 } }

Livery.SPONSORS = {
	{ "FULL LOCK", "#e0102c", "#ffffff" }, { "HOSHI", "#ffd400", "#111214" }, { "RAIJIN", nil, "#1c49d8" }, { "KANSEI", "#0c7a43", "#ffffff" }, { "BOOSTLAB", "#111214", "#ff5a1f" },
	{ "NIGHT TOFU", "#ffffff", "#111214" }, { "NEKO GARAGE", "#f7a1c4", "#5b1136" }, { "GRIPWORKS", "#e9e9ea", "#d41125" }, { "OCTANE", "#b3121d", "#fff4dc" }, { "SLIDE CO.", "#6a2bd9", "#ffffff" },
}

-- ---------- a small pen ----------
local Pen = {}
Pen.__index = Pen
local function colour(hex: string): number
	local c = Color3.fromHex(hex)
	return floor(c.R * 255 + 0.5) + floor(c.G * 255 + 0.5) * 256 + floor(c.B * 255 + 0.5) * 65536 + 4278190080
end
function Pen:ink(hex: string)
	self.c = colour(hex)
	return self
end
-- Fills a closed outline. Points are { x, y, x, y, … }. Overlapping parts stay filled.
function Pen:poly(P: { number })
	local a, b, c, d, e, f = self.a, self.b, self.m, self.d, self.e, self.f
	local n = #P // 2
	local X, Y = table.create(n + 1, 0), table.create(n + 1, 0)
	local y0, y1 = math.huge, -math.huge
	for i = 1, n do
		local x, y = P[i * 2 - 1], P[i * 2]
		X[i], Y[i] = a * x + c * y + e, b * x + d * y + f
		y0, y1 = min(y0, Y[i]), max(y1, Y[i])
	end
	X[n + 1], Y[n + 1] = X[1], Y[1]
	local cx0, cy0, cx1, cy1, W, px, col = self.x0, self.y0, self.x1, self.y1, self.w, self.px, self.c
	local hits = {}
	for y = max(cy0, ceil(y0 - 0.5)), min(cy1 - 1, floor(y1 - 0.5)) do
		local yc, k = y + 0.5, 0
		for i = 1, n do
			local ya, yb = Y[i], Y[i + 1]
			if (ya <= yc) ~= (yb <= yc) then
				k += 1
				hits[k] = { X[i] + (yc - ya) / (yb - ya) * (X[i + 1] - X[i]), if yb > ya then 1 else -1 }
			end
		end
		for i = #hits, k + 1, -1 do
			hits[i] = nil
		end
		if k > 1 then
			sort(hits, function(p, q)
				return p[1] < q[1]
			end)
			local turn = 0
			for i = 1, k - 1 do
				turn += hits[i][2]
				if turn ~= 0 then
					for x = max(cx0, ceil(hits[i][1] - 0.5)), min(cx1 - 1, ceil(hits[i + 1][1] - 0.5) - 1) do
						w32(px, (y * W + x) * 4, col)
					end
				end
			end
		end
	end
end
function Pen:rect(x: number, y: number, w: number, h: number)
	self:poly({ x, y, x + w, y, x + w, y + h, x, y + h })
end
function Pen:disc(x: number, y: number, r: number, n: number?)
	local P, k = {}, n or 24
	for i = 0, k - 1 do
		local t = i / k * 2 * pi
		table.insert(P, x + cos(t) * r)
		table.insert(P, y + sin(t) * r)
	end
	self:poly(P)
end
-- A band of even width along a line.
function Pen:line(P: { number }, w: number)
	for i = 1, #P - 3, 2 do
		local x0, y0, x1, y1 = P[i], P[i + 1], P[i + 2], P[i + 3]
		local l = sqrt((x1 - x0) ^ 2 + (y1 - y0) ^ 2)
		if l > 1e-6 then
			local nx, ny = -(y1 - y0) / l * w / 2, (x1 - x0) / l * w / 2
			self:poly({ x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny })
			if i > 1 then
				self:disc(x0, y0, w / 2, 8)
			end
		end
	end
end
-- Outlines with bends in them.
local function to(P, ...)
	for _, v in { ... } do
		table.insert(P, v)
	end
	return P
end
local function cubic(P, x1, y1, x2, y2, x, y)
	local x0, y0 = P[#P - 1], P[#P]
	for i = 1, 10 do
		local t = i / 10
		local u = 1 - t
		to(P, u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x, u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y)
	end
	return P
end
local function quad(P, x1, y1, x, y)
	local x0, y0 = P[#P - 1], P[#P]
	return cubic(P, x0 + (x1 - x0) * 2 / 3, y0 + (y1 - y0) * 2 / 3, x + (x1 - x) * 2 / 3, y + (y1 - y) * 2 / 3, x, y)
end

-- ---------- designs ----------
-- v: the views to paint. L, W, H: the car. c: its four colours.
local function both(v, f)
	v.left(f)
	v.right(f)
end
local function ends(v, f)
	v.front(f)
	v.rear(f)
end
local function splat(p, x: number, y: number, r0: number, r)
	local P = {}
	for i = 0, 27 do
		local t, q = i / 28 * 2 * pi, r0 * (if i % 2 == 0 then 0.5 else 0.62 + r() * 0.4)
		to(P, x + cos(t) * q * 1.25, y + sin(t) * q)
	end
	p:poly(P)
end
local D = {}
function D.twin(v, L, _, H, c)
	local function pair(p, a, b, up)
		p:ink(c[2])
		if up then
			p:rect(0.07, a, 0.26, b - a)
			p:rect(-0.33, a, 0.26, b - a)
		else
			p:rect(a, 0.07, b - a, 0.26)
			p:rect(a, -0.33, b - a, 0.26)
		end
	end
	v.top(function(p)
		pair(p, 0, L)
	end)
	ends(v, function(p)
		pair(p, 0, H, true)
	end)
	both(v, function(p)
		p:ink(c[2]):rect(L * 0.22, 0.235, L * 0.56, 0.05)
	end)
end
function D.panda(v, L, W, _, c)
	both(v, function(p)
		p:ink(c[2]):rect(0, 0, L, 0.52)
		p:rect(0, 0.545, L, 0.018)
	end)
	ends(v, function(p)
		p:ink(c[2]):rect(-W, 0, W * 2, 0.52)
	end)
end
function D.sweep(v, L, W, H, c)
	both(v, function(p)
		p:ink(c[2]):poly(to(cubic({ 0, 0, L * 0.1, 0.62 }, L * 0.4, 0.42, L * 0.6, 0.34, L, H * 1.1), L, 0))
		p:ink(c[3]):line(cubic({ L * 0.09, 0.68 }, L * 0.4, 0.48, L * 0.58, 0.4, L * 0.98, H * 1.12), 0.055)
	end)
	v.top(function(p)
		p:ink(c[2]):poly(to(quad({ L, -W, L * 0.72, -W }, L * 0.88, 0, L * 0.72, W), L, W))
		p:rect(0, -W, L * 0.05, W * 2)
	end)
	v.front(function(p)
		p:ink(c[2]):rect(-W, 0, W * 2, 0.42)
		p:ink(c[3]):rect(-W, 0.42, W * 2, 0.04)
	end)
	v.rear(function(p)
		p:ink(c[2]):rect(-W, 0, W * 2, H)
	end)
end
function D.shards(v, L, W, H, c)
	local function run(p, y0, y1)
		local r = rng(42)
		for _ = 1, 46 do
			local s = r() * L
			local k = s / L
			local h = (0.1 + 0.5 * k) * (0.6 + r())
			local y = lerp(y0, y1, r() * (0.45 + 0.55 * k))
			p:ink(if r() < 0.62 then c[2] else c[3])
			if r() <= 0.18 + k * 1.1 then
				p:poly({ s, y, s + h * 0.9, y + h * (0.25 + r() * 0.4), s + h * 1.3, y - h * 0.25 })
			end
		end
	end
	both(v, function(p)
		p:ink(c[2]):poly({ L * 0.62, 0, L * 0.78, H, L, H, L, 0 })
		run(p, 0, H)
		p:ink(c[3]):poly({ L * 0.8, 0, L * 0.94, H, L, H, L, 0 })
	end)
	v.top(function(p)
		p:ink(c[2]):rect(L * 0.8, -W, L, W * 2)
		run(p, -W, W)
	end)
	v.rear(function(p)
		p:ink(c[2]):rect(-W, 0, W * 2, H)
		p:ink(c[3]):poly({ -W, 0, -0.2, 0, 0.3, H, -W, H })
	end)
	v.front(function(p)
		p:ink(c[2]):poly({ 0.2, 0, 0.5, H, W, H, W, 0 })
		p:ink(c[3]):poly({ 0.55, 0, 0.75, H, W, H, W, 0 })
	end)
end
function D.flames(v, L, W, H, c)
	local function lick(p, len, y0, y1, n, col, seed)
		local r, st, y = rng(seed), (y1 - y0) / n, y0
		local P = { -0.1, y0, len * 0.35, y0 }
		for _ = 1, n do
			local e, a = len * (0.55 + r() * 0.5), y + st * 0.5
			cubic(P, e * 0.6, y - st * 0.1, e * 0.75, a + st * 0.45, e, a + st * 0.15 * (r() - 0.2))
			cubic(P, e * 0.72, a + st * 0.7, e * 0.4, y + st * 0.75, len * (0.26 + r() * 0.08), y + st)
			y += st
		end
		p:ink(col):poly(to(P, -0.1, y1))
	end
	both(v, function(p)
		lick(p, L * 0.72, 0.1, 1, 5, c[2], 5)
		lick(p, L * 0.56, 0.16, 0.94, 5, c[3], 5)
	end)
	v.top(function(p)
		lick(p, L * 0.36, -W * 0.96, W * 0.96, 8, c[2], 9)
		lick(p, L * 0.28, -W * 0.92, W * 0.92, 8, c[3], 9)
	end)
	v.front(function(p)
		p:ink(c[2]):rect(-W, 0, W * 2, H)
		p:ink(c[3]):rect(-W, 0, W * 2, 0.5)
	end)
end
function D.endurance(v, L, W, H, c)
	local rows = { { 0, 0.1, c[2] }, { 0.1, 0.05, c[3] }, { 0.15, 0.03, c[2] } }
	both(v, function(p)
		for _, q in rows do
			local o, h = q[1], q[2]
			p:ink(q[3]):poly({ 0, 0.5 - o, L * 0.5, 0.56 - o, L * 0.72, 0.68 - o, L, 0.72 - o, L, 0.72 - o - h, L * 0.73, 0.68 - o - h, L * 0.51, 0.56 - o - h, 0, 0.5 - o - h })
		end
	end)
	v.top(function(p)
		for _, q in rows do
			p:ink(q[3]):rect(0, 0.3 - q[1] - q[2], L, q[2])
		end
		p:ink(c[2]):disc(L * 0.16, -0.06, 0.26, 32)
		p:ink(c[1]):disc(L * 0.16, -0.06, 0.235, 32)
	end)
	v.front(function(p)
		for _, q in rows do
			p:ink(q[3]):rect(0.3 - q[1] - q[2], 0, q[2], H)
		end
	end)
	v.rear(function(p)
		for _, q in rows do
			p:ink(q[3]):rect(-W, 0.72 - q[1] - q[2], W * 2, q[2])
		end
	end)
end
function D.camo(v, L, W, H, c)
	local function f(p, seed, a, b, y0, y1)
		local r = rng(seed)
		for k = 2, 4 do
			p:ink(c[k])
			for _ = 1, 34 do
				local s, y, q, P = lerp(a, b, r()), lerp(y0, y1, r()), 0.08 + r() * 0.16, {}
				for j = 0, 6 do
					local t = j / 7 * 2 * pi + r() * 0.5
					local d = q * (0.6 + r() * 0.9)
					to(P, s + cos(t) * d * 1.7, y + sin(t) * d * 0.8)
				end
				p:poly(P)
			end
		end
	end
	both(v, function(p)
		f(p, 1, 0, L, 0, H)
	end)
	v.top(function(p)
		f(p, 2, 0, L, -W, W)
	end)
	v.front(function(p)
		f(p, 3, -W, W, 0, H)
	end)
	v.rear(function(p)
		f(p, 4, -W, W, 0, H)
	end)
end
function D.fade(v, L, W, H, c)
	local function dots(p, a, b, y0, y1)
		p:ink(c[2])
		local st, s, i = 0.1, a, 0
		while s < b + st do
			local r, y = st * 0.64 * clamp((s - a) / (b - a), 0, 1) ^ 0.7, y0 - st + i % 2 * st / 2
			while r > 0.004 and y < y1 + st do
				p:disc(s, y, r, 8)
				y += st
			end
			s += st * 0.87
			i += 1
		end
	end
	both(v, function(p)
		dots(p, L * 0.3, L * 0.8, 0, H)
		p:rect(L * 0.79, 0, L, H)
	end)
	v.top(function(p)
		dots(p, L * 0.3, L * 0.8, -W, W)
		p:rect(L * 0.79, -W, L, W * 2)
	end)
	v.rear(function(p)
		p:ink(c[2]):rect(-W, 0, W * 2, H)
	end)
end
function D.wave(v, L, W, _, c)
	local function w(p, y0, amp, col, ph)
		local P, n = { -0.1, -0.1, -0.1, y0 }, 7
		for i = 0, n - 1 do
			local a, b, k = i / n * L * 1.1, (i + 1) / n * L * 1.1, amp * (0.7 + 0.5 * sin(i * 1.7 + ph))
			cubic(P, a + (b - a) * 0.35, y0 + k * 0.2, a + (b - a) * 0.5, y0 + k * 1.5, a + (b - a) * 0.95, y0 + k * 1.15)
			cubic(P, a + (b - a) * 0.72, y0 + k * 0.95, a + (b - a) * 0.78, y0 + k * 0.3, b, y0 + i % 2 * 0.04)
		end
		p:ink(col):poly(to(P, L * 1.1, -0.1))
	end
	both(v, function(p)
		w(p, 0.42, 0.26, c[3], 0)
		w(p, 0.34, 0.24, c[2], 0.8)
	end)
	v.front(function(p)
		p:ink(c[2]):rect(-W, 0, W * 2, 0.4)
		p:ink(c[3]):rect(-W, 0.4, W * 2, 0.05)
	end)
	v.rear(function(p)
		p:ink(c[2]):rect(-W, 0, W * 2, 0.42)
		p:ink(c[3]):rect(-W, 0.42, W * 2, 0.05)
	end)
end
function D.itasha(v, L, W, H, c)
	local function f(p, seed, a, b, y0, y1, n)
		local r = rng(seed)
		for _ = 1, n do
			local s, y, q = lerp(a, b, r() ^ 0.7), lerp(y0, y1, r()), 0.05 + r() * 0.2
			p:ink(c[2 + floor(r() * 3)])
			if r() < 0.6 then
				splat(p, s, y, q, r)
			else
				p:disc(s, y, q * 0.7, 18)
			end
		end
	end
	both(v, function(p)
		p:ink(c[2]):poly(to(cubic({ L * 0.45, 0 }, L * 0.5, H * 0.4, L * 0.62, H * 0.5, L * 0.66, H), L, H, L, 0))
		f(p, 8, L * 0.2, L, 0.1, H * 0.9, 44)
	end)
	v.top(function(p)
		p:ink(c[2]):rect(L * 0.68, -W, L, W * 2)
		f(p, 12, L * 0.05, L, -W, W, 46)
	end)
	v.rear(function(p)
		p:ink(c[2]):rect(-W, 0, W * 2, H)
		f(p, 4, -W, W, 0, H, 16)
	end)
end
function D.rally(v, L, W, H, c)
	both(v, function(p)
		p:ink(c[2]):poly({ 0, 0, 0, 0.5, L * 0.34, 0.6, L * 0.52, 0 })
		p:ink(c[3]):poly({ L * 0.36, 0.6, L * 0.4, 0.62, L * 0.58, 0, L * 0.54, 0 })
		p:poly({ L * 0.42, 0.63, L * 0.44, 0.64, L * 0.62, 0, L * 0.6, 0 })
	end)
	v.front(function(p)
		p:ink(c[2]):rect(-W, 0, W * 2, H)
	end)
	v.top(function(p)
		p:ink(c[2]):poly({ 0, -W, 0, W, L * 0.2, W, L * 0.29, 0, L * 0.2, -W })
		p:ink(c[3]):line({ L * 0.22, -W, L * 0.31, 0, L * 0.22, W }, 0.06)
	end)
end
-- Bonnet, roof and boot in the first colour, the flanks in the second, parted by a thin line that falls gently to the tail.
function D.twotone(v, L, W, H, c)
	local y0 = min(H * 0.6, 1)
	local y1 = y0 - 0.035
	both(v, function(p)
		p:ink(c[2]):poly({ -0.1, -0.2, -0.1, y0, L + 0.1, y1, L + 0.1, -0.2 })
		p:ink(c[3]):poly({ -0.1, y0 - 0.036, -0.1, y0 - 0.02, L + 0.1, y1 - 0.02, L + 0.1, y1 - 0.036 })
	end)
	local function low(p, a)
		p:ink(c[2]):rect(-W, -0.2, W * 2, a + 0.2)
		p:ink(c[3]):rect(-W, a - 0.036, W * 2, 0.016)
	end
	v.front(function(p)
		low(p, y0)
	end)
	v.rear(function(p)
		low(p, y1)
	end)
	-- bumper tops and arch lips face the sky but belong to the lower colour
	v.top(function(p)
		p:ink(c[2]):rect(-0.2, -W, 0.3, W * 2)
		p:rect(L - 0.12, -W, 0.4, W * 2)
		p:rect(-0.2, -W, L + 0.4, 0.17)
		p:rect(-0.2, W - 0.17, L + 0.4, 0.17)
	end)
end
function D.split(v, L, W, H, c)
	v.top(function(p)
		p:ink(c[2]):rect(0, 0, L, W)
	end)
	v.left(function(p)
		p:ink(c[2]):rect(0, 0, L, H * 1.2)
	end)
	ends(v, function(p)
		p:ink(c[2]):rect(0, 0, W, H)
	end)
end
function D.spine(v, L, _, H, c)
	v.top(function(p)
		p:ink(c[2]):rect(0, -0.36, L, 0.72)
		p:ink(c[3]):rect(0, 0.4, L, 0.03)
		p:rect(0, -0.43, L, 0.03)
	end)
	ends(v, function(p)
		p:ink(c[2]):rect(-0.36, 0, 0.72, H)
		p:ink(c[3]):rect(0.4, 0, 0.03, H)
		p:rect(-0.43, 0, 0.03, H)
	end)
	both(v, function(p)
		p:ink(c[2]):rect(L * 0.24, 0.24, L * 0.5, 0.09)
		p:ink(c[3]):rect(L * 0.24, 0.355, L * 0.5, 0.015)
	end)
end

-- ---------- lettering ----------
-- Five columns of seven dots for every letter, the lowest bit at the top.
local FONT = {
	A = { 126, 17, 17, 17, 126 }, B = { 127, 73, 73, 73, 54 }, C = { 62, 65, 65, 65, 34 }, D = { 127, 65, 65, 34, 28 }, E = { 127, 73, 73, 73, 65 }, F = { 127, 9, 9, 9, 1 }, G = { 62, 65, 73, 73, 122 }, H = { 127, 8, 8, 8, 127 }, I = { 0, 65, 127, 65, 0 },
	J = { 32, 64, 65, 63, 1 }, K = { 127, 8, 20, 34, 65 }, L = { 127, 64, 64, 64, 64 }, M = { 127, 2, 12, 2, 127 }, N = { 127, 4, 8, 16, 127 }, O = { 62, 65, 65, 65, 62 }, P = { 127, 9, 9, 9, 6 }, Q = { 62, 65, 81, 33, 94 }, R = { 127, 9, 25, 41, 70 },
	S = { 70, 73, 73, 73, 49 }, T = { 1, 1, 127, 1, 1 }, U = { 63, 64, 64, 64, 63 }, V = { 31, 32, 64, 32, 31 }, W = { 63, 64, 56, 64, 63 }, X = { 99, 20, 8, 20, 99 }, Y = { 7, 8, 112, 8, 7 }, Z = { 97, 81, 73, 69, 67 }, ["."] = { 0, 96, 96, 0, 0 }, ["-"] = { 8, 8, 8, 8, 8 },
}
-- The bars of a race number, like on a scoreboard but with cut corners: which of the seven are lit.
local BARS = { ["0"] = "abcdef", ["1"] = "bc", ["2"] = "abged", ["3"] = "abgcd", ["4"] = "fgbc", ["5"] = "afgcd", ["6"] = "afgedc", ["7"] = "abc", ["8"] = "abcdefg", ["9"] = "abcdfg" }
local function words(p, text: string, x: number, y: number, w: number, h: number, flip: number)
	local n = #text
	local u = min(w / (n * 6 - 1), h / 7)
	local x0 = -(n * 6 - 1) * u / 2
	for i = 1, n do
		for k, bits in FONT[text:sub(i, i)] or {} do
			for r = 0, 6 do
				if bit32.btest(bits, bit32.lshift(1, r)) then
					local a = x0 + ((i - 1) * 6 + k - 1) * u
					p:rect(if flip > 0 then x + a else x - a - u, y + (2.5 - r) * u, u * 1.04, u * 1.04)
				end
			end
		end
	end
end
local function digit(p, ch: string, x: number, y: number, w: number, h: number, flip: number)
	local t = w * 0.3
	local function bar(x0, y0, x1, y1)
		if flip < 0 then
			x0, x1 = -x1, -x0
		end
		p:rect(x + x0, y + y0, x1 - x0, y1 - y0)
	end
	for k in BARS[ch]:gmatch(".") do
		if k == "a" then
			bar(-w / 2, h / 2 - t, w / 2, h / 2)
		elseif k == "d" then
			bar(-w / 2, -h / 2, w / 2, -h / 2 + t)
		elseif k == "g" then
			bar(-w / 2, -t / 2, w / 2, t / 2)
		elseif k == "b" then
			bar(w / 2 - t, -t / 2, w / 2, h / 2)
		elseif k == "c" then
			bar(w / 2 - t, -h / 2, w / 2, t / 2)
		elseif k == "f" then
			bar(-w / 2, -t / 2, -w / 2 + t, h / 2)
		elseif k == "e" then
			bar(-w / 2, -h / 2, -w / 2 + t, t / 2)
		end
	end
end
local function sponsor(p, i: number, x: number, y: number, w: number, flip: number)
	local s, h = Livery.SPONSORS[(i - 1) % #Livery.SPONSORS + 1], w * 0.3
	if s[2] then
		p:ink(s[2]):poly({ x - w / 2, y - h / 2, x - w / 2 + flip * h * 0.16, y + h / 2, x + w / 2, y + h / 2, x + w / 2 - flip * h * 0.16, y - h / 2 })
	end
	p:ink(s[3])
	words(p, s[1], x, y, w * 0.84, h * 0.6, flip)
end

-- ---------- putting it together ----------
local keep: { any } = {}
-- Paints the sheet for one set-up into a buffer. half: a quarter of the pixels, for cars that are only seen from afar.
function Livery.draw(def, setup, k: number): (buffer, number, number)
	local lv, W, H = setup.livery, floor(SHEET_W * k), floor(SHEET_H * k)
	local px, c = buffer.create(W * H * 4), lv.colors
	local base = colour(c[1])
	for i = 0, W * H - 1 do
		w32(px, i * 4, base)
	end
	local Q, L, hw = PPM * min(1, 5.1 / def.L, 1.5 / def.H), def.L, def.W / 2 + 0.12
	local v = {}
	for name, r in CHART do
		v[name] = function(f)
			local p: any = setmetatable({ px = px, w = W, x0 = floor(r[1] * k), y0 = floor(r[2] * k), x1 = ceil((r[1] + r[3]) * k), y1 = ceil((r[2] + r[4]) * k), a = Q * k, b = 0, m = 0, d = -Q * k, e = r[1] * k, f = (r[2] + r[4]) * k, c = base }, Pen)
			if name == "right" then
				p.a, p.e = -Q * k, (r[1] + L * Q) * k
			elseif name == "top" then
				p.d, p.f = Q * k, (r[2] + r[4] / 2) * k
			elseif name == "front" then
				p.e = (r[1] + r[3] / 2) * k
			elseif name == "rear" then
				p.a, p.e = -Q * k, (r[1] + r[3] / 2) * k
			end
			f(p)
		end
	end
	local paint = D[lv.design]
	if paint then
		paint(v, L, hw, def.H, c)
	end
	-- the wing keeps the first colour
	for _, n in { "wing", "flat" } do
		local r = CHART[n]
		for y = floor(r[2] * k), ceil((r[2] + r[4]) * k) - 1 do
			for x = floor(r[1] * k), ceil((r[1] + r[3]) * k) - 1 do
				w32(px, (y * W + x) * 4, base)
			end
		end
	end
	if lv.spon then
		both(v, function(p)
			local f = if p.a > 0 then 1 else -1
			sponsor(p, lv.spon[1], L * 0.52, def.H * 0.3, 0.62, f)
			sponsor(p, lv.spon[2], L * 0.2, def.H * 0.42, 0.34, f)
		end)
	end
	if lv.num and #lv.num > 0 then
		local function plate(p, x, y, r, f)
			p:ink("#ffffff"):disc(x, y, r, 32)
			p:ink("#14151a")
			local n = #lv.num
			local h = r * 1.02
			local w = min(h * 0.56, r * 1.5 / (n * 1.25))
			for i = 1, n do
				digit(p, lv.num:sub(i, i), x + f * (i - (n + 1) / 2) * w * 1.25, y, w, h, f)
			end
		end
		both(v, function(p)
			plate(p, L * 0.52, def.H * 0.54, 0.21, if p.a > 0 then 1 else -1)
		end)
	end
	-- carbon: a fine dark weave
	local function weave(p, P, x0, x1, y1)
		p:ink("#17181a"):poly(P)
		p:ink("#26282c")
		local u, i = 0.03, 0
		local x = x0
		while x < x1 do
			local y = -y1 + i % 2 * u
			while y < y1 do
				if p.inside(x, y) then
					p:rect(x, y, u, u)
				end
				y += u * 2
			end
			x += u
			i += 1
		end
	end
	if setup.kit.hood == "carbon" or setup.kit.hood == "vent" then
		v.top(function(p)
			local hood, P = def.hood, {}
			for _, q in hood do
				to(P, q[1], q[2])
			end
			for i = #hood, 1, -1 do
				if hood[i][2] > 0.001 then
					to(P, hood[i][1], -hood[i][2])
				end
			end
			if setup.kit.hood == "carbon" then
				p.inside = function(x, y)
					local a, inn = abs(y + 0.015), false
					for i = 1, #hood do
						local s, t = hood[i], hood[i % #hood + 1]
						if (s[2] > a) ~= (t[2] > a) and x + 0.015 < s[1] + (a - s[2]) / (t[2] - s[2]) * (t[1] - s[1]) then
							inn = not inn
						end
					end
					return inn
				end
				weave(p, P, 0, L * 0.45, 0.9)
			end
			-- louvres on either side
			local e = def.ws[1] - 0.16
			local n = min(0.5, (e - hood[1][1]) * 0.5)
			for s = -1, 1, 2 do
				p:ink("#0a0a0b"):poly({ e - n, 0.24 * s, e, 0.2 * s, e, 0.46 * s, e - n + 0.06, 0.42 * s })
				p:ink("#3a3c42")
				for i = 0, 3 do
					local x = e - n + 0.05 + (n - 0.06) * i / 4
					p:poly({ x, 0.25 * s, x + 0.03, 0.25 * s, x + 0.03, 0.42 * s, x, 0.42 * s })
				end
			end
		end)
	end
	if setup.kit.roof == "carbon" then
		v.top(function(p)
			local a, b = def.ws[2] - 0.04, def.rw[1] + 0.04
			p.inside = function()
				return true
			end
			weave(p, { a, -1, b, -1, b, 1, a, 1 }, a, b, 1)
		end)
	end
	return px, W, H
end

-- The picture for a car, or nil where one plain colour does. The newest two dozen are kept.
function Livery.paint(def, setup, lod: string): any
	local lv, kit = setup.livery, setup.kit
	if not D[lv.design] and not lv.spon and not lv.num and kit.hood ~= "carbon" and kit.hood ~= "vent" and kit.roof ~= "carbon" then
		return nil
	end
	local sp = lv.spon or {}
	local key = table.concat({ def.id, lod, lv.design, table.concat(lv.colors, ","), tostring(sp[1]), tostring(sp[2]), tostring(lv.num), tostring(kit.hood), tostring(kit.roof) }, "|")
	for i, q in keep do
		if q.key == key then
			table.insert(keep, 1, table.remove(keep, i))
			return q.content
		end
	end
	local good, q = pcall(function()
		local px, W, H = Livery.draw(def, setup, if lod == "lo" then 0.25 else 0.5)
		local img = AssetService:CreateEditableImage({ Size = Vector2.new(W, H) })
		img:WritePixelsBuffer(Vector2.zero, Vector2.new(W, H), px)
		return { key = key, img = img, content = Content.fromObject(img) }
	end)
	if not good or not q then
		return nil
	end
	table.insert(keep, 1, q)
	while #keep > 24 do
		table.remove(keep) -- let go of; a car that still wears it keeps it alive
	end
	return q.content
end
Livery.DESIGNS = D
return Livery
