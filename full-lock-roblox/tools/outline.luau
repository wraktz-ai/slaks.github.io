-- Works out the outline and the length of every course once, so the menus need not build a course to draw it.
-- Run: lune run tools/outline.luau <root of the project>
local process, fs = require("@lune/process"), require("@lune/fs")
local F = require("./test/fake")
F.install(process.args[1])
F.join(F.me, 1)
local out = { "--!strict\n-- The courses seen from above, as x, y pairs in shares of a square, and their lengths in metres. Made by tools/outline.luau.\nreturn {" }
F.as("server", function()
	F.require(F.shared.Net)
end)
F.as("client", function()
	local Track = F.require(F.shared.Track)
	local Ui = F.require(F.client.Ui)
	for _, def in Track.list do
		local t = Track.new(def)
		local x0, x1, z0, z1 = 1e9, -1e9, 1e9, -1e9
		for i = 0, t.n - 1 do
			local x, z = t:val("X", i), t:val("Z", i)
			x0, x1, z0, z1 = math.min(x0, x), math.max(x1, x), math.min(z0, z), math.max(z1, z)
		end
		local k, L, n = 88 / math.max(x1 - x0, z1 - z0), {}, 48
		local function at(i: number): (number, number)
			return (50 + ((x0 + x1) / 2 - t:val("X", i % t.n)) * k) / 100, (50 + ((z0 + z1) / 2 - t:val("Z", i % t.n)) * k) / 100
		end
		-- Roblox warns above 50 points a line, so they are spent where the road bends
		local sum = { [0] = 0 }
		for i = 0, t.n - 1 do
			local ax, ay = at(i - 3)
			local bx, by = at(i)
			local cx, cy = at(i + 3)
			local turn = math.abs((math.atan2(cx - bx, cy - by) - math.atan2(bx - ax, by - ay) + math.pi) % (2 * math.pi) - math.pi)
			sum[i + 1] = sum[i] + 1 / t.n + turn / 6 / 9
		end
		local P, i = {}, 0
		for j = 0, n - 1 do
			while sum[i] < sum[t.n] * j / n do
				i += 1
			end
			local x, y = at(i)
			table.insert(P, tonumber(string.format("%.4f", x)) :: number)
			table.insert(P, tonumber(string.format("%.4f", y)) :: number)
			table.insert(L, string.format("%.4f, %.4f", x, y))
		end
		-- how far the drawn line strays from the road, in hundredths of the picture
		local worst = 0
		for j, a in Ui.curve(P, true) do
			local b = Ui.curve(P, true)[j % n + 1]
			for q = 0, 1, 0.1 do
				local function mix(axis: string): number
					local p0, p3 = (a.Position :: any)[axis].Scale, (b.Position :: any)[axis].Scale
					local p1, p2 = p0 + (a.RightTangent :: any)[axis].Scale, p3 + (b.LeftTangent :: any)[axis].Scale
					return (1 - q) ^ 3 * p0 + 3 * (1 - q) ^ 2 * q * p1 + 3 * (1 - q) * q * q * p2 + q ^ 3 * p3
				end
				local x, y, near = mix("X"), mix("Y"), 1e9
				for m = 0, t.n - 1 do
					local mx, my = at(m)
					near = math.min(near, math.sqrt((mx - x) ^ 2 + (my - y) ^ 2))
				end
				worst = math.max(worst, near)
			end
		end
		print(string.format("%s: %d points, strays %.2f hundredths", def.id, #P / 2, worst * 100))
		table.insert(out, string.format("\t%s = { len = %.1f, open = false, p = { %s } },", def.id, t.len, table.concat(L, ", ")))
	end
	table.insert(out, "\tstrip = { len = 402.3, open = true, p = { 0.38, 0.97, 0.38, 0.03, 0.62, 0.03, 0.62, 0.97 } },\n} :: { [string]: any }\n")
end)
for _ = 1, 600 do
	if #out < 9 and #F.errors == 0 then
		F.step(1)
	end
end
for i, e in F.errors do print("ERROR", e:sub(1, 500)) end
if #out < 9 then
	print("nothing written")
	process.exit(1)
end
fs.writeFile(process.args[1] .. "/src/shared/Data/Outlines.luau", table.concat(out, "\n"))
print("written")
