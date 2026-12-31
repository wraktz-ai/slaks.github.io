-- Same drives in Luau, compared with the web game: lune run drive <file.json>
local fs, serde, process = require("@lune/fs"), require("@lune/serde"), require("@lune/process")
local Load = require("./load")
local S = Load.root(process.args[2])
local P, E = Load.require(S.Physics), Load.require(S.Data.Engines)
local ref = serde.decode("json", fs.readFile(process.args[1]))
local SET = { {}, { parts = { engine = 2, turbo = 1, tyres = 3, angle = 3, diff = 2, susp = 2, nitro = 2, gearbox = 2, brakes = 2, weight = 1, ecu = 1 }, tune = { gear = 0.3, bal = -0.4, bias = 0.2, steer = 0.8, boost = 0.9 }, kit = { wing = "gt", front = "split", wide = "wide" }, stance = { camber = 3, height = 0.03 } }, { swap = "2JZ", parts = { turbo = 3 }, kit = {}, tune = {} } }
local DRIVE = {
	function(u, t) u.steer, u.gas, u.brake, u.hand, u.nos = 0, 1, 0, 0, if t > 3 then 1 else 0 end,
	function(u, t) u.steer, u.gas, u.brake, u.hand, u.nos = math.sin(t * 1.3) * 0.7, 0.8, if t % 5 > 4.2 then 0.7 else 0, 0, 0 end,
	function(u, t) u.steer, u.gas, u.brake, u.hand, u.nos = if t < 2 then 0 elseif t < 6 then 0.9 else -0.8, 1, 0, if t > 2 and t < 2.4 then 1 else 0, 0 end,
	function(u, t) u.steer, u.gas, u.brake, u.hand, u.nos = 0.4, if t < 3 then 1 else 0, if t > 3 then 1 else 0, 0, 0 end,
}
local KEYS = { "x", "z", "psi", "vx", "vy", "r", "wf", "wr", "rpm", "gear", "delta", "roll", "pitch", "boost", "nos", "slipR" }
local worst, where, t0, steps = 0, "", os.clock(), 0
local function near(a, b, tag)
	local e = math.abs(a - b) / math.max(1, math.abs(b))
	if e > worst then worst, where = e, tag end
end
for _, o in ref.out do
	local c = P.Car.new(P.CAR[o.id], SET[o.s + 1], o.drift, if o.k == 3 then { assist = 0, tcs = false, abs = false } else nil)
	local n = 0
	for i = 0, 959 do
		DRIVE[o.k + 1](c.inp, i / 120)
		c.guide = if o.drift then 4 else nil
		c:step()
		if i % 60 == 59 then
			n += 1
			for j, k in KEYS do near(c[k], o.rows[n][j], `{o.id} s{o.s} k{o.k} t{(i + 1) / 120} {k}`) end
		end
	end
	steps += 960
end
local dt = os.clock() - t0
print(string.format("drives: worst difference %.2e at %s; %d steps, %.1f us each", worst, where, steps, dt / steps * 1e6))
worst = 0
for i, h in ref.hits do
	local k = i - 1
	local a, b = P.Car.new(P.CARS[i], {}), P.Car.new(P.CARS[i + 9], {})
	a:reset(0, 0, 0.1 * k, 20)
	b:reset(0.5 + k * 0.1, 3.2, 1 + k * 0.4, 8)
	local h1 = P.collide(a, b)
	local w = P.hitBlock(a, P.block(1, 2, 0.4 * k, 2, 1))
	local q = { lat = 5.2, tx = 0.6, tz = 0.8, k = 0.01, wl = 5.6, wr = 7 }
	a:walls(q)
	for j, v in { h1, w, a.x, a.z, a.vx, a.vy, a.r, b.x, b.z, b.vx, b.vy, b.r, a.hit, q.lat } do near(v, h[j], `hit {i} {j}`) end
end
print(string.format("contacts: worst difference %.2e %s", worst, where))
worst = 0
for i, d in P.CARS do
	local s = P.stats(d, SET[2])
	local r = { s.power, s.weight, s.top, s.zero, s.grip, s.lock, s.rating, s.brake, s.nm, s.drift }
	for _, k in E.PART_ORDER do table.insert(r, P.partPrice(d, k, 2)) end
	for j, v in r do near(v, ref.st[i][j], `{d.id} stat {j}`) end
end
print(string.format("figures and prices: worst difference %.2e %s", worst, where))
