# tools/test: visual test harness (`shot.mjs`)

Boots the real game (`index.html`, never changed on disk) in headless Chromium, gets past the "Coming soon"
gate and the first-visit tutorial, and saves PNG screenshots of the home screen, a race, a clean fly-over of a
track, or one hero alone. Runs take about 3-12 s. Node 22 + Playwright (global install is found too).

```
node tools/test/shot.mjs <home|race|fly|hero|list|eval> [flags] --out <dir>
```

## Modes and examples (all tested)

| mode | what it shoots | file names |
|---|---|---|
| `home` | home screen with a hero in the 3D preview, optional move | `home_<hero>_<move or idle>_t<sec>_full.png` and `_crop.png` per frame |
| `race` | a real solo 1-lap race, player placed at chosen distances | `race_<track>_<hero>_d<metres>.png` |
| `fly` | track only (no runners, no UI) from chase / side / top / wide cameras | `fly_<track>_<view>_d<metres>.png` |
| `hero` | one hero in an empty grey studio, exact clip time, body or close-up | `hero_<hero>_<clip>_<view>_t<sec>.png` |
| `list` | JSON of heroes, HERO_OUT, HERO3D, HOME moves, tracks, clips | none |
| `eval` | runs a JS expression inside the game's closure, prints the result | none |

```bash
node tools/test/shot.mjs home --hero warrior --move h_combo --frames 0.2,0.8,1.5 --stats --sheet --out DIR
node tools/test/shot.mjs home --hero queen --move h_strut --frames 0.5,1.2 --out DIR        # hero not in HERO_OUT: switched on in the page only
node tools/test/shot.mjs race --track haiti --hero warrior --at 20,300,700 --lane 2 --stats --sheet --out DIR
node tools/test/shot.mjs fly  --track haiti --at 0,150,300 --view chase,side,wide,top --stats --sheet --out DIR
node tools/test/shot.mjs fly  --track stadium --at 100 --view side --left --no-cut --no-course --no-fog --out DIR
node tools/test/shot.mjs hero --hero warrior --clip h_combo --frames 0.4,1.0 --view face,hands,34 --variant home --sheet --out DIR
node tools/test/shot.mjs hero --hero warrior --clip run --frames 0.2 --variant race --model /path/new_warrior.glb --out DIR
node tools/test/shot.mjs list --out DIR
node tools/test/shot.mjs eval --code "({th:TH.id,track:TRACK,lap:LAP_LEN})" --out DIR
```

## Flags

Common to every mode:
- `--out <dir>` (default `tools/test/out`), `--w 430 --h 900` picture size in CSS px (`--vw/--vh` also work; hero
  mode defaults to 720x720), `--dpr 1`. **In fly mode `--h` is the camera height in metres** (values > 150 are refused): use `--vh`.
- `--stats`: adds `stats.frame` (median ms of 8 frames, software GL: compare runs with each other only) and
  `stats.renderer` (`renderer.info`: calls, triangles, geometries, textures, programs). Every shot always records
  its own `renderer` info (race, fly, hero) and PNG brightness stats.
- `--sheet` (+ `--cols N`, `--cell 300`): one contact sheet `<mode>_sheet_<hero_track_clip>.png` of all shots of the run.
- `--seed 1`: seeds `Math.random` (mulberry32) before any game script runs, so procedural scenery and the course are
  repeatable. `--seed 0` keeps the real random.
- `--fps 30` simulation step, `--timeout 60000` per wait (whole run is capped at max(60 s, 5 x timeout)).
- `--strict` (console errors and files missing from the repo become errors, exit 1), `--verbose`.
- `--offline` (no Google Fonts fetch), `--desktop` (no phone emulation), `--gpu` (hardware GL instead of SwiftShader),
  `--country HTI` (saved flag; home and race), `--new-player` (no saved stats), `--query "studio=1"` (URL query).
- `--map <url path>=<local file>` (repeatable): answers requests for that path with another file. Matched on the
  path only, so `--map models/anims.json=/tmp/a.json` also catches `models/anims.json?v=6`.
- `--code "<js>"` in any mode: run after the shots inside the game scope, result in `stats.eval`.
- `--rig`: give a hero with no HERO3D entry `{url:'models/<hero>.glb',rig:true}` (page only).

Per mode:
- home: `--hero warrior --move <clip> --frames 0.2,0.8,1.5` (default `0.5` without a move) `--rot <rad>` (fixed
  turn; without it the preview sways as in the game) `--crop hero|preview` `--track <id>` (saved track) `--model`.
  A move not in `HOME.<hero>.moves` still plays, with a note that players never see it.
- race: `--track haiti --hero warrior --at 20,300,700 --lane 1..4 (2) --bots 0..7 (5) --warm 0.8 --model`.
- fly: `--track haiti --at 0,150,300 --view chase,side,top,wide --h --back --dist --fov 62 --left --no-cut
  --no-course --course <seed 7> --no-fog`. View defaults: chase h 4.2 back 9; side h 5 dist 25; top h 60; wide h 30 back 34 dist 12.
- hero: `--hero --clip <name|@code-pose> --frames 0,0.3,0.6 --view front,side,left,back,34,face,face34,face34l,faceside,facehead,facehead34,hands --yaw <deg>
  --variant home|race|auto --model file.glb --bg 808080 --fov 30 --skin <id>`. `auto` = `home` for `h_*` clips.
  Code-made poses: `@run @air @leap @slide @set @celebrate @stun @knock @slip @idle`; `@bind` = the model's own bind
  (skinning) pose with no clip, to tell mesh/skinning faults from animation faults (the game's `poseRunner` is
  stepped for t seconds). `hands` makes `handL` and `handR` shots. `face34` / `face34l` are the face close-up seen from 3/4 (camera on +x / -x,
  like `34` / `left`), `faceside` the face in profile from +x. `facehead` / `facehead34` follow the head bone (front / 3/4
  of the face as it is in the bind pose, whatever the pose turns the head to): compare `@bind` with a clip to see skinning dents.

## How it gets in (nothing on disk is modified)

- A static server on `127.0.0.1:<random port>` serves the repo root (Range support, `no-store`). The copy of
  `index.html` sent to the browser gets one line, `window.__ryf=function(__c){return eval(__c);};`, inserted right
  after `<script>(function(){'use strict';` (first match after the GLTFLoader tag), so the harness can run code inside
  the game's closure. If that marker changes, `patchIndex()` fails with a clear message.
- `three.min.js` / `GLTFLoader.js` (CDN URLs) are served from `zombies/lib` or `tools/3d/node_modules/three` (r128),
  three.min.js with a hook on `THREE.DefaultLoadingManager` that counts pending loads.
- Supabase is stubbed (empty JS, `[]` for API calls): no account, room or leaderboard traffic. Google Fonts are fetched
  once with curl and cached in `tools/test/.cache`. Every other outside request is aborted and listed in `notes`.
  Service workers are blocked, audio muted, `speechSynthesis.speak` is a no-op.
- localStorage before boot: `flagdash-name=Tester`, `flagdash-stats` with 1 race played (skipped by `--new-player`),
  `flagdash-onboard=done` (no tutorial), `flagdash-char`, `flagdash-track`, `flagdash-country` as asked.
- Gate (`GATED=!window.claude`): the harness waits for `AUTH.ready` (instant, Supabase is stubbed), then sets
  `AUTH.dev=true` and calls `renderGate()` / `renderDevBox()`, i.e. the page behaves as a developer account. Every
  shot checks the gate is hidden.
- Clock: `requestAnimationFrame` is captured; after boot the game loop only runs when the harness steps it with a
  fixed time, so animation times in file names are exact.

Game names the helpers rely on (a rename in `index.html` breaks the matching helper in `installHelpers()`):
`THEMES LAP_LEN TRACK LANES BASE STAT_BASE HERO_OUT HERO3D HOME CHAR_IDS EMOTES ANIM TOON COUNTRIES BOT_SKINS
AUTH GATED renderGate renderDevBox $ store state selChar selTrack selMode selLaps selCountry GP myName loOn
toMenu refreshMenu pickOpen closePicker loadAnims loadHomeAnims loadHero3D hero3dReady rigKeyFor skinById
mySkinId homeAttach pv pvCanvas startRaceFromGo runners player obstacles traps pads patches boxes cd goT
touchLane input camAng camL shake plaza locker buildWorld genCourse world courseGroup scene camera renderer W Hf
Sf heading TH animateStreet animateStadium updateWeather updateParticles sunDisc fakeRunner buildModel
flagCanvas disposeModel poseRunner`.

## Race positioning

`raceStart` calls the game's own `startRaceFromGo({seed, trk, mode:'solo', laps:1, roster})` (so `TRACK` = 1500)
with the player plus `--bots` bots (heroes cycle the real `HERO_OUT`), skips the countdown, hides the swipe hint.
For each `--at d`: every runner is reset (no stun, slide, boost, item); the player goes to lane `--lane` at
`d - speed*warm`, bots to the other lanes at fixed offsets (+7, +13, -5, +20, -9, +27, -14 m); the real simulation
runs `warm*fps` frames with the obstacle/trap/pad/patch/box lists emptied (things stay visible but trip no one),
then the whole pack is slid so the player is exactly at `d` and one frame is drawn with no time passing.
`d` is clamped to `-60 .. TRACK-3`. The chase camera, stride and HUD are therefore real.

## Fly cameras

`flySetup` leaves the plaza/locker, sets `TRACK=LAP_LEN[1]`, calls `buildWorld(theme)` and `genCourse(7)` (unless
`--no-course`) and hides every DOM layer but the canvas. Cameras in track space: chase `(0, d-back, Hf+h)` looking at
`d+12`; side `(±dist, d, Hf+h)` looking at the centreline; top straight down, picture up = forward; wide
`(±dist, d-back, ground+h)` looking at `d+16`. Before each shot it runs `animateStreet`, `animateStadium`,
`updateWeather` (120 steps), `updateParticles` and moves the sun sprite, like the menu loop.

## --model

The harness reads the game's HERO3D table first, then answers the request for the URL the hero would load with your
file: `hd` URL (e.g. `models/warrior_hd.glb`) for home mode or `--variant home`, else `url` (race mode, `--variant
race`); a hero without a HERO3D entry gets `models/<hero>.glb` plus a page-only `rig:true` entry. All `.glb` requests
wait until this mapping is known. Other runners using the same URL (bots) get the new file too.

## Output and exit codes

- stdout: one JSON line `{files, errors, stats, notes}`; stderr: `[shot]` log lines, errors and notes.
- `stats`: `viewport`, `build`, `mode`, `shots[]` (file, PNG `mean/std/notBg`, renderer info, mode data), plus
  `home|race|fly|hero` summaries, `model` (hero mode: triangles, textures, bones, clips), `list`, `eval`.
- Exit 0 = all good. Exit 1 = page error (also inside the game loop), blank frame (brightness spread < 2), hero
  under 1% of a hero shot, 3D model failed to load (stand-in runner would show), gate still up, timeout, bad flag,
  no screenshot made; with `--strict` also any console error or missing repo file. Exit 2 = no or unknown mode.

## Known limits

- SwiftShader timings and `frame` ms are relative only; they say nothing about a phone.
- Side views cut everything nearer than `dist-7.5` m (so camera-side houses do not hide the road); the clipped
  camera-side ground leaves the lower part of the frame showing the sky gradient. Not a game bug; `--no-cut` turns it off.
- Fly and race always use the 1500 m world; the 900 m and 700 m builds (different `Hf`, finish position) need `eval`.
- The page runs as a developer account (`AUTH.dev`): `allOpen()` is true, so locked content looks unlocked and the
  dev box is visible in Settings. Player name is "Tester".
- Seeded `Math.random` makes scenery repeatable between runs, but each real player build is random.
- Fly mode shows no runners; race shots show the HUD. Home preview sways unless `--rot` is given.
- The harness depends on internal names (list above) and on the main-script marker; update `installHelpers()` /
  `patchIndex()` if `index.html` is refactored.
