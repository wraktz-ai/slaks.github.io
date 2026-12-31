--!nonstrict
-- The server: keeps every player's save, sells, pays, hands out the car files and passes on who is where.
-- The driving itself runs on each player's own device.
local Players = game:GetService("Players")
local DataStoreService = game:GetService("DataStoreService")
local TextService = game:GetService("TextService")
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Net = require(Shared.Net)
local Store = require(Shared.Store)
local Util = require(Shared.Util)
local Courses = require(Shared.Data.Courses)
local CarFiles = require(script.Parent.CarFiles)
local floor, max, min = math.floor, math.max, math.min

Players.CharacterAutoLoads = false

local JOB = if game.JobId ~= "" then game.JobId else "studio"
local SAVE_EVERY, LOCK, RATE = 90, 200, 15 -- seconds between saves, seconds a crashed server can hold a save, position updates a second
local books: { [Player]: any } = {}

-- ---------- saves ----------
local disk = nil
do
	local fine, err = pcall(function()
		disk = DataStoreService:GetDataStore("FullLock1")
	end)
	if not fine then
		warn("[Full Lock] Saving is off: " .. tostring(err))
	end
end
local function keyOf(p: Player): string
	return "p" .. p.UserId
end
-- Reads a save and marks it as in use here, so two servers never write to the same one. Returns ok, save.
local function read(p: Player): (boolean, any)
	if not disk then
		return false, nil
	end
	for try = 1, 7 do
		local got, data = nil, nil
		local fine, err = pcall(function()
			disk:UpdateAsync(keyOf(p), function(old)
				old = old or {}
				local l = old.lock
				if l and l.job ~= JOB and os.time() - l.t < LOCK and try < 7 then
					got = false
					return nil
				end
				got, data = true, old.data
				old.lock = { job = JOB, t = os.time() }
				return old
			end)
		end)
		if fine and got then
			return true, data
		elseif not fine then
			warn("[Full Lock] Could not read a save: " .. tostring(err))
			if try >= 3 then
				return false, nil
			end
		end
		if p.Parent ~= Players then
			return false, nil
		end
		task.wait(if fine then 5 else 2)
	end
	return false, nil
end
local function write(p: Player, B, last: boolean?): boolean
	if not B.saved or B.writing then
		return false
	end
	B.writing, B.dirty = true, false
	local lost = false
	local fine, err = pcall(function()
		disk:UpdateAsync(keyOf(p), function(old)
			old = old or {}
			if old.lock and old.lock.job ~= JOB then
				lost = true -- another server has taken over
				return nil
			end
			old.data, old.lock = B.d, if last then nil else { job = JOB, t = os.time() }
			return old
		end)
	end)
	B.writing = false
	if lost then
		B.saved = false
	elseif not fine then
		B.dirty = true
		warn("[Full Lock] Could not save: " .. tostring(err))
	end
	return fine and not lost
end

-- ---------- asking too often ----------
local function allow(B, what: string, each: number, burst: number): boolean
	local now, b = os.clock(), B.rate[what]
	if not b then
		b = { n = burst, t = now }
		B.rate[what] = b
	end
	b.n, b.t = min(burst, b.n + (now - b.t) / each), now
	if b.n < 1 then
		return false
	end
	b.n -= 1
	return true
end

-- ---------- who is where ----------
-- A place is one word: "garage", "meet", "free:minami", "race:12". Everybody in the same one sees each other.
local slots, races, lastRace = {}, {}, 0
local function card(p: Player, B)
	local d = B.d
	local s = d.cars[d.cur]
	local look = table.clone(s)
	look.own = nil
	return { slot = B.slot, uid = p.UserId, name = p.DisplayName, at = B.at, id = d.cur, setup = look, r = Store.rating(d), wins = d.wins or 0, respect = d.respect or 0, lap = B.lap }
end
local function brief(p: Player, B)
	return { slot = B.slot, uid = p.UserId, name = p.DisplayName, at = B.at, id = B.d.cur, r = Store.rating(B.d) }
end
local function within(at: string)
	local out = {}
	for p, B in books do
		if B.at == at then
			table.insert(out, { p, B })
		end
	end
	return out
end
-- Tells the others in the same place about somebody.
local function introduce(p: Player, B)
	if B.at == "garage" then
		return
	end
	local c = card(p, B)
	for _, x in within(B.at) do
		if x[1] ~= p then
			Net.Crowd:FireClient(x[1], "in", c)
		end
	end
end
-- The list every menu can show: who is on this server and what they are up to.
local function roll()
	local out = {}
	for p, B in books do
		if B.d then
			table.insert(out, brief(p, B))
		end
	end
	table.sort(out, function(a, b)
		return a.slot < b.slot
	end)
	return out
end
local rollT = 0
local function rollCall()
	rollT = max(rollT, 0.1)
end
local function goTo(p: Player, B, at: string)
	if B.at == at then
		introduce(p, B)
		return
	end
	local was = B.at
	B.at, B.pos, B.lap = at, nil, nil
	for _, x in within(was) do
		Net.Crowd:FireClient(x[1], "out", B.slot)
	end
	if at ~= "garage" then
		for _, x in within(at) do
			if x[1] ~= p then
				Net.Crowd:FireClient(p, "in", card(x[1], x[2]))
			end
		end
		introduce(p, B)
	end
	rollCall()
end

-- ---------- coming and going ----------
local function arrive(p: Player)
	if books[p] then
		return
	end
	local slot = 1
	while slots[slot] do
		slot += 1
	end
	slots[slot] = p
	local B: any = { slot = slot, at = "garage", rate = {}, saved = false, dirty = false, seat = os.clock() }
	books[p] = B
	local ok, data = read(p)
	if books[p] ~= B then
		return
	end
	B.saved, B.d = ok, Store.heal(data)
	-- money and cars as others see them in the player list
	local board = Instance.new("Folder")
	board.Name = "leaderstats"
	for _, k in { "Cash", "Stars" } do
		local v = Instance.new("NumberValue")
		v.Name = k
		v.Parent = board
	end
	board.Parent = p
	B.board = board
	B.ready = true
	rollCall()
end
local function show(B)
	if B.board and B.d then
		local n = 0
		for _, v in B.d.stars do
			n += v
		end
		B.board.Cash.Value, B.board.Stars.Value = floor(B.d.cash), n
	end
end
local function leave(p: Player)
	local B = books[p]
	if not B then
		return
	end
	if B.d then
		goTo(p, B, "garage")
	end
	books[p], slots[B.slot] = nil, nil
	rollCall()
	if B.ready then
		while B.writing do
			task.wait()
		end
		write(p, B, true)
	end
end
Players.PlayerAdded:Connect(arrive)
Players.PlayerRemoving:Connect(leave)
for _, p in Players:GetPlayers() do
	task.spawn(arrive, p)
end
game:BindToClose(function()
	local left = 0
	for p in table.clone(books) do
		left += 1
		task.spawn(function()
			leave(p)
			left -= 1
		end)
	end
	local t = os.clock()
	while left > 0 and os.clock() - t < 25 do
		task.wait()
	end
end)
task.spawn(function()
	while true do
		task.wait(5)
		for p, B in table.clone(books) do
			show(B)
			if B.ready and (B.dirty and os.clock() - B.seat > 30 or os.clock() - B.seat > SAVE_EVERY) then
				B.seat = os.clock()
				task.spawn(write, p, B)
			end
		end
	end
end)
local function book(p: Player): any
	local B = books[p]
	return if B and B.ready then B else nil
end

-- ---------- questions ----------
Net.Load.OnServerInvoke = function(p: Player)
	local t = os.clock()
	while not book(p) do
		if os.clock() - t > 60 or p.Parent ~= Players then
			return nil
		end
		task.wait(0.1)
	end
	local B = book(p)
	show(B)
	return { d = B.d, saved = B.saved, slot = B.slot, name = p.DisplayName, roll = roll() }
end
Net.CarFile.OnServerInvoke = function(p: Player, name)
	local B = books[p]
	if not B or type(name) ~= "string" or #name > 40 or not allow(B, "file", 0.05, 120) then
		return nil
	end
	return CarFiles.get(name)
end
-- Buying and selling. The player's device makes the same change to its own copy when the answer is yes.
Net.Buy.OnServerInvoke = function(p: Player, what, a, b)
	local B = book(p)
	if not B or not allow(B, "buy", 0.12, 25) then
		return false, "busy", 0
	end
	local ok, why = Store.act(B.d, what, a, b)
	if ok then
		B.dirty = true
		show(B)
		if B.at ~= "garage" then
			introduce(p, B)
		end
	end
	return ok, why, B.d.cash
end

-- ---------- pay day ----------
-- Best lists for every course, kept across all servers.
local topCache = {}
local TOPS = { time = true, race = true, drift = true, drag = true }
local function topKey(mode: string, what: string, rev: boolean): string?
	if not TOPS[mode] then
		return nil
	elseif mode == "drag" then
		return if table.find({ "201", "402", "805" }, what) then "drag_" .. what else nil
	end
	for _, t in Courses.TRACKS do
		if t.id == what then
			return mode .. "_" .. what .. (if rev then "_r" else "")
		end
	end
	return nil
end
local function topPut(p: Player, key: string, v: number, low: boolean)
	task.spawn(function()
		pcall(function()
			local L = DataStoreService:GetOrderedDataStore("FullLock1_" .. key)
			local x = if low then floor(v * 1000 + 0.5) else floor(v + 0.5)
			L:UpdateAsync(tostring(p.UserId), function(old)
				if old and (if low then old <= x else old >= x) then
					return nil
				end
				return x
			end)
			topCache[key] = nil
		end)
	end)
end
Net.Top.OnServerInvoke = function(p: Player, mode, what, rev)
	local B = book(p)
	local key = if type(mode) == "string" and type(what) == "string" then topKey(mode, what, rev == true) else nil
	if not B or not key or not disk or not allow(B, "top", 0.5, 8) then
		return {}
	end
	local c = topCache[key]
	if c and os.clock() - c.t < 60 then
		return c.list
	end
	local low, list = mode ~= "drift", {}
	pcall(function()
		for i, x in DataStoreService:GetOrderedDataStore("FullLock1_" .. key):GetSortedAsync(low, 10):GetCurrentPage() do
			local name = "Player"
			pcall(function()
				name = Players:GetNameFromUserIdAsync(tonumber(x.key) :: number)
			end)
			list[i] = { name = name, v = if low then x.value / 1000 else x.value, uid = tonumber(x.key) }
		end
	end)
	topCache[key] = { t = os.clock(), list = list }
	return list
end
Net.Finish.OnServerInvoke = function(p: Player, r)
	local B = book(p)
	if not B or not allow(B, "finish", 4, 4) then
		return nil
	end
	local since = B.since
	B.since = nil
	if not since or type(r) ~= "table" or not Store.fair(B.d, r, os.clock() - since.t) then
		return nil
	end
	-- a race against other players is judged here
	r.online, r.place = nil, r.place
	local R = B.race
	if R and r.mode == "race" then
		local at = R.done[p.UserId]
		if not at then
			return nil
		end
		r.online, r.place, r.event = true, table.find(R.order, p.UserId), nil
	end
	local before = Util.copy(B.d.best)
	local out = Store.pay(B.d, r)
	out.cash = B.d.cash
	B.dirty = true
	show(B)
	if not Store.free(B.d) then
		for k, b in B.d.best do
			if not before[k] or before[k].v ~= b.v then
				local mode, what = k:match("^(%a+):(%w+)$")
				local rev = r.mode ~= "drag" and r.rev == true
				local key = if mode then topKey(mode, if rev then what:sub(1, -2) else what, rev) else nil
				if key then
					topPut(p, key, b.v, mode ~= "drift")
				end
			end
		end
	end
	return out, r.online, r.place
end

-- ---------- told by players ----------
local function clean(p: Player, text: string): string?
	local out = nil
	pcall(function()
		out = TextService:FilterStringAsync(text, p.UserId):GetNonChatStringForBroadcastAsync()
	end)
	return if out and not out:find("#", 1, true) then out else nil
end
Net.Keep.OnServerEvent:Connect(function(p: Player, what)
	local B = book(p)
	if not B or not allow(B, "keep", 0.2, 30) then
		return
	end
	-- a number plate is seen by everybody, so it goes through the word filter
	local L = type(what) == "table" and type(what.car) == "table" and type(what.car.look) == "table" and what.car.look.livery
	if type(L) == "table" and type(L.plate) == "string" then
		local s = B.d.cars[what.car.id]
		if #L.plate > 9 or not utf8.len(L.plate) then
			L.plate = nil
		elseif s and L.plate ~= s.livery.plate and L.plate ~= "" then
			L.plate = clean(p, L.plate)
		end
	end
	Store.keep(B.d, what)
	B.dirty = true
	if B.at ~= "garage" and type(what) == "table" and (what.car or what.cur) then
		introduce(p, B)
	end
end)
Net.Spot.OnServerEvent:Connect(function(p: Player, at, start)
	local B = book(p)
	if not B or not allow(B, "spot", 0.3, 12) then
		return
	end
	-- the clock for the next pay day
	B.since = if start == true then { t = os.clock() } else B.since
	if at == "garage" or at == "meet" then
		goTo(p, B, at)
	elseif type(at) == "string" then
		local t = at:match("^free:(%l+)$")
		for _, c in Courses.TRACKS do
			if c.id == t then
				goTo(p, B, at)
			end
		end
	end
	if at == "garage" then
		B.race = nil
	end
end)

-- ---------- cars on the move ----------
local BYTES = 24
Net.Move.OnServerEvent:Connect(function(p: Player, b)
	local B = book(p)
	if not B or B.at == "garage" or type(b) ~= "buffer" or buffer.len(b) ~= BYTES or not allow(B, "move", 0.04, 12) then
		return
	end
	B.pos, B.new = b, true
end)
task.spawn(function()
	while true do
		task.wait(1 / RATE)
		local places = {}
		for p, B in books do
			if B.at ~= "garage" and B.ready then
				places[B.at] = places[B.at] or {}
				table.insert(places[B.at], { p, B })
			end
		end
		for _, L in places do
			local fresh = {}
			for _, x in L do
				if x[2].new and x[2].pos then
					table.insert(fresh, x)
				end
			end
			-- at most 34 cars fit into one message
			for from = 1, #fresh, 34 do
				local n = min(34, #fresh - from + 1)
				local b = buffer.create(n * (BYTES + 1))
				for i = 0, n - 1 do
					local x = fresh[from + i]
					buffer.writeu8(b, i * (BYTES + 1), x[2].slot % 256)
					buffer.copy(b, i * (BYTES + 1) + 1, x[2].pos)
				end
				for _, x in L do
					if #L > 1 and not (n == 1 and fresh[from] == x) then
						Net.Move:FireClient(x[1], b)
					end
				end
			end
			for _, x in fresh do
				x[2].new = false
			end
		end
		rollT -= if rollT > 0 then 1 / RATE else 0
		if rollT ~= 0 and rollT <= 0 then
			rollT = 0
			Net.Crowd:FireAllClients("roll", roll())
		end
	end
end)

-- ---------- horn, words, respect and races ----------
local calls = {} -- races somebody has called: id -> { by, track, rev, laps, who = { [player] = true }, t }
local function callCard(c)
	local who = {}
	for q in c.who do
		if books[q] then
			table.insert(who, q.DisplayName)
		end
	end
	return { id = c.id, by = c.by.DisplayName, slot = books[c.by] and books[c.by].slot, track = c.track, rev = c.rev, laps = c.laps, who = who, left = max(0, c.t - os.clock()) }
end
local function tellCalls(at: string)
	local L = {}
	for _, c in calls do
		if c.at == at then
			table.insert(L, callCard(c))
		end
	end
	for _, x in within(at) do
		Net.News:FireClient(x[1], "calls", L)
	end
end
local function startRace(c)
	calls[c.id] = nil
	local list = {}
	for q in c.who do
		local B = books[q]
		if B and B.ready and B.at == c.at then
			table.insert(list, { q, B })
		end
	end
	if #list < 2 then
		Net.News:FireClient(c.by, "say", "Nobody joined your race.")
		tellCalls(c.at)
		return
	end
	table.sort(list, function(a, b)
		return a[2].slot < b[2].slot
	end)
	lastRace += 1
	local R = { id = lastRace, done = {}, order = {}, n = #list }
	races[R.id] = R
	local grid = {}
	for i, x in list do
		grid[i] = card(x[1], x[2])
	end
	local go = workspace:GetServerTimeNow() + 24
	for i, x in list do
		x[2].race, x[2].since = R, { t = os.clock() }
		goTo(x[1], x[2], "race:" .. R.id)
		Net.News:FireClient(x[1], "race", { id = R.id, track = c.track, rev = c.rev, laps = c.laps, slot = i - 1, grid = grid, go = go })
	end
	tellCalls(c.at)
	task.delay(900, function()
		races[R.id] = nil
	end)
end
local SAY = 12 -- lines a player can pick from
local SHOUT = {
	horn = function(p, B, on)
		for _, x in within(B.at) do
			if x[1] ~= p then
				Net.News:FireClient(x[1], "horn", B.slot, on == true)
			end
		end
	end,
	say = function(p, B, i)
		if type(i) == "number" and i % 1 == 0 and i >= 1 and i <= SAY then
			for _, x in within(B.at) do
				Net.News:FireClient(x[1], "line", B.slot, i)
			end
		end
	end,
	-- one each per visit
	respect = function(p, B, slot)
		local q = slots[slot]
		local C = q and book(q)
		B.gave = B.gave or {}
		if C and q ~= p and C.at == B.at and not B.gave[q.UserId] then
			B.gave[q.UserId] = true
			C.d.respect, C.dirty = (C.d.respect or 0) + 1, true
			Net.News:FireClient(q, "respect", p.DisplayName, C.d.respect)
			Net.News:FireClient(p, "gave", q.DisplayName)
			introduce(q, C)
		end
	end,
	call = function(p, B, c)
		if B.at ~= "meet" or type(c) ~= "table" or type(c.laps) ~= "number" then
			return
		end
		local known = false
		for _, t in Courses.TRACKS do
			known = known or t.id == c.track
		end
		for _, x in calls do
			if x.by == p then
				return
			end
		end
		if known then
			lastRace += 1
			local C = { id = lastRace, by = p, at = B.at, track = c.track, rev = c.rev == true, laps = Util.clamp(floor(c.laps), 1, 5), who = { [p] = true }, t = os.clock() + 30 }
			calls[C.id] = C
			tellCalls(B.at)
			task.delay(30, function()
				if calls[C.id] then
					startRace(C)
				end
			end)
		end
	end,
	join = function(p, B, id)
		local c = calls[id]
		if c and c.at == B.at then
			for _, x in calls do
				if x ~= c and x.by ~= p then
					x.who[p] = nil
				end
			end
			c.who[p] = if c.who[p] and c.by ~= p then nil else true
			tellCalls(B.at)
		end
	end,
	go = function(p, _, id)
		local c = calls[id]
		if c and c.by == p then
			startRace(c)
		end
	end,
	-- across the line in an online race
	done = function(p, B, t)
		local R = B.race
		if R and type(t) == "number" and t == t and t > 5 and not R.done[p.UserId] and B.since and os.clock() - B.since.t > t * 0.85 then
			R.done[p.UserId] = t
			table.insert(R.order, p.UserId)
			table.sort(R.order, function(a, b)
				return R.done[a] < R.done[b]
			end)
			for _, x in within(B.at) do
				Net.News:FireClient(x[1], "done", B.slot, t)
			end
		end
	end,
} :: { [string]: any }
Net.Shout.OnServerEvent:Connect(function(p: Player, what, a)
	local B = book(p)
	local f = if type(what) == "string" then SHOUT[what] else nil
	if B and f and allow(B, "shout", 0.25, 12) then
		f(p, B, a)
	end
end)
Players.PlayerRemoving:Connect(function(p)
	for id, c in table.clone(calls) do
		c.who[p] = nil
		if c.by == p then
			calls[id] = nil
			tellCalls(c.at)
		end
	end
end)
