--!nonstrict
--!native
-- Trees, bushes, rocks and shipping containers, each worked out once as a mesh and then shared by every copy.
local Util = require(game:GetService("ReplicatedStorage"):WaitForChild("Shared").Util)
local MeshKit = require(script.Parent.MeshKit)
local rng, lerp = Util.rng, Util.lerp
local sin, cos, pi, floor, max = math.sin, math.cos, math.pi, math.floor, math.max
local S, Geo, M = MeshKit.S, MeshKit.Geo, Enum.Material
local rgb = Color3.fromRGB

local Plants = {}
local V = Vector3.new

-- ---------- shapes ----------
-- A tapering stem from a to b.
local function stem(g, a: Vector3, b: Vector3, r0: number, r1: number, n: number)
	local d = (b - a).Unit
	local x = (if math.abs(d.Y) > 0.9 then Vector3.xAxis else Vector3.yAxis):Cross(d).Unit
	local y, p, q = d:Cross(x), {}, {}
	for i = 0, n do
		local t = i / n * pi * 2
		local o = x * cos(t) + y * sin(t)
		local s, e = a + o * r0, b + o * r1
		p[i], q[i] = g:v(s.X, s.Y, s.Z, o.X, o.Y, o.Z), g:v(e.X, e.Y, e.Z, o.X, o.Y, o.Z)
	end
	for i = 0, n - 1 do
		g:quad(p[i], p[i + 1], q[i + 1], q[i])
	end
end
-- A ball made of triangles, cut fine `sub` times.
local function ball(sub: number)
	local t = (1 + math.sqrt(5)) / 2
	local P = { V(-1, t, 0), V(1, t, 0), V(-1, -t, 0), V(1, -t, 0), V(0, -1, t), V(0, 1, t), V(0, -1, -t), V(0, 1, -t), V(t, 0, -1), V(t, 0, 1), V(-t, 0, -1), V(-t, 0, 1) }
	for i, p in P do
		P[i] = p.Unit
	end
	local F = { { 1, 12, 6 }, { 1, 6, 2 }, { 1, 2, 8 }, { 1, 8, 11 }, { 1, 11, 12 }, { 2, 6, 10 }, { 6, 12, 5 }, { 12, 11, 3 }, { 11, 8, 7 }, { 8, 2, 9 }, { 4, 10, 5 }, { 4, 5, 3 }, { 4, 3, 7 }, { 4, 7, 9 }, { 4, 9, 10 }, { 5, 10, 6 }, { 3, 5, 12 }, { 7, 3, 11 }, { 9, 7, 8 }, { 10, 9, 2 } }
	for _ = 1, sub do
		local mid, out = {}, {}
		local function half(a: number, b: number): number
			local k = math.min(a, b) * 65536 + max(a, b)
			if not mid[k] then
				table.insert(P, (P[a] + P[b]).Unit)
				mid[k] = #P
			end
			return mid[k]
		end
		for _, f in F do
			local a, b, c = half(f[1], f[2]), half(f[2], f[3]), half(f[3], f[1])
			table.insert(out, { f[1], a, c })
			table.insert(out, { f[2], b, a })
			table.insert(out, { f[3], c, b })
			table.insert(out, { a, b, c })
		end
		F = out
	end
	return P, F
end
-- A lumpy ball: size in each direction, rough: how uneven. Light falls on it as on one round thing.
local function blob(g, at: Vector3, size: Vector3, rough: number, seed: number, sub: number?, flat: boolean?)
	local P, F = ball(sub or 1)
	local r, k, first = rng(seed * 977 + 13), {}, #g.P
	for i, p in P do
		k[i] = 1 + (r() - 0.5) * 2 * rough
		P[i] = p * size * k[i]
	end
	if flat then
		for _, f in F do
			local a, b, c = P[f[1]], P[f[2]], P[f[3]]
			local n = (b - a):Cross(c - a).Unit
			local i = #g.P
			for _, p in { a, b, c } do
				g:v(at.X + p.X, at.Y + p.Y, at.Z + p.Z, n.X, n.Y, n.Z)
			end
			g:tri(i + 1, i + 2, i + 3)
		end
		return
	end
	for i, p in P do
		local n = (p / size).Unit
		local s = 0.72 + 0.28 * (n.Y * 0.5 + 0.5) + (k[i] - 1) * 0.5
		g:v(at.X + p.X, at.Y + p.Y, at.Z + p.Z, n.X, n.Y, n.Z, Color3.new(math.clamp(s, 0, 1), math.clamp(s, 0, 1), math.clamp(s, 0, 1)))
	end
	for _, f in F do
		g:tri(first + f[1], first + f[2], first + f[3])
	end
end
-- One skirt of a fir: a jagged cone.
local function skirt(g, y0: number, y1: number, r: number, n: number, turn: number, seed: number)
	local q, first = rng(seed), #g.P
	g:v(0, y1, 0, 0, 1, 0)
	for i = 0, n * 2 - 1 do
		local a = turn + i / (n * 2) * pi * 2
		local k = r * (if i % 2 == 0 then 1 else 0.66) * (0.86 + q() * 0.28)
		local up = 0.55
		g:v(sin(a) * k, y0 + (if i % 2 == 0 then -0.12 * r else 0.1 * r), cos(a) * k, sin(a) * (1 - up), up, cos(a) * (1 - up), Color3.new(0.78, 0.78, 0.78))
	end
	for i = 0, n * 2 - 1 do
		g:tri(first + 1, first + 2 + i, first + 2 + (i + 1) % (n * 2))
	end
end
-- A tuft of spikes.
local function spikes(g, at: Vector3, r: number, n: number, seed: number, up: number, wide: number)
	local q = rng(seed)
	for _ = 1, n do
		local a, e = q() * pi * 2, up + (1 - up) * q()
		local d = V(sin(a) * (1 - e), e, cos(a) * (1 - e)).Unit
		local s = V(cos(a), 0, -sin(a)) * wide
		local tip, i = at + d * r * (0.7 + q() * 0.5), #g.P
		for _, p in { at - s, at + s, tip } do
			g:v(p.X, p.Y, p.Z, d.X * 0.4, 0.9, d.Z * 0.4)
		end
		g:tri(i + 1, i + 2, i + 3)
	end
end

local BARK, LEAF = { M.Wood, rgb(92, 72, 56) }, M.LeafyGrass
-- name = function that returns { geometry, style, two-sided? }, …
local KINDS = {}
local function fir(green: Color3, seed: number, layers: number, H: number, R: number, snow: boolean?)
	return function()
		local t, f, w = Geo.new(), Geo.new(), Geo.new()
		stem(t, V(0, -0.4, 0), V(0, H * 0.9, 0), 0.02 * H, 0.004 * H, 6)
		for i = 0, layers - 1 do
			local k = i / (layers - 1)
			local y, r = lerp(0.16, 0.8, k) * H, lerp(R, R * 0.24, k ^ 0.85)
			skirt(f, y, y + H * lerp(0.26, 0.2, k), r, 7, i * 0.7, seed + i)
			if snow then
				skirt(w, y + 0.05 * H, y + H * lerp(0.27, 0.21, k), r * 0.74, 7, i * 0.7 + 0.2, seed + i + 40)
			end
		end
		local out = { { t, BARK }, { f, { LEAF, green }, true } }
		if snow then
			table.insert(out, { w, { M.Snow, rgb(236, 242, 250) }, true })
		end
		return out
	end
end
KINDS.firA, KINDS.firB = fir(rgb(52, 78, 46), 3, 7, 11, 2.5), fir(rgb(60, 84, 50), 8, 8, 13, 2.3)
KINDS.firAs, KINDS.firBs = fir(rgb(58, 74, 60), 3, 6, 11, 2.5, true), fir(rgb(52, 70, 58), 8, 7, 13, 2.3, true)
-- crowns: { x, y, z, size } on forking branches
local function crown(col: Color3, seed: number, H: number, list, squash: number)
	return function()
		local t, f = Geo.new(), Geo.new()
		local fork = V(0, H * 0.34, 0)
		stem(t, V(0, -0.4, 0), fork, H * 0.036, H * 0.024, 7)
		for i, c in list do
			local at = V(c[1], c[2], c[3])
			stem(t, fork - V(0, 0.1, 0), at - V(0, c[4] * 0.3, 0), H * 0.02, H * 0.006, 5)
			blob(f, at, V(c[4], c[4] * squash, c[4]), 0.17, seed + i)
		end
		return { { t, BARK }, { f, { LEAF, col } } }
	end
end
local ROUND = { { 0, 6.2, 0, 2.6 }, { 1.7, 5, 0.6, 2.1 }, { -1.6, 5.2, 0.9, 2.2 }, { 0.3, 5, -1.8, 2.1 }, { -0.4, 4.7, 1.9, 1.9 } }
KINDS.jac = crown(rgb(84, 112, 54), 21, 8.6, ROUND, 0.82)
KINDS.isl1 = crown(rgb(176, 142, 62), 31, 8, ROUND, 0.8)
KINDS.cherry = crown(rgb(250, 184, 204), 41, 6.6, { { 0, 5, 0, 2.3 }, { 2.3, 4.1, 0.5, 1.9 }, { -2.2, 4.3, -0.4, 2 }, { 0.5, 4.1, -2.2, 1.8 }, { -0.6, 3.9, 2.3, 1.9 }, { 1.5, 3.6, 2.1, 1.3 } }, 0.62)
KINDS.luc = function()
	local f = Geo.new()
	blob(f, V(0, 0.55, 0), V(0.9, 0.75, 0.85), 0.2, 51)
	blob(f, V(0.7, 0.4, 0.3), V(0.65, 0.55, 0.6), 0.2, 52)
	blob(f, V(-0.55, 0.38, -0.4), V(0.6, 0.5, 0.65), 0.2, 53)
	return { { f, { LEAF, rgb(88, 112, 58) } } }
end
KINDS.scrub = function()
	local f = Geo.new()
	spikes(f, V(0, -0.05, 0), 0.9, 34, 61, 0.35, 0.05)
	return { { f, { M.Grass, rgb(156, 134, 84) }, true } }
end
KINDS.sage = function()
	local f = Geo.new()
	spikes(f, V(0, -0.05, 0), 0.8, 40, 62, 0.25, 0.07)
	return { { f, { M.Grass, rgb(122, 128, 92) }, true } }
end
KINDS.joshua = function()
	local t, f = Geo.new(), Geo.new()
	stem(t, V(0, -0.4, 0), V(0.1, 1.6, 0), 0.22, 0.17, 7)
	for i, e in { V(-0.9, 2.7, 0.3), V(1, 2.9, -0.2), V(0.2, 3.5, 0.6), V(0.3, 2.6, -1) } do
		stem(t, V(0.1, 1.5, 0), e, 0.15, 0.1, 6)
		spikes(f, e, 0.75, 34, 70 + i, 0.05, 0.05)
		spikes(f, e - V(0, 0.2, 0), 0.6, 16, 80 + i, -0.5, 0.05)
	end
	return { { t, { M.Wood, rgb(140, 116, 88) } }, { f, { M.Grass, rgb(120, 130, 78) }, true } }
end
KINDS.tuft = function()
	local f = Geo.new()
	spikes(f, V(0, -0.04, 0), 0.4, 16, 90, 0.5, 0.03)
	return { { f, { M.Grass, rgb(112, 136, 66) }, true } }
end
for i = 1, 3 do
	KINDS["rock" .. i] = function()
		local g = Geo.new()
		blob(g, V(0, 0.28, 0), V(0.5, 0.36 + i * 0.04, 0.44), 0.2, 100 + i * 7, 2, true)
		return { { g, { M.Rock, rgb(128, 126, 120) } } }
	end
end
-- Table mountain, one metre across and high: rubble slope, cliff cut by gullies, flat top.
KINDS.mesa = function()
	local g, rows, q = Geo.new(), {}, rng(117)
	local wob = {}
	for i = 0, 31 do
		wob[i] = 0.84 + q() * 0.32
	end
	for j, r in { { 1.5, -0.12 }, { 1.22, 0.1 }, { 0.98, 0.32 }, { 0.93, 0.5 }, { 0.95, 0.56 }, { 0.86, 0.8 }, { 0.84, 0.99 }, { 0.7, 1.02 }, { 0, 1.04 } } do
		rows[j] = {}
		for i = 0, 31 do
			local a, k = i / 32 * pi * 2, lerp(1, wob[i], math.min(1, j / 3)) * r[1] * 0.5
			rows[j][i] = V(sin(a) * k, r[2] + (if j > 1 and j < 8 then (wob[(i * 7 + j) % 32] - 1) * 0.08 else 0), cos(a) * k)
		end
	end
	for j = 1, 8 do
		for i = 0, 31 do
			local n = (i + 1) % 32
			g:face(rows[j][i], rows[j][n], rows[j + 1][n], rows[j + 1][i], Color3.new(1, 1, 1):Lerp(Color3.new(0.78, 0.72, 0.7), if j % 2 == 0 then 0.9 else 0.1))
		end
	end
	return { { g, { M.Sandstone, rgb(206, 128, 78) } } }
end
-- Forty-foot container, 12.19 x 2.59 x 2.44 m, with pressed walls.
KINDS.box40 = function()
	local g, L, H, W, n = Geo.new(), 12.19 / 2, 2.59, 1.22, 44
	for s = 1, -1, -2 do
		for i = 0, n - 1 do
			local function at(k: number, h: number): Vector3
				local z = lerp(-L, L, k / n)
				return V(s * (W - (if k % 4 < 2 then 0 else 0.05)), h, z)
			end
			local a, b = if s > 0 then i + 1 else i, if s > 0 then i else i + 1
			g:face(at(a, 0.1), at(b, 0.1), at(b, H - 0.08), at(a, H - 0.08))
		end
	end
	for s = 1, -1, -2 do
		g:face(V(-W * s, 0, L * s), V(W * s, 0, L * s), V(W * s, H, L * s), V(-W * s, H, L * s))
		g:face(V(W * s, 0, L * s), V(W * s, 0, -L * s), V(W * s, 0.12, -L * s), V(W * s, 0.12, L * s))
		g:face(V(W * s, H - 0.1, L * s), V(W * s, H - 0.1, -L * s), V(W * s, H, -L * s), V(W * s, H, L * s))
	end
	g:face(V(-W, H, L), V(W, H, L), V(W, H, -L), V(-W, H, -L))
	return { { g, { M.Metal, rgb(255, 255, 255) } } }
end

-- ---------- copies ----------
local made = {}
function Plants.get(name: string)
	if made[name] then
		while made[name] == true do
			task.wait()
		end
		return made[name]
	end
	made[name] = true
	local out = {}
	if MeshKit.ok() then
		for _, m in KINDS[name]() do
			local geo, st = m[1], m[2]
			local p = geo:make()
			if p then
				p.Material, p.Color, p.DoubleSided = st[1], st[2], m[3] == true
				table.insert(out, { p, p.CFrame.Position })
			end
		end
	end
	if #out == 0 then -- plain stand-ins
		local function part(shape, size: Vector3, at: Vector3, st)
			local p = Instance.new("Part")
			p.Shape, p.Size, p.CFrame, p.Material, p.Color = shape, size * S, CFrame.new(at * S), st[1], st[2]
			p.Anchored, p.CanCollide, p.CanTouch, p.CanQuery = true, false, false, false
			table.insert(out, { p, at * S })
		end
		if name == "box40" then
			part(Enum.PartType.Block, V(2.44, 2.59, 12.19), V(0, 1.3, 0), { M.Metal, rgb(255, 255, 255) })
		elseif name == "mesa" then
			part(Enum.PartType.Block, V(0.8, 1, 0.8), V(0, 0.5, 0), { M.Sandstone, rgb(206, 128, 78) })
		elseif name:sub(1, 4) == "rock" then
			part(Enum.PartType.Ball, V(1, 1, 1) * 0.8, V(0, 0.3, 0), { M.Rock, rgb(128, 126, 120) })
		else
			local col = if name == "cherry" then rgb(250, 184, 204) elseif name == "isl1" then rgb(176, 142, 62) else rgb(70, 98, 52)
			local big = name:sub(1, 3) == "fir" or name == "jac" or name == "isl1" or name == "cherry"
			if big then
				part(Enum.PartType.Block, V(0.35, 4, 0.35), V(0, 2, 0), BARK)
			end
			part(Enum.PartType.Ball, V(1, 1, 1) * (if big then 5 else 0.9), V(0, if big then 5.5 else 0.3, 0), { LEAF, col })
		end
	end
	made[name] = out
	return out
end
-- One copy: place in metres, scale, turn, and how much taller than wide.
function Plants.put(folder: Instance, name: string, x: number, y: number, z: number, scale: number, turn: number, tall: number?, color: Color3?)
	local cf, k = CFrame.new(x * S, y * S, z * S) * CFrame.Angles(0, turn, 0), V(scale, scale * (tall or 1), scale)
	local last
	for _, t in Plants.get(name) do
		local p = t[1]:Clone()
		p.Size = t[1].Size * k
		p.CFrame = cf * CFrame.new(t[2] * k)
		if color then
			p.Color = color
		end
		p.Parent = folder
		last = p
	end
	return last
end
-- Shares spots between species. mix: { name, share, smallest, largest scale }.
function Plants.grow(w, spots, mix, sink: number?)
	w.jobs:run(function()
		local r, sum = rng(#spots * 31 + 5), 0
		for _, m in mix do
			sum += m[2]
			Plants.get(m[1])
		end
		for i, p in spots do
			local k, m = r() * sum, mix[1]
			for _, q in mix do
				if k < q[2] then
					m = q
					break
				end
				k -= q[2]
			end
			local s = lerp(m[3], m[4], r())
			Plants.put(w.folder, m[1], p.x, p.y - (sink or 0.1), p.z, s, r() * pi * 2, 0.9 + r() * 0.24)
			if i % 60 == 0 then
				task.wait()
			end
		end
	end)
end

Plants.stem, Plants.blob, Plants.spikes, Plants.floor = stem, blob, spikes, floor
return Plants
