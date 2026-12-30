--!nonstrict
--!native
-- The real car models. The server hands over a packed file the first time a car is needed; here it becomes mesh parts that every copy of the car shares.
local EncodingService = game:GetService("EncodingService")
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Util = require(Shared.Util)
local Net = require(Shared.Net)
local MeshKit = require(script.Parent.MeshKit)
local smooth = Util.smooth
local S = MeshKit.S

local CarMesh = {}
CarMesh.KIND = { "paint", "trim", "chrome", "glass", "head", "tail", "amber", "inner", "wing", "lens", "plate", "rim", "rimx", "core" }

local files = {}
-- The unpacked file, or nil when it can't be had. Waits for a request that is already on its way.
local function file(name: string): any
	while files[name] == "busy" do
		task.wait()
	end
	if files[name] == nil then
		files[name] = "busy"
		local good, out = pcall(function()
			local b = Net.CarFile:InvokeServer(name)
			return MeshKit.read(EncodingService:DecompressBuffer(b, Enum.CompressionAlgorithm.Zstd))
		end)
		if not good then
			warn("[Full Lock] car file " .. name .. ": " .. tostring(out))
		end
		files[name] = if good then out else false
	end
	return files[name] or nil
end

-- Wide arches push the skin outwards round each wheel. Works on a copy of one mesh.
local function widen(m, def, w: number)
	local amp0, amp1, cy = w * 0.055, w * 0.065, (def.tyre.rF + def.tyre.rR) / 2 + (def.drop or 0)
	local a0, a1, lim, z0 = def.arch[1], def.arch[2], math.min(def.out[1], def.out[2]) - 0.12, def.WB / 2
	local P, lo, hi = table.create(#m.P), Vector3.one * 1e9, Vector3.one * -1e9
	for i, q in m.P do
		local p = (q + m.at) / S
		local side = smooth(lim - 0.16, lim, math.abs(p.X)) * math.sign(p.X)
		local r0, r1 = math.sqrt((p.Z + z0) ^ 2 + (p.Y - cy) ^ 2), math.sqrt((p.Z - z0) ^ 2 + (p.Y - cy) ^ 2)
		local v = (p + Vector3.new((amp0 * (1 - smooth(a0 + 0.02, a0 + 0.3, r0)) + amp1 * (1 - smooth(a1 + 0.02, a1 + 0.3, r1))) * side, 0, 0)) * S
		P[i], lo, hi = v, lo:Min(v), hi:Max(v)
	end
	local at = (lo + hi) / 2
	for i, v in P do
		P[i] = v - at
	end
	return { name = m.name, kind = m.kind, at = at, P = P, N = m.N, C = m.C, U = m.U, F = m.F }
end

local parts = {}
-- Mesh parts of one file: { { part, at, kind, name } }. only: just the meshes whose name starts with this. wide: arch width.
function CarMesh.parts(name: string, only: string?, def: any?, wide: number?): any
	local key = name .. "|" .. (only or "") .. "|" .. (wide or 0)
	while parts[key] == "busy" do
		task.wait()
	end
	if parts[key] == nil then
		parts[key] = "busy"
		local list = if MeshKit.ok() then file(name) else nil
		local out, jobs = {}, MeshKit.Jobs.new()
		for i, m in list or {} do
			if only and m.name:sub(1, #only) ~= only then
				continue
			end
			jobs:run(function()
				local g = if wide and wide > 0 then widen(m, def, wide) else m
				local p = MeshKit.part(MeshKit.bake(g.P, g.N, g.C, g.U, g.F))
				if p then
					p.Name = m.name
					out[i] = { part = p, at = g.at, kind = CarMesh.KIND[m.kind], name = m.name }
				end
			end)
		end
		jobs:wait()
		local flat = {}
		for i = 1, if list then #list else 0 do
			if out[i] then
				table.insert(flat, out[i])
			end
		end
		parts[key] = if #flat > 0 then flat else false
	end
	return parts[key] or nil
end

-- ---------- tyres and calipers, worked out here ----------
-- Tyre cross-section from the inner bead over the tread to the outer bead: { radius share, width share }.
local SECT = { { 0, -0.86 }, { 0.12, -0.95 }, { 0.42, -1.04 }, { 0.72, -1.03 }, { 0.9, -0.965 }, { 0.968, -0.9 }, { 0.992, -0.8 }, { 1, -0.55 }, { 1, 0.55 }, { 0.992, 0.8 }, { 0.968, 0.9 }, { 0.9, 0.965 }, { 0.72, 1.03 }, { 0.42, 1.04 }, { 0.12, 0.95 }, { 0, 0.86 } }
local made = {}
function CarMesh.tyre(r: number, bead: number, w: number, seg: number): MeshPart?
	local key = string.format("t%.3f,%.3f,%.3f,%d", r, bead, w, seg)
	if made[key] == nil and MeshKit.ok() then
		local g, m = MeshKit.Geo.new(), #SECT
		for i = 0, seg do
			local a = i / seg * math.pi * 2
			local c, s = math.cos(a), math.sin(a)
			for j, q in SECT do
				local rr = bead - 0.006 + (r - bead + 0.006) * q[1]
				local A, B = SECT[math.max(1, j - 1)], SECT[math.min(m, j + 1)]
				local dr, dx = (B[1] - A[1]) * (r - bead), (B[2] - A[2]) * w / 2
				local l = math.sqrt(dr * dr + dx * dx)
				local tread = j >= 7 and j <= 10
				local v = if tread then 0.75 elseif j == 4 or j == 13 then 1.15 else 1
				g:v(q[2] * w / 2, s * rr, c * rr, -dr / l, s * dx / l, c * dx / l, Color3.new(math.min(1, v), math.min(1, v), math.min(1, v)))
			end
		end
		for i = 0, seg - 1 do
			for j = 1, m - 1 do
				local a = i * m + j
				g:quad(a, a + 1, a + m + 1, a + m)
			end
		end
		made[key] = g:make() or false
	end
	return made[key] or nil
end
-- Sits still while the disc spins. Made for a disc of one metre radius.
function CarMesh.caliper(): MeshPart?
	if made.cal == nil and MeshKit.ok() then
		local g, n = MeshKit.Geo.new(), 8
		local function at(i: number, r: number, x: number): Vector3
			local a = -0.52 + 1.04 * i / n + 0.12
			return Vector3.new(x, math.sin(a) * r, math.cos(a) * r)
		end
		local r0, r1, x0, x1 = 0.62, 1.07, -0.13, 0.13
		for i = 0, n - 1 do
			g:face(at(i, r1, x1), at(i, r1, x0), at(i + 1, r1, x0), at(i + 1, r1, x1))
			g:face(at(i, r0, x0), at(i, r0, x1), at(i + 1, r0, x1), at(i + 1, r0, x0))
			g:face(at(i, r0, x1), at(i, r1, x1), at(i + 1, r1, x1), at(i + 1, r0, x1))
			g:face(at(i, r1, x0), at(i, r0, x0), at(i + 1, r0, x0), at(i + 1, r1, x0))
		end
		g:face(at(0, r0, x0), at(0, r1, x0), at(0, r1, x1), at(0, r0, x1))
		g:face(at(n, r0, x1), at(n, r1, x1), at(n, r1, x0), at(n, r0, x0))
		made.cal = g:make() or false
	end
	return made.cal or nil
end

return CarMesh
