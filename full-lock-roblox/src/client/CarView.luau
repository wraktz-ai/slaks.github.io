--!nonstrict
--!native
-- A car on the screen: body, bolt-on parts, wheels, lamps and glow, put together from the owner's set-up.
-- One invisible anchored part carries the body and one each wheel, so a whole car moves by ten CFrames.
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Util = require(Shared.Util)
local Info = require(Shared.Data.CarInfo)
local Looks = require(Shared.Data.Looks)
local MeshKit = require(script.Parent.MeshKit)
local CarMesh = require(script.Parent.CarMesh)
local Livery = require(script.Parent.Livery)
local S, M = MeshKit.S, Enum.Material
local clamp, lerp, rad, pi, min, max = Util.clamp, Util.lerp, math.rad, math.pi, math.min, math.max
local rgb, hex, V = Color3.fromRGB, Color3.fromHex, Vector3.new

local CarView = {}
CarView.__index = CarView

-- reflectance of each paint finish
local SHINE = { gloss = 0.1, metallic = 0.17, satin = 0.04, matte = 0, pearl = 0.2, chrome = 0.72 }

local function quiet(p: BasePart)
	p.CanCollide, p.CanTouch, p.CanQuery, p.Massless, p.Anchored = false, false, false, true, false
end
local function root(name: string, parent: Instance): Part
	local p = Instance.new("Part")
	p.Name, p.Size, p.Transparency = name, V(0.2, 0.2, 0.2), 1
	quiet(p)
	p.Anchored, p.CastShadow = true, false
	p.Parent = parent
	return p
end
local function weld(to: BasePart, p: BasePart, c: CFrame)
	p.CFrame = to.CFrame * c
	local w = Instance.new("Weld")
	w.Part0, w.Part1, w.C0 = to, p, c
	w.Parent = p
end

-- o: { lod = "hi" or "lo", parent, lamps = real light from the headlamps, glow = false to leave out the neon }
function CarView.new(def, setup, o)
	o = o or {}
	local self: any = setmetatable({ def = def, o = o, lod = o.lod or "hi", steer = 0, lit = nil, info = Info.CARS[def.id], pieces = {}, kit = {}, wheels = {} }, CarView)
	local m = Instance.new("Model")
	m.Name = def.id
	self.model = m
	self.body = root("Body", m)
	m.PrimaryPart = self.body
	for i = 1, 4 do
		self.wheels[i] = { root = root("Wheel" .. i, m), cal = root("Brake" .. i, m), pieces = {} }
	end
	self.base = root("Base", m) -- stays level on the road: smoke, skid marks and the camera hang on it
	self.list, self.cfs = { self.body, self.base }, {}
	for i = 1, 4 do
		table.insert(self.list, self.wheels[i].root)
		table.insert(self.list, self.wheels[i].cal)
	end
	self:apply(setup)
	self:pose(CFrame.new(), 0, 0, 0, 0, 0, 0)
	self:lights(false, false, false)
	m.Parent = o.parent
	return self
end

-- ---------- building ----------
function CarView:add(list, tpl, to: BasePart, c: CFrame?): BasePart
	local p = tpl.part:Clone()
	quiet(p)
	weld(to, p, (c or CFrame.new()) * CFrame.new(tpl.at))
	p.Parent = self.model
	table.insert(list, { p = p, kind = tpl.kind, name = tpl.name })
	return p
end
local function clear(list)
	for _, q in list do
		q.p:Destroy()
	end
	table.clear(list)
end
-- Rebuilds only what changed between two set-ups. May wait for a model to arrive.
function CarView:apply(setup)
	self.setup = setup
	local def, kit = self.def, setup.kit
	local wide = (Looks.KITS.wide[kit.wide] or {}).w or 0
	local bodyKey, kitKey = tostring(wide), ""
	for _, k in { "front", "sides", "rear", "hood", "wide", "wing" } do
		kitKey ..= k .. "=" .. tostring(kit[k]) .. ";"
	end
	if self.bodyKey ~= bodyKey then
		self.bodyKey = bodyKey
		local parts = CarMesh.parts(def.id .. "_" .. self.lod, nil, def, wide)
		clear(self.pieces)
		if parts then
			for _, t in parts do
				self:add(self.pieces, t, self.body)
			end
		else
			self:plain()
		end
	end
	if self.kitKey ~= kitKey then
		self.kitKey = kitKey
		clear(self.kit)
		if MeshKit.ok() then
			local want = { if self.lod == "lo" then "core_s." else "core." }
			for _, g in { "front", "sides", "rear" } do
				if kit[g] and kit[g] ~= "stock" then
					table.insert(want, g .. "_" .. kit[g] .. ".")
				end
			end
			if kit.hood == "scoop" then
				table.insert(want, "hood_scoop.")
			end
			if kit.wide == "bolt" then
				table.insert(want, "wide_bolt.")
			end
			if kit.wing ~= "none" and kit.wing ~= "stock" then
				table.insert(want, "wing_" .. kit.wing .. ".")
			end
			for _, n in want do
				for _, t in CarMesh.parts(def.id .. "_kit", n) or {} do
					self:add(self.kit, t, self.body)
				end
			end
		end
	end
	self:buildWheels(setup, wide)
	self:colour()
end

-- A simple car of blocks in the right proportions, for games in which meshes are switched off.
function CarView:plain()
	local d, list = self.def, self.pieces
	local L, W, H, F = d.L, d.W * 0.98, d.H, d.WB / 2 + d.FO -- F: from the middle of the wheelbase to the nose
	local function box(kind: string, x: number, y: number, s: number, w: number, h: number, l: number, turn: number?, shape: string?)
		local p = Instance.new(if shape == "wedge" then "WedgePart" else "Part")
		p.Size = V(w, h, l) * S
		p.TopSurface, p.BottomSurface = Enum.SurfaceType.Smooth, Enum.SurfaceType.Smooth
		quiet(p)
		weld(self.body, p, CFrame.new(x * S, y * S, (s - F) * S) * CFrame.Angles(0, turn or 0, 0))
		p.Parent = self.model
		table.insert(list, { p = p, kind = kind, name = kind })
	end
	local sill, waist, ws, rw = 0.2, H * 0.62, d.ws, d.rw
	box("paint", 0, (sill + waist) / 2, L / 2, W, waist - sill, L * 0.98)
	box("trim", 0, sill, L / 2, W * 0.96, 0.12, L * 0.94)
	box("glass", 0, (waist + H) / 2 - 0.02, (ws[2] + rw[1]) / 2, W * 0.76, H - waist, rw[1] - ws[2])
	box("paint", 0, H - 0.03, (ws[2] + rw[1]) / 2, W * 0.74, 0.06, rw[1] - ws[2])
	box("glass", 0, (waist + H) / 2 - 0.03, (ws[1] + ws[2]) / 2, W * 0.76, H - waist - 0.03, ws[2] - ws[1], 0, "wedge")
	box("glass", 0, (waist + H) / 2 - 0.03, (rw[1] + rw[2]) / 2, W * 0.76, H - waist - 0.03, max(0.2, rw[2] - rw[1]), pi, "wedge")
	for s = -1, 1, 2 do
		local h, t = self.info.head, self.info.tail
		box("head", h[1] * s, h[2], 0.06, 0.34, 0.12, 0.14)
		box("tail", t[1] * s, t[2], L - 0.06, 0.34, 0.12, 0.14)
	end
	if d.stockWing then
		box("wing", 0, H * 0.86, L - 0.25, W * 0.86, 0.04, 0.24)
	end
end

function CarView:buildWheels(setup, wide: number)
	local def = self.def
	local t, style = def.tyre, setup.rim.style
	local id = if style == "stock" then def.rimOf or def.id else style:sub(3)
	local key = id .. wide .. self.lod
	if self.wheelKey == key then
		return
	end
	self.wheelKey = key
	local w = Info.RIMS[id] or { rim = 0.76, wid = 0.6 }
	local rk = min(1, 0.85 / w.rim)
	local W0 = (t.wF + t.wR) / 2
	local bead = t.rR * w.rim * rk
	local rims, tyre, cal = CarMesh.parts("rim_" .. id .. "_" .. self.lod), CarMesh.tyre(t.rR, bead, W0, if self.lod == "hi" then 36 else 22), CarMesh.caliper()
	for i = 1, 4 do
		local wh = self.wheels[i]
		clear(wh.pieces)
		local rear = i > 2
		local W, r = if rear then t.wR else t.wF, if rear then t.rR else t.rF
		local kr, g = r / t.rR, r * 1.05 * rk
		local function piece(p: BasePart, kind: string, to: BasePart, c: CFrame?)
			quiet(p)
			weld(to, p, c or CFrame.new())
			p.Parent = self.model
			table.insert(wh.pieces, { p = p, kind = kind, name = kind })
		end
		if tyre then
			local p = tyre:Clone()
			p.Size = tyre.Size * V(W / W0, kr, kr)
			piece(p, "tyre", wh.root)
		else
			local p = Instance.new("Part")
			p.Shape, p.Size = Enum.PartType.Cylinder, V(W, r * 2, r * 2) * S
			piece(p, "tyre", wh.root)
		end
		if rims then
			local k = V(W / w.wid * 1.05, g, g)
			for _, q in rims do
				local p = q.part:Clone()
				p.Size = q.part.Size * k
				piece(p, q.kind, wh.root, CFrame.new(q.at * k))
			end
		else
			local p = Instance.new("Part")
			p.Shape, p.Size = Enum.PartType.Cylinder, V(W * 1.04, bead * 1.9 * kr, bead * 1.9 * kr) * S
			piece(p, "rim", wh.root)
		end
		local disc = Instance.new("Part")
		disc.Shape, disc.Size = Enum.PartType.Cylinder, V(0.03, bead * 1.52 * kr, bead * 1.52 * kr) * S
		piece(disc, "disc", wh.root)
		if cal then
			local R = bead * 0.76 * kr
			local p = cal:Clone()
			p.Size = cal.Size * R
			piece(p, "cal", wh.cal, CFrame.new(cal.CFrame.Position * R))
		end
	end
end

-- ---------- paint ----------
function CarView:colour()
	local s, def = self.setup, self.def
	local lv, shine = s.livery, SHINE[s.livery.finish] or 0.1
	local base = hex(lv.colors[1])
	local art = if MeshKit.ok() then Livery.paint(def, s, self.lod) else nil
	local stock = s.kit.wing == "stock" or not def.stockWing
	local function look(q, st, color: Color3?, shiny: number?, clear_: number?)
		local p = q.p
		p.Material = st
		if color then
			p.Color = color
		end
		p.Reflectance, p.Transparency = shiny or 0, clear_ or 0
	end
	for _, list in { self.pieces, self.kit } do
		for _, q in list do
			local k = q.kind
			if k == "paint" or k == "wing" then
				look(q, if lv.finish == "matte" then M.Plastic else M.SmoothPlastic, base, shine, if k == "wing" and not stock then 1 else 0)
				if q.p:IsA("MeshPart") then
					q.p.TextureContent = art or Content.none
				end
			elseif k == "trim" then
				look(q, M.SmoothPlastic, rgb(255, 255, 255), 0)
			elseif k == "chrome" then
				look(q, M.SmoothPlastic, rgb(255, 255, 255), 0.35)
			elseif k == "inner" then
				look(q, M.Plastic, rgb(255, 255, 255), 0)
			elseif k == "core" then
				look(q, M.Plastic, rgb(9, 9, 11), 0)
			elseif k == "glass" then
				look(q, M.SmoothPlastic, rgb(12, 16, 20), 0.12, if self.info.see and self.lod == "hi" then lerp(0.62, 0.06, s.tint) else 0)
			elseif k == "lens" then
				look(q, M.Glass, rgb(235, 240, 245), 0.1, 0.55)
			end
			if q.p:IsA("MeshPart") then
				q.p.DoubleSided = k == "trim" or k == "inner" or k == "core"
			elseif k == "trim" then
				q.p.Color = rgb(20, 20, 22)
			end
			q.p.CastShadow = k == "paint" or k == "trim" or k == "glass"
		end
	end
	local rim, cal = hex(s.rim.color), hex(s.caliper)
	for i = 1, 4 do
		for _, q in self.wheels[i].pieces do
			local k = q.kind
			if k == "tyre" then
				look(q, M.Rubber, rgb(26, 26, 28), 0)
			elseif k == "rim" then
				look(q, M.SmoothPlastic, rim, 0.14)
			elseif k == "rimx" then
				look(q, M.SmoothPlastic, rgb(255, 255, 255), 0.1)
			elseif k == "disc" then
				look(q, M.Metal, rgb(128, 130, 135), 0)
			else
				look(q, M.SmoothPlastic, cal, 0.05)
				if q.p:IsA("MeshPart") then
					q.p.DoubleSided = true
				end
			end
			q.p.CastShadow = k == "tyre"
		end
	end
	self:plate(lv.plate or "")
	self:neon(s.glow)
	local was = self.lit
	self.lit = nil
	if was then
		self:lights(was[1], was[2], was[3])
	end
end

function CarView:plate(text: string)
	if not self.plateL then
		local d = self.def.plate
		if not d then
			return
		end
		local w = d.w or 0.33
		local z = if d.z then -d.z else self.info.back - 0.03
		if MeshKit.ok() then
			for _, t in CarMesh.parts(self.def.id .. "_kit", "plate.plate") or {} do
				z = t.at.Z / S
			end
		end
		local p = Instance.new("Part")
		p.Size = V(w, w / 2, 0.02) * S
		quiet(p)
		p.CastShadow, p.Material, p.Color = false, M.SmoothPlastic, rgb(240, 240, 236)
		weld(self.body, p, CFrame.new((d.x or 0) * -S, d.y * S, (z + 0.006) * S))
		local g = Instance.new("SurfaceGui")
		g.Face, g.SizingMode, g.PixelsPerStud, g.MaxDistance = Enum.NormalId.Back, Enum.SurfaceGuiSizingMode.PixelsPerStud, 110, 60
		local l = Instance.new("TextLabel")
		l.Size, l.BackgroundTransparency, l.TextScaled, l.TextColor3 = UDim2.fromScale(0.9, 0.8), 1, true, rgb(24, 26, 34)
		l.Position, l.FontFace = UDim2.fromScale(0.05, 0.1), Font.new("rbxasset://fonts/families/RobotoCondensed.json", Enum.FontWeight.Bold)
		l.Parent = g
		g.Parent = p
		p.Parent = self.model
		self.plateL = l
	end
	self.plateL.Text = text
end

-- ---------- lamps ----------
local AMBER, RED, REDON = rgb(196, 96, 20), rgb(120, 14, 18), rgb(255, 34, 30)
function CarView:lights(on: boolean, brake: boolean, back: boolean)
	local l = self.lit
	if l and l[1] == on and l[2] == brake and l[3] == back then
		return
	end
	self.lit = { on, brake, back }
	local lamp = hex(self.setup.lamp or "#fff4dc")
	for _, q in self.pieces do
		local p = q.p
		if q.kind == "head" then
			p.Material, p.Color, p.Reflectance = if on then M.Neon else M.SmoothPlastic, if on then lamp else rgb(255, 255, 255), if on then 0 else 0.25
		elseif q.kind == "tail" then
			p.Material = if on or brake then M.Neon else M.SmoothPlastic
			p.Color = if brake then REDON elseif on then rgb(176, 16, 18) else (if p:IsA("MeshPart") then rgb(255, 255, 255) else RED)
			p.Reflectance = if on or brake then 0 else 0.08
		elseif q.kind == "amber" then
			p.Material, p.Color = if back then M.Neon else M.SmoothPlastic, if back then rgb(255, 250, 240) elseif p:IsA("MeshPart") then rgb(255, 255, 255) else AMBER
		end
	end
	if not self.beams and (on or brake) then
		self.beams = {}
		for s = -1, 1, 2 do
			local h, t = self.info.head, self.info.tail
			local a = Instance.new("Attachment")
			a.CFrame = CFrame.new(V(h[1] * s, h[2], h[3] - 0.05) * S) * CFrame.Angles(rad(-3.5), rad(-2 * s), 0)
			a.Parent = self.body
			if self.o.lamps then
				local b = Instance.new("SpotLight")
				b.Face, b.Angle, b.Range, b.Brightness, b.Shadows = Enum.NormalId.Front, 62, 60, 3.2, self.o.shadows == true
				b.Parent = a
				self.beams["h" .. s] = b
			end
			local c = Instance.new("Attachment")
			c.CFrame = CFrame.new(V(t[1] * s, t[2], t[3] + 0.1) * S)
			c.Parent = self.body
			local r = Instance.new("PointLight")
			r.Color, r.Range, r.Brightness, r.Shadows = rgb(255, 40, 30), 9, 1, false
			r.Parent = c
			self.beams["t" .. s] = r
		end
	end
	for s = -1, 1, 2 do
		local B = self.beams
		if B then
			if B["h" .. s] then
				B["h" .. s].Enabled, B["h" .. s].Color = on, lamp
			end
			B["t" .. s].Enabled, B["t" .. s].Brightness = on or brake, if brake then 2.4 else 0.7
		end
	end
end
function CarView:neon(color: string?)
	if self.o.glow == false then
		return
	end
	if color and not self.under then
		local a = Instance.new("Attachment")
		a.CFrame = CFrame.new(0, 0.12 * S, 0)
		local l = Instance.new("PointLight")
		l.Range, l.Brightness, l.Shadows = 12, 4, false
		l.Parent = a
		a.Parent = self.body
		self.under = { l }
		for s = -1, 1, 2 do
			local p = Instance.new("Part")
			p.Size = V(0.03, 0.03, self.def.WB * 0.62) * S
			quiet(p)
			p.Material, p.CastShadow = M.Neon, false
			weld(self.body, p, CFrame.new(self.def.W * 0.4 * s * S, 0.13 * S, 0))
			p.Parent = self.model
			table.insert(self.under, p)
		end
	end
	for _, l in self.under or {} do
		if l:IsA("Light") then
			l.Enabled = color ~= nil
		else
			l.Transparency = if color then 0 else 1
		end
		if color then
			l.Color = hex(color)
		end
	end
end

-- ---------- movement ----------
-- Half the track width at an axle, out to the tread, in metres.
function CarView:half(rear: boolean): number
	local s, i = self.setup, if rear then 2 else 1
	local w = (Looks.KITS.wide[s.kit.wide] or {}).w or 0
	return self.def.out[i] + w * (if rear then 0.065 else 0.055) * 0.9 + s.stance.offset
end
-- cf: middle of the wheelbase on the road, in studs, front along -Z. steer to the left, wF and wR: how far the wheels have turned.
function CarView:pose(cf: CFrame, steer: number, wF: number, wR: number, roll: number, pitch: number, heave: number)
	local def, s = self.def, self.setup
	local t, cam = def.tyre, rad(s.stance.camber)
	local C = self.cfs
	C[1] = cf * CFrame.new(0, (heave - s.stance.height - (def.drop or 0)) * S, 0) * CFrame.fromEulerAnglesYXZ(-pitch, 0, -roll)
	C[2] = cf
	for i = 1, 4 do
		local rear, side = i > 2, if i % 2 == 1 then 1 else -1 -- 1: left
		local W, r = if rear then t.wR else t.wF, if rear then t.rR else t.rF
		local x, z = -side * (self:half(rear) - W / 2 - 0.008), if rear then def.WB / 2 else -def.WB / 2
		local hub = cf * CFrame.new(x * S, r * S, z * S) * CFrame.fromEulerAnglesYXZ(0, (if rear then 0 else steer) + (if side < 0 then pi else 0), -cam * (if rear then 0.8 else 1))
		C[i * 2 + 1] = hub * CFrame.Angles(-side * (if rear then wR else wF), 0, 0)
		C[i * 2 + 2] = hub
	end
	workspace:BulkMoveTo(self.list, C, Enum.BulkMoveMode.FireCFrameChanged)
	self.cf = cf
end
function CarView:fade(a: number)
	if self.faded == a then
		return
	end
	self.faded = a
	for _, d in self.model:GetDescendants() do
		if d:IsA("BasePart") then
			d.LocalTransparencyModifier = a
		end
	end
end
function CarView:destroy()
	self.model:Destroy()
end
CarView.clamp = clamp

return CarView
