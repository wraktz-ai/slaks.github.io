# WinTerm — Windows Terminal-style shell for iPhone

A Windows Terminal look-alike that runs in Safari on iPhone (built for iPhone 14 / iOS 26). It has tabs, a PowerShell profile and a Command Prompt profile, color schemes, and an extra-keys bar above the keyboard.

**Install:** open the GitHub Pages URL in Safari, then tap Share ▸ **Add to Home Screen**. It runs full-screen and works offline.

## Features
- Tabs (+ new tab, ⌄ menu for profiles/settings), PowerShell and Command Prompt prompts and error styles
- Virtual `C:` drive saved on the device: `dir/ls`, `cd`, `type/cat`, `mkdir`, `New-Item`, `del/rm -r`, `copy`, `move`, `ren`, `tree`
- `notepad <file>` built-in editor; `.bat`/`.ps1` scripts on the virtual drive can be run
- Pipes (`| findstr`, `| sort`, `| select -First N`, `| measure`, `| Out-File`), redirects (`>`, `>>`), `;` / `&&` chaining
- Variables: `$x = 2+2`, `$env:USERNAME`, `set X=1`, `%X%`
- `ping` (HTTPS timing), `curl`/`iwr` (CORS permitting), `systeminfo`, `winfetch`, `Get-Process`, `ipconfig` (simulated)
- `theme`, `color 0A`, `font 14`, `title`, `history`, Tab completion, ↑/↓ history, Ctrl+C

It is a simulation: iOS does not allow real Windows or native shells, so everything runs in the browser sandbox.

---

# Full Lock — drift, touge and drag racing game

A 3D drift and racing game for phones, computers and VR headsets, in [`full-lock/`](full-lock/). Open `full-lock/` on the site and add it to the Home Screen to play full-screen and offline.

- 45 cars, from light coupes to supercars, limousines and classics, and 15 motorcycles, all with invented makes and models, with leaning, wheelies, stoppies and flips
- Free roam in an open world: downtown, an expressway, a mountain pass, the coast, farmland and an old airfield. Traffic, police, time of day and weather can each be switched. Speed traps, drift zones, jumps, street races and 24 hidden dolls to find
- VR for cars and motorcycles, with hands on the wheel or the bars
- 7 circuits and a drag strip, a 32-event career with boss races, a 10-race drag ladder, 13 motorcycle events, and Quick Race: race, drift, tandem, time attack, stunts, drag and free run
- Car meets online with up to 8 players, and races against each other
- Livery editor: designs, stickers, text, numbers, shapes, sponsor decals, your own pictures and share codes
- Engine, turbo, tyre, suspension, diff and steering-angle upgrades, engine swaps, body kits, wheels, stance and tuning
- Touch arrows, slider, wheel or tilt, with buttons you can move and resize; keyboard and gamepad work too
- Music, recorded engines and photographed surfaces from free sources, listed in [`full-lock/CREDITS.md`](full-lock/CREDITS.md)

There is no build step. After changing any file in `full-lock/`, run `node full-lock/tools/stamp.mjs` so installed copies pick up the new version.

---

# Claudey — an eight-second 3D cartoon

A little clay-orange character pops out of a cloud, waves and says "Hi! My name is Claudey! I was made by Claude AI!" It is in [`claudey/`](claudey/): open `claudey/` on the site to watch it, or use `claudey/claudey.mp4` directly.

- Voice: ElevenLabs, model `eleven_v4`, library voice "Teddy Twinkle - Cute Cartoon Boy". Keep "elevenlabs.io" in the title wherever this is published; non-commercial use only
- Picture, sound effects and music: made entirely with code in [`claudey/studio/`](claudey/studio/). Run `claudey/studio/make.sh` to render it again
- Lettering: Fredoka, under the SIL Open Font License (`claudey/studio/assets/fredoka-OFL.txt`)
