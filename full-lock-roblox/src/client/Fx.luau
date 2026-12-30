--!nonstrict
-- Tyre smoke, skid marks, dust, sparks and exhaust flames for one car.
local Util = require(game:GetService("ReplicatedStorage"):WaitForChild("Shared").Util)
local S = require(script.Parent.MeshKit).S
local clamp, smooth = Util.clamp, Util.smooth
local V, rgb, hex = Vector3.new, Color3.fromRGB, Color3.fromHex
local TEX = "rbxasset://textures/particles/"

local Fx = {}
Fx.__index = Fx

local function seq(...): NumberSequence
	local k = {}
	for _, p in { ... } do
		table.insert(k, NumberSequenceKeypoint.new(p[1], p[2]))
	end
	return NumberSequence.new(k)
end
local function emitter(parent: Instance, o): ParticleEmitter
	local e = Instance.new("ParticleEmitter")
	for k, v in o do
		(e :: any)[k] = v
	end
	e.Parent = parent
	return e
end

-- view: its CarView. o: { smoke = colour, rate = share of the particles, env = place, marks = false to leave no rubber }
function Fx.new(view, o)
	local self: any = setmetatable({ view = view, o = o, rate = o.rate or 1, wheels = {}, bang = 0 }, Fx)
	local def, snow, sand = view.def, o.env == "snow", o.env == "canyon"
	local smoke = hex(o.smoke or "#ffffff")
	for i = 1, 4 do
		local rear, side = i > 2, if i % 2 == 1 then -1 else 1 -- x to the right
		local w = if rear then def.tyre.wR else def.tyre.wF
		local x, z = side * (view:half(rear) - w / 2), if rear then def.WB / 2 else -def.WB / 2
		local a = Instance.new("Attachment")
		a.CFrame = CFrame.new(V(x, 0.12, z + 0.1) * S)
		a.Parent = view.base
		local q: any = { rear = rear }
		q.smoke = emitter(a, {
			Texture = TEX .. "smoke_main.dds", Enabled = false, Rate = 0, Lifetime = NumberRange.new(0.8, 1.7), Speed = NumberRange.new(2, 6), SpreadAngle = Vector2.new(50, 50),
			Color = ColorSequence.new(smoke), Size = seq({ 0, 2.2 }, { 0.3, 6 }, { 1, 13 }), Transparency = seq({ 0, 0.62 }, { 0.25, 0.72 }, { 1, 1 }),
			Rotation = NumberRange.new(0, 360), RotSpeed = NumberRange.new(-60, 60), Acceleration = V(0, 5, 0), Drag = 1.6, LightInfluence = 0.9, LightEmission = 0.06, VelocityInheritance = 0.25, EmissionDirection = Enum.NormalId.Back,
		})
		q.dust = emitter(a, {
			Texture = TEX .. "smoke_main.dds", Enabled = false, Rate = 0, Lifetime = NumberRange.new(0.6, 1.3), Speed = NumberRange.new(4, 11), SpreadAngle = Vector2.new(35, 35),
			Color = ColorSequence.new(if snow then rgb(244, 248, 255) elseif sand then rgb(206, 156, 104) else rgb(140, 122, 92)), Size = seq({ 0, 1.4 }, { 1, if snow then 7 else 9 }), Transparency = seq({ 0, 0.5 }, { 1, 1 }),
			Rotation = NumberRange.new(0, 360), RotSpeed = NumberRange.new(-80, 80), Acceleration = V(0, -8, 0), Drag = 1.2, LightInfluence = 1, VelocityInheritance = 0.2, EmissionDirection = Enum.NormalId.Back,
		})
		if o.marks ~= false then
			local p, r = Instance.new("Attachment"), Instance.new("Attachment")
			p.CFrame, r.CFrame = CFrame.new(V(x - w / 2, 0.028, z) * S), CFrame.new(V(x + w / 2, 0.028, z) * S)
			p.Parent, r.Parent = view.base, view.base
			local t = Instance.new("Trail")
			t.Attachment0, t.Attachment1, t.FaceCamera, t.Lifetime, t.MinLength, t.Enabled = p, r, false, if rear then 14 else 8, 0.6, false
			t.Color, t.Transparency, t.LightInfluence = ColorSequence.new(if snow then rgb(150, 164, 186) elseif sand then rgb(120, 86, 56) else rgb(16, 16, 18)), seq({ 0, 0.35 }, { 0.75, 0.5 }, { 1, 1 }), 1
			t.Parent = view.base
			q.mark = t
		end
		self.wheels[i] = q
	end
	-- flames from the pipes
	self.pipes = {}
	for i, e in def.exhaust or {} do
		if i > 2 and self.rate < 1 then
			break
		end
		local a = Instance.new("Attachment")
		a.CFrame = CFrame.new(V(-e[1], e[2], if e[4] then -e[4] else view.info.back + 0.02) * S)
		a.Parent = view.body
		table.insert(self.pipes, emitter(a, {
			Texture = TEX .. "fire_main.dds", Enabled = false, Rate = 70, Lifetime = NumberRange.new(0.06, 0.15), Speed = NumberRange.new(16, 26), SpreadAngle = Vector2.new(6, 6), EmissionDirection = Enum.NormalId.Back,
			Color = ColorSequence.new(rgb(120, 180, 255), rgb(255, 140, 60)), Size = seq({ 0, 1 }, { 0.4, 1.7 }, { 1, 0.2 }), Transparency = seq({ 0, 0.1 }, { 1, 0.9 }), LightEmission = 1, LightInfluence = 0, LockedToPart = true, Rotation = NumberRange.new(0, 360),
		}))
	end
	local sp = Instance.new("Attachment")
	sp.Parent = view.base
	self.sparkAt = sp
	self.spark = emitter(sp, {
		Texture = TEX .. "sparkles_main.dds", Enabled = false, Rate = 0, Lifetime = NumberRange.new(0.25, 0.6), Speed = NumberRange.new(14, 38), SpreadAngle = Vector2.new(70, 70), Color = ColorSequence.new(rgb(255, 214, 120), rgb(255, 110, 40)),
		Size = seq({ 0, 0.5 }, { 1, 0.05 }), Acceleration = V(0, -60, 0), Drag = 1, LightEmission = 1, LightInfluence = 0, VelocityInheritance = 0.4,
	})
	return self
end

-- c: the car's physics. far: nobody will see the details.
function Fx:update(c, far: boolean?)
	local v = c:speed()
	local soft = c.off or self.o.env == "snow"
	for i = 1, 4 do
		local q = self.wheels[i]
		local slip = if q.rear then c.slipR else c.slipF * 0.62
		local k = clamp((slip - 3) / 7, 0, 1) * smooth(0.5, 4, v + slip * 0.4)
		if far then
			k = 0
		end
		local smoke, dust = if soft then 0 else k * k, if soft then math.max(k, smooth(8, 30, v) * 0.35) else 0
		q.smoke.Enabled, q.smoke.Rate = smoke > 0.03, (if q.rear then 46 else 16) * smoke * self.rate
		q.dust.Enabled, q.dust.Rate = dust > 0.05 and not far, 34 * dust * self.rate
		if q.mark then
			q.mark.Enabled = not far and slip > (if soft then 1.5 else 3.4) and v + slip > 4
		end
	end
	local nos = c.nosOn and not far
	if c.inp.gas < 0.1 and self.gas and self.gas > 0.6 and c.rpm / c.d.red > 0.7 and math.random() < 0.5 then
		self.bang = 0.12
	end
	self.gas = c.inp.gas
	self.bang = math.max(0, self.bang - 1 / 60)
	for _, p in self.pipes do
		p.Enabled = nos or self.bang > 0
	end
	return self.bang > 0.1
end
-- at: where two things met, in studs
function Fx:sparks(at: Vector3, n: number)
	self.sparkAt.CFrame = CFrame.new(self.view.cf:PointToObjectSpace(at))
	self.spark:Emit(n)
end
function Fx:clear()
	for _, q in self.wheels do
		q.smoke:Clear()
		q.dust:Clear()
		if q.mark then
			q.mark:Clear()
		end
	end
end

return Fx
