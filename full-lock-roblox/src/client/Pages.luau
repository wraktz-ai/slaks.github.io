--!nonstrict
-- The menu pages apart from the garage, the tuning shop and the paint booth: home, career, quick race, results, pause, settings and so on.
-- A page is a function (app, arg) that returns { el, solid = dark ground, shot = view of the car, back, leave, keep }.
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Util = require(Shared.Util)
local Physics = require(Shared.Physics)
local Career = require(Shared.Career)
local Store = require(Shared.Store)
local Tuner = require(Shared.Tuner)
local Net = require(Shared.Net)
local Courses = require(Shared.Data.Courses)
local Outlines = require(Shared.Data.Outlines)
local Credits = require(Shared.Data.Credits)
local Ui = require(script.Parent.Ui)
local Drive = require(script.Parent.Drive)
local Snd = require(script.Parent.Snd)
local new, label, btn, C, clamp, fmt, money = Ui.new, Ui.label, Ui.btn, Ui.C, Util.clamp, Util.fmt, Util.money
local CAR, CARS, max, min, round = Physics.CAR, Physics.CARS, math.max, math.min, Util.round
local EVENTS, SERIES, EVENT, KINDS = Career.EVENTS, Career.SERIES, Career.EVENT, Career.KINDS
local TRACK = {}
for _, t in Courses.TRACKS do
	TRACK[t.id] = t
end
TRACK.strip, TRACK.meet = Courses.STRIP, Courses.MEET
local MILES = { [201] = "Eighth mile", [402] = "Quarter mile", [805] = "Half mile" }
local SOFT = Color3.fromHex("#c4cbca")
local MEDAL = { [0] = "No medal", "Bronze", "Silver", "Gold" }

local Pages = { TRACK = TRACK, MILES = MILES }

-- ---------- pieces ----------
-- The bar at the top: way back, title, and whatever belongs on the right. Starts to the right of Roblox's own buttons.
function Pages.bar(app, title: string, o): any
	o = o or {}
	local cash = if o.cash == false then nil elseif Store.free(app.d) then label("Sandbox", { font = "bold", ts = 16, ink = C.amb }) else Ui.money(app.d.cash)
	app.cashEl = cash
	return new("Frame", { size = { 1, 0, 0, 54 }, row = 4, pad = if o.flush then { 4, 0, 0, 0 } else { 4, 16, 0, max(8, Ui.lead()) }, z = 3 }, {
		if o.back == false then false else Ui.iconBtn("back", function()
			app:back()
		end, { snd = "none", s = 24 }),
		label(title, { font = "bold", ts = 23 }), Ui.gap(), if o.right then o.right else false, if o.right and cash then new("Frame", { size = { 0, 8, 0, 1 } }) else false, cash or false,
	})
end
-- A page of its own with a dark ground.
local function page(app, title: string, o, kids): any
	local el = new("Frame", { size = { 1, 0, 1, 0 }, col = 0 }, { Pages.bar(app, title, o) })
	for i, k in kids do
		k.LayoutOrder = i + 1
		k.Parent = el
	end
	return el
end
-- A sheet at the right side, with the car or the road to be seen beside it.
function Pages.sheet(kids, wide: number?): any
	local w = clamp(Ui.W * (wide or 0.44), 330, 480)
	return new("Frame", { bg = C.pan, alpha = 0.06, size = { 0, w, 1, 60 }, pos = { 1, 0, 0.5, 0 }, at = { 1, 0.5 }, Name = "Sheet", Active = true }, { new("Frame", { size = { 1, 0, 1, -60 }, pos = { 0, 0, 0, 30 }, col = 0, pad = { 0, 18, 10, 18 } }, kids) })
end
local function rest(kids, o): any
	o = o or {}
	o.size, o.grow, o.col, o.pad = { 1, 0, 0, 0 }, 1, o.gap or 8, o.pad or { 4, 8, 14, 2 }
	o.gap = nil
	return Ui.scroll(o, kids)
end
Pages.rest = rest
local function field(title: string, x): any
	return new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 5 }, { label(title, { font = "semi", ts = 15.5 }), x })
end
-- Darkens the lower part of a picture, so words can be read on it.
local function dusk(): any
	return new("Frame", { bg = C.bg, size = { 1, 0, 0.62, 0 }, pos = { 0, 0, 1, 0 }, at = { 0, 1 }, round = 6, z = 2 }, { new("UIGradient", { Rotation = 90, Transparency = NumberSequence.new(1, 0.15) }) })
end
local function total(d): number
	local n = 0
	for _, e in EVENTS do
		n += d.stars[e.id] or 0
	end
	return n
end
local function levels(items)
	local L = {}
	for i, k in items do
		L[i] = { k[1], k[2] }
	end
	return L
end

-- ---------- home ----------
function Pages.home(app)
	local d, def = app.d, CAR[app.d.cur]
	local e = Career.next(d.stars)
	local el = new("Frame", { size = { 1, 0, 1, 0 } })
	local done = (d.stars[Career.MAIN[#Career.MAIN].id] or 0) > 0
	local strip = 1
	for i, s in SERIES do
		if s.id == "drag" then
			strip = i
		end
	end
	local others = #app.crowd - 1
	-- the menu on the left
	local function slab(text: string, sub: string, first: boolean, fn)
		local mark = new("Frame", { bg = C.red, size = { 0, 4, 0.62, 0 }, pos = { 0, 0, 0.5, 0 }, at = { 0, 0.5 }, Visible = first })
		local t = label(text, { font = "bold", ts = if first then 27 else 22, ink = if first then C.fg else SOFT })
		local b = new("TextButton", { size = { 1, 0, 0, if first then 50 else 44 }, Name = text }, { mark, new("Frame", { size = { 1, -17, 1, 0 }, pos = { 0, 17, 0, 0 }, row = 13 }, { t, label(sub, { ts = 15, ink = C.dim }) }) })
		b.MouseEnter:Connect(function()
			mark.Visible, t.TextColor3 = true, C.fg
		end)
		b.MouseLeave:Connect(function()
			mark.Visible, t.TextColor3 = first, if first then C.fg else SOFT
		end)
		return Ui.press(b, fn)
	end
	local low = Ui.H < 372
	new("Frame", { size = { 0, min(470, Ui.W * 0.56), 1, 0 }, pos = { 0, 26, 0, 0 }, col = if low then 0 else 1, va = "Bottom", pad = { 60, 0, 16, 0 }, z = 2 }, {
		slab("Career", if done then `{total(d)} of {#EVENTS * 3} stars` else `Next: {e.name}, {e.series.name}`, true, function()
			app:go("career")
		end),
		slab("Quick race", "Any track, any mode", false, function()
			app:go("quick")
		end),
		slab("Car meet", if others > 0 then (if others == 1 then "One other player is here" else others .. " other players are here") else "Show off and race other players", false, function()
			app:go("meet")
		end),
		slab("Drag strip", "Quarter-mile duels", false, function()
			app:go("career", { si = strip })
		end),
		new("Frame", { size = { 1, 0, 0, 58 }, row = 8, pad = { 12, 0, 0, 0 } }, {
			btn("Garage", function()
				app:go("garage")
			end, { icon = "car" }),
			btn("Tune", function()
				app:go("tune")
			end, { icon = "wrench" }),
			btn("Paint", function()
				app:go("paint")
			end, { icon = "paint" }),
		}),
	}).Parent = el
	label("FULL LOCK", { font = "logo", ts = 38, pos = { 0, max(26, Ui.lead() + 6), 0, 7 }, z = 2 }).Parent = el
	-- money and settings at the top right, the car's name plate below
	new("Frame", { bg = C.bg, alpha = 0.3, auto = "XY", pos = { 1, -12, 0, 10 }, at = { 1, 0 }, round = 6, row = 4, pad = { 0, 2, 0, 14 }, z = 2 }, {
		if Store.free(d) then label("Sandbox", { font = "bold", ts = 16, ink = C.amb }) else Ui.money(d.cash, 19),
		Ui.iconBtn("gear", function()
			app:go("settings")
		end),
	}).Parent = el
	Ui.press(new("TextButton", { bg = C.bg, alpha = 0.3, auto = "XY", pos = { 1, -12, 1, -14 }, at = { 1, 1 }, round = 6, row = 14, pad = { 8, 14, 9, 14 }, z = 2, Name = "Plate" }, { Ui.heading(def, { big = true }), Ui.badge(Store.rating(d)) }), function()
		app:go("garage")
	end).Parent = el
	return { el = el, shot = "home", shift = 0.24, shade = "left", back = function()
		return false
	end }
end

-- ---------- career ----------
local function goalText(app, e)
	local b = e.who or e.series.boss
	if e.boss and (e.kind == "drag" or e.kind == "race") then
		return { { 3, if app.d.cars[b.car] then `Beat {b.name}` else `Beat {b.name} and take the {CAR[b.car].name}` } }
	elseif e.kind == "drag" then
		return { { 3, "Win by 4 car lengths" }, { 2, "Win by 2 car lengths" }, { 1, `Beat {b.name}` } }
	elseif e.kind == "race" then
		return { { 3, "Win" }, { 2, "Finish 2nd" }, { 1, "Finish 3rd" } }
	end
	local lost = min(5, app.d.lost[e.id] or 0)
	if e.kind == "drift" then
		local out = {}
		for i, g in Career.eventCfg(e, lost).goals do
			table.insert(out, 1, { i, fmt(g) .. " points" })
		end
		return out
	elseif e.kind == "tandem" then
		return { { 3, "Win by 12 or more" }, { 2, "Win on the judges’ cards" } }
	end
	return { { 3, "Match the reference lap" }, { 2, `Within {round((Drive.MEDALS[2] - 1) * 100)}%` }, { 1, `Within {round((Drive.MEDALS[1] + 0.025 * lost - 1) * 100)}%` } }
end
local function metaText(e): string
	local L = {}
	if e.kind == "drag" then
		local b = e.who or e.series.boss
		L = { `{b.name}, {CAR[b.car].name}`, MILES[round(e.d)] }
		if e.pro then
			table.insert(L, "Pro tree")
		end
	else
		local laps = if e.kind == "drift" then Career.driftLaps(e.track) else e.laps
		L = { KINDS[e.kind].name }
		if laps then
			table.insert(L, laps .. (if laps > 1 then " laps" else " lap"))
		end
		if e.kind == "race" and not e.boss then
			table.insert(L, (e.n + 1) .. " cars")
		end
		if e.track ~= e.series.track or e.rev then
			table.insert(L, TRACK[e.track].name .. (if e.rev then ", reversed" else ""))
		end
	end
	return table.concat(L, " · ")
end
function Pages.start(app, e)
	local c = Career.eventCfg(e, app.d.lost[e.id])
	if e.kind == "drift" and not app.d.seen.tut then
		c.tips = Pages.lessons(app)
		c.taught = function()
			app:seen("tut", 1)
		end
	end
	app:drive(c)
end
-- The first drift run explains itself one step at a time.
function Pages.lessons(app)
	local touch, held = app.input.touch, 0
	return {
		{ t = if app.opt.autogas then "The car drives itself forward. You steer." elseif touch then "Hold GAS to pull away." else "Hold W to pull away.", done = function(s)
			return s.me.car:speed() > 9
		end },
		{ t = `Steer into the bend and tap {if touch then "the handbrake" else "Space"}.`, max = 40, done = function(s)
			return math.abs(s.me.car.beta) > 0.4 and s.me.car:speed() > 6
		end },
		{ t = "Stay on the gas and keep steering into the bend to hold the slide.", max = 45, done = function(s)
			held = if math.abs(s.me.car.beta) > 0.25 and s.me.car:speed() > 6 then held + 1 else 0
			return held > 100
		end },
		{ t = "Yellow poles are clipping points. Slide past as close as you dare.", max = 14, done = function(s)
			return s.score.clips > 0
		end },
		{ t = "Straighten up for a moment to bank your points.", max = 12, done = function(s)
			return s.score.total > 0
		end },
	}
end
function Pages.career(app, a)
	local d = app.d
	local st, all = d.stars, Store.free(d)
	local si = a.si or (if a.id then EVENT[a.id].si else Career.next(st).si)
	local S, my, open = SERIES[si], Store.rating(d), a.id
	local mine = {}
	for _, e in EVENTS do
		mine[e.si] = mine[e.si] or {}
		table.insert(mine[e.si], e)
	end
	if not open then
		for _, e in mine[si] do
			if Career.isOpen(e, st, all) and not ((st[e.id] or 0) > 0) then
				open = e.id
				break
			end
		end
	end
	local nav = {}
	for i, s in SERIES do
		local n, lock = 0, not Career.isOpen(mine[i][1], st, all)
		for _, e in mine[i] do
			n += st[e.id] or 0
		end
		local on = i == si
		nav[i] = Ui.press(new("TextButton", { bg = C.ctl, alpha = if on then 0 else 1, size = { 1, 0, 0, 44 }, round = 6, row = 6, pad = { 0, 12, 0, 12 }, Name = s.name }, { label(s.name, { font = "semi", ts = 17, ink = if on then C.fg else C.dim }), Ui.gap(), if lock then Ui.icon("lock", 15, C.off) else label(`{n}/{#mine[i] * 3}`, { font = "num", ts = 14, ink = if on then C.amb else C.dim }) }), function()
			app:refresh({ si = i })
		end)
	end
	local list = new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 0 })
	local function draw()
		local rows = {}
		for _, e in mine[si] do
			local ok, on, got = Career.isOpen(e, st, all), open == e.id, st[e.id] or 0
			local head = new("TextButton", { size = { 1, 0, 0, 54 }, row = 12, Active = ok, Selectable = ok, Name = e.name }, {
				Ui.icon(if ok then KINDS[e.kind].icon else "lock", 22, if ok then (if e.boss then C.red else C.fg) else C.off),
				new("Frame", { size = { 0, 0, 0, 0 }, auto = "Y", grow = 1, col = 0 }, { label(e.name, { font = "bold", ts = 18, ink = if ok then C.fg else C.off }), label(metaText(e), { ts = 14, ink = if ok then C.dim else C.off, size = { 1, 0, 0, 17 }, auto = "None", trunc = true }) }),
				Ui.stars(got, 3, 14), label(money(e.pay), { font = "num", ts = 15, ink = if ok then C.amb else C.off, size = { 0, 70, 0, 24 }, auto = "None", xa = "Right" }),
			})
			if ok then
				Ui.press(head, function()
					open = if on then nil else e.id
					draw()
				end)
			else
				head.AutoButtonColor, head.Text = false, ""
			end
			local more = false
			if on and ok then
				local goals, low = {}, my < e.r - 14
				for i, g in goalText(app, e) do
					goals[i] = new("Frame", { size = { 1, 0, 0, 22 }, row = 10 }, { Ui.stars(g[1], 3, 13), label(g[2], { ts = 15 }) })
				end
				local b = e.who or e.series.boss
				if S.side and b then
					table.insert(goals, 1, label(`“{b.line}” {b.name}`, { ts = 15, ink = C.dim, wrapped = true }))
				end
				table.insert(goals, label(`Suggested rating {e.r}. Yours is {my}.`, { ts = 14, ink = if low then C.bad else C.dim }))
				more = new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", row = 12, pad = { 0, 0, 14, 34 } }, {
					new("Frame", { size = { 0, 0, 0, 0 }, auto = "Y", grow = 1, col = 4 }, goals),
					if low then btn("Upgrade", function()
						app:go("tune", { goal = Tuner.goalOf(e.kind) })
					end, { kind = "line" }) else false,
					btn("Start", function()
						Pages.start(app, e)
					end, { kind = "go", w = 82 }),
				})
			end
			table.insert(rows, new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 0 }, { new("Frame", { bg = C.line, size = { 1, 0, 0, 1 } }), head, more }))
		end
		Ui.fill(list, rows)
	end
	draw()
	local boss = S.boss
	local el = page(app, "Career", { right = new("Frame", { auto = "XY", row = 5 }, { Ui.icon("star", 16, C.amb), label(`{total(d)}/{#EVENTS * 3}`, { font = "num", ts = 18 }) }) }, {
		new("Frame", { size = { 1, 0, 0, 0 }, grow = 1, row = 18, va = "Top", pad = { 0, 14, 0, max(12, 20) } }, {
			Ui.scroll({ size = { 0, 196, 1, 0 }, col = 2, pad = { 0, 6, 12, 0 } }, nav),
			Ui.scroll({ size = { 0, 0, 1, 0 }, grow = 1, col = 8, pad = { 0, 10, 14, 0 } }, {
				new("Frame", { size = { 1, 0, 0, 64 }, row = 12 }, { new("Frame", { size = { 0, 0, 0, 0 }, auto = "Y", grow = 1, col = 1 }, { label(S.name, { font = "bold", ts = 26 }), label(S.blurb, { ts = 15.5, ink = C.dim, wrapped = true }) }), Ui.course(S.track, false, 58, C.white, 2.2) }),
				if S.side then false else new("Frame", { bg = C.ctl, size = { 1, 0, 0, 0 }, auto = "Y", round = 6, row = 14, pad = { 8, 14, 8, 10 } }, { Ui.pic("pic_cars", boss.car, { size = { 0, 110, 0, 44 } }), new("Frame", { size = { 0, 0, 0, 0 }, auto = "Y", grow = 1, col = 2 }, { label(`“{boss.line}”`, { font = "semi", ts = 16, wrapped = true }), label(`{boss.name}, {CAR[boss.car].make} {CAR[boss.car].name}`, { ts = 14, ink = C.dim, wrapped = true }) }) }),
				list,
			}),
		}),
	})
	return { el = el, solid = true, keep = function()
		return { si = si, id = open }
	end }
end

-- ---------- quick race ----------
local LEVELS = { easy = { k = 0.93, s = 0.35, t = 0.2, b = 0.26, p = 0.82, e = 1.07 }, medium = { k = 1, s = 0.6, t = 0.5, b = 0.18, p = 0.92, e = 1.03 }, hard = { k = 1.05, s = 0.92, t = 0.88, b = 0.06, p = 1, e = 1.004 } }
local HARD = { { "easy", "Easy" }, { "medium", "Medium" }, { "hard", "Hard" } }
local MODES = { "race", "drift", "tandem", "time", "drag", "free" }
local DISTS = { { 201.17, "1/8 mile" }, { 402.34, "1/4 mile" }, { 804.67, "1/2 mile" } }
local HOW = {
	race = "First over the line. Grip driving, no drift points.", drift = "Hold slides, link corners and brush the poles for points.", tandem = "Lead one pass, chase the next. Judges score both.",
	time = "Beat the reference lap set for your car.", free = "No clock, no rivals. Drive until you have had enough. Others on this server who picked the same track drive with you.",
}
-- Rivals are picked to match the car as it will be driven.
local function myRating(app, mode: string): number
	local d = app.d
	local s, g = d.cars[d.cur], if app.opt.autotune then Tuner.goalOf(mode) else nil
	if g then
		s = table.clone(s)
		s.parts = Tuner.fitted(d.cars[d.cur], g)
	end
	return Physics.rating(CAR[d.cur], s)
end
function Pages.quickCfg(app, q)
	local seed = math.random(1, 1e6)
	if q.mode == "drag" then
		local c: any, l = { mode = "drag", track = "strip", dist = q.dist, pro = q.pro, quick = true }, LEVELS[q.dlv]
		if l then
			c.rivals, c.edge = Career.rivals(1, myRating(app, "drag"), seed, l.s), l.e
		end
		return c
	end
	local l, r = LEVELS[q.lv] or LEVELS.medium, myRating(app, q.mode)
	local laps = if (q.laps or 0) > 0 then q.laps elseif q.mode == "drift" then Career.driftLaps(q.track) else TRACK[q.track].laps
	local c: any = { mode = q.mode, track = q.track, rev = q.rev, laps = laps, quick = true }
	if q.mode == "race" then
		c.rivals, c.band, c.pace = Career.rivals(q.n, r * l.k, seed, l.s), l.b, l.p
	elseif q.mode == "drift" then
		c.goals = Career.driftGoals(q.track, laps)
	elseif q.mode == "tandem" then
		local v = Career.rivals(1, r, seed, l.t)[1]
		v.skill = l.t
		c.rivals = { v }
	end
	return c
end
function Pages.quick(app)
	local d, q = app.d, { mode = "race", track = "minami", rev = false, laps = 0, n = 4, lv = "medium", dist = 402.34, pro = false, dlv = "medium" }
	for k, v in d.quick do
		if type(q[k]) == type(v) then
			q[k] = v
		end
	end
	if not TRACK[q.track] or not table.find(MODES, q.mode) then
		q.track, q.mode = "minami", "race"
	end
	local function save()
		d.quick = table.clone(q)
		app:keep({ quick = d.quick })
	end
	local left, body = new("Frame", { size = { 0, 0, 1, 0 }, grow = 1 }), rest({}, { gap = 9, pad = { 0, 6, 4, 0 } })
	local map, opts
	local function record(mode: string, id: string): string?
		local b = d.best[Store.key(mode, id, q.rev)]
		return if b then (if mode == "drift" then fmt(b.v) else Util.time(b.v)) else nil
	end
	function map()
		if q.mode == "drag" then
			local rows = {}
			for i, x in DISTS do
				local b = d.best["drag:" .. round(x[1])]
				rows[i] = new("Frame", { size = { 1, 0, 0, 24 }, row = 8 }, { label(x[2], { ts = 16, ink = C.dim }), Ui.gap(), if b and CAR[b.car] then label(CAR[b.car].name, { ts = 14, ink = C.dim }) else false, label(if b then string.format("%.3f s", b.v) else "No run yet", { font = "num", ts = 17 }) })
			end
			table.insert(rows, 1, new("Frame", { size = { 1, 0, 0, 190 }, round = 6, clip = true, bg = C.ctl }, { Ui.pic("pic_tracks", "strip", { size = { 1, 0, 1, 0 }, round = 6, ScaleType = Enum.ScaleType.Crop }), dusk(), label(TRACK.strip.name, { font = "bold", ts = 21, pos = { 0, 14, 1, -30 }, at = { 0, 1 }, z = 3 }), label(TRACK.strip.place, { ts = 14, pos = { 0, 14, 1, -11 }, at = { 0, 1 }, z = 3 }) }))
			Ui.empty(left)
			Ui.scroll({ col = 8, pad = { 0, 8, 12, 0 } }, rows).Parent = left
			return
		end
		local cards = {}
		for i, t in Courses.TRACKS do
			local on, best = t.id == q.track, record(q.mode, t.id)
			local pic = Ui.pic("pic_tracks", t.id, { size = { 1, 0, 1, 0 }, round = 6, ScaleType = Enum.ScaleType.Crop, ImageColor3 = if on then C.white else Color3.fromRGB(190, 190, 190) })
			cards[i] = Ui.press(new("TextButton", { bg = C.ctl, round = 6, line = if on then C.red else C.ctl, lw = 2.5, Name = t.name }, {
				pic, dusk(),
				new("Frame", { auto = "XY", pos = { 0, 10, 1, -8 }, at = { 0, 1 }, col = 0, z = 3 }, { label(t.name, { font = "bold", ts = 17 }), label(string.format("%s, %.1f km", t.kind, Outlines[t.id].len / 1000), { ts = 13.5 }) }),
				Ui.course(t.id, q.rev, 40, C.white, 1.9, { pos = { 1, -8, 0, 8 }, at = { 1, 0 }, z = 3 }),
				if best then new("Frame", { auto = "XY", pos = { 1, -9, 1, -9 }, at = { 1, 1 }, row = 4, z = 3 }, { Ui.icon("star", 11, C.amb), label(best, { font = "num", ts = 13 }) }) else false,
			}), function()
				q.track, q.laps = t.id, 0
				save()
				map()
				opts()
			end)
		end
		Ui.empty(left)
		Ui.scroll({ grid = { { 0.5, -7 }, clamp((Ui.W * 0.6 - 40) / 2 * 0.56, 96, 170), 10, 10 }, pad = { 2, 8, 12, 2 } }, cards).Parent = left
	end
	local function laps(small: boolean?)
		return Ui.stepper("Laps", if q.laps > 0 then q.laps elseif q.mode == "drift" then Career.driftLaps(q.track) else TRACK[q.track].laps, 1, 9, function(v)
			q.laps = v
			save()
		end, small)
	end
	local function rivals(small: boolean?)
		return Ui.stepper("Rivals", q.n, 1, 5, function(v)
			q.n = v
			save()
		end, small)
	end
	function opts()
		local m, L = q.mode, {}
		if m == "drag" then
			L = {
				(Ui.seg(DISTS, q.dist, function(v)
					q.dist = v
					save()
				end)),
				(Ui.seg({ { "solo", "Solo" }, HARD[1], HARD[2], HARD[3] }, q.dlv, function(v)
					q.dlv = v
					save()
					opts()
				end)),
				(Ui.seg({ { false, "Sportsman tree" }, { true, "Pro tree" } }, q.pro, function(v)
					q.pro = v
					save()
				end)),
				label(if q.dlv == "solo" then "You against the clock, for the best time your car can do." else "Warm the tyres, leave on green and hit every shift.", { ts = 15, ink = C.dim, wrapped = true }),
			}
		else
			L = {
				(Ui.seg({ { false, "Forward" }, { true, "Reverse" } }, q.rev, function(v)
					q.rev = v
					save()
					map()
				end)),
				if m == "race" and Ui.H < 460 then new("Frame", { size = { 1, 0, 0, 58 }, row = 12 }, { laps(true), rivals(true) }) elseif m == "race" or m == "drift" or m == "time" then laps() else false,
				if m == "race" and Ui.H >= 460 then rivals() else false,
				if m == "race" or m == "tandem" then (Ui.seg(levels(HARD), q.lv, function(v)
					q.lv = v
					save()
				end)) else false,
				if m == "race" and Ui.H < 460 then false else label(HOW[m], { ts = 15, ink = C.dim, wrapped = true }),
				if m == "time" or m == "drift" then btn("Best of all players", function()
					Pages.tops(m, q.track, q.rev)
				end, { kind = "line", icon = "star", h = 38, ts = 15 }) else false,
			}
		end
		Ui.fill(body, L)
	end
	local tabs = {}
	for i, k in MODES do
		tabs[i] = { k, KINDS[k].name, KINDS[k].icon }
	end
	map()
	opts()
	local def = CAR[d.cur]
	local el = page(app, "Quick race", {}, {
		new("Frame", { size = { 1, 0, 0, 46 }, pad = { 0, 16, 6, 16 } }, { (Ui.seg(tabs, q.mode, function(v)
			q.mode, q.laps = v, 0
			save()
			map()
			opts()
		end, { ts = 15.5 })) }),
		new("Frame", { size = { 1, 0, 0, 0 }, grow = 1, row = 16, va = "Top", pad = { 4, 16, 0, 16 } }, {
			left,
			new("Frame", { size = { 0.36, 0, 1, 0 }, col = 6 }, {
				body,
				new("Frame", { size = { 1, 0, 0, 104 }, row = 10, pad = { 0, 4, 8, 0 } }, {
					Ui.press(new("TextButton", { size = { 0, 0, 0, 70 }, grow = 1, col = 5, va = "Center" }, { Ui.heading(def), Ui.badge(Store.rating(d)) }), function()
						app:go("garage")
					end),
					btn("Start", function()
						app:drive(Pages.quickCfg(app, q))
					end, { kind = "go", w = 88 }),
				}),
			}),
		}),
	})
	return { el = el, solid = true }
end
-- The ten best of everybody who has ever played.
function Pages.tops(mode: string, track: string, rev: boolean)
	local list = new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 2 }, { label("Looking it up", { ts = 16, ink = C.dim }) })
	task.spawn(function()
		local good, L = pcall(function()
			return Net.Top:InvokeServer(mode, track, rev)
		end)
		local rows = {}
		for i, x in if good and L then L else {} do
			rows[i] = new("Frame", { size = { 1, 0, 0, 23 }, row = 10 }, { label(tostring(i), { font = "num", ts = 15, ink = C.dim, size = { 0, 22, 0, 20 }, auto = "None" }), label(x.name, { font = "semi", ts = 16 }), Ui.gap(), label(if mode == "drift" then fmt(x.v) else Util.time(x.v), { font = "num", ts = 16 }) })
		end
		if #rows == 0 then
			rows[1] = label("Nobody is on the list yet. Be the first.", { ts = 16, ink = C.dim, wrapped = true })
		end
		if list.Parent then
			Ui.fill(list, rows)
		end
	end)
	Ui.ask({ title = `{KINDS[mode].name}, {TRACK[track].name}{if rev then ", reversed" else ""}`, body = list, yes = "Done", no = false })
end

-- ---------- the meet ----------
local WHAT = { garage = "In the garage", meet = "At the meet" }
function Pages.meet(app)
	local list = rest({}, { gap = 0 })
	local function draw()
		local rows = {}
		for _, x in app.crowd do
			if x.slot ~= app.slot then
				local t = string.match(x.at, "^free:(%l+)$")
				local def = CAR[x.id]
				table.insert(rows, new("Frame", { size = { 1, 0, 0, 58 }, row = 12 }, {
					Ui.pic("pic_cars", x.id, { size = { 0, 92, 0, 37 } }),
					new("Frame", { size = { 0, 0, 0, 0 }, auto = "Y", grow = 1, col = 0 }, { label(x.name, { font = "bold", ts = 17 }), label((if def then def.name .. ". " else "") .. (WHAT[x.at] or if t then "Free run, " .. TRACK[t].name else "In a race"), { ts = 14, ink = C.dim }) }),
					Ui.badge(x.r),
					if t then btn("Join", function()
						app:drive({ mode = "free", track = t, laps = 0 })
					end, { h = 38 }) else false,
				}))
			end
		end
		if #rows == 0 then
			table.insert(rows, label("You are the only one on this server so far. The regulars are always there.", { ts = 16, ink = C.dim, wrapped = true, pad = { 8, 0, 8, 0 } }))
		end
		Ui.fill(list, rows)
	end
	draw()
	local function line(icon: string, text: string)
		return new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", row = 12 }, { Ui.icon(icon, 21, C.dim), label(text, { ts = 15.5, wrapped = true, size = { 0, 0, 0, 0 }, grow = 1 }) })
	end
	local el = page(app, "Car meet", {}, {
		new("Frame", { size = { 1, 0, 0, 0 }, grow = 1, row = 20, va = "Top", pad = { 4, 18, 0, 20 } }, {
			new("Frame", { size = { 0.46, 0, 1, 0 }, col = 10 }, {
				new("Frame", { bg = C.ctl, size = { 1, 0, 0, clamp(Ui.H - 260, 90, 260) }, round = 6, clip = true }, { Ui.pic("pic_tracks", "meet", { size = { 1, 0, 1, 0 }, round = 6, ScaleType = Enum.ScaleType.Crop }), dusk(), label("Kaminari Parking", { font = "bold", ts = 20, pos = { 0, 14, 1, -28 }, at = { 0, 1 }, z = 3 }), label("Rest area under the bay expressway, Yokohama", { ts = 14, pos = { 0, 14, 1, -10 }, at = { 0, 1 }, z = 3 }) }),
				line("people", "Everybody on this server ends up in the same lot."), line("star", "Drive up to a car to look at it and give it respect."), line("flag", "Call a race. Whoever wants to joins, and all start together."),
				Ui.gap(), new("Frame", { size = { 1, 0, 0, 58 }, pad = { 0, 0, 12, 0 }, row = 0 }, { btn("Roll in", function()
					app:meet()
				end, { kind = "red", icon = "car", grow = 1 }) }),
			}),
			new("Frame", { size = { 0, 0, 1, 0 }, grow = 1, col = 4 }, { label("On this server", { font = "bold", ts = 18 }), list }),
		}),
	})
	return { el = el, solid = true, crowd = draw }
end

-- ---------- settings ----------
local function songBar(): any
	local name = label(Snd.title or "", { font = "semi", ts = 15.5, size = { 0, 0, 0, 20 }, auto = "None", grow = 1, trunc = true })
	return new("Frame", { bg = C.ctl, size = { 1, 0, 0, 44 }, round = 6, row = 10, pad = { 0, 2, 0, 14 } }, { Ui.icon("note", 17, C.dim), name, Ui.iconBtn("skip", function()
		Snd.music(nil, true)
		name.Text = Snd.title or ""
	end, { s = 19 }) })
end
local function steering(app, fn): any
	local L = { { "pads", "Arrows" }, { "stick", "Slider" }, { "tilt", "Tilt" } }
	return (Ui.seg(L, app.opt.steer, function(v)
		app:set("steer", v)
		if fn then
			fn()
		end
	end))
end
local HELP = { { 1, "Full" }, { 0.5, "Half" }, { 0, "Off" } }
local function cams()
	local L = {}
	for i, c in Drive.CAMS do
		L[i] = { i - 1, c }
	end
	return L
end
function Pages.settings(app)
	local o = app.opt
	local function save(k: string)
		return function(v)
			app:set(k, v)
		end
	end
	local function vol(k: string, t: string)
		return (Ui.slider({ label = t, val = o[k], on = function(v)
			o[k] = v
			Snd.set(o)
		end, done = save(k) }))
	end
	local function fine(t: string)
		return label(t, { ts = 14, ink = C.dim, wrapped = true })
	end
	local function sec(title: string, kids)
		table.insert(kids, 1, label(title, { font = "bold", ts = 21 }))
		return new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 9, pad = { 4, 0, 16, 0 } }, kids)
	end
	local left = {
		sec("Driving", {
			if app.input.touch then field("Steering", steering(app)) else false,
			field("Driving help", (Ui.seg(HELP, o.assist, save("assist")))), fine("Full catches slides for you, follows the road and, in races, brakes for corners."),
			Ui.toggle("Automatic gas", o.autogas, save("autogas"), "The car accelerates by itself. You steer and brake."),
			Ui.toggle("Best tune in every event", o.autotune, save("autotune"), "Sets your car up for each track by itself. Free runs keep your own set-up."),
			Ui.toggle("Manual gears", o.manual, save("manual"), "Adds shift buttons. E and Q on a keyboard."),
			if app.input.touch then Ui.toggle("Swap sides", o.flip, save("flip"), "Pedals on the left, steering on the right.") else false,
			if app.input.touch then (Ui.slider({ label = "Size of the buttons", min = 0.7, max = 1.5, step = 0.05, val = o.size, done = save("size") })) else false,
			if app.input.touch then (Ui.slider({ label = "How dark the buttons are", min = 0.15, max = 1, step = 0.05, val = o.see, done = save("see") })) else false,
			fine(if app.input.touch then "A gamepad works too." else "Keyboard: arrows or WASD to drive, Space for the handbrake, Shift for nitro, C for the camera, R to reset, P to pause. Gamepads work too."),
		}),
		sec("Credits", { btn("Who made what", function()
			app:go("credits")
		end, { kind = "line", icon = "star" }), fine("Every maker and model in the game is invented. Full Lock is a fan-made game and is not connected to any car maker.") }),
	}
	local right = {
		sec("Sound", { vol("master", "Volume"), vol("engine", "Engine"), vol("fx", "Tyres and hits"), vol("music", "Music"), songBar() }),
		sec("Picture", {
			field("Detail", (Ui.seg({ { "auto", "Auto" }, { "low", "Low" }, { "med", "Medium" }, { "high", "High" } }, o.quality, function(v)
				app:set("quality", v)
				app:setQuality()
			end))),
			field("Speed in", (Ui.seg({ { "kmh", "km/h" }, { "mph", "mph" } }, o.unit, save("unit")))), field("Camera", (Ui.seg(cams(), o.cam, save("cam")))),
			Ui.toggle("Camera shake", o.shake, save("shake")), Ui.toggle("Vibration", o.buzz, save("buzz")),
		}),
		sec("Game", {
			Ui.toggle("Sandbox", o.sandbox, function(v)
				app:buy("sandbox", v)
				app:refresh()
			end, "Everything is free and every event is open. Nothing bought, won or sold in it is kept when it is turned off."),
			btn("Start over", function()
				if Ui.ask({ title = "Start over?", text = "This erases your cars, cash, paint and records. It cannot be undone.", yes = "Erase everything" }) and app:buy("reset") then
					app:go("home", {}, true)
					Ui.toast("Fresh start")
				end
			end, { kind = "line", icon = "trash" }),
			fine(if app.saved then "Your garage is saved by itself." else "Saving is off right now, so this visit will not be kept. In Roblox Studio, publish the game and allow it to use the saving service under Game Settings, Security."),
		}),
	}
	local el = page(app, "Settings", {}, { Ui.scroll({ size = { 1, 0, 0, 0 }, grow = 1, row = 34, va = "Top", pad = { 2, 26, 16, 26 } }, { new("Frame", { size = { 0.5, -17, 0, 0 }, auto = "Y", col = 6 }, left), new("Frame", { size = { 0.5, -17, 0, 0 }, auto = "Y", col = 6 }, right) }) })
	return { el = el, solid = true }
end

-- Everyone whose work is in the game, with the page it came from.
function Pages.credits(app)
	local rows = { label("Cars", { font = "bold", ts = 21 }), label("Listed by their names in this game. Changed: badges and lettering taken off, fitted to size, split into parts, repaired, and made lighter for phones.", { ts = 14.5, ink = C.dim, wrapped = true }) }
	for _, r in Credits.CARS do
		table.insert(rows, new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 0, pad = { 3, 0, 3, 0 } }, { label(`{r[1]}, by {r[2]}`, { font = "semi", ts = 16, wrapped = true }), label(`{r[3]}, {r[4]}`, { ts = 13, ink = C.dim, wrapped = true }) }))
	end
	for k, v in Credits.LICENCES do
		table.insert(rows, label(`{k}: {v}`, { ts = 13.5, ink = C.dim, wrapped = true }))
	end
	table.insert(rows, label("Sound", { font = "bold", ts = 21, pad = { 10, 0, 0, 0 } }))
	table.insert(rows, label("Engines, tyres and crashes: Pro Sound Effects. Music: APM Music. Buttons: Roblox. All from the Creator Store.", { ts = 14.5, ink = C.dim, wrapped = true }))
	return { el = page(app, "Credits", { cash = false }, { rest(rows, { gap = 3, pad = { 2, 26, 16, 26 } }) }), solid = true }
end

-- ---------- pause ----------
function Pages.pause(app)
	local s, o = app.session, app.opt
	local cfg = s.cfg
	local e = if cfg.event then EVENT[cfg.event] else nil
	local drag, meet = cfg.mode == "drag", cfg.mode == "meet"
	local el = new("Frame", { size = { 1, 0, 1, 0 } }, { Pages.sheet({
		new("Frame", { size = { 1, 0, 0, 52 }, row = 0 }, { label("Paused", { font = "bold", ts = 26 }) }),
		rest({
			label(if cfg.online then "The race goes on while this is open." elseif e then `{e.series.name}: {e.name}` elseif meet then "Kaminari Parking" else `{KINDS[cfg.mode].name}, {TRACK[cfg.track].name}`, { ts = 16, ink = C.dim, wrapped = true }),
			new("Frame", { size = { 1, 0, 0, 46 }, row = 8 }, { btn("Resume", function()
				app:resume()
			end, { kind = "red", icon = "play", grow = 1 }), if meet or cfg.online then false else btn("Restart", function()
				app:retry()
			end, { icon = "reset", grow = 1 }), btn(if cfg.online then "Give up" elseif meet then "Leave" elseif cfg.mode == "free" then "Finish" else "Quit", function()
				app:quit()
			end, { icon = "x", grow = 1 }) }),
			if drag or not app.input.touch then false else field("Steering", steering(app)),
			if drag then false else field("Driving help", (Ui.seg(HELP, o.assist, function(v)
				app:set("assist", v)
				local c = s.me.car.opt
				c.assist, c.tcs, c.abs = v, v > 0, v > 0
			end))),
			field("Camera", (Ui.seg(cams(), o.cam % #Drive.CAMS, function(v)
				app:set("cam", v)
			end))),
			(Ui.slider({ label = "Volume", val = o.master, on = function(v)
				o.master = v
				Snd.set(o)
			end, done = function(v)
				app:set("master", v)
			end })),
			(Ui.slider({ label = "Music", val = o.music, on = function(v)
				o.music = v
				Snd.set(o)
			end, done = function(v)
				app:set("music", v)
			end })),
			songBar(),
		}, { gap = 11 }),
	}) })
	return { el = el, back = function()
		app:resume()
		return false
	end }
end

-- ---------- between tandem passes ----------
local function versus(a: string, x: string, b: string, y: string, won: boolean): any
	local function side(n: string, v: string, w: boolean)
		return new("Frame", { bg = C.ctl, size = { 0, 0, 0, 76 }, grow = 1, round = 6, col = 0, va = "Center", pad = { 0, 14, 0, 14 }, line = if w then C.red else C.ctl, lw = 2 }, { label(n, { ts = 14, ink = C.dim }), label(v, { font = "num", ts = 32 }) })
	end
	return new("Frame", { size = { 1, 0, 0, 78 }, row = 10 }, { side(a, x, won), side(b, y, not won) })
end
function Pages.pass(app, p)
	local s = app.session
	local o, lead = s.others[1], p.role == "lead"
	local el = new("Frame", { size = { 1, 0, 1, 0 } }, { Pages.sheet({
		new("Frame", { size = { 1, 0, 0, 60 }, row = 0 }, { label(if lead then "Lead pass" else "Chase pass", { font = "bold", ts = 30 }) }),
		rest({
			versus(app.name, string.format("%.1f", p.me), o.name, string.format("%.1f", p.ot), p.me >= p.ot),
			label(if p.omt then "Too close to call. The judges want one more time." elseif p.next ~= "pass" then "Both passes are in. Over to the judges." elseif lead then `Now {o.name} leads. Stay on the door and copy the angle.` else "Now you lead. Set the pace and hold the angle.", { ts = 16.5, wrapped = true }),
		}, { gap = 14 }),
		btn(if p.next == "pass" then "Next pass" else "See the result", function()
			app:nextPass()
		end, { kind = "red", icon = "flag", h = 48, full = true }),
	}) })
	return { el = el, back = function()
		return false
	end }
end

-- ---------- results ----------
local function cells(rows, wide: number): any
	local out = {}
	for i, r in rows do
		local L = { label(r[1], { ts = 15.5, ink = if r.me then C.fg else C.dim, font = if r.me then "bold" else "text", size = { 0, wide, 0, 24 }, auto = "None", trunc = true }), Ui.gap() }
		for j = 2, #r do
			table.insert(L, label(r[j], { font = "num", ts = if r.me and j == #r then 17 else 15.5, size = { 0, 66, 0, 24 }, auto = "None", xa = "Right", ink = if r.me then C.fg else C.dim }))
		end
		out[i] = new("Frame", { bg = C.ctl, alpha = if r.me then 0 else 1, size = { 1, 0, 0, 27 }, row = 4, pad = { 0, 8, 0, 8 }, round = 4 }, L)
	end
	return new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 1 }, out)
end
local function slip(app, r, n: number): any
	if r.me.foul then
		return label("You left before the green. Wait for the light, then tap.", { ts = 16.5, wrapped = true })
	end
	local mph, S = app.opt.unit == "mph", { r.me, r.ot }
	local function f(v, k: string): string
		return if v == nil or v ~= v or v == math.huge then "–" else string.format(k, v)
	end
	local head, react, speed: any = { "", app.name }, { "Reaction" }, { if mph then "mph" else "km/h" }
	if r.ot then
		head[3] = r.ot.name
	end
	for i, x in S do
		react[i + 1] = f(x.rt, "%.3f")
		speed[i + 1] = f(if x.v then x.v * (if mph then 2.23694 else 3.6) else nil, "%.1f")
	end
	local rows = { head, react }
	for i, m in { { 18.29, "60 ft" }, { 100.58, "330 ft" }, { 201.17, "1/8 mile" }, { 304.8, "1000 ft" }, { 402.34, "1/4 mile" }, { 804.67, "1/2 mile" } } do
		if m[1] <= r.dist + 1 then
			local last = math.abs(m[1] - r.dist) < 1
			local row: any = { m[2], me = last }
			for j, x in S do
				row[j + 1] = f(if last then x.et else x.at[i], "%.3f")
			end
			table.insert(rows, row)
		end
	end
	table.insert(rows, speed)
	local note = if r.ot and r.ot.foul then `{r.ot.name} left before the green.`
		elseif r.ot then (if r.win then string.format("Won by %.3f s, about %s.", r.gap, if r.lengths < 1.5 then "a car length" else round(r.lengths) .. " car lengths") else string.format("Lost by %.3f s.", -(r.gap or 0)))
		elseif n < 3 then string.format("%s needs %.3f.", MEDAL[n + 1], r.cfg.times[n + 1])
		else "As good as this car gets. Time for more power."
	local lost = r.me.et - r.ideal
	return new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 8 }, { cells(rows, 80), label(note .. (if lost > 0.12 then string.format(" Launch and shifts cost you %.2f s.", lost) else ""), { ts = 15.5, wrapped = true }) })
end
-- a: { r = what the outing gave, pay = the server's answer or nil }
function Pages.results(app, a)
	local r, P = a.r, a.pay
	local c, n = r.cfg, a.n
	local m = c.mode
	local e = if c.event then EVENT[c.event] else nil
	local d = app.d
	local title = if m == "drag" then (if r.me.foul then "Red light" elseif not r.ot then (if n > 0 then MEDAL[n] else "Time slip") elseif r.win then "Winner" else "Beaten")
		elseif m == "race" then (if r.place == 1 then "Winner" else Util.ordinal(r.place))
		elseif m == "tandem" then (if r.win then "Battle won" else "Battle lost")
		elseif m == "time" then MEDAL[n]
		elseif n == 3 then "Full lock" elseif n > 0 then "Nice run" else "Run over"
	local body
	if m == "drag" then
		body = slip(app, r, n)
	elseif m == "race" then
		local rows = {}
		for i, x in r.table do
			rows[i] = { `{i}  {x.name}`, if i == 1 then Util.time(x.t) else string.format("+%.2f", x.t - r.table[1].t), me = x.me }
		end
		body = cells(rows, 190)
	elseif m == "tandem" then
		local head, x, y: any = { "" }, { app.name, me = true }, { c.rivals[1].name }
		for i, v in r.me do
			head[i + 1], x[i + 1], y[i + 1] = if i % 2 == 1 then "Lead" else "Chase", string.format("%.1f", v), string.format("%.1f", r.ot[i])
		end
		table.insert(head, "Total")
		table.insert(x, string.format("%.1f", r.sumMe))
		table.insert(y, string.format("%.1f", r.sumOt))
		body = cells({ head, x, y }, 86)
	elseif m == "time" then
		local rows = {}
		for i = 3, 1, -1 do
			table.insert(rows, { MEDAL[i], Util.time(c.times[i]), me = n == i })
		end
		for i, t in r.laps do
			table.insert(rows, { "Lap " .. i, Util.time(t) })
		end
		body = new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 6 }, { label(if r.best then Util.time(r.best) else "No time", { font = "num", ts = 38 }), cells(rows, 120) })
	else
		local rows = { { "Best chain", fmt(r.chain) }, { "Biggest angle", round(r.top) .. "°" }, { "Longest slide", string.format("%.1f s", r.long) }, { "Clipping points", tostring(r.clips) } }
		if n < 3 and a.goals then
			table.insert(rows, 1, { "Next star", fmt(a.goals[n + 1]) })
		end
		body = new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 6 }, { label(fmt(r.score), { font = "num", ts = 38 }), cells(rows, 140) })
	end
	local nx = if e then Career.after(e) else nil
	local can = nx and Career.isOpen(nx, d.stars, Store.free(d))
	local news = {}
	for i, t in if P then P.news else { if c.online then "" else "This run was not counted." } do
		if t ~= "" then
			news[i] = label(t, { ts = 15.5, wrapped = true })
		end
	end
	local function out()
		if c.online then
			app:meet()
		else
			app:leave(if e then "career" else "quick", if e then { id = if can then nx.id else e.id } else {})
		end
	end
	local prize = if P and P.prize then CAR[P.prize] else nil
	local foot
	if prize then
		foot = { btn(`Take {(e.who or e.series.boss).name}’s keys`, function()
			app:leave("prize", { car = P.prize, id = if can then nx.id else e.id })
		end, { kind = "red", icon = "car", grow = 1 }) }
	elseif c.online then
		foot = { btn("Back to the meet", out, { kind = "red", icon = "car", grow = 1 }) }
	else
		foot = { btn(if e then "Career" else "Menu", out, { kind = "line", grow = 1 }), btn("Again", function()
			app:retry()
		end, { icon = "reset", grow = 1 }), if can and n > 0 then btn("Next", function()
			app:leave("career", { id = nx.id })
		end, { kind = "red", icon = "right", grow = 1 }) else false }
	end
	local kids = { new("Frame", { size = { 1, 0, 0, 40 }, row = 10 }, { if c.online then false else Ui.stars(n, 3, 34), Ui.gap(), if P then label("+" .. money(P.pay), { font = "num", ts = 26, ink = C.amb }) else false }), body }
	for _, x in news do
		table.insert(kids, x)
	end
	Snd.ui(if n > 0 or r.win or r.place == 1 then "good" else "bad")
	return { el = new("Frame", { size = { 1, 0, 1, 0 } }, { Pages.sheet({ new("Frame", { size = { 1, 0, 0, 58 }, row = 0 }, { label(title, { font = "bold", ts = 34 }) }), rest(kids, { gap = 10 }), new("Frame", { size = { 1, 0, 0, 50 }, row = 8 }, foot) }) }), back = function()
		if not prize then
			out()
		end
		return false
	end }
end

-- ---------- winning a car ----------
function Pages.prize(app, a)
	local def, d = CAR[a.car], app.d
	app.garage:show(def, d.cars[a.car])
	local e = EVENT[a.id]
	local all = not e.series.side and (d.stars[Career.MAIN[#Career.MAIN].id] or 0) > 0
	local function on(use: boolean)
		if use then
			app:use(a.car)
		else
			app:show()
		end
		app:go("career", { id = a.id }, true)
	end
	local el = new("Frame", { size = { 1, 0, 1, 0 } }, { new("Frame", { size = { 0, min(430, Ui.W * 0.5), 1, 0 }, pos = { 0, 30, 0, 0 }, col = 10, va = "Center" }, {
		label(if all then "Last race, last set of keys. The road is yours." else "A promise is a promise. The keys are yours.", { ts = 17, ink = C.dim, wrapped = true }),
		label(def.name, { font = "bold", ts = 42, wrapped = true }), label(def.note or "", { ts = 16.5, wrapped = true }),
		new("Frame", { size = { 1, 0, 0, 58 }, row = 8, pad = { 10, 0, 0, 0 } }, { btn("Keep my car", function()
			on(false)
		end, { kind = "line" }), btn("Drive this one", function()
			on(true)
		end, { kind = "red", icon = "car" }) }),
	}) })
	return { el = el, shot = "home", shift = 0.24, shade = "left", back = function()
		on(false)
		return false
	end }
end

-- ---------- loading ----------
local TIPS = {
	"Best tune in the tuning shop sets up your car at one press.", "Tap the handbrake as you turn in. It kicks the tail out.", "Steer into the slide and stay on the gas. The car will hold the angle.", "Long slides build the chain. Links between corners keep it alive.", "Brush the yellow poles for clipping points.",
	"Swing from one side to the other for a switch bonus.", "Riding close to the wall pays. Hitting it does not.", "In a tandem chase, copy the angle of the car ahead and stay on its door.", "Drag anywhere on the road view to look around the car.", "A steering angle kit is the cheapest way to hold bigger slides.",
	"Two or three laps of the park pay for your first set of tyres.", "Lift off the gas to tighten your line. Add gas to widen it.", "A diff makes the rear wheels spin together. Slides start sooner.",
}
local DRAGTIPS = { "Warm tyres grip best between 84 and 106 degrees.", "Too many revs on the line and the tyres spin. Too few and the engine bogs down.", "Watch the last amber. The green comes half a second later.", "On a pro tree all three ambers light at once. Green follows in four tenths.", "The needle climbs fastest in first gear. Be ready early.", "Save the nitro for second gear, when the tyres can take it.", "Tyres and weight win the first 60 feet. Power wins the rest." }
local MEETTIPS = { "Park tidily in a free bay and people come to look at your car.", "Handbrake up and gas: the whole lot hears your engine.", "Stop next to a car to look at it and give it respect.", "Call a race and wait a moment. Others join with one tap." }
-- Returns the page and step(share, words).
function Pages.loader(cfg)
	local t, e = TRACK[cfg.track], if cfg.event then EVENT[cfg.event] else nil
	local line = nil
	for _, r in cfg.rivals or {} do
		line = line or (if r.line then `“{r.line}” {r.name}` else nil)
	end
	local tips = if cfg.mode == "drag" then DRAGTIPS elseif cfg.mode == "meet" then MEETTIPS else TIPS
	local bar, msg = new("Frame", { bg = C.red, size = { 0, 0, 1, 0 }, round = "full" }), label("", { ts = 14.5, ink = C.dim })
	local el = new("Frame", { size = { 1, 0, 1, 0 } }, {
		new("Frame", { size = { 1, -80, 1, -110 }, pos = { 0, 40, 0, 40 }, row = 44 }, {
			if cfg.mode == "meet" then false else Ui.course(cfg.track, cfg.rev, clamp(Ui.H * 0.5, 130, 260), C.white, 4),
			new("Frame", { size = { 0, 0, 0, 0 }, auto = "Y", grow = 1, col = 6 }, {
				label(if e then `{e.series.name}: {e.name}` elseif cfg.online then "Race with players" elseif KINDS[cfg.mode] then KINDS[cfg.mode].name else "", { font = "semi", ts = 17, ink = C.red }), label(t.name, { font = "bold", ts = 44, wrapped = true }),
				label(t.place .. (if cfg.rev then ", reversed" else ""), { ts = 16, ink = C.dim }), label(line or tips[math.random(#tips)], { ts = 18, wrapped = true, pad = { 10, 0, 0, 0 } }),
			}),
		}),
		new("Frame", { size = { 1, -80, 0, 40 }, pos = { 0, 40, 1, -26 }, at = { 0, 1 }, col = 8 }, { new("Frame", { bg = C.ctl2, size = { 1, 0, 0, 5 }, round = "full" }, { bar }), msg }),
	})
	return el, function(k: number, words: string?)
		bar.Size = UDim2.fromScale(clamp(k, 0, 1), 1)
		if words then
			msg.Text = words
		end
	end
end
Pages.CARS = CARS

return Pages
