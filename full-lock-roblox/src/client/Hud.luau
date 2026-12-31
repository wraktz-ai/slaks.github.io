--!nonstrict
-- Everything drawn over the road: speed, position, scores, map, call-outs, and the instruments of the drag strip.
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local TweenService = game:GetService("TweenService")
local Util = require(Shared.Util)
local Drag = require(Shared.Drag)
local Ui = require(script.Parent.Ui)
local new, label, C, clamp, fmt = Ui.new, Ui.label, Ui.C, Util.clamp, Util.fmt
local floor, max, min, sin, cos, rad, abs, ceil = math.floor, math.max, math.min, math.sin, math.cos, math.rad, math.abs, math.ceil
local GLASS = { bg = C.bg, alpha = 0.3 }

local function set(l, t: string)
	if l.Text ~= t then
		l.Text = t
	end
end
local function glass(o, kids)
	o.bg, o.alpha, o.round = GLASS.bg, o.alpha or GLASS.alpha, o.round or 6
	return new("Frame", o, kids)
end
local function shade(l)
	l.TextStrokeColor3, l.TextStrokeTransparency = C.bg, 0.55
	return l
end

-- ---------- call-outs, shared by every kind of outing ----------
local Calls = {}
Calls.__index = Calls
local TONE = { good = C.ok, gold = C.amb, bad = C.bad, bank = C.inf, win = C.amb, foul = C.red }
function Calls:calls(at)
	at = at or {}
	self.pops = new("Frame", { size = { 0, 500, 0, 110 }, pos = { 0.5, 0, at.pops or 0.33, 0 }, at = { 0.5, 0 }, col = 0, ha = "Center", z = 5 })
	self.big = shade(label("", { font = "logo", ts = 66, size = { 0, 700, 0, 90 }, xa = "Center", pos = { 0.5, 0, at.big or 0.2, 0 }, at = { 0.5, 0.5 }, z = 6, Visible = false }))
	self.note = glass({ size = { 0, 0, 0, 0 }, auto = "XY", pos = { 0.5, 0, at.note or 0.25, 0 }, at = { 0.5, 0 }, pad = { 8, 16, 9, 16 }, alpha = 0.14, z = 5, Visible = false }, { label("", { font = "semi", ts = 17, xa = "Center", auto = "XY" }) })
	self.words, self.noteT, self.popN = self.note:FindFirstChildOfClass("TextLabel"), 0, 0
	new("UISizeConstraint", { MaxSize = Vector2.new(Ui.px(440), 1000) }).Parent = self.words
	self.words.TextWrapped = true
	for _, f in { self.pops, self.big, self.note } do
		f.Parent = self.gui
	end
end
function Calls:fade(dt: number)
	if self.noteT > 0 then
		self.noteT -= dt
		if self.noteT <= 0 then
			self.note.Visible = false
		end
	end
end
-- Short call-out in the middle of the screen.
function Calls:pop(main: string, pts: number?, tone: string?)
	local col = TONE[tone or ""] or C.white
	self.popN += 1
	local f = new("Frame", { auto = "XY", row = 9, LayoutOrder = self.popN }, {
		shade(label(main, { font = "bold", ts = 25, ink = col })),
		if pts and pts ~= 0 then shade(label((if pts > 0 then "+" else "−") .. fmt(abs(pts)), { font = "num", ts = 21, ink = col })) else false,
	})
	f.Parent = self.pops
	local L = {}
	for _, c in self.pops:GetChildren() do
		if c:IsA("GuiObject") then
			table.insert(L, c)
		end
	end
	if #L > (self.popMax or 3) then
		table.sort(L, function(a, b)
			return a.LayoutOrder < b.LayoutOrder
		end)
		L[1]:Destroy()
	end
	task.delay(1.5, function()
		f:Destroy()
	end)
end
function Calls:shout(text: string, tone: string?)
	self.shouts = (self.shouts or 0) + 1
	local n = self.shouts
	self.big.Text, self.big.TextColor3, self.big.Visible = text, TONE[tone or ""] or C.white, text ~= ""
	self.big.TextSize = min(100, Ui.px(if tone == "sm" then 50 elseif tone == "num" then 100 else 78))
	self.big.TextTransparency, self.big.TextStrokeTransparency = 0, 0.55
	if text ~= "" and tone ~= "hold" then
		task.delay(if tone == "num" then 0.65 else 1.2, function()
			if self.shouts == n and self.big.Parent then
				TweenService:Create(self.big, TweenInfo.new(0.3), { TextTransparency = 1, TextStrokeTransparency = 1 }):Play()
			end
		end)
	end
end
function Calls:say(text: string, secs: number?)
	self.words.Text = text
	self.note.Visible = text ~= ""
	self.noteT = secs or 2.5
end
function Calls:clear()
	self:shout("")
	for _, c in self.pops:GetChildren() do
		if c:IsA("GuiObject") then
			c:Destroy()
		end
	end
	self.note.Visible, self.noteT = false, 0
end
-- With a results sheet open only the big words stay.
function Calls:rest(on: boolean)
	if on == (self.resting == true) then
		return
	end
	self.resting = on
	for _, f in self.gui:GetChildren() do
		if f:IsA("GuiObject") and f ~= self.big and f ~= self.pops and f ~= self.note then
			if on then
				f:SetAttribute("was", f.Visible)
			end
			f.Visible = not on and f:GetAttribute("was") == true
		end
	end
	if on then
		self.note.Visible = false
	end
end
function Calls:destroy()
	self.gui:Destroy()
end
-- The buttons at the top right.
function Calls:buttons(app, list)
	local box = glass({ size = { 0, 0, 0, 44 }, auto = "X", pos = { 1, -11, 0, 10 }, at = { 1, 0 }, row = 0, Name = "Buttons", z = 8 })
	for i, b in list do
		local x = Ui.iconBtn(b[1], b[2], { ink = C.white })
		x.LayoutOrder = i
		x.Parent = box
	end
	box.Parent = self.gui
	return box
end

-- ---------- the instruments at the foot of the picture ----------
-- A wide rev counter: a slice of a circle much larger than the dial, so it stays low and leaves the road free.
local R, HALF, SEG = 158, 44, 44
local Dash = {}
Dash.__index = Dash
function Dash.new(s, parent)
	local d = s.me.car.d
	local top = ceil((d.red + 350) / 1000) * 1000
	local self: any = setmetatable({ s = s, car = s.me.car, top = top, seg = {}, at = -1, mph = s.app.opt.unit == "mph" }, Dash)
	local f = new("Frame", { size = { 0, 232, 0, 90 }, pos = { 0.5, 0, 1, -7 }, at = { 0.5, 1 }, Name = "Dash" })
	local disc = new("Frame", { size = { 1, 0, 1, 0 }, clip = true, round = 8 }, { new("Frame", { bg = C.bg, alpha = 0.3, size = { 0, R * 2, 0, R * 2 }, pos = { 0.5, 0, 0, 160 - 2 }, at = { 0.5, 0.5 }, round = "full" }) })
	disc.Parent = f
	local red, n = d.red / top, top / 1000
	for i = 0, SEG do
		local q = i / SEG
		local a = (q * 2 - 1) * HALF
		local hot = q >= red - 0.001
		local t = new("Frame", { bg = if hot then C.red else C.white, alpha = 0.72, size = { 0, 2.6, 0, 9 }, pos = { 0.5, sin(rad(a)) * 146, 0, 158 - cos(rad(a)) * 146 }, at = { 0.5, 0.5 }, Rotation = a, z = 2 })
		t.Parent = f
		self.seg[i] = t
	end
	for i = 0, n do
		if n <= 11 or i % 2 == 0 then
			local a = (i / n * 2 - 1) * HALF
			label(tostring(i), { font = "num", ts = 11.5, ink = if i / n >= red - 0.001 then C.bad else C.dim, auto = "XY", pos = { 0.5, sin(rad(a)) * 131, 0, 158 - cos(rad(a)) * 131 }, at = { 0.5, 0.5 }, z = 2 }).Parent = f
		end
	end
	-- the needle turns with a square that has the middle of the dial as its middle
	self.needle = new("Frame", { size = { 0, 10, 0, 316 }, pos = { 0.5, 0, 0, 158 }, at = { 0.5, 0.5 }, z = 3 }, { new("Frame", { bg = C.red, size = { 0, 3, 0, 26 }, pos = { 0.5, 0, 0, 2 }, at = { 0.5, 0 } }) })
	self.needle.Parent = f
	self.gear = label("N", { font = "num", ts = 19, bg = C.ctl2, size = { 0, 26, 0, 28 }, auto = "None", xa = "Center", round = 4 })
	self.speed = label("0", { font = "num", ts = 38, size = { 0, 74, 0, 57 }, auto = "None", xa = "Center" })
	new("Frame", { size = { 1, 0, 0, 42 }, pos = { 0, 0, 1, -8 }, at = { 0, 1 }, row = 5, ha = "Center", z = 3 }, { self.gear, self.speed, label(if self.mph then "mph" else "km/h", { ts = 14, ink = C.dim, size = { 0, 34, 0, 20 }, auto = "None" }) }).Parent = f
	if d.nitro ~= 0 then
		self.nos = new("Frame", { bg = C.inf, size = { 1, 0, 1, 0 }, round = "full" })
		new("Frame", { bg = C.ctl2, size = { 0, 120, 0, 4 }, pos = { 0.5, 0, 1, -4 }, at = { 0.5, 1 }, round = "full", z = 3 }, { self.nos }).Parent = f
	end
	self.angle = shade(label("", { font = "num", ts = 25, xa = "Center", auto = "None", size = { 0, 90, 0, 30 }, pos = { 0.5, 0, 0, -4 }, at = { 0.5, 1 } }))
	self.angle.Parent = f
	f.Parent = parent
	self.el = f
	return self
end
function Dash:update()
	local c, s = self.car, self.s
	local q = clamp(c.rpm / self.top, 0, 1)
	local k = floor(q * SEG)
	if k ~= self.at then
		for i = min(k, self.at) + 1, max(k, self.at) do
			if self.seg[i] then
				self.seg[i].BackgroundTransparency = if i <= k then 0 else 0.72
			end
		end
		self.at = k
	end
	self.needle.Rotation = (q * 2 - 1) * HALF
	set(self.gear, if c.reverse then "R" elseif s.state == "count" then "N" else tostring(c.gear + 1))
	local v = if abs(c.vx) < 0.3 and c:speed() < 0.5 then 0 else c:kmh()
	set(self.speed, tostring(floor((if self.mph then v * 0.6214 else v) + 0.5)))
	if self.nos then
		self.nos.Size = UDim2.fromScale(c.nos, 1)
	end
	local a = abs(math.deg(c.beta))
	set(self.angle, if a > 9 and a < 110 and c:speed() > 4 then floor(a + 0.5) .. "°" else "")
end

-- ---------- races, drift runs, tandems, time attacks and free runs ----------
local Hud = setmetatable({}, { __index = Calls })
Hud.__index = Hud
Hud.Calls, Hud.Dash, Hud.set, Hud.glass, Hud.shade = Calls, Dash, set, glass, shade
function Hud.new(s, class: any?)
	local self: any = setmetatable({ s = s, k = 0 }, class or Hud)
	local app, cfg = s.app, s.cfg
	self.gui = Ui.layer("FullLockHud", 1, "DeviceSafeInsets")
	local m = cfg.mode
	local scored = m == "drift" or m == "free"
	-- top left: place, lap, time and the map, clear of Roblox's own buttons
	local lead = min(Ui.lead(), Ui.W * 0.3)
	self.lap, self.time, self.best = label("", { font = "num", ts = 17 }), label("", { font = "num", ts = 17 }), label("", { font = "num", ts = 17, ink = C.amb })
	if m == "race" and #s.others > 0 then
		self.place, self.of = label("", { font = "num", ts = 28, size = { 0, 0, 0, 34 }, auto = "X" }), label("", { font = "num", ts = 16, ink = C.dim })
	end
	if m ~= "tandem" then
		glass({ auto = "XY", pos = { 0, max(15, lead), 0, 8 }, row = 12, pad = { 5, 12, 5, 12 } }, { if self.place then new("Frame", { auto = "XY", row = 4 }, { self.place, self.of }) else false, self.lap, self.time, self.best }).Parent = self.gui
	end
	self:map()
	if scored then
		self.total = label("0", { font = "num", ts = 30, xa = "Center", size = { 0, 0, 0, 40 }, auto = "X" })
		self.run, self.mult = label("", { font = "num", ts = 18 }), label("", { font = "num", ts = 18, bg = C.red, ink = C.ink, pad = { 0, 7, 0, 7 }, round = 4 })
		self.chain = new("Frame", { auto = "XY", row = 7, Visible = false }, { self.run, self.mult })
		if cfg.goals then
			self.goal = new("Frame", { bg = C.white, size = { 0, 0, 1, 0 }, round = "full" })
			self.goals = {}
			local bar = new("Frame", { bg = C.bg, alpha = 0.35, size = { 0, 210, 0, 5 }, round = "full" }, { self.goal })
			for i = 1, 3 do
				self.goals[i] = Ui.icon("star", 13, C.line, { at = { 0.5, 0.5 }, z = 3 })
				self.goals[i].Parent = bar
			end
			self.goalBar = bar
		end
		glass({ auto = "XY", pos = { 0.5, 0, 0, 6 }, at = { 0.5, 0 }, col = 3, ha = "Center", pad = { 0, 16, 8, 16 } }, { self.total, self.goalBar or false, self.chain }).Parent = self.gui
	elseif m == "tandem" then
		local function side(name: string, right: boolean)
			local l = label("0.0", { font = "num", ts = 28, xa = if right then "Right" else "Left", size = { 1, 0, 0, 32 }, auto = "None" })
			return l, new("Frame", { size = { 0, 104, 0, 58 }, col = 0, pad = { 6, 12, 4, 12 } }, { label(name, { ts = 13, ink = C.dim, size = { 1, 0, 0, 15 }, auto = "None", trunc = true, xa = if right then "Right" else "Left" }), l })
		end
		local a, b
		self.mine, a = side(app.name, false)
		self.his, b = side(s.others[1].name, true)
		self.role, self.near, self.bar = label("LEAD", { font = "bold", ts = 15 }), label("", { font = "num", ts = 14, ink = C.dim }), new("Frame", { bg = C.red, size = { 0, 0, 1, 0 }, round = "full" })
		glass({ auto = "X", size = { 0, 0, 0, 58 }, pos = { 0.5, 0, 0, 6 }, at = { 0.5, 0 }, row = 0 }, { a, new("Frame", { size = { 0, 96, 0, 58 }, col = 3, ha = "Center", va = "Center" }, { self.role, new("Frame", { bg = C.ctl2, size = { 0, 80, 0, 4 }, round = "full" }, { self.bar }), self.near }), b }).Parent = self.gui
	elseif m == "time" then
		self.clock = label("0:00.00", { font = "num", ts = 32, xa = "Center", size = { 0, 0, 0, 42 }, auto = "X" })
		glass({ auto = "XY", pos = { 0.5, 0, 0, 6 }, at = { 0.5, 0 }, pad = { 0, 16, 2, 16 }, row = 0 }, { self.clock }).Parent = self.gui
	end
	self.dash = Dash.new(s, self.gui)
	self:buttons(app, { { "reset", function()
		app.input:call("reset")
	end }, { "cam", function()
		app:camera()
	end }, { "pause", function()
		app:pause()
	end } })
	self:calls({ big = 0.3, pops = 0.36, note = 0.27 })
	return self
end
-- The course from above with a dot for every car.
function Hud:map()
	local t, L = self.s.track, {}
	local x0, x1, z0, z1 = 1e9, -1e9, 1e9, -1e9
	for i = 0, t.n - 1 do
		local x, z = t:val("X", i), t:val("Z", i)
		x0, x1, z0, z1 = min(x0, x), max(x1, x), min(z0, z), max(z1, z)
	end
	local k = 0.9 / max(x1 - x0, z1 - z0)
	self.where = function(x: number, z: number): UDim2
		return UDim2.fromScale(0.5 + ((x0 + x1) / 2 - x) * k, 0.5 + ((z0 + z1) / 2 - z) * k)
	end
	local n = min(120, t.n)
	for j = 0, n - 1 do
		local i = floor(j / n * t.n)
		L[j + 1] = Path2DControlPoint.new(self.where(t:val("X", i), t:val("Z", i)))
	end
	local f = new("Frame", { size = { 0, 92, 0, 92 }, pos = { 0, 17, 0, 62 }, Name = "Map" })
	for _, w in { { C.bg, 6.5, 0.45, 1 }, { C.white, 2.6, 0, 2 } } do
		local p: any = Instance.new("Path2D")
		p.Color3, p.Thickness, p.Transparency, p.ZIndex, p.Closed = w[1], w[2] * Ui.k, w[3], w[4], true
		p:SetControlPoints(L)
		p.Parent = f
	end
	self.dots, self.mapBox = {}, f
	for _, o in self.s.others do
		self:dot(o)
	end
	self:dot(self.s.me)
	f.Parent = self.gui
end
function Hud:dot(o)
	local me = o == self.s.me
	local d = new("Frame", { bg = if me then C.red else C.white, size = { 0, if me then 9 else 7, 0, if me then 9 else 7 }, at = { 0.5, 0.5 }, round = "full", line = C.bg, lw = 1.2, z = if me then 5 else 4 })
	d.Parent = self.mapBox
	table.insert(self.dots, { o, d })
end
function Hud:undot(o)
	for i, d in self.dots do
		if d[1] == o then
			d[2]:Destroy()
			table.remove(self.dots, i)
			break
		end
	end
end
function Hud:update(dt: number)
	local s = self.s
	local cfg, me = s.cfg, s.me
	self.k += 1
	self.dash:update()
	if self.k % 3 == 0 then
		for _, d in self.dots do
			d[2].Position = self.where(d[1].car.x, d[1].car.z)
		end
	end
	if self.place and self.k % 6 == 0 then
		local w = Util.ordinal(me.place)
		set(self.place, tostring(me.place))
		set(self.of, w:sub(#tostring(me.place) + 1) .. " / " .. (#s.others + 1))
	end
	set(self.lap, if s.laps > 0 then `LAP {clamp(me.lap + 1, 1, s.laps)}/{s.laps}` elseif cfg.mode == "free" then "FREE RUN" elseif cfg.mode == "tandem" then "PASS " .. ((s.round or 0) + 1) else "")
	if self.clock then
		set(self.clock, Util.time(if me.lap >= 0 then s.lapT else 0))
		set(self.best, if s.bestLap then "BEST " .. Util.time(s.bestLap) elseif cfg.times then "GOLD " .. Util.time(cfg.times[3]) else "")
	elseif cfg.mode == "race" or cfg.mode == "drift" then
		set(self.time, Util.time(s.T))
	end
	local D = s.score
	if self.total and D then
		set(self.total, fmt(D.total))
		local live = D:pending() > 40
		self.chain.Visible = live
		if live then
			set(self.run, "+" .. fmt(D.run))
			set(self.mult, "×" .. D.mult)
		end
		if self.goal then
			local G = cfg.goals
			if self.G ~= G then
				self.G = G
				for i, g in G do
					self.goals[i].Position = UDim2.fromScale(g / G[3], 0.5)
				end
			end
			self.goal.Size = UDim2.fromScale(clamp(D.total / G[3], 0, 1), 1)
			for i, g in G do
				local on = D.total >= g
				if self.goals[i]:GetAttribute("on") ~= on then
					self.goals[i]:SetAttribute("on", on)
					Ui.tint(self.goals[i], if on then C.amb else C.off)
				end
			end
		end
	end
	if self.bar then
		set(self.mine, string.format("%.1f", s.judge.me:score()))
		set(self.his, string.format("%.1f", s.judge.ot:score()))
		set(self.role, if s.role == "lead" then "LEAD" else "CHASE")
		self.bar.Size = UDim2.fromScale(clamp(s.passK, 0, 1), 1)
		set(self.near, if s.gap < 60 then floor(s.gap + 0.5) .. " m" else "")
		self.near.TextColor3 = if s.gap < 9 then C.amb else C.dim
	end
	self:fade(dt)
end

-- ---------- the drag strip ----------
local NAMES = { [201] = "1/8 MILE", [402] = "1/4 MILE", [805] = "1/2 MILE" }
local DragHud = setmetatable({}, { __index = Calls })
DragHud.__index = DragHud
Hud.Drag = DragHud
local A0, SPAN, N = -115, 230, 58
function DragHud.new(s)
	local app, d = s.app, s.me.car.d
	local top = ceil((d.red + 350) / 1000) * 1000
	local self: any = setmetatable({ s = s, k = 0, top = top, seg = {}, ph = "", red = d.red / top, mph = app.opt.unit == "mph", popMax = 1, lo = 9, hi = 9 }, DragHud)
	self.gui = Ui.layer("FullLockHud", 1, "DeviceSafeInsets")
	local o, lead = s.others[1], min(Ui.lead(), Ui.W * 0.3)
	glass({ auto = "XY", row = 11, pad = { 5, 11, 5, 11 }, pos = { 0, max(15, lead), 0, 13 } }, { label(NAMES[floor(s.dist + 0.5)] or "", { font = "num", ts = 17 }), label(if o then "VS " .. string.upper(o.name) elseif s.cfg.times then string.format("GOLD %.2f", s.cfg.times[3]) else "", { font = "num", ts = 17, ink = C.amb }) }).Parent = self.gui
	-- the dial: a ring of short strokes, with the green window among them
	local size = 176
	local f = new("Frame", { size = { 0, size, 0, size }, pos = { 0.5, 0, 1, 14 }, at = { 0.5, 1 }, Name = "Tach" }, { new("Frame", { bg = C.bg, alpha = 0.28, size = { 1, 0, 1, 0 }, round = "full" }) })
	for i = 0, N do
		local a = A0 + SPAN * i / N
		local t = new("Frame", { bg = C.white, alpha = 0.7, size = { 0, 4, 0, 11 }, pos = { 0.5, sin(rad(a)) * 78, 0.5, -cos(rad(a)) * 78 }, at = { 0.5, 0.5 }, Rotation = a, z = 2 })
		t.Parent = f
		self.seg[i] = t
	end
	for i = 0, top / 1000 do
		if top <= 11000 or i % 2 == 0 then
			local a = A0 + SPAN * i / (top / 1000)
			label(tostring(i), { font = "num", ts = 13, ink = C.dim, pos = { 0.5, sin(rad(a)) * 60, 0.5, -cos(rad(a)) * 60 }, at = { 0.5, 0.5 }, z = 2 }).Parent = f
		end
	end
	self.needle = new("Frame", { size = { 0, 10, 1, 0 }, pos = { 0.5, 0, 0.5, 0 }, at = { 0.5, 0.5 }, z = 3 }, { new("Frame", { bg = C.red, size = { 0, 3.5, 0, 36 }, pos = { 0.5, 0, 0, 5 }, at = { 0.5, 0 } }) })
	self.needle.Parent = f
	self.gear, self.speed = label("N", { font = "num", ts = 20, bg = C.ctl2, size = { 0, 27, 0, 27 }, auto = "None", xa = "Center", round = 4 }), label("0", { font = "num", ts = 36, size = { 0, 90, 0, 44 }, auto = "None", xa = "Center" })
	new("Frame", { auto = "XY", pos = { 0.5, 0, 0.53, 0 }, at = { 0.5, 0.5 }, col = 0, ha = "Center", z = 3 }, { self.gear, self.speed, label(if self.mph then "mph" else "km/h", { ts = 13, ink = C.dim }) }).Parent = f
	if d.nitro ~= 0 then
		self.nos = new("Frame", { bg = C.inf, size = { 1, 0, 1, 0 }, round = "full" })
		new("Frame", { bg = C.ctl2, size = { 0, 70, 0, 4 }, pos = { 0.5, 0, 0.84, 0 }, at = { 0.5, 0 }, round = "full", z = 3 }, { self.nos }).Parent = f
	end
	f.Parent = self.gui
	self.tach = f
	-- tyre heat
	local function pc(v: number): number
		return clamp((v - Drag.HEAT.cold) / (Drag.HEAT.max - Drag.HEAT.cold), 0, 1)
	end
	self.pc = pc
	self.mark, self.deg = new("Frame", { bg = C.white, size = { 0, 4, 0, 18 }, at = { 0.5, 0.5 }, pos = { 0, 0, 0.5, 0 }, z = 3 }), label("30°", { font = "num", ts = 17, size = { 0, 44, 0, 22 }, auto = "None", xa = "Right" })
	self.heat = glass({ auto = "XY", row = 10, pad = { 7, 13, 7, 13 }, pos = { 0.5, 0, 0, 60 }, at = { 0.5, 0 } }, { label("TYRES", { font = "bold", ts = 14 }), new("Frame", { bg = C.ctl2, size = { 0, 170, 0, 8 }, round = "full" }, { new("Frame", { bg = C.ok, size = { pc(Drag.HEAT.hi) - pc(Drag.HEAT.lo), 0, 1, 0 }, pos = { pc(Drag.HEAT.lo), 0, 0, 0 }, z = 2 }), self.mark }), self.deg })
	self.heat.Parent = self.gui
	-- the light tree
	self.bulbs = {}
	local cols = {}
	for lane = 1, 1 + #s.others do
		local L = {}
		for j, c in { C.white, C.white, C.amb, C.amb, C.amb, C.ok, C.red } do
			local b = new("Frame", { bg = C.ctl2, size = { 0, if j < 3 then 11 else 17, 0, if j < 3 then 11 else 17 }, round = "full" })
			table.insert(self.bulbs, { b, c })
			L[j] = b
		end
		cols[lane] = new("Frame", { auto = "XY", col = 4, ha = "Center" }, L)
	end
	self.tree = glass({ auto = "XY", row = 10, pad = { 8, 10, 8, 10 }, pos = { 0.5, 0, 0, 58 }, at = { 0.5, 0 } }, cols)
	self.tree.Parent = self.gui
	-- the race so far
	local line = new("Frame", { bg = C.white, alpha = 0.45, size = { 0, 300, 0, 4 }, round = "full" })
	self.rows = {}
	for i, e in { s.me, o } do
		local m = new("Frame", { bg = if i == 1 then C.red else C.white, size = { 0, 13, 0, 13 }, at = { 0.5, 0.5 }, pos = { 0, 0, 0.5, 0 }, round = "full", line = C.bg, lw = 1.5, z = 4 - i })
		m.Parent = line
		table.insert(self.rows, { e, m })
	end
	self.gap, self.time = shade(label("", { font = "num", ts = 24 })), shade(label("0.00", { font = "num", ts = 24 }))
	self.race = new("Frame", { auto = "XY", col = 6, ha = "Center", pos = { 0.5, 0, 0, 14 }, at = { 0.5, 0 } }, { line, new("Frame", { auto = "XY", row = 14 }, { self.gap, self.time }) })
	self.race.Parent = self.gui
	self.rt = shade(label("", { font = "num", ts = 20, pos = { 0.5, 0, 0, 92 }, at = { 0.5, 0 } }))
	self.rt.Parent = self.gui
	self:buttons(app, { { "cam", function()
		app:camera()
	end }, { "pause", function()
		app:pause()
	end } })
	self:calls({ pops = 0.36, big = 0.18, note = 0.52 })
	-- hints stand at the left, clear of the dial and the tree
	self.note.AnchorPoint, self.note.Position, self.words.TextXAlignment = Vector2.zero, Ui.dim({ 0, 15, 0, 62 }), Enum.TextXAlignment.Left
	self.words:FindFirstChildOfClass("UISizeConstraint").MaxSize = Vector2.new(Ui.px(clamp(Ui.W / 2 - 200, 170, 260)), 1000)
	return self
end
-- Moves the green window on the dial. All four are shares of the redline: perfect from lo to hi, fair from a to b.
function DragHud:window(lo: number?, hi: number?, a: number?, b: number?)
	local r = self.red
	self.lo, self.hi = lo or 9, hi or 9
	for i = 0, N do
		local q = i / N / r
		local t = self.seg[i]
		local green, fair = lo and q >= (lo :: number) - 0.004 and q <= (hi :: number) + 0.004, a and q >= (a :: number) and q <= (b :: number)
		t.BackgroundColor3 = if green then C.ok elseif fair then C.amb elseif q >= 0.985 then C.red else C.white
		t.BackgroundTransparency = if green then 0 elseif fair then 0.25 else 0.7
	end
end
function DragHud:react(t: number)
	set(self.rt, string.format("%.3f reaction", t))
	task.delay(2.5, function()
		if self.rt.Parent then
			self.rt.Text = ""
		end
	end)
end
function DragHud:update(dt: number)
	local s = self.s
	local L, c = s.me.L, s.me.car
	local o = s.others[1] and s.others[1].L
	self.k += 1
	local key = L.ph .. c.gear .. s.state
	if key ~= self.ph and not self.resting then
		self.ph = key
		local run, line = L.ph == "run", L.ph == "line" or L.ph == "roll"
		local w, b, k = 0.035 * s.wide, s.best[c.gear + 1], s:slack(c.gear)
		if line then
			self:window(s.lp - w, s.lp + w, s.lp - w - 0.055, s.lp + w + 0.055)
		elseif run and b then
			self:window(b - k, 0.985, b - k - 0.038, 0.985)
		else
			self:window()
		end
		self.heat.Visible = L.ph == "box"
		self.tree.Visible = line or (run and s.T < 1.2)
		self.race.Visible = run or L.ph == "stop"
		self.tach.Visible = s.state ~= "done"
		set(self.gear, if line or L.ph == "box" then "N" else tostring(c.gear + 1))
	end
	if self.tree.Visible and L.ph == "run" and s.T > 1.2 then
		self.tree.Visible = false
	end
	local x = c.rpm / c.d.red
	self.needle.Rotation = A0 + SPAN * clamp(c.rpm / self.top, 0, 1)
	local inn = x >= self.lo and x <= self.hi
	if inn ~= self.inn then
		self.inn = inn
		self.speed.TextColor3 = if inn then C.ok else C.fg
		local up = s.app.input.box.up
		if up then
			up.BackgroundColor3 = if inn and L.ph == "run" then C.ok else C.bg
		end
	end
	set(self.speed, tostring(floor(c.vx * (if self.mph then 2.23694 else 3.6) + 0.5)))
	if self.nos then
		self.nos.Size = UDim2.fromScale(c.nos, 1)
	end
	if L.ph == "box" then
		self.mark.Position = UDim2.fromScale(self.pc(L.heat), 0.5)
		set(self.deg, floor(L.heat + 0.5) .. "°")
	end
	for i, b in self.bulbs do
		local on = s.lamps[i] == true
		if b[3] ~= on then
			b[3] = on
			b[1].BackgroundColor3 = if on then b[2] else C.ctl2
		end
	end
	if self.race.Visible then
		for _, r in self.rows do
			r[2].Position = UDim2.fromScale(clamp(r[1].prog / s.dist, 0, 1), 0.5)
		end
		set(self.time, string.format("%.2f", (L.et or s.clock - (L.t0 or s.clock)) :: number))
		if o and not L.et and self.k % 5 == 0 then
			local g = floor(s.me.prog - s.others[1].prog + 0.5)
			set(self.gap, if g == 0 then "LEVEL" else (if g > 0 then "+" else "−") .. abs(g) .. " m")
			self.gap.TextColor3 = if g > 0 then C.ok elseif g < 0 then C.bad else C.white
		end
	end
	self:fade(dt)
end
function DragHud:clear()
	Calls.clear(self)
	self.ph, self.rt.Text = "", ""
end

return Hud
