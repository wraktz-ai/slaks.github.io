--!nonstrict
-- Steering and pedals from touch, tilt, keyboard or gamepad, blended into one set of controls. + steer = left, like the physics.
local GuiService = game:GetService("GuiService")
local UserInputService = game:GetService("UserInputService")
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Util = require(Shared.Util)
local Ui = require(script.Parent.Ui)
local clamp = Util.clamp
local abs, max, min, exp, floor = math.abs, math.max, math.min, math.exp, math.floor
local Key, Kind, C = Enum.KeyCode, Enum.UserInputType, Ui.C

local Input = {}
Input.__index = Input
local PEDALS = { gas = true, brake = true, hand = true, nos = true }
local ARROWS = { left = true, right = true }
local KEYS = { left = { Key.A, Key.Left }, right = { Key.D, Key.Right }, gas = { Key.W, Key.Up }, brake = { Key.S, Key.Down }, hand = { Key.Space }, nos = { Key.LeftShift, Key.RightShift, Key.N } }
local PRESS = { [Key.C] = "camera", [Key.R] = "reset", [Key.P] = "pause", [Key.E] = "up", [Key.Q] = "down", [Key.H] = "horn", [Key.ButtonY] = "camera", [Key.ButtonB] = "reset", [Key.ButtonSelect] = "pause", [Key.DPadDown] = "pause", [Key.ButtonR1] = "up", [Key.ButtonL1] = "down", [Key.DPadUp] = "horn" }
local DRAG = { [Key.Space] = "up", [Key.Right] = "up", [Key.Return] = "up", [Key.ButtonA] = "up" }

function Input.new(app)
	local self: any = setmetatable({
		app = app, steer = 0, gas = 0, brake = 0, hand = 0, nos = 0, look = { x = 0, y = 0, held = false }, on = {}, live = false, kind = "race", nosOn = false, fingers = {}, box = {}, side = 1, tilt = 0,
	}, Input)
	self.touch = UserInputService.TouchEnabled and not UserInputService.KeyboardEnabled
	pcall(function()
		self.touch = UserInputService.PreferredInput == Enum.PreferredInput.Touch
	end)
	UserInputService.InputBegan:Connect(function(i, taken)
		self:began(i, taken)
	end)
	UserInputService.InputChanged:Connect(function(i)
		self:changed(i)
	end)
	UserInputService.InputEnded:Connect(function(i)
		self:ended(i)
	end)
	UserInputService.WindowFocusReleased:Connect(function()
		self:clear()
	end)
	return self
end
function Input:used(touch: boolean)
	if self.touch ~= touch then
		self.touch = touch
		if self.gui then
			self.gui.Enabled = touch and self.live
		end
	end
end

-- ---------- the buttons on the glass ----------
-- Builds them for a kind of outing. Positions are from the bottom left or right corner, in points.
function Input:build(kind: string?)
	local opt = self.app.opt
	self.kind = kind or self.kind
	if not self.gui then
		self.gui = Ui.layer("FullLockPads", 2, "DeviceSafeInsets")
	end
	self.gui:ClearAllChildren()
	self.box, self.knob = {}, nil
	table.clear(self.fingers)
	local tall = Ui.H > 500
	local u = (if tall then 104 else 86) * opt.size
	local g, edge = 9, 15
	local function pad(name: string, icon: string, words: string?, right: boolean, x: number, y: number, w: number, h: number)
		if opt.flip then
			right = not right
		end
		local ic = min(w, h) * (if words then 0.32 else 0.42)
		local f = Ui.new("Frame", { bg = C.bg, alpha = 1 - opt.see, size = { 0, w, 0, h }, round = u * 0.17, line = C.white, lw = 1.5, la = 0.74, at = { if right then 1 else 0, 1 }, pos = { if right then 1 else 0, if right then -x else x, 1, -y }, Name = name }, {
			Ui.new("Frame", { size = { 1, 0, 1, 0 }, col = 5, ha = "Center", va = "Center" }, { Ui.icon(icon, ic, C.white), if words then Ui.label(words, { font = "bold", ts = 14, ink = C.white }) else false }),
		})
		f.Parent = self.gui
		self.box[name] = f
	end
	if self.kind == "drag" then
		pad("up", "up", "SHIFT", false, edge, edge, u * 1.55, u * 1.4)
		if not opt.autogas then
			pad("gas", "pedal", "GAS", true, edge, edge, u * 1.55, u * 1.4)
		end
		pad("nos", "nitro", nil, true, edge + u * 0.22, edge + (if opt.autogas then 0 else u * 1.4 + g), u * 1.1, u * 0.85)
	else
		if opt.steer == "pads" then
			pad("left", "left", nil, false, edge, edge, u, u)
			pad("right", "right", nil, false, edge + u + g, edge, u, u)
		elseif opt.steer == "stick" then
			local w, h = u * 2.1, u * 0.9
			local f = Ui.new("Frame", { bg = C.bg, alpha = 1 - opt.see, size = { 0, w, 0, h }, round = u * 0.17, line = C.white, lw = 1.5, la = 0.74, at = { if opt.flip then 1 else 0, 1 }, pos = { if opt.flip then 1 else 0, if opt.flip then -edge else edge, 1, -edge }, Name = "stick" }, {
				Ui.icon("left", h * 0.36, C.white, { pos = { 0.08, 0, 0.5, 0 }, at = { 0, 0.5 } }), Ui.icon("right", h * 0.36, C.white, { pos = { 0.92, 0, 0.5, 0 }, at = { 1, 0.5 } }),
				Ui.new("Frame", { bg = C.white, alpha = 0.2, size = { 0, h * 0.72, 0, h * 0.72 }, round = u * 0.14, at = { 0.5, 0.5 }, pos = { 0.5, 0, 0.5, 0 }, Name = "Knob" }),
			})
			f.Parent = self.gui
			self.box.stick, self.knob = f, f:FindFirstChild("Knob")
		end
		local low = if opt.autogas and self.kind ~= "meet" then 0 else 1
		if low == 1 then
			pad("gas", "pedal", "GAS", true, edge, edge, u, u * 1.28)
		end
		pad("brake", "pedal", "BRAKE", true, edge + (u + g) * low, edge, u, u)
		pad("hand", "hand", nil, true, edge, edge + (if low == 1 then u * 1.28 else u) + g, u, u)
		pad("nos", "nitro", nil, true, edge + u + g, edge + (if low == 1 then u * 1.28 else u) + g, u, u)
		if opt.manual then
			pad("up", "plus", nil, true, edge + (u + g) * (1 + low), edge + u * 0.7 + g, u * 0.7, u * 0.7)
			pad("down", "minus", nil, true, edge + (u + g) * (1 + low), edge, u * 0.7, u * 0.7)
		end
	end
	if self.box.nos then
		self.box.nos.Visible = self.nosOn
	end
	self.gui.Enabled = self.touch and self.live
end
function Input:showNos(on: boolean)
	self.nosOn = on
	if self.box.nos then
		self.box.nos.Visible = on
	end
end
-- Turns driving on or off. In the menus only the look round the car works.
function Input:drive(on: boolean, kind: string?)
	self.live = on
	self:clear()
	if on then
		self:build(kind)
	elseif self.gui then
		self.gui.Enabled = false
	end
end
-- The closest button within reach of a finger. Thumbs miss, so near is good enough.
function Input:hit(x: number, y: number, group, reach: number): string?
	local best, d0 = nil, reach * Ui.k
	for name, f in self.box do
		if f.Visible and (not group or group[name]) then
			local p, s = f.AbsolutePosition, f.AbsoluteSize
			local dx, dy = max(p.X - x, 0, x - p.X - s.X), max(p.Y - y, 0, y - p.Y - s.Y)
			local d = math.sqrt(dx * dx + dy * dy) + (abs(x - p.X - s.X / 2) + abs(y - p.Y - s.Y / 2)) * 0.001
			if d < d0 then
				best, d0 = name, d
			end
		end
	end
	return best
end
function Input:paint()
	for name, f in self.box do
		local on = self:has(name)
		if f:GetAttribute("on") ~= on then
			f:SetAttribute("on", on)
			f.BackgroundColor3 = if on then C.red else C.bg
			f.BackgroundTransparency = if on then 0.25 else 1 - self.app.opt.see
		end
	end
	local held = self.mouse ~= nil
	for _, p in self.fingers do
		held = held or p.c == "look"
	end
	self.look.held = held
end
-- A thumb that slides from the gas to the handbrake or the nitro keeps the gas down.
function Input:has(c: string): boolean
	for _, p in self.fingers do
		if p.c == c or (c == "gas" and p.from == "gas" and (p.c == "hand" or p.c == "nos")) then
			return true
		end
	end
	return false
end

-- ---------- events ----------
function Input:began(i, taken: boolean)
	if i.UserInputType == Kind.Touch then
		self:used(true)
		if taken then
			return
		end
		local x, y = i.Position.X, i.Position.Y
		local c = if self.live then self:hit(x, y, nil, 26) else nil
		local p: any = { x = x, y = y, x0 = x }
		if c == "up" or c == "down" then
			self:call(c)
		elseif c == "stick" then
			local f = self.box.stick
			p.x0, p.w = f.AbsolutePosition.X + f.AbsoluteSize.X / 2, f.AbsoluteSize.X * 0.36
		elseif not c and self.live and self.box.stick and (if self.app.opt.flip then x > Ui.W * Ui.k * 0.55 else x < Ui.W * Ui.k * 0.45) and y > Ui.H * Ui.k * 0.3 then
			-- the slider works from wherever the thumb lands on its half of the screen
			c, p.w = "stick", self.box.stick.AbsoluteSize.X * 0.36
		end
		p.c = c or "look"
		p.from = p.c
		self.fingers[i] = p
		if c and c ~= "stick" then
			self:buzz(0.15, true)
		end
		self:paint()
	elseif i.UserInputType == Kind.MouseButton1 or i.UserInputType == Kind.MouseButton2 then
		self:used(false)
		if not taken then
			self.mouse = i.Position
			self:paint()
		end
	elseif i.UserInputType == Kind.Keyboard or i.UserInputType.Name:sub(1, 7) == "Gamepad" then
		self:used(false)
		if self.live and not (taken and i.UserInputType == Kind.Keyboard) and not UserInputService:GetFocusedTextBox() then
			local m = (if self.kind == "drag" then DRAG[i.KeyCode] else nil) or PRESS[i.KeyCode]
			if m then
				self:call(m)
			end
		end
	end
end
function Input:call(name: string)
	local f = self.on[name]
	if f then
		f()
	end
end
function Input:changed(i)
	if i.UserInputType == Kind.MouseMovement then
		if self.mouse then
			local d = i.Position - self.mouse
			self.mouse = i.Position
			self.look.x += d.X
			self.look.y += d.Y
		end
		return
	end
	local p = self.fingers[i]
	if not p then
		return
	end
	local x, y = i.Position.X, i.Position.Y
	local dx, dy = x - p.x, y - p.y
	p.x, p.y = x, y
	if ARROWS[p.c] then
		p.c = self:hit(x, y, ARROWS, 14) or p.c
	elseif PEDALS[p.c] then
		p.c = self:hit(x, y, PEDALS, 14) or p.c
	elseif p.c == "look" then
		self.look.x += dx
		self.look.y += dy
	end
	self:paint()
end
function Input:ended(i)
	if self.fingers[i] then
		self.fingers[i] = nil
		self:paint()
	elseif self.mouse and (i.UserInputType == Kind.MouseButton1 or i.UserInputType == Kind.MouseButton2) then
		self.mouse = nil
		self:paint()
	end
end
function Input:clear()
	table.clear(self.fingers)
	self.mouse = nil
	self.steer, self.gas, self.brake, self.hand, self.nos, self.look.x, self.look.y = 0, 0, 0, 0, 0, 0, 0
	self:paint()
end

-- ---------- each frame ----------
local function ramp(a: number, b: number, up: number, down: number, dt: number): number
	return a + clamp(b - a, -down * dt, up * dt)
end
-- How far the right edge of the phone dips, in degrees. Which end of the phone points right follows from which side lies lower.
function Input:lean(): number
	local good, g = pcall(function()
		return UserInputService:GetDeviceGravity().Position
	end)
	if not good or not g then
		return 0
	end
	if abs(g.X) > 2 then
		self.side = if g.X > 0 then 1 else -1
	end
	return math.deg(math.asin(clamp(-g.Z * self.side / 9.81, -1, 1)))
end
function Input:read(dt: number)
	local opt = self.app.opt
	local function down(name: string): number
		if self:has(name) then
			return 1
		end
		if self.live then
			for _, k in KEYS[name] do
				if UserInputService:IsKeyDown(k) then
					return 1
				end
			end
		end
		return 0
	end
	local dig, ana = down("left") - down("right"), nil
	local nos, brake, hand = down("nos"), down("brake"), down("hand")
	local gas = if nos == 1 and self.nosOn then 1 else down("gas")
	for _, p in self.fingers do
		if p.c == "stick" then
			ana = -clamp((p.x - p.x0) / max(1, p.w), -1, 1)
		end
	end
	if opt.steer == "tilt" and self.touch and self.live then
		local v = self:lean()
		ana = -clamp((if abs(v) < 1.5 then 0 else (abs(v) - 1.5) * Util.sign(v)) / 21, -1, 1)
	end
	if self.live and UserInputService.GamepadEnabled then
		for _, i in UserInputService:GetGamepadState(Kind.Gamepad1) do
			local k, v = i.KeyCode, i.Position
			if k == Key.Thumbstick1 and abs(v.X) > 0.12 then
				ana = -Util.sign(v.X) * ((abs(v.X) - 0.12) / 0.88) ^ 1.3
			elseif k == Key.Thumbstick2 and v.Magnitude > 0.2 then
				self.look.x += v.X * 420 * dt
				self.look.y -= v.Y * 300 * dt
				self.look.held = true
				self.stick = true
			elseif k == Key.Thumbstick2 and self.stick then
				self.stick = false
				self:paint()
			elseif k == Key.ButtonR2 then
				gas = max(gas, if v.Z > 0.05 then v.Z else 0)
			elseif k == Key.ButtonL2 then
				brake = max(brake, if v.Z > 0.05 then v.Z else 0)
			elseif k == Key.ButtonA and i.UserInputState == Enum.UserInputState.Begin and self.kind ~= "drag" then
				hand = 1
			elseif k == Key.ButtonX and i.UserInputState == Enum.UserInputState.Begin then
				nos = 1
			end
		end
	end
	local vr = self.vr
	if vr then
		ana = vr.steer or ana
		gas, brake, hand, nos = max(gas, vr.gas), max(brake, vr.brake), max(hand, vr.hand), max(nos, vr.nos)
	end
	if ana and dig == 0 then
		self.steer += clamp(ana - self.steer, -14 * dt, 14 * dt)
	else
		local r = (if dig ~= 0 then (if dig * self.steer >= 0 then 3.9 else 8) else 6.5) * dt
		self.steer += clamp(dig - self.steer, -r, r)
	end
	if self.knob then
		self.knob.Position = UDim2.fromScale(0.5 - self.steer * 0.32, 0.5)
	end
	if opt.autogas and self.kind ~= "meet" and brake == 0 then
		gas = 1
	end
	self.gas, self.brake, self.hand, self.nos = ramp(self.gas, gas, 9, 14, dt), ramp(self.brake, brake, 7, 14, dt), hand, nos
	return self
end

-- ---------- feeling ----------
local shaker: any = nil
-- A short buzz in the phone or the gamepad. tap: the light touch of a button.
function Input:buzz(k: number, tap: boolean?)
	if not self.app.opt.buzz or k <= 0.05 then
		return
	end
	local now = os.clock()
	if now - (self.buzzed or 0) < 0.06 then
		return
	end
	self.buzzed = now
	pcall(function()
		if not shaker then
			shaker = Instance.new("HapticEffect")
			shaker.Parent = workspace
		end
		shaker.Type = if tap then Enum.HapticEffectType.UIClick elseif k > 0.7 then Enum.HapticEffectType.GameplayExplosion else Enum.HapticEffectType.GameplayCollision
		shaker:Play()
	end)
end
-- Keeps Roblox from marking buttons by itself while somebody drives with a gamepad.
function Input:quiet()
	pcall(function()
		GuiService.AutoSelectGuiEnabled = false
		if self.live then
			GuiService.SelectedObject = nil
		end
	end)
end
Input.floor, Input.exp = floor, exp

return Input
