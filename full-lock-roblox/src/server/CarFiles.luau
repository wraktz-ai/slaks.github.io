--!nonstrict
-- Hands out the packed car models. They sit in ServerStorage as text, so nobody has to download a car they never meet.
local EncodingService = game:GetService("EncodingService")
local ServerStorage = game:GetService("ServerStorage")

local CarFiles = {}
local cache: { [string]: buffer } = {}

function CarFiles.get(name: string): buffer?
	if type(name) ~= "string" or #name > 40 then
		return nil
	end
	if not cache[name] then
		local store = ServerStorage:FindFirstChild("CarData")
		local f = store and store:FindFirstChild(name)
		if not f then
			return nil
		end
		local text, i = {}, 1
		while true do
			local v = f:FindFirstChild(tostring(i)) :: StringValue?
			if not v then
				break
			end
			text[i] = v.Value
			i += 1
		end
		cache[name] = EncodingService:Base64Decode(buffer.fromstring(table.concat(text)))
	end
	return cache[name]
end

return CarFiles
