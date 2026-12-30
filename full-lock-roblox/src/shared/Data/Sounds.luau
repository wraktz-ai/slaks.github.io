--!strict
-- Every sound in the game, by its number in the Creator Store. All of them are free to use in any Roblox game:
-- recordings by Pro Sound Effects, music by APM Music, interface sounds by Roblox.
-- To use your own: upload it, then put its number here. a and b are the loop's start and end in seconds, base the engine speed it was recorded at.
return {
	-- loops of real engines, low and high
	ENGINE = {
		jaguar = { id = 9112952432, a = 18.2933, b = 21.4966, base = 830, vol = 0.45 }, -- 1965 Jaguar E-Type, straight six
		charger = { id = 9113023823, a = 5.6094, b = 6.9674, base = 840, vol = 1.9 }, -- 2007 Dodge Charger, V8
		ferrari = { id = 9125556863, a = 28.0127, b = 29.9192, base = 930, vol = 0.65 }, -- Ferrari 308, flat-plane V8
		porsche = { id = 9117850179, a = 8.8094, b = 9.9124, base = 1600, vol = 1.6 }, -- Porsche 928 pulling
		porsche2 = { id = 9117850186, a = 1.1883, b = 3.5594, base = 2300, vol = 2.1 }, -- Porsche 928, faster
	},
	-- which two an engine speaks with: { low, high, pitch, low / mid / high tone in dB, roughness }
	VOICE = {
		["4AGE"] = { "jaguar", "porsche2", 1.12, -4, 2, 3, 0.1 },
		SR20 = { "jaguar", "porsche2", 1, 0, 1, 1, 0.16 },
		["13B"] = { "ferrari", "porsche2", 1.18, -6, 3, 5, 0.4 },
		S54 = { "jaguar", "porsche2", 1.06, -2, 2, 2, 0.08 },
		["2JZ"] = { "jaguar", "porsche", 1.05, 2, 1, 0, 0.12 },
		RB26 = { "jaguar", "porsche", 1.12, 0, 2, 1, 0.16 },
		COYOTE = { "charger", "porsche", 0.98, 4, 0, -1, 0.14 },
		HEMI = { "charger", "porsche", 0.86, 6, 0, -2, 0.28 },
		FLAT6 = { "ferrari", "porsche2", 1, 0, 2, 2, 0.12 },
		LT2 = { "charger", "porsche", 0.95, 5, 0, -1, 0.18 },
		V10 = { "ferrari", "porsche2", 1.22, -2, 2, 4, 0.12 },
		V12 = { "ferrari", "porsche2", 1.32, -3, 2, 4, 0.06 },
		F120 = { "ferrari", "porsche2", 1.1, 0, 2, 2, 0.14 },
		M840 = { "ferrari", "porsche2", 1.04, 1, 1, 2, 0.12 },
		W16 = { "charger", "porsche2", 0.9, 4, 1, 0, 0.1 },
	} :: { [string]: { any } },
	SKID = { id = 9120399191, a = 1.9262, b = 3.6494, vol = 3.4 },
	GRAVEL = { id = 9126157444, a = 4.248, b = 7.1626, vol = 1 },
	WIND = { id = 9112795751, a = 36.0701, b = 38.5284, vol = 0.9 },
	CROWD = { id = 9119562817, a = 0, b = 0, vol = 0.8 },
	CRASH = { 9116546593, 9116546326, 9116546325 },
	BOV = { id = 9116495977, vol = 7 },
	HORN = { id = 9120382656, vol = 1.4 },
	SHIFT = { id = 9116498253, vol = 1.6 },
	UI = {
		tap = { 15675032796, 0.5 },
		go = { 15675059323, 0.6 },
		back = { 15675032796, 0.4 },
		buy = { 10066947742, 0.7 },
		fit = { 9113728049, 2.4 },
		bad = { 17208361335, 0.5 },
		good = { 17208396156, 0.7 },
		count = { 9117060349, 1 },
		green = { 9117060368, 1.2 },
	} :: { [string]: { number } },
	MENU = { { 95012971325885, "Akiba Vibe" }, { 82236715896825, "Nighttime Highway Drive" }, { 86828882144713, "Neons Around The Park" }, { 79976245459216, "Harbor Run" } },
	DRIVE = { { 14145627857, "Catch My Drift" }, { 14145618642, "High Speed Lane" }, { 1837015677, "Tokyo Drift" }, { 14145624650, "Phonktastik" }, { 9044545570, "Night Run" }, { 14145625743, "Phonk't Out" }, { 1840082996, "Eurobeat" }, { 14145621445, "Raven's Theme" }, { 1842597087, "Overcharged" } },
}
