--!nonstrict
-- The career ladder, rival drivers and what each event pays.
local Util = require(script.Parent.Util)
local Physics = require(script.Parent.Physics)
local S = require(script.Parent.Data.Series)
local Looks = require(script.Parent.Data.Looks)
local clamp, lerp, rng = Util.clamp, Util.lerp, Util.rng
local floor, max, min = math.floor, math.max, math.min
local CAR, CARS, rating = Physics.CAR, Physics.CARS, Physics.rating

local Career = { SERIES = S.SERIES, KINDS = S.KINDS, EVENTS = {}, EVENT = {}, MAIN = {} }
for si, s in S.SERIES do
	for i, e in s.ev do
		local ev = table.clone(e)
		ev.id, ev.series, ev.si, ev.i, ev.track, ev.rev = s.id .. i, s, si, i, e.track or s.track, e.rev ~= nil
		table.insert(Career.EVENTS, ev)
		ev.no = #Career.EVENTS
		Career.EVENT[ev.id] = ev
		if not s.side then
			table.insert(Career.MAIN, ev)
		end
	end
end

function Career.stockSetup(def)
	local lv = def.livery or {}
	return {
		id = def.id, parts = {}, swap = nil,
		kit = { front = "stock", sides = "stock", rear = "stock", hood = "stock", wide = "stock", wing = def.wing or "none", roof = "paint" },
		rim = { style = "stock", color = def.rimColor or "#c4c7cc" }, caliper = def.caliper or "#c8102e",
		stance = { height = 0, camber = 1, offset = 0 }, tint = 0.55, lamp = "#fff4dc", smoke = "#ffffff", glow = nil,
		livery = { design = lv.design or "none", colors = Util.copy(lv.colors or { def.color, "#111214", "#ffffff", "#ffd400" }), finish = lv.finish or "gloss", plate = lv.plate or "FL 86", num = nil },
		tune = Physics.defaultTune(), own = { items = {}, parts = {}, swaps = {} },
	}
end

-- The events that follow each other: the whole career, or one side ladder.
local function chain(e)
	if not e.series.side then
		return Career.MAIN
	end
	local out = {}
	for _, x in Career.EVENTS do
		if x.si == e.si then
			table.insert(out, x)
		end
	end
	return out
end
function Career.after(e)
	local c = chain(e)
	return c[table.find(c, e) + 1]
end
-- An event opens once the one before it has a star.
function Career.isOpen(e, stars, all: boolean?): boolean
	if all then
		return true
	end
	local c = chain(e)
	local k = table.find(c, e)
	return k == 1 or (stars[c[k - 1].id] or 0) > 0
end
function Career.next(stars, list)
	local L = list or Career.MAIN
	for _, e in L do
		if (stars[e.id] or 0) == 0 then
			return e
		end
	end
	return L[#L]
end
local SHARE = { [0] = 0, 0.5, 0.75, 1 }
function Career.payout(e, got: number, had: number): number
	local first = max(0, SHARE[got] - SHARE[had]) * e.pay
	return floor((first + (if got > 0 then SHARE[got] * e.pay * (if had > 0 then 0.35 else 0) else e.pay * 0.12)) / 50 + 0.5) * 50
end

-- Points for one, two and three stars, and how many laps a drift event runs.
function Career.driftLaps(id: string): number
	return S.DLAPS[id] or 1
end
function Career.driftGoals(id: string, laps: number, k: number?): { number }
	local out = {}
	for i, g in S.GOALS[id] do
		out[i] = floor(g * laps * (k or 1) * 2 + 0.5) * 500
	end
	return out
end

-- What a well driven car of a given rating needs for the quarter mile, and how other distances compare.
function Career.parTime(r: number, d_: number?): number
	local P, d, k = S.PAR, d_ or 402.34, 2
	while k < #P and P[k][1] < r do
		k += 1
	end
	local a, b = P[k - 1], P[k]
	return lerp(a[2], b[2], clamp((r - a[1]) / (b[1] - a[1]), 0, 1.4)) * (if d < 300 then 0.655 elseif d > 500 then 1.55 else 1)
end

-- Builds a rival's car up to a target rating, then dresses it.
local KEYS = { "engine", "turbo", "ecu", "gearbox", "weight", "tyres", "susp", "brakes", "diff" }
local RIMSET = { "stock", "stock", "m:ae86", "m:s15", "m:r34", "m:rx7", "m:supra", "m:m3", "m:c8", "m:gt3", "m:hellcat", "m:f40", "m:huracan", "m:p720", "m:mx5", "m:e30", "m:s30", "m:nsx", "m:delta", "m:gt3rs" }
local SPONSORS = 10
function Career.rivalSetup(def, target: number, seed: number, look)
	local r, s, L = rng(seed * 7919 + #def.id * 31 + 11), Career.stockSetup(def), look or {}
	local function pick(a)
		return a[floor(r() * #a) + 1]
	end
	s.parts = { angle = 2, diff = 1 }
	local g = 0
	while g < 90 and rating(def, s) < target do
		local k = pick(KEYS)
		if (s.parts[k] or 0) < #Physics.PARTS[k].lv - 1 then
			s.parts[k] = (s.parts[k] or 0) + 1
		end
		g += 1
	end
	local tier = clamp((target - 260) / 500, 0, 1)
	s.livery.design = L.design or pick(Looks.DESIGN_ORDER)
	s.livery.colors = L.colors or pick(S.PAINT)
	if L.finish then
		s.livery.finish = L.finish
	else
		local fin, n = { "gloss", "gloss", "metallic", "pearl", "matte" }, 2 + floor(tier * 3 + 0.5)
		s.livery.finish = fin[floor(r() * n) + 1]
	end
	s.livery.plate = floor(10 + r() * 89) .. "-" .. floor(100 + r() * 899)
	if r() < 0.8 then
		s.livery.spon = { floor(r() * SPONSORS) + 1, floor(r() * SPONSORS) + 1 }
	end
	if r() < 0.6 then
		s.livery.num = tostring(floor(1 + r() * 98))
	end
	local function kit(k: string, chance: number, list, stock)
		if L[k] then
			return L[k]
		end
		return if r() < chance then pick(list) else stock
	end
	s.kit.front = kit("front", 0.3 + tier * 0.5, { "lip", "split" }, "stock")
	s.kit.sides = kit("sides", 0.3 + tier * 0.5, { "skirt", "blade" }, "stock")
	s.kit.rear = kit("rear", tier, { "diff", "race" }, "stock")
	s.kit.hood = kit("hood", tier * 0.7, { "vent", "carbon" }, "stock")
	s.kit.wide = kit("wide", tier * 0.5, { "wide", "bolt" }, "stock")
	s.kit.wing = kit("wing", 0.25 + tier * 0.6, { "duck", "street", "gt", "swan", "mega" }, s.kit.wing)
	s.rim = if L.rim then { style = L.rim[1], color = L.rim[2] } else { style = pick(RIMSET), color = pick({ "#d8dade", "#2a2c31", "#c9a24a", "#f2f2ee", "#5a5e66", "#e0102c" }) }
	s.stance = { height = 0.02 + r() * 0.035, camber = 1.5 + r() * 3.5, offset = r() * 0.03 }
	s.glow = L.glow
	s.smoke = pick({ "#ffffff", "#ffffff", "#ffffff", "#ffb6d0", "#a9d8ff", "#ffe08a" })
	return s
end

-- Picks cars whose stock rating sits just under the target.
local stock: { [string]: number } = {}
function Career.rivals(n: number, target: number, seed: number, skill: number)
	local r, all, pool, names, out = rng(seed * 131 + 7), {}, {}, table.clone(S.NAMES), {}
	for i, d in CARS do
		if d.lux then
			continue
		end
		stock[d.id] = stock[d.id] or rating(d, { parts = {}, tune = Physics.defaultTune() })
		table.insert(all, { d = d, k = stock[d.id], i = i })
	end
	table.sort(all, function(a, b)
		return if a.k == b.k then a.i < b.i else a.k > b.k
	end)
	for _, c in all do
		if c.k <= target + 12 and c.k > target - 260 and #pool < 10 then
			table.insert(pool, c)
		end
	end
	if #pool == 0 then
		pool = { all[#all - 1], all[#all] }
	end
	local left = table.clone(pool)
	for i = 1, n do
		if #left == 0 then
			left = table.clone(pool)
		end
		local c = if #left > 0 then table.remove(left, floor(r() * #left) + 1) else { d = CARS[1] }
		local name = table.remove(names, floor(r() * #names) + 1)
		table.insert(out, { name = name, id = c.d.id, setup = Career.rivalSetup(c.d, target * lerp(0.95, 1.02, r()), seed * 17 + i, nil), skill = clamp(skill + (r() - 0.5) * 0.1, 0.1, 1) })
	end
	return out
end
function Career.bossRival(e)
	local b = e.who or e.series.boss
	return { name = b.name, id = b.car, setup = Career.rivalSetup(CAR[b.car], e.r, 99, b.look), skill = e.skill or 0.8, boss = true, line = b.line }
end

-- Turns a career event into the settings for one outing. Every loss in a row makes it a little kinder.
function Career.eventCfg(e, lost: number?)
	local c: any = { mode = e.kind, track = e.track, rev = e.rev, event = e.id, seed = e.no, ease = min(5, lost or 0) }
	if e.kind == "race" then
		c.laps = e.laps
		c.rivals = Career.rivals(if e.boss then 0 else e.n, e.r, e.no, 0.34 + 0.075 * (e.si - 1))
		c.band = lerp(0.26, 0.16, (e.si - 1) / 7)
		c.pace = e.pace or e.series.pace - (if e.boss then 0.015 else 0)
		if e.boss then
			table.insert(c.rivals, Career.bossRival(e))
		end
	elseif e.kind == "time" then
		c.laps = e.laps
	elseif e.kind == "drift" then
		c.laps = Career.driftLaps(e.track)
		c.goals = Career.driftGoals(e.track, c.laps)
		c.goals[1] = floor(c.goals[1] * (1 - 0.1 * c.ease) / 500 + 0.5) * 500
	elseif e.kind == "tandem" then
		c.rivals = { Career.bossRival(e) }
	elseif e.kind == "drag" then
		c.dist, c.pro, c.boss = e.d, e.pro ~= nil, e.boss ~= nil
		c.par = Career.parTime(e.r, e.d) * lerp(1.045, 1.012, e.skill)
		local o = Career.bossRival(e)
		o.boss = e.boss ~= nil
		c.rivals = { o }
	end
	return c
end

-- Stars for a finished outing.
function Career.starsFor(r): number
	local c, n = r.cfg, 0
	if c.mode == "race" then
		return if #r.table == 2 then (if r.place == 1 then 3 else 0) else max(0, 4 - r.place)
	elseif c.mode == "drift" then
		for _, g in c.goals do
			n += if r.score >= g then 1 else 0
		end
	elseif c.mode == "tandem" then
		return if r.win then (if r.sumMe - r.sumOt > 12 * (#r.me / 2) then 3 else 2) else 0
	elseif c.mode == "drag" then
		if r.me.foul then
			return 0
		elseif not r.ot then
			for _, t in c.times do
				n += if r.me.et <= t then 1 else 0
			end
		else
			return if not r.win then 0 elseif c.boss or r.lengths >= 4 then 3 elseif r.lengths >= 2 then 2 else 1
		end
	elseif c.mode == "time" then
		for _, t in c.times do
			n += if r.best and r.best <= t then 1 else 0
		end
	end
	return n
end

return Career
