-- The car meet and a race with two other players, who live only in this test: they speak to the server through its real wires.
return function(T)
	local F, app = T.F, T.app
	local R = F.R
	local Meet, Net, Track
	F.as("client", function()
		Meet, Net, Track = F.require(F.client.Meet), F.require(F.shared.Net), F.require(F.shared.Track)
	end)
	-- others: their own side of the wire is played here
	local others, heard = {}, {}
	F.heard = function(p, name, ...)
		heard[p.Name] = heard[p.Name] or {}
		table.insert(heard[p.Name], { name, ... })
	end
	local function player(name: string, uid: number)
		local p = R.Instance.new("Player")
		p.Name = name
		F.join(p, uid)
		others[name] = p
		F.step(30)
		return p
	end
	local function as(p, f, ...)
		F.asker = p
		F.as("client", f, ...)
		F.asker = nil
	end
	local function send(p, x: number, z: number, psi: number, v: number)
		local b = buffer.create(24)
		buffer.writeu32(b, 0, math.floor((1.8e9 + F.now) * 1000) % 2 ^ 32)
		buffer.writef32(b, 4, x)
		buffer.writef32(b, 8, z)
		buffer.writeu16(b, 12, math.floor(psi % (2 * math.pi) / (2 * math.pi) * 65536) % 65536)
		buffer.writei16(b, 14, math.floor(math.sin(psi) * v * 100))
		buffer.writei16(b, 16, math.floor(math.cos(psi) * v * 100))
		buffer.writeu8(b, 19, 120)
		buffer.writeu8(b, 22, 8)
		buffer.writeu8(b, 23, 2)
		as(p, function()
			Net.Move:FireServer(b)
		end)
	end
	local a, b = player("Mika", 22), player("Rio", 33)
	for _, p in { a, b } do
		as(p, function()
			Net.Spot:FireServer("meet")
		end)
	end
	F.step(30)
	F.as("client", function()
		app():meet()
	end)
	if not T.wait(function()
		return app().session ~= nil
	end, 240, "the meet to load") then
		return
	end
	T.check("meet loading")
	local s = app().session
	T.wait(function()
		local n = 0
		for _, o in s.others do
			n += if o.remote then 1 else 0
		end
		return n == 2
	end, 60, "both players to appear")
	print("regulars", #s.parked, "players", #s.others)
	-- one of them drives round, the other parks beside us
	local me = s.me.car
	local t0 = F.now
	local worst = 0
	for i = 1, 240 do
		local t = F.now - t0
		if i % 4 == 0 then
			send(a, 1.5 + math.sin(t * 0.5) * 15.5, math.cos(t * 0.5) * 20, t * 0.5 + math.pi / 2, 8)
			send(b, me.x + 3.2, me.z + 0.5, me.psi, 0)
		end
		F.step(1)
		if i > 60 then
			for _, o in s.others do
				if o.name == "Mika" then
					local u = F.now - t0 - 0.13
					worst = math.max(worst, math.sqrt((o.car.x - 1.5 - math.sin(u * 0.5) * 15.5) ^ 2 + (o.car.z - math.cos(u * 0.5) * 20) ^ 2))
				end
			end
		end
	end
	print(string.format("largest error of the other car's place: %.2f m", worst))
	if worst > 1.2 then
		T.fail("the other cars are not where they should be")
	end
	T.check("meet driving")
	T.snap("meet")
	if not T.find("Respect") then
		T.fail("no card for the player next to us")
	else
		T.press("Respect")
		F.step(20)
	end
	T.press("talk")
	T.snap("meet_talk")
	T.press("Nice ride!")
	as(a, function()
		Net.Shout:FireServer("say", 1)
		Net.Shout:FireServer("horn", true)
	end)
	F.step(20)
	-- a race is called by one of them
	as(a, function()
		Net.Shout:FireServer("call", { track = "park", rev = false, laps = 1 })
	end)
	F.step(30)
	T.snap("meet_call")
	T.press("Join")
	F.step(10)
	local id = nil
	for _, m in heard.Mika do
		if m[1] == "News" and m[2] == "calls" and m[3][1] then
			id = m[3][1].id
		end
	end
	as(b, function()
		Net.Shout:FireServer("join", id)
	end)
	F.step(10)
	as(a, function()
		Net.Shout:FireServer("go", id)
	end)
	T.wait(function()
		return app().session and app().session.cfg.online
	end, 200, "the race to load")
	T.check("online loading")
	s = app().session
	print("grid", #s.others + 1, "starts in", string.format("%.1f", s.cd))
	T.wait(function()
		return s.state == "run"
	end, 40, "the common start")
	T.autopilot()
	-- the other two follow the course at a steady pace
	local track
	F.as("client", function()
		track = Track.new(Track.byId.park)
	end)
	local t1, done = F.now, {}
	local shot = false
	while F.now - t1 < 150 and not (app().page and app().page.name == "results") do
		F.step(4)
		local t = F.now - t1
		for i, p in { a, b } do
			local d = -10 - i * 8 + t * (19 - i)
			local q = track:fill({}, d / track.step)
			send(p, q.x, q.z, math.atan2(q.tx, q.tz), 19 - i)
			if d > track.len and not done[i] then
				done[i] = t
				as(p, function()
					Net.Shout:FireServer("done", t)
				end)
			end
		end
		if t > 12 and not shot then
			shot = true
			T.snap("online_run")
		end
	end
	if not (app().page and app().page.name == "results") then
		T.fail("the online race did not end: " .. s.state)
		return
	end
	F.step(60)
	T.snap("online_result")
	print("place", s.result.place, "cash", app().d.cash, "wins", app().d.wins)
	T.press("Back to the meet")
	T.wait(function()
		return app().session and app().session.cfg.mode == "meet"
	end, 200, "the way back to the meet")
	F.leave(a)
	F.step(60)
	F.leave(b)
	F.step(60)
	T.check("others leaving")
	F.as("client", function()
		app():pause()
	end)
	F.step(5)
	T.press("Leave")
	F.step(60)
	T.check("meet over")
end
