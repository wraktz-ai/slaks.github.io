--!nonstrict
-- The pieces every page is made from, in one look: dark panels, one warm accent, gold for money.
-- All sizes are written for a phone 390 points high. Ui.fit works out how much bigger they are drawn on the screen at hand.
local AssetService = game:GetService("AssetService")
local EncodingService = game:GetService("EncodingService")
local GuiService = game:GetService("GuiService")
local Players = game:GetService("Players")
local TweenService = game:GetService("TweenService")
local UserInputService = game:GetService("UserInputService")
local Shared = game:GetService("ReplicatedStorage"):WaitForChild("Shared")
local Util = require(Shared.Util)
local Net = require(Shared.Net)
local Physics = require(Shared.Physics)
local Pics = require(Shared.Data.Pics)
local Outlines = require(Shared.Data.Outlines)
local Icons = require(script.Parent.Icons)
local MeshKit = require(script.Parent.MeshKit)
local Snd = require(script.Parent.Snd)
local clamp, round = Util.clamp, Util.round
local hex, floor, max, min = Color3.fromHex, math.floor, math.max, math.min

local BARLOW, OSWALD, W = "rbxassetid://12187372847", "rbxasset://fonts/families/Oswald.json", Enum.FontWeight
local Ui = {
	k = 1, W = 844, H = 390,
	C = {
		bg = hex("#0b0d0e"), pan = hex("#0d0f10"), ctl = hex("#1d2123"), ctl2 = hex("#2d3235"), over = hex("#3a4043"), line = hex("#363c3f"), fg = hex("#eef1f0"), dim = hex("#a5adaf"), off = hex("#6d7577"),
		red = hex("#ff4b27"), red2 = hex("#d2320f"), redo = hex("#ff6545"), ink = hex("#160703"), amb = hex("#ffb733"), ok = hex("#57d391"), inf = hex("#5cb8ff"), bad = hex("#ff8468"), white = Color3.new(1, 1, 1), black = Color3.new(0, 0, 0),
	},
	F = { text = Font.new(BARLOW, W.Medium), semi = Font.new(BARLOW, W.SemiBold), bold = Font.new(BARLOW, W.Bold), logo = Font.new(BARLOW, W.Heavy, Enum.FontStyle.Italic), num = Font.new(OSWALD, W.Bold) },
	KLASS = { D = hex("#4c5457"), C = hex("#1d6f93"), B = hex("#17764a"), A = hex("#b05a06"), S = hex("#c22b0b"), X = hex("#6b3cc4") },
	PAINTS = { "#f5f5f2", "#c9cdd2", "#8d9298", "#4b4f56", "#17181b", "#5a3b28", "#b08d57", "#f1e4c3", "#c8102e", "#ff3b30", "#ff7a00", "#ffb300", "#ffd400", "#c6e000", "#8fd400", "#0c7a43", "#14b89a", "#39d5ff", "#1f8fe0", "#123aa8", "#5b3df5", "#8e2fd0", "#e23a7a", "#f7a1c4" },
}
local C, F = Ui.C, Ui.F

-- ---------- size ----------
function Ui.fit(view: Vector2)
	Ui.k = clamp((view.Y / 390) ^ 0.62, 0.8, 2.1)
	if view.X / Ui.k < 700 then
		Ui.k = max(0.62, view.X / 700)
	end
	Ui.W, Ui.H = view.X / Ui.k, view.Y / Ui.k
end
local function px(n: number): number
	return floor(n * Ui.k + 0.5)
end
local function dim(t): UDim2
	return UDim2.new(t[1], px(t[2]), t[3], px(t[4]))
end
Ui.px, Ui.dim = px, dim

-- ---------- making things ----------
local function part(i: Instance, class: string): any
	local x = i:FindFirstChildOfClass(class)
	if not x then
		x = Instance.new(class)
		x.Parent = i
	end
	return x
end
local function flow(i, v, o, dir)
	local l = part(i, "UIListLayout")
	l.FillDirection, l.Padding, l.SortOrder = dir, UDim.new(0, px(v)), Enum.SortOrder.LayoutOrder
	l.HorizontalAlignment = Enum.HorizontalAlignment[o.ha or "Left"]
	l.VerticalAlignment = Enum.VerticalAlignment[o.va or (if dir == Enum.FillDirection.Horizontal then "Center" else "Top")]
	l.Wraps = o.wraps == true
end
local SET: { [string]: (any, any, any) -> () } = {
	bg = function(i, v, o)
		i.BackgroundColor3, i.BackgroundTransparency = v, o.alpha or 0
	end,
	size = function(i, v)
		i.Size = dim(v)
	end,
	pos = function(i, v)
		i.Position = dim(v)
	end,
	at = function(i, v)
		i.AnchorPoint = Vector2.new(v[1], v[2])
	end,
	auto = function(i, v)
		i.AutomaticSize = Enum.AutomaticSize[v]
	end,
	round = function(i, v)
		part(i, "UICorner").CornerRadius = if v == "full" then UDim.new(0.5, 0) else UDim.new(0, px(v))
	end,
	line = function(i, v, o)
		local s = part(i, "UIStroke")
		s.Color, s.Thickness, s.Transparency, s.ApplyStrokeMode = v, max(1, (o.lw or 1) * Ui.k), o.la or 0, Enum.ApplyStrokeMode.Border
	end,
	pad = function(i, v)
		local p = part(i, "UIPadding")
		local t = if type(v) == "number" then { v, v, v, v } else v
		p.PaddingTop, p.PaddingRight, p.PaddingBottom, p.PaddingLeft = UDim.new(0, px(t[1])), UDim.new(0, px(t[2])), UDim.new(0, px(t[3])), UDim.new(0, px(t[4]))
	end,
	row = function(i, v, o)
		flow(i, v, o, Enum.FillDirection.Horizontal)
	end,
	col = function(i, v, o)
		flow(i, v, o, Enum.FillDirection.Vertical)
	end,
	-- { width, height, gap across, gap down }, as shares and points: { { s, o }, h, gx, gy }
	grid = function(i, v)
		local g = part(i, "UIGridLayout")
		g.CellSize, g.CellPadding, g.SortOrder = UDim2.new(v[1][1], px(v[1][2]), 0, px(v[2])), UDim2.fromOffset(px(v[3]), px(v[4])), Enum.SortOrder.LayoutOrder
	end,
	grow = function(i, v)
		local f = part(i, "UIFlexItem")
		f.FlexMode, f.GrowRatio, f.ShrinkRatio = Enum.UIFlexMode.Custom, v, 1
	end,
	-- Roblox counts the whole line, from the top of the accents to the bottom of the tails. Sizes here are those of the letters.
	ts = function(i, v, o)
		i.TextSize = min(100, px(v * (if o.font == "num" then 1.48 else 1.2)))
	end,
	font = function(i, v)
		i.FontFace = F[v]
	end,
	ink = function(i, v)
		i.TextColor3 = v
	end,
	text = function(i, v)
		i.Text = v
	end,
	xa = function(i, v)
		i.TextXAlignment = Enum.TextXAlignment[v]
	end,
	ya = function(i, v)
		i.TextYAlignment = Enum.TextYAlignment[v]
	end,
	wrapped = function(i, v)
		i.TextWrapped = v
	end,
	trunc = function(i)
		i.TextTruncate = Enum.TextTruncate.AtEnd
	end,
	z = function(i, v)
		i.ZIndex = v
	end,
	clip = function(i, v)
		i.ClipsDescendants = v
	end,
}
local NOTE = { alpha = true, lw = true, la = true, ha = true, va = true, wraps = true }
-- o: properties, with short names for the common ones. kids: a list; false leaves one out.
function Ui.new(class: string, o, kids: { any }?): any
	local i: any = Instance.new(class)
	-- a clean start: no size, no border, no sample words or pictures
	if i:IsA("GuiObject") then
		i.BorderSizePixel, i.BackgroundTransparency, i.Size = 0, 1, UDim2.new()
		if class:sub(1, 4) == "Text" then
			i.Text = ""
		elseif class == "ImageLabel" then
			i.Image = ""
		end
	end
	for k, v in o do
		if NOTE[k] then
			continue
		end
		local f = SET[k]
		if f then
			f(i, v, o)
		else
			i[k] = v
		end
	end
	if kids then
		for n, c in kids do
			if c then
				if c:IsA("GuiObject") and c.LayoutOrder == 0 then
					c.LayoutOrder = n
				end
				c.Parent = i
			end
		end
	end
	return i
end
local new = Ui.new
-- Takes everything out of a frame except its layout.
function Ui.empty(f: Instance)
	for _, c in f:GetChildren() do
		if c:IsA("GuiObject") then
			c:Destroy()
		end
	end
end
function Ui.fill(f: Instance, kids: { any })
	Ui.empty(f)
	for n, c in kids do
		if c then
			if c.LayoutOrder == 0 then
				c.LayoutOrder = n
			end
			c.Parent = f
		end
	end
end
-- Words. Grows with its text unless it gets a size.
function Ui.label(text: string, o): any
	o = o or {}
	o.text, o.font, o.ts, o.ink = text, o.font or "text", o.ts or 16, o.ink or C.fg
	o.xa = o.xa or "Left"
	if o.wrapped then
		o.auto, o.size = o.auto or "Y", o.size or { 1, 0, 0, 0 }
	elseif not o.size then
		o.auto = o.auto or "XY"
	end
	return new("TextLabel", o)
end
local label = Ui.label
function Ui.gap(): any
	return new("Frame", { size = { 0, 0, 0, 1 }, grow = 1 })
end

-- ---------- icons ----------
function Ui.icon(name: string, size: number, color: Color3?, o): any
	o = o or {}
	o.size = { 0, size, 0, size }
	local f = new("Frame", o)
	for _, s in Icons[name] or {} do
		local p: any = Instance.new("Path2D")
		local t, pts = s[3], {}
		for i = 1, #t, 6 do
			table.insert(pts, Path2DControlPoint.new(UDim2.fromScale(t[i], t[i + 1]), UDim2.fromScale(t[i + 2], t[i + 3]), UDim2.fromScale(t[i + 4], t[i + 5])))
		end
		p.Color3, p.Thickness, p.Closed = color or C.fg, max(1, s[1] * size * Ui.k), s[2]
		p:SetControlPoints(pts)
		p.Parent = f
	end
	return f
end
function Ui.tint(f: Instance, color: Color3)
	for _, p in f:GetDescendants() do
		if p:IsA("Path2D") then
			(p :: any).Color3 = color
		end
	end
end
-- A smooth line through points given as x, y pairs in shares of the frame. Roblox takes at most 100 points in one line and warns above 50.
function Ui.curve(P: { number }, closed: boolean): { any }
	local n, out = #P // 2, {}
	for i = 1, n do
		local a, b = (i - 2) % n + 1, i % n + 1
		local x, y, ax, ay, bx, by = P[i * 2 - 1], P[i * 2], P[a * 2 - 1], P[a * 2], P[b * 2 - 1], P[b * 2]
		if closed then
			-- the handles point along the road and reach a third of the way to each neighbour
			local d = max(1e-6, math.sqrt((bx - ax) ^ 2 + (by - ay) ^ 2)) * 3
			local l, r = math.sqrt((x - ax) ^ 2 + (y - ay) ^ 2) / d, math.sqrt((bx - x) ^ 2 + (by - y) ^ 2) / d
			out[i] = Path2DControlPoint.new(UDim2.fromScale(x, y), UDim2.fromScale((ax - bx) * l, (ay - by) * l), UDim2.fromScale((bx - ax) * r, (by - ay) * r))
		else
			out[i] = Path2DControlPoint.new(UDim2.fromScale(x, y))
		end
	end
	return out
end
-- The outline of a course, with an arrow at the start line.
function Ui.course(id: string, rev: boolean?, size: number, color: Color3?, wide: number?, o): any
	o = o or {}
	o.size = { 0, size, 0, size }
	local f, D = new("Frame", o), Outlines[id]
	if not D then
		return f
	end
	local p: any = Instance.new("Path2D")
	p.Color3, p.Thickness, p.Closed = color or C.white, (wide or 2.4) * Ui.k, not D.open
	p:SetControlPoints(Ui.curve(D.p, not D.open))
	p.Parent = f
	if not D.open then
		local s = if rev then -1 else 1
		local a = math.atan2((D.p[4] - D.p[2]) * s, (D.p[3] - D.p[1]) * s)
		local q: any = Instance.new("Path2D")
		local function at(x: number, y: number)
			return Path2DControlPoint.new(UDim2.fromScale(D.p[1] + (x * math.cos(a) - y * math.sin(a)) / 100, D.p[2] + (x * math.sin(a) + y * math.cos(a)) / 100))
		end
		q.Color3, q.Thickness, q.Closed = C.red, 3 * Ui.k, true
		q:SetControlPoints({ at(-4, -5), at(6, 0), at(-4, 5) })
		q.Parent = f
	end
	return f
end

-- ---------- pictures ----------
-- Sheets of small pictures arrive packed from the server and are drawn into one editable image each. Without permission for that the frames stay empty.
local sheets: { [string]: any } = {}
local function sheet(name: string): any
	while sheets[name] == "busy" do
		task.wait()
	end
	if sheets[name] == nil and not MeshKit.ok() then
		sheets[name] = false
	elseif sheets[name] == nil then
		sheets[name] = "busy"
		local good, out = pcall(function()
			local b = EncodingService:DecompressBuffer(Net.CarFile:InvokeServer(name), Enum.CompressionAlgorithm.Zstd)
			local w, h, o = buffer.readu16(b, 0), buffer.readu16(b, 2), 6
			local px_ = buffer.create(w * h * 4)
			local r8, r32, w32 = buffer.readu8, buffer.readu32, buffer.writeu32
			local done = 0
			for _ = 1, buffer.readu16(b, 4) do
				local x, y, pw, ph = buffer.readu16(b, o), buffer.readu16(b, o + 2), buffer.readu16(b, o + 4), buffer.readu16(b, o + 6)
				local pal = o + 8
				o = pal + 1024
				for j = 0, ph - 1 do
					local to = ((y + j) * w + x) * 4
					for i = 0, pw - 1 do
						w32(px_, to + i * 4, r32(b, pal + r8(b, o + i) * 4))
					end
					o += pw
					-- a little at a time, so the page keeps moving
					done += pw
					if done > 24000 then
						done = 0
						task.wait()
					end
				end
			end
			local img = AssetService:CreateEditableImage({ Size = Vector2.new(w, h) })
			img:WritePixelsBuffer(Vector2.zero, Vector2.new(w, h), px_)
			return { img = img, content = Content.fromObject(img) }
		end)
		if not good then
			warn("[Full Lock] pictures " .. name .. ": " .. tostring(out))
		end
		sheets[name] = if good then out else false
	end
	return sheets[name] or nil
end
-- One picture out of a sheet: "pic_cars", "pic_rims" or "pic_tracks".
function Ui.pic(name: string, key: string, o): any
	local P = Pics[name]
	local n = (table.find(P.list, key) or 0) - 1
	local i = new("ImageLabel", o)
	i.Name = "Pic"
	if n >= 0 then
		i.ImageRectOffset, i.ImageRectSize = Vector2.new(n % P.cols * P.w, n // P.cols * P.h), Vector2.new(P.w, P.h)
		task.spawn(function()
			local s = sheet(name)
			if s then
				i.ImageContent = s.content
			end
		end)
	end
	return i
end
function Ui.rim(style: string, id: string, o): any
	return Ui.pic("pic_rims", if style == "stock" then id else style:sub(3), o)
end

-- ---------- buttons ----------
-- Hover, sound and click for anything that can be pressed.
function Ui.press(b, fn, o)
	o = o or {}
	b.AutoButtonColor = false
	if b:IsA("TextButton") and not o.text then
		b.Text = ""
	end
	if o.over then
		local base = b.BackgroundColor3
		b.MouseEnter:Connect(function()
			b.BackgroundColor3 = o.over
		end)
		b.MouseLeave:Connect(function()
			b.BackgroundColor3 = base
		end)
	end
	b.Activated:Connect(function()
		if o.snd ~= "none" then
			Snd.ui(o.snd or "tap")
		end
		fn()
	end)
	return b
end
-- o: { kind = "red" | "line" | "go", icon, off, w, h, ts, grow, snd, sub }
function Ui.btn(text: string, fn, o): any
	o = o or {}
	local kind = o.kind
	local ink = if o.off then C.off elseif kind == "red" then C.ink else C.fg
	if kind == "go" then
		-- the round starter button
		local d = o.w or 92
		return Ui.press(new("TextButton", { bg = hex("#dd3714"), size = { 0, d, 0, d }, round = "full", line = hex("#596164"), lw = 2, Name = "Go", Active = not o.off }, {
			new("Frame", { bg = C.white, size = { 0, 7, 0, 7 }, pos = { 0.5, 0, 0.27, 0 }, at = { 0.5, 0.5 }, round = "full" }),
			label(text, { font = "bold", ts = 18, ink = C.white, pos = { 0.5, 0, 0.56, 0 }, at = { 0.5, 0.5 }, auto = "XY" }),
		}), fn, { over = hex("#f4502c"), snd = o.snd or "go" })
	end
	local b = new("TextButton", {
		bg = if kind == "red" and not o.off then C.red elseif kind == "line" then C.pan elseif o.off then C.ctl else C.ctl2, alpha = if kind == "line" then 1 else 0, line = if kind == "line" then C.line else nil,
		size = { if o.full then 1 else 0, o.w or 0, 0, o.h or 44 }, auto = if o.w or o.full then "None" else "X", round = 6, row = 8, ha = "Center", pad = { 0, o.p or 16, 0, o.p or 16 }, grow = o.grow, Active = not o.off, Selectable = not o.off, Name = text,
	}, {
		if o.icon then Ui.icon(o.icon, 19, ink) else false,
		new("Frame", { auto = "XY", col = 0, ha = "Center" }, { label(text, { font = "bold", ts = o.ts or 17, ink = ink }), if o.sub then label(o.sub, { ts = 13, ink = ink }) else false }),
	})
	if o.off then
		b.AutoButtonColor = false
		return b
	end
	return Ui.press(b, fn, { over = if kind == "red" then C.redo elseif kind == "line" then nil else C.over, snd = o.snd })
end
function Ui.iconBtn(name: string, fn, o): any
	o = o or {}
	local b = new("TextButton", { size = { 0, o.w or 44, 0, o.w or 44 }, bg = o.bg or C.pan, alpha = if o.bg then o.alpha or 0 else 1, round = 6, Name = name, z = o.z }, { Ui.icon(name, o.s or 22, if o.off then C.off else o.ink or C.fg, { pos = { 0.5, 0, 0.5, 0 }, at = { 0.5, 0.5 } }) })
	if o.off then
		b.AutoButtonColor, b.Active, b.Selectable = false, false, false
		return b
	end
	return Ui.press(b, fn, { snd = o.snd })
end
-- One choice out of a few. items: { { value, words, icon } }. Returns the bar and a function that moves the mark.
function Ui.seg(items, val, fn, o): (any, (any) -> ())
	o = o or {}
	local h, marks = o.h or 40, {}
	local bar = new("Frame", { bg = C.ctl, alpha = if o.tabs then 1 else 0, size = { 1, 0, 0, h }, round = if o.tabs then nil else 6, row = 0, Name = "Seg" })
	local function pick(v)
		for _, m in marks do
			local on = m.v == v
			m.line.Visible = on
			m.b.BackgroundTransparency = if on and not o.tabs then 0 else 1
			m.t.TextColor3 = if on then C.fg else C.dim
			if m.i then
				Ui.tint(m.i, if on then C.fg else C.dim)
			end
		end
	end
	for n, it in items do
		local t = label(it[2], { font = "semi", ts = o.ts or 16, ink = C.dim })
		local ic = if it[3] then Ui.icon(it[3], 17, C.dim) else false
		local line = new("Frame", { bg = C.red, size = { 1, 0, 0, 3 }, pos = { 0, 0, 1, 0 }, at = { 0, 1 }, Visible = false })
		local b = new("TextButton", { bg = C.ctl2, alpha = 1, size = { 0, 0, 1, 0 }, auto = "X", grow = 1, round = if o.tabs then nil else 6, LayoutOrder = n, Name = tostring(it[2]) }, { new("Frame", { size = { 0, 0, 1, 0 }, auto = "X", pos = { 0.5, 0, 0, 0 }, at = { 0.5, 0 }, row = 6, pad = { 0, 9, 0, 9 } }, { ic, t }), line })
		Ui.press(b, function()
			pick(it[1])
			fn(it[1])
		end)
		b.Parent = bar
		table.insert(marks, { v = it[1], b = b, t = t, i = ic or nil, line = line })
	end
	pick(val)
	return bar, pick
end
function Ui.toggle(text: string, val: boolean, fn, note: string?): any
	local knob = new("Frame", { bg = C.white, size = { 0, 20, 0, 20 }, at = { 0, 0.5 }, round = "full" })
	local track = new("Frame", { bg = C.ctl2, size = { 0, 46, 0, 26 }, round = "full" }, { knob })
	local function draw()
		track.BackgroundColor3 = if val then C.red else C.ctl2
		knob.Position = dim(if val then { 1, -23, 0.5, 0 } else { 0, 3, 0.5, 0 })
	end
	draw()
	return Ui.press(new("TextButton", { size = { 1, 0, 0, 44 }, auto = "Y", row = 12, pad = { 5, 0, 5, 0 }, Name = text }, {
		new("Frame", { size = { 0, 0, 0, 0 }, auto = "Y", grow = 1, col = 1 }, { label(text, { font = "semi", wrapped = true }), if note then label(note, { ts = 13.5, ink = C.dim, wrapped = true }) else false }),
		track,
	}), function()
		val = not val
		draw()
		fn(val)
	end)
end
local drag: any = nil
UserInputService.InputChanged:Connect(function(i)
	if drag and (i.UserInputType == Enum.UserInputType.MouseMovement or i == drag.input) then
		drag.to(i.Position.X)
	end
end)
UserInputService.InputEnded:Connect(function(i)
	if drag and (i == drag.input or i.UserInputType == Enum.UserInputType.MouseButton1) then
		local d = drag
		drag = nil
		d.stop()
	end
end)
-- o: { label, min, max, step, val, fmt, ends, on(v), done(v), paint = colours of the track }
function Ui.slider(o): (any, (number) -> ())
	local a, b, val = o.min or 0, o.max or 1, o.val
	local step = o.step or (b - a) / 100
	local fmt = o.fmt or function(v)
		return tostring(round(v * 100))
	end
	local out = label(fmt(val), { font = "num", ts = 15 })
	local knob = new("Frame", { bg = C.white, size = { 0, 18, 0, 18 }, at = { 0.5, 0.5 }, round = "full", z = 3 })
	local fill = new("Frame", { bg = C.red, size = { 0, 0, 1, 0 }, round = "full", z = 2 })
	local track = new("TextButton", { Text = "", AutoButtonColor = false, size = { 1, 0, 0, 30 }, Name = o.label or "Slider" }, { new("Frame", { bg = if o.paint then C.white else C.ctl2, size = { 1, 0, 0, if o.paint then 10 else 5 }, pos = { 0, 0, 0.5, 0 }, at = { 0, 0.5 }, round = "full" }, { fill, if o.paint then new("UIGradient", { Color = o.paint }) else false }), knob })
	fill.Visible = o.paint == nil
	local function draw()
		local t = clamp((val - a) / (b - a), 0, 1)
		fill.Size, knob.Position, out.Text = UDim2.fromScale(t, 1), UDim2.fromScale(t, 0.5), fmt(val)
	end
	local function set(v: number, tell: boolean)
		v = clamp(a + floor((v - a) / step + 0.5) * step, a, b)
		if v ~= val then
			val = v
			draw()
			if tell and o.on then
				o.on(val)
			end
		end
	end
	draw()
	track.InputBegan:Connect(function(i)
		if i.UserInputType ~= Enum.UserInputType.MouseButton1 and i.UserInputType ~= Enum.UserInputType.Touch then
			local way = if i.KeyCode == Enum.KeyCode.DPadLeft or i.KeyCode == Enum.KeyCode.Left then -1 elseif i.KeyCode == Enum.KeyCode.DPadRight or i.KeyCode == Enum.KeyCode.Right then 1 else 0
			if way ~= 0 then
				set(val + way * max(step, (b - a) / 20), true)
				if o.done then
					o.done(val)
				end
			end
			return
		end
		-- the page must not scroll along while a finger pulls the knob
		local page = track:FindFirstAncestorOfClass("ScrollingFrame")
		if page then
			page.ScrollingEnabled = false
		end
		drag = { input = i, to = function(x: number)
			set(a + (b - a) * (x - track.AbsolutePosition.X) / max(1, track.AbsoluteSize.X), true)
		end, stop = function()
			if page then
				page.ScrollingEnabled = true
			end
			if o.done then
				o.done(val)
			end
		end }
		drag.to(i.Position.X)
	end)
	track.NextSelectionLeft, track.NextSelectionRight = track, track
	return new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 0 }, {
		if o.label then new("Frame", { size = { 1, 0, 0, 20 }, row = 6 }, { label(o.label, { font = "semi", ts = 15.5 }), Ui.gap(), out }) else false,
		track,
		if o.ends then new("Frame", { size = { 1, 0, 0, 15 }, row = 6 }, { label(o.ends[1], { ts = 13, ink = C.dim }), Ui.gap(), label(o.ends[2], { ts = 13, ink = C.dim }) }) else false,
	}), function(v)
		set(v, false)
		draw()
	end
end
-- small: words above the buttons, so two of them fit side by side
function Ui.stepper(text: string, val: number, lo: number, hi: number, fn, small: boolean?): any
	local n = label(tostring(val), { font = "num", ts = 20, size = { 0, 34, 0, 40 }, xa = "Center" })
	local function step(d: number)
		return function()
			val = clamp(val + d, lo, hi)
			n.Text = tostring(val)
			fn(val)
		end
	end
	if small then
		return new("Frame", { size = { 0, 0, 0, 58 }, grow = 1, col = 1 }, { label(text, { font = "semi", ts = 14, ink = C.dim }), new("Frame", { size = { 1, 0, 0, 40 }, row = 0 }, { Ui.iconBtn("minus", step(-1), { w = 38, bg = C.ctl2, s = 15 }), n, Ui.iconBtn("plus", step(1), { w = 38, bg = C.ctl2, s = 15 }) }) })
	end
	return new("Frame", { size = { 1, 0, 0, 42 }, row = 2 }, { label(text, { font = "semi" }), Ui.gap(), Ui.iconBtn("minus", step(-1), { w = 40, bg = C.ctl2, s = 16 }), n, Ui.iconBtn("plus", step(1), { w = 40, bg = C.ctl2, s = 16 }) })
end
local function rainbow(s: number, v: number): ColorSequence
	local L = {}
	for i = 0, 6 do
		L[i + 1] = ColorSequenceKeypoint.new(i / 6, Color3.fromHSV(i / 6 % 1, s, v))
	end
	return ColorSequence.new(L)
end
-- Swatches, and three sliders to mix any other colour. on(hex or false, done); done is false while a slider is still moving.
function Ui.colours(o): any
	local list, cur = o.list or Ui.PAINTS, o.val
	local marks, box = {}, new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 6 })
	local grid = new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", row = 7, wraps = true, va = "Top" })
	grid.Parent = box
	local function mark()
		for _, m in marks do
			m.s.Enabled = m.c == cur or (m.c == "more" and cur and not table.find(list, cur))
		end
	end
	local function add(c, color: Color3, icon: string?, fn)
		local b = new("TextButton", { bg = color, size = { 0, 34, 0, 34 }, round = 6, line = C.white, lw = 2.5 }, { if icon then Ui.icon(icon, 18, C.fg, { pos = { 0.5, 0, 0.5, 0 }, at = { 0.5, 0.5 } }) else false })
		table.insert(marks, { c = c, s = b:FindFirstChildOfClass("UIStroke") })
		Ui.press(b, fn)
		b.LayoutOrder = #marks
		b.Parent = grid
	end
	if o.none then
		add(false, C.ctl2, "x", function()
			cur = false
			mark()
			o.on(false, true)
		end)
	end
	for _, c in list do
		add(c, hex(c), nil, function()
			cur = c
			mark()
			o.on(c, true)
		end)
	end
	local mix = nil
	add("more", C.ctl2, "plus", function()
		if mix then
			mix:Destroy()
			mix = nil
			return
		end
		local h, s, v = hex(if type(cur) == "string" then cur else "#ff4b27"):ToHSV()
		local function tell(done: boolean)
			cur = "#" .. Color3.fromHSV(min(h, 0.999), s, v):ToHex()
			mark()
			o.on(cur, done)
		end
		local function one(t: string, val: number, paint, fn)
			return (Ui.slider({ label = t, val = val, paint = paint, on = function(x)
				fn(x)
				tell(false)
			end, done = function()
				tell(true)
			end }))
		end
		mix = new("Frame", { size = { 1, 0, 0, 0 }, auto = "Y", col = 2, LayoutOrder = 9 }, {
			one("Hue", h, rainbow(1, 1), function(x)
				h = x
			end),
			one("Strength", s, ColorSequence.new(C.white, Color3.fromHSV(h, 1, 1)), function(x)
				s = x
			end),
			one("Light", v, ColorSequence.new(C.black, C.white), function(x)
				v = x
			end),
		})
		mix.Parent = box
	end)
	mark()
	return box
end

-- ---------- lists and signs ----------
function Ui.scroll(o, kids): any
	o.size = o.size or { 1, 0, 1, 0 }
	local s = new("ScrollingFrame", o, kids)
	s.CanvasSize, s.AutomaticCanvasSize, s.ScrollingDirection = UDim2.new(), Enum.AutomaticSize.Y, Enum.ScrollingDirection.Y
	s.ScrollBarThickness, s.ScrollBarImageColor3, s.ScrollBarImageTransparency, s.VerticalScrollBarInset = px(4), C.dim, 0.4, Enum.ScrollBarInset.ScrollBar
	return s
end
function Ui.badge(r: number, o): any
	local k = Physics.klass(r)
	o = o or {}
	o.bg, o.size, o.round, o.row = C.ctl, { 0, 0, 0, 25 }, 4, 0
	o.auto, o.clip = "X", true
	return new("Frame", o, { label(k, { font = "num", ts = 15, bg = Ui.KLASS[k], ink = C.white, size = { 0, 24, 1, 0 }, xa = "Center", auto = "None", round = 4 }), label(tostring(r), { font = "num", ts = 15, size = { 0, 0, 1, 0 }, auto = "X", pad = { 0, 8, 0, 7 } }) })
end
function Ui.stars(n: number, of: number?, size: number?, o): any
	o = o or {}
	o.auto, o.row = "XY", 2
	local L = {}
	for i = 1, of or 3 do
		L[i] = Ui.icon("star", size or 15, if i <= n then C.amb else C.line)
	end
	return new("Frame", o, L)
end
function Ui.heading(def, o): any
	local big = if o then o.big else nil
	return new("Frame", { auto = "XY", col = 0 }, { label(def.make, { ts = 14, ink = C.dim }), label(def.name, { font = "bold", ts = if big then 25 else 21 }) })
end
function Ui.money(n: number, size: number?): any
	return label(Util.money(n), { font = "num", ts = size or 18, ink = C.amb })
end
-- What a car can do. was: the set-up before a change, to show what got better.
function Ui.bars(def, setup, was, unit: string, o): any
	local s, b = Physics.stats(def, setup), if was then Physics.stats(def, was) else nil
	local mph, tight = unit == "mph", Ui.W < 780
	local function speed(v: number): string
		return if mph then round(v * 0.6214) .. " mph" else round(v) .. " km/h"
	end
	local function row(t: string, v: number, top: number, words: string, old: number?, up: number?)
		local d = if old then (v - old) * (up or 1) else 0
		local k = clamp((if (up or 1) > 0 then v else top - v) / top, 0.03, 1)
		return new("Frame", { size = { 0, 0, 0, 19 }, row = if tight then 4 else 8 }, {
			label(t, { ts = if tight then 13 else 14, ink = C.dim, size = { 0, if tight then 57 else 66, 1, 0 } }),
			new("Frame", { bg = C.ctl2, size = { 0, 10, 0, 5 }, grow = 1, round = "full" }, { new("Frame", { bg = C.fg, size = { k, 0, 1, 0 }, round = "full" }) }),
			label(words, { font = "semi", ts = if tight then 13 else 14, size = { 0, if tight then 56 else 74, 1, 0 }, xa = "Right", ink = if math.abs(d) < 1e-3 then C.fg elseif d > 0 then C.ok else C.bad }),
		})
	end
	o = o or {}
	o.auto, o.grid = "Y", { { 0.5, -10 }, 19, 16, 3 }
	o.size = o.size or { 1, 0, 0, 0 }
	return new("Frame", o, {
		row("Power", s.power, 1500, round(s.power) .. " hp", b and b.power), row("Weight", s.weight, 2600, Util.fmt(s.weight) .. " kg", b and b.weight, -1),
		row(if mph then "0–60" else "0–100", s.zero, 10.5, string.format("%.1f s", if mph then s.zero * 0.955 else s.zero), b and b.zero, -1), row("Top speed", s.top, 440, speed(s.top), b and b.top),
		row("Grip", s.grip - 0.6, 0.95, string.format("%.2f g", s.grip), b and b.grip - 0.6), row("Drift", s.drift, 100, tostring(round(s.drift)), b and b.drift),
	})
end

-- ---------- layers ----------
local gui, back, top, toasts = nil, nil, nil, nil
local function layer(name: string, order: number, insets: string): any
	local g: any = Instance.new("ScreenGui")
	g.Name, g.DisplayOrder, g.ResetOnSpawn, g.ZIndexBehavior, g.ScreenInsets = name, order, false, Enum.ZIndexBehavior.Sibling, Enum.ScreenInsets[insets]
	g.Parent = Players.LocalPlayer:WaitForChild("PlayerGui")
	return g
end
function Ui.start()
	back, gui, top = layer("FullLockBack", 4, "None"), layer("FullLock", 5, "DeviceSafeInsets"), layer("FullLockTop", 9, "DeviceSafeInsets")
	toasts = new("Frame", { size = { 0, 420, 0, 200 }, pos = { 0.5, 0, 1, -14 }, at = { 0.5, 1 }, col = 6, ha = "Center", va = "Bottom" })
	toasts.Parent = top
	Ui.gui, Ui.top = gui, top
end
Ui.layer = layer
-- Room at the top left that Roblox keeps for its own buttons.
function Ui.lead(): number
	local good, r = pcall(function()
		return GuiService.TopbarInset
	end)
	return if good and r and gui then max(0, r.Min.X - gui.AbsolutePosition.X) / Ui.k else 0
end
-- Shows a page. solid: a dark ground hides the garage behind it.
function Ui.show(page, solid: boolean?)
	gui:ClearAllChildren()
	back:ClearAllChildren()
	if solid then
		new("Frame", { bg = C.bg, size = { 1, 0, 1, 0 } }).Parent = back
	end
	if page then
		page.Parent = gui
		if UserInputService.GamepadEnabled and UserInputService:GetLastInputType().Name:sub(1, 7) == "Gamepad" then
			task.defer(function()
				for _, b in page:GetDescendants() do
					if b:IsA("GuiButton") and b.Selectable and b.Name ~= "back" then
						GuiService.SelectedObject = b
						break
					end
				end
			end)
		end
	end
end
function Ui.shade(from: Color3?, o)
	local f = new("Frame", o)
	f.BackgroundColor3, f.BackgroundTransparency = from or C.bg, 0
	f.Parent = back
	return f
end
local TONE = { good = "ok", bad = "bad", gold = "amb" }
function Ui.toast(text: string, kind: string?)
	local f = new("Frame", { bg = C.ctl, auto = "XY", round = 6, pad = { 9, 16, 10, 16 }, line = C.line, LayoutOrder = floor(os.clock() * 100) }, { label(text, { font = "semi", ts = 16, ink = if kind then C[TONE[kind]] else C.fg }) })
	f.Parent = toasts
	local L = {}
	for _, c in toasts:GetChildren() do
		if c:IsA("GuiObject") then
			table.insert(L, c)
		end
	end
	if #L > 3 then
		table.sort(L, function(a, b)
			return a.LayoutOrder < b.LayoutOrder
		end)
		L[1]:Destroy()
	end
	task.delay(2.8, function()
		f:Destroy()
	end)
end
-- Asks something and waits. Returns true for yes, false for no. o: { title, text, body, yes, no = false for only one button }
function Ui.ask(o): boolean
	local co, done = coroutine.running(), false
	local shade
	local function stop(v: boolean)
		if not done then
			done = true
			shade:Destroy()
			task.spawn(co, v)
		end
	end
	shade = new("TextButton", { Text = "", AutoButtonColor = false, bg = C.black, alpha = 0.45, size = { 1, 400, 1, 400 }, pos = { 0.5, 0, 0.5, 0 }, at = { 0.5, 0.5 }, z = 20, Selectable = false, Name = "Ask" }, {
		new("Frame", { bg = C.pan, size = { 0, o.w or 380, 0, 0 }, auto = "Y", pos = { 0.5, 0, 0.5, 0 }, at = { 0.5, 0.5 }, round = 8, line = C.line, pad = { 18, 20, 18, 20 }, col = 12, Active = true }, {
			label(o.title, { font = "bold", ts = 22, wrapped = true }),
			if o.text then label(o.text, { ts = 16, ink = C.dim, wrapped = true }) else false,
			o.body or false,
			new("Frame", { size = { 1, 0, 0, 46 }, row = 8 }, {
				if o.no ~= false then Ui.btn(o.no or "Cancel", function()
					stop(false)
				end, { kind = "line", grow = 1, snd = "back" }) else false,
				Ui.btn(o.yes or "OK", function()
					stop(true)
				end, { kind = "red", grow = 1 }),
			}),
		}),
	})
	shade.Parent = top
	return coroutine.yield()
end
function Ui.asking(): boolean
	return top:FindFirstChild("Ask") ~= nil
end
function Ui.fadeIn(f, prop: string, from: number, to: number, t: number)
	f[prop] = from
	TweenService:Create(f, TweenInfo.new(t), { [prop] = to }):Play()
end

return Ui
