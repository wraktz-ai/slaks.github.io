--!nonstrict
--!native
-- The tuner: finds the set-up that suits a car best for drifting, racing or the drag strip, and what is worth buying next.
-- Most sliders have one right answer for a job, worked out beforehand with many test drivers. The gearing, and everything on the strip,
-- depends on the car, so the tuner drives it: whole laps and runs in the real simulation. o.rest is called often, so the game keeps moving.
local Util = require(script.Parent.Util)
local Physics = require(script.Parent.Physics)
local Track = require(script.Parent.Track)
local Ai = require(script.Parent.Ai)
local Score = require(script.Parent.Score)
local Drag = require(script.Parent.Drag)
local clamp = Util.clamp
local PARTS, ENGINES, G, DT = Physics.PARTS, Physics.ENGINES, Physics.G, Physics.DT
local floor, max, min, abs, cos, atan2, exp, deg = math.floor, math.max, math.min, math.abs, math.cos, math.atan2, math.exp, math.deg

local Tuner = { LOW = 0.07 }
local ORDER = require(script.Parent.Data.Engines).PART_ORDER
local GOAL = { race = "race", time = "race", drag = "drag", drift = "drift", tandem = "drift" }
-- What a kind of event asks of a car. Free runs and meets ask nothing.
function Tuner.goalOf(mode: string): string?
	return GOAL[mode]
end
function Tuner.standard(s)
	local o = table.clone(s)
	o.tune = Physics.defaultTune()
	return o
end
local made = {}
local function courses()
	if not made[1] then
		made = { Track.new(Track.byId.minami), Track.new(Track.byId.neon) }
	end
	return made
end
local function with(t, x)
	local o = table.clone(t)
	for k, v in x do
		o[k] = v
	end
	return o
end
local function sum(a): number
	local s = 0
	for _, v in a do
		s += v
	end
	return s
end

-- The best of the parts you own. Grippy tyres hold a slide back, and an angle kit only slows a racing car down.
function Tuner.fitted(s, goal: string)
	local out = {}
	for _, k in ORDER do
		local v = max(((s.own or {}).parts or {})[k] or 0, (s.parts or {})[k] or 0)
		out[k] = if goal == "race" and k == "angle" then 0 elseif goal == "drift" and k == "tyres" then min(1, v) else v
	end
	return out
end
-- help: how much the driving aid does. Without it a calmer car is the quicker one.
function Tuner.sliders(def, s, goal: string, help_: number?)
	local help, t = help_ or 1, with(Physics.defaultTune(), s.tune or {})
	local boost = if ((s.parts or {}).turbo or 0) > 0 or ENGINES[s.swap or def.spec.engine].turbo > 0 then 1 else t.boost
	if goal == "race" then
		return { gear = 0, bal = -1, bias = 1, steer = if help < 1 then 0 else 1, boost = boost }
	elseif goal == "drift" then
		return { gear = 0, bal = if help < 1 then 0.5 else 1, bias = 0, steer = 0.5, boost = boost }
	end
	return with(t, { gear = 0, bal = if def.spec.drive == "RWD" then -1 else 1, boost = boost })
end

-- One lap in a slide, driven with the game's own controls. Returns the points for angle, speed and corners before the chain multiplies them.
local function slideLap(def, s, T, pace: number, rest): number
	local c = Physics.Car.new(def, s, true)
	local b, q, P = Ai.DriftBot.new(c, T, { ay = pace }), {}, Score.Drift.new(T)
	local p = T:fill({}, (-floor(16 / T.step + 0.5)) % T.n)
	c:reset(p.x, p.z, atan2(p.tx, p.tz))
	T:locate(p.x, p.z, q, true)
	local ls, lap, t, n, pts = q.s, -1, 0, 0, 0
	while t < 200 and lap < 1 do
		b:think(DT)
		T:locate(c.x, c.z, q)
		c:walls(q)
		local over, was = abs(q.lat) - q.hw - 0.9, P.run
		c.off = over > 0 and T.def.off < 0.9
		c.surf = T.grip * (if over > 0 then T.def.off else 1)
		c.slope = q.slope * cos(c.psi - atan2(q.tx, q.tz))
		c.guide = Ai.guideFor(T, b.line, c, q)
		c:step(DT)
		P:update(DT, c, q, 0)
		table.clear(P.ev)
		if lap == 0 and P.run > was then
			pts += P.run - was
		end
		c.hit = 0
		t += DT
		if ls > T.len * 0.75 and q.s < T.len * 0.25 then
			lap += 1
		elseif ls < T.len * 0.25 and q.s > T.len * 0.75 then
			lap -= 1
		end
		ls = q.s
		n += 1
		if rest and n % 200 == 0 then
			rest()
		end
	end
	return pts
end

local TESTS = {}
function TESTS.race(def, was, now, o)
	local T, k, best = o.tracks or courses(), 0, nil
	local all = #T * 9
	local function lap(s)
		local out = {}
		for i, t in T do
			if o.say then
				o.say(min(1, k / all))
			end
			out[i] = Ai.refLap(def, s, t, o.rest)
			k += 1
		end
		return out
	end
	local w = lap(was)
	-- edge: how much quicker it has to be to be taken, in seconds
	local function go(x, edge: number?)
		if abs(x.gear or 0) > 1 then
			return
		end
		local from = if best then best.s else now
		local s = with(from, { tune = with(from.tune, x) })
		local t = lap(s)
		if not best or sum(t) < sum(best.t) - (edge or 0.004) then
			best = { t = t, s = s }
		end
	end
	-- A stable car is easier to drive fast than the test driver knows, so a livelier one has to win by a clear margin.
	go({ gear = 0 })
	if not o.quick and (o.help or 1) == 1 then
		go({ bal = -0.5 }, sum(best.t) * 0.004)
	end
	for _, g in if o.quick then { -0.5, 0.5 } else { -0.5, 0.5, -1, 1 } do
		go({ gear = g })
	end
	local c = best.s.tune.gear
	go({ gear = c - 0.25 })
	go({ gear = c + 0.25 })
	local rows = {}
	for i, t in T do
		rows[i] = { t.def.name, w[i], best.t[i] }
	end
	return best.s, rows
end
-- Slides never go the same way twice, so when the two are close more laps are driven before anything is said.
function TESTS.drift(def, was, now, o)
	local T, rows, k, laps = o.tracks or courses(), {}, 0, 0
	for i, t in T do
		rows[i] = { t.def.name, 0, 0 }
	end
	local A, B = { 6.5, 7.6, 9 }, { 7, 8.2, 6 }
	local all = #T * #A * 2
	local function go(P)
		for i, t in T do
			for _, p in P do
				for j, s in { was, now } do
					if o.say then
						o.say(if k < all then k / all * 0.7 else 0.7 + (k - all) / all * 0.3)
					end
					rows[i][j + 1] += slideLap(def, s, t, p, o.rest)
					k += 1
				end
			end
		end
		laps += #P
	end
	go(A)
	local a, b = 0, 0
	for _, r in rows do
		a += r[2]
		b += r[3]
	end
	if b < a * 1.03 then
		go(B)
	end
	for _, r in rows do
		r[2] /= laps
		r[3] /= laps
	end
	return now, rows
end
-- A clean run and a sloppy one count the same, so the answer also holds for a late shift.
function TESTS.drag(def, was, now, o)
	local D, k = o.dist or 402.34, 0
	local function time_(s): number
		local t = Drag.run(def, s, D).et + Drag.run(def, s, D, { lq = -0.05, miss = function()
			return 0.04
		end }).et
		if o.rest then
			o.rest()
		end
		return t
	end
	local b = now
	local bt = time_(b)
	local function go(x)
		local s = with(b, { tune = with(b.tune, x) })
		k += 1
		if o.say then
			o.say(min(1, k / 30))
		end
		local t = time_(s)
		if t < bt - 5e-4 then
			b, bt = s, t
		end
	end
	local function near(key: string, step: number, n: number)
		local c = b.tune[key]
		for i = -n, n do
			local v = floor((c + i * step) * 100 + 0.5) / 100
			if i ~= 0 and v >= -1 and v <= 1 then
				go({ [key] = v })
			end
		end
	end
	for _, v in { -1, -0.75, -0.5, -0.25, 0.25, 0.5, 0.75, 1 } do
		go({ gear = v })
	end
	for _, v in { -1, -0.5, 0, 0.5, 1 } do
		go({ bal = v })
	end
	if not o.quick then
		near("gear", 0.1, 4)
		near("gear", 0.05, 1)
		near("bal", 0.25, 2)
	end
	if bt >= time_(was) - 5e-4 then
		b = was
	end
	local rows = {}
	for _, d in Drag.DIST do
		if not o.dist or d[1] == D then
			table.insert(rows, { d[2], Drag.run(def, was, d[1]).et, Drag.run(def, b, d[1]).et })
		end
	end
	return b, rows
end

-- The best set-up of a car for a job, made of what its owner has. own is never changed.
-- Returns { tune, parts, stance, rows = { { what, before, after } }, gain, same = nothing beats what is there }.
function Tuner.best(def, own, goal: string, o_)
	local o = o_ or {}
	local base = with(own, { parts = Tuner.fitted(own, goal), stance = if o.stance then with(own.stance, { height = Tuner.LOW, camber = if goal == "drift" then own.stance.camber else 2 }) else own.stance })
	local now = with(base, { tune = Tuner.sliders(def, base, goal, o.help) })
	if o.quick and goal == "drift" then
		return { goal = goal, tune = now.tune, parts = now.parts, stance = now.stance, rows = {}, gain = 0, same = false }
	end
	local s, rows = TESTS[goal](def, own, now, o)
	local a, b = 0, 0
	for _, r in rows do
		a += r[2]
		b += r[3]
	end
	local main = rows[min(2, #rows)]
	local gain = if goal == "drift" then b / max(1, a) - 1 elseif goal == "drag" then main[2] - main[3] else (a - b) / #rows
	-- Half a per cent, or a two-hundredth of a second, is not worth touching the car for.
	if gain < 0.005 then
		for _, r in rows do
			r[3] = r[2]
		end
		return { goal = goal, tune = own.tune, parts = own.parts, stance = own.stance, rows = rows, gain = 0, same = true }
	end
	return { goal = goal, tune = s.tune, parts = s.parts, stance = s.stance, rows = rows, gain = gain, same = false }
end

-- ---------- what to buy ----------
-- A lap worked out from speed limits alone: it ranks parts nearly like the real simulation in a fraction of the time.
local function paperLap(def, s, T): number
	local d = Physics.derive(def, s)
	local mu, pw = d.mu * T.grip, (d.hp + d.nosHp * (2.6 + d.nitro) / 90) * 745.7 * 0.73
	local gear = d.kg * 215 / pw
	local pull, hook = pw * gear / (gear + d.shift), mu * G * (if d.awdF == 1 then 0.46 elseif d.awdF > 0 then 0.825 else 0.503)
	local v = T:speedProfile(Ai.lineFor(T).k, { ay = mu * G * 1.058, brake = G * min(mu * 0.505, d.brake * 0.5), top = d.top, acc = function(v)
		return min(hook, max(0.3, (pull / max(v, 6) - d.drag * v * v * 2.33) / d.kg))
	end })
	local t = 0
	for i = 0, T.n - 1 do
		t += T.step / buffer.readf32(v, i * 4)
	end
	return t
end
local WORTH = {
	drift = { function(def, s): number
		local d = Physics.derive(def, s)
		return 0.6 * deg(d.lock) + 94 * (1 - exp(-(d.hp / d.kg - 0.1) / 0.06)) + 1.6 * d.diff
	end, 0.5 },
	race = { function(def, s): number
		local C = courses()
		return -(paperLap(def, s, C[1]) + paperLap(def, s, C[2])) / 2
	end, 0.02 },
	drag = { function(def, s): number
		return -Drag.run(def, s, 402.34, { dt = 1 / 60 }).et
	end, 0.008 },
} :: any
local SKIP = { race = { angle = true, diff = true }, drift = { nitro = true, tyres = true, gearbox = true, susp = true, brakes = true }, drag = { angle = true, diff = true, brakes = true } }
-- Spends a budget where it helps the job most. cost(k, lv): what it takes to get from what you own to that level.
-- Returns { list = { { k, lv, cost, gain } }, total, next = the best single step that is still too dear }.
function Tuner.shopping(def, own, goal: string, cash: number, cost: (string, number) -> number, rest)
	local mark, least, base, keys, seen = WORTH[goal][1], WORTH[goal][2], Tuner.fitted(own, goal), {}, {}
	for _, k in ORDER do
		if base[k] < #PARTS[k].lv - 1 and not SKIP[goal][k] then
			table.insert(keys, k)
		end
	end
	local function worth(p): number
		local id = ""
		for _, k in keys do
			id ..= p[k]
		end
		if not seen[id] then
			local x = with(own, { parts = p })
			x.tune = Tuner.sliders(def, x, goal)
			seen[id] = mark(def, x)
			if rest then
				rest()
			end
		end
		return seen[id]
	end
	local function price(p): number
		local s = 0
		for _, k in keys do
			if p[k] > base[k] then
				s += cost(k, p[k])
			end
		end
		return s
	end
	local p = table.clone(base)
	while true do
		local c0, w, best = price(p), worth(p), nil
		for _, k in keys do
			for n = 1, #PARTS[k].lv - 1 - p[k] do
				local q = with(p, { [k] = p[k] + n })
				local c = price(q)
				if c > cash then
					break
				end
				local g = worth(q) - w
				local r = g / max(c - c0, 0.01)
				if g >= least * n and (not best or r > best.r) then
					best = { q = q, r = r }
				end
			end
		end
		if not best then
			break
		end
		p = best.q
	end
	local w, list = worth(p), {}
	for _, k in keys do
		if p[k] > base[k] then
			table.insert(list, { k = k, lv = p[k], cost = cost(k, p[k]), gain = w - worth(with(p, { [k] = base[k] })) })
		end
	end
	table.sort(list, function(a, b)
		return a.gain > b.gain
	end)
	local nextUp = nil
	for _, k in keys do
		if p[k] < #PARTS[k].lv - 1 then
			local q = with(p, { [k] = p[k] + 1 })
			local c, g = price(q) - price(p), worth(q) - w
			if g >= least and (not nextUp or g / max(c, 0.01) > nextUp.gain / max(nextUp.cost, 0.01)) then
				nextUp = { k = k, lv = q[k], cost = c, gain = g }
			end
		end
	end
	return { list = list, total = price(p), parts = p, next = nextUp }
end
Tuner.clamp = clamp

return Tuner
