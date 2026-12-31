-- What is kept: buys things, leaves, comes back, and looks at the save on the disk. Also asks for things that must be refused.
return function(T)
	local F, app = T.F, T.app
	local Net, Store
	F.as("client", function()
		Net, Store = F.require(F.shared.Net), F.require(F.shared.Store)
	end)
	local function ask(...)
		local out, args = nil, table.pack(...)
		F.as("client", function()
			out = table.pack(Net.Buy:InvokeServer(table.unpack(args, 1, args.n)))
		end)
		F.step(12)
		return out
	end
	local function refuse(what: string, ...)
		local r = ask(...)
		if r[1] then
			T.fail("the server allowed: " .. what)
		end
	end
	-- from the beginning, whatever was played before
	ask("reset")
	F.as("client", function()
		app():sync()
	end)
	F.step(20)
	refuse("a car without the money", "car", "chiron")
	refuse("a car that does not exist", "car", "batmobile")
	refuse("a car twice", "car", "ae86")
	refuse("selling the last car", "sell", "ae86")
	refuse("a part level that does not exist", "part", "engine", 9)
	refuse("half a level", "part", "engine", 0.5)
	refuse("a negative level", "part", "engine", -1)
	refuse("not a number", "part", "engine", 0 / 0)
	refuse("an unknown wheel", "item", "rim:m:none")
	refuse("a wing from nowhere", "item", "wing:sail")
	refuse("nonsense", "steal", 1e9)
	refuse("nothing at all")
	local function finish(r)
		local out = nil
		F.as("client", function()
			Net.Spot:FireServer("garage", true)
			out = table.pack(Net.Finish:InvokeServer(r))
		end)
		F.step(20)
		return out
	end
	local cash = app().d.cash
	for _, r in {
		{ mode = "race", track = "minami", laps = 1, n = 3, t = 20, place = 1 }, { mode = "drift", track = "park", laps = 3, n = 3, t = 60, score = 9e9 }, { mode = "race", event = "crown4", track = "neon", n = 3, t = 200, place = 1 },
		{ mode = "drag", dist = 402.34, n = 3, t = 1, et = 1 }, { mode = "free", track = "park", n = 0, t = 0, score = 1e7 }, { mode = "rob", n = 3, t = 1 }, { mode = "race", track = "minami", laps = 1, n = 7, t = 200 }, "hello",
	} do
		local out = finish(r)
		if out and out[1] then
			T.fail("the server paid for an impossible result: " .. tostring(type(r) == "table" and r.mode))
		end
		F.step(300)
	end
	-- free changes: what is allowed is taken over, the rest is left out
	F.as("client", function()
		Net.Keep:FireServer({ cash = 1e9, opt = { music = 0.2, steer = "mind", sandbox = true }, car = { id = "ae86", look = { livery = { design = "sweep", colors = { "#ff0000", "red" }, plate = "HELLO" }, parts = { engine = 4 }, stance = { height = 9 }, tune = { gear = 5 } } } })
	end)
	F.step(20)
	T.press("Garage")
	local a = ask("part", "tyres", 1)
	if not a[1] then
		T.fail("the server did not sell a set of tyres: " .. tostring(a[2]))
	end
	F.as("client", function()
		app():sync()
	end)
	F.step(20)
	local d = app().d
	local s = d.cars.ae86
	if d.cash >= cash or d.opt.sandbox or d.opt.steer ~= "pads" or d.opt.music ~= 0.2 or s.livery.design ~= "sweep" or s.livery.colors[1] ~= "#ff0000" or s.livery.colors[2] == "red" or s.livery.plate ~= "HELLO" or (s.parts.engine or 0) ~= 0 or s.stance.height ~= 0.07 or s.tune.gear ~= 1 or s.parts.tyres ~= 1 then
		T.fail("the save is not what it should be: " .. table.concat({ d.cash, tostring(d.opt.sandbox), d.opt.steer, d.opt.music, s.livery.design, s.livery.colors[1], s.livery.colors[2], s.livery.plate, tostring(s.parts.engine), s.stance.height, s.tune.gear, tostring(s.parts.tyres) }, " "))
	end
	T.check("asking")
	-- sandbox: everything is free, and nothing of it is kept
	local was = d.cash
	ask("sandbox", true)
	ask("car", "chiron")
	ask("sandbox", false)
	F.as("client", function()
		app():sync()
	end)
	F.step(20)
	if app().d.cars.chiron or app().d.cash ~= was or app().d.opt.sandbox then
		T.fail("something from the sandbox stayed")
	end
	-- out and in again
	F.as("server", function()
		F.leave(F.me)
	end)
	F.step(60)
	local disk = F.disk.FullLock1.p1
	if not disk or not disk.data or disk.lock or disk.data.cash ~= was then
		T.fail("nothing on the disk, or a lock left behind")
	end
	F.join(F.me, 1)
	F.step(60)
	F.as("client", function()
		app():sync()
	end)
	F.step(60)
	if app().d.cash ~= was or app().d.cars.ae86.livery.plate ~= "HELLO" or not app().saved then
		T.fail("the garage did not come back")
	end
	T.check("saves")
	print("cash", was, "saved", app().saved)
end
