-- Same tracks, lines and drivers in Luau: lune run course <file.json> <shared>
local fs, serde, process = require("@lune/fs"), require("@lune/serde"), require("@lune/process")
local Load = require("./load")
local S = Load.root(process.args[2])
local P, T, A = Load.require(S.Physics), Load.require(S.Track), Load.require(S.Ai)
local ref = serde.decode("json", fs.readFile(process.args[1]))
local W = {}
local function near(group, a, b, tag, scale)
	local e = math.abs(a - b) / math.max(scale or 1, math.abs(b))
	if a ~= a then e = 1e9 end
	if e > (W[group] and W[group][1] or -1) then W[group] = { e, tag } end
end
local get, DT = buffer.readf32, P.DT
for _, o in ref do
	local def, tag, t0 = T.byId[o.id], o.id .. (if o.rev then " reversed" else ""), os.clock()
	local t = T.new(def, o.rev)
	near("size", t.n, o.n, tag) near("size", t.len, o.len, tag) near("size", #t.corners, #o.corners, tag)
	for i, c in o.corners do for j, k in { "i0", "i1", "apex", "dir", "R", "turn", "len" } do near("corners", t.corners[i][k], c[j], tag .. k) end end
	for i, k in { "X", "Z", "Y", "TX", "TZ", "K", "SL", "WL", "WR" } do for j = 0, 39 do near("samples", get(t[k], math.floor(j * t.n / 40) * 4), o.arr[i][j + 1], tag .. k) end end
	local q, a = t:locate(t:val("X", 5) + 3, t:val("Z", 5) + 2, {}), t:at(77.7)
	for j, v in { q.i, q.fi, q.lat, q.s, q.x, q.z, q.y, q.k, a.x, a.z, a.tx, a.tz, a.slope } do near("place", v, o.q[j], tag .. j) end
	if o.line then
		local L, D = A.lineFor(t), A.driftLine(t)
		for i, b in { L.e, L.k, D.e, D.b, D.v } do for j = 0, 39 do near("lines", get(b, math.floor(j * t.n / 40) * 4), o.line[i][j + 1], tag .. i) end end
		local t1 = os.clock()
		near("laps", A.refLap(P.CAR.ae86, {}, t), o.lap[1], tag) near("laps", A.refLap(P.CAR.huracan, { parts = { tyres = 3, engine = 2 } }, t), o.lap[2], tag)
		local c = P.Car.new(P.CAR.s15, { parts = { angle = 3, engine = 2 } }, true)
		local b, s, q2, n = A.DriftBot.new(c, t), t:fill({}, 0), {}, 0
		c:reset(s.x, s.z, math.atan2(s.tx, s.tz), 0)
		for i = 0, 2999 do
			b:think(DT)
			t:locate(c.x, c.z, q2)
			c:walls(q2)
			local over = math.abs(q2.lat) - q2.hw - 0.9
			c.off = over > 0 and def.off < 0.9
			c.surf = t.grip * (if over > 0 then def.off else 1)
			c.slope = q2.slope * math.cos(c.psi - math.atan2(q2.tx, q2.tz))
			c.guide = A.guideFor(t, D, c, q2)
			c:step(DT)
			c.hit = 0
			if i % 100 == 99 then n += 1 for j, k in { "x", "z", "psi", "vx", "vy" } do near("drift driver", c[k], o.bot[n][j], tag .. " t" .. (i + 1) / 120 .. k) end end
		end
		local x = P.Car.new(P.CAR.m3, {})
		local TT = A.Tandem.new(x, t, { skill = 0.6 })
		TT:place(3)
		n = 0
		for i = 0, 2399 do
			if i < 1200 then TT:lead(DT, true) else TT:chase(DT, { fi = (TT.fi + 6) % t.n, lat = 1, hw = t.w }, 15, 0.4, 9) end
			if i % 100 == 99 then n += 1 for j, k in { "x", "z", "psi", "vx", "vy", "delta", "rpm" } do near("tandem partner", x[k], o.tan[n][j], tag .. " t" .. (i + 1) / 120 .. k) end end
		end
		print(string.format("%-18s %4d samples, build %.0f ms, laps and drivers %.0f ms, lap %.2f s", tag, t.n, (t1 - t0) * 1000, (os.clock() - t1) * 1000, o.lap[1]))
	end
end
for k, v in W do print(string.format("%-15s worst difference %.1e  %s", k, v[1], v[2])) end
