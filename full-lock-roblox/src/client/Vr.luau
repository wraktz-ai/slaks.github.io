--!nonstrict
-- The camera for a headset. The horizon always stays level, nothing shakes, and turns are followed slowly, because a tilting world makes people ill.
-- The head moves by itself on top of this. Controllers count as a gamepad: triggers for gas and brake, left stick steers.
local VRService = game:GetService("VRService")
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Util = require(Shared.Util)
local S = require(script.Parent.MeshKit).S
local V, sin, cos, pi = Vector3.new, math.sin, math.cos, math.pi

local Vr = {}
Vr.__index = Vr
function Vr.new(app)
	local self: any = setmetatable({ app = app, on = false, yaw = nil }, Vr)
	local function look()
		local good, on = pcall(function()
			return VRService.VREnabled
		end)
		self.on = good and on == true
	end
	look()
	pcall(function()
		VRService:GetPropertyChangedSignal("VREnabled"):Connect(look)
	end)
	return self
end
-- eye in metres, yaw of the look: always level
function Vr:put(x: number, y: number, z: number, yaw: number, fx: number, fy: number, fz: number)
	local cam: any = workspace.CurrentCamera
	cam.CameraType, cam.HeadLocked = Enum.CameraType.Scriptable, true
	cam.CFrame = CFrame.new(V(x, y, z) * S) * CFrame.Angles(0, yaw + pi, 0)
	cam.Focus = CFrame.new(V(fx, fy, fz) * S)
end
function Vr:drive(s, dt: number)
	local me = s.me
	local c = me.car
	local want = c.psi
	if c:speed() > 3 and not s.cfg.dist then
		local wx, wz = c:vel()
		want = c.psi + Util.wrapPi(math.atan2(wx, wz) - c.psi) * 0.5
	end
	if not self.yaw or dt == 0 or math.abs(Util.wrapPi(want - self.yaw)) > 1.6 then
		self.yaw = want
	else
		self.yaw += Util.wrapPi(want - self.yaw) * (1 - math.exp(-3.2 * dt))
	end
	local a = self.yaw
	if self.app.opt.cam % 4 == 2 then
		-- on the bonnet, just ahead of the windscreen
		local f = c.d.WB / 2 + 0.1
		self:put(me.x + sin(c.psi) * f, me.y + 1.12, me.z + cos(c.psi) * f, a, me.x, me.y, me.z)
	else
		local d = if self.app.opt.cam % 4 == 0 then 5.6 else 8.4
		self:put(me.x - sin(a) * d, me.y + (if d > 6 then 3 else 1.9), me.z - cos(a) * d, a, me.x, me.y, me.z)
	end
end
-- In the garage: standing beside the car.
function Vr:garage(x: number, y: number, z: number, ax: number, ay: number, az: number)
	self.yaw = nil
	self:put(x, y + 1.55, z, math.atan2(ax - x, az - z), ax, ay, az)
end

return Vr
