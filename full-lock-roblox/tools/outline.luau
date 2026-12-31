-- Works out the outline and the length of every course once, so the menus need not build a course to draw it.
-- Run: lune run tools/outline.luau <root of the project>
local process, fs = require("@lune/process"), require("@lune/fs")
local F = require("./test/fake")
F.install(process.args[1])
F.join(F.me, 1)
local out = { "--!strict\n-- The courses seen from above, as x, y pairs in shares of a square, and their lengths in metres. Made by tools/outline.luau.\nreturn {" }
F.as("client", function()
	local Track = F.require(F.shared.Track)
	for _, def in Track.list do
		local t = Track.new(def)
		local x0, x1, z0, z1 = 1e9, -1e9, 1e9, -1e9
		for i = 0, t.n - 1 do
			local x, z = t:val("X", i), t:val("Z", i)
			x0, x1, z0, z1 = math.min(x0, x), math.max(x1, x), math.min(z0, z), math.max(z1, z)
		end
		local k, L, n = 88 / math.max(x1 - x0, z1 - z0), {}, 110
		for j = 0, n - 1 do
			local i = math.floor(j / n * t.n)
			table.insert(L, string.format("%.3f, %.3f", (50 + ((x0 + x1) / 2 - t:val("X", i)) * k) / 100, (50 + ((z0 + z1) / 2 - t:val("Z", i)) * k) / 100))
		end
		table.insert(out, string.format("\t%s = { len = %.1f, open = false, p = { %s } },", def.id, t.len, table.concat(L, ", ")))
	end
	table.insert(out, "\tstrip = { len = 402.3, open = true, p = { 0.38, 0.97, 0.38, 0.03, 0.62, 0.03, 0.62, 0.97 } },\n} :: { [string]: any }\n")
end)
for i, e in F.errors do print("ERROR", e:sub(1, 500)) end
fs.writeFile(process.args[1] .. "/src/shared/Data/Outlines.luau", table.concat(out, "\n"))
print("written", #out - 2)
