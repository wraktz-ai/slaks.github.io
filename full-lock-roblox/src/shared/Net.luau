--!nonstrict
-- The wires between server and players. The server makes them; everybody else waits for them.
local RunService = game:GetService("RunService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local LIST = {
	-- asked by players, answered by the server
	CarFile = "RemoteFunction", -- name -> packed car model
	Load = "RemoteFunction", -- -> the player's save
	Buy = "RemoteFunction", -- what, … -> ok, why not, cash
	Finish = "RemoteFunction", -- result of an outing -> what it paid
	Top = "RemoteFunction", -- mode, course -> the ten best of all players
	-- told by players
	Keep = "RemoteEvent", -- settings and looks to remember
	Spot = "RemoteEvent", -- where the player is: garage, a track, the meet
	Shout = "RemoteEvent", -- horn, lights, reactions, race calls
	-- cars on the move, many times a second
	Move = "UnreliableRemoteEvent",
	-- told by the server
	Crowd = "RemoteEvent", -- who is where, in which car
	News = "RemoteEvent", -- words and challenges
}
local Net = {}
if RunService:IsServer() then
	local f = ReplicatedStorage:FindFirstChild("Net") or Instance.new("Folder")
	f.Name = "Net"
	for name, class in LIST do
		local r = Instance.new(class)
		r.Name = name
		r.Parent = f
		Net[name] = r
	end
	f.Parent = ReplicatedStorage
else
	local f = ReplicatedStorage:WaitForChild("Net")
	for name in LIST do
		Net[name] = f:WaitForChild(name)
	end
end
return Net :: any
