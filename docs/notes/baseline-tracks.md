# Baseline critique of the current race tracks (build 14)

Goal: learn exactly what makes the current tracks look rough / home-made, to set targets for a new ORIGINAL track
that looks smooth and professional. Read-only study; nothing in the repo was changed except `tools/test/README.md`
and `tools/test/.gitignore`.

All paths below are relative to `/tmp/claude-0/s/725405850043/scratchpad/baseline/` unless absolute.
- Shots: `tracks/<theme>/<run>/*.png` (141 PNGs); one contact sheet per run: `tracks/<theme>/<run>/*sheet*.png`.
- Per-run JSON (files, errors, renderer stats per shot): `tracks/<theme>/<run>.json`; logs `<run>.log`. All 30 capture runs exit 0 with 0 errors.
- Capture script: `scripts/capture.sh`; scene census: `scripts/census.js` -> `census/census.json`.
- Zoomed crops: `crops/haiti_road_seam.png`, `crops/haiti_road_d0.png`, `crops/haiti_edge_left_d0.png`,
  `crops/city_edge_left_d300.png`, `crops/haiti_side600_sky.png`, `crops/haiti_finish_checker.png`.
- Settings: phone portrait 430x900 CSS px @1x, SwiftShader, `--seed 1`, course seed 7, 1500 m world.
  Fly chase camera = 4.2 m high, 9 m back (close to gameplay); race camera = the game's own (10.5 back, 4.6 up).
  Side views use the harness near-plane cut (dist-7.5 m): the sky showing below the road in `fly_side*` is a harness
  artefact, not a game bug.

Runs: haiti fly chase at 0,60,150,300,450,600,860,1160,1480; fly side 0..1160; wide 0..1160; top 60..860; chase without
course 30,260,560; race 20,300,700,1160. Other themes: fly chase 4-5 distances (incl. turn centres), side+wide 2, top 1-2,
race 20,400,900.

---------------------------------------------------------------------------------------------------

## 1. Measured numbers

### 1.1 Scene census (world group only, 1500 m lap, `census/census.json`)
| theme | world meshes | InstancedMesh (instances) | world tris | of which instanced | course meshes (seed 7) | unique textures (sizes) |
|---|---|---|---|---|---|---|
| haiti | 36 | 12 (3,879) | 269.8k | 242.3k | **1,598** | 8 (max 256x256) |
| stadium | 26 | 2 (44) | 28.5k | 1.0k | 426 | 12 (256x64 ads x8, 512x64 x2) |
| city | 22 | 2 (389) | 36.3k | 8.8k | 520 | 7 |
| coast | 17 | 2 (361) | 97.1k | 69.6k | 310 | 4 |
| greatwall | 20 | 6 (2,059) | 82.2k | 54.8k | 372 | 4 |
| amazon | 17 | 3 (2,122) | 280.4k | 252.9k | 409 | 5 |
| canyon | 17 | 3 (491) | 70.4k | 43.0k | 250 | 5 |
| (streets, ref.) | 130 | 3 (4,314) | 703.5k | 678.8k | 472 | 26 (512x1024 atlas) |

Shared base world in every theme: ground ribbon 15,950 tris (26 columns x 6 m steps), road ribbon **2,548 tris
(3 vertices across: x = -6.6, 0, +6.6; 3 m steps)**, 5 lane-line ribbons, 2 edge-wall cards, 14 distance sprites.
Haiti's triangle mass is decoration that is never culled: 3 market-stall variants 88.5k tris (8 fruit spheres per stall),
balconies 58k (302 x 192), palms 48k (154 x 312).

### 1.2 Renderer per frame (`renderer.info` per shot)
| theme | fly chase calls (min-max) | fly chase tris | race calls min / median / max | race tris | race frame ms (SwiftShader, relative) |
|---|---|---|---|---|---|
| haiti | 32-670 (world only: 27-29) | 281-316k (world only 264k) | 235 / 390 / 454 | 499-508k | 87.5 |
| stadium | 69-170 | 45-46k | 132 / 141 / 174 | 256k | 64.5 |
| city | 69-172 | 54-56k | 129 / 135 / 215 | 262-264k | 77.1 |
| coast | 62-137 | 109-110k | 116 / 120 / 136 | 317-318k | 100.1 |
| greatwall | 72-88 | 98-99k | 98 / 152 / 154 | 309-311k | 69.8 |
| amazon | 61-86 | 300k | 94 / 97 / 153 | 508-509k | 87.9 |
| canyon | 65-127 | 88k | 64 / 112 / 151 | 296k | 106.0 |

- Draw calls are dominated by course obstacles (Haiti: 27-29 calls without course, up to 670 with it at d=600;
  `baskets` hurdle = 28 meshes, `taptap` = 5). Six runners add ~210-230k triangles in race view.
- Triangles barely change along the track (instanced scenery is never frustum-culled in r128).

### 1.3 Image statistics (fly chase frames, `tracks/<theme>/fly_chase/*.png`)
| theme | px with a channel >= 250 | mean saturation | mean luma | road-patch luma std (texture contrast) | flat (sky-like) rows |
|---|---|---|---|---|---|
| haiti | 3.7% | 0.45 | 134 | 21.6 | 28.6% |
| stadium | **48.3%** | 0.69 | 92 | 24.3 | 33.0% |
| city | 1.9% | 0.20 | 109 | 26.8 | 0.6% |
| coast | **47.5%** | 0.49 | 162 | 19.5 | 53.4% |
| greatwall | 1.6% | 0.32 | 168 | 26.0 | 32.7% |
| amazon | 1.1% | 0.49 | 118 | 27.2 | 20.5% |
| canyon | **58.7%** | 0.61 | 171 | **9.5** | 5.0% |

Road-patch samples (bottom centre): stadium tartan mean RGB (253,106,81), red >= 250 on 84% of pixels; canyon road
(255,207,122), red clipped on 100%; coast planks (251,199,124), 92%; coast grass (177,246,112). Haiti cobbles (153,134,107),
2.5%. Cause: lit up-facing Lambert surfaces get ~1.49 x albedo (track-system.md 6.3) with no tone mapping.

### 1.4 Texel vs screen density (road)
- Road texture: 256 px per 6.6 m tile = **39 texels/m** (all themes). Edge walls: 256 px per 8 m = 32 texels/m.
- Screen: an 8 cm lane line is 10 px wide at the bottom of the chase frame (y=850) = **125 CSS px/m**; lane lines 6 m
  apart are 427 px apart at y=650 = 71 px/m. At DPR 2 (phones) that is 142-250 device px/m in the lower half of the
  frame: the road texture is **magnified 3.7x-6.4x** where the player looks most (road = ~50-55% of the race frame).
- Geometry: 3 m along-track steps are fine for smoothness (chord error ~1 cm at R=110; smooth normals); no ribbon
  faceting is visible in any shot. The roughness is in textures, edges, lighting and scenery, not the road curve.

---------------------------------------------------------------------------------------------------

## 2. Per-theme findings

### 2.1 Haiti Street (newest) — `tracks/haiti/*`
- Road (`fly_chase/*`, `fly_chase_nocourse/*`, `crops/haiti_road_seam.png`): "haitistone" canvas = flat ellipses on noise.
  Reads as polka dots, not stone. **Not seamless**: rows every 22 px and columns every 28 px do not divide 256, and shapes
  are clipped at the canvas border, so cobbles are cut in half along a line every 6.6 m and along x=0 (u wraps at the centre
  line). Crack and blue-stain strokes repeat every 6.6 m (same crack at bottom right of `fly_haiti_chase_d0150` and `_d0600`).
  Blurry up close (39 texels/m). Lane lines crisp near, fine far; from the top (60 m) the 8 cm lines almost vanish (`fly_top`).
- Edges (`crops/haiti_edge_left_d0.png`): curb is a 0.9 m zero-thickness vertical card with a cream/red/blue stripe texture,
  no top face or bevel; it reads as a painted fence. Between road edge (6.6) and wall (6.95) a 35 cm strip of ground vertex
  colour (sand) shows as a beige line. Sidewalk = flat untextured sand colour at +0.18 m.
- Hills/turns: road curves and slopes are smooth (`fly_top`, `fly_wide`). Far hills are 10-segment flat-shaded **cones**,
  all the same green (`fly_side` sheet), straight silhouettes; the "houses on the hills" are small boxes and many
  **float in the air** off the cones (`crops/haiti_side600_sky.png`, `fly_haiti_side_d1160`, `fly_haiti_wide_d0560`).
  Cause (index.html 2888-2889): each house is placed at track coordinates `(x+cos a*r*rr, d+sin a*r*rr)` around the hill's
  track position, but with `|x|` 95-150 m and turn radius 110 m `W()` stretches (outside) or folds (inside) that disc, while the
  height is the cone's height at `rr`; houses end up beside the cone at cone height.
- Scenery: one continuous row of box houses per side, one 128x128 facade texture tinted pastel, 4-sided pyramid roofs,
  balconies, stalls with umbrellas, 3-blade palms, poles, flags, bunting across the road every 150 m. Charming up close,
  but behind the row is an **empty flat sand plain** up to the hills (`fly_haiti_wide_d0560`, wide sheet). Strong left/right
  repetition (same house module back to back).
- Sky/fog: plain 3-stop screen-space gradient, no clouds or sun; top 28% of the chase frame is empty blue. Fog colour
  (0xd6e6ee) does not match the sky at the horizon: at the vanishing point of `fly_haiti_chase_d1480` fogged road is
  (212,227,234) right next to sky (110,176,231): a pale smear/"fog wall" at the end of every straight.
- Lighting: no shadows, no contact darkening under stalls/palms/houses; facades darker than the bright road band.
- Obstacles: tap-tap wall is the best obstacle in the game (big, colourful, unmistakable). `flagbanner` bar readable.
  `baskets` hurdle uses the same fruit baskets as the roadside stalls, so it camouflages into the scenery
  (`fly_haiti_chase_d0600`). Water patch = flat cyan rectangle with hard edges (`_d0450`).
- Colour: pastel houses + blue sky work; road is a dull brown-grey; flat cyan patches clash.
- Cost: heaviest theme: race 235-454 calls, 499-508k tris; 1,598 course meshes.

### 2.2 Night Stadium — `tracks/stadium/*`
- Road: tartan = flat orange noise; **red channel clipped on 84% of road pixels** -> reads as a flat orange sheet. Lane lines solid.
- Edges: ad boards (`ads` texture, 512x64) are the one piece of edge dressing that looks intentional.
- Layout: dead straight 1.9 km corridor; race shots at d20/400/900 are near-identical (`race/race_sheet_warrior_stadium.png`).
- Scenery: stands are boxes with a noisy "crowd confetti" texture; from above their tops are flat lavender slabs
  (`fly_sidewide` wide shots, `fly_top`): a huge untextured purple plane. Floodlights are small boxes on sticks with no glow,
  no light pools; no stadium ends, roof or scoreboard.
- Sky: dark navy gradient, no stars; flat-lit (a night scene lit like day).
- Cheapest base (28.5k world tris) but still 132-174 race calls.

### 2.3 Downtown (city) — `tracks/city/*`
- Road: grey asphalt noise, no wear, cracks, patches or kerb gutters; reads clean but plastic. Lane lines fine.
- Edges (`crops/city_edge_left_d300.png`): jersey-barrier card (vertical plane, red/white stripes) and a flat, untextured
  light-grey sidewalk/plaza (vertex colour) several metres wide.
- Scenery: tall box buildings with a window-grid texture; magnified and blurry in side views (`fly_sidewide`); strong
  enclosure and depth (the best "framing" of the road); street lamps simple. Top view shows buildings rotated per placement,
  gaps of plain grey between them.
- Hazards: `tar` patch = pitch-black rectangle that reads as a hole (`fly_city_chase_d0300`). Coin lines merge into yellow
  "sausages" at 40-80 m.
- Sky: purple-to-peach gradient behind buildings, OK.

### 2.4 Palm Coast — `tracks/coast/*`
- Road: boardwalk planks across the track, flat stripes + nail dots; **92% red-clipped** -> washed-out peach.
- Edges: low rope/bunting fence, OK; road-to-sand junction is a hard line.
- Scenery: sea = flat cyan plane; right side = **flat lime-green field (177,246,112)** filling ~40% of wide shots; houses are
  untextured pastel boxes with pyramid roofs and no windows; sparse palms; sun = blurred sprite. The ground ribbon ends at
  x=+-110 m and its straight edge is visible at the horizon in `fly_coast_wide_d0800`.
- Colour: lime + peach + purple + cyan = the most garish palette; 53% of chase rows are flat sky/sea.

### 2.5 Great Wall — `tracks/greatwall/*`
- Road: big stone slabs ("paving"), good scale cue for speed, decent contrast; 48 px slab width does not divide 256, so half
  slabs repeat at tile edges (less visible because of the slab pattern).
- Edges: thin brown stone strip; road on a ridge reads well.
- Terrain: smooth green hills (the ground ribbon) work, but untextured flat green. A huge **flat-shaded pale cone mountain**
  dominates the sky in `race_greatwall_warrior_d0400` and `fly_greatwall_wide_d0560`.
- Scenery: the Great Wall itself (crenellated, towers with red roofs) on the hillside is the best landmark of all themes.
  Trees are lollipops (sphere on stick), sparse and evenly spread.
- Most harmonious palette (beige/green/blue), low clipping (1.6%).

### 2.6 Amazon Rainforest — `tracks/amazon/*`
- Road: mud = brown noise with dark blobs; fine texture contrast (27) but reads as carpet.
- Edges: low leafy fence card + bush instances, OK.
- Scenery: trees = faceted blob canopies on thin trunks, spaced like a park; jungle floor is flat bright green
  (83,164,74) with sparse bushes (`fly_amazon_wide_d0180`); no undergrowth layering or closed canopy; distant trees are
  pale fogged silhouettes (fog 28-170 m, the shortest view distance). Parrots float as small red shapes; rain points look
  like white stars/snow against the grey-green sky.
- 280k world tris (canopies 125k + bushes 122k) for a sparse look: poor triangle efficiency.

### 2.7 Red Canyon — `tracks/canyon/*`
- Road: "dirt" = streaks along the track; **100% red-clipped**, lowest texture contrast measured (luma std 9.5): the road
  merges with the walls (same hue).
- Walls: the ground ribbon rising into smooth canyon walls with vertex-colour strata: the best "volume" of all themes,
  continuous and enclosing (`fly_canyon_wide_d0800`). But untextured and soft; boulders (dodecahedra) stick out of the wall
  at odd angles and cacti appear glued to a flat plane in side views; from 30 m up a sky wedge shows at the world edge.
- Sky blue with haze at the far end; strong orange monochrome; flat lighting removes all rock form.

---------------------------------------------------------------------------------------------------

## 3. The 12 biggest visual weaknesses (ranked)

1. **Low-res, non-seamless road textures, magnified 4-6x where the player looks.** 256x256 canvas per 6.6 m (39 texels/m)
   vs 142-250 device px/m in the lower frame at DPR 2; painters use step sizes that do not divide 256 and clip shapes at the
   border, so seams run every 6.6 m and along x=0; cracks/stains repeat every 6.6 m. Evidence: `crops/haiti_road_seam.png`,
   `fly_haiti_chase_d0150` vs `_d0600`, section 1.4.
2. **Over-bright, clipped up-facing surfaces.** ~1.49x lighting on albedo with no tone mapping: red channel >= 250 on 84%
   (stadium), 92% (coast), 100% (canyon) of road pixels; coast grass (177,246,112). Texture detail and form disappear.
   Evidence: section 1.3.
3. **Flat, ungrounded lighting.** No shadows, no AO, per-vertex Lambert, one fixed sun; props, houses, trees and walls have
   no contact darkening, so everything looks pasted on. Evidence: `fly_haiti_side*`, `fly_coast_wide_d0800`, amazon wide.
4. **Edges are paper cards.** 0.9 m zero-thickness double-sided vertical strips with a stripe texture (no curb top, bevel,
   gutter or shoulder), a 35 cm strip of raw ground colour between road and wall, untextured flat sidewalks.
   Evidence: `crops/haiti_edge_left_d0.png`, `crops/city_edge_left_d300.png`.
5. **Far terrain from primitives, with placement bugs.** Straight-sided flat-shaded cones (Haiti hills, Great Wall mountain),
   boxes floating off the Haiti hills (track-space placement around a curved centreline), boulders/cacti stuck on canyon
   walls. Evidence: `crops/haiti_side600_sky.png`, `race_greatwall_warrior_d0400`, `fly_canyon_side_d0800`.
6. **Empty mid-ground and visible world edge.** Behind the first prop row: flat untextured planes (Haiti sand, coast lime
   field, amazon green floor, stadium lavender stand tops); ground ends at x=+-110 m with a straight edge or sky wedge.
   Evidence: `fly_haiti_wide_d0560`, `fly_coast_wide_d0800`, `fly_amazon_wide_d0180`, stadium wide, `fly_canyon_wide_d0800`.
7. **Sky and horizon.** Screen-space 3-colour gradient (does not move with camera pitch), no clouds/skyline, 28-53% of the
   chase frame is flat sky; fog colour mismatches the horizon sky, giving a pale smear at the end of every straight
   (Haiti (212,227,234) vs (110,176,231)). Evidence: `fly_haiti_chase_d1480`, section 2.1.
8. **Repetition and monotony.** One house module per side back to back (Haiti), identical lollipop trees, stadium identical
   for 1.9 km with no ends; no landmarks along the route except Great Wall towers. Evidence: `fly_side` sheet,
   `race_sheet_warrior_stadium.png`.
9. **Hard-edged flat decals and thin lines.** Water patches = flat cyan rectangles, tar = black hole, 8 cm geometry lane
   lines that thin out to nothing from height, 1.5 m checker strip, plain-box finish arch. Evidence: `fly_haiti_chase_d0450`,
   `fly_city_chase_d0300`, `crops/haiti_finish_checker.png`, `fly_haiti_chase_d1480`.
10. **Obstacle readability and cost.** Haiti `baskets` hurdle = the same fruit baskets as the roadside stalls; coast log
    hurdle low contrast; coin lines blur into yellow sausages at 40-80 m; obstacles are multi-mesh groups (Haiti 1,598 course
    meshes -> up to 670 draw calls in one chase frame). Evidence: `fly_haiti_chase_d0600`, section 1.2.
11. **Primitive, inconsistent prop detail.** 3-blade palms, cone umbrellas, blob trees, windowless coast houses next to
    textured facades; 21-35k-triangle textured heroes run through a world of untextured primitives, so the heroes look like
    they belong to a different game. Evidence: all race sheets.
12. **Colour harmony.** Coast lime/peach/purple/cyan, canyon single orange with road = walls, stadium saturated orange on
    navy, amazon murky grey-green sky over neon-green floor; per-theme saturation 0.45-0.69 with no value structure
    (road, ground and walls at similar brightness). Evidence: section 1.3.

---------------------------------------------------------------------------------------------------

## 4. What works and must be kept

- **Track shape**: raised-cosine turns (no kinks, heading < 90 deg), two-sine heights faded at start/finish, 3 m sampling:
  curves and hills look smooth from every camera (`fly_top`, `fly_wide`). Keep `cl()/W()/Hf()` as the single truth.
- **Gameplay readability kit**: bright yellow "?" boxes, blue chevron boost pads, green jump pads, coins, the tap-tap wall
  and `flagbanner` bar; consistent across tracks. Keep their colours as the brightest/most saturated items on screen
  (scenery must be lower in saturation/value than these).
- **Chase camera framing**: road ~50% of the frame, obstacles readable 60-100 m ahead.
- **Enclosure**: tracks that frame the road with continuous volumes (city towers, canyon walls, Haiti facade row, Great Wall
  ridge) read best. A new track needs continuous side masses, not isolated props.
- **Landmarks**: Great Wall towers on the ridge, Haiti bunting across the road, stadium ad boards: identity elements that
  give "place" and speed cues.
- **Performance idioms**: one InstancedMesh per prop type, vertex-colour shared materials, fog hiding the far end, world
  built for d = -90 .. TRACK+320.
- Haiti identity (pastel facades with balconies, flags, red/blue curb pattern, market stalls, tap-tap) is liked: reuse its
  ideas, not its primitives.

---------------------------------------------------------------------------------------------------

## 5. Measurable targets for a smooth new track

### 5.1 Road mesh
- Keep the running surface flat across x for |x| <= 6.6 at y = Hf(d) (gameplay). Add geometry only outside it.
- Segment length along d: <= 2 m everywhere, <= 1 m where |kappa| > 1/150 (keeps chord error < 2 mm, smooth shoulders).
- Cross-section: >= 12 columns per side outside the lanes: road edge 6.6 -> gutter 6.6-6.9 (2-3 cm dip) -> curb face
  6.9-7.0 (15-20 cm high, 45 deg chamfer) -> curb top 7.0-7.3 -> shoulder/sidewalk 7.3-9.5 -> transition into terrain.
- Chunk into 50-100 m pieces with correct bounding spheres (>= 20 chunks over 1,910 m) so 4-6 chunks render at a time.

### 5.2 Textures and texel density
- Road: >= 128 texels/m minimum, target 256 texels/m near camera (e.g. 1024x1024 tile over 4 m x 4 m, or 512x512 over 2 m),
  truly seamless (pattern periods divide the tile; test by rendering a 3x3 tiling), anisotropy 8, mipmapped.
- Break tiling with a second low-frequency layer (vertex colour or 256x256 macro map at a 24-48 m period, +-8% value), so
  no repeat is visible in a 100 m chase view; no high-contrast unique marks (cracks, stains) in the repeating tile.
- Lane/edge markings: 12-15 cm wide (edge lines 15-20 cm), baked into the road texture or alpha-feathered strips, visible
  as continuous lines from the 60 m top view.
- Curb/shoulder/sidewalk: >= 64 texels/m; facades/props: >= 64 texels/m at 10 m (1024 or 2048 atlases).
- Total GPU texture memory <= 12 MB (e.g. 2 x 1024^2 + 4 x 512^2 + 1-2 atlases), all power-of-two.

### 5.3 Light, colour, sky
- Albedo of lit up-facing surfaces <= 0.62 (so 1.49x lighting stays <= ~235): target **< 1% of road pixels with a channel >= 250**
  (measured 84-100% on stadium/coast/canyon). Road luma std in the road patch 15-30 (canyon 9.5 is too flat).
- Contact darkening: baked vertex AO or 0.3-1 m dark decal strips at every wall/curb base and under every prop; blob/decal
  shadows under trees, stalls, buildings.
- Value structure: road mid-dark (luma 90-130), shoulders lighter, side masses mid, sky lightest near the horizon; scenery
  saturation below that of pickups/obstacles.
- Sky: world-space dome or large cylinder with a painted horizon (skyline, clouds), bottom colour equal to the fog colour
  (difference < 10 per channel at the vanishing point; Haiti today: ~100). Flat empty sky <= 25% of the chase frame.

### 5.4 Scenery layering
- Band A, 7-15 m: curb, rails, lamps, signs, props every 8-20 m with >= 3 variants per type, random scale +-15%, never the
  same module twice in a row.
- Band B, 15-60 m: continuous facade/foliage masses (no gaps that show bare ground; bare flat ground <= 15% of any chase frame).
- Band C, 60-250 m: terrain/silhouettes from subdivided or noise-displaced meshes (no straight-sided cones; >= 24 radial
  segments or a heightfield), all placed in world space and checked with `nearTrack`, nothing floating (props snapped to
  the surface they stand on).
- Band D: skyline card/dome landmarks visible through fog; 1 landmark (arch, tower, statue, bridge) every 300-400 m of route.
- Ground must extend beyond the far band or end behind a mass; no visible world edge from chase, side or 30 m wide views.

### 5.5 Budgets (race view, 6 runners, relative to what was measured)
- Draw calls: total <= 150 (today Haiti 235-454, others 64-215): world <= 45, course <= 80 (merge each obstacle template into
  1-2 meshes with one atlas material; Haiti today 1,598 course meshes), runners ~25.
- Triangles: total <= 350k incl. runners (~220k today for 6 runners); world <= 120k visible after chunk culling
  (Haiti renders 264k world tris every frame, 88k of them fruit stalls). Spend triangles on silhouettes near the road, not on
  tiny spheres.
- Frame time in the harness (SwiftShader, relative): <= 70 ms race (stadium 64.5, Haiti 87.5, canyon 106).
- Verification: `node tools/test/shot.mjs fly --track <new> --at ... --view chase,side,wide,top --stats --sheet` and
  `race --track <new> --at 20,300,700,1160 --stats --sheet`; re-run the image stats of section 1.3 (clip %, road luma std).
