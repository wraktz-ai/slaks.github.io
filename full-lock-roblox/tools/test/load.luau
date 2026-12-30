-- Runs the game's modules outside Roblox: `require(script.Parent.X)` finds the file next to it.
local fs = require("@lune/fs")
local luau = require("@lune/luau")
local roblox = require("@lune/roblox")

local Load = {}
local cache = {}

-- Reads a folder into a tree of nodes that answer .Parent, .Name and .<child>.
local function node(path: string, name: string, parent: any)
	local n = { Name = name, Parent = parent, __path = path }
	local dir = if fs.isDir(path) then path else nil
	if dir then
		for _, f in fs.readDir(dir) do
			local base = f:gsub("%.server%.luau$", ""):gsub("%.client%.luau$", ""):gsub("%.luau$", "")
			if base == "init" then
				n.__src = fs.readFile(dir .. "/" .. f)
			else
				n[base] = node(dir .. "/" .. f, base, n)
			end
		end
	elseif path:find("%.luau$") then
		n.__src = fs.readFile(path)
	end
	return n
end

function Load.root(path: string)
	return node(path, "root", nil)
end
function Load.require(n: any): any
	local p = n.__path
	if cache[p] == nil then
		local env = { script = n, require = Load.require, Vector3 = roblox.Vector3, Vector2 = roblox.Vector2, CFrame = roblox.CFrame, Color3 = roblox.Color3, Enum = roblox.Enum }
		local f = luau.load(luau.compile(n.__src, { optimizationLevel = 2 }), { debugName = p, environment = env, injectGlobals = true, codegenEnabled = true })
		cache[p] = f()
	end
	return cache[p]
end

return Load
