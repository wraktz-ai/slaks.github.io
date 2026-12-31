local process = require("@lune/process")
local F = require("./fake")
F.install(process.args[1])
F.join(F.me, 1)
local S = F.server
print("installed", #F.shared:GetChildren(), #F.client:GetChildren(), "errors", #F.errors)
