--!nonstrict
-- The workshop behind the menus: the car on show, and a camera that moves round it.
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Util = require(Shared.Util)
local Physics = require(Shared.Physics)
local MeshKit = require(script.Parent.MeshKit)
local World = require(script.Parent.World)
local CarView = require(script.Parent.CarView)
local damp, wrapPi, clamp = Util.damp, Util.wrapPi, Util.clamp
local S, M, rgb, V = MeshKit.S, Enum.Material, Color3.fromRGB, Vector3.new
local pi, sin, cos = math.pi, math.sin, math.cos

local Garage = {}
Garage.__index = Garage
local UP = 400 -- metres above the courses, out of everybody's way
local LIGHT = { clock = 13, lat = 0, bright = 0.6, ambient = rgb(96, 98, 106), haze = rgb(30, 32, 38), density = 0, hazeN = 0, cover = 0, exposure = 0.25, night = true }

-- What the camera looks at: { turn, height, distance, field of view, look height, look ahead }
local SHOTS = {
	home = { 2.55, 1.15, 6.6, 42, 0.62, 0 }, front = { 3.5, 0.7, 4.6, 40, 0.5, 1 }, rear = { 0.5, 0.9, 4.6, 40, 0.6, -1 }, side = { 1.57, 0.8, 6.4, 40, 0.55, 0 }, wheel = { 2.1, 0.55, 3, 38, 0.36, 1.2 },
	hood = { 2.9, 2, 4.2, 42, 0.8, 1.1 }, wing = { 0.42, 1.7, 4.4, 40, 1, -1.5 }, kit = { 2.3, 0.7, 6, 42, 0.45, 0 }, top = { 2.6, 4.6, 5, 44, 0.8, 0 }, lights = { 3.3, 0.8, 5, 40, 0.6, 1 },
}

function Garage.new(app)
	local self: any = setmetatable({ app = app, cam = nil, shot = "home", turn = 0, spin = 0, idle = 0, view = nil }, Garage)
	-- borrow the world's part maker for the hall
	local w: any = setmetatable({ folder = Instance.new("Folder"), e = LIGHT, q = {}, lampList = {} }, World)
	w.folder.Name = "Garage"
	self.w = w
	local Y = UP
	local floor_, wall, dark, steel = { M.Concrete, rgb(120, 122, 126), 0.06 }, { M.Concrete, rgb(176, 178, 180) }, { M.Metal, rgb(52, 54, 60) }, { M.Metal, rgb(150, 154, 160) }
	w:box(0, Y - 1, 0, 26, 1, 34, 0, floor_, true)
	w:box(0, Y - 0.02, 0, 5.4, 0.03, 34, 0, { M.SmoothPlastic, rgb(196, 18, 40), 0.05 }, true)
	for s = -1, 1, 2 do
		w:box(s * 13, Y, 0, 0.5, 8, 34, 0, wall, true)
		w:box(s * 12.7, Y, 0, 0.12, 1.3, 34, 0, { M.SmoothPlastic, rgb(196, 18, 40) }, true)
		w:box(0, Y, s * 17, 26, 8, 0.5, 0, wall, true)
	end
	w:box(0, Y + 8, 0, 26, 0.4, 34, 0, dark, true)
	for i = -3, 3 do
		w:box(0, Y + 7.3, i * 5, 26, 0.5, 0.3, 0, dark, true)
	end
	for i = -2, 2 do
		for s = -1, 1, 2 do
			local p = w:box(s * 4.4, Y + 7.1, i * 6.2, 0.35, 0.12, 4.6, 0, { M.Neon, rgb(255, 250, 240) }, true)
			local l = Instance.new("SurfaceLight")
			l.Face, l.Angle, l.Range, l.Brightness, l.Color = Enum.NormalId.Bottom, 130, 40, 1.5, rgb(255, 246, 232)
			l.Parent = p
		end
	end
	-- lifts, tool chests, tyre racks and signs
	for i = -1, 1 do
		for s = -1, 1, 2 do
			w:box(s * 10.4, Y, i * 9 + 1.4, 0.35, 3, 0.35, 0, { M.Metal, rgb(214, 170, 30) }, true)
			w:box(s * 10.4, Y, i * 9 - 1.4, 0.35, 3, 0.35, 0, { M.Metal, rgb(214, 170, 30) }, true)
			w:box(s * 10.4, Y + 1.7, i * 9, 2, 0.14, 3.2, 0, steel, true)
			w:box(s * 12.1, Y, i * 9 + 4.4, 0.8, 1.1, 2.4, 0, { M.Metal, if i == 0 then rgb(196, 18, 40) else rgb(40, 44, 52) }, true)
			w:box(s * 12.1, Y + 1.1, i * 9 + 4.4, 0.9, 0.08, 2.5, 0, steel, true)
		end
	end
	for k = 0, 3 do
		for h = 0, 2 do
			local p = w:box(0, 0, 0, 0.26, 0.68, 0.68, 0, { M.Rubber, rgb(28, 28, 30) }, true)
			p.Shape = Enum.PartType.Cylinder
			p.CFrame = CFrame.new(V(-6 + k * 0.32 * 10, Y + 0.4 + h * 0.72, -16.2) * S)
		end
	end
	w:board(CFrame.new(V(-7.5, Y + 5, 16.6) * S), 9.5, 1.9, "SLIDE CO. WORKSHOP", rgb(224, 16, 44), rgb(255, 255, 255), 0.7)
	w:board(CFrame.new(V(0, Y + 5, -16.6) * S) * CFrame.Angles(0, pi, 0), 12, 2.4, "FULL LOCK", rgb(224, 16, 44), rgb(255, 255, 255), 1)
	for i, sp in World.SPONSORS do
		if i > 1 and i < 8 then
			local s = if i % 2 == 0 then 1 else -1
			w:board(CFrame.lookAt(V(s * 12.7, Y + 4.6, -10 + (i // 2) * 5.4) * S, V(0, Y + 4.6, -10 + (i // 2) * 5.4) * S), 4.6, 1.2, sp[1], Color3.fromHex(sp[2]), Color3.fromHex(sp[3]), 0.7)
		end
	end
	return self
end

function Garage:open(def, setup)
	World.light(LIGHT)
	self.w.folder.Parent = workspace
	self.on = true
	self:show(def, setup)
end
function Garage:close()
	self.on = false
	self.w.folder.Parent = nil
	if self.view then
		self.view:destroy()
		self.view, self.key = nil, nil
	end
end
-- Puts a car on show. The old one stays until the new one is ready.
function Garage:show(def, setup)
	self.want = { def, setup }
	if self.busy then
		return
	end
	self.busy = true
	task.spawn(function()
		while self.want do
			local d, s = self.want[1], self.want[2]
			self.want = nil
			local good, err = pcall(function()
				if self.view and self.view.def == d then
					self.view:apply(s)
				else
					local v = CarView.new(d, s, { lod = if self.app.quality.small then "lo" else "hi", parent = nil })
					if self.view then
						self.view:destroy()
					end
					self.view = v
					if self.on then
						v.model.Parent = workspace
					else
						v:destroy()
						self.view = nil
					end
				end
				if self.view then
					self:place()
				end
			end)
			if not good then
				warn("[Full Lock] garage: " .. tostring(err))
			end
		end
		self.busy = false
	end)
end
function Garage:place()
	local v = self.view
	v:pose(CFrame.new(0, UP * S, 0) * CFrame.Angles(0, self.turn, 0), if self.shot == "wheel" then 0.35 else 0.12, 0, 0, 0, 0, 0)
	v:lights(self.shot == "lights", false, false)
end
function Garage:focus(shot: string)
	if self.shot ~= shot and SHOTS[shot] then
		self.shot, self.spin = shot, 0
		if self.view then
			self:place()
		end
	end
end
function Garage:frame(dt: number)
	if not self.on then
		return
	end
	local look = self.app.input.look
	if look.held then
		self.spin = self.spin + look.x * 0.008
		self.lift = clamp((self.lift or 0) + look.y * 0.004, -0.4, 1.4)
		self.idle = 0
	else
		self.idle += dt
		if self.idle > 4 and self.shot == "home" then
			self.spin += dt * 0.1
		end
	end
	look.x, look.y = 0, 0
	local t = SHOTS[self.shot]
	local L = if self.view then self.view.def.L / 4.5 else 1
	local c = self.cam
	if not c then
		c = table.clone(t)
		self.cam = c
		self.yaw = t[1]
	end
	self.yaw += wrapPi(t[1] + self.spin - self.yaw) * (1 - math.exp(-5 * dt))
	for i = 2, 6 do
		c[i] = damp(c[i], t[i], 5, dt)
	end
	-- a page may cover the lower part of the picture: the car moves up and away
	self.up = damp(self.up or 0, self.app.pageLift or 0, 6, dt)
	self.away = damp(self.away or self.app.pageShift or 0.2, self.app.pageShift or 0.2, 6, dt)
	local a, d = self.yaw, c[3] * L * (1 + self.up * 2.2)
	local eye = V(sin(a) * d, UP + c[2] + (self.lift or 0), cos(a) * d)
	if self.app.vr and self.app.vr.on then
		self.app.vr:garage(sin(a) * 4.2, UP, cos(a) * 4.2, 0, UP, 0)
		return
	end
	-- the car stands beside the middle, clear of the page
	local aim = V(0, UP + c[5], -c[6])
	local cf = CFrame.lookAt(eye * S, aim * S) * CFrame.Angles(0, -self.away, 0) * CFrame.Angles(-self.up, 0, 0)
	local cam = workspace.CurrentCamera
	cam.CameraType = Enum.CameraType.Scriptable
	cam.CFrame, cam.Focus, cam.FieldOfView = cf, CFrame.new(aim * S), c[4]
end
Garage.Physics = Physics

return Garage
