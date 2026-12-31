-- Plays the whole game in the stand-in engine, server and player side by side: lune run play <root> <folder for snapshots> <scenes> [width x height] [touch]
-- Scenes: menus, shop, race, drift, tandem, time, drag, free, meet, online, saves. Every one presses real buttons and says what went wrong.
local process, fs = require("@lune/process"), require("@lune/fs")
local F = require("./fake")
local a = process.args
local root, out, scenes = a[1], a[2], string.split(a[3] or "menus", ",")
local w, h = (a[4] or "844x390"):match("(%d+)x(%d+)")
F.view, F.touch, F.fast, F.nomesh = F.R.Vector2.new(tonumber(w), tonumber(h)), a[5] == "touch", process.env.SLOW == nil, process.env.NOMESH ~= nil
F.log = process.env.LOG ~= nil
if process.env.SAVE then
	F.disk.FullLock1 = { p1 = { data = require("@lune/serde").decode("json", fs.readFile(process.env.SAVE)) } }
end
F.offline, F.vr, F.unpublished = process.env.OFFLINE ~= nil, process.env.VR ~= nil, process.env.UNPUBLISHED ~= nil
fs.writeDir(out)
F.install(root)
F.script("server", F.server["Main"])
F.join(F.me, 1)
F.script("client", F.client["Main"])
local bad = 0
local seenE, seenW = 0, 0
local function check(where: string)
	for i = seenE + 1, #F.errors do
		bad += 1
		if bad < 14 then
			print("ERROR at " .. where .. ": " .. F.errors[i]:sub(1, 900))
		end
	end
	for i = seenW + 1, #F.warnings do
		print("WARN at " .. where .. ": " .. F.warnings[i]:sub(1, 700))
		if F.warnings[i]:find("Full Lock") and not F.warnings[i]:find("Meshes are switched off") and not F.warnings[i]:find("Saving is off") and not F.warnings[i]:find("Could not") then
			bad += 1
		end
	end
	seenE, seenW = #F.errors, #F.warnings
end
local function fail(t: string)
	bad += 1
	print("FAIL " .. t)
end
local function wait(f, secs: number, what: string): boolean
	local t = F.now
	while F.now - t < secs do
		F.step(1)
		local v = f()
		if v then
			return true
		end
		if #F.errors > seenE + 30 then
			break
		end
	end
	fail("waited in vain for " .. what)
	return false
end
local function app()
	return F.G.FullLock
end
-- the button with this name or these words
local function find(name: string)
	for _, g in F.gui:GetChildren() do
		for _, d in g:GetDescendants() do
			if d:IsA("GuiButton") and d.Name == name then
				return d
			end
		end
	end
	for _, g in F.gui:GetChildren() do
		for _, d in g:GetDescendants() do
			if d.ClassName == "TextLabel" and d.Text == name then
				local p = d.Parent
				while p do
					if p:IsA("GuiButton") then
						return p
					end
					p = p.Parent
				end
			end
		end
	end
	return nil
end
local function press(name: string): boolean
	local b = find(name)
	if not b then
		fail("no button " .. name)
		return false
	end
	local s = F.event(b, "Activated")
	F.as("client", function()
		s:Fire()
	end)
	F.step(4)
	return true
end
local shots = 0
local function snap(name: string)
	F.step(30)
	F.snapshot(out .. "/" .. name .. ".json")
	shots += 1
	check(name)
end
local function on(name: string, arg: any?)
	F.as("client", function()
		app():go(name, arg or {}, true)
	end)
	F.step(20)
end
if not wait(function()
	return app() ~= nil and app().page ~= nil
end, 60, "the title page") then
	check("start")
	process.exit(1)
end
wait(function()
	local g = app().garage
	return g.view and not g.busy
end, 60, "the car in the garage")
check("start")
local P = F.as and F.require
local Physics, Career, Store
F.as("client", function()
	Physics, Career, Store = P(F.shared.Physics), P(F.shared.Career), P(F.shared.Store)
end)
local function rich()
	-- the server's own copy, the way a long career would have left it
	F.as("client", function()
		app():buy("sandbox", true)
	end)
	F.step(10)
end

local S = {}
function S.menus()
	snap("home")
	press("Career")
	snap("career")
	on("quick")
	snap("quick")
	press("Drag")
	snap("quick_drag")
	press("Drift run")
	snap("quick_drift")
	on("meet")
	snap("meetpage")
	on("settings")
	snap("settings")
	press("Who made what")
	snap("credits")
	press("back")
	if app().page.name ~= "settings" then
		fail("the way back from the credits leads to " .. tostring(app().page.name))
	end
	press("back")
end
function S.shop()
	on("garage")
	F.step(120)
	snap("garage")
	press("Dealer")
	F.step(120)
	snap("dealer")
	on("tune")
	F.step(60)
	wait(function()
		for _, d in F.gui:GetDescendants() do
			if d.ClassName == "TextLabel" and (d.Text:find("Buy all") or d.Text:find("Save up") or d.Text:find("Fit all") or d.Text:find("Nothing")) then
				return true
			end
		end
		return false
	end, 60, "the shopping list")
	snap("tune_best")
	press("Find the best tune")
	wait(function()
		return find("Put the old set-up back") ~= nil or find("Spot on") ~= nil
	end, 200, "the tuner")
	snap("tune_done")
	for _, t in { "Parts", "Engine", "Set-up", "Body", "Wheels", "Stance", "Extras" } do
		press(t)
		F.step(40)
		snap("tune_" .. t:lower():gsub("%W", ""))
	end
	press("Body")
	press("GT Wing")
	F.step(30)
	snap("tune_trial")
	local d = app().d
	local cash = d.cash
	press("Buy $2,600")
	F.step(20)
	if d.cars[d.cur].kit.wing ~= "gt" then
		print("note: the wing was too dear with", cash)
	end
	on("paint")
	F.step(40)
	snap("paint")
	press("sweep")
	F.step(60)
	if d.cars[d.cur].livery.design ~= "sweep" then
		fail("the design was not put on")
	end
	press("Colours")
	snap("paint_colours")
	press("Finish")
	snap("paint_finish")
	press("Numbers")
	snap("paint_numbers")
	rich()
	on("garage", { tab = "shop", sel = "huracan" })
	F.step(200)
	press("Add to garage")
	F.step(200)
	snap("garage_new")
	if not app().d.cars.huracan then
		fail("the new car is not in the garage")
	end
end
-- Lets a driver of our own take the wheel, so an outing reaches its end.
local function autopilot()
	F.as("client", function()
		local s = app().session
		local Ai = P(F.shared.Ai)
		if s.cfg.mode ~= "drag" then
			s.auto = if s.drift then Ai.DriftBot.new(s.me.car, s.track) else Ai.Racer.new(s.me.car, s.track, { skill = 1 })
		end
	end)
end
local function drive(cfg, name: string, secs: number, peek: number?)
	F.as("client", function()
		app():drive(cfg)
	end)
	if not wait(function()
		return app().session ~= nil
	end, 240, name .. " to load") then
		check(name)
		return
	end
	check(name .. " loading")
	F.step(20)
	snap(name .. "_start")
	local s = app().session
	if cfg.mode ~= "free" then
		wait(function()
			return s.state == "run"
		end, 20, name .. " to start")
		autopilot()
	end
	local t = F.now
	local shown = false
	while F.now - t < secs and not (app().page and app().page.name == "results") do
		F.step(1)
		if not shown and F.now - t > (peek or 14) then
			shown = true
			snap(name .. "_run")
		end
		if app().page and app().page.name == "pass" then
			snap(name .. "_pass" .. (s.round or 0))
			local b = if find("Next pass") then "Next pass" else "See the result"
			press(b)
			if s.state ~= "done" then autopilot() end
		end
		if #F.errors > seenE + 20 then
			break
		end
	end
	check(name .. " driving")
	if not (app().page and app().page.name == "results") then
		fail(name .. " did not reach its end; state " .. tostring(s.state) .. " at " .. tostring(s.T))
		return
	end
	F.step(90)
	snap(name .. "_result")
	local d = app().d
	print(string.format("%s: done after %.0f s, cash %d, stars %s", name, F.now - t, d.cash, tostring(cfg.event and d.stars[cfg.event])))
end
local function home()
	F.as("client", function()
		app():leave("home")
	end)
	F.step(60)
	check("home again")
end
function S.race()
	drive({ mode = "race", track = "minami", laps = 1, quick = true, rivals = Career.rivals(4, 280, 11, 0.6), band = 0.18, pace = 0.92 }, "race", 240)
	press("Again")
	F.step(300)
	if app().session.state ~= "run" then
		fail("the second try did not start: " .. app().session.state)
	end
	F.as("client", function()
		app():pause()
	end)
	F.step(10)
	snap("pause")
	local T = app().session.T
	F.step(60)
	if app().session.T ~= T then
		fail("the race goes on behind the pause page")
	end
	press("Resume")
	F.step(60)
	if app().session.T <= T then
		fail("the race stands still after the pause")
	end
	home()
end
function S.drift()
	drive(Career.eventCfg(Career.EVENT.lot1, 0), "drift", 240)
	home()
end
function S.tandem()
	drive(Career.eventCfg(Career.EVENT.lot4, 0), "tandem", 400)
	home()
end
function S.time()
	drive({ mode = "time", track = "minami", laps = 2, quick = true }, "time", 300, 30)
	home()
end
function S.drag()
	F.as("client", function()
		app():set("autogas", true)
		app():drive({ mode = "drag", track = "strip", dist = 402.34, pro = false, quick = true, rivals = Career.rivals(1, 420, 7, 0.5), edge = 1.02 })
	end)
	wait(function()
		return app().session ~= nil
	end, 240, "the strip to load")
	local s = app().session
	F.step(60)
	snap("drag_box")
	local t, peeked = F.now, {}
	while F.now - t < 90 and not (app().page and app().page.name == "results") do
		F.step(1)
		local L = s.me.L
		if (L.ph == "line" and s.green and s.clock - s.green > 0.12) or (L.ph == "run" and s.best[L.c.gear + 1] and L.c.rpm / L.c.d.red >= s.best[L.c.gear + 1]) then
			F.as("client", function()
				app().input.on.up()
			end)
			F.step(3)
		end
		if L.ph ~= peeked[1] and (L.ph == "line" or L.ph == "run") then
			peeked[1] = L.ph
			F.step(if L.ph == "run" then 100 else 20)
			snap("drag_" .. L.ph)
		end
	end
	if not (app().page and app().page.name == "results") then
		fail("the drag race did not reach its end: " .. s.state .. " " .. s.me.L.ph)
	else
		F.step(60)
		snap("drag_result")
		print(string.format("drag: %.3f against %.3f, win %s", s.result.me.et or 0, s.result.ot and s.result.ot.et or 0, tostring(s.result.win)))
	end
	F.as("client", function()
		app():set("autogas", false)
	end)
	home()
end
function S.free()
	F.as("client", function()
		app():drive({ mode = "free", track = "park", laps = 0 })
	end)
	wait(function()
		return app().session ~= nil
	end, 240, "the free run to load")
	autopilot()
	F.step(60 * 25)
	snap("free")
	local cash = app().d.cash
	F.as("client", function()
		app():pause()
	end)
	F.step(5)
	press("Finish")
	F.step(120)
	print("free run paid", app().d.cash - cash)
	check("free run")
end
-- Every course, both ways round, one after the other in one visit, with other cars each time. Shows whether anything piles up.
function S.tour()
	local ids = {}
	for _, c in Physics.CARS do
		table.insert(ids, c.id)
	end
	local n = 0
	for _, rev in { false, true } do
		for _, t in { "park", "minami", "sakura", "harbor", "neon", "canyon", "snow" } do
			local R_ = {}
			for i = 1, 4 do
				n += 1
				R_[i] = { name = "R" .. i, id = ids[(n - 1) % #ids + 1], setup = Career.rivalSetup(Physics.CAR[ids[(n - 1) % #ids + 1]], 500, n, nil), skill = 0.8 }
			end
			F.as("client", function()
				app():drive({ mode = if n % 8 == 0 then "drift" else "race", track = t, rev = rev, laps = 1, quick = true, rivals = if n % 8 == 0 then nil else R_, goals = { 1, 2, 3 } })
			end)
			if not wait(function()
				return app().session ~= nil and not app().loading
			end, 240, t .. " to load") then
				return
			end
			F.step(300)
			autopilot()
			F.step(60 * 25)
			local s = app().session
			local worst = 0
			for _, o in { s.me, table.unpack(s.others) } do
				if o.car.x ~= o.car.x or math.abs(o.q.lat) > 60 then
					fail(`{t}: {o.id} is off the map`)
				end
				worst = math.max(worst, math.abs(o.q.lat) - o.q.hw)
			end
			if not rev then
				snap("tour_" .. t)
			end
			print(string.format("%s%s: %d instances, prog %.0f m, furthest off the road %.1f m", t, if rev then " reversed" else "", #F.service("Workspace"):GetDescendants(), s.me.prog, worst))
			check(t)
		end
	end
	home()
	print("back home:", #F.service("Workspace"):GetDescendants(), "instances,", #F.gui:GetDescendants(), "in the interface,", #F.service("SoundService"):GetDescendants(), "sounds")
end
-- Beats a boss who then has to hand over the keys. Needs a save that has come that far: SAVE=<file>
function S.prize()
	local id = process.env.BOSS or "minami4"
	local e = Career.EVENT[id]
	on("career", { id = id })
	snap("prize_event")
	press("Go")
	if not wait(function()
		return app().session ~= nil
	end, 240, "the boss race to load") then
		return
	end
	local s = app().session
	wait(function()
		return s.state == "run"
	end, 20, "the start")
	autopilot()
	s.others[1].ai.go = false
	wait(function()
		return app().page ~= nil and app().page.name == "results"
	end, 400, "the finish")
	F.step(60)
	snap("prize_result")
	local b = Career.bossRival(e)
	press(`Take {(e.who or e.series.boss).name}’s keys`)
	F.step(200)
	snap("prize_car")
	press("Drive this one")
	F.step(60)
	if app().d.cur ~= b.id or not app().d.cars[b.id] then
		fail("the boss's car is not ours")
	end
	if app().page.name ~= "career" then
		fail("no way back to the career")
	end
	F.as("client", function()
		app():sync()
	end)
	F.step(30)
	if app().d.cur ~= b.id or app().d.cars[b.id].kit.wing ~= b.setup.kit.wing then
		fail("the server knows nothing of the new car")
	end
	print("won", b.id, "cash", app().d.cash)
end
-- The window changes its size in the garage, in the middle of a drive and while the game is paused.
function S.resize()
	local function to(w_: number, h_: number)
		F.view = F.R.Vector2.new(w_, h_)
		local e = F.event(F.service("Workspace").CurrentCamera, "~ViewportSize")
		F.as("client", function()
			e:Fire()
		end)
		F.step(60)
	end
	on("career")
	to(1280, 720)
	snap("size_career")
	if app().page.name ~= "career" then
		fail("the page was lost")
	end
	F.as("client", function()
		app():drive({ mode = "race", track = "park", laps = 2, quick = true, rivals = Career.rivals(3, 280, 3, 0.5) })
	end)
	wait(function()
		return app().session ~= nil
	end, 240, "the race to load")
	F.step(400)
	to(844, 390)
	snap("size_race")
	F.as("client", function()
		app():pause()
	end)
	F.step(5)
	to(1024, 600)
	snap("size_pause")
	press("Resume")
	F.step(60)
	if app().page or app().session.held then
		fail("the race did not go on")
	end
	home()
end
for _, s in scenes do
	if S[s] then
		local good, err = pcall(S[s])
		if not good then
			fail(s .. " broke: " .. tostring(err))
		end
		check(s)
	else
		local extra = "./play_" .. s
		require(extra)({ F = F, app = app, press = press, find = find, snap = snap, wait = wait, fail = fail, check = check, on = on, home = home, Career = Career, Physics = Physics, Store = Store, autopilot = autopilot, rich = rich })
	end
end
F.as("server", function()
	F.leave(F.me)
end)
F.step(30)
check("leaving")
print(if bad == 0 then "ALL FINE" else bad .. " PROBLEMS", shots .. " snapshots", string.format("%.0f s played", F.now))
process.exit(if bad == 0 then 0 else 1)
