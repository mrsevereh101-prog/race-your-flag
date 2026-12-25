# Baseline: heroes in motion (build 14) - visual critique

All paths below are relative to `/tmp/claude-0/s/725405850043/scratchpad/baseline/heroes/` unless absolute.
Harness: `node tools/test/shot.mjs` (hero / home / race modes). All runs exit 0, no errors (only the
note "not in HERO_OUT" for heroes other than warrior). Scripts used: `_scripts/` (run.sh, job lists,
angles.js, homeface.js, faceweights.py, handpaint.py, fingerscore.py, neckbleed.py, herosheets.py).
Image orientation: in a FRONT view, image-left = character's RIGHT.

---------------------------------------------------------------------------------------------------

## 1. Kapwa (warrior) - DETAILED home model models/warrior_hd.glb (150k tris, 65 bones, 2048 map + normalMap)

### 1.1 Face

What is wrong (evidence: `warrior/mouth_cmp.png`, `warrior/facehead_cmp.png`, `warrior/hd_idle_face/hero_sheet_warrior_idle.png`,
`warrior/home_face_idle_t1.50.png`, `warrior/home_idle/face_t0.30.png ... face_t1.30.png`, `warrior/face_race_vs_hd_idle.png`):

| # | Defect | Where | Sev |
|---|--------|-------|-----|
| F1 | "Bump on the lip": the mouth slides toward the CHARACTER'S RIGHT and the RIGHT mouth corner is dragged down/out into a lump; the right jaw angle bulges outward. In a front view this is IMAGE-LEFT. On the real home screen the hero is shown almost in profile from his right side (face 74 deg away from camera), so the near (right) mouth corner with the lump is exactly what the player sees. | idle (all 3 times t0.3/0.8/1.3, also home idle), h_taunt, h_round t0.3, flex t0.8 - every pose where head yaw relative to chest is large (-35..-53 deg). Almost gone in h_combo t0.8/t1.2 (headYawRel -3/-4 deg). | 3 |
| F2 | Lips part in idle: a thin white teeth line appears between the lips (closed in bind). Lower lip looks heavier/pouty and the mouth looks lopsided. | idle facehead t0.3 / t0.8 (mouth_cmp.png columns 2-3) | 2 |
| F3 | Heavy/lumpy jaw: jaw and chin are stretched downward and toward the neck; jaw line looks thick and the chin long when the head is turned/pitched. | idle, home idle, h_roar t2.2 | 2 |
| F4 | Sleepy look: head pitched DOWN in idle (face pitch in world -15..-18 deg; head pitch relative to chest +12..+13 deg), eyes looking past the camera; upper eyelids in the mesh already cover the top ~20% of the iris in bind pose, so with the head tilted down and seen from the side the eyes read as half-closed. | idle (home screen), h_roar t3.5 | 2 |
| F5 | Skin texture on the face has blotchy, faceted lighter/darker triangle patches (texture bake seams), visible on cheeks, chin and forehead in every close-up; removing the normal map changes nothing (`warrior/normalmap_cmp.png`, `warrior/hd_nonormal_facehead/`), so it is in the base color map. | all | 2 |
| F6 | Head cut by the top of the home canvas at h_roar t3.5; hero partly hidden behind right-side home buttons. | home h_roar (`warrior/home_roar/`) | 1 |

Bind pose (`warrior/hd_bind/`, `warrior/hd_bind_facehead/`): face symmetric, mouth closed, eyes open -> the mesh itself is fine;
the defects F1-F3 come from skinning + the pose.

Measured causes:
- Skin weights (`warrior/hd_faceweights.png`, `warrior/faceweights_hd_vs_race.png`): the HD lower face is shared between Head and
  Neck. Mouth band: Head weight mean 0.79-0.81 (min ~0.46), Neck ~0.20; chin/jaw: Neck 0.40-0.50. The HD Head joint sits at
  y 0.792 (model units) = upper-lip level (eyes 0.849, nose bottom 0.805, mouth 0.778, chin 0.724), i.e. the head pivot is
  in the mouth, and everything below it is half-driven by the Neck. The race model's face is almost pure Head down to the chin.
  Neck-weight bleed on the face front, by height band (below Head joint .. above): warrior_hd .46/.32/.23/.19.
- Pose: the shared fighter `idle` turns Head 42 deg from bind (Neck 11 deg); head yaw relative to chest = -50 deg (head turned
  to the character's LEFT relative to the chest, chest yaw 63 deg). With Neck-weighted lower face, the jaw/mouth stays partly
  behind with the neck while the upper face turns -> the mouth shears toward the character's right and the right corner folds
  ("candy-wrapper" on the lower face). h_combo t1.2 (headYawRel -4) looks almost like bind = proof that it is the twist.
- Home camera: the home preview faces the CHEST to the camera (pv base rotY 1.25 rad), but idle turns the head 50 deg away,
  so the face is 74 deg from the camera (`_scripts/homeface.js`), showing the deformed right cheek; the face is ~150 px tall
  on a phone (pixelRatio <= 2), which makes the lump and the lids the dominant features.

Fix candidates (best first):
1. Re-weight the HD lower face: mouth, lips, chin and jaw 100% Head (copy the race model's face weights / smooth Head
   weight down to the chin line, Neck only below the jaw). Optionally move the Head joint down to jaw-hinge level.
2. Give home idles a head that looks at the camera (post-mixer head/neck look-at or per-hero yaw offset), or rotate the
   preview so the FACE (not the chest) faces the camera.
3. Reduce idle head twist for home (blend Neck/Head yaw 50% toward chest) and remove the +12 deg head pitch down.
4. Open the upper eyelids slightly / raise brows (mesh or texture), clean the faceted face texture.

### 1.2 Hands

Evidence: `warrior/hd_idle_hands/hero_sheet_warrior_idle.png`, `warrior/hd_idle_hands/crop_handR_t0.80.png`,
`warrior/fist_R_hd_vs_race.png`, `warrior/fist_angles_hd_vs_race.png`, `warrior/hands_race_vs_hd.png`,
`warrior/hands_hd_combo_round.png`, `warrior/hd_handpaint_R.png`, `warrior/hd_handpaint_L.png`,
`warrior/handpaint_R_hd__L_race.png`, `warrior/hd_combo/hero_sheet_warrior_h_combo.png`, `warrior/hd_round/hero_sheet_warrior_h_round.png`,
`warrior/hd_flex/hero_sheet_warrior_flex.png`, `warrior/hd_cheer/hero_sheet_warrior_cheer.png`, `warrior/home_hands_idle_t1.50.png`.

| # | Defect | Move / frame | Sev |
|---|--------|--------------|-----|
| H1 | RIGHT fist crumpled: the mesh INDEX finger folds into a sharp hook at its middle knuckle (PIP) and pokes forward; middle finger bends at the wrong place; ring+pinky fold together as one lump; fingertips stick out of the fist instead of tucking into the palm; a lumpy shelf across the knuckles; back of the hand bulges. | idle t0.3/0.8/1.3 (and home idle) | 3 |
| H2 | RIGHT thumb not wrapped: it lies straight along the index side of the fist, pointing forward like a "thumbs-forward" stub; not crossing the fingers. | idle, h_taunt, h_roar | 3 |
| H3 | LEFT hand half-open "claw" instead of a fist: fingers slightly curled and spread, palm open. LFingers only 10 deg from bind in idle, but the HD mesh fingers are modeled straight/open, so the hand stays open (race mesh is modeled pre-curled, so the same values give a clean fist there). Bracer edge cuts across the back of the left hand. | idle all times | 2 |
| H4 | h_combo: both hands are open claws with splayed fingers and a separate thumb (should be fists); index-to-pinky spacing uneven; in t1.2 the open hand is near the chin. | h_combo t0.4/1.2/2.0 | 3 |
| H5 | h_round: hands clawing at the belt; fingertips go INTO the belt buckle / waist. | h_round t0.3/0.8/1.3 | 2 |
| H6 | flex: one hand flat and pushed into the belt/abdomen, the other half-open; no fist on the flexing arm. | flex t0.3/0.8/1.3 | 2 |
| H7 | cheer: raised hand is a cupped open hand instead of a fist; fingers bend unevenly (index sharper than others). | cheer t0.3/0.8/1.3 | 2 |
| H8 | Wrist: bent ~25-30 deg (RHand 12-13 deg, LHand 21-30 deg from bind in idle) - same as the race model, reads OK; no candy-wrapper at the wrist itself; the pinch is in the fingers/knuckles. | all | 1 |

ROOT CAUSE (measured, `_scripts/fingerscore.py`, `_scripts/handpaint.py`): the HD model's finger BONES do not sit inside the
HD mesh fingers:
- Index chain lies OUTSIDE the mesh, in the gap between thumb and index finger. Index2/Index3 own 0 vertices; Index1 owns
  34 (L) / 39 (R) verts vs Pinky 852/828 and Ring 390/462.
- The mesh INDEX finger is moved by the MIDDLE bones, the mesh MIDDLE finger by the RING bones, and mesh RING + PINKY both by
  the PINKY bones (finger weights shifted one finger toward the pinky).
- Bones run straighter and more dorsal than the pre-curled mesh fingers, so joints bend at the wrong place along the finger.
- Clip curls are big (idle RFingers avg 52 deg, In1/Mi1/Ri1/Pi1 ~95 deg from bind), so the wrong assignment shows as
  hooks, lumps and stray tips.
- The light race model (models/warrior.glb) and every other hero have correct, balanced finger ownership (~90-100% of each
  mesh finger owned by its own chain) and give clean compact fists with the same clip data.

Fix candidates (best first):
1. Re-skin the HD hands: transfer finger weights from the race model (nearest-surface weight transfer race -> HD, both
   share bone names/local rotations), or re-place the HD finger bones inside the mesh fingers and re-bind.
2. Quick in-game band-aid (no asset change): for warrior@hd only, override finger bones after the mixer with a fixed
   per-model fist pose tuned on the HD mesh, or freeze the finger bones at bind (open hand) - both avoid the crumple.
3. Per-model finger curl scale/offset table (useful for all heroes whose meshes are modeled open vs pre-curled).

### 1.3 HD vs light race model (same clips)

Evidence: `warrior/race_hd_cmp/hero_sheet_warrior_idle.png`, `warrior/race_combo/`, `warrior/race_round/`, `warrior/race_flex/`,
`warrior/race_cheer/`, `warrior/race_run/`, `warrior/race/`, `warrior/face_race_vs_hd_idle.png`, `warrior/hands_race_vs_hd.png`.
- Race model: compact clean fists in idle/h_combo/h_round/flex/cheer, ink outline hides small creases; face keeps the mouth
  centered in idle (face almost all Head weight), toon shading. Minor: slight finger clipping into belt in h_round.
- HD model: same body motion (identical bone local rotations, different proportions), but hands and lower face deform as above.
- Race shots (Haiti d25/d300): warrior runs fine, shadow OK, no floating, scale consistent with others.
- Verdict: race model READY (minor); HD home model MAJOR FIXES (hands re-skin + lower-face re-weight + home face angle).

---------------------------------------------------------------------------------------------------

## 2. Cross-hero measurements

Home face angle (0 = face looks at the player; `_scripts/homeface.js`, home idle): warrior 74, queen 79, kicker 78,
blake 88, layla 90, selam 91, anaya 92, rapper 96, samurai 96, luana 99, minjun 101, dmitri 117 deg.
Chest-to-camera mostly 5-34 deg (samurai 79, dmitri 92). Idle head yaw relative to chest: warrior -50, samurai -60,
blake -55, rapper -66, dmitri -66, minjun -66, queen -62, kicker -74, anaya -67, layla -66, luana -86, selam -75 deg.
=> On the home screen EVERY hero shows a profile or the back of the head; nobody looks at the player.

Neck-weight bleed on the face front (mean non-Head weight, bands from below the Head joint upward):
warrior_hd .46/.32/.23/.19, warrior .38/.31/.25/.21, samurai .53/.40/.24/.16, blake .55/.37/.24/.15,
kicker .66/.51/.39/.22, dmitri .72/.57/.42/.26, queen .33/.29/.18/.15, layla .43/.25/.18/.14,
rapper .19/.52/.08/.04, minjun/anaya/luana/selam ~.1-.2 (low). Kicker and dmitri are at risk of the same jaw shear as
Kapwa HD but their meshes/toon look hides it better at game size.

Finger ownership (fingerscore): all heroes except warrior_hd OK. Most Tripo meshes have fused "mitten" fingers.
Emote clips dance/spin/crouch/wave/dizzy/slide drive only 22 bones (no fingers, no HeadTop/Toe_End) -> fingers stay
at bind (open) during those, e.g. a waving open hand is fine, but any fist pose before is released instantly.

Bind orientation: dmitri, minjun, anaya, layla, luana, selam are bound facing +x (90 deg vs the others' +z). Fine in game,
but the harness' @bind / facehead views show them in profile and the pitch columns in their angles.txt are not reliable.

---------------------------------------------------------------------------------------------------

## 3. Per-hero defect table

Evidence sheets per hero `<id>/`: SHEET_A_body.png (idle front/34/side x3, run x4, jump, cheer, wave), SHEET_B_close.png
(face, face34, facehead, handL, handR in idle + home-move close-ups), SHEET_C_home.png (home idle + home move, full + crop),
race/ (Haiti d25/d300), `_race_all.png` (all heroes racing).

| Hero | Move | Defect | Sev | Likely cause | Evidence |
|------|------|--------|-----|--------------|----------|
| warrior HD | idle/home | lip/mouth shear to char. right, right corner lump, jaw bulge, lips part | 3 | Neck weights on lower face + 50 deg head twist | warrior/mouth_cmp.png |
| warrior HD | idle/moves | crumpled right fist, hooked index, unwrapped thumb, open left claw | 3 | finger bones misplaced/weights shifted one finger | warrior/fist_R_hd_vs_race.png, warrior/hd_handpaint_R.png |
| warrior HD | h_combo, cheer | open claw hands with splayed fingers instead of fists | 3 | same | warrior/hands_hd_combo_round.png |
| warrior HD | h_round, flex | fingers into belt / abdomen | 2 | same + clip | warrior/hd_round/, warrior/hd_flex/ |
| warrior HD | idle | sleepy eyes, head pitched down 15-18 deg | 2 | idle head pitch + heavy lids | warrior/home_face_idle_t1.50.png |
| warrior HD | all | blotchy faceted face texture | 2 | base color bake | warrior/normalmap_cmp.png |
| warrior HD | home h_roar | head cut by canvas top; hero behind UI buttons | 1 | home framing | warrior/home_roar/ |
| warrior race | h_round | fingertips touch belt | 1 | clip | warrior/race_round/ |
| archer (Aria) | idle | no idle motion: static A-pose | 3 | winddancer.glb auto-skinned 13 bones, procedural poses only, no Mixamo rig | archer/SHEET_A_body.png |
| archer | run/jump | stiff rod arms, no elbow bend; jump = run pose | 2 | 13-bone procedural rig | archer/SHEET_A_body.png |
| archer | home | stands in full profile; home moves (h_bow, h_strut, wave) do NOTHING (frames identical); no bow prop | 3 | no rig for clips | archer/SHEET_C_home.png, archer/home_move/ |
| archer | close | mitten hands; face OK | 1 | mesh | archer/SHEET_B_close.png |
| queen (Malkia) | idle | skirt webs/tents between the knees in the wide fighter stance | 2 | skirt skinned to both UpLegs | queen/SHEET_A_body.png |
| queen | run | skirt rigid, moves as one shell | 1 | skin weights | queen/SHEET_A_body.png |
| queen | idle | right fist: dark blotch/hole on knuckle; fused mitten fingers | 2 | mesh/texture at fist crease | queen/SHEET_B_close.png |
| queen | home h_strut | hands claw-like, long flat thumb | 1 | open mesh + clip curl | queen/SHEET_C_home.png |
| queen | home idle | face in profile (79 deg); fighter stance odd for a queen | 2 | home framing / idle choice | queen/SHEET_C_home.png |
| kicker (Ha-Neul) | cheer | ponytail rigid, passes through back/shoulders when head goes back | 2 | ponytail weighted to Head only | kicker/SHEET_A_body.png |
| kicker | idle | left hand fingers into sash | 1 | clip | kicker/SHEET_B_close.png |
| kicker | home h_round | leg passes through tunic | 1 | cloth | kicker/SHEET_C_home.png |
| kicker | face | good; high neck bleed (.66) but not visible at game size | 1 | weights | kicker/SHEET_B_close.png |
| samurai (Hayato) | home h_sword | holds an invisible sword: fists stacked, interpenetrating each other and the gauntlets | 2 | clip expects a prop | samurai/homeidle_clip/, samurai/SHEET_C_home.png |
| samurai | home h_slash | fists show a hole (grip with nothing in it); t1.98 hand bent back and squashed under the cuff (wrist pinch) | 2 | no prop + wrist weights | samurai/home_move/, samurai/hmove_close/ |
| samurai | home | face 96 deg away, chest 79 deg | 2 | h_sword idle turns body | samurai/SHEET_C_home.png |
| blake | all | floating drone/robot ball near the head swings into backpack/head as he moves | 2 | separate prop weighted to the body/Head | blake/SHEET_A_body.png |
| blake | idle | backpack wand pokes near the head; right fist into vest | 1 | weights/clip | blake/SHEET_B_close.png |
| blake | home h_throw | bends to the ground picking an invisible object; hand pressed into thigh/knee pad | 2 | clip expects a prop | blake/home_move/ |
| rapper (Kid Echo) | all | hands textured pale white/pink while face/arms are dark (looks like white gloves at best, wrong skin at worst) | 3 | texture bake/UV of hands | rapper/SHEET_B_close.png |
| rapper | home | face very dark/underexposed in home lighting | 2 | dark albedo + home light | rapper/SHEET_C_home.png |
| rapper | idle | fist through the gold chain | 1 | clip vs chain | rapper/SHEET_B_close.png |
| dmitri | face | face texture pale with purple/lilac eye area, blurry | 2 | texture | dmitri/SHEET_B_close.png |
| dmitri | home h_flexm | forearm armor plates collide/intersect | 1 | rigid armor + clip | dmitri/home_move/ |
| dmitri | home | shows his back/side (face 117 deg, chest 92 deg) | 2 | h_mutant idle + framing + bind facing +x | dmitri/SHEET_C_home.png |
| minjun | face | face texture blurry/waxy, eyes barely visible slits, mouth smeared | 3 | low-res face texture | minjun/SHEET_B_close.png |
| minjun | home h_shield | hand into thigh | 1 | clip expects a shield prop | minjun/homeidle_clip/ |
| minjun | idle | index finger sticks out of the fist | 1 | finger curl | minjun/SHEET_B_close.png |
| anaya | idle | fist through braid/scarf | 1 | clip vs hair | anaya/SHEET_B_close.png |
| anaya | home | back of the head toward camera (92 deg) | 2 | framing | anaya/SHEET_C_home.png |
| layla | idle/jump/home h_magic | shawl skinned to the arm stretches like a wing/sheet between arm and body | 2 | shawl weighted to arm + spine | layla/SHEET_A_body.png, layla/SHEET_C_home.png |
| layla | cheer | hood/shawl covers the face when the head goes back | 2 | hood weights | layla/SHEET_A_body.png |
| layla | idle | right fist into bodice | 1 | clip | layla/SHEET_B_close.png |
| luana | idle | "gun" fist (index out) pressed into chest | 1 | clip/finger curl | luana/SHEET_B_close.png |
| luana | home | face hidden by hair (99 deg away) | 2 | framing | luana/SHEET_C_home.png |
| selam | idle | skirt webbing between the legs in wide stance | 2 | skirt weights | selam/SHEET_A_body.png |
| selam | idle | fist crumpled over the dress | 1 | clip | selam/SHEET_B_close.png |
| ALL rigged | cheer | head thrown fully back (Neck 42 deg), face to the sky | 1 | clip | */SHEET_A_body.png |
| ALL | race | "To save your progress, please log in" banner overlays the bottom of race shots | 1 | UI nag (not hero) | _race_all.png |

Not seen on any hero: feet sinking or floating, toes twisted, knee popping, scale errors, mesh tearing. Race shots
(`_race_all.png`): all heroes run with shadows at a consistent scale. Wrists OK except samurai h_slash.

---------------------------------------------------------------------------------------------------

## 4. Verdicts

| Hero | Verdict | Main reasons |
|------|---------|--------------|
| warrior (HD home) | MAJOR FIXES | hand re-skin, lower-face re-weight, home face angle, sleepy idle head |
| warrior (race) | READY (minor) | fine in race; minor belt clipping |
| archer | MAJOR FIXES | no Mixamo rig: static idle, rod arms, home moves do nothing |
| rapper | MINOR->MAJOR | pale hand texture (sev 3), dark face on home |
| minjun | MINOR->MAJOR | blurry face texture (sev 3), shield-less h_shield idle |
| dmitri | MINOR FIXES | pale/purple face texture, faces away on home |
| layla | MINOR FIXES | shawl wing stretching, hood over face in cheer |
| blake | MINOR FIXES | drone prop collisions, prop-less h_throw |
| samurai | MINOR FIXES | sword-less h_sword/h_slash, wrist pinch |
| queen | MINOR FIXES | skirt webbing, knuckle blotch |
| selam | MINOR FIXES | skirt webbing, crumpled fist |
| kicker | MINOR FIXES (nearly ready) | rigid ponytail through back |
| anaya | MINOR FIXES (nearly ready) | fist through braid |
| luana | MINOR FIXES (nearly ready) | face hidden on home |

All rigged heroes share the home face-angle problem (section 2).

---------------------------------------------------------------------------------------------------

## 5. Fixes that help the most heroes at once

1. HOME FACE TO CAMERA (all 13): after the mixer in the home preview, rotate Neck/Head (or the whole runner) so the face
   points at the camera, e.g. compute face yaw each frame and blend a head look-at, or replace pv base rotY 1.25 with a
   per-hero/clip value from the measured face angles. Also remove the idle head pitch-down for home. Biggest single win:
   fixes "sleepy" and "profile" looks for everyone, and hides Kapwa's right-corner lump.
2. FIST POSE OVERRIDE (warrior HD, queen, selam, luana, minjun, layla, anaya, rapper): per-model finger curl table
   (scale + offset per finger chain) applied after the mixer, so open-modeled meshes form fists and pre-curled ones do not
   over-curl; plus an optional "hands into body" clamp by pushing arms out a few degrees in idle (fists into chest/vest/
   chain/braid/bodice on 7 heroes).
3. REPLACE THE SHARED FIGHTER IDLE FOR HOME for non-fighters (queen, layla, luana, selam, anaya, archer, rapper): a calm
   standing idle with less head twist removes the clothing collisions and the profile faces together.
4. PROP-FREE MOVES: h_sword, h_slash, h_shield, h_throw, h_bow need props or should be swapped for prop-free moves
   (samurai, minjun, blake, archer).
5. CLOTH WEIGHTS: skirts (queen, selam) and shawl/hood (layla) need inner-thigh / arm weights smoothed toward hips/spine;
   ponytail (kicker) needs a Neck/Spine2 blend.
6. TEXTURES: rapper hands, minjun face, dmitri face, warrior HD face blotches (re-bake or paint fixes).
7. ARCHER: re-rig winddancer.glb with the Mixamo skeleton (like the other Tripo heroes) so it can use all clips.
8. KAPWA HD specifically: transfer finger + lower-face weights from models/warrior.glb onto warrior_hd.glb (same bone names,
   same local rotations) - fixes both owner complaints with one weight-transfer pass.

---------------------------------------------------------------------------------------------------

## 6. Harness changes made (tools/test/shot.mjs, backward compatible; README updated)

- New hero views: `face34` [0.6,0.05,-0.8] (3/4 face close-up from the character's right), `face34l` (3/4 from the
  character's left), `faceside` (profile); `facehead` / `facehead34` = face views that follow the Head bone (camera placed relative to the head's
  current rotation vs bind, so the face is always seen straight on - isolates skinning deformation from head turn).
  Any view starting with `face` / `hand` gets the face / hand framing.
- New code pose `--clip @bind` (skeleton.pose(), rigged heroes only).
- Home mode: homeStart now calls homeAttach on the runner it starts; the frame loop detects when the game rebuilds the
  home preview runner mid-move (that dropped the emote and showed idle instead of the move, seen for kicker h_round and
  blake h_throw), restarts the move up to 3 times and records a note in the run JSON.
- README (tools/test/README.md, untracked) lists the new views and @bind.
