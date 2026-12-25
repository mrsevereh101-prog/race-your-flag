# Research: how great runner/kart-style tracks look and are built, and 8 original themes for Race Your Flag

Scope: general craft only. No specific game's level, names, characters or art is copied. Sources were few (web search returned mostly forums and engine docs); most content is established practice from mobile runner, arcade racing and stylised low-poly work plus the project's own measurements in track-system.md.

URLs used (all fetched as search results, not deep-read):
- https://supertuxkart.net/Making_Tracks:_Gameplay_Fundamentals  (road must be clearly distinguishable from off-road; more complex upcoming layout => more visibility/clarity)
- https://unity.com/blog/level-design-basics  (light, colour, landmarks, leading lines, breadcrumbs guide players without UI)
- https://gamedeveloper.com/design/a-rational-approach-to-racing-game-track-design  (track metrics: width, camber, height variation, racing line)
- https://torcs.sourceforge.net/api/track_manual.html  (logical track description separate from visual model; visible road edge must equal drivable edge; barriers/borders as separate side sections)
- https://documentation.beamng.com/world_editor/tools/master_spline_tool/basic_usage/  (spline roads, auto-banking from curvature with strength/falloff)
- https://patents.google.com/patent/US8784171B2/en  (track from 2D arcs + height splines; polygon-only roads show kinks at vertices; spline data places fences)
- https://threejs.org/manual/en/optimize-lots-of-objects  (merge static geometry, fewer draw calls)
- https://discourse.threejs.org/t/how-to-merge-meshes-from-imported-3d-model-glb-or-gltf/40152  (merging loses per-object culling; group by material; vertex colours as workaround)
- https://discourse.threejs.org/t/cutting-webgl-draw-calls-with-instancedmesh-and-explicit-geometry-disposal/97954  (InstancedMesh and dispose)
- https://game-ace.com/blog/how-to-develop-an-endless-runner-game-in-unreal-engine/  (3-lane model, pooling of chunks avoids stutter on mid-range Android)
- https://blendogames.com/news/post/2026-06-xx-leveldesign_readability/  (density of choices affects readability)
- Project facts: /tmp/claude-0/s/725405850043/scratchpad/notes/track-system.md (measured on build 14)

Project constraints that shape everything below (from track-system.md, measured):
- Gameplay is numeric in (x across, d along, y above). Road mesh must lie exactly at y = Hf(d), flat across x.
- Output is LinearEncoding, no tone mapping: colours show as authored. Lit up-facing Lambert surface = albedo x ~1.49 (grey 128 -> ~190). Author ground/road albedo <= ~0.65 or use MeshBasicMaterial for baked art.
- GLB colour maps must be forced to LinearEncoding (map.encoding = THREE.LinearEncoding) and materials swapped to Lambert (metalness default 1 turns them black).
- No Draco/Meshopt/KTX2/BufferGeometryUtils on page. InstancedMesh.frustumCulled is false by default in r128 (set manually).
- Haiti is heaviest: 249-423 draw calls without runners. Target <= ~150 total.
- Lap lengths 1500/900/700 change heightFn; baked world-space road only matches one length unless built procedurally.

======================================================================
## 1. Lane readability and road surface design

### 1.1 Principle: the road is the most contrasting large shape on screen
Why it works on a phone: the screen is ~6 cm wide, the player's thumb covers part of it, and the eye must find "where is lane 2" in <200 ms at 21.5 m/s. SuperTuxKart's guidance (above) says the road must be easy to tell from off-road, and complexity ahead demands more clarity. Runner games therefore make the road value (lightness) differ from both the verge and the sky by a clear step, usually dark road on light ground or vice versa, with colour hue difference as a second cue.
Apply to us: road albedo 0.30-0.40 luminance (dark warm grey or theme tinted), verge/shoulder either lighter (sand, snow, grass at 0.55-0.65) or clearly different hue. Never let road and ground share both hue and value. Test with a greyscale screenshot (tools/test/shot.mjs ... then Pillow convert('L')): road must separate from verge by >= 25 luminance levels at 50 m and still at fog 28-80 m.

### 1.2 Lane markings
- Dashed lane lines in a light value (0.85-0.9) with lengths ~2 m dash / 2 m gap (4 m period). With speed 21.5 m/s that is ~5 Hz flicker passing: strong speed cue but not strobing. Vary: dash 3 m / gap 3 m reads calmer; denser dashes = faster feel.
- Solid edge lines 0.25 m wide just inside the curb in the accent colour.
- Our lines at x = -6,-3,0,3,6 are on lane borders (lanes centred -4.5,-1.5,1.5,4.5). Keep them borders. Make centre line (x=0) slightly different (double dash or solid) so the player always knows left pair vs right pair on a 4-lane road.
- Lines should be geometry on the road ribbon (extra thin quads offset +0.01..0.02 m up, with polygonOffset on the material) or vertex colours baked into the ribbon with enough segments across. Baking markings in a texture is the cheapest; use a repeating 1D-ish strip texture (e.g. 256x16 colour with nearest-ish look) tiled along d with RepeatWrapping so markings flow with perfect continuity.
- Fade markings with distance by fog only; do not shrink dashes with distance.

### 1.3 Texture flow along the road
Road texture V coordinate should equal metres along d / repeat length, so stripes, chevrons or cobble rows flow toward the camera at exactly runner speed. Any sliding mismatch (UVs on a per-segment basis with different segment lengths) looks like ice. Compute v = d / L accumulated, not index based. Use a texture repeat length that divides lap length cleanly (e.g. 8 m) so seams do not appear at the finish.
Add a subtle value stripe every 10 m or 25 m ("distance rhythm bands"): a barely lighter band 0.6 m wide across the road. It adds speed sensation and lets the player judge obstacle distance. Colour difference only 6-8% in value so it never competes with obstacle colour.

### 1.4 Curbs, rails, shoulders
- Curb: raised 0.12-0.18 m, 0.5 m wide, alternating two colours every 2 m (red/white, or theme pair). It is the strongest "edge of play" cue and the best source of lateral speed feel. Put on both sides.
- Rails/walls: our edge walls are at x = +-6.95, 0.35 m beyond the road edge (+-6.6). Keep rails low (<= 0.9 m) so they never occlude the road from the camera 4 m up; tall walls hide the next lane and make the screen feel claustrophobic. Tall features start >= 2 m outside the road.
- Shoulder: 2-3 m strip outside the curb in a mid value, carrying cheap decals (sand streaks, oil stains, painted arrows). Beyond it, terrain falls away (-0.3 m to -1.5 m) to separate play space from scenery; the road should read as "raised ribbon" with a visible drop. Drop edge also hides terrain intersecting road if height mismatches.
- Edge must equal collision edge (TORCS validation advice): visible road +-6.6 vs clamp HALF=6.1 gives a 0.5 m visual margin, good.

### 1.5 Contrast budget per object class (front to back)
1. Road and gameplay objects (obstacles, coins, boxes): highest local contrast and saturation.
2. Shoulder and curbs: medium contrast, mid saturation.
3. Midground props: lower contrast, same hue family as palette.
4. Far scenery/sky: lowest contrast, fog-blended, desaturated and lightened.
Rule: saturation falls with distance; scenery near the road must NEVER be as saturated as coins/obstacles.

======================================================================
## 2. Smoothness (curves, banking, vertical rhythm, mesh, normals)

### 2.1 Curve easing
Our heading never passes 90 deg and uses eased turns. Good practice: heading as a function of d built from smoothstep or cosine-eased ramps, so curvature starts and ends at 0 (clothoid-like). Curvature ramps over >= 80-120 m for a 40 deg turn; never a step in curvature. Straights of >= 60 m between opposite turns let the eye reset. Avoid S-bends shorter than ~250 m total at 21.5 m/s (the camera chases laterally and the player cannot read lanes). Keep max curvature below ~1/300 m^-1 at the peak, since lane position must remain legible.
Why on phone: sudden heading changes shift the whole frame horizontally, which at 66 deg FOV on a narrow portrait screen makes fast thumb corrections.

### 2.2 Banking
Fake banking is the cheapest drama: roll the road cross-section about the centreline proportional to curvature (bank = k * kappa, max 4-6 deg for our camera). Keep the collision logic flat (the game ignores it), so bank only the visual ribbon, curbs and rails together. BeamNG exposes the same idea as auto-banking with strength and falloff. Danger: the sweep frame must not flip; compute frames with parallel transport or use (up=world up) frames since heading <= 90 deg and slopes are gentle. Runners stand on y = Hf(d) at flat x; if the ribbon banks they will visually float on the high side by w*sin(bank) = 6.6*0.08 = 0.5 m at 4.6 deg. So with a bank of 3 deg max (0.35 m) combined with flat runner positions, hide it with the curb or skip banking on the ribbon and bank only scenery/camera roll. Recommended: camera roll 1.5-3 deg into the turn (cheap, no foot-float) plus sky/horizon tilt, and no ribbon banking.

### 2.3 Vertical rhythm
Hills sell speed and give staging, but gentle: grade <= 4%, wavelengths 150-300 m, amplitude 2-6 m. Crest followed by a reveal (landmark appears over the crest) is the classic technique: place a set piece 40-80 m beyond a crest so it pops into view. Valley sections allow long visibility into the next hill face. Never put obstacles within 15 m after a crest (hidden); keep obstacle readability by checking camera line of sight.

### 2.4 Mesh density
- Sweep step along the road: 2 m on straights, 1 m in curves/crests (curvature-adaptive) gives a visibly smooth silhouette. 1500 m at 2 m = 750 rings. With 8-12 vertices per cross-section for road+curbs+shoulders = ~9k verts, 18k tris. Cheap.
- Cross section vertex count: road surface needs vertices only where colours change (if vertex-coloured) or 2 if textured. Add rows at lane line positions if using vertex colours for markings.
- Verge terrain: 5-8 columns wide, same ring step, noise displaced in a smooth low-frequency way (octaves with wavelengths > 20 m) so it does not shimmer.

### 2.5 Normals
Compute normals analytically from the sweep (smooth) rather than flat, otherwise facets show as banding on Lambert along the road. For curbs keep hard edges by duplicating vertices. For terrain, recompute vertex normals (computeVertexNormals) once. For far hills use flat/faceted normals deliberately: low-poly look and cheaper to read as shapes.

### 2.6 Camera smoothness
Camera follows with damped yaw (time constant 0.25-0.4 s) and tiny roll; eased turns from section 2.1 only look good if the camera does not snap. Use the track tangent at d+15 m as look target to anticipate curves.

======================================================================
## 3. Set pieces and landmark pacing

Rule of thumb: something new every ~10 s = every ~215 m at 21.5 m/s. A 1500 m course (~70 s) therefore needs ~7 beats. Three tiers:
- Tier A (every ~215 m): a gate, bridge, arch, tunnel mouth, cluster of props, change of ground colour.
- Tier B (every ~500 m): a landmark visible from far away (tower, mountain, giant sculpture), seen first as silhouette 300+ m ahead, passed, then seen behind in the finish orbit.
- Tier C (once): a "wow" moment (a tunnel burst into open vista, a bridge over water, a long downhill reveal), placed at ~55-65% distance when attention flags.

Pacing script for 1500 m (example): 0-120 m start staging; 120-350 intro (calm, wide open, readable); 350-600 first set piece + first turn; 600-850 second biome shift (palette hue shifts 30-60 deg); 850-1000 tunnel/bridge/arch sequence; 1000-1250 climax set piece + hardest obstacle block; 1250-1420 calm descent toward finish landmark visible dead ahead; 1420-1500 finish gate and crowd.
Why on phone: sessions are short and attention is split with the thumb; frequent visible change makes 70 s feel quick. But set pieces must not hide obstacles.
Implementation: author a list `beats=[{d, kind}]` and generate scenery from it; keep obstacle generator independent but with a "clear zone" of +-20 m around tunnel entrances.

======================================================================
## 4. Layering and parallax

Layer cake from the camera:
1. Foreground (0-6 m outside road): curb, posts, bunting poles, small bushes. High density, quick parallax (sells speed). Small (0.3-1.5 m).
2. Midground (6-40 m): trees, huts, rocks, banners, 2-6 m tall; placed in clusters with gaps, not uniform rows. Gaps give breathing room and glimpses of background.
3. Background (40-250 m): hills, buildings, big landmarks; low detail, flat colours; fog-lightened.
4. Sky/horizon (>250 m): gradient dome + 2-3 silhouette ridge layers (flat-shaded rings or billboards) at distance >= camera.far/2 so parallax is almost nil but they shift with heading.
Parallax comes for free from 3D motion; to enhance, make background silhouettes rotate with camera heading only (attach to camera position, not to world) so they do not drift laterally with the car.
Layer rule: each layer one value step lighter/hazier than the previous; the fog colour should equal the colour of the farthest layer so layers merge into the horizon.
Lateral placement: asymmetric: left and right sides differ (water on one side, city on other) to avoid mirrored boredom, and alternate which side the set pieces are on.

======================================================================
## 5. Skyline and horizon

- Horizon band: bottom of sky gradient = fog colour exactly (scene.fog.color = scene.background bottom colour); otherwise a visible seam where terrain fades into fog but sky differs. In our renderer set renderer clear colour/sky shader bottom = fog.
- Sky as a vertex-coloured inverted sphere or hemisphere with 3 gradient stops (zenith, mid, horizon); no texture. Add a sun disc as a unlit billboard in light direction, and 1-2 cloud strips made from few quads (unlit, fog:false).
- Skyline silhouettes: 2-3 rings of jagged mesh (mountains, towers, palms) at 220-380 m, each ring one tint step lighter than the last (atmospheric perspective). One draw call per ring, unlit.
- Keep the horizon at roughly 40% from top on a portrait phone: camera pitch such that road occupies lower 60%; with chase camera 4 m up looking ahead, the horizon sits near upper-third; use that area for landmark silhouettes.
- A distinctive silhouette ("one iconic shape on the horizon") makes each track recognisable on thumbnails and in the picker.

======================================================================
## 6. Colour scripting and small palettes

- 5-colour palette per theme: (1) road/dark anchor, (2) ground/verge, (3) primary scenery accent, (4) sky/fog, (5) gameplay accent (curb/lines). Obstacles and coins use a global shared language (section 14) but are tinted to contrast with the road.
- Hue shifts along the course: change ground and sky tint in 2-3 stages, e.g. warm dawn -> noon -> golden. Implement by lerping fog colour and hemisphere light colour with d (cheap: a few uniform updates per frame) rather than separate scenes.
- Complementary pair for readability: road cool vs verge warm (or vice versa). Accent colour used only for curbs/gates/banners, ~5% of the screen.
- Value structure before hue: squint test. Keep 3 value groups: dark road, mid scenery, light sky.
- Limit saturated colours to gameplay objects + flags/banners; scenery saturation <= 60% of obstacle saturation.
- For the flag theme: every track can reserve one "flag accent" slot (bunting, gate banners) that uses colours of the player's country. Because bunting is cheap and instanced, this gives personalisation without extra art.

======================================================================
## 7. Stylised low-poly technique for mobile

### 7.1 Vertex colours instead of textures
One merged mesh with vertex colours = one draw call, no texture memory, no UV issues, sharp flat colour. Three.js: material = MeshLambertMaterial({vertexColors:true}) (r128: vertexColors:true boolean). With Linear output colours are used as authored, so hand-pick the displayed value (multiply by 0.67 for up-facing surfaces under our lights).
### 7.2 Gradient / palette textures and trim sheets
A 64x64 (or 128x16) palette texture where each swatch is a colour, UVs of each face pointed at a swatch, gives the same one-draw-call property with the freedom to retint a whole kit by swapping the texture. A trim sheet (one 256x256 texture with strips of bricks, stripes, plank lines) lets modular pieces share one material. Use NearestFilter/no mipmaps for palette textures to avoid bleeding; use mipmaps + anisotropy 1 for trims.
### 7.3 Baked AO and fake shadows
We have no shadows. Fake: (a) darken vertex colours near the ground by 15-30% in the bottom 0.3 m of props (contact AO), (b) darken the road/verge vertices under bridges/trees by painting dark vertex colours in the ribbon, (c) blob shadow quads (a dark radial-alpha texture, transparent, depthWrite false, 1 per runner plus instanced for big props) with polygonOffset, (d) gradient darkening on walls toward base. Baking: in a Node script compute per-vertex AO by casting ~16 hemisphere rays against the merged scene (three raycaster or simple BVH) and multiply into vertex colour.
### 7.4 Fog colour = horizon colour
Already listed in 5. Also lets cheap distant geometry vanish smoothly (no pop-in) which is the main enabler of low draw distance.
### 7.5 Flat vs smooth shading
Hybrid: smooth normals for hills/roads, flat for rocks/buildings. Keep poly counts per prop 20-200 tris.
### 7.6 Emissive/unlit accents
Use MeshBasicMaterial for coins, signs, sun, neon strips so they stay bright regardless of lights; fog still applies.
### 7.7 Shapes: chunky, simple, readable silhouettes
At phone size, detail below ~5 px is invisible. Exaggerate: oversized arches, thick trunks, tall flag poles.

======================================================================
## 8. Modular kits along a spline

- Define kit pieces in track coordinates (x, along, y) once; place with W(x,d,y) like the existing code. Types: pole, post+banner, arch (span 14-16 m), tunnel ring, bridge deck, fence segment (4 m), tree, hut, stall, rock, bunting string.
- Repeat with seeded jitter (position +-15%, scale +-20%, yaw random, tint +-8% value) so repeats are not obvious. Vary spacing by Poisson-like gaps, with deliberate bare stretches.
- Use InstancedMesh per kit piece per theme. Update instanceMatrix once at build time; set mesh.frustumCulled=false but chunk instances by 250 m so only 2-3 chunks are rendered (set .visible by distance each frame, 1 comparison per chunk).
- Arch/gate frames: build as one merged geometry (2 posts + beam + banner) in the generic helper; one instance per arch.
- Bunting: a catenary strip (sagging line) of triangular flags is one geometry strip with vertex colours alternating palette colours: 40 flags = 80 tris. Place 4-10 strings across the road at gates and along the sides.
- Spline note: since our road centreline cl(d) is analytic, all placement is a function of d; no external spline needed.

======================================================================
## 9. Arches, gates, tunnels, bridges (speed feel)

Principle: passing close, large, regularly spaced overhead objects creates "optical flow" at screen edges and top, which is the strongest speed cue after ground texture. Frames the road and the view ahead (a gate frames the next landmark).
Apply:
- Gate arches every 120-250 m on a theme-specific pattern, span 15 m (clear of rails), height 6-7 m so camera at 4 m up still sees through; avoid arches lower than 5 m (they cut the sky and look cramped).
- Tunnels: 40-90 m long, open-sided (columns with lintel beams, or ring frames every 8 m) rather than solid to keep readability and cheap overdraw. Interior colour darker by 20-30% value, exit bright (bloom-like effect via light colour ramp). Do not exceed one solid tunnel per course.
- Bridges: deck at road level with side rails and view of water/chasm below; hills drop away 6-15 m so the terrain ribbon dives. Water plane = single flat unlit quad with scrolling stripe texture.
- Overhead banner strings across road every 60-100 m in calm sections (low-cost, cheap speed cue, also carrier for flag colours).
- Make sure none of this blocks obstacle visibility or camera frustum: camera at 9 m behind and 4 m up; overhead items clear >= 6.5 m near runners.

======================================================================
## 10. Crowds, flags, bunting cheaply

- Crowd: instanced coloured capsules/cones (two meshes: body + head) rows of 20-60 per stand, colours from a palette, rendered as a vertex-coloured merged strip. Animate with a vertex shader-free trick: scale instances up/down with a global bob (update a handful of rows' matrices at 8-10 Hz) or keep static and rely on camera motion.
- Even cheaper: a single quad with a tiled alpha-tested crowd texture (3-4 rows of dots/pixel-heads in palette colours), 2 quads per grandstand, alphaTest 0.5 (no sorting issue).
- Flags: one flat plane per flag with 4x2 segments, waves via CPU vertex update for the nearest 6 only; far ones static. Or a shared geometry with a vertex-shader-free "tilt" per instance. Use pole+flag merged into one geometry.
- Bunting: see 8. Pennant triangles only (3 vertices each).
- Spectators placed in clusters near set pieces only; elsewhere skip: density clusters read as crowds, sparse everywhere reads as noise.

======================================================================
## 11. Start and finish staging

- Start: 0 to ~120 m flat, wide verge, starting grid markings (2 m thick line across road), a start gate at d=0 that is visibly distinct from later gates (bigger, with banner), countdown orbit camera sees it. Place dense foreground props near start so the first seconds already show speed; keep obstacles absent until d>=80.
- Pre-start stage: grandstands on both sides, flag bunting, pennants, plus signage with the theme/country.
- Finish: big gate at d=TRACK (existing finish arch), chequered strip painted across road 3 m deep, landmark visible ahead from d~1200 on, crowd stands at 1440-1560, confetti/flags. Straight and level the last 80 m (no hill) so finishing order reads. Runners jog on at 6 m/s: provide visuals until TRACK+320 (world is built to TRACK+320 per track-system.md): run-out lane, then an end wall/gate or fog-to-sky closure.
- Since 1500/900/700 laps exist, define scenery relative to TRACK (fractions of TRACK) not absolute metres, and keep the finish landmark at d=TRACK.

======================================================================
## 12. Obstacle visual language (jump vs slide vs dodge)

Consistent global grammar, taught in seconds without text:
- JUMP (low obstacles, hurdle/bar/low wall): LOW and WIDE, horizontal bar, striped yellow/black or theme-contrast, height 0.5-0.9 m; visual cue: sits on the ground, you go over. Optional ground chevrons ">>>" 8-10 m before.
- SLIDE (overhead): a beam/bar at head height spanning lanes, supported by posts, with the gap underneath dark so a "tunnel" reads; colour cue: red/orange stripes at bottom edge pointing down; hanging items. Underside clearance visible (0.7 m sphere-sized). Add down-pointing chevrons painted on the beam.
- DODGE (tall solid, steer around): TALL and NARROW or boxy, vertical stripes or solid saturated colour, occupying 1 lane (or 2 for wide), no way over. Colour-coded e.g. bright magenta/red; casts blob shadow.
- Pickups: round, glowing, bobbing and spinning; coins gold/yellow; item boxes distinct silhouette (cube with "?" or gift shape) in white/cyan, never the obstacle colours.
- Rules: obstacle hue never appears in scenery; scenery props never have the obstacle silhouettes (no free-standing hurdles lookalikes). Telegraph with shapes (width/height ratio) first and colour second to remain colour-blind safe.
- Bake a subtle dark outline or base-AO to separate obstacles from the road at distance; scale obstacle visuals 5-10% beyond the collision size for fairness reading (big readable, small hit).
- Group obstacles in readable "phrases" (wall with 1 gap, double jump, slide then dodge) at 25-40 m spacing with 12-20 m calm gaps. Choice density kept low (blendogames readability note).
- Theme the obstacles but keep the grammar: basket-hurdle = jump, hanging awning = slide, cart = dodge, for example.

======================================================================
## 13. Budgets for mid-range phones in WebGL

(Typical guidance; confirm on a real device. Our SwiftShader numbers are not representative of GPU speed.)
- Draw calls: <= 100-150 for scene + runners. Haiti currently 249-423 -> too many; unified kit goal is 60-100 for scenery.
- Triangles: 80-150k visible per frame (mid Android); keep world total built to ~200-300k since all instanced meshes are submitted unless chunk-hidden (frustumCulled false in r128!).
- Materials: <= 10-12 distinct, shared across kit. Fewer program switches.
- Textures: <= 6 at 512x512 or smaller (palette/trim 256-512). Total texture memory < 16 MB uncompressed. WebP via EXT_texture_webp (supported). No KTX2 here.
- Vertex attributes: position/normal/color; skip uv when using vertex colours. Quantise offline? KHR_mesh_quantization is supported by loader.
- Overdraw: avoid large transparent layers; cloud/sky cards unlit; limit alpha-test foliage to small cards.
- Fill rate: device pixel ratio cap 2 (1.5 on weak), fog is cheap; Lambert vertex-lit is cheap (per-vertex in WebGL1 pipeline? three r128 Lambert is per-vertex in glsl so very cheap).
- Memory/GC: pool and build world once; do not allocate per frame; dispose when theme changes (use geometry.dispose and material.dispose).
- Pop-in: fog far must hide the end of built geometry; our far 170-420 m fits since world built to TRACK+320.
- Chunking: group scenery into 150-250 m chunks; toggle visibility from player d. Reduces triangles 3-5x.
- Pooling/stutter: game-ace note: spawning/destroying each few seconds causes Android stutter. We build once, so avoid mid-race creation.

======================================================================
## 14. Common mistakes

1. Road same hue and value as ground (unreadable at distance).
2. Tall walls/props near the road hiding lanes from the 4 m-high camera.
3. Z-fighting between road layers (markings, decals, shadows): offset 1-2 cm and use polygonOffset; or put markings in the same mesh.
4. Texture stretching in curves from per-ring UVs of unequal length; compute v by arc length.
5. Hard colour seam between sky and fog (mismatched colours).
6. Over-bright up-facing Lambert surfaces (x1.49 under our lights): clip to white, lose texture; author darker.
7. Over-saturated scenery competing with obstacles/coins.
8. Mirrored symmetric scenery (looks like a corridor).
9. Uniform prop spacing (picket-fence effect, aliasing at speed). Use jitter.
10. Camera clipping through arches or tunnel ceilings (check height 4 m + roll).
11. Too many unique meshes -> draw calls; forgetting InstancedMesh culling is off in r128.
12. Floating/sinking runners because baked road mesh differs from Hf(d); with variable lap length the heightFn changes (section 0 item 2 of track-system.md).
13. Baked sRGB GLB colours going dark under LinearEncoding output (set encoding Linear).
14. Obstacles hidden behind crests or inside tunnels; no readable approach time (>= 1.5 s at 21.5 m/s = 32 m minimum view).
15. Big landmarks only at the end; the player experiences monotony for 60 s.
16. Fog near too short, hiding upcoming obstacles (ours 28-80 near: obstacles must still be seen at 60+ m).

======================================================================
## 15. How artists build smooth spline tracks as 3D models (for a baked GLB track)

Pipeline (Blender-style, but replicable in Node as we may not use Blender here):
1. Centreline: a curve (cubic Bezier/Catmull-Rom/NURBS) in plan view (2D arcs) plus a height spline (patent above: 2D arcs first, then height splines). Our game's centreline is cl(d) with Hf(d); sample both at fixed arc-length steps.
2. Cross-section profile: a 2D polyline in (x,y), e.g. [outer ground, run-off, shoulder, curb outer, curb top, road edge, lane borders..., mirrored]. Each profile vertex carries a material/colour id and an optional bank weight.
3. Sweep: for each sample frame (tangent T, up U, right R = T x U), place the profile; connect rings with quads (2 tris). Use parallel-transport frames to avoid twist/flip; fix up vector world-up when slopes are gentle. Forum reports of twist when banking is enabled in a sweep: avoid by computing bank angle explicitly and applying roll about T after building frames.
4. Banking: roll about T by bank(d) = k * curvature(d), eased; apply with falloff; fixed at start/finish to 0 so ends join flat sections.
5. Curbs/rails/run-off: separate swept profiles (each its own pass), so they can be merged by material later. Rail posts as instanced pieces along d.
6. UVs: u across (profile cumulative width), v = arc length / repeat. Different u/v scales per strip.
7. Vertex data: position, normal (smooth along d, split at curb edges), colour (baked AO).
8. Terrain: grid in (x_offset, d) around the road (offset rows 6.6..150 m), height = road height at edge blended into noise by smoothstep over 20 m so there is no cliff at the road edge, dropped under road bridge etc.
9. LODs: farther rings can be sampled coarser; simplest = separate far ribbon at 8 m steps for d-ahead beyond 150 m (swap by chunk).
10. Validate: visible edge = collision edge; runner height Hf(d) matches mesh at x=+-6; check seams at chunk boundaries (shared ring vertices duplicated, same normals).
We can do all of this procedurally in index.html in the existing buildWorld style (cheaper than shipping a GLB, and keeps 3 lap lengths).

======================================================================
## 16. Baking lighting/AO into vertex colours; GLB export for three.js r128

### 16.1 Baking
- Direct: per-vertex hemisphere light term + AO factor multiplied into colour attribute. Because our runtime lighting (1 hemi + 1 dir) is simple, bake only the *difference*: AO and large-scale shadow/tint, leave diffuse to the runtime Lambert.
- AO ray cast in Node: use three@0.128 Raycaster on a merged mesh or write simple per-vertex sampling against heightfield for terrain ("horizon AO": sample max slope in 8 directions).
- Colour gradient by height (darker low, lighter high) is a poor man's AO; add contact darkening near prop bases.
- Store as COLOR_0 (uint8 normalized to save space) and let loader set vertexColors.
### 16.2 Export glTF/GLB with @gltf-transform (tools/3d has it)
- Merge static meshes by material (`join()` from functions), flatten scene (`flatten()`), `dedup`, `prune`, `weld`, `quantize` (KHR_mesh_quantization supported by our GLTFLoader), no Draco/Meshopt (no decoder on page!).
- Instance props: either `EXT_mesh_gpu_instancing` (NOT supported by r128 GLTFLoader) or export one prop mesh + a JSON of placements and build InstancedMesh in code. Use the latter.
- Textures: WebP via sharp (EXT_texture_webp is supported); keep <= 512 px.
- sRGB: GLTFLoader (r128) marks colour maps sRGBEncoding; our renderer uses Linear output, so after load do `map.encoding = THREE.LinearEncoding; material.needsUpdate=true`. Vertex colours: glTF stores linear; r128 treats them as-is (no sRGB conversion) -> shows as authored.
- Replace MeshStandardMaterial with MeshLambertMaterial (copy map, color, vertexColors).
- Z-fighting between road layers: either merge markings into the road mesh via vertex colours, or offset layers 0.02-0.05 m and add polygonOffset (factor -1, units -1..-4) to the upper layer's material; keep camera near/far ratio sane (near >= 0.5 m, far <= 500 m): precision at 80 m is ~ millimetres with near 0.5 but degrades with large far.
- Chunking long tracks: export chunks of 150-250 m as separate nodes named chunk_000... with shared materials; at runtime toggle `.visible` by player d (and set frustumCulled true with correct bounding spheres, which for chunks is effective). Without chunking one bounding sphere covers the entire course so nothing is ever culled (track-system.md item 6).
- Lap lengths 1500/900/700: bake only for 1500 and scale? No: height differs; so procedural or bake three variants. Procedural recommended.

======================================================================
## 17. Concrete recommendations for OUR track (summary used by the 20 principles below)

Road: dark warm-grey ribbon 13.2 m (+-6.6) with 4 m dash lines, double centre dash, 0.5 m two-tone curbs, 0.9 m max rail, 2-3 m shoulder, terrain dropping 0.4-1.2 m outside shoulder. Distance bands every 25 m at 6% value. 1 hemisphere + dir light: road albedo ~0.35 -> displayed ~0.52.
Scenery: 4 layers, instanced kits; 80-100 draw calls; <= 120k visible tris via 200 m chunks; fog colour equals horizon; sky gradient dome + 2 silhouette rings.
Pacing: 7 beats, wow moment at ~850-1000 m, calm finish approach.
Obstacles: global jump/slide/dodge grammar with painted road decals telegraphing.

======================================================================
## 18. EIGHT ORIGINAL THEME IDEAS (all different from existing 15)

All can be built from boxes, cylinders, cones, planes, tori, lathe shapes, instanced, with vertex colours; no external art. Palettes are 5 colours: road/anchor, ground, scenery accent, sky/fog, gameplay accent.

### T1. Lantern Festival Night (Harbour of lanterns)
Pitch: dusk-to-night boardwalk race through a floating lantern festival: paper lanterns, pier arches, glowing water reflections. Not the "night stadium" (that is lit sport arena); this is warm lanterns on a waterfront.
Landmarks: (1) a lantern arch tunnel of hundreds of hanging lights; (2) a long wooden pier bridge over still water with lantern boats; (3) a giant lantern tower/pagoda finish gate.
Palette: road #3b2f3f, ground/water #1b2a4a, scenery accent #ff8a3d, sky/fog #4a2c5e, gameplay accent #ffd23f.
Obstacles: jump = low bamboo rail with red tassel; slide = hanging lantern string/banner bar at head height; dodge = stacked lantern crates/boats.
Why smooth/fresh: dark road with glowing unlit lanterns gives excellent contrast and very cheap bloom-like read (MeshBasic emissive spheres); reflections faked with mirrored low-opacity quad; fresh because light is the scenery.
Build ease: very easy (spheres/cones/boxes unlit, instancing lanterns; 1 draw call per type). Risk: night fog colour must stay dark purple not black.

### T2. Tulip Fields and Windmill Dykes
Pitch: flat-country spring race along a dyke road between striped tulip fields, canal and windmills, with low bridges.
Landmarks: (1) rows of striped flower fields forming giant colour stripes (field stripes aligned to road for speed cue); (2) windmill row with turning sails; (3) a drawbridge gate at the finish.
Palette: road #5a5560, ground #6fb04a, scenery accent #e8467c, sky/fog #bfe3f2, gameplay accent #ffe14d.
Obstacles: jump = wooden clog-shaped/low fence barrels (low crates); slide = canal bridge beam / hanging banner; dodge = flower carts / haystacks.
Why: field stripes parallel to road give massive texture flow cheaply (one coloured strip mesh); gentle terrain matches our gentle hills; bright and fresh vs existing dry/cold themes.
Build ease: easy (planes with stripe vertex colours, cylinders+boxes for windmills, rotating sails per 6 instances).

### T3. Volcano Island Lava Road
Pitch: black-sand island road at the foot of a smoking volcano, glowing lava rivers beside the road and ash bridges.
Landmarks: (1) a lava river crossing via stone bridge; (2) a stone ring/arch gateway cut in basalt columns (hexagonal prisms); (3) the erupting volcano silhouette ahead with glowing crater.
Palette: road #2b2a30, ground #1d1c22, scenery accent #ff5a1f, sky/fog #6b3a3a, gameplay accent #ffe9a8.
Obstacles: jump = low basalt slab; slide = hanging rock arch/bone-like ribs beam; dodge = tall basalt hex column cluster or lava-rock boulder.
Why: strong contrast (dark road, glowing edges); orange emissive curbs are the lane guide; fresh palette. Ash-fall particles optional (few points).
Build ease: easy-medium (hex prisms, displaced cone volcano, unlit emissive strips; animated emissive pulse with a single uniform colour lerp).
Differs from red canyon: black, volcanic, glowing.

### T4. Floating Sky Islands / Cloud Bridge
Pitch: road of stone and wood bridges between floating islands above a cloud sea; sky dawn colours; big hanging chains and banners.
Landmarks: (1) a suspended rope bridge section with tall towers; (2) a waterfall spilling off an island into clouds; (3) a ring gate of floating stones around the finish.
Palette: road #6a5a4e, ground (cloud sea) #f4e9f2, scenery accent #7fd6c2, sky/fog #ffc9a8, gameplay accent #ff5d73.
Obstacles: jump = low stone block/rope coil; slide = hanging banner or chain beam; dodge = floating rock pillar / stacked crates.
Why: tall, clear drop-off beside the road emphasises the "raised ribbon" and gives huge sense of speed; clouds as low-poly flat-shaded rounded blobs under fog colour; fresh and calm; no hills needed so smoothness easy.
Build ease: easy (blob = icosahedron detail 1 scaled; islands = cones inverted; ropes = thin boxes).

### T5. Savanna Dusk Migration
Pitch: golden-hour race across savanna with acacia silhouettes and a herd of animal silhouettes running parallel on the horizon.
Landmarks: (1) a giant baobab arch (road passes through a hollow trunk ring); (2) a watering hole with silhouettes of grazing animals; (3) rock kopje with flag at finish.
Palette: road #7a5a3e, ground #c9a35a, scenery accent #3a4a2a (acacia), sky/fog #f2a45c, gameplay accent #f4f0e0.
Obstacles: jump = log/low termite mound; slide = low acacia branch bar; dodge = boulder / thorn bush.
Why: strong silhouette layering (flat dark acacias against orange sky) is the cheapest atmospheric perspective; but must differ from Sahara/Outback via sunset sky and grass, dark silhouettes. Risk: road/ground similar hue -> use darker road with light curbs. Moderately close to Outback; rank lower.
Build ease: easy (umbrella tops = flattened cylinders/cones on thin trunks; animals = box/capsule composites on far ring).

### T6. Neon Carnival Midway
Pitch: night carnival / fair road: ferris wheels, striped tents, bumper rides, arch signs; colourful strings of bulbs.
Landmarks: (1) rotating ferris wheel beside road; (2) a tunnel of striped tent canopy and bulb arches; (3) a giant clown-less "grand gate" with archway and confetti at finish (no characters).
Palette: road #2e2a45, ground #1f1b33, scenery accent #ff3ea5, sky/fog #3b2a6d, gameplay accent #5be3ff.
Obstacles: jump = stacked striped hoops/low barrier; slide = bulb-string beam at head height; dodge = popcorn carts/ticket booths.
Why: unlit bulbs and stripes give maximum "something new" density; road dark so bright objects pop; cheap rhythmic flow via bulb strings (instanced points/small spheres).
Build ease: easy-medium (tori, cylinders, cones; wheel rotation uses 1 matrix; bulbs as Points or instanced icospheres). Similar to Night stadium/ street circuit in mood (night + lights) so risk of repetition; differentiate with big shapes and pink/cyan palette.

### T7. Bamboo Valley and Terraced Rice Hills
Pitch: misty green valley road through bamboo groves and terraced paddies with stone lantern gates (torii-like arches without copying any specific shrine) and a river bridge.
Landmarks: (1) a bamboo tunnel (tall thin cylinders arching, open sides); (2) terraced hillside stairs of green steps; (3) a wide red-and-white arch gate series leading to a hilltop temple roof silhouette.
Palette: road #4a4a44, ground #7fae5a, scenery accent #c93a2f, sky/fog #d6e8dc, gameplay accent #ffd54a.
Obstacles: jump = low bamboo bundle/log; slide = hanging bamboo beam; dodge = stone statue/pile of crates.
Why: soft misty fog-as-horizon is naturally smooth; vertical bamboo rhythm gives excellent speed feel; terraces are simple stepped meshes. Close to Great Wall/Amazon in green mood; differentiate via mist/terraces/red gates.
Build ease: easy (cylinders instanced in rows with jitter, stepped planes).

### T8. Salt Flats Mirror
Pitch: surreal white salt-flat road with a mirror-like sky reflection, giant geometric sculptures, wind turbines and a distant mountain ring; pink and teal lakes along the road.
Landmarks: (1) a row of giant tilted colour-block sculptures forming a gate; (2) wind turbine avenue with slowly rotating blades; (3) a long straight causeway over a pink lake leading to a huge disc/sun monument at finish.
Palette: road #4b4f5c, ground #f1ede6, scenery accent #ff7fa3, sky/fog #cfe6f5, gameplay accent #ff9f1c.
Obstacles: jump = low painted blocks; slide = crossbar of two posts and tinted beam; dodge = tall coloured monoliths.
Why: extreme simplicity and large flat areas = smooth + very cheap; high contrast dark road on white salt (but ground over-bright risk: keep albedo 0.6 so it renders ~0.9); fresh and very photogenic; distinct from Antarctica/glacier via warm colours, from Sahara via flat white and coloured lakes.
Build ease: very easy (boxes, cylinders, discs; turbine = 3 boxes; lakes = coloured planes).

(Also mentioned for completeness, discarded because too close to existing: Alpine meadow (glacier), Tokyo neon (city), Venice canals (palm coast).)

======================================================================
## 19. Ranking of theme ideas by fit (our game: flag-themed international running, first hero Haitian warrior)

Criteria: distinct from existing 15, readability of dark road vs surroundings, cost with procedural geometry, fit with flag/festive identity, smoothness.
1. T2 Tulip Fields and Windmill Dykes - bright, flat, stripes give flow, cheap, strongest contrast to existing themes; flag bunting fits dyke festivals.
2. T4 Floating Sky Islands / Cloud Bridge - unique, easy, strong raised-ribbon read, calm.
3. T1 Lantern Festival Night - gorgeous, cheap emissive, great flag/festival fit (banners, lantern arches); watch dark palette.
4. T3 Volcano Island Lava Road - dramatic contrast, easy hex prisms, strong landmark volcano; Caribbean/volcanic island resonance with Haiti.
5. T8 Salt Flats Mirror - easiest to build and smoothest; slightly less set-piece variety; keep ground albedo low.
6. T7 Bamboo Valley and Rice Terraces - good rhythm; green overlap with Amazon/Great Wall.
7. T6 Neon Carnival Midway - high energy; overlaps night themes.
8. T5 Savanna Dusk Migration - good silhouettes; overlaps Outback/Sahara.

======================================================================
## 20. THE 20 MOST CONCRETE ACTIONABLE PRINCIPLES

1. Road luminance 0.30-0.40 albedo (displays ~0.45-0.6 under our lights) with verge differing by >= 25 greyscale levels; verify with a greyscale screenshot at 50 m.
2. Dashed lane lines 2 m dash / 2 m gap at x=-6,-3,0,3,6; make the centre line double or solid so left/right pairs read.
3. Compute road texture v = arc-length / repeat (e.g. 8 m) so markings flow at exact speed with no seams.
4. Add faint 25 m "distance bands" (6% value) across the road for speed and distance judging.
5. Two-tone curbs 0.5 m wide, alternating every 2 m, plus rails <= 0.9 m high; tall objects only >= 2 m outside the road.
6. Drop the terrain 0.4-1.2 m below the shoulder so the road reads as a raised ribbon and covers road/terrain intersections.
7. Ease curvature (smoothstep) over >= 80-120 m; no S-bends shorter than ~250 m; heading <= 90 deg as now.
8. Do not bank the ribbon (runners are flat-x; 3 deg already floats feet 0.35 m); roll the camera 1.5-3 deg into turns instead.
9. Hills: grade <= 4%, wavelength 150-300 m; put reveals 40-80 m past crests; no obstacles in the 15 m after a crest.
10. Sweep step 2 m (1 m in curves/crests); compute smooth analytic normals, split vertices at curbs.
11. Pace one new thing per ~215 m (10 s): 7 beats per 1500 m, a "wow" at 55-65%, calm approach to the finish; define positions as fractions of TRACK.
12. Four scenery layers; saturation and contrast fall with distance; background silhouette rings attached to camera position so they do not drift.
13. Fog colour == bottom-of-sky gradient == farthest ring colour; sky is a 3-stop vertex-coloured dome with no texture.
14. Small palette: 5 colours, value structure first; scenery saturation <= 60% of obstacles and coins; shift fog/hemi colour with d for biome change.
15. Vertex colours or a 64 px palette texture on merged meshes; bake AO (ground contact darkening, under-bridge shading) into COLOR_0; blob shadows for runners and big props.
16. Instance every repeated prop (InstancedMesh, frustumCulled=false in r128), chunk placements in 200 m groups and toggle .visible by player d; jitter spacing, scale (+-20%), yaw, tint (+-8%).
17. Budget: <= 100-150 draw calls, <= ~120k visible tris, <= 12 materials, textures <= 512 px WebP; reuse existing materials; unlit MeshBasic for glow items.
18. Arches/gates every 120-250 m (span 15 m, clear height >= 6.5 m, camera is 4 m up); at most one solid tunnel, open-sided otherwise; none within the clear zone of obstacles.
19. Obstacle grammar: jump = low wide striped bar (<= 0.9 m); slide = head-height beam with dark gap and down chevrons; dodge = tall narrow saturated block per lane; visual 5-10% larger than hitbox; obstacle hues forbidden in scenery; phrases spaced 25-40 m with 12-20 m calm gaps.
20. For any GLB/baked asset: force colour maps to LinearEncoding, swap to MeshLambertMaterial, merge by material, no Draco/Meshopt/instancing extension (not loaded), keep road exactly on Hf(d); prefer procedural building because 3 lap lengths change heightFn.

======================================================================
## 21. Open items and uncertainty

- Web results were thin; numerical values (dash lengths, grades, budgets) are practitioner rules of thumb and must be tuned with tools/test/shot.mjs on device.
- Not verified on a real phone GPU; SwiftShader draw-call numbers only reflect counts, not time.
