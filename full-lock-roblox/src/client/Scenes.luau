--!nonstrict
--!native
-- What stands beside each road: trees, docks, city blocks, canyon rocks.
local Util = require(game:GetService("ReplicatedStorage"):WaitForChild("Shared").Util)
local MeshKit = require(script.Parent.MeshKit)
local Plants = require(script.Parent.Plants)
local clamp, lerp, rng = Util.clamp, Util.lerp, Util.rng
local floor, max, min, sin, cos, atan2, abs, pi, sign = math.floor, math.max, math.min, math.sin, math.cos, math.atan2, math.abs, math.pi, math.sign
local S, Geo, M = MeshKit.S, MeshKit.Geo, Enum.Material
local rgb, hex = Color3.fromRGB, Color3.fromHex
local V = Vector3.new
local grow, put = Plants.grow, Plants.put

local Scenes = {}

-- ---------- shared pieces ----------
-- Seating with spectators, facing the road. i: sample beside it, side: 1 left, -1 right.
local SHIRT = { "#c8102e", "#1d4f91", "#f2f2ee", "#22252b", "#e0a020", "#2f7d4a", "#7b2fd0", "#d8d8d4", "#e06a2a", "#5a6a7a", "#1c1d20", "#b8c4cc" }
local SKIN = { "#f0c8a0", "#d8a878", "#a87848", "#704828", "#f4d4b4" }
local function stand(w, i: number, side: number, len: number, rows: number, roof: boolean?)
	local t = w.track
	local q = i % t.n
	local base = side * (t:val(if side > 0 then "WL" else "WR", q) + 4.4)
	local ry, r, deep = w:heading(q), w.rnd, rows * 0.85 + 1
	local tx, tz = t:val("TX", q), t:val("TZ", q)
	local y0 = t:val("Y", q) - 0.5
	local function at(o: number, a: number): (number, number)
		local x, _, z = w:P(q, base + side * o)
		return x + tx * a, z + tz * a
	end
	for _, c in { { deep / 2, 0, deep / 2 + 1.5 }, { 1, len / 2, 1.5 }, { 1, -len / 2, 1.5 } } do
		local x, z = at(c[1], c[2])
		if not w:clear(x, z, c[3]) then
			return false
		end
	end
	local function box(o: number, a: number, y: number, wd: number, h: number, l: number, st, plain: boolean?)
		local x, z = at(o, a)
		w:box(x, y, z, wd, h, l, ry, st, plain)
	end
	local function top(k: number): number
		return y0 + 1.7 + k * 0.42
	end
	local conc, conc2, steel = { M.Concrete, rgb(168, 169, 168) }, { M.Concrete, rgb(152, 153, 152) }, { M.Metal, rgb(123, 128, 134) }
	box(0, 0, y0, 0.12, 2.35, len, { M.SmoothPlastic, rgb(214, 214, 210) })
	local seats, people, face = Geo.new(), Geo.new(), atan2(-tz * side, tx * side)
	local s, c = sin(face), cos(face)
	local function lump(g, x: number, y: number, z: number, wd: number, h: number, d: number, col: Color3)
		g:box(x, y, z, wd, h, d, face, col)
	end
	for k = 0, rows - 1 do
		box(0.5 + k * 0.85 + 0.425, 0, y0, 0.85, top(k) - y0, len, if k % 2 == 1 then conc else conc2, true)
		local a = -len / 2 + 0.6
		while a < len / 2 - 0.4 do
			if abs(((a + len / 2) % 11.2) - 5.6) >= 0.62 then
				local x, z = at(0.5 + k * 0.85 + 0.42, a)
				lump(seats, x, top(k), z, 0.44, 0.42, 0.4, Color3.new(1, 1, 1))
				if r() < 0.72 * (w.q.crowd or 1) then
					local up, col, skin = r() < 0.18, hex(SHIRT[floor(r() * #SHIRT) + 1]), hex(SKIN[floor(r() * #SKIN) + 1])
					local h = top(k) + (if up then 0.75 else 0.42)
					lump(people, x, h, z, 0.42, 0.55, 0.24, col)
					lump(people, x + s * 0.02, h + 0.58, z + c * 0.02, 0.19, 0.24, 0.2, skin)
				end
			end
			a += 0.56
		end
		if #people.F > 8000 then
			w:mesh(people, { M.Fabric, rgb(255, 255, 255) }, true)
			people = Geo.new()
		end
	end
	w:mesh(seats, { M.Plastic, if i % 3 == 0 then rgb(29, 79, 145) else rgb(179, 32, 42) }, true)
	w:mesh(people, { M.Fabric, rgb(255, 255, 255) }, true)
	local H = top(rows - 1) + 3.3
	box(deep + 0.1, 0, y0, 0.18, H - y0 + (if roof then 0.35 else -1.9), len, { M.Metal, rgb(196, 199, 201) })
	if roof then
		local x, z = at(deep / 2 - 0.5, 0)
		local p = w:box(x, H + 0.7, z, deep + 2.1, 0.22, len + 2, ry, { M.Metal, rgb(223, 226, 228) })
		p.CFrame *= CFrame.Angles(0, 0, -side * 0.075)
		local a = -len / 2 + 1
		while a <= len / 2 do
			box(deep - 0.35, a, y0, 0.24, H - y0 + 0.5, 0.24, steel, true)
			a += (len - 2) / max(2, floor(len / 9 + 0.5))
		end
	end
	return true
end

local BOXES = { "#a63a2a", "#1f5d8c", "#2f7a4a", "#c98a2a", "#7a2f2f", "#5a6a74", "#d8d4c8", "#274a6a", "#8a3a5a", "#3a3f46" }
local LINES = { { "HOSHI LINE", "#ffffff" }, { "OCTANE", "#fff4dc" }, { "KANSEI", "#ffffff" }, { "RAIJIN", "#ffffff" } }
-- Shipping containers: { x, y, z, turn }.
local function containers(w, list, words: number?)
	w.jobs:run(function()
		Plants.get("box40")
		local r = w.rnd
		for i, b in list do
			local col = hex(BOXES[floor(r() * #BOXES) + 1])
			local p = put(w.folder, "box40", b[1], b[2], b[3], 1, b[4], 1, col)
			if p and i % (words or 5) == 0 then
				local l = LINES[floor(r() * #LINES) + 1]
				local s = if r() < 0.5 then 1 else -1
				local cf = CFrame.new(b[1] * S, (b[2] + 1.35) * S, b[3] * S) * CFrame.Angles(0, b[4] + s * pi / 2, 0) * CFrame.new(0, 0, -1.25 * S)
				local d = w:board(cf, 5.4, 1.1, l[1], col, hex(l[2]), 0)
				d.Transparency = 1
				d:FindFirstChildOfClass("SurfaceGui"):FindFirstChildOfClass("TextLabel").BackgroundTransparency = 1
			end
			if i % 40 == 0 then
				task.wait()
			end
		end
	end)
end

-- Big boards on legs, angled at oncoming cars.
local function hoardings(w, list, n: number, off: number)
	local t, k = w.track, 0
	for _, q in w:along(math.max(60, t.len / n), off + 3.4) do
		local i, lat = q[1], q[2]
		local x, _, z = w:P(i, lat)
		if not w:clear(x, z, 3) then
			continue
		end
		k += 1
		local d = list[(k - 1) % #list + 1]
		local y = w.heightAt(x, z)
		local s = if lat > 0 then 1 else -1
		local a = w:heading(i) + pi + s * 0.5
		local st = { M.Metal, rgb(58, 60, 66) }
		for e = -1, 1, 2 do
			w:box(x + cos(a) * e * 2.2, y - 0.5, z - sin(a) * e * 2.2, 0.2, 4, 0.2, a, st, true)
		end
		w:board(CFrame.new(x * S, (y + 4.6) * S, z * S) * CFrame.Angles(0, a + pi, 0), 7, 3, d[1], hex(d[2]), hex(d[3]), if w.night then 1 else 0)
	end
end

-- ---------- buildings ----------
local WALLS = { { M.Concrete, rgb(74, 78, 88) }, { M.Concrete, rgb(120, 116, 108) }, { M.Brick, rgb(104, 86, 78) }, { M.Concrete, rgb(84, 86, 94) }, { M.Plaster, rgb(132, 126, 114) } }
local GLOW = { rgb(255, 206, 134), rgb(255, 232, 196), rgb(186, 214, 255) }
-- list: { x, z, r = turn, w, d, h, k = look, i = sample beside it or -1 }. Dark glass bands and lit windows are gathered into a few big meshes.
local function towers(w, list, share: number)
	local r, glass, lit = w.rnd, Geo.new(), { Geo.new(), Geo.new(), Geo.new() }
	local lamps = { { M.Neon, GLOW[1] }, { M.Neon, GLOW[2] }, { M.Neon, GLOW[3] } }
	local pane = { M.SmoothPlastic, rgb(22, 26, 36), 0.18 }
	for n, b in list do
		w:box(b.x, -0.1, b.z, b.w, b.h, b.d, b.r, WALLS[b.k + 1], true)
		if r() < 0.5 then
			w:box(b.x, b.h - 0.1, b.z, b.w * 0.4, 2.4, b.d * 0.4, b.r, WALLS[(b.k + 2) % 5 + 1], true)
		end
		if MeshKit.ok() then
			local s, c, fh = sin(b.r), cos(b.r), 3.5
			local floors = floor((b.h - 5.5) / fh)
			for side = 0, 3 do
				local a = side * pi / 2
				local wide, out = if side % 2 == 0 then b.w else b.d, (if side % 2 == 0 then b.d else b.w) / 2 + 0.04
				local sa, ca = sin(b.r + a), cos(b.r + a)
				-- point on this wall: u across, y up
				local function at(u: number, y: number, o: number): Vector3
					return V(b.x + sa * (out + o) + ca * u, y, b.z + ca * (out + o) - sa * u)
				end
				local H = wide / 2 - 0.5
				for f = 0, floors - 1 do
					local y = 5 + f * fh
					glass:face(at(-H, y, 0), at(H, y, 0), at(H, y + 1.9, 0), at(-H, y + 1.9, 0))
					local bays = floor(wide / 2.9)
					local row = r()
					for k = 0, bays - 1 do
						if r() < share * (if row < 0.25 then 1.7 else 0.7) then
							local u0, u1 = lerp(-H, H, (k + 0.08) / bays), lerp(-H, H, (k + 0.92) / bays)
							local g = lit[if r() < 0.5 then 1 elseif r() < 0.6 then 2 else 3]
							g:face(at(u0, y + 0.08, 0.05), at(u1, y + 0.08, 0.05), at(u1, y + 1.8, 0.05), at(u0, y + 1.8, 0.05))
						end
					end
				end
			end
			if #glass.F > 9000 then
				w:mesh(glass, pane, true)
				glass = Geo.new()
			end
			for k, g in lit do
				if #g.F > 9000 then
					w:mesh(g, lamps[k], true)
					lit[k] = Geo.new()
				end
			end
		end
		if n % 30 == 0 then
			task.wait()
		end
	end
	w:mesh(glass, pane, true)
	for k, g in lit do
		w:mesh(g, lamps[k], true)
	end
end
local function beacon(w, x: number, y: number, z: number, col: Color3, size: number)
	local p = w:box(x, y, z, size, size, size, 0, { M.Neon, col }, true)
	p.Shape = Enum.PartType.Ball
	return p
end

-- ---------- the places ----------
function Scenes.park(w)
	local t, r = w.track, w.rnd
	local k = w.q.trees or 1
	grow(w, w:scatter(floor(170 * k), 40, 125), { { "jac", 0.55, 0.8, 1.3 }, { "isl1", 0.45, 0.8, 1.2 } })
	grow(w, w:scatter(floor(90 * k), 34, 80), { { "luc", 1, 0.7, 1.5 } })
	stand(w, 8, -1, 44, 7, false)
	w:adverts(w:along(18, 1.4, function()
		return r() < 0.7
	end), 1, 7, 0.75)
	-- cones on the clipping points
	for _, c in t.corners do
		for j = -3, 3 do
			local i = c.apex + j
			local x, y, z = w:P(i, c.dir * (t.w + 0.35))
			local p = w:box(x, y, z, 0.3, 0.55, 0.3, 0, { M.Plastic, rgb(255, 90, 31) }, true)
			p.Size, p.Color = V(0.22, 0.55, 0.22) * S, rgb(255, 90, 31)
			w:box(x, y, z, 0.4, 0.05, 0.4, 0, { M.Plastic, rgb(40, 40, 42) }, true)
		end
	end
	local C = {}
	for _, q in w:along(40, 8, function()
		return r() < 0.6
	end) do
		local x, _, z = w:P(q[1], q[2])
		if w:clear(x, z, 7) then
			local a = w:heading(q[1])
			table.insert(C, { x, -0.07, z, a })
			if r() < 0.4 then
				table.insert(C, { x, 2.53, z, a })
			end
		end
	end
	containers(w, C, 2)
end

function Scenes.day(w)
	local t, r, k = w.track, w.rnd, w.q.trees or 1
	grow(w, w:scatter(floor(330 * k), 10, 130), { { "jac", 0.65, 0.75, 1.25 }, { "isl1", 0.12, 0.8, 1.1 }, { "firA", 0.23, 0.7, 1.1 } })
	grow(w, w:scatter(floor(200 * k), 24, 145), { { "firA", 0.5, 0.75, 1.15 }, { "firB", 0.5, 0.8, 1.2 } })
	grow(w, w:scatter(floor(200 * k), 2, 40), { { "luc", 1, 0.5, 1.2 } })
	grow(w, w:scatter(floor(260 * k), 1, 12), { { "tuft", 1, 0.8, 1.6 } })
	stand(w, 6, -1, 60, 10, true)
	local c = t.corners[3]
	if c then
		stand(w, c.apex, -c.dir, 34, 8, true)
	end
	w:adverts(w:along(15, 1.7, function(i)
		return i < 60 or i > t.n - 40 or r() < 0.3
	end), 1, 7, 1)
	-- pit building: garages below, glass above
	local x, y, z = w:P(4, t:val("WL", 4) + 10)
	if w:clear(x, z, 6) then
		local ry = w:heading(4)
		local white, cream = { M.Concrete, rgb(224, 225, 225) }, { M.SmoothPlastic, rgb(236, 237, 237) }
		w:box(x, y - 0.35, z, 9, 8.6, 60, ry, white)
		w:box(x, y + 8.2, z, 11.5, 0.4, 62, ry, cream)
		w:box(x, y + 3.75, z, 10.6, 0.35, 61, ry, cream)
		w:box(x, y + 8.6, z, 5, 1.6, 9, ry, { M.Concrete, rgb(154, 157, 160) })
		w:box(x, y + 4.5, z, 9.1, 3, 58, ry, { M.SmoothPlastic, rgb(40, 52, 66), 0.25 }, true)
		for j = -5, 5 do
			local tx, tz = sin(ry) * j * 5.2, cos(ry) * j * 5.2
			w:box(x + tx, y - 0.3, z + tz, 9.1, 3.2, 4.2, ry, { M.Metal, if j % 2 == 0 then rgb(196, 32, 44) else rgb(62, 66, 74) }, true)
		end
	end
end

function Scenes.sakura(w)
	local t, r, k = w.track, w.rnd, w.q.trees or 1
	local near = {}
	for _, q in w:along(13, 2.4, function()
		return r() < 0.72
	end) do
		local x, _, z = w:P(q[1], q[2] + sign(q[2]) * r() * 2.5)
		table.insert(near, { x = x, z = z, y = w.heightAt(x, z) })
	end
	for _, p in w:scatter(floor(70 * k), 5, 40) do
		table.insert(near, p)
	end
	grow(w, near, { { "cherry", 1, 0.75, 1.15 } })
	grow(w, w:scatter(floor(330 * k), 13, 130), { { "firA", 0.55, 0.7, 1.15 }, { "firB", 0.45, 0.8, 1.2 } })
	grow(w, w:scatter(floor(80 * k), 14, 80), { { "jac", 1, 0.8, 1.2 } })
	grow(w, w:scatter(floor(180 * k), 1.2, 30), { { "luc", 1, 0.4, 1 } })
	grow(w, w:scatter(floor(260 * k), 0.8, 10), { { "tuft", 1, 0.8, 1.7 } })
	grow(w, w:scatter(60, 2.2, 34), { { "rock1", 0.4, 0.8, 3 }, { "rock2", 0.3, 0.8, 3.4 }, { "rock3", 0.3, 0.7, 2.4 } })
	-- torii gate over the longest straight away from the start
	local best, at, i = 0, 0, 30
	while i < t.n - 30 do
		local j = i
		while j < t.n - 20 and abs(t:val("K", j)) < 0.004 do
			j += 1
		end
		if j - i > best then
			best, at = j - i, (i + j) // 2
		end
		i = j + 1
	end
	local red, black, h = { M.Wood, rgb(194, 42, 30) }, { M.Wood, rgb(28, 26, 28) }, 7.4
	local ry, off = w:heading(at), t:val("WL", at) + 1.4
	for s = 1, -1, -2 do
		local x, y, z = w:P(at, s * off)
		w:box(x, y - 0.6, z, 0.62, h + 0.6, 0.62, ry, red)
		w:box(x, y - 0.6, z, 0.95, 1.2, 0.95, ry, black)
	end
	local x, y, z = w:P(at, 0)
	w:box(x, y + h - 1.5, z, off * 2 + 1, 0.5, 0.42, ry, red)
	w:box(x, y + h, z, off * 2 + 3.6, 0.55, 0.7, ry, red)
	w:box(x, y + h + 0.55, z, off * 2 + 4.4, 0.34, 0.95, ry, black)
	for f = 1, -1, -2 do
		w:board(CFrame.new((x + sin(ry) * 0.36 * f) * S, (y + h - 1) * S, (z + cos(ry) * 0.36 * f) * S) * CFrame.Angles(0, if f > 0 then ry + pi else ry, 0), 1.25, 1.3, "峠", rgb(28, 26, 28), rgb(233, 193, 90), 0)
	end
	-- stone lanterns by the bends
	for _, c in t.corners do
		local lx, ly, lz = w:P(c.apex, c.dir * (t:val(if c.dir > 0 then "WL" else "WR", c.apex) + 1.7))
		if w:clear(lx, lz, 1) then
			local g = { M.Granite, rgb(143, 141, 134) }
			w:box(lx, ly - 0.4, lz, 0.75, 0.6, 0.75, 0.4, g)
			w:box(lx, ly + 0.2, lz, 0.28, 0.9, 0.28, 0.4, g)
			w:box(lx, ly + 1.1, lz, 0.62, 0.5, 0.62, 0.4, { M.Neon, rgb(255, 214, 140) }, true)
			w:box(lx, ly + 1.6, lz, 1.05, 0.22, 1.05, 0.4, g)
		end
	end
	w:adverts(w:along(210, 0.7, function(q)
		return w:straight(q, 5)
	end), 0.9, 5)
end

function Scenes.harbor(w)
	local t, r, C = w.track, w.rnd, {}
	-- stacked boxes in rows that follow the road
	for _, q in w:along(13.4, 3.2, function()
		return r() < 0.8
	end) do
		local i, lat = q[1], q[2]
		local a, s = w:heading(i), sign(lat)
		for d = 0, 2 do
			local x, _, z = w:P(i, lat + s * d * 2.7)
			if not w:clear(x, z, 3 + d * 2.4) then
				break
			end
			for k = 0, floor(1 + r() * (1.6 + d * 1.3)) - 1 do
				table.insert(C, { x, -0.07 + k * 2.6, z, a })
			end
		end
	end
	for _, p in w:scatter(floor(110 * (w.q.trees or 1)), 22, 120, 1, 1) do
		if w:clear(p.x, p.z, 13) then
			local a = floor(r() * 2) * 1.5708
			for k = 0, floor(1 + r() * 4) - 1 do
				table.insert(C, { p.x, -0.07 + k * 2.6, p.z, a })
			end
		end
	end
	containers(w, C, 7)
	-- water beyond the quay, cranes along the edge and a ship
	local b = w.bounds
	local x0, z0, x1, z1 = b[1], b[2], b[3], b[4]
	for ix = -1, 1 do
		for iz = -1, 1 do
			w:box((x0 + x1) / 2 + ix * 580, -3.4, (z0 + z1) / 2 + iz * 580, 584, 1, 584, 0, { M.SmoothPlastic, rgb(12, 26, 40), 0.35 }, true)
		end
	end
	local function crane(x: number, z: number, a: number, col: string)
		local c, s, k = { M.Metal, hex(col) }, sin(a), cos(a)
		local function box(u: number, v: number, y: number, wd: number, h: number, l: number, st)
			w:box(x + k * u + s * v, y, z - s * u + k * v, wd, h, l, a, st or c)
		end
		for u = -8, 8, 16 do
			for v = -7, 7, 14 do
				box(u, v, -0.1, 1.1, 30, 1.1)
			end
		end
		for v = -7, 7, 14 do
			box(0, v, 12, 17, 1, 1)
			box(0, v, 29, 17, 1.4, 1.2)
		end
		box(12, 0, 30, 62, 1.8, 3)
		box(0, 0, 31.8, 5, 13, 1.2)
		box(0, 0, 31, 7, 4, 5, { M.Metal, rgb(217, 217, 214) })
		for _, u in { -18, 12, 42 } do
			beacon(w, x + k * u, 32.2, z - s * u, rgb(255, 48, 48), 0.8)
		end
	end
	crane(x1 - 24, lerp(z0, z1, 0.25), 0, "#c8402c")
	crane(x1 - 24, lerp(z0, z1, 0.5), 0, "#2f66ad")
	crane(x1 - 24, lerp(z0, z1, 0.76), 0, "#c8402c")
	crane(x0 + 26, lerp(z0, z1, 0.4), pi, "#d39a2a")
	local sx, sz = x1 + 24, lerp(z0, z1, 0.5)
	w:box(sx, -4, sz, 26, 13, 170, 0, { M.Metal, rgb(122, 31, 31) })
	w:box(sx, 9, sz - 66, 22, 20, 14, 0, { M.Metal, rgb(217, 218, 214) })
	for k = 0, 19 do
		beacon(w, sx - 11.2, 12 + (k % 5) * 3.4, sz - 71 + (k // 5) * 3.4, rgb(255, 226, 168), 0.5)
	end
	local D = {}
	for a = 0, 8 do
		for c = 0, 7 do
			for k = 0, floor(1 + r() * 4) do
				if k * 2.6 < 8 or r() < 0.6 then
					table.insert(D, { sx - 10 + c * 2.7, 9 + k * 2.6, sz - 46 + a * 13, 0 })
				end
			end
		end
	end
	if (w.q.detail or 1) >= 1 then
		containers(w, D, 9999)
	end
	w:adverts(w:along(95, 0.75, function(i)
		return w:straight(i, 5)
	end), 1.1, 6)
	hoardings(w, { { "倉庫", "#e9e4d2", "#1d2a44" }, { "KANSEI", "#0c7a43", "#ffffff" }, { "NIGHT TOFU", "#f5f3ee", "#d11f2b" }, { "注意", "#f3c21b", "#17181a" } }, 7, 1.4)
end

local NEON = { { "拉麺", "#d11f2b", "#fff6df", 1 }, { "居酒屋", "#1a1030", "#ffb545", 1 }, { "改造車", "#081c2c", "#39d5ff", 1 }, { "BOOSTLAB", "#111214", "#ff5a1f" }, { "カラオケ", "#f7f0ff", "#8a2bd9", 1 }, { "24H", "#0c7a43", "#ffffff" }, { "龍", "#17070a", "#ff2f4b" }, { "OCTANE", "#b3121d", "#fff4dc" }, { "タイヤ", "#ffd400", "#111214", 1 }, { "風", "#04241c", "#2dffb0" }, { "NEKO", "#f7a1c4", "#5b1136" }, { "駐車場", "#0b3aa8", "#ffffff", 1 }, { "HOSHI", "#ffd400", "#111214" }, { "夜", "#160a26", "#c77dff" }, { "SLIDE CO", "#6a2bd9", "#ffffff" }, { "極", "#ffffff", "#d11f2b" } }
Scenes.NEON = NEON
-- Puts the letters of a word one below the other.
local function downwards(text: string): (string, number)
	local out = {}
	for _, c in utf8.codes(text) do
		table.insert(out, utf8.char(c))
	end
	return table.concat(out, "\n"), #out
end
Scenes.towers, Scenes.beacon, Scenes.containers, Scenes.downwards, Scenes.stand = towers, beacon, containers, downwards, stand

function Scenes.neon(w)
	local t, r, B, det = w.track, w.rnd, {}, w.q.detail or 1
	for _, q in w:along(19, 14, function()
		return r() < 0.9
	end) do
		local i, lat = q[1], q[2]
		local s, wd, dp = sign(lat), 11 + r() * 9, 13 + r() * 5
		local l2 = lat + s * (wd / 2 - 5)
		local x, _, z = w:P(i, l2)
		if w:clear(x, z, wd * 0.72 + 1) then
			table.insert(B, { x = x, z = z, r = w:heading(i), w = wd, d = dp, h = 14 + r() ^ 1.7 * 62, k = floor(r() * 5), i = i, s = s })
		end
	end
	local front = #B
	for _, p in w:scatter(floor(150 * (0.4 + 0.6 * det)), 34, 150, 1, 1) do
		if w:clear(p.x, p.z, 26) then
			table.insert(B, { x = p.x, z = p.z, r = floor(r() * 4) * 0.4, w = 14 + r() * 18, d = 14 + r() * 18, h = 26 + r() ^ 2 * 120, k = floor(r() * 5), i = -1 })
		end
	end
	towers(w, B, 0.24 * det)
	for _, b in B do
		if b.h > 44 then
			beacon(w, b.x, b.h + 1.2, b.z, rgb(255, 42, 42), 0.9)
		end
	end
	for n = 1, front do
		local b = B[n]
		local q, tx, tz = b.i, t:val("TX", b.i), t:val("TZ", b.i)
		local nx, nz = -tz * b.s, tx * b.s -- towards the road
		local fx, fz = b.x + nx * (b.w / 2 + 0.2), b.z + nz * (b.w / 2 + 0.2)
		local out = CFrame.lookAt(V(fx, 0, fz) * S, V(fx + nx, 0, fz + nz) * S)
		if r() < 0.86 then
			local d, y0 = NEON[floor(r() * #NEON) + 1], 5 + r() * 4
			if d[4] then
				local word, len = downwards(d[1])
				local W = min(1.9, (b.h - y0) / len)
				local o = (r() - 0.5) * b.d * 0.7
				w:board(out * CFrame.new(o * S, (y0 + W * len / 2) * S, -(W / 2 + 0.1) * S) * CFrame.Angles(0, pi / 2, 0), W, W * len * 1.06, word, hex(d[2]), hex(d[3]), 1.5, true)
			else
				local W = min(b.d * 0.7, 7.5)
				w:board(out * CFrame.new(0, (y0 + W * 0.25) * S, 0), W, W * 0.42, d[1], hex(d[2]), hex(d[3]), 1.5)
			end
		end
		-- shops at street level
		local N = max(1, floor(b.d / 5.6 + 0.5))
		for c = 0, N - 1 do
			local u, ww = ((c + 0.5) / N - 0.5) * (b.d - 0.5), (b.d - 0.5) / N * 0.94
			local d = NEON[floor(r() * #NEON) + 1]
			local cf = out * CFrame.new(u * S, 0, 0)
			local p = w:box(0, 0, 0, ww, 2.5, 0.1, 0, { M.Neon, ({ rgb(255, 224, 176), rgb(214, 232, 255), rgb(255, 200, 150) })[floor(r() * 3) + 1]:Lerp(Color3.new(), 0.25) }, true)
			p.CFrame = cf * CFrame.new(0, 1.35 * S, 0)
			if det >= 1 or c == 0 then
				w:board(cf * CFrame.new(0, 3.35 * S, -0.1 * S), ww, 0.9, d[1], hex(d[2]), hex(d[3]), 1.3)
			end
			if r() < 0.3 then
				local v = w:box(0, 0, 0, 1, 1.9, 0.75, 0, { M.SmoothPlastic, if r() < 0.5 then rgb(200, 30, 40) else rgb(232, 234, 238) }, true)
				v.CFrame = cf * CFrame.new(ww * 0.3 * S, 0.95 * S, -0.6 * S)
				local g = w:box(0, 0, 0, 0.86, 1.1, 0.05, 0, { M.Neon, rgb(222, 240, 255) }, true)
				g.CFrame = cf * CFrame.new(ww * 0.3 * S, 1.2 * S, -0.99 * S)
			end
		end
	end
	-- raised sections: deck sides, underside and pillars
	local deck = { M.Concrete, rgb(91, 92, 102) }
	if MeshKit.ok() then
		w:sweep(function(i)
			local h = -clamp(t:val("Y", i), 0.1, 1.7)
			local a, b = t:val("WL", i) + 0.55, t:val("WR", i) + 0.55
			return { { -b, 0.1 }, { -b, h }, { a, h }, { a, 0.1 } }
		end, function(i)
			return if t:val("Y", i) >= 0.5 then deck else nil
		end, { hard = true, double = true, plain = true })
	end
	for i = 0, t.n - 1, floor(26 / t.step + 0.5) do
		if t:val("Y", i) > 3 then
			local x, y, z = w:P(i, 0)
			w:box(x, -0.1, z, 3.2, y - 1.5, 2.2, w:heading(i), deck)
		end
	end
	-- green direction signs across the road
	local k = 0
	for i = 40, t.n - 40, floor(190 / t.step) do
		if w:straight(i, 6) then
			k += 1
			local x, y, z = w:P(i, 0)
			local a, wl, wr = w:heading(i), t:val("WL", i) + 0.7, t:val("WR", i) + 0.7
			local st = { M.Metal, rgb(110, 114, 122) }
			for s, o in { [1] = wl, [-1] = wr } do
				local px, py, pz = w:P(i, s * o)
				w:box(px, py - 0.5, pz, 0.35, 7.6, 0.35, a, st)
			end
			w:box(x, y + 6.7, z, wl + wr, 0.35, 0.35, a, st)
			w:board(CFrame.new(x * S, (y + 5.9) * S, z * S) * CFrame.Angles(0, a, 0) * CFrame.new(0, 0, -0.3 * S), 6.4, 1.9, ({ "都心環状  C1", "湾岸線  横浜", "KAMINARI PA  2 km" })[k % 3 + 1], rgb(12, 110, 74), rgb(255, 255, 255), 0.9)
		end
	end
	w:adverts(w:along(120, 0.75, function(i)
		return w:straight(i, 5) and t:val("Y", i) < 0.6
	end), 1.1, 6)
end

function Scenes.canyon(w)
	local t, r, k = w.track, w.rnd, w.q.trees or 1
	local sand = { { "rock1", 0.4, 0.8, 4 }, { "rock2", 0.3, 0.8, 5.5 }, { "rock3", 0.3, 0.7, 3 } }
	w.jobs:run(function()
		for _, m in sand do
			Plants.get(m[1])
		end
		for i, p in w:scatter(130, 2.2, 70) do
			local m = sand[floor(r() * 3) + 1]
			put(w.folder, m[1], p.x, p.y - 0.15, p.z, 0.7 + r() ^ 3 * 6, r() * 6, 0.8 + r() * 0.4, rgb(196, 138, 92))
			if i % 50 == 0 then
				task.wait()
			end
		end
	end)
	w.jobs:run(function()
		Plants.get("mesa")
		for _, q in w:scatter(46, 46, 150, 1, 0.8) do
			if w:clear(q.x, q.z, 44) then
				local s = 15 + r() * 26
				put(w.folder, "mesa", q.x, q.y - 3, q.z, s * 1.6, r() * 6, (16 + r() * 34) / (s * 1.6))
			end
		end
	end)
	grow(w, w:scatter(floor(110 * k), 4, 80), { { "joshua", 1, 1, 1.7 } })
	grow(w, w:scatter(floor(420 * k), 1.2, 70), { { "scrub", 0.55, 0.6, 1.4 }, { "sage", 0.45, 0.6, 1.5 } })
	-- telegraph poles
	local wood = { M.Wood, rgb(90, 67, 52) }
	for i = 0, t.n - 1, floor(46 / t.step + 0.5) do
		local x, _, z = w:P(i, -(t:val("WR", i) + 9))
		if w:clear(x, z, 6) then
			local y, a = w.heightAt(x, z), w:heading(i)
			w:box(x, y - 0.5, z, 0.26, 9, 0.26, a, wood)
			w:box(x, y + 7.4, z, 2.6, 0.18, 0.18, a, wood, true)
		end
	end
	hoardings(w, { { "HOSHI", "#ffd400", "#111214" }, { "OCTANE", "#b3121d", "#fff4dc" }, { "LAST FUEL", "#1f6c7a", "#f5f3ee" }, { "RT 86", "#f5f3ee", "#17181a" } }, 9, 4.5)
end

function Scenes.snow(w)
	local t, r, k = w.track, w.rnd, w.q.trees or 1
	grow(w, w:scatter(floor(420 * k), 5, 120), { { "firAs", 0.5, 0.6, 1.1 }, { "firBs", 0.5, 0.7, 1.15 } })
	w.jobs:run(function()
		for _, p in w:scatter(50, 4, 44) do
			put(w.folder, "rock" .. floor(r() * 3) + 1, p.x, p.y - 0.1, p.z, 0.9 + r() ^ 2 * 3.4, r() * 6, 1, rgb(196, 204, 216))
		end
	end)
	-- a few cabins with warm windows
	local wood, sn, n = { M.WoodPlanks, rgb(104, 74, 56) }, { M.Snow, rgb(238, 243, 249) }, 0
	for _, p in w:scatter(60, 12, 34) do
		if n > 6 or not w:clear(p.x, p.z, 9) then
			continue
		end
		local a = w:heading(p.i) + (r() - 0.5) * 0.4
		w:box(p.x, p.y - 1.5, p.z, 7, 4.8, 9, a, wood)
		w:box(p.x, p.y + 3.3, p.z, 8.6, 0.7, 10.6, a, sn)
		w:box(p.x, p.y + 4, p.z, 5.6, 0.8, 10.2, a, sn)
		w:box(p.x, p.y + 4.8, p.z, 2.4, 0.7, 9.8, a, sn)
		for _, o in { -2.4, 0, 2.4 } do
			for s = 1, -1, -2 do
				w:box(p.x + cos(a) * 3.52 * s + sin(a) * o, p.y + 0.7, p.z - sin(a) * 3.52 * s + cos(a) * o, 0.08, 1.2, 1.1, a, { M.Neon, rgb(255, 206, 120) }, true)
			end
		end
		n += 1
	end
	w:adverts(w:along(230, 1.6, function(i)
		return w:straight(i, 5)
	end), 0.9, 5, 1.3)
end

-- ---------- the drag strip ----------
-- Lamps of the light tree, per lane: pre-stage, stage, three ambers, green, red.
local LAMP = { rgb(255, 226, 150), rgb(255, 226, 150), rgb(255, 170, 30), rgb(255, 170, 30), rgb(255, 170, 30), rgb(40, 240, 110), rgb(255, 40, 40) }
function Scenes.strip(w)
	local t = w.track
	local white, orange, dark = { M.SmoothPlastic, rgb(238, 238, 236) }, { M.SmoothPlastic, rgb(236, 140, 32) }, { M.Asphalt, rgb(44, 44, 47), 0.05 }
	local far = t.open[2] * t.step - 20
	local function strip(x: number, z0: number, z1: number, wd: number, st, y: number?)
		local z = z0
		while z < z1 do
			local e = min(z1, z + 500)
			w:box(x, (y or 0.012) - 0.02, (z + e) / 2, wd, 0.02, e - z, 0, st, true)
			z = e
		end
	end
	-- rubber laid down in both lanes, water box, lines
	for s = -1, 1, 2 do
		for o = -1, 1, 2 do
			strip(s * 3.6 + o * 0.78, -16, 380, 0.55, dark, 0.014)
		end
		strip(s * 3.6, -17, -10.5, 4.2, { M.SmoothPlastic, rgb(40, 42, 48), 0.3 }, 0.02)
		strip(s * 7, -90, far, 0.14, orange, 0.024)
	end
	strip(0, -90, far, 0.16, white, 0.024)
	for _, z in { 0, 0.4 } do
		strip(0, z, z + 0.14, 13.8, white, 0.026)
	end
	-- the tree, on a kerb between the lanes
	local post = { M.Metal, rgb(26, 27, 31) }
	w:box(0, 0, 6.5, 0.7, 0.16, 1.2, 0, { M.SmoothPlastic, rgb(230, 190, 40) }, true)
	w:box(0, 0.1, 6.5, 0.18, 2.7, 0.18, 0, post, true)
	w.treeLamps = {}
	for k = 1, 2 do
		local x = if k == 1 then 0.24 else -0.24
		w:box(x, 0.72, 6.5, 0.36, 2, 0.1, 0, post, true)
		for i = 1, 7 do
			local y = 2.62 - (i - 1) * 0.29
			local p = w:box(x, y, 6.42, if i <= 2 then 0.14 else 0.24, if i <= 2 then 0.14 else 0.24, 0.1, 0, { M.SmoothPlastic, LAMP[i]:Lerp(Color3.new(), 0.82) }, true)
			p.Shape = Enum.PartType.Ball
			p.Size = V(1, 1, 1) * (if i <= 2 then 0.14 else 0.25) * S
			w.treeLamps[(k - 1) * 7 + i] = { p, LAMP[i] }
		end
	end
	function w:setTree(lamps)
		for i, q in self.treeLamps do
			q[1].Material = if lamps[i] then M.Neon else M.SmoothPlastic
			q[1].Color = if lamps[i] then q[2] else q[2]:Lerp(Color3.new(), 0.82)
		end
	end
	-- boards over the finish, one for each lane; they move with the length of the race
	local set, keep = Instance.new("Model"), w.folder
	set.Name, set.Parent = "Finish", keep
	w.folder = set
	local base = w:box(0, -1, 0, 1, 1, 1, 0, post, true)
	base.Transparency = 1
	set.PrimaryPart = base
	for s = -1, 1, 2 do
		w:box(s * 9.4, -0.3, 26, 0.6, 9.6, 0.6, 0, post)
	end
	w:box(0, 8.6, 26, 19.4, 0.6, 0.6, 0, post)
	w:board(CFrame.new(0, 8.2 * S, 25.6 * S), 10, 0.8, "KAMINARI DRAGWAY", rgb(224, 16, 44), rgb(255, 255, 255), 1.2)
	for i = 0, 15 do
		w:box(-6.6 + i * 0.88, 0, 0, 0.88, 0.03, 0.6, 0, if i % 2 == 0 then white else post, true)
	end
	w.scores = {}
	for k = 1, 2 do
		local x = if k == 1 then 4.6 else -4.6
		w.scores[k] = w:board(CFrame.new(x * S, 6 * S, 25.6 * S), 8.4, 3.2, "", rgb(12, 12, 14), rgb(255, 190, 60), 1.6):FindFirstChildOfClass("SurfaceGui"):FindFirstChildOfClass("TextLabel")
	end
	w.folder = keep
	function w:setBoards(dist: number, list)
		set:PivotTo(CFrame.new(0, -0.5 * S, dist * S))
		for k = 1, 2 do
			local q = list[k]
			self.scores[k].Text = if q then q.et .. "\n" .. q.v else ""
			self.scores[k].TextColor3 = if q and q.win then rgb(80, 255, 140) else rgb(255, 190, 60)
		end
	end
	w:setBoards(402.34, {})
	-- seats, tower, trees
	for _, z in { 20, 72, 124 } do
		stand(w, floor(z / t.step), 1, 46, 8, z == 20)
		stand(w, floor(z / t.step), -1, 46, 8, z == 20)
	end
	local concrete, glass = { M.Concrete, rgb(206, 208, 210) }, { M.SmoothPlastic, rgb(48, 62, 78), 0.3 }
	w:box(17, -0.1, -24, 9, 9, 12, 0, concrete)
	for f = 0, 2 do
		w:box(17, 1.2 + f * 3, -24, 9.1, 1.7, 11, 0, if f == 2 then { M.Neon, rgb(255, 232, 190) } else glass, true)
	end
	w:board(CFrame.lookAt(V(12.4, 7.4, -24) * S, V(0, 7.4, -24) * S), 9, 1.1, "FULL LOCK", rgb(20, 21, 26), rgb(255, 255, 255), 1.4)
	w:adverts(w:along(13, 0.7, function(i)
		return i * t.step < 420
	end), 0.8, 9, 0.05)
	grow(w, w:scatter(floor(150 * (w.q.trees or 1)), 26, 120), { { "jac", 0.7, 0.8, 1.3 }, { "firA", 0.3, 0.7, 1.1 } })
	for _, d in { 60.96, 100, 201.17, 304.8, 402.34, 804.67 } do
		for s = -1, 1, 2 do
			w:board(CFrame.lookAt(V(s * 8.3, 1.3, d) * S, V(s * 7, 1.3, d - 6) * S), 1.5, 0.7, string.format("%d m", floor(d + 0.5)), rgb(20, 21, 26), rgb(255, 255, 255), 0.8)
		end
	end
end

-- ---------- the car meet ----------
-- Parking bays: { x, z, turn }. The lane goes round the middle; bays stand nose to nose inside it and along both outer sides.
function Scenes.bays(t)
	local ring, out = t.def.ring, {}
	local cx, cz, a, hw = ring[1], ring[2], ring[3], t.w
	for i = 0, 25 do
		local z = cz - 32.5 + i * 2.6
		table.insert(out, { cx + 2.9, z, pi / 2 })
		table.insert(out, { cx - 2.9, z, -pi / 2 })
	end
	for i = 0, 29 do
		local z = cz - 40 + i * 2.75
		table.insert(out, { cx + a + hw + 3.1, z, -pi / 2 })
		table.insert(out, { cx - a - hw - 3.1, z, pi / 2 })
	end
	return out
end
function Scenes.meet(w)
	local t, r = w.track, w.rnd
	local ring = t.def.ring
	local cx, a, hw = ring[1], ring[3], t.w
	local line = { M.SmoothPlastic, rgb(214, 214, 218) }
	local function mark(x: number, z: number, wd: number, l: number, ry: number?)
		w:box(x, -0.075, z, wd, 0.02, l, ry or 0, line, true)
	end
	for i = 0, 26 do
		mark(cx, -33.8 + i * 2.6, 10.8, 0.1)
	end
	mark(cx, 0, 0.12, 67.6)
	for i = 0, 30 do
		for s = -1, 1, 2 do
			mark(cx + s * (a + hw + 3.1), -41.4 + i * 2.75, 5.4, 0.1)
		end
	end
	w:box(cx, -0.1, 0, 0.5, 0.2, 68, 0, { M.Concrete, rgb(150, 150, 152) }, true)
	-- lamps down the middle and along the sides
	for i = -2, 2 do
		for s = -1, 1, 2 do
			w:lampAt(cx + s * (a + hw + 6.6), 0, i * 19, cx + s * (a + hw + 3), i * 19, w.e.lampH, 2.2)
		end
		w:lampAt(cx, 0, i * 15 + 1.3, cx + 1.5, i * 15 + 1.3, w.e.lampH, 2.2)
	end
	-- the shop building on the left, with lit fronts
	local bx = cx + a + hw + 14
	w:box(bx + 5, -0.1, 0, 12, 5.4, 74, 0, { M.Concrete, rgb(120, 122, 130) })
	w:box(bx + 2.4, 5.1, 0, 17, 0.5, 76, 0, { M.Metal, rgb(66, 68, 76) })
	for i, d in { { "KAMINARI PA", "#0b3aa8", "#ffffff" }, { "24H", "#0c7a43", "#ffffff" }, { "拉麺", "#b3121d", "#fff6df" }, { "BOOSTLAB", "#111214", "#ff5a1f" }, { "カラオケ", "#f4ecff", "#8a2bd9" }, { "NEKO", "#f7a1c4", "#5b1136" }, { "HOSHI", "#ffd400", "#111214" }, { "タイヤ", "#ffd400", "#111214" } } do
		local z = -32 + (i - 1) * 9.1
		w:box(bx - 1.05, 0.1, z, 0.1, 2.9, 8.4, 0, { M.Neon, ({ rgb(196, 170, 130), rgb(150, 176, 200), rgb(200, 150, 110) })[i % 3 + 1] }, true)
		w:board(CFrame.lookAt(V(bx - 1.2, 3.8, z) * S, V(bx - 9, 3.8, z) * S), 8, 1.2, d[1], hex(d[2]), hex(d[3]), 1.5)
	end
	for i = 0, 6 do
		local z = -30 + i * 9.4
		w:box(bx - 1.6, 0, z, 0.8, 1.9, 1, 0, { M.SmoothPlastic, if i % 2 == 0 then rgb(200, 30, 40) else rgb(232, 234, 238) }, true)
		w:box(bx - 2.03, 0.6, z, 0.05, 1.1, 0.86, 0, { M.Neon, rgb(210, 232, 255) }, true)
	end
	w:board(CFrame.lookAt(V(bx + 1, 8.4, -8) * S, V(cx, 8.4, -8) * S), 24, 4.4, "PARKING AREA", rgb(8, 20, 24), rgb(64, 226, 226), 2)
	-- expressway on legs behind the far side, skyline and a big wheel
	local ex = cx - a - hw - 26
	for i = -7, 7 do
		w:box(ex, -0.1, i * 30, 2.4, 9, 3, 0, { M.Concrete, rgb(96, 98, 108) })
	end
	w:box(ex, 8.8, 0, 11, 1.2, 440, 0, { M.Concrete, rgb(88, 90, 100) })
	for s = -1, 1, 2 do
		w:box(ex + s * 5.4, 10, 0, 0.3, 1, 440, 0, { M.Concrete, rgb(120, 122, 130) }, true)
	end
	for i = -9, 9 do
		beacon(w, ex + 5, 13.4, i * 23, rgb(255, 214, 160), 0.7)
		w:box(ex + 5.2, 10, i * 23, 0.14, 3.6, 0.14, 0, { M.Metal, rgb(80, 82, 90) }, true)
	end
	local B = {}
	for i = 0, 63 do
		local q = i / 64 * pi * 2 + r() * 0.06
		local R = 150 + r() * 120
		local x, z = cx + sin(q) * R, cos(q) * R
		if x < cx - 40 or abs(z) > 90 or x > cx + 70 then
			table.insert(B, { x = x, z = z, r = q, w = 16 + r() * 18, d = 16 + r() * 16, h = 24 + r() ^ 2 * 110, k = floor(r() * 5), i = -1 })
		end
	end
	towers(w, B, 0.24 * (w.q.detail or 1))
	local wx, wz, R = cx - 95, 74, 27
	for i = 0, 35 do
		local q = i / 36 * pi * 2
		beacon(w, wx + cos(q) * R, 32 + sin(q) * R, wz - cos(q) * 10, Color3.fromHSV(i / 36, 0.55, 1), 1)
		if i % 3 == 0 then
			local p = w:box(0, 0, 0, 0.16, 0.16, R, 0, { M.Neon, rgb(96, 90, 160) }, true)
			p.CFrame = CFrame.lookAt(V(wx, 32, wz) * S, V(wx + cos(q) * R, 32 + sin(q) * R, wz - cos(q) * 10) * S) * CFrame.new(0, 0, -R / 2 * S)
		end
	end
	-- a low wall round the lot
	local x0, x1, z1 = cx - a - hw - 9, cx + a + hw + 9, 62
	for s = -1, 1, 2 do
		w:box((x0 + x1) / 2, 0, s * z1, x1 - x0, 0.85, 0.4, 0, { M.Concrete, rgb(170, 170, 168) })
	end
	w:box(x0, 0, 0, 0.4, 0.85, z1 * 2, 0, { M.Concrete, rgb(170, 170, 168) })
	w.limits = { x0 + 0.3, x1 - 2.4, -z1 + 0.3, z1 - 0.3 }
end

return Scenes
