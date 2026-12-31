--!nonstrict
-- The game on the player's device: fetches the save, shows the menus, starts and ends the outings.
local GuiService = game:GetService("GuiService")
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local StarterGui = game:GetService("StarterGui")
local UserInputService = game:GetService("UserInputService")
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Net = require(Shared.Net)
local Physics = require(Shared.Physics)
local Career = require(Shared.Career)
local Store = require(Shared.Store)
local Util = require(Shared.Util)
local Ui = require(script.Parent.Ui)
local Input = require(script.Parent.Input)
local Pages = require(script.Parent.Pages)
local Shop = require(script.Parent.Shop)
local Garage = require(script.Parent.Garage)
local Drive = require(script.Parent.Drive)
local DragRun = require(script.Parent.DragRun)
local Meet = require(script.Parent.Meet)
local Hud = require(script.Parent.Hud)
local Snd = require(script.Parent.Snd)
local Vr = require(script.Parent.Vr)
local C, CAR, floor, min = Ui.C, Physics.CAR, math.floor, math.min

local me = Players.LocalPlayer
local PAGES = {
	home = Pages.home, career = Pages.career, quick = Pages.quick, meet = Pages.meet, settings = Pages.settings, credits = Pages.credits, pause = Pages.pause, pass = Pages.pass, results = Pages.results, prize = Pages.prize,
	garage = Shop.garage, tune = Shop.tune, paint = Shop.paint,
}

-- How much is drawn. The world's numbers are shares of the full scenery.
local LEVELS = {
	low = { id = "low", small = true, beams = false, shadows = false, fx = 0.5, world = { trees = 0.4, detail = 0.55, ground = 0.7, air = 0.4, lamps = 70, crowd = 0.4 } },
	med = { id = "med", small = true, beams = false, shadows = false, fx = 0.8, world = { trees = 0.7, detail = 0.8, ground = 0.85, air = 0.7, lamps = 110, crowd = 0.7 } },
	high = { id = "high", small = false, beams = true, shadows = true, fx = 1, world = { trees = 1, detail = 1, ground = 1, air = 1, lamps = 160, crowd = 1 } },
}

local d0 = Store.fresh()
local app: any = { d = d0, opt = d0.opt, name = me.DisplayName, saved = false, slot = 0, crowd = {}, stack = {}, goal = "drift", pageShift = 0.2, narrow = false, quality = LEVELS.med }
function app.profile()
	return app.d
end

-- ---------- the save ----------
function app:keep(what)
	Net.Keep:FireServer(what)
end
function app:set(k: string, v)
	self.opt[k] = v
	self:keep({ opt = { [k] = v } })
	Snd.set(self.opt)
	if self.session and (k == "steer" or k == "flip" or k == "size" or k == "see" or k == "manual" or k == "autogas") then
		self.input:build()
		self.session.me.car.opt.auto = not self.opt.manual
	end
end
function app:seen(k: string, v: number)
	self.d.seen[k] = v
	self:keep({ seen = { [k] = v } })
end
function app:cash()
	if self.cashEl and self.cashEl.Parent and not Store.free(self.d) then
		self.cashEl.Text = Util.money(self.d.cash)
	end
end
function app:broke(n: number)
	Snd.ui("bad")
	Ui.toast(`You need {Util.money(n - self.d.cash)} more. Race for it, or sell a car.`, "bad")
end
-- Fetches everything again, for the case that both sides ever disagree.
function app:sync()
	local good, r = pcall(function()
		return Net.Load:InvokeServer()
	end)
	if good and r then
		self.d, self.opt, self.saved, self.slot, self.crowd = Store.heal(r.d), nil, r.saved, r.slot, r.roll or {}
		self.opt = self.d.opt
		return true
	end
	return false
end
-- Asks the server to buy, sell or fit something, then does the same to the copy here. The car is only paid for once.
function app:buy(what: string, a, b): boolean
	if self.buying then
		return false
	end
	self.buying = true
	local good, ok, why, cash = pcall(function()
		return Net.Buy:InvokeServer(what, a, b)
	end)
	self.buying = false
	if not good or not ok then
		Snd.ui("bad")
		if good and why == "poor" then
			Ui.toast("That costs more than you have.", "bad")
		elseif not good or why == "busy" then
			Ui.toast("The server did not answer. Try again.", "bad")
		end
		return false
	end
	local was = self.d.cash
	Store.act(self.d, what, a, b)
	if math.abs(self.d.cash - cash) > 0.5 then
		self:sync()
	end
	self.opt = self.d.opt
	Snd.ui(if self.d.cash ~= was then "buy" else "fit")
	self:cash()
	return true
end
function app:look(p)
	Store.look(self.d.cars[self.d.cur], p)
	self:keep({ car = { id = self.d.cur, look = p } })
end
function app:use(id: string)
	if self.d.cars[id] and self.d.cur ~= id then
		self.d.cur = id
		self:keep({ cur = id })
	end
end
function app:show()
	self.garage:show(CAR[self.d.cur], self.d.cars[self.d.cur])
end

-- ---------- pages ----------
function app:mount(name: string, arg)
	local p = PAGES[name](self, arg or {})
	p.name, p.arg = name, arg or {}
	self.page = p
	Ui.show(p.el, p.solid)
	if not p.solid and not self.session then
		-- the menu stands at the left on some pages and at the right on others; the car takes the other half
		self.pageShift, self.pageLift = if p.shade == "left" then -(p.shift or 0.2) else 0.31, p.lift or 0
		if p.shade == "left" then
			Ui.shade(C.bg, { size = { 0.62, 0, 1, 0 } }).Name = "Shade"
			Ui.new("UIGradient", { Transparency = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.05), NumberSequenceKeypoint.new(0.5, 0.4), NumberSequenceKeypoint.new(1, 1) }) }).Parent = Ui.gui.Parent.FullLockBack.Shade
		end
		if p.shot then
			self.garage:focus(p.shot)
		end
	end
end
-- Opens a page. fresh: there is no way back from it.
function app:go(name: string, arg, fresh: boolean?)
	local c = self.page
	if c and c.leave then
		c.leave()
	end
	if fresh then
		self.stack = {}
	elseif c then
		table.insert(self.stack, { c.name, if c.keep then c.keep() else c.arg })
	end
	self.page = nil
	self:mount(name, arg)
end
function app:back()
	local c = self.page
	if not c or Ui.asking() then
		return
	end
	if c.back and c.back() ~= true then
		return
	end
	if c.leave then
		c.leave()
	end
	Snd.ui("back")
	local p = table.remove(self.stack)
	self.page = nil
	if p then
		self:mount(p[1], p[2])
	elseif not self.session then
		self:mount("home")
	end
end
function app:refresh(arg)
	local c = self.page
	if c then
		local a = arg or (if c.keep then c.keep() else c.arg)
		if c.leave then
			c.leave()
		end
		self:mount(c.name, a)
	end
end

-- ---------- outings ----------
function app.hud(s)
	return if s.cfg.mode == "drag" then Hud.Drag.new(s) elseif s.cfg.mode == "meet" then Meet.hud(s) else Hud.new(s)
end
local function where(cfg): string
	return if cfg.mode == "meet" then "meet" elseif cfg.mode == "free" and not cfg.test then "free:" .. cfg.track else "garage"
end
function app:close()
	local s = self.session
	self.session = nil
	if s then
		s:destroy()
	end
end
function app:drive(cfg)
	if self.loading then
		return
	end
	self.loading = true
	if self.page and self.page.leave then
		self.page.leave()
	end
	self.page, self.stack = nil, {}
	self.input:drive(false)
	self:close()
	local el, step = Pages.loader(cfg)
	Ui.show(el, true)
	self.garage:close()
	local class: any = if cfg.mode == "drag" then DragRun elseif cfg.mode == "meet" then Meet.Lot elseif cfg.online then Meet.Race elseif cfg.mode == "free" and not cfg.test then Meet.Free else Drive
	local s = class.new(self, cfg)
	local good, err = xpcall(function()
		s:load(step)
	end, function(e)
		return tostring(e) .. "\n" .. debug.traceback()
	end)
	self.loading = false
	if not good then
		warn("[Full Lock] " .. tostring(err))
		pcall(function()
			s:destroy()
		end)
		self:leave("home")
		Ui.toast("That did not load. Try again.", "bad")
		return
	end
	self.session = s
	-- from here on the others can see us, and the clock for the pay runs
	if not cfg.online then
		Net.Spot:FireServer(where(cfg), true)
	end
	self:road()
	if cfg.mode == "drag" then
		self:seen("drag", min(9, (self.d.seen.drag or 0) + 1))
	end
end
-- Hands the wheel to the player.
function app:road()
	local s = self.session
	self.page = nil
	Ui.show(nil)
	s.hud:rest(false)
	self.input:showNos(s.me.car.d.nitro ~= 0)
	self.input:drive(true, s.cfg.mode)
	self.input:quiet()
end
function app:rest(page: string, arg)
	self.input:drive(false)
	self.session.hud:rest(true)
	self:go(page, arg, true)
end
function app:pause()
	local s = self.session
	if not s or self.page or self.loading or s.state == "done" or s.state == "hold" then
		return
	end
	-- a race against others can't be stopped, only the hands come off the wheel
	if not s.cfg.online and s.cfg.mode ~= "meet" then
		s.held = true
		s:hush()
	end
	Snd.ui("tap")
	self:rest("pause", {})
end
function app:resume()
	local s = self.session
	if s then
		s.held = false
		self:road()
	end
end
function app:retry()
	local s = self.session
	Net.Spot:FireServer(where(s.cfg), true)
	s.held = false
	s:reset()
	self:road()
end
function app:leave(page: string, arg)
	self:close()
	self.input:drive(false)
	Net.Spot:FireServer("garage")
	self.garage:open(CAR[self.d.cur], self.d.cars[self.d.cur])
	Snd.music("MENU")
	self:go(page, arg or {}, true)
end
function app:meet()
	self:drive({ mode = "meet", track = "meet", laps = 0, rivals = {} })
end
function app:quit()
	local s = self.session
	local cfg = s.cfg
	if cfg.lot then
		self:meet()
	elseif cfg.online then
		self:meet()
	elseif cfg.mode == "meet" then
		self:leave("meet")
	elseif cfg.test then
		self:leave("garage", { tab = "shop", sel = cfg.test })
	else
		if cfg.mode == "free" and s.score then
			s.score:bank()
			local pay = self:pay({ mode = "free", track = cfg.track, rev = cfg.rev == true, n = 0, t = s.T, score = floor(s.score.total) })
			if pay and pay.pay > 0 then
				Ui.toast(Util.money(pay.pay) .. " for the show", "good")
			end
		end
		self:leave(if cfg.event then "career" else "quick", if cfg.event then { id = cfg.event } else {})
	end
end
-- Reports an outing. The server decides what it is worth; the copy here follows.
function app:pay(r)
	local good, out, online, place = pcall(function()
		return Net.Finish:InvokeServer(r)
	end)
	if not good or not out then
		return nil
	end
	r.online, r.place = online, if online then place else r.place
	if online then
		r.event = nil
	end
	Store.pay(self.d, r)
	if math.abs(self.d.cash - out.cash) > 0.5 then
		self:sync()
	end
	return out
end
function app.onFinish(r)
	local cfg, s = r.cfg, app.session
	if not s then
		return
	end
	local drag = cfg.mode == "drag"
	local n = if cfg.online or cfg.lot then (if r.place == 1 then 3 else 0) else Career.starsFor(r)
	local goals = cfg.goals
	local pay = app:pay({
		mode = cfg.mode, event = cfg.event, track = cfg.track, rev = cfg.rev == true, laps = cfg.laps, n = n, t = if drag then (r.me.et or 0) else r.time, score = r.score, best = r.best, place = r.place, win = r.win,
		dist = r.dist, et = if drag then r.me.et else nil, foul = if drag then r.me.foul else nil, perfect = r.perfect, shifts = r.shifts,
	})
	if app.session ~= s then
		return
	end
	-- every loss in a row makes the next try a little kinder
	if cfg.event then
		for k, v in Career.eventCfg(Career.EVENT[cfg.event], app.d.lost[cfg.event]) do
			if k ~= "rivals" then
				cfg[k] = v
			end
		end
	end
	if cfg.lot then
		cfg.online = nil
	end
	app:rest("results", { r = r, pay = pay, n = n, goals = goals })
end
function app.onPass(p)
	app:rest("pass", p)
end
function app:nextPass()
	local s = self.session
	self:road()
	s:nextPass()
	if s.state == "done" then
		self.input:drive(false)
		s.hud:rest(true)
	end
end
function app:camera()
	local s = self.session
	if s and not self.page then
		self:set("cam", (self.opt.cam + 1) % #Drive.CAMS)
		s.hud:say(Drive.CAMS[self.opt.cam + 1] .. " camera", 1.2)
		Snd.ui("tap")
	end
end

-- ---------- how much to draw ----------
function app:setQuality()
	local q = self.opt.quality
	if q == "auto" then
		q = self.auto or (if self.input.touch then "med" else "high")
	end
	self.quality = LEVELS[q] or LEVELS.med
end
local slow, watched = 0, 0
-- A device that can't keep up gets a simpler picture on the next course.
local function watch(dt: number)
	if app.opt.quality ~= "auto" or app.page or not app.session or app.session.T < 4 then
		slow, watched = 0, 0
		return
	end
	watched += dt
	slow += if dt > 1 / 27 then dt else 0
	if watched > 9 then
		if slow / watched > 0.6 and app.quality.id ~= "low" then
			app.auto = if app.quality.id == "high" then "med" else "low"
			app:setQuality()
			Ui.toast("Your device is working hard, so the next track gets a simpler picture.")
		end
		slow, watched = 0, 0
	end
end

-- ---------- start ----------
Ui.fit(workspace.CurrentCamera.ViewportSize)
Ui.start()
local cover = Ui.new("Frame", { size = { 1, 0, 1, 0 } }, { Ui.label("FULL LOCK", { font = "logo", ts = 60, pos = { 0.5, 0, 0.46, 0 }, at = { 0.5, 0.5 } }), Ui.label("Opening the garage", { ts = 16, ink = C.dim, pos = { 0.5, 0, 0.6, 0 }, at = { 0.5, 0.5 } }) })
Ui.show(cover, true)
pcall(function()
	GuiService.TouchControlsEnabled = false
end)
task.spawn(function()
	-- Roblox's own panels would lie over the road
	for _ = 1, 20 do
		local good = pcall(function()
			for _, k in { "PlayerList", "Health", "Backpack", "EmotesMenu", "SelfView" } do
				StarterGui:SetCoreGuiEnabled((Enum.CoreGuiType :: any)[k], false)
			end
			StarterGui:SetCore("ResetButtonCallback", false)
			StarterGui:SetCore("ChatActive", false)
		end)
		if good then
			break
		end
		task.wait(0.5)
	end
end)
app.input, app.vr = Input.new(app), Vr.new(app)
if not app:sync() then
	Ui.toast("The server did not answer. This visit will not be saved.", "bad")
end
app:setQuality()
Snd.onSong = function(title: string)
	if app.session and not app.page then
		local f = Ui.new("Frame", { bg = C.bg, alpha = 0.3, auto = "XY", round = 6, row = 8, pad = { 7, 13, 8, 11 }, pos = { 1, -11, 0, 62 }, at = { 1, 0 } }, { Ui.icon("note", 16, C.dim), Ui.label(title, { font = "semi", ts = 15 }) })
		f.Parent = Ui.top
		task.delay(4, function()
			f:Destroy()
		end)
	end
end
Snd.start(app.opt)
app.garage = Garage.new(app)
app.garage:open(CAR[app.d.cur], app.d.cars[app.d.cur])
Snd.music("MENU")

local on = app.input.on
function on.camera()
	app:camera()
end
function on.pause()
	if app.page and app.page.name == "pause" then
		app:resume()
	else
		app:pause()
	end
end
function on.reset()
	local s = app.session
	if s and not app.page and s.state == "run" then
		s:recover()
	end
end
function on.up()
	local s = app.session
	if s and not app.page then
		if s.tap then
			s:tap()
		elseif app.opt.manual then
			s.me.car:shift(1)
		end
	end
end
function on.down()
	local s = app.session
	if s and not app.page and not s.tap and app.opt.manual then
		s.me.car:shift(-1)
	end
end
function on.horn()
	local s = app.session
	if s and not app.page and s.peer then
		s:on_horn(app.slot, true)
		Net.Shout:FireServer("horn", true)
	end
end
UserInputService.InputBegan:Connect(function(i, taken)
	if not taken and app.page and (i.KeyCode == Enum.KeyCode.Backspace or i.KeyCode == Enum.KeyCode.ButtonB) then
		app:back()
	elseif app.page and app.page.name == "pause" and i.KeyCode == Enum.KeyCode.P and not taken then
		app:resume()
	end
end)
Net.Crowd.OnClientEvent:Connect(function(what, a)
	if what == "roll" then
		app.crowd = a
		if app.page and app.page.crowd then
			app.page.crowd()
		end
	end
end)
-- A new window size, or Roblox's own buttons take more or less room: everything is laid out again.
local sized, lead = 0, Ui.lead()
local function again()
	sized += 1
	local n = sized
	task.delay(0.35, function()
		if n ~= sized or Ui.asking() then
			return
		end
		Ui.fit(workspace.CurrentCamera.ViewportSize)
		lead = Ui.lead()
		local s = app.session
		if s then
			s.hud:destroy()
			s.hud = app.hud(s)
			app.input:build()
			s.hud:rest(app.page ~= nil)
		end
		if app.page and app.page.name ~= "results" and app.page.name ~= "pass" then
			app:refresh()
		end
	end)
end
workspace.CurrentCamera:GetPropertyChangedSignal("ViewportSize"):Connect(again)
pcall(function()
	GuiService:GetPropertyChangedSignal("TopbarInset"):Connect(function()
		if math.abs(Ui.lead() - lead) > 5 then
			again()
		end
	end)
end)

-- the window may only now have its real size
Ui.fit(workspace.CurrentCamera.ViewportSize)
lead = Ui.lead()
app:mount("home")
local broke = 0
RunService:BindToRenderStep("FullLock", Enum.RenderPriority.Camera.Value + 1, function(dt: number)
	dt = min(dt, 0.12)
	local s = app.session
	local good, err = xpcall(function()
		if s and not app.loading then
			s:frame(dt)
			watch(dt)
		elseif not app.loading then
			app.garage:frame(dt)
		end
	end, function(e)
		return tostring(e) .. "\n" .. debug.traceback()
	end)
	if good then
		broke = 0
	else
		broke += 1
		if broke == 1 then
			warn("[Full Lock] " .. tostring(err))
		elseif broke > 90 and app.session then
			-- better back in the garage than stuck on the road
			broke = 0
			app:leave("home")
			Ui.toast("Something went wrong out there. Back in the garage.", "bad")
		end
	end
end)
script:SetAttribute("Ready", true)
_G.FullLock = if RunService:IsStudio() then app else nil
