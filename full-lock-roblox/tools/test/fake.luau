-- A stand-in for the Roblox engine, good enough to run the whole game without Studio: server and client side by side, on a clock that is moved by hand.
-- Instances and data types are Lune's, which know every real class and property and refuse wrong ones. The rest is acted out here.
local fs, serde, luau, roblox, process = require("@lune/fs"), require("@lune/serde"), require("@lune/luau"), require("@lune/roblox"), require("@lune/process")
local R, Enum, Instance = roblox, roblox.Enum, roblox.Instance
local Fake = { now = 0, frame = 0, errors = {}, warnings = {}, meshes = {}, images = {}, calls = {}, side = "client", log = false }
local side = "client"

-- ---------- threads ----------
local queue, owner = {}, setmetatable({}, { __mode = "k" })
local function resume(co, ...)
	local was = side
	side = owner[co] or side
	local good, err = coroutine.resume(co, ...)
	side = was
	if not good then
		table.insert(Fake.errors, tostring(err) .. "\n" .. debug.traceback(co))
	end
	return good
end
local function start(f, ...)
	local co = if type(f) == "thread" then f else coroutine.create(f)
	owner[co] = owner[co] or side
	resume(co, ...)
	return co
end
local function later(t, co, ...)
	table.insert(queue, { at = Fake.now + t, co = co, args = table.pack(...), from = Fake.frame })
	return co
end
local task_ = {
	spawn = start,
	defer = function(f, ...)
		local co = if type(f) == "thread" then f else coroutine.create(f)
		owner[co] = owner[co] or side
		return later(-1, co, ...)
	end,
	delay = function(t, f, ...)
		local co = coroutine.create(f)
		owner[co] = side
		return later(t or 0, co, ...)
	end,
	wait = function(t)
		local a, co = Fake.now, coroutine.running()
		owner[co] = owner[co] or side
		later(t or 0, co)
		coroutine.yield()
		return Fake.now - a
	end,
	cancel = function(co)
		for i, q in queue do
			if q.co == co then
				table.remove(queue, i)
				break
			end
		end
		pcall(coroutine.close, co)
	end,
	synchronize = function() end,
	desynchronize = function() end,
}
local function run()
	for _ = 1, 40 do
		local due, keep = {}, {}
		for _, q in queue do
			if q.at <= Fake.now and (q.at < Fake.now - 0.5 or q.from < Fake.frame) then
				table.insert(due, q)
			else
				table.insert(keep, q)
			end
		end
		if #due == 0 then
			return
		end
		queue = keep
		for _, q in due do
			if coroutine.status(q.co) == "suspended" then
				resume(q.co, table.unpack(q.args, 1, q.args.n))
			end
		end
	end
end

-- ---------- signals ----------
local Signal = {}
Signal.__index = Signal
local function signal()
	return setmetatable({ list = {} }, Signal)
end
function Signal:Connect(f)
	assert(type(f) == "function", "Connect needs a function")
	local c = { f = f, side = side, Connected = true }
	function c.Disconnect()
		c.Connected = false
		local i = table.find(self.list, c)
		if i then
			table.remove(self.list, i)
		end
	end
	table.insert(self.list, c)
	return c
end
function Signal:Once(f)
	local c
	c = self:Connect(function(...)
		c.Disconnect()
		f(...)
	end)
	return c
end
function Signal:Wait()
	local co = coroutine.running()
	owner[co] = owner[co] or side
	self:Once(function(...)
		resume(co, ...)
	end)
	return coroutine.yield()
end
function Signal:Fire(...)
	for _, c in table.clone(self.list) do
		if c.Connected and (not self.only or c.side == self.only) then
			local was = side
			side = c.side
			start(c.f, ...)
			side = was
		end
	end
end
Fake.signal = signal

-- One id per instance, kept as an attribute, so events can be hung on it.
local ids, sig = 0, {}
local function idOf(i)
	local id = i:GetAttribute("__id")
	if not id then
		ids += 1
		id = ids
		i:SetAttribute("__id", id)
	end
	return id
end
function Fake.event(i, name)
	local k = idOf(i) .. "." .. name
	sig[k] = sig[k] or signal()
	return sig[k]
end
local store = {}
local function keep(i, name, v)
	store[idOf(i) .. "." .. name] = v
end
local function kept(i, name)
	return store[idOf(i) .. "." .. name]
end

-- every event the engine has
local dump = serde.decode("json", fs.readFile(process.env.API_DUMP or ((process.env.RBX or ".") .. "/dump/api.json")))
for _, c in dump.Classes do
	for _, m in c.Members do
		if m.MemberType == "Event" then
			local name = m.Name
			pcall(R.implementProperty, c.Name, name, function(self)
				return Fake.event(self, name)
			end, function()
				error("events can't be set")
			end)
		end
	end
end

local game = Instance.new("DataModel")
Fake.game = game
local function service(n)
	return game:GetService(n)
end
local method, prop = R.implementMethod, R.implementProperty

-- ---------- instances ----------
method("Instance", "WaitForChild", function(self, name, t)
	local c, n = self:FindFirstChild(name), 0
	while not c do
		task_.wait()
		n += 1
		if (t and n > t * 60) or n > 1200 then
			if not t then
				table.insert(Fake.errors, `Infinite yield possible on {self:GetFullName()}:WaitForChild("{name}")`)
			end
			return nil
		end
		c = self:FindFirstChild(name)
	end
	return c
end)
method("Instance", "GetPropertyChangedSignal", function(self, name)
	assert(name == "ViewportSize" or pcall(function() return self[name] end), "no property " .. name)
	return Fake.event(self, "~" .. name)
end)
method("Instance", "GetAttributeChangedSignal", function(self, name)
	return Fake.event(self, "@" .. name)
end)
method("DataModel", "BindToClose", function(self, f)
	Fake.close = f
end)
method("DataModel", "IsLoaded", function()
	return true
end)
prop("DataModel", "PlaceId", function() return Fake.placeId or 0 end, function() end)
prop("DataModel", "GameId", function() return Fake.placeId or 0 end, function() end)
prop("DataModel", "JobId", function() return if Fake.unpublished then "" else "fake-server" end, function() end)
prop("DataModel", "PrivateServerId", function() return "" end, function() end)

-- places that are worked out from the CFrame
prop("BasePart", "Position", function(self) return self.CFrame.Position end, function(self, v) self.CFrame = R.CFrame.new(v) * self.CFrame.Rotation end)
prop("BasePart", "Orientation", function(self) local x, y, z = self.CFrame:ToEulerAnglesYXZ() return R.Vector3.new(math.deg(x), math.deg(y), math.deg(z)) end, function(self, v) self.CFrame = R.CFrame.new(self.CFrame.Position) * R.CFrame.fromEulerAnglesYXZ(math.rad(v.X), math.rad(v.Y), math.rad(v.Z)) end)
prop("Attachment", "Position", function(self) return self.CFrame.Position end, function(self, v) self.CFrame = R.CFrame.new(v) * self.CFrame.Rotation end)
prop("Attachment", "WorldPosition", function(self) return (self.Parent.CFrame * self.CFrame).Position end, function() end)
prop("Model", "WorldPivot", function(self) return R.CFrame.new() end, function() end)
method("Model", "GetPivot", function(self) return if self.PrimaryPart then self.PrimaryPart.CFrame else R.CFrame.new() end)
method("Model", "PivotTo", function(self, to)
	local from = self:GetPivot():Inverse()
	for _, d in self:GetDescendants() do
		if d:IsA("BasePart") then d.CFrame = to * (from * d.CFrame) end
	end
end)
service("Lighting").ClockTime = 14
-- ---------- the clock ----------
local bound = {}
for _, k in { "IsServer", "IsClient", "IsStudio", "IsRunning" } do
	method("RunService", k, function()
		return if k == "IsServer" then side == "server" elseif k == "IsClient" then side == "client" else true
	end)
end
method("RunService", "BindToRenderStep", function(self, name, order, f)
	bound[name] = { order = order, f = f, side = side }
end)
method("RunService", "UnbindFromRenderStep", function(self, name)
	assert(bound[name], "no such render step: " .. name)
	bound[name] = nil
end)
function Fake.step(n, dt)
	dt = dt or 1 / 60
	local rs = service("RunService")
	for _ = 1, n or 1 do
		Fake.now += dt
		Fake.frame += 1
		local L = {}
		for _, b in bound do
			table.insert(L, b)
		end
		table.sort(L, function(a, b)
			return a.order < b.order
		end)
		for _, b in L do
			side = b.side
			start(b.f, dt)
			side = "client"
		end
		Fake.event(rs, "RenderStepped"):Fire(dt)
		Fake.event(rs, "PreRender"):Fire(dt)
		Fake.event(rs, "Stepped"):Fire(Fake.now, dt)
		Fake.event(rs, "PreSimulation"):Fire(dt)
		run()
		Fake.event(rs, "Heartbeat"):Fire(dt)
		Fake.event(rs, "PostSimulation"):Fire(dt)
	end
end

-- ---------- players ----------
local Players = service("Players")
local me = Instance.new("Player")
me.Name = "Tester"
local gui = Instance.new("PlayerGui")
gui.Name = "PlayerGui"
gui.Parent = me
local ps = Instance.new("PlayerScripts")
ps.Name = "PlayerScripts"
ps.Parent = me
Fake.me, Fake.gui = me, gui
prop("Players", "LocalPlayer", function()
	return if side == "client" then me else nil
end, function() end)
prop("Player", "UserId", function(self)
	return kept(self, "uid") or 1
end, function(self, v)
	keep(self, "uid", v)
end)
prop("Player", "PlayerGui", function(self) return self:FindFirstChild("PlayerGui") end, function() end)
method("Players", "GetPlayers", function(self)
	local out = {}
	for _, p in self:GetChildren() do
		if p.ClassName == "Player" then
			table.insert(out, p)
		end
	end
	return out
end)
method("Players", "GetPlayerByUserId", function(self, id)
	for _, p in self:GetPlayers() do
		if p.UserId == id then
			return p
		end
	end
	return nil
end)
method("Player", "Kick", function(self, why) error("kicked: " .. tostring(why)) end)
method("Player", "SetAttribute2", function() end)
function Fake.join(p, uid)
	keep(p, "uid", uid or 1)
	p.Parent = Players
	Fake.event(Players, "PlayerAdded"):Fire(p)
end
function Fake.leave(p)
	Fake.event(Players, "PlayerRemoving"):Fire(p)
	p.Parent = nil
end

-- ---------- wires ----------
local function copy(v, depth)
	if type(v) == "table" then
		assert((depth or 0) < 20, "table too deep or looped for a remote")
		local o, arr, map_ = {}, 0, 0
		for k, x in v do
			if type(k) == "number" then arr += 1 else map_ += 1 end
			o[k] = copy(x, (depth or 0) + 1)
		end
		assert(arr == 0 or map_ == 0, "mixed table sent over a remote")
		assert(arr == #v or map_ > 0, "array with holes sent over a remote")
		return o
	end
	assert(type(v) ~= "function" and type(v) ~= "thread", "a function can't be sent over a remote")
	if type(v) == "buffer" then
		local b = buffer.create(buffer.len(v))
		buffer.copy(b, 0, v)
		return b
	end
	return v
end
local function copies(...)
	local t = table.pack(...)
	for i = 1, t.n do
		t[i] = copy(t[i])
	end
	return t
end
Fake.sent = {}
local function count(self, n)
	Fake.sent[self.Name] = (Fake.sent[self.Name] or 0) + 1
end
for _, k in { "OnServerInvoke", "OnClientInvoke" } do
	prop("RemoteFunction", k, function(self) return kept(self, k) end, function(self, f)
		keep(self, k, f)
		keep(self, k .. "side", side)
	end)
end
method("RemoteFunction", "InvokeServer", function(self, ...)
	assert(side == "client", "InvokeServer is for clients")
	count(self)
	local f = kept(self, "OnServerInvoke")
	assert(f, self.Name .. " has no answer yet")
	local a, out = copies(...), nil
	local me_, co = Fake.asker or me, coroutine.running()
	local done = false
	local was = side
	side = "server"
	start(function()
		out = table.pack(pcall(f, me_, table.unpack(a, 1, a.n)))
		done = true
		if coroutine.status(co) == "suspended" then
			later(0, co)
		end
	end)
	side = was
	if not done then
		owner[co] = owner[co] or "client"
		coroutine.yield()
	end
	assert(out[1], out[2])
	local b = copies(table.unpack(out, 2, out.n))
	return table.unpack(b, 1, b.n)
end)
for _, class in { "RemoteEvent", "UnreliableRemoteEvent" } do
	method(class, "FireServer", function(self, ...)
		assert(side == "client", "FireServer is for clients")
		count(self)
		local a = copies(...)
		local s = Fake.event(self, "OnServerEvent")
		s.only = "server"
		s:Fire(Fake.asker or me, table.unpack(a, 1, a.n))
	end)
	local function out(self, p, ...)
		assert(side == "server", "FireClient is for the server")
		count(self)
		local a = copies(...)
		if p == me then
			local s = Fake.event(self, "OnClientEvent")
			s.only = "client"
			s:Fire(table.unpack(a, 1, a.n))
		elseif Fake.heard then
			Fake.heard(p, self.Name, table.unpack(a, 1, a.n))
		end
	end
	method(class, "FireClient", out)
	method(class, "FireAllClients", function(self, ...)
		for _, p in Players:GetPlayers() do
			out(self, p, ...)
		end
	end)
end

-- ---------- saving ----------
Fake.disk = {}
local function data(v, path)
	local t = type(v)
	if t == "table" then
		local n, s = 0, 0
		for k, x in v do
			if type(k) == "number" then n += 1 elseif type(k) == "string" then s += 1 else error("bad key in save at " .. path) end
			data(x, path .. "." .. tostring(k))
		end
		assert(n == 0 or s == 0, "mixed table in save at " .. path)
		assert(n == #v, "array with holes in save at " .. path)
	else
		assert(t == "string" or t == "number" or t == "boolean", `can't save a {t} at {path}`)
		assert(v == v, "NaN in save at " .. path)
	end
end
-- A file opened in Studio that was never published: Roblox refuses to hand out any store.
local function published()
	if Fake.unpublished then
		error("You must publish this place to the web to access DataStore.")
	end
end
method("DataStoreService", "GetDataStore", function(self, name)
	published()
	Fake.disk[name] = Fake.disk[name] or {}
	local D = Fake.disk[name]
	return {
		GetAsync = function(_, k) if Fake.offline then error("no internet") end return copy(D[k]) end,
		SetAsync = function(_, k, v) if Fake.offline then error("no internet") end data(v, k) D[k] = copy(v) end,
		UpdateAsync = function(_, k, f) if Fake.offline then error("no internet") end local v = f(copy(D[k])) if v ~= nil then data(v, k) D[k] = copy(v) end return v end,
	}
end)
method("DataStoreService", "GetOrderedDataStore", function(self, name)
	published()
	Fake.disk[name] = Fake.disk[name] or {}
	local D = Fake.disk[name]
	return {
		SetAsync = function(_, k, v) if Fake.offline then error("no internet") end assert(type(v) == "number" and v % 1 == 0, "ordered stores hold whole numbers") D[k] = v end,
		UpdateAsync = function(_, k, f) if Fake.offline then error("no internet") end local v = f(D[k]) if v ~= nil then assert(v % 1 == 0) D[k] = v end return v end,
		GetSortedAsync = function(_, up, n)
			if Fake.offline then error("no internet") end
			local L = {}
			for k, v in D do table.insert(L, { key = k, value = v }) end
			table.sort(L, function(a, b) if up then return a.value < b.value end return a.value > b.value end)
			while #L > n do table.remove(L) end
			return { GetCurrentPage = function() return L end }
		end,
	}
end)
method("HttpService", "JSONEncode", function(self, v) return serde.encode("json", v) end)
method("HttpService", "JSONDecode", function(self, v) return serde.decode("json", v) end)
method("HttpService", "GenerateGUID", function() ids += 1 return "guid-" .. ids end)

-- ---------- meshes and pictures ----------
local fromObject = {}
local Content = setmetatable({
	fromObject = function(o)
		ids += 1
		local c = R.Content.fromUri("fake://" .. ids)
		fromObject["fake://" .. ids] = o
		return c
	end,
}, { __index = R.Content })
local live = 0
local Mesh = {}
Mesh.__index = Mesh
Fake.budget = 8
method("AssetService", "CreateEditableMesh", function()
	if Fake.nomesh then
		error("The current game does not have permission to use Mesh / Image APIs")
	end
	if live >= Fake.budget then
		return nil
	end
	live += 1
	return setmetatable({ V = {}, N = {}, C = {}, U = {}, F = {}, FN = {}, FU = {}, FC = {} }, Mesh)
end)
local OFF = { Vertex = 0, Normal = 1e7, UV = 2e7, Color = 3e7, Face = 4e7 }
function Mesh:BatchAdd(attr, data_, alpha)
	assert(not self.dead, "mesh is destroyed")
	local k, out = attr.Name, table.create(#data_)
	local L = if k == "Vertex" then self.V elseif k == "Normal" then self.N elseif k == "UV" then self.U elseif k == "Color" then self.C else self.F
	for i, d in data_ do
		if k == "Face" then
			assert(#d == 3 or #d == 4, "a face has three or four corners")
			for _, v in d do
				assert(type(v) == "number" and v > 0 and v <= #self.V, "face uses a vertex that does not exist: " .. tostring(v))
			end
			assert(d[1] ~= d[2] and d[2] ~= d[3] and d[1] ~= d[3], "face with the same vertex twice")
		elseif k == "Vertex" or k == "Normal" then
			assert(d.X == d.X and d.Y == d.Y and d.Z == d.Z and math.abs(d.X) < 1e6, k .. " is not a number")
		elseif k == "Color" then
			assert(alpha and #alpha == #data_, "colours need as many alphas")
			assert(d.R >= 0 and d.R <= 1.0001, "colour out of range")
		end
		L[#L + 1] = d
		out[i] = OFF[k] + #L
	end
	assert(#self.V <= 60000, "more than 60000 vertices")
	assert(#self.F <= 20000, "more than 20000 triangles: " .. #self.F)
	return out
end
function Mesh:BatchSetFaceAttributes(f, lists)
	assert(#f == #lists, "as many lists as faces")
	for i, l in lists do
		local a = l[1]
		assert(#l == #self.F[f[i] - OFF.Face], "one attribute per corner")
		local T, o = if a > 3e7 then self.FC elseif a > 2e7 then self.FU else self.FN, if a > 3e7 then 3e7 elseif a > 2e7 then 2e7 else 1e7
		T[f[i] - OFF.Face] = { l[1] - o, l[2] - o, l[3] - o }
	end
end
function Mesh:RemoveUnused() return {} end
function Mesh:Destroy()
	if not self.dead then
		self.dead = true
		live -= 1
	end
end
method("AssetService", "CreateDataModelContentAsync", function(self, c)
	assert(fromObject[c.Uri], "CreateDataModelContentAsync takes content made from an object")
	if Fake.nobake then
		return Enum.CreateContentResult.StorageLimitExceeded, R.Content.none
	end
	local o = fromObject[c.Uri]
	ids += 1
	local uri = "baked://" .. ids
	fromObject[uri] = if o.px then { px = o.px, w = o.w, h = o.h } else { V = o.V, N = o.N, C = o.C, U = o.U, F = o.F, FN = o.FN, FU = o.FU, FC = o.FC }
	task_.wait()
	return Enum.CreateContentResult.Success, R.Content.fromUri(uri)
end)
method("AssetService", "CreateMeshPartAsync", function(self, c, opt)
	local m = fromObject[c.Uri]
	assert(m and m.V, "no mesh behind this content")
	if not m.id then
		table.insert(Fake.meshes, m)
		m.id = #Fake.meshes
		local lo, hi = R.Vector3.new(1e9, 1e9, 1e9), R.Vector3.new(-1e9, -1e9, -1e9)
		for _, v in m.V do
			lo, hi = lo:Min(v), hi:Max(v)
		end
		m.size, m.mid = hi - lo, (hi + lo) / 2
		assert(m.mid.Magnitude < 0.02 + m.size.Magnitude * 1e-3, "mesh is not centred: " .. tostring(m.mid))
	end
	local p = Instance.new("MeshPart")
	p.Size = m.size:Max(R.Vector3.new(0.001, 0.001, 0.001))
	p:SetAttribute("__mesh", m.id)
	return p
end)
local Image = {}
Image.__index = Image
method("AssetService", "CreateEditableImage", function(self, o)
	if Fake.nomesh then
		error("The current game does not have permission to use Mesh / Image APIs")
	end
	local s = (o and o.Size) or R.Vector2.new(512, 512)
	assert(s.X <= 1024 and s.Y <= 1024, "images can be 1024 pixels wide at most")
	return setmetatable({ Size = s, w = s.X, h = s.Y, px = buffer.create(s.X * s.Y * 4) }, Image)
end)
function Image:WritePixelsBuffer(at, size, b)
	assert(at.X == 0 and at.Y == 0 and size.X == self.w and size.Y == self.h, "the stand-in only writes whole pictures")
	assert(buffer.len(b) == self.w * self.h * 4, "wrong number of bytes")
	buffer.copy(self.px, 0, b)
end
function Image:Destroy() end
Fake.contentOf = function(c)
	return if c and c.SourceType ~= Enum.ContentSourceType.None then fromObject[c.Uri] else nil
end
method("EncodingService", "DecompressBuffer", function(self, b, algo)
	assert(algo == Enum.CompressionAlgorithm.Zstd)
	return buffer.fromstring(serde.decompress("zstd", buffer.tostring(b)))
end)
method("EncodingService", "Base64Decode", function(self, b)
	return buffer.fromstring(Fake.b64(buffer.tostring(b)))
end)
local B64 = {}
for i = 1, 64 do
	B64[("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"):byte(i)] = i - 1
end
function Fake.b64(s)
	local n = #s // 4 * 3
	local src, out, o = buffer.fromstring(s), buffer.create(n), 0
	local pad = if s:sub(-2) == "==" then 2 elseif s:sub(-1) == "=" then 1 else 0
	for i = 0, #s - 1, 4 do
		local v = (B64[buffer.readu8(src, i)] or 0) * 262144 + (B64[buffer.readu8(src, i + 1)] or 0) * 4096 + (B64[buffer.readu8(src, i + 2)] or 0) * 64 + (B64[buffer.readu8(src, i + 3)] or 0)
		buffer.writeu8(out, o, v // 65536)
		buffer.writeu8(out, o + 1, v // 256 % 256)
		buffer.writeu8(out, o + 2, v % 256)
		o += 3
	end
	return buffer.tostring(out):sub(1, n - pad)
end

-- ---------- world, input, sound and small change ----------
local ws = service("Workspace")
if not ws:FindFirstChildOfClass("Terrain") then
	Instance.new("Terrain").Parent = ws
end
prop("Workspace", "Terrain", function(self) return self:FindFirstChildOfClass("Terrain") end, function() end)
local cam = Instance.new("Camera")
cam.Name = "Camera"
cam.Parent = ws
prop("Workspace", "CurrentCamera", function() return cam end, function() end)
Fake.view = R.Vector2.new(1280, 720)
prop("Camera", "ViewportSize", function() return Fake.view end, function() end)
pcall(function() ws.CurrentCamera = cam end)
method("Camera", "WorldToViewportPoint", function(self, p)
	local q = self.CFrame:PointToObjectSpace(p)
	local k = Fake.view.Y / 2 / math.tan(math.rad(self.FieldOfView / 2))
	local z = -q.Z
	return R.Vector3.new(Fake.view.X / 2 + q.X / math.max(z, 0.01) * k, Fake.view.Y / 2 - q.Y / math.max(z, 0.01) * k, z), z > 0 and math.abs(q.X / z * k) < Fake.view.X / 2
end)
method("Workspace", "BulkMoveTo", function(self, parts, cfs, mode)
	assert(#parts == #cfs, "as many places as parts")
	for i, p in parts do
		p.CFrame = cfs[i]
	end
end)
method("Workspace", "GetServerTimeNow", function() return 1.8e9 + Fake.now end)
prop("Workspace", "DistributedGameTime", function() return Fake.now end, function() end)
Fake.touch, Fake.pad, Fake.keys = false, false, {}
prop("UserInputService", "TouchEnabled", function() return Fake.touch end, function() end)
prop("UserInputService", "KeyboardEnabled", function() return not Fake.touch end, function() end)
prop("UserInputService", "GamepadEnabled", function() return Fake.pad end, function() end)
prop("UserInputService", "VREnabled", function() return Fake.vr == true end, function() end)
prop("VRService", "VREnabled", function() return Fake.vr == true end, function() end)
pcall(prop, "UserInputService", "PreferredInput", function() return if Fake.touch then Enum.PreferredInput.Touch elseif Fake.pad then Enum.PreferredInput.Gamepad else Enum.PreferredInput.KeyboardAndMouse end, function() end)
method("UserInputService", "GetFocusedTextBox", function() return nil end)
method("UserInputService", "GetDeviceGravity", function() return { Position = Fake.gravity or R.Vector3.new(9.5, -2, 0) } end)
method("Players", "GetNameFromUserIdAsync", function(self, id) return "Player" .. id end)
method("GuiObject", "TweenPosition", function() end)
method("HapticEffect", "Play", function(self) Fake.buzzes = (Fake.buzzes or 0) + 1 end)
method("Path2D", "SetControlPoints", function(self, L) assert(#L <= 50, "too many control points: " .. #L) for _, p in L do assert(p.Position, "not a control point") end keep(self, "pts", L) end)
prop("UserInputService", "AccelerometerEnabled", function() return Fake.touch end, function() end)
method("VRService", "GetUserCFrame", function(self, w) return (Fake.pose and Fake.pose[w.Name]) or R.CFrame.new() end)
method("VRService", "GetUserCFrameEnabled", function(self, w) return Fake.vr == true end)
method("VRService", "RecenterUserHeadCFrame", function() end)
method("UserInputService", "IsKeyDown", function(self, k) return Fake.keys[k.Name] == true end)
method("UserInputService", "GetLastInputType", function() return if Fake.touch then Enum.UserInputType.Touch else Enum.UserInputType.Keyboard end)
method("UserInputService", "GetGamepadState", function() return {} end)
method("UserInputService", "GetStringForKeyCode", function(self, k) return k.Name end)
method("UserInputService", "GetConnectedGamepads", function() return {} end)
method("GuiService", "GetGuiInset", function() return R.Vector2.new(0, 58), R.Vector2.new(0, 0) end)
prop("GuiService", "TopbarInset", function() return R.Rect.new(110, 0, 1100, 58) end, function() end)
method("GuiService", "IsTenFootInterface", function() return false end)
prop("GuiService", "SelectedObject", function(self) return kept(self, "sel") end, function(self, v) keep(self, "sel", v) end)
method("StarterGui", "SetCore", function() end)
method("StarterGui", "SetCoreGuiEnabled", function() end)
method("ContextActionService", "BindAction", function() end)
method("ContextActionService", "UnbindAction", function() end)
method("HapticService", "SetMotor", function() end)
method("HapticService", "IsVibrationSupported", function() return false end)
method("ContentProvider", "PreloadAsync", function() end)
method("Debris", "AddItem", function(self, i, t) task_.delay(t or 10, function() i:Destroy() end) end)
method("Lighting", "GetSunDirection", function(self)
	local a = (self.ClockTime - 12) / 24 * 2 * math.pi
	return R.Vector3.new(math.sin(a), math.cos(a), 0.3).Unit
end)
method("Sound", "Play", function(self) keep(self, "on", true) end)
method("Sound", "Stop", function(self) keep(self, "on", false) end)
method("Sound", "Pause", function(self) keep(self, "on", false) end)
method("Sound", "Resume", function(self) keep(self, "on", true) end)
prop("Sound", "IsPlaying", function(self) return kept(self, "on") == true end, function() end)
prop("Sound", "IsLoaded", function() return true end, function() end)
prop("Sound", "TimeLength", function() return 10 end, function() end)
method("ParticleEmitter", "Emit", function() end)
method("ParticleEmitter", "Clear", function() end)
method("Trail", "Clear", function() end)
method("TextService", "FilterStringAsync", function(self, s) return { GetNonChatStringForBroadcastAsync = function() return s end } end)
prop("TextLabel", "TextBounds", function(self) return R.Vector2.new(#self.Text * self.TextSize * 0.5, self.TextSize) end, function() end)
for _, k in { "AbsoluteSize", "AbsolutePosition", "AbsoluteWindowSize", "AbsoluteCanvasSize", "AbsoluteContentSize" } do
	for _, c in { "GuiObject", "ScreenGui", "UIListLayout", "UIGridLayout" } do
		pcall(prop, c, k, function(self) return if c == "ScreenGui" then Fake.view else R.Vector2.new(200, 60) end, function() end)
	end
end
method("TweenService", "Create", function(self, i, info, goal)
	for k in goal do
		local _ = i[k]
	end
	local done = signal()
	return {
		Play = function()
			task_.delay(info.Time, function()
				for k, v in goal do
					i[k] = v
				end
				done:Fire(Enum.PlaybackState.Completed)
			end)
		end,
		Cancel = function() end,
		Completed = done,
	}
end)

-- ---------- scripts ----------
local TweenInfo = { new = function(t, s, d, n, r, w) return { Time = t or 1, EasingStyle = s, EasingDirection = d } end }
local env = {
	game = game, workspace = ws, Enum = Enum, Instance = Instance, Content = Content, TweenInfo = TweenInfo, task = task_,
	time = function() return Fake.now end,
	tick = function() return 1.8e9 + Fake.now end,
	wait = task_.wait, spawn = task_.spawn, delay = task_.delay,
	print = function(...) if Fake.log then print("[" .. side .. "]", ...) end end,
	warn = function(...) table.insert(Fake.warnings, table.concat({ ... }, " ")) end,
	Random = { new = function(seed) local s = seed or 1 return { NextNumber = function(_, a, b) return (a or 0) + math.random() * ((b or 1) - (a or 0)) end, NextInteger = function(_, a, b) return math.random(a, b) end } end },
	DateTime = { now = function() return { UnixTimestamp = 1.8e9 + Fake.now } end },
	os = setmetatable({ time = function() return math.floor(1.8e9 + Fake.now) end, clock = function() return Fake.now end }, { __index = os }),
	elapsedTime = function() return Fake.now end,
	Vector3 = setmetatable({ xAxis = R.Vector3.new(1, 0, 0), yAxis = R.Vector3.new(0, 1, 0), zAxis = R.Vector3.new(0, 0, 1), zero = R.Vector3.new(), one = R.Vector3.new(1, 1, 1) }, { __index = R.Vector3 }),
}
env.Path2DControlPoint = { new = function(p, l, r) return { Position = p, LeftTangent = l or R.UDim2.new(), RightTangent = r or R.UDim2.new() } end }
env._G = {}
Fake.G = env._G
for _, k in { "CFrame", "Vector2", "Color3", "UDim", "UDim2", "Rect", "Font", "NumberRange", "NumberSequence", "NumberSequenceKeypoint", "ColorSequence", "ColorSequenceKeypoint", "BrickColor", "Ray", "Region3", "PhysicalProperties" } do
	env[k] = R[k]
end
-- The project's folders become module instances; `require` runs them, once per side.
local src, cache = {}, { client = {}, server = {} }
local function mount(path, parent)
	for _, f in fs.readDir(path) do
		local p = path .. "/" .. f
		if fs.isDir(p) then
			local init = fs.isFile(p .. "/init.luau")
			local d = Instance.new(if init then "ModuleScript" else "Folder")
			d.Name = f
			if init then
				src[idOf(d)] = { path = p .. "/init.luau", text = fs.readFile(p .. "/init.luau") }
			end
			d.Parent = parent
			mount(p, d)
		elseif f:sub(-5) == ".luau" and not f:find("^init%.") then
			local s, c = f:find("%.server%.luau$"), f:find("%.client%.luau$")
			local m = Instance.new(if s then "Script" elseif c then "LocalScript" else "ModuleScript")
			m.Name = f:gsub("%.server%.luau$", ""):gsub("%.client%.luau$", ""):gsub("%.luau$", "")
			src[idOf(m)] = { path = p, text = fs.readFile(p) }
			m.Parent = parent
		end
	end
end
local compiled = {}
-- Lune answers some properties by itself and gets them wrong, so the game's text asks here instead.
local ASK = {
	LocalPlayer = function() return if side == "client" then me else nil end,
	DisplayName = function(p) return p.Name end,
	UserId = function(p) return kept(p, "uid") or 1 end,
	JobId = function() return if Fake.unpublished then "" else Fake.job or "fake-server" end,
	VREnabled = function() return Fake.vr == true end,
	ViewportSize = function() return Fake.view end,
	TouchEnabled = function() return Fake.touch end,
	KeyboardEnabled = function() return not Fake.touch end,
	GamepadEnabled = function() return Fake.pad end,
	PreferredInput = function() return if Fake.touch then Enum.PreferredInput.Touch else Enum.PreferredInput.KeyboardAndMouse end,
	TopbarInset = function() return R.Rect.new(Fake.lead or 104, 0, Fake.view.X - 10, 50) end,
	IsLoaded = function() return true end,
	AbsoluteSize = function(g) return if g.ClassName == "ScreenGui" then Fake.view else R.Vector2.new(200, 60) end,
	AbsolutePosition = function(g) return R.Vector2.new(0, 0) end,
}
env.__ask = function(i, k) return ASK[k](i) end
local function ask(text)
	for k in ASK do
		for _, who_ in { "([%a_][%w_%.]*%[%d+%])%.", "([%a_][%w_%.]*)%." } do
			text = text:gsub(who_ .. k .. "([^%w_])", function(who, after) return "__ask(" .. who .. ', "' .. k .. '")' .. after end)
		end
	end
	return text
end
local function load_(s, inst)
	local e = table.clone(env)
	e.script, e.require = inst, Fake.require
	compiled[s.path] = compiled[s.path] or luau.compile(ask(s.text), { optimizationLevel = 1, debugLevel = 1 })
	return luau.load(compiled[s.path], { debugName = s.path:match("src/(.+)$") or s.path, environment = e, injectGlobals = true, codegenEnabled = Fake.fast ~= false })
end
function Fake.require(m)
	assert(type(m) == "userdata", "require needs a module, got " .. type(m))
	assert(m.ClassName == "ModuleScript", m:GetFullName() .. " is not a module")
	local id, C = idOf(m), cache[side]
	while C[id] == "busy" do
		task_.wait()
	end
	if C[id] == nil then
		C[id] = "busy"
		C[id] = load_(src[id], m)()
		assert(C[id] ~= nil, m:GetFullName() .. " returned nothing")
	end
	return C[id]
end
-- Puts the project in place: shared modules, server scripts, player scripts and the car files.
function Fake.install(root)
	local shared, client, server = Instance.new("Folder"), Instance.new("Folder"), Instance.new("Folder")
	shared.Name, client.Name, server.Name = "Shared", "Client", "Server"
	mount(root .. "/src/shared", shared)
	mount(root .. "/src/client", client)
	mount(root .. "/src/server", server)
	shared.Parent, client.Parent, server.Parent = service("ReplicatedStorage"), ps, service("ServerScriptService")
	local cars = Instance.new("Folder")
	cars.Name = "CarData"
	for _, f in fs.readDir(root .. "/data/cars") do
		local d = Instance.new("Folder")
		d.Name = f
		for _, k in fs.readDir(root .. "/data/cars/" .. f) do
			local v = Instance.new("StringValue")
			v.Name, v.Value = k:gsub("%.txt$", ""), fs.readFile(root .. "/data/cars/" .. f .. "/" .. k)
			v.Parent = d
		end
		d.Parent = cars
	end
	cars.Parent = service("ServerStorage")
	Fake.shared, Fake.client, Fake.server = shared, client, server
end
function Fake.as(who, f, ...)
	local was = side
	side = who
	local co = start(f, ...)
	side = was
	return co
end
function Fake.script(who, inst)
	return Fake.as(who, function()
		load_(src[idOf(inst)], inst)()
	end)
end

-- ---------- what is there to see ----------
local function c3(c) return { c.R, c.G, c.B } end
local function cf(c) return { c:GetComponents() } end
function Fake.snapshot(file)
	local out = { parts = {}, lights = {}, signs = {}, gui = {}, meshes = {} }
	local follow = {}
	local all = ws:GetDescendants()
	for _, d in all do
		if d.ClassName == "Weld" and d.Part0 and d.Part1 then
			follow[idOf(d.Part1)] = d
		end
	end
	local where = {}
	local function at(p)
		local id = idOf(p)
		if not where[id] then
			local w = follow[id]
			where[id] = if w then at(w.Part0) * w.C0 * w.C1:Inverse() else p.CFrame
		end
		return where[id]
	end
	local used = {}
	local function label(l)
		local b = l.TextColor3
		return { text = l.Text, ink = c3(b), bg = c3(l.BackgroundColor3), bt = l.BackgroundTransparency, font = l.FontFace.Family, style = l.FontFace.Style.Name, weight = l.FontFace.Weight.Name }
	end
	for _, d in all do
		if d:IsA("BasePart") and d.ClassName ~= "Terrain" then
			local fine, mod = pcall(function() return d.LocalTransparencyModifier end)
			local t = 1 - (1 - d.Transparency) * (1 - (if fine then mod else 0))
			if t < 0.995 then
				local id = d:GetAttribute("__mesh")
				if id then used[id] = true end
				local tex = if d.ClassName == "MeshPart" then Fake.contentOf(d.TextureContent) else nil
				if tex and not tex.id then
					table.insert(Fake.images, tex)
					tex.id = #Fake.images
				end
				table.insert(out.parts, { c = d.ClassName, s = if d.ClassName == "Part" then d.Shape.Name else nil, z = { d.Size.X, d.Size.Y, d.Size.Z }, f = cf(at(d)), k = c3(d.Color), m = d.Material.Name, t = t, r = d.Reflectance, i = id, x = tex and tex.id, d = d.ClassName == "MeshPart" and d.DoubleSided or nil })
			end
			for _, g in d:GetChildren() do
				if g.ClassName == "SurfaceGui" and g.Enabled then
					local l = g:FindFirstChildOfClass("TextLabel")
					if l then
						local q = label(l)
						q.f, q.z, q.face, q.glow = cf(at(d)), { d.Size.X, d.Size.Y, d.Size.Z }, g.Face.Name, if g.LightInfluence < 0.5 then g.Brightness else 0
						table.insert(out.signs, q)
					end
				end
			end
		elseif d:IsA("Light") and d.Enabled then
			local p, a = d.Parent, nil
			if p.ClassName == "Attachment" then
				a = at(p.Parent) * p.CFrame
			else
				a = at(p)
			end
			local face = { Bottom = { 0, -1, 0 }, Front = { 0, 0, -1 }, Top = { 0, 1, 0 }, Back = { 0, 0, 1 }, Left = { -1, 0, 0 }, Right = { 1, 0, 0 } }
			table.insert(out.lights, { c = d.ClassName, f = cf(a), k = c3(d.Color), b = d.Brightness, r = d.Range, a = if d.ClassName == "SpotLight" then d.Angle else 180, dir = if d.ClassName == "SpotLight" then face[d.Face.Name] else nil })
		end
	end
	for id in used do
		local m = Fake.meshes[id]
		local function flat(L, f)
			local o = table.create(#L * 3)
			for i, v in L do
				f(o, v)
			end
			return o
		end
		local n = #m.F * 3
		local b = buffer.create(n * 11 * 4)
		local o = 0
		for i, face in m.F do
			for k = 1, 3 do
				local v = m.V[face[k]]
				local nn = m.FN[i] and m.N[m.FN[i][k]] or R.Vector3.new(0, 1, 0)
				local u = m.FU[i] and m.U[m.FU[i][k]]
				local c = m.FC[i] and m.C[m.FC[i][k]]
				for _, x in { v.X, v.Y, v.Z, nn.X, nn.Y, nn.Z, u and u.X or 0, u and u.Y or 0, c and c.R or 1, c and c.G or 1, c and c.B or 1 } do
					buffer.writef32(b, o, x)
					o += 4
				end
			end
		end
		fs.writeFile(file .. ".m" .. id, buffer.tostring(b))
		out.meshes[tostring(id)] = { n = n, z = { m.size.X, m.size.Y, m.size.Z } }
	end
	for i, im in Fake.images do
		fs.writeFile(file .. ".i" .. i, buffer.tostring(im.px))
		out["img" .. i] = { im.w, im.h }
	end
	local L = service("Lighting")
	local A, clouds = L:FindFirstChildOfClass("Atmosphere"), ws:FindFirstChildOfClass("Terrain"):FindFirstChildOfClass("Clouds")
	out.light = { clock = L.ClockTime, bright = L.Brightness, ambient = c3(L.OutdoorAmbient), sun = (function() local s = L:GetSunDirection() return { s.X, s.Y, s.Z } end)(), haze = if A then c3(A.Color) else { 0.7, 0.8, 0.9 }, density = if A then A.Density else 0.3, exposure = L.ExposureCompensation }
	out.cam = { f = cf(cam.CFrame), fov = cam.FieldOfView, view = { Fake.view.X, Fake.view.Y } }
	-- the screen: a plain tree the browser lays out
	local function u2(u) return { u.X.Scale, u.X.Offset, u.Y.Scale, u.Y.Offset } end
	local function u1(u) return { u.Scale, u.Offset } end
	-- values nobody has set, where Lune does not know what Roblox would say
	local NONE = { IgnoreGuiInset = false, RichText = false, Rotation = 0, LayoutOrder = 0, ZIndex = 1, Wraps = false, ShrinkRatio = 0, GrowRatio = 0, Closed = false, Visible = true, Transparency = 0, Thickness = 1, ScaleType = Enum.ScaleType.Stretch, TextTruncate = Enum.TextTruncate.None, AutomaticSize = Enum.AutomaticSize.None, TextStrokeTransparency = 1, TextTransparency = 0, ImageTransparency = 0, ClipsDescendants = false, HorizontalFlex = Enum.UIFlexAlignment.None, MinSize = R.Vector2.new(0, 0), MaxSize = R.Vector2.new(math.huge, math.huge), Color = R.ColorSequence.new(R.Color3.new(1, 1, 1)), Offset = R.Vector2.new(0, 0), CanvasPosition = R.Vector2.new(0, 0), PlaceholderText = "", ImageRectOffset = R.Vector2.new(0, 0), ImageRectSize = R.Vector2.new(0, 0), AnchorPoint = R.Vector2.new(0, 0), CornerRadius = R.UDim.new(0, 8) }
	local function node(real)
		local g = setmetatable({}, { __index = function(_, k)
			if k == "IsA" then return function(_, c) return real:IsA(c) end elseif k == "GetChildren" then return function() return real:GetChildren() end end
			local ok, v = pcall(function() return real[k] end)
			if ok and v ~= nil then return v end
			if NONE[k] == nil then error("no value for " .. real.ClassName .. "." .. k) end
			return NONE[k]
		end })
		local n = { c = g.ClassName, n = g.Name }
		if g:IsA("GuiObject") then
			n.z, n.p, n.a, n.bg, n.bt, n.v, n.zi, n.lo, n.rot, n.clip, n.auto = u2(g.Size), u2(g.Position), { g.AnchorPoint.X, g.AnchorPoint.Y }, c3(g.BackgroundColor3), g.BackgroundTransparency, g.Visible, g.ZIndex, g.LayoutOrder, g.Rotation, g.ClipsDescendants, g.AutomaticSize.Name
			if g:IsA("TextLabel") or g:IsA("TextButton") or g:IsA("TextBox") then
				n.text, n.ink, n.tt, n.ts, n.scaled, n.wrap, n.xa, n.ya, n.font, n.style, n.weight, n.rich, n.trunc = g.Text, c3(g.TextColor3), g.TextTransparency, g.TextSize, g.TextScaled, g.TextWrapped, g.TextXAlignment.Name, g.TextYAlignment.Name, g.FontFace.Family, g.FontFace.Style.Name, g.FontFace.Weight.Name, g.RichText, g.TextTruncate.Name
				n.stk = g.TextStrokeTransparency
				if g:IsA("TextBox") then n.text = if g.Text == "" then g.PlaceholderText else g.Text end
			end
			if g:IsA("ImageLabel") or g:IsA("ImageButton") then
				n.it, n.ic, n.st = g.ImageTransparency, c3(g.ImageColor3), g.ScaleType.Name
				local im = Fake.contentOf(g.ImageContent)
				if im then
					if not im.id then
						table.insert(Fake.images, im)
						im.id = #Fake.images
						fs.writeFile(file .. ".i" .. im.id, buffer.tostring(im.px))
						out["img" .. im.id] = { im.w, im.h }
					end
					n.im = { im.id, g.ImageRectOffset.X, g.ImageRectOffset.Y, g.ImageRectSize.X, g.ImageRectSize.Y }
				end
			end
			if g.ClassName == "ScrollingFrame" then
				n.canvas, n.scroll, n.acs, n.sd = u2(g.CanvasSize), { g.CanvasPosition.X, g.CanvasPosition.Y }, g.AutomaticCanvasSize.Name, g.ScrollingDirection.Name
			end
		elseif g.ClassName == "UIListLayout" then
			n.dir, n.pad, n.h, n.vv, n.wraps, n.flex = g.FillDirection.Name, u1(g.Padding), g.HorizontalAlignment.Name, g.VerticalAlignment.Name, g.Wraps, g.HorizontalFlex.Name
		elseif g.ClassName == "UIGridLayout" then
			n.cell, n.gap, n.h, n.dir = u2(g.CellSize), u2(g.CellPadding), g.HorizontalAlignment.Name, g.FillDirection.Name
		elseif g.ClassName == "UIPadding" then
			n.pads = { u1(g.PaddingTop), u1(g.PaddingRight), u1(g.PaddingBottom), u1(g.PaddingLeft) }
		elseif g.ClassName == "UICorner" then
			n.r = u1(g.CornerRadius)
		elseif g.ClassName == "UIStroke" then
			n.k, n.w, n.t, n.mode = c3(g.Color), g.Thickness, if g.Enabled then g.Transparency else 1, g.ApplyStrokeMode.Name
		elseif g.ClassName == "UIGradient" then
			n.rot, n.off, n.cs, n.tr = g.Rotation, { g.Offset.X, g.Offset.Y }, {}, {}
			for _, k in g.Color.Keypoints do table.insert(n.cs, { k.Time, c3(k.Value) }) end
			for _, k in g.Transparency.Keypoints do table.insert(n.tr, { k.Time, k.Value }) end
		elseif g.ClassName == "UIScale" then
			n.scale = g.Scale
		elseif g.ClassName == "UIAspectRatioConstraint" then
			n.ratio, n.axis = g.AspectRatio, g.DominantAxis.Name
		elseif g.ClassName == "UISizeConstraint" then
			n.max, n.min = { g.MaxSize.X, g.MaxSize.Y }, { g.MinSize.X, g.MinSize.Y }
			for _, t in { n.max, n.min } do for i = 1, 2 do if t[i] == math.huge then t[i] = 99999 end end end
		elseif g.ClassName == "UITextSizeConstraint" then
			n.tmax, n.tmin = g.MaxTextSize, g.MinTextSize
		elseif g.ClassName == "Path2D" then
			n.k, n.w, n.t, n.closed, n.v, n.zi, n.pts = c3(g.Color3), g.Thickness, g.Transparency, g.Closed, g.Visible, g.ZIndex, {}
			for _, p in kept(real, "pts") or {} do
				local a, l, r = p.Position, p.LeftTangent, p.RightTangent
				table.insert(n.pts, { a.X.Scale, a.X.Offset, a.Y.Scale, a.Y.Offset, l.X.Scale, l.X.Offset, l.Y.Scale, l.Y.Offset, r.X.Scale, r.X.Offset, r.Y.Scale, r.Y.Offset })
			end
		elseif g.ClassName == "UIFlexItem" then
			n.fm, n.grow = g.FlexMode.Name, g.GrowRatio
		elseif g.ClassName == "ScreenGui" then
			n.on, n.order, n.inset = g.Enabled, g.DisplayOrder, not g.IgnoreGuiInset
		end
		local kids = {}
		for _, k in g:GetChildren() do
			if k:IsA("GuiObject") or k:IsA("UIBase") or k.ClassName == "Path2D" then
				table.insert(kids, node(k))
			end
		end
		if #kids > 0 then n.kids = kids end
		return n
	end
	for _, s in gui:GetChildren() do
		if s.ClassName == "ScreenGui" and s.Enabled then
			table.insert(out.gui, node(s))
		end
	end
	fs.writeFile(file, serde.encode("json", out))
	return #out.parts
end

Fake.task, Fake.R, Fake.env, Fake.service, Fake.idOf = task_, R, env, service, idOf
return Fake
