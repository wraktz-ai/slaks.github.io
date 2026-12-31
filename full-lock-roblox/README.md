# Full Lock for Roblox

The browser game as a Roblox experience: 45 cars, 7 courses and a drag strip, a career of 42 events, tuning, paint, car meets and races with everybody on the server.

## Try it

1. Install [Roblox Studio](https://create.roblox.com) on a Windows PC or a Mac.
2. Download `FullLock.rbxl` from this folder and open it (File > Open from File).
3. Press Play.

## Put it on Roblox

1. In Studio: File > Publish to Roblox. Pick a name.
2. Switch on the permission for meshes and pictures: on the [Creator Dashboard](https://create.roblox.com/dashboard/creations) open the game, then Configure > Settings > **Enable Mesh / Image APIs**. In Studio it is called **Allow Mesh / Image APIs** and sits under Experience Settings > Security. The cars, roads and menu pictures are built while the game runs, and Roblox wants this switched on for that. Without it the game still works, but with plain block cars. Roblox may ask you to verify your age first.
3. Saving always works in the published game. To try it in Studio as well, switch on **Enable Studio Access to API Services** under Experience Settings > Security.
4. Choose who may play under Permissions.

Up to 30 players per server is a good size (Creator Dashboard > Places > Access).

## Controls

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Steer | A D or arrows | left stick | arrows, slider or tilt |
| Gas, brake | W S or arrows | triggers | pedals |
| Handbrake | Space | A | button |
| Nitro | Shift | X | button |
| Gears (when manual) | E Q | bumpers | + and − |
| Camera, reset, pause | C R P | Y, B, down | buttons at the top right |

## What is where

- `src/shared`: driving, courses, computer drivers, scoring, career, prices. The same sums as the web game, checked against it number by number.
- `src/client`: everything on the player's device. Each device builds the course and the cars itself and drives its own car.
- `src/server`: saves, shop, pay, best lists, and passing on who is where. Money and cars only ever change here.
- `data/cars`: the packed car models and menu pictures. Players download a car the first time they meet it.
- `tools`: brings changes from the web game over (`data.mjs`, `credits.mjs`, `icons.mjs`, `pack/`, `chunk.mjs`) and tests the game without Studio (`test/`).

Build the place file: `rojo build -o FullLock.rbxl`

Play every page and mode in the stand-in engine: `RBX=<folder with tools and API dump> lune run tools/test/play.luau . out menus,shop,race,drift,tandem,time,drag,free,meet,saves 844x390 touch`

## Not in this version

The bay with traffic, motorcycles, the crash lab and crash damage are only in the web game so far.

## Credits

The car models come from people who share them under CC BY 4.0. Their names are in the game under Settings > Credits and in `src/shared/Data/Credits.luau`; please leave them there. Sounds and music are from the Roblox Creator Store. Every maker and model name is made up.
