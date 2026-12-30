local fs, serde, process = require("@lune/fs"), require("@lune/serde"), require("@lune/process")
local Load = require("./load")
local S = Load.root(process.args[2])
local P, T, A, C, D, Sc = Load.require(S.Physics), Load.require(S.Track), Load.require(S.Ai), Load.require(S.Career), Load.require(S.Drag), Load.require(S.Score)
local ref, bad, n, worst = serde.decode("json", fs.readFile(process.args[1])), 0, 0, 0
local function same(a, b, tag)
	n += 1
	if b == serde.decode("json", "null") then b = nil end
	local ok
	if type(a) == "number" and type(b) == "number" then local e = math.abs(a - b) / math.max(1, math.abs(b)) worst = math.max(worst, e) ok = e < 1e-9 else ok = a == b end
	if not ok then bad += 1 if bad < 25 then print("DIFF", tag, a, b) end end
end
local function kit(s)
	local o = { s.kit.front, s.kit.sides, s.kit.rear, s.kit.hood, s.kit.wide, s.kit.wing, s.rim.style, s.rim.color, s.livery.design, s.livery.finish, s.livery.plate, table.concat(s.livery.colors, ","), s.smoke }
	for _, k in { "engine", "turbo", "ecu", "gearbox", "weight", "tyres", "susp", "brakes", "diff", "angle" } do table.insert(o, s.parts[k] or 0) end
	table.insert(o, s.stance.height) table.insert(o, s.stance.camber) table.insert(o, s.stance.offset)
	return o
end
for i, r in ref.events do
	local e = C.EVENTS[i]
	local c = C.eventCfg(e, 2)
	same(e.id, r.id, "id") same(#(c.rivals or {}), #r.rivals, r.id .. " rivals")
	for j, x in r.rivals do local v = c.rivals[j] same(v.name, x[1], r.id .. " name") same(v.id, x[2], r.id .. " car") same(v.skill, x[3], r.id .. " skill") for k, z in kit(v.setup) do same(z, x[k + 3], `{r.id} rival {j} item {k}`) end end
	if type(r.goals) == "table" then for j, g in r.goals do same(c.goals[j], g, r.id .. " goal") end end
	same(c.par, r.par, r.id .. " par") same(c.pace, r.pace, r.id .. " pace") same(c.band, r.band, r.id .. " band") same(c.laps, r.laps, r.id .. " laps")
	for j, v in { C.payout(e, 0, 0), C.payout(e, 1, 0), C.payout(e, 3, 0), C.payout(e, 3, 3), C.payout(e, 2, 1) } do same(v, r.pay[j], r.id .. " pay" .. j) end
	same(C.isOpen(e, { lot1 = 3, lot2 = 1, drag1 = 2 }), r.open, r.id .. " open") local a = C.after(e) same(a and a.id, r.next, r.id .. " next")
end
for i, r in ref.drag do
	local d = P.CARS[i]
	local x, a, b = P.derive(d, {}), D.run(d, {}, 402.34), D.run(d, { parts = { engine = 3, nitro = 2, tyres = 3 } }, 804.67, { lq = 0.12, warm = 0.4 })
	local L = { D.launchPoint(x) }
	for _, v in D.shiftPoints(x) do table.insert(L, v) end
	for _, v in { a.et, a.v, a.at[1], a.at[3], b.et, b.v } do table.insert(L, v) end
	for j, v in L do same(v, r[j], d.id .. " drag " .. j) end
end
for i, id in { "park", "minami", "harbor" } do
	local t, c = T.new(T.byId[id]), P.Car.new(P.CAR.supra, { parts = { angle = 3, engine = 3, diff = 2 } }, true)
	local b, G, dl, s, q, ev = A.DriftBot.new(c, t), Sc.Drift.new(t), A.driftLine(t), t:fill({}, 0), {}, {}
	local J, K, DT = Sc.Judge.new(t, dl, "lead"), Sc.Judge.new(t, dl, "chase", 0.9), P.DT
	c:reset(s.x, s.z, math.atan2(s.tx, s.tz), 0)
	for _ = 1, 8400 do
		b:think(DT) t:locate(c.x, c.z, q) c:walls(q)
		local over = math.abs(q.lat) - q.hw - 0.9
		c.off = over > 0 and t.def.off < 0.9 c.surf = t.grip * (if over > 0 then t.def.off else 1) c.slope = q.slope * math.cos(c.psi - math.atan2(q.tx, q.tz)) c.guide = A.guideFor(t, dl, c, q)
		c:step(DT) G:update(DT, c, q, c.hit)
		local me = { v = c:speed(), beta = c.beta, x = c.x, z = c.z }
		J:update(DT, me, q, c, c.hit, c.off) K:update(DT, me, q, { x = c.x + 6, z = c.z, beta = 0.4 }, c.hit, c.off)
		for _, e in G.ev do ev[e.type] = (ev[e.type] or 0) + 1 end
		table.clear(G.ev) c.hit = 0
	end
	local m, keys = {}, {}
	for k = 1, #t.corners do table.insert(m, G.mark[k] or "") end
	for k in ev do table.insert(keys, k) end
	table.sort(keys)
	for k, v in keys do keys[k] = `["{v}",{ev[v]}]` end
	for j, v in { G:finish(), G.best, G.clips, G.top, G.long, J:score(), K:score(), table.concat(m), "[" .. table.concat(keys, ",") .. "]" } do same(v, ref.score[i][j], id .. " score " .. j) end
	print(id, "drift score", ref.score[i][1], "lead mark", ref.score[i][6], "corners", ref.score[i][8])
end
print(`{n} values compared, {bad} differ, worst number {string.format("%.1e", worst)}`)
