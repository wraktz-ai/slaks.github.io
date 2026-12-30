--!nonstrict
--!native
--!optimize 2
-- Builds the place round a course: ground, road, kerbs, barriers, lamps, start gantry, sky and light. Scenes.luau adds what makes each one special.
-- Everything is worked out in metres and only exists on this player's device.
local Lighting = game:GetService("Lighting")
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Util = require(Shared.Util)
local MeshKit = require(script.Parent.MeshKit)

local clamp, lerp, smooth, rng = Util.clamp, Util.lerp, Util.smooth, Util.rng
local floor, abs, max, min, sin, cos, atan2, sqrt, pi = math.floor, math.abs, math.max, math.min, math.sin, math.cos, math.atan2, math.sqrt, math.pi
local get = buffer.readf32
local S, Geo, M = MeshKit.S, MeshKit.Geo, Enum.Material
local rgb = Color3.fromRGB

local World = { S = S }
World.__index = World

-- ---------- what the places are like ----------
-- styles: material, colour, reflectance. clock and latitude put the sun where the web game has it.
local GRASS, CONC = { M.Grass, rgb(92, 116, 58) }, { M.Concrete, rgb(150, 150, 147) }
local ENVS = {
	park = {
		clock = 15.4, lat = 20, bright = 2.6, ambient = rgb(112, 118, 126), haze = rgb(178, 196, 210), density = 0.26, hazeN = 1.2, cover = 0.55, exposure = 0.1, flat = true, wall = "block", tyres = true, line = rgb(236, 234, 226),
		road = { M.Asphalt, rgb(96, 98, 102) }, ground = { M.Asphalt, rgb(108, 110, 112) }, verge = { M.Asphalt, rgb(104, 106, 108) }, far = GRASS, hills = { M.Grass, rgb(92, 112, 72), 60 },
	},
	day = {
		clock = 11.2, lat = 32, bright = 3, ambient = rgb(108, 118, 132), haze = rgb(170, 194, 220), density = 0.24, hazeN = 1, cover = 0.45, exposure = 0.1, wall = "armco", tyres = true, kerb = true, amp = 9, seed = 8, cell = 7, line = rgb(240, 240, 236),
		road = { M.Asphalt, rgb(84, 86, 92) }, ground = GRASS, verge = { M.Grass, rgb(98, 124, 60) }, hills = { M.Grass, rgb(70, 92, 62), 210, M.Rock },
	},
	sakura = {
		clock = 7.4, lat = 26, bright = 3, ambient = rgb(122, 116, 118), haze = rgb(226, 206, 200), density = 0.33, hazeN = 1.9, cover = 0.4, exposure = 0.15, wall = "rail", amp = 34, seed = 5, cell = 7, air = "petals", line = rgb(238, 238, 234), centre = rgb(232, 176, 48),
		road = { M.Asphalt, rgb(80, 82, 88) }, ground = { M.Grass, rgb(82, 104, 54) }, verge = { M.Ground, rgb(122, 116, 96) }, hills = { M.LeafyGrass, rgb(78, 98, 66), 260 },
	},
	harbor = {
		clock = 0.4, lat = 35, bright = 1.6, ambient = rgb(58, 62, 80), haze = rgb(30, 34, 46), density = 0.3, hazeN = 0.6, cover = 0.2, exposure = 0.35, flat = true, night = true, wall = "jersey", stripe = { rgb(232, 178, 26), rgb(26, 27, 30) }, lamp = rgb(255, 214, 164), gap = 32, lampH = 9, seed = 12, line = rgb(214, 170, 60),
		road = { M.Asphalt, rgb(74, 74, 80), 0.06 }, ground = { M.Concrete, rgb(98, 96, 96) }, verge = { M.Concrete, rgb(92, 92, 94) },
	},
	neon = {
		clock = 0.2, lat = 35, bright = 1.4, ambient = rgb(70, 62, 88), haze = rgb(48, 38, 66), density = 0.28, hazeN = 0.8, cover = 0.3, exposure = 0.35, flat = true, night = true, wall = "jersey", stripe = { rgb(216, 32, 44), rgb(233, 233, 234) }, lamp = rgb(255, 236, 214), gap = 36, lampH = 10, seed = 21, line = rgb(236, 236, 240), dash = true,
		road = { M.Asphalt, rgb(66, 66, 74), 0.08 }, ground = { M.Pavement, rgb(92, 92, 100) }, verge = { M.Concrete, rgb(84, 84, 92) },
	},
	canyon = {
		clock = 17.1, lat = 18, bright = 3.2, ambient = rgb(120, 104, 96), haze = rgb(232, 190, 150), density = 0.3, hazeN = 1.6, cover = 0.2, exposure = 0.05, wall = "rail", amp = 26, seed = 31, cell = 9, air = "dust", line = rgb(238, 236, 226), centre = rgb(236, 178, 44),
		road = { M.Asphalt, rgb(108, 102, 96) }, ground = { M.Sand, rgb(214, 158, 100) }, verge = { M.Sand, rgb(202, 148, 96) }, hills = { M.Sandstone, rgb(198, 134, 86), 190 },
	},
	snow = {
		clock = 9.2, lat = 40, bright = 2.4, ambient = rgb(150, 158, 176), haze = rgb(216, 222, 232), density = 0.38, hazeN = 2.2, cover = 0.8, exposure = 0, wall = "bank", amp = 18, seed = 44, cell = 7, air = "snow", 
		road = { M.Snow, rgb(196, 204, 218) }, ground = { M.Snow, rgb(238, 242, 250) }, verge = { M.Snow, rgb(228, 234, 244) }, hills = { M.Snow, rgb(214, 222, 236), 230 },
	},
	strip = {
		clock = 18.35, lat = 10, bright = 1.8, ambient = rgb(84, 84, 104), haze = rgb(110, 96, 116), density = 0.28, hazeN = 1, cover = 0.45, exposure = 0.3, flat = true, night = true, wall = "block", lamp = rgb(255, 244, 226), gap = 46, lampH = 13, seed = 9, line = rgb(238, 238, 236),
		road = { M.Asphalt, rgb(82, 82, 88), 0.04 }, ground = { M.Asphalt, rgb(92, 93, 97) }, verge = { M.Asphalt, rgb(88, 89, 93) }, far = GRASS, hills = { M.Grass, rgb(60, 72, 54), 40 },
	},
	meet = {
		clock = 0.6, lat = 35, bright = 1.5, ambient = rgb(78, 72, 96), haze = rgb(44, 38, 62), density = 0.26, hazeN = 0.7, cover = 0.25, exposure = 0.35, flat = true, night = true, lamp = rgb(255, 236, 214), lampH = 9.5, seed = 17,
		road = { M.Asphalt, rgb(78, 78, 86), 0.05 }, ground = { M.Asphalt, rgb(80, 80, 88), 0.05 }, verge = { M.Asphalt, rgb(80, 80, 88) },
	},
}
World.ENVS = ENVS

-- ---------- noise ----------
local NG
local function n2(x: number, y: number): number
	if not NG then
		local r = rng(77)
		NG = table.create(65536)
		for i = 1, 65536 do
			NG[i] = r()
		end
	end
	local i, j = floor(x), floor(y)
	local f, h = x - i, y - j
	local u, v = f * f * (3 - 2 * f), h * h * (3 - 2 * h)
	local p0, p1, q0, q1 = (i % 256) * 256, ((i + 1) % 256) * 256, j % 256 + 1, (j + 1) % 256 + 1
	local a, b = NG[p0 + q0], NG[p0 + q1]
	a += (NG[p1 + q0] - a) * u
	b += (NG[p1 + q1] - b) * u
	return a + (b - a) * v
end
local function noise(x: number, y: number): number
	return n2(x, y) * 0.55 + n2(x * 2.1 + 9, y * 2.1 + 4) * 0.28 + n2(x * 4.3 + 3, y * 4.3 + 8) * 0.17
end
World.noise = noise

-- ---------- parts ----------
function World:dress(p: BasePart, st): BasePart
	p.Material, p.Color, p.Reflectance = st[1], st[2], st[3] or 0
	p.Anchored, p.CanCollide, p.CanTouch, p.CanQuery = true, false, false, false
	p.TopSurface, p.BottomSurface = Enum.SurfaceType.Smooth, Enum.SurfaceType.Smooth
	return p
end
-- A box in metres, standing on y and turned by ry. st: { material, colour, reflectance }.
function World:box(x: number, y: number, z: number, w: number, h: number, l: number, ry: number, st, plain: boolean?): Part
	local p = Instance.new("Part")
	p.Size = Vector3.new(w, h, l) * S
	p.CFrame = CFrame.new(x * S, (y + h / 2) * S, z * S) * CFrame.Angles(0, ry, 0)
	self:dress(p, st)
	p.CastShadow = not plain
	p.Parent = self.folder
	return p
end
-- Hands finished geometry over to be baked.
function World:mesh(geo, st, plain: boolean?, double: boolean?)
	if #geo.F == 0 then
		return
	end
	self.jobs:run(function()
		local p = geo:make()
		if p then
			self:dress(p, st)
			p.CastShadow = not plain
			if double then
				p.DoubleSided = true
			end
			p.Parent = self.folder
		end
	end)
end

function World:P(i: number, lat: number, dy: number?): (number, number, number)
	return self.track:P(i, lat, dy)
end

-- Runs a cross-section along the road. prof(i) gives { { offset, height } } from left to right as the driver sees it.
-- pick(i, j): the style of the piece between point j and j + 1, or nil to leave it out. hard: flat faces, for walls and kerbs.
function World:sweep(prof, pick, o)
	o = o or {}
	local t = self.track
	local from, to = o.from or (if t.open then t.open[1] else 0), o.to or (if t.open then t.open[2] else t.n)
	for a = from, to - 1, o.chunk or 64 do
		local b, geos, rows = min(to, a + (o.chunk or 64)), {}, {}
		for i = a - 1, b + 1 do
			local row, T, X, Y, Z, TX, TZ = {}, i % t.n * 4, t.X, t.Y, t.Z, t.TX, t.TZ
			if t.open then
				T = clamp(i, t.open[1], t.open[2]) % t.n * 4
			end
			local x, y, z, tx, tz = get(X, T), get(Y, T), get(Z, T), get(TX, T), get(TZ, T)
			for j, p in prof(i % t.n) do
				row[j] = Vector3.new(x + tz * p[1], y + p[2], z - tx * p[1])
			end
			rows[i] = row
		end
		local seen = {}
		for i = a, b - 1 do
			local r0, r1 = rows[i], rows[i + 1]
			for j = 1, #r0 - 1 do
				local st = pick(i % t.n, j)
				if st then
					local g = geos[st]
					if not g then
						g = Geo.new()
						geos[st], seen[st] = g, {}
					end
					if o.hard then
						g:face(r0[j], r0[j + 1], r1[j + 1], r1[j])
					else
						local s, id = seen[st], {}
						for k, q in { { i, j }, { i, j + 1 }, { i + 1, j + 1 }, { i + 1, j } } do
							local key = q[1] * 64 + q[2]
							if not s[key] then
								local row, m = rows[q[1]], #r0
								local p = row[q[2]]
								local n = (row[min(m, q[2] + 1)] - row[max(1, q[2] - 1)]):Cross(rows[q[1] + 1][q[2]] - rows[q[1] - 1][q[2]])
								n = if n.Magnitude > 1e-9 then n.Unit else Vector3.yAxis
								local v = if o.shade then o.shade(q[1] % t.n, q[2]) else nil
								s[key] = g:v(p.X, p.Y, p.Z, n.X, n.Y, n.Z, if v then Color3.new(v, v, v) else nil)
							end
							id[k] = s[key]
						end
						g:quad(id[1], id[2], id[3], id[4])
					end
				end
			end
		end
		for st, g in geos do
			self:mesh(g, st, o.plain, o.double)
		end
	end
end
-- The same for something beside the road: prof counts outwards from the barrier line on side s (1 left, -1 right).
function World:side(s: number, prof, pick, o)
	local t = self.track
	local W = if s > 0 then t.WL else t.WR
	self:sweep(function(i)
		local b, p, out = get(W, i * 4), prof(i), {}
		local n = #p
		for k = 1, n do
			local q = if s > 0 then p[n + 1 - k] else p[k]
			out[k] = { s * (b + q[1]), q[2] }
		end
		return out
	end, function(i, j)
		return pick(i, if s > 0 then #prof(i) - j else j)
	end, o)
end

-- ---------- where things may stand ----------
function World:nearest(x: number, z: number): (number, number)
	local t = self.track
	local X, Z, n = t.X, t.Z, t.n
	local a, b, da, db = 0, 0, 1e12, 1e12
	for i = 0, n - 1, 14 do
		local d = (get(X, i * 4) - x) ^ 2 + (get(Z, i * 4) - z) ^ 2
		if d < da then
			b, db, a, da = a, da, i, d
		elseif d < db then
			b, db = i, d
		end
	end
	local bd, bi = 1e12, 0
	for k = 1, if db < da * 2.2 + 900 then 2 else 1 do
		local c = if k == 1 then a else b
		local m, md = c, 1e12
		for j = -14, 14, 4 do
			local i = (c + j) % n
			local d = (get(X, i * 4) - x) ^ 2 + (get(Z, i * 4) - z) ^ 2
			if d < md then
				md, m = d, i
			end
		end
		for j = -3, 3 do
			local i = (m + j) % n
			local d = (get(X, i * 4) - x) ^ 2 + (get(Z, i * 4) - z) ^ 2
			if d < bd then
				bd, bi = d, i
			end
		end
	end
	return bi, sqrt(bd)
end
function World:clear(x: number, z: number, r: number): boolean
	local i, d = self:nearest(x, z)
	return d > max(get(self.track.WL, i * 4), get(self.track.WR, i * 4)) + r
end
-- n random spots between near and far metres from the barrier.
function World:scatter(n: number, near: number, far: number, pad: number?, pow: number?)
	local t, r, out, k = self.track, self.rnd, {}, 0
	while k < n * 3 and #out < n do
		k += 1
		local i, s = floor(r() * t.n), if r() < 0.5 then 1 else -1
		local lat = s * (get(if s > 0 then t.WL else t.WR, i * 4) + near + r() ^ (pow or 1.6) * (far - near))
		local x, _, z = self:P(i, lat)
		if self:clear(x, z, near * 0.8 * (pad or 1)) then
			table.insert(out, { x = x, z = z, y = self.heightAt(x, z), i = i, s = s })
		end
	end
	return out
end
-- Evenly spaced spots just outside the barrier: { sample, offset }.
function World:along(gap: number, off: number, ok)
	local t, l = self.track, {}
	for i = 0, t.n - 3, max(1, floor(gap / t.step + 0.5)) do
		for s = 1, -1, -2 do
			if not ok or ok(i, s) then
				local lat = s * (get(if s > 0 then t.WL else t.WR, i * 4) + off)
				local x, _, z = self:P(i, lat)
				if self:clear(x, z, off * 0.8) then
					table.insert(l, { i, lat })
				end
			end
		end
	end
	return l
end
function World:heading(i: number): number
	return atan2(self.track:val("TX", i), self.track:val("TZ", i))
end
function World:straight(i: number, n: number): boolean
	for j = -n, n do
		if abs(self.track:val("K", i + j)) > 0.004 then
			return false
		end
	end
	return true
end

-- ---------- ground ----------
function World:buildGround()
	local t, e = self.track, self.e
	local x0, x1, z0, z1 = 1e9, -1e9, 1e9, -1e9
	for i = 0, t.n - 1 do
		local x, z = get(t.X, i * 4), get(t.Z, i * 4)
		x0, x1, z0, z1 = min(x0, x), max(x1, x), min(z0, z), max(z1, z)
	end
	self.inner = { x0, z0, x1, z1 }
	local pad = if e.flat then 170 else 150
	x0, x1, z0, z1 = x0 - pad, x1 + pad, z0 - pad, z1 + pad
	self.bounds = { x0, z0, x1, z1 }
	-- big flat tiles; one part can be 2048 studs long
	local function slab(ax: number, az: number, bx: number, bz: number, top: number, st)
		local nx, nz = math.ceil((bx - ax) / 560), math.ceil((bz - az) / 560)
		for i = 0, nx - 1 do
			for j = 0, nz - 1 do
				local cx0, cx1, cz0, cz1 = lerp(ax, bx, i / nx), lerp(ax, bx, (i + 1) / nx), lerp(az, bz, j / nz), lerp(az, bz, (j + 1) / nz)
				self:box((cx0 + cx1) / 2, top - 1, (cz0 + cz1) / 2, cx1 - cx0, 1, cz1 - cz0, 0, st, true)
			end
		end
	end
	if e.flat then
		self.heightAt = function()
			return -0.07
		end
		if e.far then
			local b = self.inner
			slab(b[1] - 44, b[2] - 44, b[3] + 44, b[4] + 44, -0.07, e.ground)
			slab(x0 - 500, z0 - 500, x1 + 500, z1 + 500, -0.13, e.far)
		else
			slab(x0, z0, x1, z1, -0.07, e.ground)
		end
		return
	end
	-- road height smeared over the map, plus hills that grow with distance from the road
	local K, sd, amp = {}, e.seed * 3.7, e.amp
	for i = 0, t.n - 1, 12 do
		table.insert(K, { get(t.X, i * 4), get(t.Z, i * 4), get(t.Y, i * 4) })
	end
	local slope = if t.def.env == "day" then 0.4 else 1
	self.heightAt = function(x: number, z: number): number
		local a, b = 0, 0
		for _, k in K do
			local d2 = (k[1] - x) ^ 2 + (k[2] - z) ^ 2 + 30
			local w = 1 / (d2 * d2)
			a += k[3] * w
			b += w
		end
		local base, i, d = a / b, self:nearest(x, z)
		local wall = max(get(t.WL, i * 4), get(t.WR, i * 4))
		local hill = (noise(x * 0.011 + sd, z * 0.011 - sd) - 0.46) * amp * 2.1 * smooth(wall + 3, wall + 75, d) + (noise(x * 0.05, z * 0.05 + sd) - 0.5) * amp * 0.16 * smooth(wall + 2, wall + 14, d) + max(0, d - wall - 60) * 0.09 * slope
		local near = get(t.Y, i * 4) - 0.3 - smooth(wall + 0.5, wall + 4, d) * 0.2
		return lerp(near, base + hill, smooth(wall + 2.5, wall + 26, d))
	end
	if not MeshKit.ok() then
		slab(x0, z0, x1, z1, -4, e.ground)
		return
	end
	local cell, CH = e.cell / (self.q.ground or 1), 44
	local nx, nz = math.ceil((x1 - x0) / cell), math.ceil((z1 - z0) / cell)
	local H = {}
	for j = 0, nz do
		local row = table.create(nx + 1)
		for i = 0, nx do
			row[i + 1] = self.heightAt(x0 + i * cell, z0 + j * cell)
		end
		H[j + 1] = row
		if j % 24 == 0 then
			task.wait()
		end
	end
	for cj = 0, nz - 1, CH do
		for ci = 0, nx - 1, CH do
			local g, ei, ej = Geo.new(), min(nx, ci + CH), min(nz, cj + CH)
			local W = ei - ci + 1
			for j = cj, ej do
				for i = ci, ei do
					local hx = H[j + 1][min(nx, i + 1) + 1] - H[j + 1][max(0, i - 1) + 1]
					local hz = H[min(nz, j + 1) + 1][i + 1] - H[max(0, j - 1) + 1][i + 1]
					local l = sqrt(hx * hx + 4 * cell * cell + hz * hz)
					local x, z = x0 + i * cell, z0 + j * cell
					local v = 0.86 + noise(x * 0.021, z * 0.021 + 7) * 0.26
					g:v(x, H[j + 1][i + 1], z, -hx / l, 2 * cell / l, -hz / l, Color3.new(v, v, v))
				end
			end
			for j = 0, ej - cj - 1 do
				for i = 0, ei - ci - 1 do
					local a = j * W + i + 1
					g:quad(a, a + W, a + W + 1, a + 1)
				end
			end
			self:mesh(g, e.ground, true)
		end
	end
end

-- A ring of hills in the distance, so the world does not end behind the trees.
function World:buildHills()
	local h = self.e.hills
	if not h or not MeshKit.ok() or self.q.far == false then
		return
	end
	local b = self.bounds
	local cx, cz = (b[1] + b[3]) / 2, (b[2] + b[4]) / 2
	local R, sd = max(b[3] - b[1], b[4] - b[2]) / 2 * 1.1, self.e.seed or 3
	local N, base = 72, self.heightAt(b[1] + 4, cz) - 6
	for half = 0, 1 do
		local g, rows = Geo.new(), {}
		for j = 0, 6 do
			local f, row = j / 6, {}
			for i = 0, N / 2 do
				local a = (i + half * N / 2) / N * pi * 2
				local r = R * (1 + f * 1.3)
				local k = noise(cos(a) * 2.2 + sd, sin(a) * 2.2 + sd * 2)
				local y = base + (h[3] * (0.25 + k * 1.25) * smooth(0, 0.75, f) + noise(cos(a) * 9 + j, sin(a) * 9) * h[3] * 0.24 * f) * (1 - smooth(0.85, 1, f) * 0.25)
				row[i] = Vector3.new(cx + sin(a) * r, y, cz + cos(a) * r)
			end
			rows[j] = row
		end
		for j = 0, 5 do
			for i = 0, N / 2 - 1 do
				g:face(rows[j][i], rows[j + 1][i], rows[j + 1][i + 1], rows[j][i + 1])
			end
		end
		-- soft light over the slopes: share normals between neighbours
		local sum = {}
		for i, p in g.P do
			local key = floor(p.X * 4) .. "," .. floor(p.Z * 4)
			sum[key] = (sum[key] or Vector3.zero) + g.N[i]
			g.N[i] = key :: any
		end
		for i, key in g.N do
			g.N[i] = sum[key :: any].Unit
		end
		self:mesh(g, { h[1], h[2] }, true)
	end
end

-- ---------- road ----------
function World:buildRoad()
	local t, e = self.track, self.e
	local w, snow = t.w, t.def.env == "snow"
	if not MeshKit.ok() then
		self:plainRoad()
		return
	end
	-- darker rubbered-in line through the bends
	local L = { 1, 0.62, 0.25, -0.25, -0.62, -1 }
	self:sweep(function(i)
		local h, out = get(t.HL, i * 4), {}
		for k, f in L do
			out[k] = { f * h, 0 }
		end
		return out
	end, function()
		return e.road
	end, {
		plain = true,
		shade = function(i, j)
			local mid = 1 - abs(L[j])
			return (0.93 + noise(i * 0.05, 3) * 0.14) * (if not snow and abs(get(t.K, i * 4)) > 0.008 then 1 - 0.2 * mid else 1)
		end,
	})
	-- paint: edge lines, centre line
	if e.line then
		local paint, UP = { M.SmoothPlastic, e.line }, 0.022
		for s = 1, -1, -2 do
			self:sweep(function(i)
				local h = get(t.HL, i * 4) - 0.42
				return if s > 0 then { { h + 0.14, UP }, { h, UP } } else { { -h, UP }, { -h - 0.14, UP } }
			end, function()
				return paint
			end, { plain = true, chunk = 160 })
		end
		if e.dash then
			for s = 1, -1, -2 do
				self:sweep(function()
					return { { s * w / 3 + 0.07, UP }, { s * w / 3 - 0.07, UP } }
				end, function(i)
					return if i % 6 < 3 then paint else nil
				end, { plain = true, chunk = 160 })
			end
		end
	end
	if e.centre then
		local paint = { M.SmoothPlastic, e.centre }
		self:sweep(function()
			return { { 0.09, 0.022 }, { -0.09, 0.022 } }
		end, function(i)
			return if abs(get(t.K, i * 4)) > 0.006 or i % 6 < 3 then paint else nil
		end, { plain = true, chunk = 160 })
	end
	-- strip between road and barrier
	for s = 1, -1, -2 do
		self:sweep(function(i)
			local h, b = get(t.HL, i * 4), get(if s > 0 then t.WL else t.WR, i * 4)
			local p = { { h - 0.04, -0.012 }, { (h + b) / 2, -0.03 }, { b + 0.8, -0.06 }, { b + 2.6, -0.75 } }
			return if s < 0 then { { -p[1][1], p[1][2] }, { -p[2][1], p[2][2] }, { -p[3][1], p[3][2] }, { -p[4][1], p[4][2] } } else { p[4], p[3], p[2], p[1] }
		end, function()
			return e.verge
		end, { plain = true, shade = function(i, j)
			return 0.9 + noise(i * 0.3 + j * 7, j * 3) * 0.2
		end })
	end
	if e.kerb then
		local on, red, white = {}, { M.SmoothPlastic, rgb(214, 34, 44) }, { M.SmoothPlastic, rgb(240, 240, 236) }
		for i = 0, t.n - 1 do
			if abs(get(t.K, i * 4)) > 1 / 110 then
				for j = -7, 7 do
					on[(i + j) % t.n] = true
				end
			end
		end
		for s = 1, -1, -2 do
			self:sweep(function(i)
				local h = get(t.HL, i * 4)
				local p = { { h - 0.12, 0.004 }, { h + 0.3, 0.06 }, { h + 0.95, 0.04 }, { h + 1, -0.06 } }
				return if s < 0 then { { -p[1][1], p[1][2] }, { -p[2][1], p[2][2] }, { -p[3][1], p[3][2] }, { -p[4][1], p[4][2] } } else { p[4], p[3], p[2], p[1] }
			end, function(i)
				return if on[i] then (if i % 2 == 0 then red else white) else nil
			end, { hard = true, plain = true, chunk = 160 })
		end
	end
end
-- The road out of plain blocks, for games in which meshes are switched off.
function World:plainRoad()
	local t, e, n = self.track, self.e, 3
	local from, to = if t.open then t.open[1] else 0, if t.open then t.open[2] else t.n
	for i = from, to - 1, n do
		local x0, y0, z0 = self:P(i, 0)
		local x1, y1, z1 = self:P(i + n, 0)
		local a, b = Vector3.new(x0, y0, z0) * S, Vector3.new(x1, y1, z1) * S
		local len, bend = (b - a).Magnitude, abs(t:val("K", i)) * t.w * n * t.step
		local cf = CFrame.lookAt((a + b) / 2, b)
		for _, d in { { t.w * 2, 0, e.road }, { (t:val("WL", i) + t:val("WR", i) + 3), -0.03, e.verge } } do
			local p = Instance.new("Part")
			p.Size = Vector3.new(d[1] * S, 1, len + bend * S + 0.3)
			p.CFrame = cf * CFrame.new(0, d[2] * S - 0.5, 0)
			self:dress(p, d[3])
			p.CastShadow = false
			p.Parent = self.folder
		end
		for s = 1, -1, -2 do
			local w = t:val(if s > 0 then "WL" else "WR", i) + 0.2
			local h = if e.wall == "bank" then 1.2 elseif e.wall == "armco" then 1.2 else 0.85
			local p = Instance.new("Part")
			p.Size = Vector3.new(0.4 * S, h * S, len + bend * S * 0.6 + 0.2)
			p.CFrame = cf * CFrame.new(-s * w * S, h * S / 2, 0)
			self:dress(p, if e.wall == "bank" then e.ground elseif e.wall == "block" or e.wall == "jersey" then CONC else { M.Metal, rgb(190, 194, 198) })
			p.Parent = self.folder
		end
	end
end

-- ---------- barriers ----------
function World:buildWalls()
	local t, e = self.track, self.e
	if not e.wall or not MeshKit.ok() then
		return
	end
	-- outside of bends: 1 right-hand barrier, 2 left-hand barrier
	local near = {}
	for _, c in t.corners do
		for j = -10, (c.i1 - c.i0) % t.n + 3 do
			near[(c.i0 + j) % t.n] = if c.dir > 0 then -1 else 1
		end
	end
	local function back(i, s)
		return if e.tyres and near[i] == s then 0.74 else 0
	end
	local steel, conc = { M.Metal, rgb(202, 206, 210), 0.05 }, { M.Concrete, rgb(176, 175, 170) }
	local function rail(lows, top)
		for s = 1, -1, -2 do
			for _, y in lows do
				self:side(s, function(i)
					local b, p = back(i, s), {}
					for k, q in { { 0.06, 0 }, { 0.005, 0.05 }, { 0, 0.1 }, { 0.075, 0.145 }, { 0.075, 0.175 }, { 0, 0.22 }, { 0.005, 0.27 }, { 0.06, 0.32 } } do
						p[k] = { q[1] + b, q[2] + y }
					end
					return p
				end, function()
					return steel
				end, { double = true, chunk = 90 })
			end
		end
		local posts = Geo.new()
		for i = 0, t.n - 1, 2 do
			for s = 1, -1, -2 do
				local x, y, z = self:P(i, s * (t:val(if s > 0 then "WL" else "WR", i) + 0.15 + back(i, s)))
				posts:box(x, y - 0.1, z, 0.12, top + 0.05, 0.12, self:heading(i))
				if #posts.F > 9000 then
					self:mesh(posts, { M.Metal, rgb(131, 136, 141) }, true)
					posts = Geo.new()
				end
			end
		end
		self:mesh(posts, { M.Metal, rgb(131, 136, 141) }, true)
	end
	if e.wall == "rail" then
		rail({ 0.42 }, 0.76)
	elseif e.wall == "armco" then
		rail({ 0.14, 0.5, 0.86 }, 1.24)
	elseif e.wall == "jersey" or e.wall == "block" then
		local A, B = if e.stripe then { M.SmoothPlastic, e.stripe[1] } else conc, if e.stripe then { M.SmoothPlastic, e.stripe[2] } else conc
		local J = e.wall == "jersey"
		local base = if J then { { -0.05, 0 }, { 0.12, 0.28 }, { 0.2, 0.86 }, { 0.42, 0.86 }, { 0.5, 0 } } else { { 0, 0 }, { 0.02, 0.84 }, { 0.5, 0.84 }, { 0.52, 0 } }
		for s = 1, -1, -2 do
			self:side(s, function(i)
				local b, p = back(i, s), {}
				for k, q in base do
					p[k] = { q[1] + b, q[2] }
				end
				return p
			end, function(i, j)
				return if J and near[i] == s and j <= 2 then (if i // 2 % 2 == 0 then A else B) else conc
			end, { hard = true })
		end
	elseif e.wall == "bank" then
		for s = 1, -1, -2 do
			self:side(s, function(i)
				local h = 0.75 + noise(i * 0.35, s + 2) * 0.95 + noise(i * 1.3, s * 3 + 9) * 0.3
				local function r(j)
					return (noise(i * 0.9, j * 7) - 0.5) * 0.22
				end
				return { { -0.35, -0.02 }, { -0.05 + r(1), h * 0.4 }, { 0.2 + r(2), h * 0.78 }, { 0.62, h + r(3) * 0.6 }, { 1.4, h * 1.06 }, { 2.6, h * 0.6 }, { 4, -0.5 } }
			end, function()
				return e.ground
			end)
		end
		local g = Geo.new()
		for i = 0, t.n - 1, 9 do
			for s = 1, -1, -2 do
				local x, y, z = self:P(i, s * (t:val(if s > 0 then "WL" else "WR", i) + 0.7))
				g:box(x, y, z, 0.07, 2.6, 0.07, 0)
			end
		end
		self:mesh(g, { M.SmoothPlastic, rgb(216, 32, 44) }, true)
	end
	if e.tyres then
		local belt = { { M.SmoothPlastic, rgb(190, 30, 40) }, { M.SmoothPlastic, rgb(226, 226, 222) } }
		local top = { M.Rubber, rgb(30, 30, 33) }
		for s = 1, -1, -2 do
			self:side(s, function()
				return { { 0, -0.02 }, { 0, 0.88 }, { 0.62, 0.9 }, { 0.62, 0 } }
			end, function(i, j)
				return if near[i] ~= s then nil elseif j == 1 then belt[i // 2 % 2 + 1] else top
			end, { hard = true })
		end
	end
end

-- ---------- lettering ----------
local FACE = Font.new("rbxassetid://12187372847", Enum.FontWeight.Heavy, Enum.FontStyle.Italic)
World.FACE = FACE
-- A flat board with words on its front (and back). cf in studs, w and h in metres. glow: 0 to 2 for lit signs.
function World:board(cf: CFrame, w: number, h: number, text: string, bg: Color3, ink: Color3, glow: number?, both: boolean?): Part
	local p = Instance.new("Part")
	p.Size, p.CFrame = Vector3.new(w * S, h * S, 0.25), cf
	self:dress(p, { M.SmoothPlastic, bg })
	p.CastShadow = false
	for _, f in if both then { Enum.NormalId.Front, Enum.NormalId.Back } else { Enum.NormalId.Front } do
		local g = Instance.new("SurfaceGui")
		g.Face, g.SizingMode, g.PixelsPerStud, g.MaxDistance = f, Enum.SurfaceGuiSizingMode.PixelsPerStud, 24, 900
		g.LightInfluence, g.Brightness = if glow and glow > 0 then 0 else 1, if glow and glow > 0 then glow else 1
		local l = Instance.new("TextLabel")
		l.Size, l.BackgroundColor3, l.BorderSizePixel = UDim2.fromScale(1, 1), bg, 0
		l.TextColor3, l.Text, l.TextScaled, l.FontFace = ink, text, true, FACE
		local pad = Instance.new("UIPadding")
		pad.PaddingTop, pad.PaddingBottom, pad.PaddingLeft, pad.PaddingRight = UDim.new(0.1, 0), UDim.new(0.1, 0), UDim.new(0.04, 0), UDim.new(0.04, 0)
		pad.Parent = l
		l.Parent = g
		g.Parent = p
	end
	p.Parent = self.folder
	return p
end
local SPONSORS = { { "FULL LOCK", "#e0102c", "#ffffff" }, { "HOSHI TYRES", "#ffd400", "#111214" }, { "RAIJIN TURBO", "#f4f4f0", "#1c49d8" }, { "KANSEI OIL", "#0c7a43", "#ffffff" }, { "BOOSTLAB", "#111214", "#ff5a1f" }, { "NIGHT TOFU", "#ffffff", "#111214" }, { "NEKO GARAGE", "#f7a1c4", "#5b1136" }, { "GRIPWORKS", "#e9e9ea", "#d41125" }, { "OCTANE COLA", "#b3121d", "#fff4dc" }, { "SLIDE CO.", "#6a2bd9", "#ffffff" } }
World.SPONSORS = SPONSORS
-- Advert boards behind the barrier.
function World:adverts(spots, h: number, len: number, y: number?)
	for k, q in spots do
		local i, lat = q[1], q[2]
		local x, yy, z = self:P(i, lat, (y or 0) + 0.15 + h / 2)
		local s, sp = if lat > 0 then 1 else -1, SPONSORS[(k - 1) % #SPONSORS + 1]
		local ax, _, az = self:P(i, lat - s)
		self:board(CFrame.lookAt(Vector3.new(x, yy, z) * S, Vector3.new(ax, yy, az) * S), len, h, sp[1], Color3.fromHex(sp[2]), Color3.fromHex(sp[3]), if self.e.night then 0.8 else 0)
	end
end

-- Arrow boards round the outside of tight bends.
function World:buildSigns()
	local t = self.track
	local jp = t.def.env ~= "park" and t.def.env ~= "day" and t.def.env ~= "canyon"
	local bg, ink = if jp then rgb(243, 194, 27) else rgb(244, 244, 240), if jp then rgb(20, 20, 22) else rgb(209, 31, 43)
	for _, c in t.corners do
		if c.R > 62 or c.turn < 0.6 then
			continue
		end
		local N, st = (c.i1 - c.i0) % t.n, max(3, floor(9.5 / t.step + 0.5))
		for j = 1, N + 1, st do
			local i, s = (c.i0 + j) % t.n, -c.dir
			local b = t:val(if s > 0 then "WL" else "WR", i) + 0.5
			local x, y, z = self:P(i, s * b)
			local a = self:heading(i) + pi + c.dir * 0.55
			self:board(CFrame.new(x * S, (y + 1.4) * S, z * S) * CFrame.Angles(0, a + pi, 0), 1.15, 1, if c.dir > 0 then "<<" else ">>", bg, ink, if self.e.night then 0.7 else 0)
			self:box(x, y, z, 0.07, 1.9, 0.07, a, { M.Metal, rgb(119, 121, 125) }, true)
		end
	end
end

-- ---------- start line, grid boxes and gantry ----------
function World:buildStart()
	local t, e = self.track, self.e
	local dark, light, mark = { M.SmoothPlastic, rgb(24, 25, 27) }, { M.SmoothPlastic, rgb(240, 240, 236) }, { M.SmoothPlastic, rgb(228, 228, 224) }
	local x, y, z = self:P(0, 0)
	local ry = self:heading(0)
	local base = CFrame.new(x * S, y * S, z * S) * CFrame.Angles(0, ry, 0) -- z ahead, x to the left
	local function flat(cx: number, cz: number, w: number, l: number, st, cf: CFrame?)
		local p = Instance.new("Part")
		p.Size, p.CFrame = Vector3.new(w * S, 0.1, l * S), (cf or base) * CFrame.new(cx * S, 0.04, cz * S)
		self:dress(p, st)
		p.CastShadow = false
		p.Parent = self.folder
	end
	local n = 16
	local cw = (t.w * 2 - 0.8) / n
	for i = 0, n - 1 do
		for j = 0, 1 do
			flat(-t.w + 0.4 + (i + 0.5) * cw, 0.3 + j * 0.6, cw, 0.6, if (i + j) % 2 == 1 then dark else light)
		end
	end
	for k = 0, 5 do
		local i = -floor((12 + k * 8) / t.step + 0.5)
		local gx, gy, gz = self:P(i, if k % 2 == 1 then 2.3 else -2.3)
		local cf = CFrame.new(gx * S, gy * S, gz * S) * CFrame.Angles(0, self:heading(i), 0)
		flat(0, 2.78, 2.3, 0.15, mark, cf)
		flat(-1.085, 2.12, 0.13, 1.45, mark, cf)
		flat(1.085, 2.12, 0.13, 1.45, mark, cf)
	end
	local wl, wr = t:val("WL", 0) + 0.9, t:val("WR", 0) + 0.9
	local mid, span, steel = (wl - wr) / 2, wl + wr, { M.Metal, rgb(34, 35, 40) }
	local function at(a: number, b: number): (number, number)
		return x + cos(ry) * a + sin(ry) * b, z - sin(ry) * a + cos(ry) * b
	end
	for _, s in { wl, -wr } do
		local px, pz = at(s, 0)
		self:box(px, y - 0.4, pz, 0.45, 7.2, 0.45, ry, steel)
	end
	local bx, bz = at(mid, 0)
	self:box(bx, y + 5.4, bz, span, 1.5, 0.35, ry, steel)
	for f = 1, -1, -2 do
		local sx, sz = at(mid, 0.22 * f)
		local cf = CFrame.new(sx * S, (y + 6.15) * S, sz * S) * CFrame.Angles(0, if f > 0 then ry + pi else ry, 0)
		self:board(cf, span * 0.98, 1.3, "FULL LOCK      FULL LOCK      FULL LOCK", rgb(224, 16, 44), rgb(255, 255, 255), if e.night then 1.2 else 0.9)
	end
	-- five start lights under the beam, facing the grid
	self.lights = {}
	for i = 0, 4 do
		local lx, lz = at((i - 2) * 0.6, -0.25)
		local p = Instance.new("Part")
		p.Shape, p.Size = Enum.PartType.Ball, Vector3.one * 0.42 * S
		p.CFrame = CFrame.new(Vector3.new(lx, y + 5.1, lz) * S)
		self:dress(p, { M.SmoothPlastic, rgb(48, 8, 12) })
		p.CastShadow = false
		p.Parent = self.folder
		self.lights[i + 1] = p
	end
end
function World:setStart(n: number, go: boolean?)
	for i, p in self.lights or {} do
		local on = go or i <= n
		p.Material = if on then M.Neon else M.SmoothPlastic
		p.Color = if go then rgb(24, 224, 106) elseif on then rgb(255, 36, 51) else rgb(48, 8, 12)
	end
end

-- ---------- lamps ----------
function World:lampAt(bx: number, by: number, bz: number, hx: number, hz: number, h: number, bright: number?)
	local e, pole = self.e, { M.Metal, rgb(64, 66, 72) }
	self:box(bx, by - 0.3, bz, 0.16, h + 0.25, 0.16, 0, pole)
	local dx, dz = hx - bx, hz - bz
	local L, ry = sqrt(dx * dx + dz * dz), atan2(dx, dz)
	if L > 0.2 then
		self:box((hx + bx) / 2, by + h - 0.06, (hz + bz) / 2, 0.12, 0.12, L + 0.6, ry, pole, true)
	end
	local head = self:box(hx, by + h - 0.14, hz, 0.36, 0.1, 0.8, ry, { M.Neon, e.lamp }, true)
	local l = Instance.new("SpotLight")
	l.Face, l.Angle, l.Range, l.Brightness, l.Color, l.Shadows = Enum.NormalId.Bottom, 140, 60, bright or 2.4, e.lamp, false
	l.Parent = head
	table.insert(self.lampList, { l, head.CFrame.Position })
end
function World:buildLamps()
	local t, e = self.track, self.e
	if not e.lamp or not e.gap then
		return
	end
	local st, s = max(1, floor(e.gap / t.step + 0.5)), 1
	local from, to = if t.open then t.open[1] else 0, if t.open then t.open[2] else t.n - st // 2
	for i = from, to, st do
		local b = t:val(if s > 0 then "WL" else "WR", i)
		local bx, by, bz = self:P(i, s * (b + 0.9))
		local hx, _, hz = self:P(i, s * (b - 2))
		self:lampAt(bx, by, bz, hx, hz, e.lampH)
		s = -s
	end
end

-- ---------- sky and light ----------
local function child(parent: Instance, class: string): any
	local o = parent:FindFirstChildOfClass(class)
	if not o then
		o = Instance.new(class)
		o.Parent = parent
	end
	return o
end
function World.light(e)
	Lighting.ClockTime, Lighting.GeographicLatitude = e.clock, e.lat
	Lighting.Brightness, Lighting.Ambient, Lighting.OutdoorAmbient = e.bright, e.ambient:Lerp(Color3.new(), 0.45), e.ambient
	Lighting.ExposureCompensation, Lighting.GlobalShadows = e.exposure, true
	Lighting.EnvironmentDiffuseScale, Lighting.EnvironmentSpecularScale = 1, 1
	local a = child(Lighting, "Atmosphere")
	a.Color, a.Decay, a.Density, a.Haze, a.Glare, a.Offset = e.haze, e.haze:Lerp(Color3.new(), 0.3), e.density, e.hazeN, if e.night then 0 else 0.2, 0.1
	local b = child(Lighting, "BloomEffect")
	b.Intensity, b.Size, b.Threshold = if e.night then 0.7 else 0.35, 26, if e.night then 1.15 else 1.9
	local c = child(Lighting, "ColorCorrectionEffect")
	c.Contrast, c.Saturation, c.Brightness = 0.06, 0.04, 0
	child(Lighting, "SunRaysEffect").Intensity = if e.night then 0 else 0.06
	local sky = child(Lighting, "Sky")
	sky.StarCount, sky.CelestialBodiesShown = if e.night then 2600 else 0, true
	local cl = child(workspace.Terrain, "Clouds")
	cl.Cover, cl.Density, cl.Color = e.cover, 0.6, if e.night then rgb(70, 74, 92) else rgb(255, 255, 255)
end

-- ---------- petals, dust and snow in the air ----------
local AIR = {
	petals = { "rbxasset://textures/particles/sparkles_main.dds", rgb(255, 196, 214), 0.5, 40, Vector3.new(6, -5, 3), 8 },
	snow = { "rbxasset://textures/particles/sparkles_main.dds", rgb(255, 255, 255), 0.42, 130, Vector3.new(5, -12, 2), 6 },
	dust = { "rbxasset://textures/particles/smoke_main.dds", rgb(214, 170, 120), 9, 5, Vector3.new(14, 0.5, 4), 7 },
}
function World:buildAir()
	local a = AIR[self.e.air or ""]
	if not a or self.q.air == false then
		return
	end
	local p = Instance.new("Part")
	p.Size, p.Transparency = Vector3.new(170, 1, 170), 1
	self:dress(p, { M.SmoothPlastic, rgb(255, 255, 255) })
	p.Transparency = 1
	local em = Instance.new("ParticleEmitter")
	em.Texture, em.Color, em.Rate, em.Lifetime, em.Speed = a[1], ColorSequence.new(a[2]), a[4] * (self.q.air or 1), NumberRange.new(a[6] * 0.7, a[6]), NumberRange.new(0.5, 2)
	em.Size, em.Acceleration, em.Rotation, em.RotSpeed = NumberSequence.new(a[3], a[3] * 0.8), a[5] * 0.25, NumberRange.new(0, 360), NumberRange.new(-90, 90)
	em.SpreadAngle, em.LightInfluence, em.LightEmission = Vector2.new(180, 180), 1, 0
	em.Transparency = if self.e.air == "dust" then NumberSequence.new({ NumberSequenceKeypoint.new(0, 1), NumberSequenceKeypoint.new(0.4, 0.9), NumberSequenceKeypoint.new(1, 1) }) else NumberSequence.new(0.15)
	em.Parent = p
	p.Parent = self.folder
	self.air = p
end

-- ---------- putting it together ----------
-- q: { trees = share, detail = share, ground = finer grid, far = hills, air = share }
function World.make(track, q, say: ((number, string) -> ())?)
	local e = ENVS[track.def.env]
	local self: any = setmetatable({ track = track, e = e, q = q or {}, folder = Instance.new("Folder"), jobs = MeshKit.Jobs.new(), rnd = rng(track.n * 13 + 7), lampList = {}, night = e.night }, World)
	self.folder.Name = "Track_" .. track.def.id
	local function step(k, text)
		if say then
			say(k, text)
		end
	end
	step(0.05, "Rolling out the road")
	World.light(e)
	self:buildGround()
	step(0.2, "Painting the lines")
	if not track.def.ring then
		self:buildRoad()
		self:buildWalls()
		self:buildSigns()
		if not track.def.drag then
			self:buildStart()
		end
	end
	step(0.3, "Raising the scenery")
	self:buildLamps()
	self:buildHills()
	local scene = require(script.Parent.Scenes)[track.def.env]
	if scene then
		scene(self)
	end
	self:buildAir()
	self.folder.Parent = workspace
	self.jobs:wait(function(k)
		step(0.35 + 0.6 * k, "Raising the scenery")
	end)
	step(1, "Ready")
	return self
end
-- Keeps weather round the camera and only the nearest lamps alight.
function World:update(dt: number, cam: Vector3)
	if self.air then
		self.air.CFrame = CFrame.new(cam + Vector3.new(0, if self.e.air == "dust" then 4 else 40, 0))
	end
	self.lt = (self.lt or 0) - dt
	if self.lt <= 0 then
		self.lt = 0.4
		local R = (self.q.lamps or 150) * S
		for _, l in self.lampList do
			l[1].Enabled = (l[2] - cam).Magnitude < R
		end
	end
end
function World:destroy()
	self.folder:Destroy()
end

return World
