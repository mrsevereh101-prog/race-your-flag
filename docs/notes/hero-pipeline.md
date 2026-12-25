# Hero move pipeline (index.html, build 14): how clips reach the skeletons

Line numbers are for /home/user/race-your-flag/index.html as of this audit (read only).

## 1. Data files
- `models/anims.json?v=6`: race and shared clips, fetched by `loadAnims()` (3519-3521), stored in `ANIM.data`. Top-level `hips` = 0.541 (source hips height).
- `models/anims_home.json?v=6`: home moves `h_*`, fetched by `loadHomeAnims()` (2443-2444), stored in `ANIM.home`.
- Clip format: `{n, fps, N, q:{'mixamorigBone':[x,y,z,w ints*1000 per frame]}, p:[hips y ints*1000]}`.
  - Bone names are already in three.js sanitised form (`mixamorigHips`); GLTFLoader strips the `:` in `mixamorig:Hips`.
  - Race clips run/idle/jump/fall/cheer/flex and all `h_*` clips carry 65 tracks. 13 of those are end bones (HeadTop_End, Toe_End x2, finger *4 x10), which skin no vertices, so that data is wasted.
  - The legacy clips dance/spin/crouch/wave/dizzy/slide carry 22 tracks: Hips, Spine, Spine1, Spine2, Neck, Head, both Shoulder/Arm/ForeArm/Hand, and both UpLeg/Leg/Foot/ToeBase. They have no finger tracks, so fingers keep their GLB rest curl.

## 2. Clip construction (identical in both places)
- Race: `rigClips(H)` (3523-3528), built once per HERO3D key and cached in `H.clips`.
- Home: `homeAttach(r)` (2446-2452), built once per HERO3D key, cached in `H.hclips`, and added to the preview runner's mixer on every `renderPreview` (3799) until `R.homeOk`.
- How a clip is built:
  - `times[i] = i/fps`; duration = `(N-1)/fps`.
  - Each bone gets `QuaternionKeyframeTrack(b+'.quaternion', times, ints/1000)`. These are **raw local quaternions**: there is no normalisation, no per-hero rest or offset, and no retargeting.
  - The hips get `VectorKeyframeTrack('mixamorigHips.position', times, (0, p/1000*k, 0))`, where `k = H.hipsY / ANIM.data.hips` (race) or `H.hipsY / ANIM.home.hips` (home). `H.hipsY` is the GLB Hips node local `position.y` (3536).
  - Hips x/z are forced to 0, so the clips have no root translation.
- Looping:
  - Race: `RIG_ONCE` = {jump, fall, crouch, slide} (3588) get `LoopOnce` + clamp; everything else loops.
  - Home: anything not in `HOME_LOOP` (2442: h_sword, h_shield, h_mutant, h_flexm, h_threat, h_strut, h_sit) is LoopOnce + clamp.
- Runtime per-hero retargeting: **none**. Every hero, skin model and the HD Kapwa gets the same local rotations for every animated bone. Only the hips height is scaled.
  - The clip Hips rotation is absolute, so the six models whose rest faces +X (Hips local = identity: anaya, dmitri, layla, luana, minjun, selam) still end up facing the same way as the others.
  - The only per-hero logic that uses rest poses is `rigRest`/`rigProcPose` (3609-3630), the hand-made jump/slide overlay. It uses world-axis Euler turns, so it assumes a +Z-facing rest.

## 3. Model selection (HD Kapwa)
- `HERO3D` (3424-3440): warrior = `{url:'models/warrior.glb', rig:true, toon:true, hd:'models/warrior_hd.glb'}`. archer = `winddancer.glb`, which is not rigged (procedural `J` skinning via `loadHero3D`/`attachHero3D`). The other heroes are `rig:true`.
- 3441: every entry with `.hd` gets a twin key `id+'@hd'` = `{url:H.hd, rig:true, hero:id, hdModel:true}`. Only warrior has `.hd`.
- `pvKey(hid,key)` (3442) is used only when `buildModel(..., {pv:true})` (3411), i.e. in the home preview from `rebuildPreview` (3790).
  - It returns `'warrior@hd'` once that model is loaded and anims are ready.
  - Otherwise it starts `loadHero3D('warrior@hd')` and shows the light `warrior.glb` meanwhile. `rigReady` (3542) rebuilds the preview when the HD finishes.
  - The race always uses `warrior.glb`.
  - A skin with its own model (`rigKeyFor`, 3516) bypasses the HD.
- `loadRig` (3529-3541):
  - Takes the first SkinnedMesh and sets `map.encoding = LinearEncoding`.
  - HD: `MeshStandardMaterial({map, normalMap (from GLB), normalScale (0.28,0.28), roughness 0.74, metalness 0, skinning})` (3533). Others: `MeshLambertMaterial({map, skinning})`.
  - Measures `hipsY` (local), `headY`, `chestY`, `chestZ` and `shY` (world), plus `top`/`back` from vertices. Quantized vertices are dequantised with `D = bones[0].matrixWorld * boneInverses[0]`; warrior_hd D scale is 0.48746.
- `attachRig` (3566-3587):
  - Scale `S = m.headY / H.headY`, so models are normalised by head-bone height. HD head bone 0.873 vs warrior 0.851, so the HD is drawn 2.5% smaller.
  - holder `rotation.y = PI`.
  - `toonize` only if `H.toon` or `?toon=1`. `warrior@hd` has no `toon`, so the HD gets no toon shading or ink.
  - Material is `hero3dMat` (tinted clone for skins) or `H.mat`.
  - Props are wrapped on RightHand, LeftForeArm, Spine2 and Head bones.
  - Creates the `AnimationMixer` and actions, then `rigPlay(m,'idle')`.
  - Studio mode (`studio.on`, `studioize` 3749) may further convert preview materials to MeshStandardMaterial.
- `driveRig` (3592-3608):
  - Clip choice:
    - run when running, in the air or sliding;
    - fall / spin / dizzy for the stun kinds;
    - cheer when celebrating;
    - otherwise idle, replaced by `HOME[hero].idle` in the preview (warrior: 'idle', the fighter idle from anims.json);
    - an emote overrides.
  - Cross-fade is 0.18 s (`rigPlay` 3589).
  - Run `timeScale` = clamp((2.2+speed*0.42)*1.25/TAU, 0.6, 1.9).
  - `rigProcPose` is layered on top for air/slide.
- Home moves for warrior (HOME, 2427-2441): idle `'idle'`; moves `flex, cheer, h_combo, h_magic, h_taunt, h_roar, h_round, wave`. `pvHeroMove` (2458) picks one on tap or every 5-8 s.

## 4. Which bones each clip animates
- 65-track clips: all 52 deforming bones (Hips..Head, Shoulder/Arm/ForeArm/Hand, 15 finger joints per hand, UpLeg/Leg/Foot/ToeBase) plus the 13 end bones.
  - Many finger tracks are constant: 30 static finger tracks each in idle, run, h_shield, h_taunt, h_combo, h_hurri, h_strut and h_sit.
  - In idle and h_combo the fists are a constant pose.
- 22-track clips: dance, spin, crouch, wave, dizzy, slide. No fingers and no end bones.
- Per-clip details (fps, N, flags) are in `/tmp/claude-0/s/725405850043/scratchpad/audit/clips.txt` and in the clip table of hero-audit.md.

## 5. Consequences
- A raw local quaternion means the same bone frame on every skeleton. The mesh follows each bone's +Y axis, so limb directions match across heroes when every model's bone frames sit on its limbs with the same roll. Any difference in rest roll, or child offsets off the +Y axis, shows up directly as pose error. The table in hero-audit.md gives up to 24-35 deg of world-rest difference at Neck/Head/Shoulder/Hand for some heroes.
- How the data was built, inferred from git history and the numbers:
  - 326b1ce: shared moves retargeted onto warrior.glb as "target rest local x source delta". This is visible in the fingers: every PIP track comes within 0.0-0.1 deg of the target rest and never reaches identity.
  - 91da809 / 2474f74: arm-chain correction `q_new_b = C_parent^-1 * q_old_b * C_b`.
    - C_Arm = 65.5 deg about +-X: L (0.541,0,0,0.841), R (-0.541,0,-0.016,0.841).
    - C_ForeArm: L 64.0 deg (0.523,0,0.082,0.848), R 62.8 deg (-0.516,0.001,-0.074,0.854).
    - Applied to arms and legs only. Hand local was left unchanged, so the hand world rotation follows C_ForeArm (fit residual 3.7/6.8 deg). Fingers were not touched.
