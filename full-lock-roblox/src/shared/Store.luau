--!nonstrict
-- The player's save and the rules of the garage: what everything costs, what may be fitted and what an outing pays.
-- The server keeps the real copy and is the only one to change money, cars and stars. The player's device follows its answers.
local Util = require(script.Parent.Util)
local Physics = require(script.Parent.Physics)
local Career = require(script.Parent.Career)
local Looks = require(script.Parent.Data.Looks)
local Courses = require(script.Parent.Data.Courses)
local clamp, copy = Util.clamp, Util.copy
local floor, max, min, abs, rad = math.floor, math.max, math.min, math.abs, math.rad
local CAR, PARTS, SWAPS = Physics.CAR, Physics.PARTS, Physics.SWAPS

local Store = { START = 5000, FIRST = "ae86", GLOW = 1200, CARBON = 1800 }

-- ---------- settings ----------
Store.OPT = {
	steer = "pads", flip = false, assist = 1, autogas = false, manual = false, autotune = false, unit = "kmh", cam = 0, master = 0.9, engine = 0.8, fx = 0.8, music = 0.5,
	quality = "auto", shake = true, buzz = true, size = 1, see = 0.5, sandbox = false,
}
local PICK = { steer = { "pads", "stick", "tilt" }, assist = { 0, 0.5, 1 }, unit = { "kmh", "mph" }, cam = { 0, 1, 2, 3 }, quality = { "auto", "low", "med", "high" } }
local RANGE = { master = { 0, 1 }, engine = { 0, 1 }, fx = { 0, 1 }, music = { 0, 1 }, size = { 0.7, 1.5 }, see = { 0.15, 1 } }
local function good(k: string, v): boolean
	local d = Store.OPT[k]
	if d == nil or type(v) ~= type(d) then
		return false
	elseif PICK[k] then
		return table.find(PICK[k], v) ~= nil
	elseif RANGE[k] then
		return v >= RANGE[k][1] and v <= RANGE[k][2]
	end
	return true
end

-- ---------- a save ----------
function Store.fresh()
	return { v = 1, cash = Store.START, cars = { [Store.FIRST] = Career.stockSetup(CAR[Store.FIRST]) }, cur = Store.FIRST, stars = {}, lost = {}, best = {}, opt = copy(Store.OPT), seen = {}, quick = {}, runs = 0, earned = 0 }
end
-- Fills the gaps an older save leaves, so everything the game asks for is there. Cars this version does not know wait in `other`.
function Store.heal(d)
	local f = Store.fresh()
	if type(d) ~= "table" then
		return f
	end
	for k, v in f do
		if type(d[k]) ~= type(v) then
			d[k] = v
		end
	end
	for k, v in Store.OPT do
		if not good(k, d.opt[k]) then
			d.opt[k] = v
		end
	end
	local all = table.clone(d.other or {})
	for id, s in d.cars do
		all[id] = s
	end
	d.cars, d.other = {}, nil
	for id, s in all do
		local def = CAR[id]
		if not def then
			d.other = d.other or {}
			d.other[id] = s
			continue
		end
		local b = Career.stockSetup(def)
		for k, v in b do
			if type(s[k]) ~= type(v) then
				s[k] = v
			elseif type(v) == "table" and k ~= "parts" and k ~= "own" then
				for q, w in v do
					if type(s[k][q]) ~= type(w) then
						s[k][q] = w
					end
				end
			end
		end
		for _, k in { "items", "parts" } do
			if type(s.own[k]) ~= "table" then
				s.own[k] = {}
			end
		end
		s.id = id
		if not Looks.RIMS[s.rim.style] then
			s.rim = b.rim
		end
		if not Looks.WINGS[s.kit.wing] then
			s.kit.wing = b.kit.wing
		end
		if s.swap and not SWAPS[s.swap] then
			s.swap = nil
		end
		d.cars[id] = s
	end
	if next(d.cars) == nil then
		d.cars = f.cars
	end
	if not d.cars[d.cur] then
		d.cur = next(d.cars)
	end
	if d.cash ~= d.cash or abs(d.cash) == math.huge then
		d.cash = Store.START
	end
	return d
end
function Store.setup(d, id: string?)
	return d.cars[id or d.cur]
end
function Store.rating(d, id: string?): number
	local k = id or d.cur
	return Physics.rating(CAR[k], d.cars[k])
end
function Store.count(d): number
	local n = 0
	for _ in d.cars do
		n += 1
	end
	return n
end

-- ---------- prices ----------
function Store.free(d): boolean
	return d.opt.sandbox == true
end
function Store.can(d, n: number): boolean
	return Store.free(d) or d.cash >= n
end
-- From what you own of a part up to a level. Parts stay in the garage, so going back costs nothing.
function Store.partCost(d, k: string, lv: number, id: string?): number
	local c, car = 0, id or d.cur
	if Store.free(d) then
		return 0
	end
	for l = (d.cars[car].own.parts[k] or 0) + 1, lv do
		c += Physics.partPrice(CAR[car], k, l)
	end
	return c
end
-- key = group:what, such as wing:gt, rim:m:ae86, swap:V10 or glow:on
local function split(key: string): (string, string)
	local i = string.find(key, ":", 1, true) or #key + 1
	return string.sub(key, 1, i - 1), string.sub(key, i + 1)
end
Store.split = split
function Store.itemCost(d, key: string): number
	local g, k = split(key)
	local s = d.cars[d.cur]
	if Store.free(d) or table.find(s.own.items, key) then
		return 0
	end
	local st = Career.stockSetup(CAR[d.cur])
	if g == "rim" then
		return if st.rim.style == k then 0 else Looks.RIMS[k].price
	elseif g == "wing" then
		return if st.kit.wing == k then 0 else Looks.WINGS[k].price
	elseif g == "swap" then
		return if k == "stock" then 0 else SWAPS[k]
	elseif g == "finish" then
		return if st.livery.finish == k then 0 else Looks.FINISHES[k].price
	elseif g == "glow" then
		return Store.GLOW
	elseif g == "roof" then
		return if k == "carbon" then Store.CARBON else 0
	end
	return Looks.KITS[g][k].price
end
local function known(key: string, def): boolean
	local g, k = split(key)
	if g == "rim" then
		return Looks.RIMS[k] ~= nil
	elseif g == "wing" then
		return Looks.WINGS[k] ~= nil and (k ~= "stock" or def.wing == "stock")
	elseif g == "swap" then
		return k == "stock" or (SWAPS[k] ~= nil and k ~= def.spec.engine)
	elseif g == "finish" then
		return Looks.FINISHES[k] ~= nil
	elseif g == "glow" then
		return k == "on"
	elseif g == "roof" then
		return k == "paint" or k == "carbon"
	end
	return Looks.KITS[g] ~= nil and Looks.KITS[g][k] ~= nil
end
local HEX = "^#%x%x%x%x%x%x$"
local function isHex(v): boolean
	return type(v) == "string" and string.match(v, HEX) ~= nil
end
-- Puts something on a set-up. Works on any copy, so the shop can try things on first.
function Store.fit(s, key: string, color: string?)
	local g, k = split(key)
	if g == "rim" then
		s.rim.style = k
	elseif g == "wing" or g == "roof" then
		s.kit[g] = k
	elseif g == "swap" then
		s.swap = if k == "stock" then nil else k
	elseif g == "finish" then
		s.livery.finish = k
	elseif g == "glow" then
		s.glow = color or "#39d5ff"
	else
		s.kit[g] = k
	end
end
function Store.sellPrice(d, id: string): number
	local v = CAR[id].price * 0.6
	for k, l in d.cars[id].own.parts do
		for i = 1, l do
			v += Physics.partPrice(CAR[id], k, i) * 0.4
		end
	end
	return floor(v / 50 + 0.5) * 50
end

-- ---------- what a player may ask for ----------
local function spend(d, n: number): boolean
	if Store.free(d) or n <= 0 then
		return true
	elseif d.cash < n then
		return false
	end
	d.cash -= n
	return true
end
function Store.earn(d, n: number)
	d.cash = min(d.cash + floor(n + 0.5), 1e12)
	d.earned += floor(n + 0.5)
end
-- A car won with parts on it keeps them.
function Store.addCar(d, id: string, setup)
	local s = Career.stockSetup(CAR[id])
	if setup then
		local own = s.own
		s = copy(setup)
		s.id, s.own = id, own
		for g, k in s.kit do
			table.insert(own.items, g .. ":" .. k)
		end
		table.insert(own.items, "rim:" .. s.rim.style)
		table.insert(own.items, "finish:" .. s.livery.finish)
		if s.glow then
			table.insert(own.items, "glow:on")
		end
		own.parts = table.clone(s.parts)
		s.livery.decals = nil
	end
	d.cars[id] = s
end
local POOR = "poor"
local ACT = {}
function ACT.car(d, id)
	local def = CAR[id]
	if not def or d.cars[id] then
		return false
	elseif not spend(d, def.price) then
		return false, POOR
	end
	Store.addCar(d, id)
	d.cur = id
	return true
end
function ACT.sell(d, id)
	if not d.cars[id] or Store.count(d) < 2 then
		return false
	end
	local v = Store.sellPrice(d, id)
	d.cars[id] = nil
	if d.cur == id then
		d.cur = next(d.cars)
	end
	Store.earn(d, v)
	return true
end
function ACT.part(d, k, lv)
	if type(lv) ~= "number" or not PARTS[k] or lv % 1 ~= 0 or lv < 0 or lv > #PARTS[k].lv - 1 then
		return false
	elseif not spend(d, Store.partCost(d, k, lv)) then
		return false, POOR
	end
	local s = d.cars[d.cur]
	s.own.parts[k] = max(s.own.parts[k] or 0, lv)
	s.parts[k] = lv
	return true
end
function ACT.item(d, key, color)
	if type(key) ~= "string" or not known(key, CAR[d.cur]) then
		return false
	elseif not spend(d, Store.itemCost(d, key)) then
		return false, POOR
	end
	local s = d.cars[d.cur]
	if not table.find(s.own.items, key) then
		table.insert(s.own.items, key)
	end
	Store.fit(s, key, if isHex(color) then color else nil)
	return true
end
-- Several parts at one press: { { k, lv }, … }
function ACT.parts(d, list)
	if type(list) ~= "table" or #list > 20 then
		return false
	end
	local c = 0
	for _, x in list do
		if type(x) ~= "table" or not PARTS[x[1]] or type(x[2]) ~= "number" or x[2] % 1 ~= 0 or x[2] < 0 or x[2] > #PARTS[x[1]].lv - 1 then
			return false
		end
		c += Store.partCost(d, x[1], x[2])
	end
	if not Store.can(d, c) then
		return false, POOR
	end
	for _, x in list do
		ACT.part(d, x[1], x[2])
	end
	return true
end
-- Sandbox is a try-out: everything is free, and nothing bought, won or sold in it is kept. The save from before comes back when it is turned off.
function ACT.sandbox(d, on)
	if on == true and not d.opt.sandbox then
		local keep = {}
		for k, v in d do
			if k ~= "opt" and k ~= "real" then
				keep[k] = copy(v)
			end
		end
		d.real, d.opt.sandbox = keep, true
	elseif on == false and d.opt.sandbox then
		local real = d.real
		if type(real) == "table" then
			for k in table.clone(d) do
				if k ~= "opt" then
					d[k] = nil
				end
			end
			for k, v in real do
				d[k] = v
			end
		end
		d.opt.sandbox = false
	else
		return false
	end
	return true
end
function ACT.reset(d)
	local opt = d.opt
	for k in table.clone(d) do
		d[k] = nil
	end
	for k, v in Store.fresh() do
		d[k] = v
	end
	opt.sandbox = false
	d.opt = opt
	return true
end
-- Runs one of the above. Returns whether it worked, and "poor" when only the money was missing.
function Store.act(d, what: string, a, b): (boolean, string?)
	local f = if type(what) == "string" then ACT[what] else nil
	if not f then
		return false
	end
	return f(d, a, b)
end

-- ---------- free changes ----------
local function num(v, a: number, b: number, old: number): number
	return if type(v) == "number" and v == v then clamp(v, a, b) else old
end
local COLOURS = { caliper = true, lamp = true, smoke = true }
-- Colours, stance, tune and parts that are already owned. Takes over what is allowed and leaves out the rest.
function Store.look(s, p)
	if type(p) ~= "table" then
		return
	end
	for k in COLOURS do
		if isHex(p[k]) then
			s[k] = p[k]
		end
	end
	s.tint = num(p.tint, 0, 1, s.tint)
	if p.glow == false then
		s.glow = nil
	elseif isHex(p.glow) and (s.glow or table.find(s.own.items, "glow:on")) then
		s.glow = p.glow
	end
	if type(p.rim) == "string" and isHex(p.rim) then
		s.rim.color = p.rim
	end
	if type(p.stance) == "table" then
		s.stance = { height = num(p.stance.height, 0, 0.07, s.stance.height), camber = num(p.stance.camber, 0, 8, s.stance.camber), offset = num(p.stance.offset, 0, 0.05, s.stance.offset) }
	end
	if type(p.tune) == "table" then
		for k, v in Physics.defaultTune() do
			s.tune[k] = num(p.tune[k], if k == "steer" or k == "boost" then 0 else -1, 1, s.tune[k] or v)
		end
	end
	if type(p.parts) == "table" then
		for k in PARTS do
			local lv = p.parts[k]
			if type(lv) == "number" and lv % 1 == 0 and lv >= 0 and lv <= (s.own.parts[k] or 0) then
				s.parts[k] = lv
			end
		end
	end
	local L = p.livery
	if type(L) == "table" then
		local V = s.livery
		if Looks.DESIGNS[L.design] then
			V.design = L.design
		end
		if type(L.colors) == "table" then
			for i = 1, 4 do
				if isHex(L.colors[i]) then
					V.colors[i] = L.colors[i]
				end
			end
		end
		if type(L.plate) == "string" and #L.plate <= 9 then
			V.plate = string.upper(L.plate)
		end
		if L.num == false then
			V.num = nil
		elseif type(L.num) == "string" and string.match(L.num :: string, "^%d%d?$") then
			V.num = L.num
		end
		if L.spon == false then
			V.spon = nil
		elseif type(L.spon) == "table" and #L.spon >= 1 and #L.spon <= 4 then
			local out = {}
			for i, v in L.spon do
				out[i] = floor(num(v, 1, 10, 1))
			end
			V.spon = out
		end
	end
end
-- Settings, the car in use and small notes. what: { opt, cur, seen, quick, car = { id, look } }
function Store.keep(d, p)
	if type(p) ~= "table" then
		return
	end
	if type(p.opt) == "table" then
		for k, v in p.opt do
			if k ~= "sandbox" and good(k, v) then
				d.opt[k] = v
			end
		end
	end
	if type(p.cur) == "string" and d.cars[p.cur] then
		d.cur = p.cur
	end
	if type(p.seen) == "table" then
		for _, k in { "drag", "tut", "slow", "meet", "hello" } do
			if type(p.seen[k]) == "number" then
				d.seen[k] = clamp(floor(p.seen[k]), 0, 99)
			end
		end
	end
	if type(p.quick) == "table" then
		local q = {}
		for _, k in { "mode", "track", "lv", "dlv" } do
			if type(p.quick[k]) == "string" and #p.quick[k] < 12 then
				q[k] = p.quick[k]
			end
		end
		for _, k in { "laps", "n", "dist" } do
			q[k] = if type(p.quick[k]) == "number" then clamp(p.quick[k], 0, 900) else nil
		end
		q.rev, q.pro = p.quick.rev == true, p.quick.pro == true
		d.quick = q
	end
	if type(p.car) == "table" and d.cars[p.car.id] then
		Store.look(d.cars[p.car.id], p.car.look)
	end
end

-- ---------- pay day ----------
function Store.key(mode: string, what: string, rev: boolean?): string
	return mode .. ":" .. what .. (if rev then "r" else "")
end
-- Lower is better for times, higher for scores. True for a new best.
function Store.record(d, key: string, v: number, low: boolean): boolean
	local b = d.best[key]
	if b and (if low then b.v <= v else b.v >= v) then
		return false
	end
	d.best[key] = { v = v, car = d.cur }
	return true
end
local function round50(x: number): number
	return floor(x / 50 + 0.5) * 50
end
function Store.quickPay(n: number, r: number, laps: number): number
	return round50((({ [0] = 250, 900, 1500, 2300 })[n] or 0) * (1 + r / 320) * clamp(laps / 2, 0.6, 2))
end
function Store.freePay(total: number): number
	return min(4000, round50(total / 25))
end
local long: { [string]: number } = {}
local function lapLength(id: string): number
	if not long[id] then
		local s = 0
		for _, t in Courses.TRACKS do
			if t.id == id then
				for _, g in t.seg do
					s += if g[2] then g[1] * rad(abs(g[2])) else g[1]
				end
			end
		end
		long[id] = s
	end
	return long[id]
end
local MODES = { race = true, drift = true, tandem = true, time = true, drag = true, free = true }
local function int(v, a: number, b: number): number?
	return if type(v) == "number" and v == v and v % 1 == 0 and v >= a and v <= b then v else nil
end
-- What the player's device says about an outing is checked for things nobody can do. took: seconds since the outing began.
function Store.fair(d, r, took: number): boolean
	if type(r) ~= "table" or not MODES[r.mode] or not int(r.n, 0, 3) or type(r.t) ~= "number" or r.t ~= r.t or r.t < 0 or took < r.t * 0.85 - 3 then
		return false
	end
	local e = nil
	if r.event ~= nil then
		e = Career.EVENT[r.event]
		if not e or not Career.isOpen(e, d.stars, Store.free(d)) or e.kind ~= r.mode then
			return false
		end
	end
	if r.mode == "drag" then
		return type(r.dist) == "number" and r.dist > 190 and r.dist < 810 and (r.foul == true or (type(r.et) == "number" and r.et > r.dist / 85 and r.t >= r.et * 0.9))
	end
	local len = if type(r.track) == "string" then lapLength(r.track) else 0
	if len == 0 then
		return false
	end
	local laps = if e then e.laps or Career.driftLaps(e.track) else int(r.laps, 0, 9) or 1
	if r.mode == "race" or r.mode == "time" then
		if r.t < laps * len / 95 or (r.best ~= nil and (type(r.best) ~= "number" or r.best < len / 95)) then
			return false
		end
	elseif r.mode == "drift" or r.mode == "free" then
		-- more than this many points in a second is not driving
		if type(r.score) ~= "number" or r.score ~= r.score or r.score < 0 or r.score > 4000 + r.t * 4000 then
			return false
		end
	end
	return true
end
-- Pays for an outing and says what happened: { pay, had, stars, prize = car id, news = { words } }
function Store.pay(d, r)
	local e = if r.event then Career.EVENT[r.event] else nil
	local n, had, pay, prize, news = r.n, 0, 0, nil, {}
	d.runs += 1
	if r.online then
		pay = if r.place == 1 then 3000 else 750
		if r.place == 1 then
			d.wins = (d.wins or 0) + 1
			table.insert(news, if d.wins == 1 then "Your first win against another player." else d.wins .. " wins against other players.")
		end
	elseif e then
		had = min(3, d.stars[e.id] or 0)
		pay = Career.payout(e, n, had)
		if n > had then
			d.stars[e.id] = n
		end
		if n > 0 and had == 0 and e.boss then
			local b = Career.bossRival(e)
			if d.cars[b.id] then
				local v = max(5000, floor(CAR[b.id].price * 0.35 / 500 + 0.5) * 500)
				pay += v
				table.insert(news, `You already own a {CAR[b.id].name}, so {b.name} paid {Util.money(v)} instead.`)
			else
				Store.addCar(d, b.id, b.setup)
				prize = b.id
			end
		end
		if n > 0 then
			d.lost[e.id] = nil
		elseif not r.foul then
			d.lost[e.id] = min(5, (d.lost[e.id] or 0) + 1)
			table.insert(news, if e.kind == "drift" or e.kind == "time" then "One star is a little easier next time." else "Your rival will ease off a little next time.")
		end
	elseif r.mode == "free" then
		pay = if r.test then 0 else Store.freePay(r.score)
	else
		pay = Store.quickPay(n, Store.rating(d), if r.mode == "drag" then 1 else int(r.laps, 0, 9) or 2)
	end
	if r.mode == "drag" and r.et and not r.foul then
		if Store.record(d, Store.key("drag", tostring(floor(r.dist + 0.5))), r.et, true) then
			table.insert(news, "Your quickest run over this distance yet.")
		end
		if int(r.perfect, 1, 12) and int(r.shifts, 1, 12) and r.perfect > r.shifts then
			local v = 250 * r.perfect
			pay += v
			table.insert(news, `Every shift perfect. {Util.money(v)} extra.`)
		end
	elseif (r.mode == "time" or r.mode == "race") and r.best then
		if Store.record(d, Store.key(r.mode, r.track, r.rev), r.best, true) then
			table.insert(news, "New best lap on this track.")
		end
	elseif r.mode == "drift" and Store.record(d, Store.key("drift", r.track, r.rev), r.score, false) then
		table.insert(news, "Your highest score on this track.")
	end
	Store.earn(d, pay)
	return { pay = pay, had = had, stars = n, prize = prize, news = news }
end

return Store
