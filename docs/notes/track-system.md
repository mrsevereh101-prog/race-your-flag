# Race Your Flag: TRACK / WORLD system map (index.html, build 14)

Purpose: everything another engineer needs to add a brand-new track theme whose road and scenery come from
custom GLB files, without breaking gameplay. Read-only study of `/home/user/race-your-flag/index.html`
(8845 lines, three.js r128). All line numbers are for the file as it stands on branch `claude/nice-hawking-m2ovg9`.

Method: source reading plus three headless-Chromium probes (SwiftShader WebGL2, 390x844 @2x) that load the real
page with a debug handle injected in memory (the repo was not modified). Numbers marked **[measured]** come from
those probes:
- `/tmp/claude-0/s/725405850043/scratchpad/tracksys/probe.mjs` (per-theme census) -> `probe-out.json`
- `/tmp/claude-0/s/725405850043/scratchpad/tracksys/probe2.mjs` (picker -> race flow, GLTFLoader behaviour) -> `probe2-out.json`, `race-haiti.png`
- `/tmp/claude-0/s/725405850043/scratchpad/tracksys/probe3.mjs` (colour pipeline pixel readback)
- `/tmp/claude-0/s/725405850043/scratchpad/tracksys/glbinfo.mjs` (GLB header dump)

---------------------------------------------------------------------------------------------------

## 0. The 12 things to know first

1. **Gameplay never touches meshes.** All simulation is in track coordinates `(x across, d along, y above road)`.
   Collisions are numeric tests against arrays (`obstacles`, `pads`, `patches`, `boxes`, `coins`, `traps`).
   The world is pure decoration placed through `W(x,d,y)` and `Hf(d)`. A GLB track is therefore visual only,
   but its road surface must sit exactly on `y = Hf(d)` along the centreline `cl(d)`, flat across x, or runners
   float or sink.
2. **The world is rebuilt for 3 different lap lengths.** `LAP_LEN={1:1500,2:900,3:700}` (line 5712);
   `startRaceFromGo` does `if(th!==TH||TRACK!==lapLen){TRACK=lapLen;buildWorld(th);}` (line 3948-3949).
   `heightFn` depends on `TRACK` (fade-out envelope ends at `TRACK+30`), so the road height profile differs
   between the 1500, 900 and 700 m versions of the same theme. The finish arch is at `d=TRACK`.
   A single pre-baked world-space road mesh matches only one lap length unless `amp:0`.
3. **Colour pipeline is "gamma-naive"**: main renderer has `outputEncoding=LinearEncoding`, no tone mapping
   [measured], and every canvas texture is `LinearEncoding`. Colours go to the screen exactly as authored.
   GLTFLoader marks GLB colour maps `sRGBEncoding`, which renders much darker here:
   `#b9442e` came out as `(124,15,7)` instead of `(185,68,46)` [measured]. The hero loader fixes this with
   `map.encoding=THREE.LinearEncoding` (lines 3464, 3531). Do the same for track GLBs.
4. **GLB materials arrive as `MeshStandardMaterial`**, and when the file has no `metallicFactor` the default is
   metalness 1, which renders almost black under hemisphere + directional light: grey 128 -> `(22,22,22)`
   [measured]. The game replaces them with `MeshLambertMaterial` (comment at line 3463: "the model's shiny-metal
   material went black under some tracks' lights").
5. **No Draco, Meshopt or KTX2 decoders are loaded.** Only `three.min.js` (cdnjs, r128) and `GLTFLoader.js`
   (jsdelivr, three@0.128.0) are on the page (lines 2120-2121). Supported and already used by the hero files:
   `EXT_texture_webp` and `KHR_mesh_quantization`. `THREE.BufferGeometryUtils` is not present either [measured].
6. **`InstancedMesh.frustumCulled` is `false` by default in r128** (confirmed in `zombies/lib/three.min.js`), so every
   instanced scenery mesh is submitted in full every frame. Long ribbon meshes are also never culled (one bounding
   sphere covers the whole course). There is no LOD and no distance culling anywhere in scenery; only fog and
   `camera.far = th.far+60` hide distance.
7. **Lit up-facing surfaces are over-bright.** On Haiti lights an up-facing Lambert surface shows `albedo x 1.49`:
   grey 128 -> `(191,186,177)`, white clips [measured]. Either author road/ground albedo dark (<= ~0.65) or use
   unlit `MeshBasicMaterial` for baked art (fog still applies).
8. **Existing bug that will hit any new track** [measured, screenshot `race-haiti.png`]: pick a track in the Race
   Desk track picker, then start a 1-lap race. The race runs with the PREVIOUS theme's sky, fog, hemisphere light,
   sun intensity and `camera.far`. Cause in section 7.6. A new theme will usually be chosen exactly this way.
9. **A theme is added by data, not by registration code.** Everything that lists tracks to the player iterates
   `THEMES` (picker, lobby buttons, Quick Race, Grand Prix, matchmaking, daily task). The hard requirements are:
   one `THEMES` entry whose `paint`, `edge`, `hurdle`, `bar`, `wall` keys exist in their tables (a missing key
   throws inside `buildWorld`). Everything else has a fallback. Full checklist in section 7.
10. **Draw calls are driven by un-merged obstacle templates.** Haiti is the heaviest theme: 249-423 draw calls per
    frame without runners, because its `baskets` hurdle is 28 separate meshes and there are 81 obstacles [measured].
11. **Race camera looks both ways.** Countdown orbit starts in front of the runners looking back past the start line;
    the finish orbit swings in front looking back. Finished runners keep jogging at 6 m/s past the line. The world
    is built for `d` from `-90` to `TRACK+320` (line 2719); a GLB needs the same coverage.
12. **Track id constraints.** Lowercase `[a-z0-9-]`, at most 16 characters: the Supabase play log
    (`supabase/plays.sql` line 13 and 33) silently drops other ids. The id is also a localStorage key suffix
    (`flagdash-pb-<id>`, `flagdash-svbest-<id>`) and is sent to online peers in the `go` message.

---------------------------------------------------------------------------------------------------

## 1. THEMES, TURNS, kappa

### 1.1 Constants (line 2474)
```js
let TRACK=1500;const BASE=21.5, HALF=6.1, LANES=[-4.5,-1.5,1.5,4.5];
```
- `TRACK`: lap length in metres, a `let` (changed per race from `LAP_LEN`, line 5712).
- `BASE`: base running speed 21.5 m/s (a 1500 m lap is about 70 s; scenery passes at ~77 km/h).
- `HALF`: runner x is clamped to +-6.1. `LANES`: 4 lane centres, 3 m apart.
- Road ribbon is +-6.6 wide, lane lines at x = -6,-3,0,3,6, edge walls at x = +-6.95.

### 1.2 THEMES table (lines 2476-2537), 15 entries
Order: stadium, streets, city, canyon, glacier, coast, giza, sahara, grandcanyon, amazon, greatwall, paris, outback,
antarctica, haiti. Haiti (newest, lines 2533-2536):
```js
{id:'haiti',name:'Haiti Street',region:'North America',blurb:'A sunny Haitian market street. ...',
 sky:['#2a78cf','#86c4f0','#fff0c8'],fog:0xd6e6ee,near:70,far:340,hemi:[0xfff4e0,0x6a5038,0.88],sun:0.75,
 amp:2.2,slope:0,ph:1.3,patch:'water',weather:null,hurdle:'baskets',bar:'flagbanner',wall:'taptap',paint:'haitistone',line:'#fff6dc',dash:true,edge:'curb',
 side:'city',ground:[0xb89a72,0xa88a62],dust:[0.75,0.65,0.5],card:['#86c4f0','#d21034']},
```

| field | type / values in use | what it controls | consumed at |
|---|---|---|---|
| `id` | string | key for every table below, storage keys, network, play log | everywhere |
| `name` | string | picker tile label 7514, HUD `trackLabel` 3974, countdown small text 8295, results 5670-5701, lobby buttons 7620, GP box 6078, daily task text 6479, plaza rival hint 8050, celebrate 8504 | |
| `blurb` | string | picker info card only | 7516 |
| `region` | optional string | appended to the info card title (`name · region`); no grouping logic | 7516 |
| `sky` | 3 CSS colours, top / 55% / bottom | `skyTexture()` 4x256 canvas gradient set as `scene.background` (screen-space, does not move with the camera) 2716; tile swatch uses `sky[1]`,`sky[2]` 7513; results header `--sky1` = `sky[1]` 6088 | 2706, 2716 |
| `fog`,`near`,`far` | hex int, metres | `scene.fog=new THREE.Fog(th.fog,th.near,th.far)`; `camera.far=th.far+60` | 2717 |
| `hemi` | `[skyHex, groundHex, intensity]` | the one shared `HemisphereLight` | 2718 |
| `sun` | number | intensity of the one shared `DirectionalLight` (position fixed at world `(8,20,12)`) | 2718 |
| `amp` | metres (0 to 6) | hill amplitude in `heightFn` | 2578 |
| `slope` | m per m (glacier -0.007) | constant grade in `heightFn`; picker shows "downhill" when `<0` 7516 | 2578 |
| `ph` | radians | phase of the two sine waves in `heightFn` | 2578 |
| `patch` | `'oil'|'tar'|'sand'|'ice'|'water'|null` | lane patches: material `patchMaterial(kind)` 2756/2763, placement `genCourse` 3894, physics + feed text `stepRunner` 5158-5176 (unknown kind = "water" look and puddle behaviour). **Also changes RNG consumption in `genCourse`** (see 5.2) | |
| `weather` | `'dust'|'snow'|'rain'|null` | 1400-point `THREE.Points` cloud 2759-2761, moved every frame by `updateWeather` 8249 | |
| `hurdle` | key of table `H` in `buildTemplates` | jump-over obstacle look | 3109 |
| `bar` | key of table `B` | slide-under obstacle look | 3109 |
| `wall` | key of table `W` | blocking obstacle look; also `WALL_NAME[TH.wall]` in the "Ran into ..." feed text 5216 | 3109 |
| `paint` | key of `TRACK_PAINT` | 256x256 road canvas texture | 2733 |
| `line` | CSS colour | lane-line colour | 2736-2738 |
| `dash` | bool | dashed inner lines (8x64 alpha-tested texture); the two outer lines stay solid | 2736-2738 |
| `edge` | key of `EDGE_PAINT` | edge-wall texture 256x64 (`'ads'` 512x64, uScale 16); `EDGE_ALPHA[edge]` makes it cut-out; `'snowbank'` is 1.1 m high, others 0.9 m | 2740-2742 |
| `side` | `'flat'|'city'|'canyon'|'glacier'|'coast'|'dunes'|'rim'|'jungle'|'hills'|'shelf'` | off-road terrain shape `sideFn` 2579-2590 and ground colouring rules 2724-2728. Unknown value = flat at -0.02 | |
| `ground` | `[hexA, hexB]` | ground vertex colours, blended by value noise | 2721, 2729 |
| `dust` | `[r,g,b]` floats 0..1 | particle colour for foot dust, landings, smashes, quakes | 4714, 4745, 4752, 4864, 5068, 5069, 5095, 5181, 5183 |
| `card` | 2 CSS colours | only `card[1]` is read: tile swatch 7513, results header `--sky2` 6088. `card[0]` is unused | |
| `turns` | added at load: `THEMES.forEach(t=>t.turns=TURNS[t.id]||null)` | curvature list or `null` (straight) | 2556 |

Lookup: `const themeById=id=>THEMES.find(t=>t.id===id)||THEMES[0];` (2557). **Unknown ids silently become
`stadium`.**

### 1.3 TURNS (lines 2539-2555) and kappa (2558)
```js
// Turns: [centre (m), half-length (m), curvature (1/radius); + turns left, - turns right]. Heading never passes 90°, so no course doubles back on itself.
const TURNS={ ..., haiti:[[260,80,1/110],[560,80,-1/110],[860,90,1/120],[1160,80,-1/110]] };
function kappa(th,d){if(!th||!th.turns)return 0;let k=0;for(const [c,w,a] of th.turns){const u=(d-c)/w;if(u>-1&&u<1)k+=a*0.5*(1+Math.cos(Math.PI*u));}return k;}
```
- Each turn is a raised-cosine bump of curvature over `[c-w, c+w]`, peak `a` at the centre (minimum radius `1/a`).
- Heading change of one turn = `a * w` radians (integral of the bump). Haiti: 80/110 = 41.7°, then -41.7°, +43.0°, -41.7°.
- **Nothing enforces the 90° rule**; it is an authoring convention. Tightest existing: streets, R = 55 m, heading
  range -68.8° to +86.5° [measured]. Haiti heading range 0° to 43°, finish heading 1.3° [measured].
- Turn centres are absolute metres designed for 1500 m. With `TRACK=900` the finish line of Haiti sits inside
  turn 3 (finish heading 37.9° [measured]); with 700 it is on a straight.
- Things that quietly assume "mostly heading -Z": the weather particle box (world-axis aligned, 80 m wide in X,
  100 m deep in -Z around the camera, line 8253), the sun sprite (`camera + (-60,+22,-320)`, lines 8287/8321) and
  the fixed sun light direction.
- `kappa` is also gameplay: `stepRunner` pushes runners outward in bends,
  `r.x += kv*r.speed*r.speed*0.09*dt` (line 5169).
- Inside of a bend: the mapping `W(x,d)` folds over itself where `|x| > 1/|kappa|` (110 m on Haiti, 55 m on
  streets). Far scenery uses `nearTrack(p,min)` (2577) to reject spots that land near the course.

---------------------------------------------------------------------------------------------------

## 2. Geometry and coordinate conventions

### 2.1 World axes and units
- Units are metres. Y is up. Start line is the world origin. At the start the course runs toward **-Z**; track
  `+x` (right of the runner) is world **+X**. three.js right-handed, Y-up, same as glTF.
- Heading `t` (radians): positive = turned left (counter-clockwise seen from above).
  Forward = `(-sin t, 0, -cos t)`, right = `(cos t, 0, -sin t)`, back = `(sin t, 0, cos t)`.
- Blender equivalent for a straight-space model: Blender +Y = down-course (`d`), Blender +X = track right (`x`),
  Blender +Z = up. The glTF exporter turns that into glTF -Z forward, +X right, +Y up. So in a GLB:
  `x_track = X`, `d = -Z`, `height = Y`.
- Prop facing: `pm()` sets `rotation.y = ry + heading(d)`. A prop's local **+Z faces the oncoming runners**
  (the FINISH banner text is on BoxGeometry material index 4 = +Z, line 2750). `face=s=>-s*Math.PI/2`
  (2851, 2919) turns a +Z front toward the road from side `s` (`s=+1` is the right side).
- Extents **[measured]**, 1500 m lap, `d` from -90 to 1820: X from about -548 to +602, Z from +90 to -1739 over all
  themes; Haiti: X -425.5..0, Z -1680..+90, finish at `(-418.3, -1360.4)`. Float32 precision at 2 km is ~0.1 mm:
  no origin-rebasing needed.

### 2.2 Centreline (lines 2560-2577)
```js
const CL={d0:-200,step:1,n:0,x:null,z:null,t:null};
function buildCenterline(th){
  const n=Math.ceil((TRACK+700-CL.d0)/CL.step)+1; ...            // 2401 samples for 1500 m
  let px=0,pz=0,a=0;
  for(let i=0;i<n;i++){const d=CL.d0+i*CL.step;if(d<=0){CL.x[i]=0;CL.z[i]=-d;CL.t[i]=0;continue;}
    a+=kappa(th,d)*CL.step;px+=-Math.sin(a)*CL.step;pz+=-Math.cos(a)*CL.step;CL.x[i]=px;CL.z[i]=pz;CL.t[i]=a;}
}
const _w={x:0,z:0,t:0};
function cl(d){ ... }            // linear interpolation of x,z,t; extrapolates straight beyond both ends; returns the SHARED scratch object _w
function W(x,d,y,out){cl(d);out=out||new THREE.Vector3();return out.set(_w.x+Math.cos(_w.t)*x,y||0,_w.z-Math.sin(_w.t)*x);}
const heading=d=>cl(d).t;
const backDir=d=>{const t=cl(d).t;return {x:Math.sin(t),z:Math.cos(t)};};
function nearTrack(p,min){for(let d=-150;d<TRACK+500;d+=8){cl(d); ... if(dx*dx+dz*dz<min*min)return true;}return false;}
```
- Samples from `d=-200` to `TRACK+700`, step 1 m, explicit Euler integration (heading first, then position).
  `d<=0` is a straight run-in along +Z. To reproduce the curve outside the game, repeat this exact loop.
- `cl(d)` returns the shared `_w`: read it immediately. `W()` leaves `_w.t` = heading at `d` (used by `pm`).
- `W(x,d,y,out)` allocates a `Vector3` when `out` is omitted. `y` is absolute world height (callers add `Hf(d)`).
- Gotcha: `buildTemplates` declares a local `const W={...}` (walls table, line 3094) and `loadRig` a local
  `W=n=>...` bone helper; inside those functions the global `W()` is shadowed.

### 2.3 Heights
```js
function heightFn(th){return d=>{const e=smooth01(d/90)*smooth01((TRACK+30-d)/90);
  return e*th.amp*(0.62*Math.sin(d*0.0105+th.ph)+0.38*Math.sin(d*0.031+th.ph*1.7))+th.slope*clamp(d,-80,TRACK+400);};}   // line 2578
```
- `Hf(d)` (global, set in `buildWorld`): road height. Depends only on `d`; the road is flat across x.
  Two sines, wavelengths 598 m and 203 m, faded in over the first 90 m and out over the 90 m before `TRACK+30`.
  `|Hf| <= amp` (+ slope term). Max grade about `amp*0.018` (Great Wall amp 6: 10.5% [measured]; Haiti 3.8%).
- Gameplay use: runner Y (`placeModel` 5265), speed on slopes
  `t*=clamp(1-slope*1.8,0.82,1.2)` (5176), all pickups and obstacles.
- `Sf(x,d)` (global, from `sideFn(th)` 2579-2590): extra height for off-road ground and scenery only, never
  gameplay. Scenery ground height helper: `const gy=(x,d)=>Hf(d)+Sf(x,d);` (3008). `'city'` (used by Haiti):
  `(x)=>Math.abs(x)>7?0.18:0` (a 0.18 m sidewalk). Thresholds are 7 or 7.5 m in every variant.
- Menu elevation profiles are precomputed at load with `TRACK=1500`: `const PROF=THEMES.map(elevProfile)` (7510).

### 2.4 ribbon() (lines 2632-2637)
```js
function ribbon(xs,d0,d1,step,yfn,uvfn,colfn){
  const rows=Math.ceil((d1-d0)/step)+1,cols=xs.length; ...
  for(i..rows){const d=d0+i*step;for(j..cols){const x=xs[j],y=yfn(x,d);const wp=W(x,d,y,_rp); pos.push(..);const u=uvfn(x,d);uv.push(u[0],u[1]);if(colfn){const c=colfn(x,y,d);col.push(c.r,c.g,c.b);}}}
  for(...)idx.push(a,b,c,b,e,c);
  ... g.setIndex(idx);g.computeVertexNormals();return g;}
```
- `xs`: ascending track-x columns. `yfn(x,d)` returns absolute world Y. `uvfn(x,d)` returns `[u,v]`.
  `colfn(x,y,d)` returns a `THREE.Color` (optional `color` attribute).
- Indexed, shared vertices, `computeVertexNormals()`: **smooth shaded, not faceted**. Winding gives +Y normals
  for ascending `xs` (front side up; materials are `FrontSide`).
- One `BufferGeometry` for the whole length: a single bounding sphere, so never frustum-culled.

### 2.5 wallRibbon() (lines 2638-2643)
```js
function wallRibbon(x,d0,d1,step,yb,yt,hfn,uScale){ ... pos.push(wp.x,h+yb,wp.z,wp.x,h+yt,wp.z);uv.push(d/uScale,0,d/uScale,1); ... }
```
Vertical strip at track-x `x`, bottom `hfn(d)+yb`, top `hfn(d)+yt`; `u=d/uScale`, `v=0` bottom to `1` top.
Normals face +x for both sides, hence `side:THREE.DoubleSide` on the edge material.

### 2.6 Other helpers
- `mtx(x,y,z,rx,ry,rz,sx,sy,sz)` (2621): new `Matrix4` from position, Euler XYZ, scale (`sy`,`sz` default to `sx`).
- `pm(x,d,y,rx,ry,rz,sx,sy,sz)` (2631): same but placed on the track: `W(x,d,y)` and `ry + heading(d)`.
- `mergeGeos(parts)` (2622-2628): merges `{g,m,c}` parts into one non-indexed geometry with
  `position`, `normal`, `color` (flat colour per part). **Drops UVs.** Disposes the inputs.
- `mergeWithUV(parts)` (2803-2808): same but keeps `uv`.
- `instanced(geo,mat,items)` (2629): `InstancedMesh` from `[{m:Matrix4,c?:hex}]`; `c` goes to `instanceColor`.
- `canvasTex(w,h,draw,rx,ry)` (2615): `CanvasTexture`, `RepeatWrapping` both ways, `repeat.set(rx||1,ry||1)`,
  `anisotropy=MAXANISO` (`min(8, device max)`, line 2608), default trilinear mipmaps, `flipY=true`,
  `LinearEncoding`. `textTex(text,w,h,opts)` (2616) is a text label on top of it.
- `sharedGeo(key,make)` / `capGeo` (2644-2648): cached geometries flagged `userData.shared=true`.
- 2D canvas helpers `R` rect, `C` circle, `P` polygon, `L` line, `S` star (2147-2153); `vnoise(x,y)` value noise (2137).

### 2.7 UV conventions in use
| mesh | uv | meaning |
|---|---|---|
| road | `[x/6.6, d/6.6]` | 256 px tile every 6.6 m both ways (about 39 px per metre), mirrored across the centre line |
| ground | `[x/8, d/8]` | unused (vertex colours only, no map) |
| lane lines | `[0, d/4]` | dash pattern repeats every 4 m (55% painted) |
| edge walls | `[d/8, 0..1]` (`d/16` for ads) | 256 px = 8 m of wall |
| finish checker | `[(x+6)/12, (d-TRACK+0.75)/1.5]` | one 128x16 checker across the road |
| patches | `[xx/2, dd/2]` | 2 m tiles |
| boost pad | `[(xx-x+1.25)/2.5, (dd-d)/4]` | one tile per pad, texture scrolls via `boostTex.offset.y` |

Canvas textures are `flipY=true`; GLB textures loaded by GLTFLoader are `flipY=false` ImageBitmaps [measured]. Do not
put a GLB texture on game-generated geometry (or a canvas texture on GLB geometry) without flipping V.

### 2.8 Z-fight offsets already in use (metres above `Hf`)
ground under the road `-0.06` (for `|x|<7.2`) · road `0` · lane lines `+0.015` · city zebra `+0.018` ·
start/finish lines `+0.02` · runner blob shadow `+0.02` · patches `+0.025` · boost pads, trap disc, team ring `+0.03` ·
fire trail `+0.05` · jump pad box centre `+0.08` (0.16 thick). Camera near is 0.1 and far up to 480, so the
`+0.015` layers only hold up to roughly 150 m; fog hides the rest. A GLB road that keeps these layers must keep
its top surface at `Hf` (not above) and must not add its own coplanar decals at the same offsets.

---------------------------------------------------------------------------------------------------

## 3. buildWorld(th) in full (lines 2708-2762)

Module state (2674-2675):
```js
let world=null,TH=null,Hf=()=>0,Sf=()=>0,TPL=null,patchMat=null,weather=null,sunDisc=null,seaMesh=null;
const courseGroup=new THREE.Group();scene.add(courseGroup);
```
`world` = everything static for the theme. `courseGroup` = obstacles, boxes, pads, patches, coins, gems, traps,
bananas, fires. Both live in the single `scene`, which also holds the plaza and locker-room groups.

Sequence:
```js
function buildWorld(th){
  clearRace();courseClear();
  if(world){scene.remove(world);disposeTree(world);}
  if(scene.background&&scene.background.dispose)scene.background.dispose();
  world=new THREE.Group();scene.add(world);
  if(street){street.texA.dispose();street.texB.dispose();street.texC.dispose();street=null;}stadiumMats=[];for(const k in neonCache)delete neonCache[k];
  sunDisc=null;seaMesh=null;
  TH=th;buildCenterline(th);Hf=heightFn(th);Sf=sideFn(th);
  scene.background=skyTexture(th.sky);
  scene.fog=new THREE.Fog(th.fog,th.near,th.far);camera.far=th.far+60;camera.updateProjectionMatrix();
  hemi.color.setHex(th.hemi[0]);hemi.groundColor.setHex(th.hemi[1]);hemi.intensity=th.hemi[2];sun.intensity=th.sun;
  const D0=-90,D1=TRACK+320;
```
It leaves the course empty; every caller follows with `genCourse(seed)`.

| # | what | geometry | material / texture | draw calls |
|---|---|---|---|---|
| 1 | ground (2721-2731) | `ribbon(xs,D0,D1,6,...)`, 26 x-columns from -110 to +110 (16 columns, +-40, for `streets`), y = `Hf+Sf-(|x|<7.2?0.06:0)`; about 16k triangles | `MeshLambertMaterial({vertexColors:true})`, no texture; colours from `ground[0..1]` + side rules | 1 |
| 2 | road (2733-2734) | `ribbon([-6.6,0,6.6],D0,D1,3,(x,d)=>Hf(d),...)`, about 2.5k triangles | `MeshLambertMaterial({map:canvasTex(256,256,TRACK_PAINT[th.paint])})` | 1 |
| 3 | lane lines (2736-2738) | 5 ribbons, 0.08 wide (0.12 for the outer two), step 3, y `Hf+0.015` | dashed: `MeshBasicMaterial({map:8x64 canvas,transparent:true,alphaTest:0.5})`; outer or solid: `MeshBasicMaterial({color:th.line})` | 5 |
| 4 | edge walls (2740-2742) | 2 x `wallRibbon(s*6.95,D0,D1,3,0,0.9|1.1,Hf,8|16)` | `MeshLambertMaterial({map:256x64 (ads 512x64),side:DoubleSide,transparent:!!EDGE_ALPHA[edge],alphaTest:0.4|0})`, shared by both | 2 |
| 5 | start line (2745) | ribbon x -6..6, d -0.55..-0.25, y `Hf+0.02` | white `MeshBasicMaterial` | 1 |
| 6 | finish checker (2746-2747) | ribbon x -6..6, d `TRACK-0.75..TRACK+0.75` | `MeshBasicMaterial({map:128x16 checker})` | 1 |
| 7 | finish arch (2748-2751) | 2 posts `BoxGeometry(0.45,6.4,0.45)` at x +-6.7; banner `BoxGeometry(13.9,1.5,0.3)` at `Hf(TRACK)+6.2`, `rotation.y=heading(TRACK)` | `MeshLambertMaterial({color:0xdfe3ef})`; banner face +Z `MeshBasicMaterial({map:textTex('FINISH',512,64)})` (6-material array) | 2 + up to 6 |
| 8 | distance boards (2753) | one `Sprite` every 100 m (14 for 1500 m) at x -7.7, 1.8 m up, scale 2.4x0.9 | each its own `SpriteMaterial` + 256x96 text canvas (14 textures) | <= 14 |
| 9 | scenery (2754) | `buildScenery(th,D0,D1)`, see section 4 | | theme-dependent |
| 10 | obstacle templates (2755) | `TPL=buildTemplates(th)`; the 3 groups are parked in an invisible holder inside `world` (so `disposeTree(world)` frees them) | see section 5 | 0 |
| 11 | patch material (2756) | `patchMat=th.patch?patchMaterial(th.patch):null` (not in `world`) | Lambert, some with 64 or 128 px canvas | |
| 12 | weather (2758-2761) | `THREE.Points`, 1400 points, `frustumCulled=false` | `PointsMaterial({size:0.07..0.16,transparent:true,depthWrite:false})` | 1 |

All canvas textures: `RepeatWrapping`, anisotropy up to 8, trilinear, `LinearEncoding`, `flipY=true`.
Texture sizes are tiny: 8x64 to 256x256 for the base world; the biggest in the game are the three 512x1024 facade
atlases of `streets`.

### 3.1 What frees what
```js
function disposeTree(o){o.traverse(n=>{if(n.geometry&&!n.geometry.userData.shared)n.geometry.dispose();
  const ms=n.material?(Array.isArray(n.material)?n.material:[n.material]):[];
  ms.forEach(m=>{if(m.userData&&m.userData.shared)return;if(m.map&&!m.map.__shared)m.map.dispose();m.dispose();});});}   // line 2649
function courseClear(){pads.forEach(p=>{if(p.type==='boost')p.mesh.geometry.dispose();});while(courseGroup.children.length)courseGroup.remove(courseGroup.children[0]);
  obstacles=[];boxes=[];patches=[];pads=[];coins=[];gems=[];traps=[];coinIM=null;}                                         // line 3826
function clearRace(){ clearBubbles();svClear();zdClear();fcClear(); runners.forEach(r=>{scene.remove(r.m.root);disposeModel(r.m);}); ...bananas, rockets, fx, fires removed...; PN.list.length=0;PA.list.length=0;}   // 3827-3832
```
- `disposeTree(world)`: every geometry not flagged `geometry.userData.shared`, every material not flagged
  `material.userData.shared`, and that material's **`map` only** unless `map.__shared`. Other maps
  (`normalMap`, `emissiveMap`, `alphaMap`, `aoMap`, `lightMap`) are never disposed.
- `courseClear()`: only boost-pad ribbon geometries are disposed. Obstacle clones share template geometry and
  materials (freed with `world`). Boxes, coins, gems, traps, jump pads use shared geometry and materials.
- Existing leaks (not caused by a new theme, but do not copy the pattern): patch ribbon geometries are never
  disposed, and `patchMat` plus its canvas texture leak on each `buildWorld` (it is not in the `world` tree).
  `renderer.info.memory.geometries` rose 53 -> 275 while cycling the 15 themes once [measured].
- `scene.background` (the sky gradient texture) is disposed at the top of `buildWorld`, except when the locker or
  plaza has swapped it for a `THREE.Color` (see 7.6).
- Three recovers from disposing something still in use (it re-uploads on next render), so a wrong `shared` flag
  costs time, not correctness.

### 3.2 Who calls buildWorld
| line | caller | when |
|---|---|---|
| 8326 | boot | `buildWorld(themeById('stadium'));genCourse(7);` (always stadium, regardless of the saved track) |
| 7515 | track picker tile | `if(TH!==th){buildWorld(th);genCourse(7);}` (while the locker room is active) |
| 3949 | `startRaceFromGo` | only `if(th!==TH||TRACK!==lapLen)` |
| 7667 | lobby render | host changed the room's track |
| 7724 | `toMenu` | back from a race: `if(TH!==th)buildWorld(th);genCourse(7);` with `th=themeById(selTrack)` |

`buildWorld` is synchronous and runs on the main thread during a tap. A GLB must never be parsed or bent inside
it synchronously on first use; see section 8.

---------------------------------------------------------------------------------------------------

## 4. Scenery

### 4.1 buildScenery(th,D0,D1) (lines 3006-3062)
```js
function buildScenery(th,D0,D1){
  const vc=new THREE.MeshLambertMaterial({vertexColors:true});
  const gy=(x,d)=>Hf(d)+Sf(x,d);
  buildLandmarks(th,D0,D1,vc,gy);
  if(th.id==='streets')buildStreets(D0,D1);
  if(th.id==='haiti')buildHaiti(D0,D1,vc,gy);
  if(th.id==='stadium'){...}  if(th.id==='city'){...}  if(th.id==='canyon'){...}  if(th.id==='glacier'){...}  if(th.id==='coast'){...}
}
```
- Dispatch is by **`th.id` string compare**, inline. `buildLandmarks` (2917-3005) holds giza, sahara, grandcanyon,
  amazon, greatwall, paris, outback, antarctica, also by `th.id`. A theme with no branch gets no scenery at all
  (just ground, road, walls, arch, boards).
- `vc` = one shared vertex-colour Lambert material for most merged props. `D0=-90`, `D1=TRACK+320`.
- Placement idiom: walk `d` with random steps, both sides `[-1,1].forEach(s=>...)`, push `{m:pm(x,d,gy(x,d),...),c}`
  into an array, then `world.add(instanced(geo,mat,items))`. One merged low-poly geometry per prop type
  (`mergeGeos`), one `InstancedMesh` per type: one draw call per prop type, regardless of count.
- Randomness is `Math.random()` (not seeded): scenery differs per build and per client. Only the course is seeded.
- Far landmarks: `spreadFar(D0,D1,n,xmin,xmax,clear,side)` (2914) and
  `aheadSpots(starts,dists,clear,spacing)` (2916, puts a landmark straight ahead of chosen points, e.g. the Eiffel
  tower and Uluru). Those two use `fog:false` materials so they show through the fog, but they must still be
  inside `camera.far = th.far+60`.
- `sunSprite(size,inner,outer)` (2910) and `seaPlane(color,emissive,y)` (2912) set the globals `sunDisc`, `seaMesh`.

### 4.2 buildHaiti(D0,D1,vc,gy) (lines 2850-2891), the newest builder
| element | geometry | instances / spacing | x range | material |
|---|---|---|---|---|
| house bodies | unit `BoxGeometry` scaled `(w 7-10, h 6.4-8.6, dep 7-9)` | back to back, gap 0.3-2.2 m, both sides, D0..D1 | front at 10.2-11.4 | `MeshLambertMaterial({map:128x128 facade canvas})` + per-instance pastel colour |
| roofs | 4-sided `ConeGeometry` | one per house | | `MeshLambertMaterial({flatShading:true})` + instance colour |
| balconies | `mergeGeos` of 16 boxes | 75% of houses | | shared `vc` |
| market stalls | 3 merged variants (counter, pole, 8-colour umbrella cone, 8 fruit spheres) | every 9-20 m per side, 30% skipped, from d=20 | 8.3-9.2 | `vc` |
| palms | `palmGeo()` (2905) | every 16-34 m per side | 8.4-9.6 | `vc` |
| utility poles | merged cylinder + crossbar + transformer | every 46 m per side | 7.7 | `vc` |
| flag poles + flags | cylinder; `PlaneGeometry(1,1)` scaled 1.2x0.8 | every 28-60 m per side | 9.9 | Lambert grey; `MeshLambertMaterial({map:haitiFlagTex() 96x64,side:DoubleSide})` |
| bunting | `PlaneGeometry(15.4,0.9)` across the road at `Hf+6.6` | every 150 m from d=70, individual meshes | 0 | `MeshBasicMaterial({map:256x32,transparent:true,alphaTest:0.4,side:DoubleSide})` shared |
| hills | `ConeGeometry(1,1,10,4)` scaled r 45-80, h 30-55, vertex-colour gradient | every 60-100 m, both sides, to D1+260, skipped if `nearTrack(...,r+16)` | 95-150 | `MeshLambertMaterial({vertexColors:true,flatShading:true})` |
| hill houses | unit box, 40 per hill | | on the hills | `MeshLambertMaterial({})` + instance colour |

Haiti world totals **[measured]**: 60 meshes, 12 `InstancedMesh` with 3,863 instances, 272,140 triangles, 44 materials,
26 textures, all textures <= 256x256.

### 4.3 Other builders worth copying from
- `buildStreets` (2811-2845): buildings merged into 3 big meshes with UVs remapped into a 512x1024 "fans in the
  windows" atlas (`facadeAtlas`, 3 frames, swapped per frame for animation), an instanced crowd, lamps, banners,
  bunting and neon signs as individual planes. Sets the global `street={texA,texB,texC,mats,t,ppl,bodies,heads}`.
- stadium (3012-3021): stands are plain boxes positioned with `position.set(s*(10+t*4),hgt/2,MID)`, which only works
  because stadium has no turns. Do not copy that for a curved track.
- city (3022-3032): includes a road decal made with `ribbon()` (zebra crossings at `Hf+0.018`).

### 4.4 Culling, LOD, view distance
- No LOD, no distance culling, no chunking anywhere in scenery.
- `InstancedMesh` is never frustum-culled (r128 constructor sets `frustumCulled=false`). The whole 1.9 km of
  instanced props is sent to the GPU each frame. Rendered triangles are therefore nearly constant along the track
  (Haiti 297k-306k at four camera spots [measured]).
- Plain `Mesh` objects are culled per object by three (bounding sphere), which is why banner planes and obstacle
  clones drop out when off-screen.
- View distance: `Fog(th.fog, th.near, th.far)` with near 28-80 and far 170-420 (Haiti 70 / 340);
  `camera.far = th.far + 60`; camera near 0.1.
- Ground is only 110 m wide each side (40 m on streets); the sky gradient's bottom colour is close to the fog
  colour, and houses or hills hide the ground edge.

### 4.5 Per-frame work on scenery (tick, lines 8276-8323)
- `animateStadium(now)` (2892): bobs the crowd texture offsets of `stadiumMats`.
- `animateStreet(dt,focusD)` (2893-2903): swaps facade atlas frames and rewrites instance matrices of the crowd, but
  only for people between `focusD-12` and `focusD+140` (binary search on a list sorted by `d`).
- `updateWeather(dt,now)` (8249): moves 1400 points on the CPU and wraps them in a box around the camera.
- `sunDisc` is re-positioned relative to the camera each frame (8287, 8321).
- Menu and lobby fly-through (8280-8292): camera glides along the track at 9 m/s,
  `d=(menuT*9)%(TRACK-100)`, and calls `animateStreet(dt,d)`.
- Hook points for a new animated theme: the race branch at line 8319
  (`animateStadium(now);animateStreet(dt,player.d);`) and the menu branch at line 8285. Each animator starts with
  a guard (`if(!street)return;`) and its state is reset in `buildWorld` (line 2713). Follow that pattern.

---------------------------------------------------------------------------------------------------

## 5. Obstacles and course

### 5.1 buildTemplates(th) (lines 3064-3110)
```js
const H={sawhorse,track,cones,log,drift,pots,dune,bamboo,baskets,driftwood};   // hurdles: jump over
const B={hazard,scaffold,beam,icebeam,vines,gate,flagbanner,bunting};          // bars: slide under
const W={block,bus,boulder,iceblock,limestone,moss,taptap,crates};             // walls: go around
return {hurdle:H[th.hurdle](),bar:B[th.bar](),wall:W[th.wall]()};
```
- Each entry returns a `THREE.Group` of several `Mesh` objects with their own materials and small canvas textures.
  Origin = lane centre on the ground; local +Z faces the oncoming runner; fits one 3 m lane (about 2.8 m wide).
- Size contracts implied by the collision code:
  - hurdle: top below about 0.75-0.8 m (a jump clears when `r.y >= 0.75`; jump apex is about 1.63 m).
  - bar: posts at x = +-1.35 (helper `posts`), board centre at y = 1.84, 0.62 tall (helper `board`): clear space
    under about 1.5 m for the slide.
  - wall: about 2.8 x 2.3 m, 0.7-1.0 m deep; the collision plane is 0.55 m in front of `o.d`.
- A missing key throws (`H[th.hurdle] is not a function`) inside `buildWorld`. New keys are added to these three
  tables; a new wall key should also get a `WALL_NAME` entry (line 2538; fallback text is "a wall").
- Draw-call cost: each obstacle on the course is `TPL[type].clone()` (shares geometry and materials but every child
  mesh is its own draw call). `baskets` = 28 meshes, `taptap` = 5 meshes with a 6-group multi-material box.
  Course mesh count **[measured]**: stadium 426, canyon 250, city 520, haiti **1598**.
  For a GLB obstacle: merge to one mesh with one atlas material per obstacle type.

### 5.2 genCourse(seed) (lines 3877-3911)
Deterministic from `seed` via `mulberry32` (online host sends the seed in the `go` message; the menu backdrop uses
seed 7). Placement is in track coordinates, per lane:
- Item-box rows: every 110 m from d=75 to `TRACK-40`, 4 boxes per row at `Hf+1`.
- Obstacle rows: start d=48, step `17+rng*14-diff*4` m (`diff=min(1,d/TRACK*1.25)`), skip within 7 m of a box row,
  35% of rows dropped. Row kind: all 4 lanes hurdles (7-12%), all 4 lanes bars (5-7%), otherwise 1 or 2 random lanes
  with hurdle 42% / bar 26% / wall 32%. Each obstacle is `{id,type,x:LANES[i],d,w:2.8}` then
  `o.mesh=TPL[o.type].clone();o.mesh.position.copy(W(o.x,o.d,Hf(o.d)));o.mesh.rotation.y=heading(o.d);` (3892).
- Patches (only if `TH.patch`): every 38-78 m, one lane, 8-16 m long, 2.7 m wide ribbon at `Hf+0.025`.
- Pads: jump pad 11 m before 45% of walls; plus a boost (62%) or jump pad every 40-80 m.
  Boost = 2.5 x 4 m ribbon; jump = `BoxGeometry(2.5,0.16,2.5)`.
- Coins: lines of six, 2.6 m apart, every 24-46 m, one `InstancedMesh` (`coinIM`). Gems above jump pads and every
  300-450 m. Traps: every 85-180 m, kind `TRAP_BY_THEME[TH.id]||'mine'` (line 3841; Haiti has no entry).
- Counts for 1500 m, seed 7 **[measured]**: 81 obstacles, 52 boxes, 23 pads, 233 coins, 18 patches, 16 gems, 5 traps.
  For 900 m: 46 obstacles; 700 m: 35.
- **RNG coupling**: the patch loop runs only when `TH.patch` is set and consumes random numbers, so everything
  generated after it (pads, coins, gems, traps) differs between a theme with `patch` and one without
  (compare stadium: 25 pads / 221 coins vs. others: 23 / 233). Online peers must agree on the theme definition.
- Zombie Defense hides near obstacles with `o.mesh.visible=false` (line 4109), so each obstacle must keep its own
  `Object3D` in `o.mesh`.

### 5.3 Collision shapes (all numeric, `stepRunner` 5153-5208, `collide` 5209-5222)
| thing | test |
|---|---|
| lane limit | `r.x=clamp(...,-HALF,HALF)` with `HALF=6.1` |
| any obstacle | same lane if `|r.x-o.x| <= o.w/2+0.3` (= 1.7); ignored while `r.phase>0` or `r.leaping` |
| hurdle | when `d` crosses `o.d`: trip if `r.y<0.75` |
| bar | when `d` crosses `o.d`: knock unless `r.slide>0` (slide lasts 0.85 s) |
| wall | plane at `o.d-0.55`: if crossed with `r.y<2.4` the runner is stopped there (`r.d=front`, speed <= 2) |
| item box | `|dd|<=0.6`, `|dx|<1.1`, `r.y<2.2` |
| pad | `d` in `[p.d,p.d+p.len]`, `|dx|<1.3`, `r.y<0.35` |
| patch | `d` in `[p.d,p.d+p.len]`, `|dx|<1.35`, `r.y<0.1` |
| trap | `|dd|<=0.85`, `|dx|<=0.85`, `r.y<0.45` |
| coin | `|dx|<1.0`, `dd` in `[-1.5,1.2]`, height window |
| runner vs runner | `separate()` 5238: pushes apart within 0.9 m along and 0.75 m across |

Hero perks bypass some tests: `warrior` (Kapwa, the only hero switched on in `HERO_OUT`) smashes through walls
(`smashFx(o)` 4864 is a particle burst only; the wall mesh stays in place), `dwarf` runs under bars, `elf` ignores
patches. Bots read the same arrays (`aiThink` 5109-5147). Start grid: `x=-5.25+idx*(10.5/max(1,n-1))` at `d=0` (3926).
Laps: at `d>=TRACK` the runner is wrapped, `r.d-=TRACK` (5207): the course is not a loop, the runner teleports back to
the start line behind a screen flash (`newLap` 5229).

---------------------------------------------------------------------------------------------------

## 6. Camera, lighting, renderer

### 6.1 Renderer and scene (lines 2604-2613)
```js
const renderer=new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
const MAXANISO=Math.min(8,renderer.capabilities.getMaxAnisotropy?renderer.capabilities.getMaxAnisotropy():1);
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(62,1,0.1,420);
const hemi=new THREE.HemisphereLight(0xffffff,0x444444,1);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffffff,0.7);sun.position.set(8,20,12);scene.add(sun);
```
- [measured] `outputEncoding=3000` (Linear), `toneMapping=0` (none), `shadowMap.enabled=false`,
  `physicallyCorrectLights=false`, WebGL2, pixel ratio capped at 2, MSAA on, canvas = full window.
- **No shadows at all** (runners have a blob-shadow disc). No environment map. Two lights total.
  Sun direction is fixed in world space: from +X, +Y, +Z (behind-right of the start line).
- **There is no lite / phone quality mode.** Settings (`SET`, line 4562) are only audio, chat, cape, weapons.
  `isTouch` (7731) only changes controls. Phones render the same scene at up to 2x pixel ratio.
- A second small renderer `pv` (3710) draws the menu hero preview; `?studio=1` turns on sRGB output, ACES tone
  mapping and shadows for that preview only ("Races are not affected", line 3717).
- Particles: two custom `ShaderMaterial` point systems, 900 points each (2652-2669), not affected by fog.

### 6.2 Race camera, followCam(dt) (lines 8257-8273)
```js
let dist=10.5,ht=4.6;if(state==='finished'||state==='results'){dist=5.2;ht=2.1;}
if(state==='countdown'){dist=6;ht=2.3;}
if(RACE&&RACE.zd&&state!=='finished'&&state!=='results'){dist=11;ht=12.5;}
// camera lives in track coordinates (across, back along the course, height) so it follows the curves
const tx=(...?0:px*(behind?0.6:1))+Math.sin(camAng)*dist,ty=py+ht+player.y*0.45-(player.slide>0?0.5:0),tb=Math.cos(camAng)*dist;
...
W(camL.x,player.d-camL.b,camL.y,camera.position);
const a=W(px,player.d,py+1.2),b=W(player.x*0.8,player.d+10,Hf(player.d+10)+1.3+player.y*0.3);
lookAt.copy(a).lerp(b,ahead);
const fovT=66+(player.boost>0?9:0)+clamp((player.speed-BASE)*0.4,-4,6);camera.fov+=(fovT-camera.fov)*Math.min(1,dt*4);
camera.lookAt(lookAt);
if(shake>0){shake=Math.max(0,shake-dt);camera.position.x+=rand(-1,1)*shake*0.35;camera.position.y+=rand(-1,1)*shake*0.35;}
```
- Chase camera: 10.5 m behind, 4.6 m above the player, x follows 60% of the player's x; looks 10 m ahead at
  `Hf+1.3`. Smoothing `k=min(1,dt*6)`.
- FOV: 66 base, +9 while boosting, -4..+6 with speed; eased. Menu fly-through uses 62; locker 58; plaza 60.
- `camAng` orbit: countdown starts at `PI*0.85` (camera in front, looking back toward and past the start line) and
  eases to 0 by GO; after the finish it rises to `PI*0.92` (camera 5.2 m in front of the player looking back).
- Zombie Defense: camera 12.5 m above, 11 m back: overhead banners or arches lower than that get in the picture.
- Shake: `shake` seconds, decays 1/s, jitters position by up to `shake*0.35` m in x and y.
- The camera stays within roughly `|x| <= 11` of the centreline and 2-17 m above the road. Nothing closer than the
  edge walls (6.95 m) should be solid at camera height near the start and finish.

### 6.3 Light levels to design against
Lambert in r128 = per-vertex lighting, `albedo * (hemisphere + sun * N.L)`, no tone mapping, clipped at 1.
Haiti numbers: hemisphere sky `0xfff4e0 * 0.88`, sun `0.75 * 0.81` on flat ground: **about 1.49 x albedo on up-facing
surfaces** [measured]. Walls facing away from the sun get about 0.5-0.75 x.

---------------------------------------------------------------------------------------------------

## 7. Where tracks are listed to the player, and every place to touch for id `newtrack`

### 7.1 Automatic (iterate THEMES, no edit needed)
| line | what |
|---|---|
| 2556 | `THEMES.forEach(t=>t.turns=TURNS[t.id]||null)` |
| 2597 | saved pick: `let selTrack=store.get('flagdash-track')||'stadium';if(!THEMES.some(t=>t.id===selTrack))selTrack='stadium';` |
| 7510-7517 | track picker: `PROF=THEMES.map(elevProfile)`; `renderTrackTiles()` builds one tile per theme (icon or gradient swatch + elevation SVG); tap = `if(selTrack!==th.id){selTrack=th.id;store.set('flagdash-track',th.id);refreshMenu();if(TH!==th){buildWorld(th);genCourse(7);}}` |
| 7589 | Race Desk summary: `$('pkTrack').textContent=themeById(selTrack).name;setIco($('pkTrackIc'),icoOf('trk',selTrack),'🛣️')` |
| 7620 | online lobby: one button per theme in `#lobbyTracks` |
| 7678 | Quick Race: `pick(THEMES.map(t=>t.id).filter(id=>THEMES.length<2||id!==quickLast))` |
| 6072 | Grand Prix: 4 random distinct themes |
| 5319 | "Find a Race" matchmaking host: `trk:pick(THEMES.map(t=>t.id))` |
| 6484 | daily task "Finish a race on X": `THEMES[Math.floor(rng()*THEMES.length)].id`, seeded by the day. Adding a theme changes which track today's task names (once, on release day) |
| 4279, 4301, 4329 | Zombie Defense, Survival, Flag Challenge start on `selTrack` |
| 5669-5671, 4309 | personal bests stored under `'flagdash-pb-'+TH.id` and `'flagdash-svbest-'+TH.id` |
| 8557 | play log sends `TH.id` to Supabase `fd_log_play` (id must match `^[a-z0-9-]{1,16}$`) |

Leaderboards (`glbSubmit`, 6622) are keyed by period, not by track: nothing to do. Supabase schema needs no change.

### 7.2 Required edits (the game throws or the track is unusable without them)
| line | edit |
|---|---|
| 2476-2536 | add the `THEMES` entry (all fields of 1.2; `region` optional) |
| 2676-2703 | `paint` must be a key of `TRACK_PAINT` (add a painter, or reuse one) |
| 2684-2694 | `edge` must be a key of `EDGE_PAINT`; add to `EDGE_ALPHA` (2704) if the texture has holes |
| 3064-3109 | `hurdle`, `bar`, `wall` must be keys of `H`, `B`, `W` in `buildTemplates` |

(Those four tables are still read even if the GLB replaces the procedural road, unless the new code skips them.)

### 7.3 Optional tables with fallbacks
| line | table | fallback if absent |
|---|---|---|
| 2540-2555 | `TURNS.newtrack=[[centre,halfLen,curvature],...]` | straight track, minimap hidden |
| 2538 | `WALL_NAME[<wall key>]` | "a wall" |
| 2579-2590 | new `side` branch in `sideFn` (+ ground colour rule 2724-2728) | flat ground at -0.02 |
| 2763-2769 | new `patch` kind in `patchMaterial` (+ feed text 5159, physics 5165/5175) | looks and behaves like water |
| 3010-3012 | `if(th.id==='newtrack')buildNewtrack(D0,D1,vc,gy);` in `buildScenery` | no scenery |
| 3841 | `TRAP_BY_THEME.newtrack` (kinds in `TRAP_KINDS` 3842) | `'mine'` (Haiti currently uses this fallback) |
| 4524-4526 | `TRACK_MUSIC.newtrack` (file `music/<name>.mp3`) | `'race-to-the-finish'` (Haiti currently uses this fallback) |
| 6087 | `TRACK_ART.newtrack` emoji for the results header | `'🏁'` |
| 2412 | add `trk_newtrack` to the `ICO` name set **and** ship `img/icons/trk_newtrack.webp` (existing ones are 256x256 RGBA webp, 11-23 KB) | tile shows the gradient + elevation swatch; results header has no picture |
| 4574, 8298 | crowd audio is hard-coded to `TH.id==='streets'||TH.id==='stadium'` | no crowd loop |
| 6492-6499 | `CHALLENGES` (fixed `trk` ids) | none uses the new track |
| 7797-7809 | `RIVALS` (fixed `trk` ids) | none uses the new track |
| 3709 | build label `'build 14'` | convention: bump on each release |

### 7.4 Hard-coded ids that need no change
5286 `NET.cfg` default `trk:'stadium'`; 8326 boot world; 8628 onboarding forces `selTrack='stadium'`;
2722 `th.id==='streets'` narrow ground; 5701 results text says "1,500 m" for every race; the `ads` edge texture says
"1500 M".

### 7.5 Online and storage side effects
- `go.trk` travels in the start message (5364, 5379) and `themeById` falls back to stadium for unknown ids, so a peer
  on a cached older build would race the same seed on a different theme (different `Hf`, different course after
  the patch loop). Not new, but real on release day.
- `localSave()` (5480) syncs every `flagdash-*` key to the account, including the new `flagdash-pb-newtrack`.
- Project convention (HANDOFF.md): keep `PLAN.md` / `NEXT-STEPS.md` updated when a feature lands.

### 7.6 Existing bug: stale sky, fog and lights after using the track picker  [measured]
- The Race Desk lives in the locker room. `locker.enter()` (8199-8202) and `plaza.enter()` (7953) save
  `{bg:scene.background,fog:scene.fog,hc,hg,hi,si,far:camera.far}` and `exit()` (8206, 7962) restores them.
- The picker calls `buildWorld(th)` while the locker is active. `buildWorld` writes the new theme's background, fog,
  hemisphere colours, sun and `camera.far` straight into the scene (2716-2718).
- `startRaceFromGo` then calls `locker.exit()` (3944), which restores the values saved for the previous theme, and
  skips the rebuild because `th===TH` and `TRACK` is unchanged (3949).
- Probe result: boot (stadium) -> tap Haiti tile -> `startOffline()`: `TH.id==='haiti'` but fog
  `0x1d2558 / 80 / 300`, hemisphere `0xdfe6ff / 0x40302a / 0.95`, sun 0.7, `camera.far` 360 (all stadium values)
  and a night sky; screenshot `/tmp/claude-0/s/725405850043/scratchpad/tracksys/race-haiti.png`.
  It stays wrong for every "race again" on that track. It corrects itself after any path that rebuilds outside
  the locker (Quick Race, Grand Prix, a different lap count, returning from a race on another track). The sky
  texture created by the picker's `buildWorld` is also leaked.
- Not fixed here (task is read-only). Smallest fixes: in `buildWorld`, when `locker.active` or `plaza.active`,
  write the new look into that object's `saved` record instead of the scene; or apply the theme look in a small
  `applyThemeLook(TH)` called by `startRaceFromGo` right after `locker.exit()`.

---------------------------------------------------------------------------------------------------

## 8. Existing GLB usage and a safe async pattern for a track GLB

### 8.1 What loads GLBs today
- **Only heroes.** No theme loads any model; all track art is procedural.
- `HERO3D` (3424-3438): `{url:'models/<hero>.glb',rig:true,...}`. `loadHero3D(id)` (3443) forwards rigged heroes to
  `loadRig(id)` (3529-3541). Both guard with
  `if(!H||H.busy||H.scene||H.fail||typeof THREE.GLTFLoader!=='function')return;H.busy=true;`
- Lazy and non-blocking: `buildModel` ends with
  `if(HERO3D[key]){if(hero3dReady(HERO3D[key]))(HERO3D[key].rig?attachRig:attachHero3D)(out,key);else loadHero3D(key);}` (3413).
  The procedural "simple runner" stands in until the file arrives; `rigReady(id)` (3542-3544) then swaps the model
  into runners already on screen, inside `try{}`.
- Cache: the parsed scene stays in `HERO3D[id].scene` for the session; each runner gets `cloneRig(H.scene)`.
  Shared resources are flagged so the dispose helpers skip them:
  `mesh.geometry.userData.shared=true`, `mat.userData.shared=true`, `map.__shared=true`.
- Material conversion (3531-3533):
```js
const map=mesh.material.map;if(map){map.encoding=THREE.LinearEncoding;map.__shared=true;}
const mat=...new THREE.MeshLambertMaterial({map,skinning:true});mat.userData.shared=true;mesh.material.dispose();mesh.material=mat;
```
- Failure is silent: `()=>{H.busy=false;H.fail=true;}` and the stand-in stays.
- Hero files [measured with glbinfo.mjs]: about 21k triangles, one 1024x1024 webp texture, 0.8-2.0 MB each,
  `extensionsRequired:["EXT_texture_webp"]`, float positions, material `doubleSided:true`.
  `warrior_hd.glb` (home screen only): 150k triangles, 6.7 MB, `KHR_mesh_quantization`.
- Pipeline tool: `tools/3d/prep.mjs` (gltf-transform: drop animations and extra maps, weld + simplify to 22k
  triangles with meshoptimizer, webp 1024).
- Cache busting is manual: `fetch('models/anims.json?v=6')` (3520). GLB URLs carry no version.
- Deployment is GitHub Pages from `main` (HANDOFF.md); assets are relative URLs.

### 8.2 What GLTFLoader r128 hands you [measured on models/warrior.glb]
| property | value | consequence here |
|---|---|---|
| material | `MeshStandardMaterial`, `metalness:1, roughness:1` when the file gives no factors, `side:DoubleSide` if `doubleSided` | swap to Lambert or Basic; near-black otherwise |
| `map.encoding` | `sRGBEncoding` (3001) | set `LinearEncoding` before first render (else `material.needsUpdate=true`) |
| `map.flipY` | `false`, image is an `ImageBitmap` | UV origin top-left; do not mix with canvas textures |
| `map.anisotropy` | 1 | set `MAXANISO` for ground-like surfaces |
| `map.wrapS/T` | Repeat by default (from the sampler) | fine for tiling |
| `baseColorFactor` | copied into `material.color` unchanged | glTF stores it linear; with this pipeline it shows as-is, so a Blender colour appears darker than picked. Use `color.convertLinearToSRGB()` (exists in r128) or bake colour into the texture |
| `COLOR_0` | sets `material.vertexColors=true` on a cloned material | values are shown as-is (store display-space values) |
| `alphaMode` | MASK -> `alphaTest=alphaCutoff`; BLEND -> `transparent:true, depthWrite:false` | prefer MASK (cut-out) to avoid sorting problems |
| `KHR_materials_unlit` | `MeshBasicMaterial` | supported |
| no `NORMAL` attribute | loader switches to `flatShading` | lost when swapping to Lambert; always export normals |
| Draco / Meshopt / KTX2 | no decoder on the page | file fails to load; do not use |
| frustum culling | `mesh.frustumCulled=true` | works per node if bounding spheres are right |

### 8.3 Recommended shape of a GLB track (derived from the constraints above)
1. **Author in straight track space** (X across, -Z along = `d`, Y = height above the road) and bend in JS at load
   through `W(x,d,Hf(d)+y)`. This is the only way one file serves the 1500, 900 and 700 m worlds and any future
   change to `TURNS` or `amp`. Rotate normals by the local heading:
   `n' = (nx*cos t + nz*sin t, ny, -nx*sin t + nz*cos t)`.
2. **Tessellate along the course**: edge loops every <= 3 m on the road (the procedural road uses 3 m; error at 3 m
   is about 1 cm sideways at R=110 and 1 mm vertically at amp 2.2), <= 6 m on ground strips.
3. **Keep the bent strip narrow**: `|x|` well below the tightest radius (Haiti 110 m; streets 55 m). Put far hills
   and landmarks in by code with `spreadFar` / `aheadSpots` / `nearTrack`, or as rigid nodes.
4. **Rigid props stay rigid**: houses, stalls, vehicles should be separate nodes placed with
   `pm(x,d,gy(x,d),0,ry,0)` or instanced with `instanced(geo,mat,items)`, not bent (bending shears them).
   Use a prop-kit GLB (one mesh + one atlas material per prop) and reuse the `buildHaiti` placement idiom.
5. **Chunk long meshes** (about 100 m pieces) and call `geometry.computeBoundingSphere()` after bending so three
   can cull them; a single 1.9 km mesh is always drawn. For instanced props either accept "always drawn" (keep them
   low-poly) or bucket them by `d` and toggle `bucket.visible` by distance from the camera.
6. **Anchor start and finish pieces by code** (`d=0` and `d=TRACK`), since `TRACK` varies. Coverage needed:
   `d` from -90 to `TRACK+320`. A 1500 m file used on a 900 m lap simply continues past the finish.
7. **Keep the procedural road as the fallback** that is visible until the GLB arrives, then hide or remove it.
   Lane lines, start line, checker, arch, boards and all course items can stay procedural: they are positioned by
   `Hf`, so they match any bent road whose top is at height 0 in straight space.
8. **Road surface height 0 in straight space, flat across x for |x| <= 6.6** (gameplay assumes it). Curbs or sidewalks
   start beyond 6.95 (edge wall position) and should agree with the theme's `sideFn` if procedural props remain.

### 8.4 Async loading pattern that matches the house style (sketch, not in the repo)
```js
// next to HERO3D
const TRACK3D={newtrack:{url:'models/tracks/newtrack.glb?v=1'}};      // + scene, busy, fail, wait[]
function loadTrack3D(id,cb){const T=TRACK3D[id];if(!T||T.fail||typeof THREE.GLTFLoader!=='function')return;
  if(T.scene){cb(T);return;}(T.wait=T.wait||[]).push(cb);if(T.busy)return;T.busy=true;
  new THREE.GLTFLoader().load(T.url,g=>{const swap=new Map();
    g.scene.traverse(o=>{if(!o.isMesh)return;let m=swap.get(o.material);
      if(!m){const old=o.material,map=old.map;if(map){map.encoding=THREE.LinearEncoding;map.anisotropy=MAXANISO;map.__shared=true;}
        m=new THREE.MeshLambertMaterial({map,vertexColors:!!o.geometry.attributes.color,side:old.side,alphaTest:old.alphaTest||(old.transparent?0.5:0)});
        m.userData.shared=true;swap.set(old,m);old.dispose();}
      o.material=m;o.geometry.userData.shared=true;});
    T.scene=g.scene;T.busy=false;T.wait.splice(0).forEach(f=>{try{f(T);}catch(e){}});},
    undefined,()=>{T.busy=false;T.fail=true;});}

// at the end of buildWorld(th), after buildScenery:
if(TRACK3D[th.id]){const myWorld=world,myLen=TRACK;
  loadTrack3D(th.id,T=>{if(world!==myWorld||TH!==th||TRACK!==myLen)return;   // player moved on; the parse stays cached
    const inst=bendTrack(T.scene);        // NEW geometries (not flagged shared) -> freed by disposeTree(world)
    world.add(inst);standIns.forEach(o=>{o.visible=false;});});}
```
Rules the sketch encodes:
- Never block `buildWorld` or `startRaceFromGo`; the race may start on the stand-in and the GLB pops in.
- Capture `world` and `TRACK` and re-check them in the callback: `buildWorld` can run again before the file arrives
  (track change, lap change, lobby), and the old `world` has been disposed.
- Add the result as a child of `world`: plaza and locker hide the track with `world.visible=false` (7954, 8201,
  8208), and `disposeTree(world)` cleans up on the next rebuild.
- Bent geometry copies belong to `world` (leave them un-flagged so they are disposed). Source geometry, converted
  materials and their maps are session caches: flag them `userData.shared` / `__shared` as the hero code does, or
  leave them un-flagged and let three re-upload on the next visit.
- `disposeTree` only knows `material.map`. Strip or handle any other texture slot yourself.
- Bending 100k+ vertices takes time on a phone: do it in the load callback (off the tap), ideally a few chunks per
  frame.
- For GLB obstacle templates: `buildTemplates` is synchronous. Build the procedural template first; when the GLB is
  ready set `TPL.hurdle = glbGroup` and re-skin existing obstacles (`courseGroup.remove(o.mesh)`, clone, copy
  position, `rotation.y` and `visible`). Later `genCourse` calls pick up the new `TPL` automatically. Guard with
  `TH===th`.

### 8.5 How to test without touching the repo
- The whole game is inside one IIFE: nothing is reachable from the console. The probes serve the repo through
  Playwright `page.route`, replace the two CDN scripts with `zombies/lib/three.min.js` and `GLTFLoader.js`, and
  insert a `window.__g={...}` handle just before `requestAnimationFrame(frame);})();` in the in-memory HTML.
- `window.claude={}` (init script) switches off the sign-in gate (`GATED=!window.claude`, 5504) and Supabase auth.
- A fresh profile shows the onboarding overlay and holds the race clock (`ONB.hold`, 8277). Set
  `localStorage['flagdash-onboard']='done'` first.
- Track tiles are `#trackGrid .tile[data-key="<id>"]`.

---------------------------------------------------------------------------------------------------

## 9. Performance budget evidence

There is no written budget, no FPS counter and no quality switch in the code. Evidence comes from what already ships.

### 9.1 Stated in the repo
- `tools/3d/README.md` and `NEXT-STEPS.md` line 153-157: heroes are "~22k triangles, 1024 webp textures";
  `prep.mjs` simplifies anything over 24,000 triangles down to 22,000 and resizes textures to 1024x1024.
- HANDOFF.md: Tripo retopology target "Quad, 10,000". "A model downloads only when that hero is first shown."
- Line 3463 comment: PBR materials were abandoned in races because they went black under some tracks' lights.
- Line 3425: the 150k-triangle `warrior_hd.glb` is "only on the home screen"; "races keep the light cartoon model".
- Target is a mobile browser: touch controls, `pointer: coarse` detection, pixel ratio cap of 2, `antialias:true`.

### 9.2 Measured per theme (1500 m, seed 7, no runners, camera at d = 20 / 400 / 760 / 1200)
| theme | world triangles | world meshes | instanced meshes (instances) | course meshes | draw calls | triangles drawn | textures | camera.far |
|---|---|---|---|---|---|---|---|---|
| stadium | 28,654 | 33 | 2 (44) | 426 | 80 / 168 / 210 / 131 | 45-46k | 29 | 360 |
| streets | 687,684 | 142 | 3 (4,214) | 472 | 80 / 61 / 101 / 71 | 705k | 43 | 270 |
| city | 36,446 | 31 | 2 (388) | 520 | 70 / 175 / 193 / 124 | 54-56k | 25 | 320 |
| canyon | 69,172 | 20 | 3 (474) | 250 | 76 / 91 / 57 / 103 | 86k | 20 | 340 |
| glacier | 89,752 | 27 | 2 (517) | 406 | 73 / 115 / 61 / 126 | 107-109k | 19 | 280 |
| coast | 96,328 | 23 | 2 (354) | 310 | 64 / 136 / 69 / 99 | 114k | 21 | 340 |
| giza | 58,760 | 25 | 4 (156) | 490 | 95 / 208 / 207 / 125 | 77-92k | 22 | 380 |
| sahara | 69,256 | 20 | 3 (217) | 250 | 79 / 125 / 96 / 62 | 87-92k | 21 | 360 |
| grandcanyon | 58,720 | 21 | 3 (535) | 250 | 84 / 77 / 151 / 84 | 76-77k | 20 | 420 |
| amazon | 290,430 | 29 | 3 (2,171) | 409 | 75 / 147 / 60 / 63 | 308k | 19 | 230 |
| greatwall | 82,450 | 24 | 6 (2,057) | 372 | 96 / 120 / 79 / 129 | 99-101k | 19 | 380 |
| paris | 69,678 | 25 | 5 (911) | 520 | 127 / 145 / 78 / 125 | 88k | 24 | 440 |
| outback | 154,110 | 20 | 4 (1,572) | 250 | 133 / 201 / 138 / 107 | 172k | 20 | 480 |
| antarctica | 225,186 | 28 | 3 (1,117) | 406 | 110 / 175 / 138 / 137 | 243-248k | 19 | 380 |
| **haiti** | **272,140** | 60 | 12 (3,863) | **1,598** | **249 / 423 / 341 / 288** | 297-306k | 26 | 400 |

- With runners: Haiti countdown frame, 6 rigged heroes (toon heroes draw twice because of the ink outline mesh):
  **517,093 triangles, 125 draw calls** [measured].
- All world textures are canvas-made, <= 256x256 except the streets atlases (3 x 512x1024) and a few 512x64 strips.
  The only large textures in a race are the hero maps (1024x1024 each).
- Up to 8 runners per race (`roster.slice(0,8)`, 3951); offline races use 6.

### 9.3 Working budget for a GLB track (inferred, to stay inside what already ships)
- Triangles on screen from the track: keep to the Haiti / amazon level, about 250-300k total world, and prefer much
  less (most themes are 60-100k). Streets at 700k is the known heavy outlier.
- Draw calls from scenery: tens, not hundreds. Merge by material; one atlas per kit.
- Textures: 1-2 atlases of 1024x1024 (the hero standard). 2048x2048 costs about 21 MB of GPU memory with mipmaps
  after decode; webp shrinks the download only.
- File size: heroes are 1-2 MB each and load lazily; keep a track file in the same range, a few MB at most.
- Fill rate matters more than vertices on phones (2x pixel ratio, MSAA): avoid large stacked transparent or
  alpha-tested layers; existing art uses `alphaTest` cut-outs, not blending, for fences and bunting.

---------------------------------------------------------------------------------------------------

## 10. Risks and gotchas for a GLB-based track

| # | risk | detail and remedy |
|---|---|---|
| 1 | sRGB double handling | GLTFLoader sets `map.encoding=sRGBEncoding`; renderer output is Linear. Result is far too dark (`185,68,46` -> `124,15,7`). Set `map.encoding=THREE.LinearEncoding` before the first render, as the hero loader does. Same for `emissiveMap`. |
| 2 | Standard material goes black | default `metalness:1` with no env map. Replace with `MeshLambertMaterial` (lit like the rest) or `MeshBasicMaterial` (baked look, exactly as authored). Standard is also per-pixel and slow at 2x pixel ratio. |
| 3 | Over-bright lit surfaces | up-facing Lambert = about 1.5 x albedo, clipped. Keep lit albedo dark, or use unlit materials for baked textures. |
| 4 | `baseColorFactor` and vertex colours | passed through without conversion. A colour picked in Blender is stored linear and will look darker. Convert (`convertLinearToSRGB`) or put colour in the texture. |
| 5 | Fog | all built-in materials have `fog:true`; GLB materials too after the swap. Use `fog:false` only for far landmarks meant to show through (and keep them inside `th.far+60`). The sky is `scene.background`, a screen-space gradient: a GLB sky dome would need `fog:false`, `depthWrite:false` and a radius below `camera.far`. |
| 6 | `flipY` mismatch | GLB textures `flipY=false`, canvas textures `flipY=true`. Never share textures between GLB meshes and `ribbon()` geometry without flipping V. |
| 7 | Alpha | glTF `BLEND` gives `transparent:true, depthWrite:false`: sorting artifacts against particles, sprites, tags. Export `MASK` and use `alphaTest` 0.4-0.5 like the existing fences and bunting. Preserve `alphaTest` and `side` when swapping materials. |
| 8 | Z-fighting with road layers | lane lines sit only 0.015 m above `Hf`, start/finish 0.02, patches 0.025, pads 0.03; the procedural ground is 0.06 below. A GLB road must have its top exactly at 0 (straight space), or the procedural road must be hidden. Do not leave both roads visible. |
| 9 | Frustum culling of long meshes | one mesh for the whole course is always drawn. After bending, bounding volumes computed before the bend are wrong: call `computeBoundingSphere()` (and `computeBoundingBox()` if used) on every bent geometry, or objects vanish at screen edges. |
| 10 | `InstancedMesh` never culled | r128 default `frustumCulled=false`. Fine for low-poly kits; bucket by distance for heavier props. |
| 11 | World-space precision | extents are within about +-600 m in X and -1740 m in Z: float32 is fine, no rebasing. Do not author the GLB kilometres away from its own origin. |
| 12 | Lap lengths | 1500 / 900 / 700 change both the finish position and the height envelope. Bend at load time per `TRACK`; anchor finish art by code. |
| 13 | Async races | `buildWorld` may run again before the GLB arrives; always re-check `world`, `TH`, `TRACK` in the callback. Keep a procedural stand-in. Failure must be silent (`fail=true`), like heroes. |
| 14 | Dispose rules | `disposeTree` frees un-flagged geometry, materials and `material.map` only. Flag session caches (`userData.shared`, `map.__shared`); leave per-world copies un-flagged. Other texture slots are never freed. |
| 15 | Missing decoders | no Draco, Meshopt, KTX2, no `BufferGeometryUtils`. Allowed: plain glTF, `EXT_texture_webp`, `KHR_mesh_quantization`, `KHR_materials_unlit`, `KHR_texture_transform`. With quantized positions, read vertices through `fromBufferAttribute` and the normalisation factor as `loadRig` does (3537-3539). |
| 16 | Normals | Lambert needs vertex normals; export them. After bending rotate them by heading (or recompute and lose hard edges). |
| 17 | Fold-over inside bends | `W(x,d)` self-intersects beyond `|x| = radius`. Keep bent geometry narrow; place far objects rigidly. |
| 18 | Camera views | countdown and finish orbits look backwards; Zombie Defense looks down from 12.5 m; the menu fly-through sits 4.2 m up. Model from `d=-90` to `TRACK+320`, leave the corridor `|x|<7`, y<13 clear of solid art, and expect overhead pieces to be seen from above. |
| 19 | Sun and weather are world-aligned | the directional light, sun sprite and weather box do not turn with the course. Baked lighting in straight space will not match the real sun direction on turned sections; keep baked shading soft. |
| 20 | Stale look after the picker (7.6) | a new theme picked on the Race Desk will race under the previous theme's sky, fog and lights until fixed. Check this first if the new track "looks wrong". |
| 21 | Draw calls from obstacles | 81 obstacles x meshes per template. A GLB obstacle should be one mesh, one material. |
| 22 | Scenery randomness | `Math.random()` scenery differs per client and per rebuild; do not rely on scenery positions for gameplay or online sync. |
| 23 | Online build mismatch | unknown `trk` falls back to stadium on an older cached client. |
| 24 | Local-name shadowing | `W` is a local table inside `buildTemplates` and a local function inside `loadRig`; `R`, `C`, `P`, `L`, `S` are canvas helpers. New code placed in those scopes cannot call the global `W()`. |
| 25 | Text in canvas textures | uses the web font `Bungee` (Google Fonts); if the font is not loaded when `buildWorld` runs, text falls back to Impact / sans-serif. Baked GLB signage avoids this. |
| 26 | Id rules | `^[a-z0-9-]{1,16}$` for the play log; the id becomes part of localStorage keys and of `img/icons/trk_<id>.webp`. |

---------------------------------------------------------------------------------------------------

## Appendix A: line index
| lines | symbol |
|---|---|
| 2120-2121 | script tags: three.min.js r128 (cdnjs), GLTFLoader.js (jsdelivr three@0.128.0) |
| 2412-2416 | `ICO` name set, `ICO_KIND.trk`, `icoOf`, `icoSrc` |
| 2474 | `TRACK`, `BASE`, `HALF`, `LANES` |
| 2476-2537 | `THEMES` |
| 2538 | `WALL_NAME` |
| 2539-2555 | `TURNS` |
| 2556-2558 | turns attach, `themeById`, `kappa` |
| 2560-2577 | `CL`, `buildCenterline`, `cl`, `W`, `heading`, `backDir`, `nearTrack` |
| 2578-2590 | `heightFn`, `sideFn` |
| 2597 | `selTrack` |
| 2604-2613 | renderer, `MAXANISO`, scene, camera, `hemi`, `sun`, `resize` |
| 2615-2617 | `canvasTex`, `textTex`, `noiseFill` |
| 2620-2649 | `mtx`, `mergeGeos`, `instanced`, `pm`, `ribbon`, `wallRibbon`, `capGeo`, `sharedGeo`, `disposeTree` |
| 2652-2669 | particles |
| 2674-2675 | world state, `courseGroup` |
| 2676-2704 | `TRACK_PAINT`, `EDGE_PAINT`, `EDGE_ALPHA` |
| 2706 | `skyTexture` |
| 2708-2762 | `buildWorld` |
| 2763-2769 | `patchMaterial` |
| 2772-2846 | streets: `facadeAtlas`, `mergeWithUV`, `neonTex`, `buildStreets` |
| 2849-2891 | `haitiFlagTex`, `buildHaiti` |
| 2892-2903 | `animateStadium`, `animateStreet` |
| 2905-2916 | `palmGeo`, `sunSprite`, `seaPlane`, `spreadFar`, `aheadSpots` |
| 2917-3005 | `buildLandmarks` |
| 3006-3062 | `buildScenery` |
| 3064-3110 | `buildTemplates` |
| 3424-3470 | `HERO3D`, `loadHero3D` |
| 3519-3544 | `loadAnims`, `rigClips`, `loadRig`, `rigReady` |
| 3546-3588 | `cloneRig`, toon materials, `attachRig` |
| 3709 | build label |
| 3826-3832 | `courseClear`, `clearRace` |
| 3841-3842 | `TRAP_BY_THEME`, `TRAP_KINDS` |
| 3856-3875 | pads, coins, gems, `addPad`, `resetPickups` |
| 3877-3911 | `genCourse` |
| 3943-3983 | `startRaceFromGo` |
| 4524-4527 | `TRACK_MUSIC`, `FINAL_STRETCH` |
| 5153-5222 | `stepRunner`, `collide` |
| 5264-5282 | `placeModel` |
| 5286-5287 | `NET`, `LOCAL_TEST` |
| 5504-5508 | `GATED`, `renderGate` |
| 5598-5615 | minimap (currently hidden by an injected style, line 5599) |
| 5712 | `LAP_LEN` |
| 6065-6073 | Grand Prix |
| 6087-6088 | `TRACK_ART`, `resArt` |
| 6482-6485 | `dailyList` |
| 6491-6500 | `CHALLENGES` |
| 7509-7517 | `elevProfile`, `PROF`, `renderTrackTiles` |
| 7620 | lobby track buttons |
| 7673-7681 | `startOffline`, Quick Race |
| 7720-7726 | `toMenu` |
| 7796-7810 | `RIVALS` |
| 7953-7962, 8199-8206 | plaza / locker save and restore of scene look |
| 8249-8273 | `updateWeather`, `camL`, `followCam` |
| 8275-8323 | `frame`, `tick` |
| 8326 | boot `buildWorld(themeById('stadium'));genCourse(7);` |
| 8553-8558 | `playLog` |

## Appendix B: files of the Haiti commit (template for "what a new theme touches")
Commit `3457a1c` ("New track: Haiti Street") changed only `index.html` (+67 / -3): the `THEMES` entry, `WALL_NAME.taptap`,
`TURNS.haiti`, `EDGE_PAINT.curb`, `TRACK_PAINT.haitistone`, `haitiFlagTex` + `buildHaiti`, the
`if(th.id==='haiti')` line in `buildScenery`, templates `baskets` / `flagbanner` / `taptap`, `TRACK_ART.haiti`, and
the build label. Commit `e88331c` added `img/icons/trk_haiti.webp` and the `trk_haiti` name in `ICO`.
Not added for Haiti (so fallbacks are in use): `TRACK_MUSIC.haiti`, `TRAP_BY_THEME.haiti`.
