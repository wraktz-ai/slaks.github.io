# Cory vs. The Dragon

A turn-based RPG boss fight with bullet-hell dodging. Open `index.html` (works from disk or GitHub Pages at `/cory-vs-dragon/`).

**Mouse:** hover and click menus, drag to steer the soul, right click for back / slow. **F** toggles fullscreen.

**Keys:** arrows / WASD move · Z / Enter confirm · X back · Shift slow · P / Esc pause. Touch: tap menus, use the on-screen joystick or drag to steer. Gamepad: stick or D-pad, A confirm, B back, bumpers slow, Start pause.

On death you can Continue (same phase, full HP and items); continued runs do not set best scores.

## Swapping things
- **Cory:** set `CORY_IMAGE` in `js/art.js` to a transparent PNG (20:30 ratio), or edit the `CORY` pixel map.
- **Boss music:** replace `js/music.js` (base64 audio plus BPM and loop points).

## Code
`core.js` canvas, font, input · `audio.js` music and synthesized SFX · `art.js` pixel art and arena · `attacks.js` bullet-hell engine · `cinema.js` the two ending cinematics (WebGL: baked textures, volumetric fire and dust, bloom and light shafts) · `game.js` states, turns, UI.

The boss theme was supplied by the project owner. All other art and sound is generated in code.

## Endings
Survive the final attack, then **SPARE** (MERCY at 100%) for The Sunrise, or **FIGHT** for The Ash. X skips; the results screen can replay it.
