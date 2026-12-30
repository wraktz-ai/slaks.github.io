-- Builds one course with a car on it and writes down what is there: lune run scene <root> <out.json> <track> <cars> <fraction of the lap> [cam: x,y,z,look] [quality json]
local process, serde = require("@lune/process"), require("@lune/serde")
local F = require("./fake")
local a = process.args
F.fast, F.nomesh = false, process.env.NOMESH ~= nil
F.install(a[1])
F.join(F.me, 1)
F.as("server", function()
	local Net, Files = F.require(F.shared.Net), F.require(F.server.CarFiles)
	Net.CarFile.OnServerInvoke = function(_, name)
		return Files.get(name)
	end
end)
local done, t0 = false, os.clock()
local R = F.R
F.as("client", function()
	local Track, World, CarView, Career, P = F.require(F.shared.Track), F.require(F.client.World), F.require(F.client.CarView), F.require(F.shared.Career), F.require(F.shared.Physics)
	local w, track
	if a[3] ~= "none" then
		track = Track.new(Track.byId[a[3]])
		w = World.make(track, if a[7] then serde.decode("json", a[7]) else {}, nil)
		print(string.format("%s: built in %.1f s, %d instances, %d jobs, %d bad", a[3], os.clock() - t0, #w.folder:GetDescendants(), w.jobs.all, w.jobs.bad))
	else
		F.require(F.client.World).light(F.require(F.client.World).ENVS[process.env.LIGHT or "park"])
	end
	local S = 3.5
	local base
	for i, id in string.split(a[4], ",") do
		local id2, lod, look = table.unpack(string.split(id, ":"))
		local def = P.CAR[id2]
		local s = Career.stockSetup(def)
		if look == "kit" then
			s.kit = { front = "split", sides = "skirt", rear = "race", hood = "scoop", wide = "bolt", wing = "gt", roof = "paint" }
			s.rim = { style = "m:rx7", color = "#d0a040" }
			s.stance = { height = 0.05, camber = 4, offset = 0.02 }
			s.glow = "#39d5ff"
		elseif look and look ~= "" then
			s.livery.design = look
		end
		local v = CarView.new(def, s, { lod = lod or "hi", lamps = true, parent = workspace or F.service("Workspace") })
		v.model.Parent = F.service("Workspace")
		local cf
		if track then
			local q = track:fill({}, math.floor(track.n * tonumber(a[5])) - (i - 1) * 4)
			local lat = if i % 2 == 0 then 2.2 else -1.6
			cf = R.CFrame.new((q.x + q.tz * lat) * S, q.y * S, (q.z - q.tx * lat) * S) * R.CFrame.Angles(0, math.atan2(q.tx, q.tz) + math.pi, 0)
		else
			cf = R.CFrame.new((i - 1) % 4 * 11, 0, (i - 1) // 4 * 22) * R.CFrame.Angles(0, tonumber(a[5]) or 0, 0)
		end
		base = base or cf
		v:pose(cf, 0.3, 0.4, 0.7, 0, 0, 0)
		v:lights(w ~= nil and w.night == true, look == "brake", false)
	end
	local c = string.split(a[6] or "0,2.2,6.5,0.6", ",")
	local n = {}
	for i, x in c do n[i] = tonumber(x) end
	local cam = F.service("Workspace").CurrentCamera
	local eye = base * R.CFrame.new(n[1] * S, n[2] * S, n[3] * S)
	cam.CFrame = R.CFrame.lookAt(eye.Position, (base * R.CFrame.new((n[5] or 0) * S, n[4] * S, (n[6] or -1) * S)).Position)
	cam.FieldOfView = n[7] or 60
	if w then w:update(1, cam.CFrame.Position) end
	done = true
end)
for _ = 1, 20000 do
	if done or #F.errors > 0 then break end
	F.step(1)
end
for i, e in F.errors do if i < 6 then print("ERROR", e:sub(1, 700)) end end
for i, e in F.warnings do if i < 8 then print("WARN", e:sub(1, 300)) end end
print("parts", F.snapshot(a[2]), string.format("total %.1f s", os.clock() - t0))
