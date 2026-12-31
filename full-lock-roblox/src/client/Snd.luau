--!nonstrict
-- Sound: engines that follow the revs, tyres, wind, knocks, interface and music.
local SoundService = game:GetService("SoundService")
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Util = require(Shared.Util)
local D = require(Shared.Data.Sounds)
local clamp, lerp, smooth, damp = Util.clamp, Util.lerp, Util.smooth, Util.damp

local Snd = { vol = { master = 0.9, engine = 0.8, fx = 0.8, music = 0.5 }, list = "MENU", at = 0 }

local box, groups = nil, {}
local function group(name: string): SoundGroup
	if not groups[name] then
		local g = Instance.new("SoundGroup")
		g.Name = "FullLock_" .. name
		g.Parent = SoundService
		groups[name] = g
	end
	return groups[name]
end
function Snd.start(opt)
	box = Instance.new("Folder")
	box.Name = "Sounds"
	box.Parent = SoundService
	for _, k in { "engine", "fx", "music" } do
		group(k)
	end
	Snd.set(opt)
end
function Snd.set(opt)
	for k in Snd.vol do
		if type(opt[k]) == "number" then
			Snd.vol[k] = opt[k]
		end
	end
	for k, g in groups do
		g.Volume = Snd.vol.master * Snd.vol[k] * 1.25
	end
end

local function make(id: number, g: string, parent: Instance?): Sound
	local s = Instance.new("Sound")
	s.SoundId = "rbxassetid://" .. id
	s.SoundGroup = group(g)
	s.RollOffMode, s.RollOffMinDistance, s.RollOffMaxDistance = Enum.RollOffMode.InverseTapered, 18, 420
	s.Parent = parent or box
	return s
end
local function loop(d, g: string, parent: Instance?): Sound
	local s = make(d.id, g, parent)
	s.Looped, s.Volume = true, 0
	if d.b > 0 then
		s.PlaybackRegionsEnabled = true
		s.PlaybackRegion, s.LoopRegion = NumberRange.new(d.a, d.b), NumberRange.new(d.a, d.b)
	end
	s:Play()
	return s
end

-- ---------- one-shots ----------
function Snd.ui(name: string, pitch: number?)
	local d = D.UI[name] or D.UI.tap
	local s = make(d[1], "fx")
	s.Volume, s.PlaybackSpeed, s.PlayOnRemove = d[2], pitch or 1, false
	s:Play()
	task.delay(4, function()
		s:Destroy()
	end)
end
function Snd.once(d, at: Instance?, vol: number?, pitch: number?)
	local s = make(d.id, "fx", at)
	s.Volume, s.PlaybackSpeed = (d.vol or 1) * (vol or 1), pitch or 1
	s:Play()
	task.delay(6, function()
		s:Destroy()
	end)
end
function Snd.crash(v: number, at: Instance?)
	Snd.once({ id = D.CRASH[math.random(#D.CRASH)], vol = clamp(v / 11, 0.06, 1) * 1.6 }, at, 1, 0.9 + math.random() * 0.3)
end
function Snd.cheer(k: number)
	if k <= 0 or not Snd.crowd then
		return
	end
	Snd.cheerT = math.max(Snd.cheerT or 0, k)
end

-- ---------- engines ----------
local Engine = {}
Engine.__index = Engine
-- eng: entry of ENGINES. o: { at = part to sound from, own = the player's car, loud = exhaust level, turbo = stage }
function Snd.engine(eng, o)
	local v = D.VOICE[eng.voice] or D.VOICE.SR20
	local self: any = setmetatable({ eng = eng, o = o, v = v, L = D.ENGINE[v[1]], H = D.ENGINE[v[2]], g = 0, shiftT = 0 }, Engine)
	self.low, self.high = loop(self.L, "engine", o.at), loop(self.H, "engine", o.at)
	for _, s in { self.low, self.high } do
		local q = Instance.new("EqualizerSoundEffect")
		q.LowGain, q.MidGain, q.HighGain = v[4], v[5], v[6]
		q.Parent = s
		local d = Instance.new("DistortionSoundEffect")
		d.Level = clamp(v[7] + (o.loud or 0) * 0.07, 0, 0.8)
		d.Parent = s
		if o.own then
			s.RollOffMinDistance = 60
		end
	end
	self.eq = { self.low:FindFirstChildOfClass("EqualizerSoundEffect"), self.high:FindFirstChildOfClass("EqualizerSoundEffect") }
	return self
end
function Engine:set(c, dt: number, vol: number?)
	local rpm, gas = c.rpm, c.inp.gas
	self.g = damp(self.g, gas, 12, dt)
	local v, k = self.v, (vol or 1) * (1 - (self.eng.hush or 0) * 0.55)
	local x = rpm / c.d.red
	local cut = if c.limiter and (math.floor(os.clock() * 28) % 2 == 0) then 0.35 else 1
	local mix = smooth(1500, 3600, rpm)
	local load_ = lerp(0.42, 1, self.g) * (0.55 + 0.5 * x) * cut * k
	self.low.PlaybackSpeed = clamp((rpm / self.L.base) ^ 0.94 * v[3], 0.2, 12)
	self.high.PlaybackSpeed = clamp((rpm / self.H.base) ^ 0.96 * v[3], 0.2, 12)
	self.low.Volume = self.L.vol * load_ * (1 - mix * 0.86)
	self.high.Volume = self.H.vol * load_ * mix
	for _, q in self.eq do
		q.HighGain = v[6] - (1 - self.g) * 9 - (self.eng.hush or 0) * 14
	end
	if c.bov > 0.45 and self.o.own then
		Snd.once(D.BOV, self.o.at, c.bov * (0.5 + 0.2 * (self.o.turbo or 0)), 0.9 + math.random() * 0.25)
	end
	c.bov = 0
	if c.shifted ~= 0 then
		if self.o.own then
			Snd.once(D.SHIFT, self.o.at, 0.35, 1.4 + math.random() * 0.2)
		end
		c.shifted = 0
	end
end
function Engine:stop()
	self.low:Destroy()
	self.high:Destroy()
end

-- ---------- the road ----------
-- Loops that belong to the player's own car.
function Snd.road(at: Instance)
	Snd.hush()
	Snd.skid, Snd.gravel, Snd.wind, Snd.crowd = loop(D.SKID, "fx", at), loop(D.GRAVEL, "fx", at), loop(D.WIND, "fx", at), loop(D.CROWD, "fx", nil)
	for _, s in { Snd.skid, Snd.gravel, Snd.wind } do
		s.RollOffMinDistance = 60
	end
end
function Snd.drive(c, dt: number, o)
	if not Snd.skid then
		return
	end
	local v = c:speed()
	local slip = clamp((math.max(c.slipR, c.slipF * 0.8) - 2.2) / 7, 0, 1) * smooth(1.5, 5, v + c.slipR * 0.3)
	local soft = o.snow or c.off
	Snd.skid.Volume = damp(Snd.skid.Volume, if soft then 0 else slip * D.SKID.vol, 14, dt)
	Snd.skid.PlaybackSpeed = 0.86 + clamp(v / 60, 0, 0.3) + slip * 0.12
	Snd.gravel.Volume = damp(Snd.gravel.Volume, if soft then clamp(v / 16, 0, 1) * (0.4 + slip * 0.6) * D.GRAVEL.vol else 0, 9, dt)
	Snd.wind.Volume = damp(Snd.wind.Volume, smooth(10, 65, v) * D.WIND.vol, 6, dt)
	Snd.wind.PlaybackSpeed = 0.7 + clamp(v / 90, 0, 0.5)
	Snd.cheerT = math.max(0, (Snd.cheerT or 0) - dt * 0.35)
	Snd.crowd.Volume = damp(Snd.crowd.Volume, (o.crowd or 0.08) + Snd.cheerT * D.CROWD.vol, 5, dt)
end
function Snd.hush()
	for _, k in { "skid", "gravel", "wind", "crowd" } do
		if Snd[k] then
			Snd[k]:Destroy()
			Snd[k] = nil
		end
	end
end

-- ---------- music ----------
local order = {}
local function shuffle(name: string)
	local L = table.clone(D[name])
	for i = #L, 2, -1 do
		local j = math.random(i)
		L[i], L[j] = L[j], L[i]
	end
	order[name] = L
end
-- Plays the next song of a list: MENU or DRIVE. Tells the interface its name.
function Snd.music(name: string?, skip: boolean?)
	local list = name or Snd.list
	if Snd.song and list == Snd.list and not skip then
		return
	end
	Snd.list = list
	if not order[list] or #order[list] == 0 then
		shuffle(list)
	end
	local s = table.remove(order[list])
	if Snd.song then
		Snd.song:Destroy()
	end
	local m = make(s[1], "music")
	m.Volume = 0.55
	Snd.song, Snd.title = m, s[2]
	m.Ended:Connect(function()
		if Snd.song == m then
			Snd.music(nil, true)
		end
	end)
	m:Play()
	-- a song that will not load should not mean silence
	task.delay(12, function()
		if Snd.song == m and not m.IsLoaded then
			Snd.music(nil, true)
		end
	end)
	if Snd.onSong then
		Snd.onSong(s[2])
	end
end

return Snd
