--!nonstrict
--!native
--!optimize 2
-- Builds real meshes at run time, without uploads: geometry goes into an EditableMesh, is baked into place-owned content and shown by a MeshPart.
-- Published games need "Enable Mesh / Image APIs" switched on in the game's settings. Without it MeshKit.ok() is false and the game falls back on plain parts.
local AssetService = game:GetService("AssetService")

local MeshKit = { S = 3.5 } -- studs to the metre
local S = MeshKit.S
local A = Enum.MeshAttribute
local min, max, sqrt = math.min, math.max, math.sqrt

local state: boolean? = nil
function MeshKit.ok(): boolean
	if state == nil then
		local good, em = pcall(function()
			return AssetService:CreateEditableMesh()
		end)
		state = good and em ~= nil
		if state then
			em:Destroy()
		else
			warn("[Full Lock] Meshes are switched off for this game, so cars and roads are drawn with plain parts. Switch on 'Enable Mesh / Image APIs' in the game's settings (Creator Dashboard > Configure > Settings).")
		end
	end
	return state :: boolean
end

-- Only a few meshes may be open at once on a phone, so builders queue up here.
local slots, waiting = 4, {}
local function enter()
	if slots > 0 then
		slots -= 1
	else
		table.insert(waiting, coroutine.running())
		coroutine.yield()
	end
end
local function leave()
	local t = table.remove(waiting, 1)
	if t then
		task.defer(t)
	else
		slots += 1
	end
end

local function map(F, ids)
	local out = table.create(#F)
	for i, f in F do
		out[i] = { ids[f[1]], ids[f[2]], ids[f[3]] }
	end
	return out
end

-- P: positions round their own middle, in studs. N: normals. C: colours, U: texture places (both may be nil). F: { a, b, c } counted from 1, counter-clockwise.
-- Returns content that any number of MeshParts can share, or nil.
function MeshKit.bake(P, N, C, U, F): any
	if not MeshKit.ok() or #F == 0 then
		return nil
	end
	enter()
	local em
	local good, content = pcall(function()
		for _ = 1, 40 do
			em = AssetService:CreateEditableMesh()
			if em then
				break
			end
			task.wait(0.05)
		end
		if not em then
			error("no room for another mesh")
		end
		local v = em:BatchAdd(A.Vertex, P)
		local f = em:BatchAdd(A.Face, map(F, v))
		if N then
			em:BatchSetFaceAttributes(f, map(F, em:BatchAdd(A.Normal, N)))
		end
		if U then
			em:BatchSetFaceAttributes(f, map(F, em:BatchAdd(A.UV, U)))
		end
		if C then
			em:BatchSetFaceAttributes(f, map(F, (em :: any):BatchAdd(A.Color, C, table.create(#C, 1))))
		end
		em:RemoveUnused()
		local fine, result, baked = pcall(function()
			return AssetService:CreateDataModelContentAsync(Content.fromObject(em))
		end)
		if fine and result == Enum.CreateContentResult.Success then
			em:Destroy()
			return baked
		end
		return Content.fromObject(em)
	end)
	leave()
	if not good then
		if em then
			em:Destroy() -- a half-built mesh would keep its place in the memory budget
		end
		warn("[Full Lock] mesh: " .. tostring(content))
		return nil
	end
	return content
end

local OPT = { CollisionFidelity = Enum.CollisionFidelity.Box, RenderFidelity = Enum.RenderFidelity.Precise }
function MeshKit.part(content: any): MeshPart?
	if not content then
		return nil
	end
	local good, part = pcall(function()
		return AssetService:CreateMeshPartAsync(content, OPT)
	end)
	if not good then
		warn("[Full Lock] mesh part: " .. tostring(part))
		return nil
	end
	part.Anchored, part.CanCollide, part.CanTouch, part.CanQuery, part.Massless = true, false, false, false, true
	part.Material = Enum.Material.SmoothPlastic
	return part
end

-- ---------- geometry gathered in metres, anywhere in the world ----------
local Geo = {}
Geo.__index = Geo
MeshKit.Geo = Geo
function Geo.new()
	return setmetatable({ P = {}, N = {}, C = nil, F = {} }, Geo)
end
-- Adds a corner; shade is a multiplier for the colour, 1 by default.
function Geo:v(x: number, y: number, z: number, nx: number, ny: number, nz: number, shade: Color3?): number
	local n = #self.P + 1
	self.P[n], self.N[n] = Vector3.new(x, y, z), Vector3.new(nx, ny, nz)
	if shade then
		self.C = self.C or {}
		self.C[n] = shade
	end
	return n
end
function Geo:tri(a: number, b: number, c: number)
	self.F[#self.F + 1] = { a, b, c }
end
function Geo:quad(a: number, b: number, c: number, d: number)
	local F = self.F
	F[#F + 1] = { a, b, c }
	F[#F + 1] = { a, c, d }
end
-- A flat four-cornered face with its own normal, corners counter-clockwise as seen from the front.
function Geo:face(a: Vector3, b: Vector3, c: Vector3, d: Vector3, shade: Color3?)
	local n = (b - a):Cross(d - a)
	n = if n.Magnitude > 1e-9 then n.Unit else Vector3.yAxis
	local i = #self.P
	for k, p in { a, b, c, d } do
		self.P[i + k], self.N[i + k] = p, n
		if shade then
			self.C = self.C or {}
			self.C[i + k] = shade
		end
	end
	self:quad(i + 1, i + 2, i + 3, i + 4)
end
-- A box standing on y, turned by ry. l runs along its own z.
function Geo:box(x: number, y: number, z: number, w: number, h: number, l: number, ry: number, shade: Color3?)
	local s, c = math.sin(ry), math.cos(ry)
	local function p(a: number, u: number, b: number): Vector3
		return Vector3.new(x + c * a + s * b, y + u, z - s * a + c * b)
	end
	w, l = w / 2, l / 2
	self:face(p(-w, 0, l), p(w, 0, l), p(w, h, l), p(-w, h, l), shade)
	self:face(p(w, 0, -l), p(-w, 0, -l), p(-w, h, -l), p(w, h, -l), shade)
	self:face(p(w, 0, l), p(w, 0, -l), p(w, h, -l), p(w, h, l), shade)
	self:face(p(-w, 0, -l), p(-w, 0, l), p(-w, h, l), p(-w, h, -l), shade)
	self:face(p(-w, h, l), p(w, h, l), p(w, h, -l), p(-w, h, -l), shade)
end
-- Moves everything round its own middle and into studs. Returns the middle.
function Geo:centre(): Vector3
	local P = self.P
	local x0, y0, z0, x1, y1, z1 = 1e9, 1e9, 1e9, -1e9, -1e9, -1e9
	for _, p in P do
		x0, y0, z0, x1, y1, z1 = min(x0, p.X), min(y0, p.Y), min(z0, p.Z), max(x1, p.X), max(y1, p.Y), max(z1, p.Z)
	end
	local c = Vector3.new((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
	for i, p in P do
		P[i] = (p - c) * S
	end
	return c * S
end
-- Turns the geometry into a part and hands it over; nil when meshes are not allowed.
function Geo:make(): MeshPart?
	if #self.F == 0 then
		return nil
	end
	local C = self.C
	if C then
		for i = 1, #self.P do
			local c = C[i]
			C[i] = if c then Color3.new(min(1, c.R), min(1, c.G), min(1, c.B)) else Color3.new(1, 1, 1)
		end
	end
	local at = self:centre()
	local part = MeshKit.part(MeshKit.bake(self.P, self.N, C, nil, self.F))
	if part then
		part.CFrame = CFrame.new(at)
	end
	return part
end

-- ---------- a stack of building jobs ----------
local Jobs = {}
Jobs.__index = Jobs
MeshKit.Jobs = Jobs
function Jobs.new()
	return setmetatable({ left = 0, all = 0, bad = 0 }, Jobs)
end
function Jobs:run(f: () -> ())
	self.left += 1
	self.all += 1
	task.spawn(function()
		local good, err = pcall(f)
		if not good then
			self.bad += 1
			warn("[Full Lock] build: " .. tostring(err))
		end
		self.left -= 1
	end)
end
function Jobs:wait(step: ((number) -> ())?)
	while self.left > 0 do
		if step then
			step(1 - self.left / self.all)
		end
		task.wait()
	end
end

-- ---------- packed meshes from the place file ----------
-- Reads one of the files made by tools/pack.mjs into { { name, kind, at, size, P, N, C, U, F } }, positions in studs round `at`.
function MeshKit.read(b: buffer, flare)
	local o, out = 2, {}
	local r8, r16, i8, rf = buffer.readu8, buffer.readu16, buffer.readi8, buffer.readf32
	for _ = 1, r16(b, 0) do
		local len = r8(b, o)
		local name = buffer.readstring(b, o + 1, len)
		o += 1 + len
		local kind, flags, n, nt = r8(b, o), r8(b, o + 1), r16(b, o + 2), r16(b, o + 4)
		o += 6
		local cx, cy, cz, hx, hy, hz = rf(b, o), rf(b, o + 4), rf(b, o + 8), rf(b, o + 12), rf(b, o + 16), rf(b, o + 20)
		o += 24
		local function plane16(): { number }
			local t, last = table.create(n), 0
			for i = 1, n do
				last = (last + r16(b, o)) % 65536
				o += 2
				t[i] = last
			end
			return t
		end
		local function plane8(): { number }
			local t, last = table.create(n), 0
			for i = 1, n do
				last = (last + r8(b, o)) % 256
				o += 1
				t[i] = last
			end
			return t
		end
		local X, Y, Z = plane16(), plane16(), plane16()
		local NX, NY, NZ = plane8(), plane8(), plane8()
		local P, N, C, U = table.create(n), table.create(n), nil, nil
		local kx, ky, kz = hx * S / 32767, hy * S / 32767, hz * S / 32767
		for i = 1, n do
			local x, y, z = X[i], Y[i], Z[i]
			local a, c, d = NX[i], NY[i], NZ[i]
			P[i] = Vector3.new((if x > 32767 then x - 65536 else x) * kx, (if y > 32767 then y - 65536 else y) * ky, (if z > 32767 then z - 65536 else z) * kz)
			N[i] = Vector3.new((if a > 127 then a - 256 else a) / 127, (if c > 127 then c - 256 else c) / 127, (if d > 127 then d - 256 else d) / 127).Unit
		end
		if bit32.btest(flags, 2) then
			local R, G, B = plane8(), plane8(), plane8()
			C = table.create(n)
			for i = 1, n do
				C[i] = Color3.fromRGB(R[i], G[i], B[i])
			end
		end
		if bit32.btest(flags, 1) then
			local u, v = plane16(), plane16()
			U = table.create(n)
			for i = 1, n do
				U[i] = Vector2.new(u[i] / 65535, v[i] / 65535)
			end
		end
		local F, last = table.create(nt), 0
		for i = 1, nt do
			local p = (last + r16(b, o)) % 65536
			local q = (p + r16(b, o + 2)) % 65536
			last = (q + r16(b, o + 4)) % 65536
			o += 6
			F[i] = { p + 1, q + 1, last + 1 }
		end
		out[#out + 1] = { name = name, kind = kind, at = Vector3.new(cx, cy, cz) * S, half = Vector3.new(hx, hy, hz) * S, P = P, N = N, C = C, U = U, F = F }
	end
	return out
end

MeshKit.sqrt = sqrt
return MeshKit
