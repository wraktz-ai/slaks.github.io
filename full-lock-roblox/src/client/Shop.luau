--!nonstrict
-- The garage with its dealer, the tuning shop and the paint booth. The car stands in the picture beside the sheet and wears every change at once.
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Util = require(Shared.Util)
local Physics = require(Shared.Physics)
local Career = require(Shared.Career)
local Store = require(Shared.Store)
local Tuner = require(Shared.Tuner)
local Looks = require(Shared.Data.Looks)
local Engines = require(Shared.Data.Engines)
local Ui = require(script.Parent.Ui)
local Pages = require(script.Parent.Pages)
local World = require(script.Parent.World)
local Snd = require(script.Parent.Snd)
local new, label, btn, C, clamp, money, copy, round = Ui.new, Ui.label, Ui.btn, Ui.C, Util.clamp, Util.money, Util.copy, Util.round
local CAR, CARS, PARTS, ENGINES, SWAPS = Physics.CAR, Physics.CARS, Physics.PARTS, Physics.ENGINES, Physics.SWAPS
local abs, floor, max = math.abs, math.floor, math.max

local Shop = {}

-- ---------- pieces ----------
-- Tabs that can be pushed sideways when there are more than fit.
local function strip(items, val, fn): any
	local s = new("ScrollingFrame", { size = { 1, 0, 0, 42 }, row = 2 })
	s.CanvasSize, s.AutomaticCanvasSize, s.ScrollingDirection, s.ScrollBarThickness = UDim2.new(), Enum.AutomaticSize.X, Enum.ScrollingDirection.X, 0
	local marks = {}
	local function pick(v)
		for _, m in marks do
			m.line.Visible = m.v == v
			m.t.TextColor3 = if m.v == v then C.fg else C.dim
			Ui.tint(m.i, if m.v == v then C.fg else C.dim)
		end
	end
	for i, it in items do
		local t, ic, line = label(it[2], { font = "semi", ts = 16, ink = C.dim }), Ui.icon(it[3], 17, C.dim), new("Frame", { bg = C.red, size = { 1, 0, 0, 3 }, pos = { 0, 0, 1, 0 }, at = { 0, 1 }, Visible = false })
		local b = new("TextButton", { size = { 0, 0, 1, 0 }, auto = "X", LayoutOrder = i, Name = it[2] }, { new("Frame", { size = { 0, 0, 1, 0 }, auto = "X", row = 7, pad = { 0, 11, 0, 11 } }, { ic, t }), line })
		Ui.press(b, function()
			pick(it[1])
			fn(it[1])
		end)
		b.Parent = s
		table.insert(marks, { v = it[1], t = t, i = ic, line = line })
	end
	pick(val)
	return s
end
local function section(title: string, kids, extra: any?): any
	table.insert(kids, 1, new("Frame", { size = { 1, 0, 0, 24 }, row = 8 }, { label(title, { font = "bold", ts = 18 }), extra or false }))
	return new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 8, pad = { 2, 0, 10, 0 } }, kids)
end
local function note(text: string, col: Color3?): any
	return label(text, { ts = 14.5, ink = col or C.dim, wrapped = true })
end
-- One line to choose: words on the left, price or state on the right.
local function choice(name: string, sub: string?, tag: string, tone: Color3, on: boolean, fn, pic: any?): any
	return Ui.press(new("TextButton", { bg = C.ctl, size = { 1, 0, 0, if sub or pic then 52 else 42 }, round = 6, row = 10, pad = { 0, 13, 0, 13 }, line = if on then C.red else C.ctl, lw = 2, Name = name }, {
		pic or false, new("Frame", { size = { 0, 0, 0, 0 }, auto = "Y", grow = 1, col = 0 }, { label(name, { font = "semi", ts = 16.5 }), if sub then label(sub, { ts = 13.5, ink = C.dim, wrapped = true }) else false }), label(tag, { font = if on then "semi" else "num", ts = 15, ink = tone }),
	}), fn, { over = C.ctl2, snd = "none" })
end
local function tagOf(app, key: string, on: boolean): (string, Color3)
	local c = Store.itemCost(app.d, key)
	return if on then "Fitted" elseif c > 0 then money(c) else "Owned", if on then C.ok elseif c > 0 then C.amb else C.dim
end
-- Name, rating and figures of the car, at the bottom left beside the sheet.
local function info(wide: number): any
	return new("Frame", { bg = C.bg, alpha = 0.32, size = { 0, wide, 0, 0 }, auto = "Y", pos = { 0, 14, 1, -14 }, at = { 0, 1 }, round = 8, col = 6, pad = { 10, 14, 12, 14 }, z = 2, Name = "Info" })
end
local function sheetWide(): number
	return clamp(Ui.W * 0.44, 330, 480)
end

-- ---------- garage and dealer ----------
function Shop.garage(app, a)
	local d = app.d
	local tab, sel = a.tab or "mine", a.sel or d.cur
	if not CAR[sel] then
		sel = d.cur
	end
	local list, foot, box = Pages.rest({}, { gap = 0, pad = { 0, 6, 6, 0 } }), new("Frame", { size = { 1, 0, 0, 48 }, row = 8 }), info(clamp(Ui.W - sheetWide() - 40, 270, 430))
	local draw
	local function setup(id: string)
		return d.cars[id] or Career.stockSetup(CAR[id])
	end
	local function pick(id: string)
		sel = id
		if tab == "mine" and d.cars[id] then
			app:use(id)
		end
		app.garage:show(CAR[sel], setup(sel))
		draw()
	end
	local function sell()
		local v = Store.sellPrice(d, sel)
		if Ui.ask({ title = `Sell the {CAR[sel].name}?`, text = `You get {money(v)}. Its parts and paint go with it.`, yes = "Sell it" }) and app:buy("sell", sel) then
			sel = d.cur
			app:show()
			draw()
			Ui.toast(`Sold for {money(v)}`)
		end
	end
	local function buy()
		local def = CAR[sel]
		if not Store.can(d, def.price) then
			app:broke(def.price)
		elseif (Store.free(d) or Ui.ask({ title = `Buy the {def.name}?`, text = `{money(def.price)} out of {money(d.cash)}.`, yes = "Buy it" })) and app:buy("car", sel) then
			app:refresh({ tab = "mine", sel = sel })
			Ui.toast(`The {def.name} is yours`, "good")
		end
	end
	function draw()
		local L = {}
		for _, c in CARS do
			if tab == "shop" or d.cars[c.id] then
				table.insert(L, c)
			end
		end
		if tab == "shop" then
			table.sort(L, function(x, y)
				return if x.price == y.price then x.name < y.name else x.price < y.price
			end)
		end
		local rows, at = {}, list.CanvasPosition
		for i, c in L do
			local own, on = d.cars[c.id] ~= nil, c.id == sel
			local tag = if tab == "mine" then (if c.id == d.cur then "Driving" else "") elseif own then "Owned" else money(c.price)
			rows[i] = Ui.press(new("TextButton", { bg = C.ctl, alpha = if on then 0 else 1, size = { 1, 0, 0, 58 }, round = 6, row = 10, pad = { 0, 10, 0, 6 }, Name = c.id }, {
				Ui.pic("pic_cars", c.id, { size = { 0, 100, 0, 40 } }),
				new("Frame", { size = { 0, 0, 0, 0 }, auto = "Y", grow = 1, col = 0 }, { label(c.make, { ts = 13.5, ink = C.dim }), label(c.name, { font = "bold", ts = 17, size = { 1, 0, 0, 20 }, auto = "None", trunc = true }) }),
				new("Frame", { auto = "XY", col = 3, ha = "Right" }, { Ui.badge(Physics.rating(c, setup(c.id))), if tag ~= "" then label(tag, { font = if tab == "shop" and not own then "num" else "semi", ts = 14.5, ink = if tab == "shop" and not own then C.amb else C.dim }) else false }),
			}), function()
				pick(c.id)
			end)
		end
		Ui.fill(list, rows)
		list.CanvasPosition = at
		local def, s = CAR[sel], setup(sel)
		Ui.fill(box, {
			new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", row = 14, va = "Bottom" }, { Ui.heading(def, { big = true }), Ui.badge(Physics.rating(def, s)) }),
			label(`{def.year}, {ENGINES[s.swap or def.spec.engine].name}, {def.spec.drive}. {if Ui.H < 440 then "" else def.note or ""}`, { ts = 14, ink = C.dim, wrapped = true }), Ui.bars(def, s, nil, app.opt.unit),
		})
		Ui.fill(foot, if d.cars[sel] then {
			if tab == "mine" and Store.count(d) > 1 then btn("Sell", sell, { kind = "line", grow = 1 }) else false,
			btn("Paint", function()
				app:use(sel)
				app:go("paint")
			end, { icon = "paint", grow = 1 }),
			btn("Tune", function()
				app:use(sel)
				app:go("tune")
			end, { kind = "red", icon = "wrench", grow = 1 }),
		} else {
			btn("Test drive", function()
				app:drive({ mode = "free", track = "park", laps = 0, car = sel, setup = Career.stockSetup(CAR[sel]), test = sel })
			end, { icon = "wheel", grow = 1 }),
			btn(if Store.free(d) then "Add to garage" else "Buy " .. money(CAR[sel].price), buy, { kind = "red", icon = "cash", grow = 1, snd = "none" }),
		})
	end
	draw()
	app.garage:show(CAR[sel], setup(sel))
	local el = new("Frame", { size = { 1, 0, 1, 0 } }, {
		box,
		Pages.sheet({
			Pages.bar(app, "Garage", { flush = true }),
			(Ui.seg({ { "mine", `Yours ({Store.count(d)})` }, { "shop", "Dealer" } }, tab, function(v)
				tab = v
				if v == "mine" and not d.cars[sel] then
					sel = d.cur
				elseif v == "shop" and d.cars[sel] then
					-- the best car the money is enough for, or else the cheapest
					local best = nil
					for _, c in CARS do
						if not d.cars[c.id] then
							local can = c.price <= d.cash
							if not best or (if can then best.price > d.cash or c.price > best.price else c.price < best.price) then
								best = c
							end
						end
					end
					sel = if best then best.id else sel
				end
				pick(sel)
			end, { tabs = true })),
			list, foot,
		}),
	})
	return { el = el, shot = "home", lift = 0.13, keep = function()
		return { tab = tab, sel = sel }
	end, leave = function()
		if sel ~= d.cur or not d.cars[sel] then
			app:show()
		end
	end }
end

-- ---------- tuning shop ----------
local TABS = { { "best", "Best tune", "gauge" }, { "parts", "Parts", "wrench" }, { "engine", "Engine", "bolt" }, { "setup", "Set-up", "target" }, { "body", "Body", "kit" }, { "wheels", "Wheels", "rim" }, { "stance", "Stance", "car" }, { "extra", "Extras", "star" } }
local SHOT = { best = "home", parts = "home", engine = "hood", setup = "home", body = "kit", wheels = "wheel", stance = "side", extra = "lights" }
local BODY = { { "front", "Front", "front" }, { "sides", "Sides", "side" }, { "rear", "Rear", "rear" }, { "wing", "Wing", "wing" }, { "wide", "Arches", "kit" }, { "hood", "Bonnet", "hood" }, { "roof", "Roof", "top" } }
local ORDER = { front = { "stock", "lip", "split" }, sides = { "stock", "skirt", "blade" }, rear = { "stock", "diff", "race" }, wide = { "stock", "wide", "bolt" }, hood = { "stock", "vent", "carbon", "scoop" }, roof = { "paint", "carbon" } }
local function sgn(v: number): string
	return (if v > 0.004 then "+" elseif v < -0.004 then "−" else "") .. abs(round(v * 100))
end
local function plain(v: number): string
	return tostring(round(v * 100))
end
local SLIDERS = { { "gear", "Gearing", -1, sgn, { "Quick off the line", "Higher top speed" } }, { "bal", "Balance", -1, sgn, { "Stable", "Tail-happy" } }, { "bias", "Brake bias", -1, sgn, { "Rear", "Front" } }, { "steer", "Steering speed", 0, plain, { "Calm", "Sharp" } }, { "boost", "Boost", 0, plain, { "Smooth", "Angry" } } }
local JOB = { drift = "drifting", race = "racing", drag = "drag racing" }
local WHEELS = { "#f2f2ee", "#c4c7cc", "#8d9298", "#4a4d54", "#1a1b1e", "#c9a24a", "#8a5a2b", "#e0102c", "#ff7a00", "#ffd400", "#0c7a43", "#1f6fd6", "#5b3df5", "#e23a7a" }

function Shop.tune(app, a)
	local d = app.d
	local def = CAR[d.cur]
	local tab, goal = a.tab or "best", a.goal or app.goal or "drift"
	local body, foot, box = Pages.rest({}, { gap = 9 }), new("Frame", { size = { 1, 0, 0, 48 }, row = 8, Visible = false }), info(clamp(Ui.W - sheetWide() - 40, 270, 430))
	local trial, was, run, gone = nil, nil, 0, false
	local draw
	local function S()
		return d.cars[d.cur]
	end
	local function drawInfo()
		Ui.fill(box, { new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", row = 14, va = "Bottom" }, { Ui.heading(def, { big = true }), Ui.badge(Store.rating(d)) }), Ui.bars(def, if trial then trial.s else S(), if trial then S() else was, app.opt.unit) })
	end
	local function undo()
		if trial then
			trial = nil
			app:show()
		end
	end
	local function buyTrial()
		local t = trial
		if not Store.can(d, t.cost) then
			app:broke(t.cost)
			return
		end
		was = copy(S())
		if app:buy("item", t.key, t.color) then
			trial = nil
			app:show()
			Ui.toast(t.label .. " fitted", "good")
			draw()
		end
	end
	-- Tries something on. Owned and free things are fitted straight away; the rest waits for the buy button.
	local function fit(key: string, text: string, shot: string?, color: string?)
		if shot then
			app.garage:focus(shot)
		end
		local cost = Store.itemCost(d, key)
		if cost > 0 then
			local s = copy(S())
			Store.fit(s, key, color)
			trial = { key = key, label = text, cost = cost, s = s, color = color }
			app.garage:show(def, s)
			Snd.ui("tap")
		else
			was = copy(S())
			trial = nil
			if app:buy("item", key, color) then
				app:show()
			end
		end
		draw()
	end

	-- ---------- the tuner ----------
	local top = new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 9 })
	local shelf = new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 7, pad = { 8, 0, 0, 0 } })
	local low = true
	local function worth(g: number): string
		return if goal == "drift" then `about {max(1, round(g))}% more points` elseif goal == "race" then string.format("about %.1f s a lap", max(0.1, g)) else string.format("about %.2f s quicker", max(0.01, g))
	end
	local function shelfFor()
		run += 1
		local me = run
		Ui.fill(shelf, { label(if Store.free(d) then "Best parts" else "Best parts for your cash", { font = "bold", ts = 18 }), note("Working out what is worth the money.") })
		task.spawn(function()
			local r = Tuner.shopping(def, S(), goal, if Store.free(d) then math.huge else d.cash, function(k: string, lv: number)
				return Store.partCost(d, k, lv)
			end, task.wait)
			if me ~= run or gone then
				return
			end
			local L = { label(if Store.free(d) then "Best parts" else "Best parts for your cash", { font = "bold", ts = 18 }) }
			local function name(e): string
				return `{PARTS[e.k].name}: {PARTS[e.k].lv[e.lv + 1]}`
			end
			if #r.list == 0 then
				table.insert(L, note(if r.next then `Nothing you can afford helps right now. Save up for {name(r.next)}, {money(r.next.cost)}.` else `Nothing left to buy. This car has the best parts for {JOB[goal]}.`))
			end
			for _, e in r.list do
				table.insert(L, choice(PARTS[e.k].name, `{PARTS[e.k].lv[e.lv + 1]}, {worth(e.gain)}`, if e.cost > 0 then money(e.cost) else "Fit", if e.cost > 0 then C.amb else C.ok, false, function()
					was = copy(S())
					if app:buy("part", e.k, e.lv) then
						draw()
					end
				end))
			end
			if #r.list > 1 then
				table.insert(L, btn(if r.total > 0 then `Buy all {#r.list} for {money(r.total)}` else `Fit all {#r.list}`, function()
					if r.total == 0 or Ui.ask({ title = `Buy {#r.list} parts?`, text = `They cost {money(r.total)} together. That leaves you {money(d.cash - r.total)}.`, yes = "Buy them" }) then
						local P = {}
						for i, e in r.list do
							P[i] = { e.k, e.lv }
						end
						was = copy(S())
						if app:buy("parts", P) then
							draw()
						end
					end
				end, { icon = "cash", snd = "none" }))
				if r.next then
					table.insert(L, note(`Then save up for {name(r.next)}, {money(r.next.cost)}.`))
				end
			end
			Ui.fill(shelf, L)
		end)
	end
	local start
	local function ready()
		Ui.fill(top, {
			(Ui.seg({ { "drift", "Drift", "wheel" }, { "race", "Race", "flag" }, { "drag", "Drag", "bolt" } }, goal, function(v)
				goal = v
				app.goal = v
				ready()
				shelfFor()
			end)),
			btn("Find the best tune", function()
				start()
			end, { kind = "red", icon = "gauge", h = 50, ts = 19, full = true }),
			note(`The test driver tries this car out for {JOB[goal]} and keeps the quickest set-up.`),
			Ui.toggle("Lower the car as well", low, function(v)
				low = v
			end),
			Ui.toggle("Best tune in every event", app.opt.autotune, function(v)
				app:set("autotune", v)
			end, "Sets the car up for each track by itself."),
		})
	end
	function start()
		run += 1
		local me, from = run, copy(S())
		local bar = new("Frame", { bg = C.red, size = { 0, 0, 1, 0 }, round = "full" })
		Ui.empty(shelf)
		Ui.fill(top, { new("Frame", { size = { 1, 0, 0, 44 }, row = 8 }, { label("On the test track", { font = "bold", ts = 19 }), Ui.gap(), btn("Stop", function()
			run += 1
			draw()
		end, { kind = "line", snd = "back" }) }), new("Frame", { bg = C.ctl2, size = { 1, 0, 0, 6 }, round = "full" }, { bar }) })
		task.spawn(function()
			local good, r = pcall(function()
				return Tuner.best(def, S(), goal, { help = app.opt.assist, stance = low, rest = function()
					task.wait()
					if me ~= run or gone then
						error("stopped", 0)
					end
				end, say = function(k: number)
					bar.Size = UDim2.fromScale(clamp(k, 0, 1), 1)
				end })
			end)
			if me ~= run or gone then
				return
			elseif not good then
				warn("[Full Lock] tuner: " .. tostring(r))
				draw()
				return
			end
			was = from
			app:look({ tune = r.tune, parts = r.parts, stance = r.stance })
			app:show()
			drawInfo()
			Snd.ui(if r.same then "tap" else "fit")
			local function show(v: number): string
				return if goal == "drift" then Util.fmt(v) elseif goal == "race" then Util.time(v) else string.format("%.2f s", v)
			end
			local L = {}
			if r.same then
				L = { label("Spot on", { font = "bold", ts = 24, ink = C.ok }), note(`Nothing beats the set-up this car already has for {JOB[goal]}.`) }
			else
				L = { new("Frame", { auto = "XY", row = 9, va = "Bottom" }, { label(if goal == "drift" then `+{round(r.gain * 100)}%` else string.format("−%.2f s", r.gain), { font = "num", ts = 32, ink = C.ok }), label(if goal == "drift" then "drift points" elseif goal == "race" then "a lap" else "over the quarter mile", { ts = 16, ink = C.dim, pad = { 0, 0, 5, 0 } }) }) }
				local function line(t: string, x: string, y: string)
					table.insert(L, new("Frame", { size = { 1, 0, 0, 21 }, row = 8 }, { label(t, { ts = 15, ink = C.dim }), Ui.gap(), label(x, { font = "num", ts = 14.5, ink = C.off }), label(y, { font = "num", ts = 14.5, size = { 0, 78, 0, 20 }, auto = "None", xa = "Right" }) }))
				end
				for _, x in r.rows do
					line(x[1], show(x[2]), show(x[3]))
				end
				table.insert(L, label("What changed", { font = "bold", ts = 17, pad = { 6, 0, 0, 0 } }))
				for _, x in SLIDERS do
					local p, q = x[4](from.tune[x[1]] or 0), x[4](r.tune[x[1]] or 0)
					if p ~= q then
						line(x[2], p, q)
					end
				end
				for _, k in Engines.PART_ORDER do
					local p, q = from.parts[k] or 0, r.parts[k] or 0
					if p ~= q then
						line(PARTS[k].name, PARTS[k].lv[p + 1], PARTS[k].lv[q + 1])
					end
				end
				if abs(from.stance.height - r.stance.height) > 1e-4 then
					line("Ride height", `−{round(from.stance.height * 1000)} mm`, `−{round(r.stance.height * 1000)} mm`)
				end
				if abs(from.stance.camber - r.stance.camber) > 0.05 then
					line("Camber", string.format("−%.1f°", from.stance.camber), string.format("−%.1f°", r.stance.camber))
				end
				table.insert(L, btn("Put the old set-up back", function()
					app:look({ tune = from.tune, parts = from.parts, stance = from.stance })
					app:show()
					was = nil
					draw()
				end, { kind = "line", icon = "reset" }))
			end
			table.insert(L, 1, (Ui.seg({ { "drift", "Drift", "wheel" }, { "race", "Race", "flag" }, { "drag", "Drag", "bolt" } }, goal, function(v)
				goal = v
				app.goal = v
				ready()
				shelfFor()
			end)))
			Ui.fill(top, L)
			shelfFor()
		end)
	end

	-- ---------- the other shelves ----------
	local views = {}
	function views.best()
		ready()
		shelfFor()
		return { top, shelf }
	end
	function views.parts()
		local L = {}
		for i, k in Engines.PART_ORDER do
			local P, lv, own = PARTS[k], S().parts[k] or 0, S().own.parts[k] or 0
			local top_ = #P.lv - 1
			local pips = {}
			for j = 1, top_ do
				pips[j] = new("Frame", { bg = if j <= lv then C.red elseif j <= own then C.off else C.ctl2, size = { 0, 15, 0, 5 }, round = "full" })
			end
			local kids = {}
			local function set(l: number)
				local c = Store.partCost(d, k, l)
				if not Store.can(d, c) then
					app:broke(c)
					return
				end
				was = copy(S())
				if app:buy("part", k, l) then
					app:show()
					draw()
				end
			end
			for l = 0, top_ do
				local c, on = Store.partCost(d, k, l), l == lv
				kids[l + 1] = Ui.press(new("TextButton", { bg = C.ctl2, size = { 0, 0, 0, 46 }, grow = 1, round = 6, col = 0, ha = "Center", va = "Center", line = if on then C.red else C.ctl2, lw = 2, Name = k .. l }, { label(P.lv[l + 1], { font = "semi", ts = 13, xa = "Center", wrapped = true, auto = "Y" }), label(if on then "Fitted" elseif c > 0 then money(c) else "Owned", { font = "num", ts = 12.5, ink = if on then C.ok elseif c > 0 then C.amb else C.dim }) }), function()
					if not on then
						set(l)
					end
				end, { snd = "none" })
			end
			L[i] = new("Frame", { bg = C.ctl, size = { 1, 0, 0, 0 }, auto = "Y", round = 6, col = 7, pad = { 9, 11, 10, 11 } }, { new("Frame", { size = { 1, 0, 0, 20 }, row = 9 }, { label(P.name, { font = "bold", ts = 16.5 }), label(P.fx, { ts = 13.5, ink = C.dim }), Ui.gap(), new("Frame", { auto = "XY", row = 3 }, pips) }), new("Frame", { size = { 1, 0, 0, 46 }, row = 5 }, kids) })
		end
		return L
	end
	function views.engine()
		local L, base, cur = { note("Drop in a different engine. Your engine, turbo and ECU upgrades carry over to it.") }, ENGINES[def.spec.engine], S().swap or "stock"
		local list = { "stock" }
		for _, k in Engines.SWAP_ORDER do
			if k ~= def.spec.engine then
				table.insert(list, k)
			end
		end
		for _, k in list do
			local e, key = if k == "stock" then base else ENGINES[k], "swap:" .. k
			local on = cur == k and not (trial and trial.key ~= key)
			local dk = if k == "stock" then 0 else e.kg - base.kg
			local tag, tone = tagOf(app, key, cur == k)
			table.insert(L, choice(e.name, `{if k == "stock" then def.spec.hp else e.hp} hp, {if k == "stock" then def.spec.nm else e.nm} Nm{if dk ~= 0 then `, {if dk > 0 then "+" else "−"}{abs(dk)} kg` else ""}{if k == "stock" then ", original" else ""}`, tag, tone, on or (trial ~= nil and trial.key == key), function()
				fit(key, e.name)
			end))
		end
		return L
	end
	function views.setup()
		local L = {}
		for i, x in SLIDERS do
			L[i] = (Ui.slider({ label = x[2], min = x[3], max = 1, step = 0.05, val = S().tune[x[1]] or 0, fmt = x[4], ends = x[5], on = function(v)
				was = was or copy(S())
				S().tune[x[1]] = v
				drawInfo()
			end, done = function()
				app:look({ tune = S().tune })
			end }))
		end
		table.insert(L, btn("Back to standard", function()
			was = copy(S())
			app:look({ tune = Physics.defaultTune() })
			draw()
		end, { kind = "line", icon = "reset" }))
		return L
	end
	function views.body()
		local L, kit = {}, (if trial then trial.s else S()).kit
		for i, g in BODY do
			local kids = {}
			for _, k in if g[1] == "wing" then Looks.WING_ORDER else ORDER[g[1]] do
				if g[1] ~= "wing" or k ~= "stock" or def.wing == "stock" then
					local name = if g[1] == "wing" then Looks.WINGS[k].name elseif g[1] == "roof" then (if k == "carbon" then "Carbon" else "Painted") else Looks.KITS[g[1]][k].name
					local key = g[1] .. ":" .. k
					local tag, tone = tagOf(app, key, S().kit[g[1]] == k)
					table.insert(kids, choice(name, nil, tag, tone, kit[g[1]] == k, function()
						fit(key, if g[1] == "roof" then name .. " roof" elseif name == "Stock" or name == "None" or name == "Factory" then `{name} {g[2]:lower()}` else name, g[3])
					end))
				end
			end
			L[i] = section(g[2], kids)
		end
		return L
	end
	function views.wheels()
		local cells, now = {}, (if trial then trial.s else S()).rim.style
		for i, k in Looks.RIM_ORDER do
			local key = "rim:" .. k
			local tag, tone = tagOf(app, key, S().rim.style == k)
			cells[i] = Ui.press(new("TextButton", { bg = C.ctl, round = 6, col = 2, ha = "Center", va = "Center", line = if now == k then C.red else C.ctl, lw = 2, Name = k }, { Ui.rim(k, def.id, { size = { 0, 52, 0, 52 } }), label(Looks.RIMS[k].name, { font = "semi", ts = 13, size = { 1, -8, 0, 16 }, auto = "None", xa = "Center", trunc = true }), label(tag, { font = "num", ts = 13, ink = tone }) }), function()
				fit(key, Looks.RIMS[k].name .. " wheels", "wheel")
			end, { snd = "none" })
		end
		local function paint(k: string)
			return function(c, done: boolean)
				local s = if trial then trial.s else S()
				if k == "rim" then
					s.rim.color = c
				else
					s.caliper = c
				end
				if done then
					app:look({ [k] = c })
				end
				app.garage:show(def, s)
				app.garage:focus("wheel")
			end
		end
		return {
			new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", grid = { { 1 / 3, -7 }, 98, 8, 8 } }, cells), section("Wheel colour", { Ui.colours({ val = S().rim.color, list = WHEELS, on = paint("rim") }) }),
			section("Caliper colour", { Ui.colours({ val = S().caliper, list = { "#c8102e", "#ff7a00", "#ffd400", "#0c7a43", "#1f6fd6", "#8e2fd0", "#f2f2ee", "#1a1b1e" }, on = paint("caliper") }) }),
		}
	end
	function views.stance()
		local L = {}
		for i, x in { { "height", "Ride height", 0.07, 0.005, { "Standard", "Slammed" }, function(v)
			return `−{round(v * 1000)} mm`
		end }, { "camber", "Camber", 8, 0.25, { "Upright", "Tucked" }, function(v)
			return string.format("−%.1f°", v)
		end }, { "offset", "Wheel offset", 0.05, 0.0025, { "Flush", "Poking out" }, function(v)
			return `+{round(v * 1000)} mm`
		end } } do
			L[i] = (Ui.slider({ label = x[2], min = 0, max = x[3], step = x[4], val = S().stance[x[1]], ends = x[5], fmt = x[6], on = function(v)
				S().stance[x[1]] = v
				app:show()
			end, done = function()
				app:look({ stance = S().stance })
				drawInfo()
			end }))
		end
		table.insert(L, (Ui.slider({ label = "Window tint", val = S().tint, ends = { "Clear", "Limo" }, fmt = function(v)
			return round(v * 100) .. "%"
		end, on = function(v)
			S().tint = v
			app:show()
		end, done = function(v)
			app:look({ tint = v })
		end })))
		table.insert(L, note("Around two degrees of camber grips best. More than that is for looks."))
		return L
	end
	function views.extra()
		local s, own = if trial then trial.s else S(), Store.itemCost(d, "glow:on") == 0
		return {
			section("Tyre smoke", { Ui.colours({ val = S().smoke, list = { "#ffffff", "#ffb6d0", "#ff5a5a", "#ff9a3d", "#ffe08a", "#a6f08a", "#7fe8e0", "#a9d8ff", "#6f8cff", "#c79bff", "#4b4f56" }, on = function(c, done)
				S().smoke = c
				if done then
					app:look({ smoke = c })
				end
			end }) }),
			section("Headlights", { Ui.colours({ val = S().lamp, list = { "#fff4dc", "#ffffff", "#ffd24a", "#8fd0ff", "#b48cff", "#ff6a6a", "#8dff9a" }, on = function(c, done)
				S().lamp = c
				app:show()
				app.garage:focus("lights")
				if done then
					app:look({ lamp = c })
				end
			end }) }),
			section("Underglow", { Ui.colours({ none = true, val = s.glow or false, list = { "#ff2a4d", "#ff7a00", "#ffd400", "#39e06a", "#39d5ff", "#2a5bff", "#8e4bff", "#ff4fc3", "#ffffff" }, on = function(c, done)
				app.garage:focus("kit")
				if not c then
					undo()
					S().glow = nil
					app:look({ glow = false })
					app:show()
					draw()
				elseif not own then
					local t = copy(S())
					t.glow = c
					trial = { key = "glow:on", label = "Underglow", cost = Store.GLOW, s = t, color = c }
					app.garage:show(def, t)
					foot.Visible = true
					Shop.foot(foot, trial, undo, buyTrial, draw)
				else
					local fresh = not S().glow
					S().glow = c
					app:show()
					if done and fresh then
						app:buy("item", "glow:on", c)
					elseif done then
						app:look({ glow = c })
					end
				end
			end }) }, if own then nil else label(money(Store.GLOW), { font = "num", ts = 15, ink = C.amb })),
		}
	end
	function draw()
		if gone then
			return
		end
		local at = body.CanvasPosition
		if tab == "best" then
			top.Parent, shelf.Parent = nil, nil
		end
		Ui.fill(body, views[tab]())
		body.CanvasPosition = at
		foot.Visible = trial ~= nil
		if trial then
			Shop.foot(foot, trial, undo, buyTrial, draw)
		end
		drawInfo()
		app:cash()
	end
	app:show()
	draw()
	local el = new("Frame", { size = { 1, 0, 1, 0 } }, { box, Pages.sheet({ Pages.bar(app, "Tune", { flush = true }), strip(TABS, tab, function(v)
		undo()
		run += 1
		was, tab = nil, v
		body.CanvasPosition = Vector2.zero
		app.garage:focus(SHOT[v])
		draw()
	end), body, foot }) })
	return { el = el, shot = SHOT[tab], lift = 0.13, keep = function()
		return { tab = tab, goal = goal }
	end, leave = function()
		gone = true
		run += 1
		undo()
	end }
end
-- The bar with the buy button while something is only tried on.
function Shop.foot(foot, t, undo, buy, draw)
	Ui.fill(foot, {
		new("Frame", { size = { 0, 0, 0, 0 }, auto = "Y", grow = 1, col = 0 }, { label(t.label, { font = "bold", ts = 16, size = { 1, 0, 0, 19 }, auto = "None", trunc = true }), label("Trying it on", { ts = 13.5, ink = C.dim }) }),
		btn("Undo", function()
			undo()
			draw()
		end, { kind = "line", snd = "back" }), btn("Buy " .. money(t.cost), buy, { kind = "red", icon = "cash", snd = "none" }),
	})
end

-- ---------- paint booth ----------
local PAINT = { { "design", "Design", "paint" }, { "colour", "Colours", "target" }, { "finish", "Finish", "star" }, { "words", "Numbers", "num" } }
function Shop.paint(app, a)
	local d = app.d
	local def = CAR[d.cur]
	local tab, slot, trial = a.tab or "design", 1, nil
	local body, foot = Pages.rest({}, { gap = 9 }), new("Frame", { size = { 1, 0, 0, 48 }, row = 8, Visible = false })
	local draw
	local function S()
		return d.cars[d.cur]
	end
	local function undo()
		if trial then
			trial = nil
			app:show()
		end
	end
	local function change(p, quiet: boolean?)
		for k, v in p do
			S().livery[k] = if v == false then nil else v
		end
		app:show()
		if not quiet then
			app:look({ livery = p })
		end
	end
	local views = {}
	function views.design()
		local cells = {}
		for i, k in Looks.DESIGN_ORDER do
			local on, D = S().livery.design == k, Looks.DESIGNS[k]
			local dots = {}
			for j = 1, D.n do
				dots[j] = new("Frame", { bg = Color3.fromHex(S().livery.colors[j]), size = { 0, 14, 0, 14 }, round = "full", line = C.line })
			end
			cells[i] = Ui.press(new("TextButton", { bg = C.ctl, round = 6, col = 6, va = "Center", pad = { 0, 10, 0, 13 }, line = if on then C.red else C.ctl, lw = 2, Name = k }, { label(D.name, { font = "bold", ts = 16.5 }), new("Frame", { auto = "XY", row = 4 }, dots) }), function()
				change({ design = k })
				draw()
			end, { over = C.ctl2 })
		end
		return { new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", grid = { { 0.5, -6 }, 60, 8, 8 } }, cells) }
	end
	function views.colour()
		local V = S().livery
		local n, tabs = Looks.DESIGNS[V.design].n, {}
		slot = math.min(slot, n)
		for i = 1, n do
			tabs[i] = { i, if i == 1 then "Body" else "Colour " .. i }
		end
		return {
			if n > 1 then (Ui.seg(tabs, slot, function(v)
				slot = v
				draw()
			end)) else false,
			Ui.colours({ val = V.colors[slot], on = function(c, done)
				local L = table.clone(S().livery.colors)
				L[slot] = c
				change({ colors = L }, not done)
			end }),
			note(if n > 1 then "Each design has its own set of colours. Pick one above, then its paint." else "Pick a design first if you want more than one colour."),
		}
	end
	function views.finish()
		local L, now = {}, (if trial then trial.s else S()).livery.finish
		for i, k in Looks.FINISH_ORDER do
			local key = "finish:" .. k
			local tag, tone = tagOf(app, key, S().livery.finish == k)
			L[i] = choice(Looks.FINISHES[k].name, nil, tag, tone, now == k, function()
				local cost = Store.itemCost(d, key)
				if cost > 0 then
					local s = copy(S())
					Store.fit(s, key)
					trial = { key = key, label = Looks.FINISHES[k].name .. " paint", cost = cost, s = s }
					app.garage:show(def, s)
				else
					trial = nil
					app:buy("item", key)
					app:show()
				end
				draw()
			end)
		end
		return L
	end
	function views.words()
		local V = S().livery
		local num = if V.num then tonumber(V.num) or 0 else 0
		local plate = new("TextBox", { bg = C.ctl, size = { 1, 0, 0, 44 }, round = 6, font = "num", ts = 20, ink = C.fg, xa = "Center", text = V.plate or "", ClearTextOnFocus = false, PlaceholderText = "No plate", PlaceholderColor3 = C.off, Name = "Plate" })
		plate:GetPropertyChangedSignal("Text"):Connect(function()
			if utf8.len(plate.Text) and utf8.len(plate.Text) :: number > 9 or not utf8.len(plate.Text) then
				plate.Text = plate.Text:sub(1, 9)
			end
		end)
		plate.Focused:Connect(function()
			app.garage:focus("rear")
		end)
		plate.FocusLost:Connect(function()
			plate.Text = plate.Text:upper()
			change({ plate = plate.Text })
		end)
		local sp = V.spon or {}
		local chips = {}
		for i, x in World.SPONSORS do
			if i <= 10 then
				local at = table.find(sp, i)
				chips[i] = Ui.press(new("TextButton", { bg = Color3.fromHex(x[2]), round = 6, line = if at then C.red else C.line, lw = if at then 3 else 1, Name = x[1] }, { label(x[1], { font = "logo", ts = 15, ink = Color3.fromHex(x[3]), size = { 1, 0, 1, 0 }, auto = "None", xa = "Center" }) }), function()
					local L = table.clone(S().livery.spon or {})
					local k = table.find(L, i)
					if k then
						-- a pair of the same maker stands for one alone
						L = if #L == 2 and L[1] ~= L[2] then { L[3 - k], L[3 - k] } else {}
					else
						L = if #L == 0 or L[1] == L[2] and #L == 2 then (if #L == 0 then { i, i } else { L[1], i }) else { L[2], i }
					end
					change({ spon = if #L == 0 then false else L })
					app.garage:focus("side")
					draw()
				end)
			end
		end
		return {
			section("Race number", { Ui.stepper(if num > 0 then "Number" else "No number", num, 0, 99, function(v)
				change({ num = if v > 0 then tostring(v) else false })
				app.garage:focus("side")
			end) }),
			section("Number plate", { plate, note("Other players can read it, so Roblox checks the words.") }), section("Sponsors", { new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", grid = { { 0.5, -6 }, 40, 8, 8 } }, chips), note("Up to two at a time.") }),
		}
	end
	function draw()
		local at = body.CanvasPosition
		Ui.fill(body, views[tab]())
		body.CanvasPosition = at
		foot.Visible = trial ~= nil
		if trial then
			Shop.foot(foot, trial, undo, function()
				local t = trial
				if not Store.can(d, t.cost) then
					app:broke(t.cost)
				elseif app:buy("item", t.key) then
					trial = nil
					app:show()
					Ui.toast(t.label .. " fitted", "good")
					draw()
				end
			end, draw)
		end
		app:cash()
	end
	app:show()
	draw()
	local views_ = { { "side", "Side" }, { "front", "Front" }, { "rear", "Back" }, { "top", "Top" } }
	local el = new("Frame", { size = { 1, 0, 1, 0 } }, {
		new("Frame", { size = { 0, 270, 0, 40 }, pos = { 0, 14, 1, -14 }, at = { 0, 1 } }, { (Ui.seg(views_, "side", function(v)
			app.garage:focus(v)
		end)) }),
		Pages.sheet({ Pages.bar(app, "Paint", { flush = true }), strip(PAINT, tab, function(v)
			undo()
			tab = v
			body.CanvasPosition = Vector2.zero
			draw()
		end), body, foot }),
	})
	return { el = el, shot = "side", keep = function()
		return { tab = tab }
	end, leave = undo }
end
Shop.floor, Shop.SWAPS = floor, SWAPS

return Shop
