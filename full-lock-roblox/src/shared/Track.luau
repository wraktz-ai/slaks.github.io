--!nonstrict
--!native
--!optimize 2
-- A course: straights and constant-radius bends, closed into a loop, smoothed and sampled every two metres.
-- Samples are numbered from 0 and kept in buffers. Metres; x to the left and z ahead when you face +z.
local Util = require(script.Parent.Util)
local Courses = require(script.Parent.Data.Courses)

local clamp, lerp, wrapPi, sign, TAU = Util.clamp, Util.lerp, Util.wrapPi, Util.sign, Util.TAU
local floor, sqrt, sin, cos, atan2, abs, max, min, rad, pi = math.floor, math.sqrt, math.sin, math.cos, math.atan2, math.abs, math.max, math.min, math.rad, math.pi
local get, set = buffer.readf32, buffer.writef32

local STEP = 2
local Track = {}
Track.__index = Track

local byId = {}
for _, t in Courses.TRACKS do
	byId[t.id] = t
end
byId.strip = Courses.STRIP
byId.meet = Courses.MEET
Track.byId, Track.list, Track.STRIP, Track.MEET = byId, Courses.TRACKS, Courses.STRIP, Courses.MEET

local function f32(n: number, f: ((number) -> number)?): buffer
	local b = buffer.create(n * 4)
	if f then
		for i = 0, n - 1 do
			set(b, i * 4, f(i))
		end
	end
	return b
end

-- Running average round the loop, r samples to each side. Plain arrays from 0 to n - 1.
local function blur(a: { [number]: number }, n: number, r: number): { [number]: number }
	local o, s = table.create(n), 0
	for i = -r, r do
		s += a[i % n]
	end
	for i = 0, n - 1 do
		o[i] = s / (2 * r + 1)
		s += a[(i + r + 1) % n] - a[(i - r) % n]
	end
	return o
end

-- Adjusts the straights by the smallest amount that brings the lap back to its start.
local function close(seg)
	local S = {}
	for _, s in seg do
		table.insert(S, if #s == 1 then { len = s[1], k = 0, base = s[1] } else { len = s[1] * rad(abs(s[2])), k = sign(s[2]) / s[1] })
	end
	for _ = 1, 60 do
		local x, z, h, dirs = 0, 0, 0, {}
		for _, s in S do
			if s.k == 0 then
				table.insert(dirs, { sin(h), cos(h), s })
				x += sin(h) * s.len
				z += cos(h) * s.len
			else
				local a = s.k * s.len
				x += (cos(h) - cos(h + a)) / s.k
				z += (sin(h + a) - sin(h)) / s.k
				h += a
			end
		end
		if sqrt(x * x + z * z) < 1e-6 then
			break
		end
		local free, a, b, c = {}, 0, 0, 0
		for _, d in dirs do
			local s = d[3]
			if s.len > s.base * 0.35 + 0.01 or d[1] * x + d[2] * z < 0 then
				table.insert(free, d)
				a += d[1] * d[1] * s.base
				b += d[1] * d[2] * s.base
				c += d[2] * d[2] * s.base
			end
		end
		local det = a * c - b * b
		if det == 0 then
			det = 1e-9
		end
		local lx, lz = (c * x - b * z) / det, (a * z - b * x) / det
		for _, d in free do
			local s = d[3]
			s.len = max(s.base * 0.35, s.len - (d[1] * lx + d[2] * lz) * s.base)
		end
	end
	local len = 0
	for _, s in S do
		len += s.len
	end
	return S, len
end

function Track.new(def, reverse: boolean?)
	local self: any = setmetatable({}, Track)
	if reverse then
		local seg, n = { def.seg[1] }, #def.seg
		for i = n, 2, -1 do
			local s = def.seg[i]
			table.insert(seg, if #s > 1 then { s[1], -s[2] } else s)
		end
		local elev = {}
		for _, e in def.elev do
			table.insert(elev, { if e[1] ~= 0 then 1 - e[1] else 0, e[2] })
		end
		table.sort(elev, function(a, b)
			return a[1] < b[1]
		end)
		local d = table.clone(def)
		d.reverse, d.seg, d.elev, d.verge = true, seg, elev, { def.verge[2], def.verge[1] }
		def = d
	end
	self.def, self.w, self.grip, self.corners, self.gap = def, def.w, def.grip or 1, {}, 0
	if def.open then
		self:straight(def)
		return self
	elseif def.ring then
		self:round(def)
		return self
	end
	local segs, len = close(def.seg)
	local lead = segs[1].len * 0.55 -- the line sits just past the middle of the first straight
	table.insert(segs, { len = lead, k = 0 })
	segs[1] = { len = segs[1].len - lead, k = segs[1].k }
	-- curvature every metre, eased so bends tighten progressively
	local M, k, i, at, target = floor(len + 0.5), {}, 0, 0, 0
	for _, s in segs do
		local stop = at + s.len
		while i < M and i + 0.5 < stop do
			k[i] = s.k
			i += 1
		end
		at = stop
		target += s.k * s.len
	end
	while i < M do
		k[i] = 0
		i += 1
	end
	local ks, sum = blur(blur(k, M, 9), M, 9), 0
	for j = 0, M - 1 do
		sum += ks[j]
	end
	for j = 0, M - 1 do
		ks[j] += (target - sum) / M
	end
	local x, z, h = 0, 0, 0
	local PX, PZ = { [0] = 0 }, { [0] = 0 }
	for j = 0, M - 1 do
		local m = h + ks[j] / 2
		x += sin(m)
		z += cos(m)
		h += ks[j]
		PX[j + 1], PZ[j + 1] = x, z
	end
	local ex, ez = PX[M], PZ[M]
	for j = 0, M do
		PX[j] -= ex * j / M
		PZ[j] -= ez * j / M
	end
	self.gap = sqrt(ex * ex + ez * ez)
	local total, cum = 0, { [0] = 0 }
	for j = 1, M do
		total += sqrt((PX[j] - PX[j - 1]) ^ 2 + (PZ[j] - PZ[j - 1]) ^ 2)
		cum[j] = total
	end
	local n = floor(total / STEP + 0.5)
	local st = total / n
	self.n, self.step, self.len = n, st, total
	for _, q in { "X", "Z", "Y", "TX", "TZ", "K", "SL", "WL", "WR", "HL", "BK" } do
		self[q] = f32(n)
	end
	local X, Z, Y, TX, TZ, K = self.X, self.Z, self.Y, self.TX, self.TZ, self.K
	local j, x0, x1, z0, z1 = 0, 1e9, -1e9, 1e9, -1e9
	for q = 0, n - 1 do
		local s = q * st
		while cum[j + 1] < s do
			j += 1
		end
		local f = (s - cum[j]) / (cum[j + 1] - cum[j])
		set(X, q * 4, lerp(PX[j], PX[j + 1], f))
		set(Z, q * 4, lerp(PZ[j], PZ[j + 1], f))
		x0, x1, z0, z1 = min(x0, get(X, q * 4)), max(x1, get(X, q * 4)), min(z0, get(Z, q * 4)), max(z1, get(Z, q * 4))
	end
	local mx, mz = (x0 + x1) / 2, (z0 + z1) / 2
	for q = 0, n - 1 do
		set(X, q * 4, get(X, q * 4) - mx)
		set(Z, q * 4, get(Z, q * 4) - mz)
	end
	for q = 0, n - 1 do
		local a, b = (q + n - 1) % n * 4, (q + 1) % n * 4
		local dx, dz = get(X, b) - get(X, a), get(Z, b) - get(Z, a)
		local l = sqrt(dx * dx + dz * dz)
		set(TX, q * 4, dx / l)
		set(TZ, q * 4, dz / l)
	end
	for q = 0, n - 1 do
		local a, b = (q + n - 1) % n * 4, (q + 1) % n * 4
		set(K, q * 4, wrapPi(atan2(get(TX, b), get(TZ, b)) - atan2(get(TX, a), get(TZ, a))) / (2 * st))
	end
	self:heights(def.elev)
	for q = 0, n - 1 do
		set(self.HL, q * 4, def.w)
		set(self.WL, q * 4, def.w + def.verge[1])
		set(self.WR, q * 4, def.w + def.verge[2])
		set(self.SL, q * 4, (get(Y, (q + 1) % n * 4) - get(Y, (q + n - 1) % n * 4)) / (2 * st))
	end
	self:findCorners()
	return self
end

-- The drag strip: samples run forward from the start line to the far end; those before the line sit at the back of the list.
function Track:straight(def)
	local back, on = floor(def.open[1] / STEP + 0.5), floor(def.open[2] / STEP + 0.5)
	local n = back + on
	local function flat()
		return 0
	end
	self.n, self.step, self.len, self.open = n, STEP, n * STEP, { -back, on - 1 }
	self.X, self.Y, self.TX, self.K, self.SL, self.BK = f32(n, flat), f32(n, flat), f32(n, flat), f32(n, flat), f32(n, flat), f32(n, flat)
	self.Z = f32(n, function(q)
		return (if q < on then q else q - n) * STEP
	end)
	self.TZ = f32(n, function()
		return 1
	end)
	self:edges(def)
end
function Track:edges(def)
	self.HL = f32(self.n, function()
		return def.w
	end)
	self.WL = f32(self.n, function()
		return def.w + def.verge[1]
	end)
	self.WR = f32(self.n, function()
		return def.w + def.verge[2]
	end)
end

-- The lane round the car park: an exact rounded rectangle, driven with its middle on the left.
function Track:round(def)
	local cx, cz, a, b, r = table.unpack(def.ring)
	local A, B, Q = 2 * (a - r), 2 * (b - r), pi / 2
	local arc = r * Q
	local len = 2 * (A + B) + 4 * arc
	local n = floor(len / STEP + 0.5)
	local st = len / n
	self.n, self.step, self.len = n, st, len
	for _, q in { "X", "Z", "Y", "TX", "TZ", "K", "SL", "BK" } do
		self[q] = f32(n)
	end
	self:edges(def)
	local legs = { { false, B / 2 }, { true, arc }, { false, A }, { true, arc }, { false, B }, { true, arc }, { false, A }, { true, arc }, { false, B / 2 } }
	local x, z, h, k, at = cx - a, cz, 0, 1, 0
	for q = 0, n - 1 do
		local s = q * st
		while s - at > legs[k][2] + 1e-6 do
			local l = legs[k][2]
			if legs[k][1] then
				x += r * (cos(h) - cos(h + Q))
				z += r * (sin(h + Q) - sin(h))
				h += Q
			else
				x += sin(h) * l
				z += cos(h) * l
			end
			at += l
			k += 1
		end
		local d, bend = s - at, legs[k][1]
		local g = h + (if bend then d / r else 0)
		set(self.X, q * 4, x + (if bend then r * (cos(h) - cos(g)) else sin(h) * d))
		set(self.Z, q * 4, z + (if bend then r * (sin(g) - sin(h)) else cos(h) * d))
		set(self.TX, q * 4, sin(g))
		set(self.TZ, q * 4, cos(g))
		set(self.K, q * 4, if bend then 1 / r else 0)
	end
end

function Track:heights(kn)
	if #kn < 2 then
		return
	end
	local n, K, raw, j = self.n, table.clone(kn), {}, 1
	table.insert(K, { 1 + kn[1][1], kn[1][2] })
	for q = 0, n - 1 do
		local f = q / n
		while f > K[j + 1][1] do
			j += 1
		end
		raw[q] = lerp(K[j][2], K[j + 1][2], (f - K[j][1]) / (K[j + 1][1] - K[j][1]))
	end
	local w = floor(45 / self.step + 0.5)
	local s = blur(blur(raw, n, w), n, w)
	for q = 0, n - 1 do
		set(self.Y, q * 4, s[q])
	end
end

-- Bends worth talking about: used for scoring, clipping points and warning signs.
function Track:findCorners()
	local n, K, step, list = self.n, self.K, self.step, {}
	local function at(q: number): number
		return get(K, q % n * 4)
	end
	local function on(q: number): boolean
		return abs(at(q)) > 1 / 130
	end
	local q0 = 0
	while on(q0) and q0 < n do
		q0 += 1
	end
	local i = q0
	while i < q0 + n do
		if on(i) then
			local j, turn, best, d = i, 0, 0, sign(at(i))
			while on(j) and sign(at(j)) == d do
				local v = abs(at(j))
				turn += v * step
				best = max(best, v)
				j += 1
			end
			if turn > 0.45 then
				table.insert(list, { i0 = i % n, i1 = j % n, apex = floor((i + j) / 2 + 0.5) % n, dir = d, R = 1 / best, turn = turn, s0 = (i % n) * step, len = (j - i) * step })
			end
			i = j - 1
		end
		i += 1
	end
	table.sort(list, function(a, b)
		return a.i0 < b.i0
	end)
	self.corners = list
end

function Track:idx(i: number): number
	return i % self.n
end

-- Interpolated centre-line data at a fractional index.
function Track:fill(q, fi: number)
	local n = self.n
	local fl = floor(fi)
	local a, f = fl % n, fi - fl
	local b = (a + 1) % n * 4
	local step = self.step
	q.fi, q.i, q.s = fi, a, (fi * step) % self.len
	a *= 4
	local X, Z, Y, TX, TZ, K, SL, WL, WR, HL = self.X, self.Z, self.Y, self.TX, self.TZ, self.K, self.SL, self.WL, self.WR, self.HL
	q.x = get(X, a) + (get(X, b) - get(X, a)) * f
	q.z = get(Z, a) + (get(Z, b) - get(Z, a)) * f
	q.y = get(Y, a) + (get(Y, b) - get(Y, a)) * f
	local tx, tz = get(TX, a) + (get(TX, b) - get(TX, a)) * f, get(TZ, a) + (get(TZ, b) - get(TZ, a)) * f
	local l = sqrt(tx * tx + tz * tz)
	if l == 0 then
		l = 1
	end
	q.tx, q.tz = tx / l, tz / l
	q.k = get(K, a) + (get(K, b) - get(K, a)) * f
	q.slope = get(SL, a) + (get(SL, b) - get(SL, a)) * f
	q.wl = get(WL, a) + (get(WL, b) - get(WL, a)) * f
	q.wr = get(WR, a) + (get(WR, b) - get(WR, a)) * f
	q.hw = get(HL, a) + (get(HL, b) - get(HL, a)) * f
	return q
end
function Track:at(s: number, q)
	return self:fill(q or {}, s / self.step)
end

-- Finds the nearest point on the centre line. Pass last frame's result back in as q to search only nearby.
function Track:locate(x: number, z: number, q_, wide: boolean?)
	local q = q_ or {}
	local X, Z, n = self.X, self.Z, self.n
	local bi, bd = q.i or -1, 1e12
	if bi < 0 or wide then
		for i = 0, n - 1, 3 do
			local d = (get(X, i * 4) - x) ^ 2 + (get(Z, i * 4) - z) ^ 2
			if d < bd then
				bd, bi = d, i
			end
		end
	end
	bd = 1e12
	local c = bi
	for j = c - 7, c + 7 do
		local i = j % n
		local d = (get(X, i * 4) - x) ^ 2 + (get(Z, i * 4) - z) ^ 2
		if d < bd then
			bd, bi = d, i
		end
	end
	local far = abs(bi - c)
	if far >= 7 and far < n - 7 and not ((q.d or 0) > 1) then
		q.i, q.d = bi, (q.d or 0) + 1
		return self:locate(x, z, q)
	end
	local f = ((x - get(X, bi * 4)) * get(self.TX, bi * 4) + (z - get(Z, bi * 4)) * get(self.TZ, bi * 4)) / self.step
	q.d = 0
	self:fill(q, bi + f)
	q.lat = (x - q.x) * q.tz - (z - q.z) * q.tx
	return q
end

-- Point beside the road: lateral offset is positive to the left. Returns x, y, z.
function Track:beside(q, lat: number): (number, number, number)
	return q.x + q.tz * lat, q.y, q.z - q.tx * lat
end
-- The same at a whole sample.
function Track:P(i: number, lat: number, dy: number?): (number, number, number)
	local a = i % self.n * 4
	return get(self.X, a) + get(self.TZ, a) * lat, get(self.Y, a) + (dy or 0), get(self.Z, a) - get(self.TX, a) * lat
end
-- One value of a sample, for example track:val("K", i).
function Track:val(name: string, i: number): number
	return get(self[name], i % self.n * 4)
end

-- Line of least curvature between the road edges (out-in-out), as lateral offsets from the centre.
function Track:racingLine(margin: number?): buffer
	local m, n, X, Z, TX, TZ, HL = margin or 1.5, self.n, self.X, self.Z, self.TX, self.TZ, self.HL
	local e = table.create(n)
	for i = 0, n - 1 do
		e[i] = 0
	end
	local A, B = -1 / 6, 4 / 6
	for _, pass in { { 16, 60 }, { 8, 90 }, { 4, 120 }, { 2, 60 } } do
		local h = pass[1]
		for it = 0, pass[2] - 1 do
			local back = it % 2 == 1
			for j = 0, n - 1 do
				local i = if back then n - 1 - j else j
				local a, b, c, d = (i - 2 * h) % n, (i - h) % n, (i + h) % n, (i + 2 * h) % n
				local gx = A * (get(X, a * 4) + get(TZ, a * 4) * e[a])
				gx += B * (get(X, b * 4) + get(TZ, b * 4) * e[b])
				gx += B * (get(X, c * 4) + get(TZ, c * 4) * e[c])
				gx += A * (get(X, d * 4) + get(TZ, d * 4) * e[d])
				local gz = A * (get(Z, a * 4) - get(TX, a * 4) * e[a])
				gz += B * (get(Z, b * 4) - get(TX, b * 4) * e[b])
				gz += B * (get(Z, c * 4) - get(TX, c * 4) * e[c])
				gz += A * (get(Z, d * 4) - get(TX, d * 4) * e[d])
				local o, lim = i * 4, get(HL, i * 4) - m
				e[i] = clamp(e[i] + ((gx - get(X, o)) * get(TZ, o) - (gz - get(Z, o)) * get(TX, o) - e[i]) * 0.7, -lim, lim)
			end
		end
	end
	local s = blur(blur(e, n, 3), n, 3)
	return f32(n, function(i)
		return s[i]
	end)
end

-- Curvature of an offset line, for working out cornering speeds.
function Track:lineCurvature(e: buffer): buffer
	local n, X, Z, TX, TZ, out = self.n, self.X, self.Z, self.TX, self.TZ, table.create(self.n)
	local px, pz = table.create(n), table.create(n)
	for i = 0, n - 1 do
		px[i], pz[i] = get(X, i * 4) + get(TZ, i * 4) * get(e, i * 4), get(Z, i * 4) - get(TX, i * 4) * get(e, i * 4)
	end
	local tmp = buffer.create(4)
	for i = 0, n - 1 do
		local a, c = (i - 4) % n, (i + 4) % n
		local ux, uz, vx, vz = px[i] - px[a], pz[i] - pz[a], px[c] - px[i], pz[c] - pz[i]
		set(tmp, 0, wrapPi(atan2(vx, vz) - atan2(ux, uz)) / ((sqrt(ux * ux + uz * uz) + sqrt(vx * vx + vz * vz)) / 2))
		out[i] = get(tmp, 0)
	end
	local s = blur(out, n, 2)
	return f32(n, function(i)
		return s[i]
	end)
end

-- Fastest safe speed at every point given cornering, braking and engine limits (m/s, m/s²).
function Track:speedProfile(k: buffer, o): buffer
	local n, step, ay, brake, acc, top = self.n, self.step, o.ay or 9, o.brake or 8, o.acc, o.top or 90
	local v = f32(n, function(i)
		return min(top, sqrt(ay / max(abs(get(k, i * 4)), 1e-4)))
	end)
	for _ = 1, 2 do
		for i = n - 1, 0, -1 do
			local b = get(v, (i + 1) % n * 4)
			set(v, i * 4, min(get(v, i * 4), sqrt(b * b + 2 * brake * step)))
		end
	end
	for _ = 1, 2 do
		for i = 0, n - 1 do
			local a = get(v, (i + n - 1) % n * 4)
			set(v, i * 4, min(get(v, i * 4), sqrt(a * a + 2 * acc(a) * step)))
		end
	end
	return v
end

Track.f32, Track.TAU = f32, TAU
return Track
