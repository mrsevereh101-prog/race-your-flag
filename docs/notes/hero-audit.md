# Hero models and moves: numbers audit (build 14, read-only study)

- Pipeline note: /tmp/claude-0/s/725405850043/scratchpad/notes/hero-pipeline.md
- Machine-readable results: /tmp/claude-0/s/725405850043/scratchpad/audit/hero-audit.json
- Scripts are in /tmp/claude-0/s/725405850043/scratchpad/audit/. All are Python 3 with numpy and Pillow, and none write to the repo.

| Script | Purpose |
|---|---|
| glb.py | GLB reader |
| rig.py | FK + LBS identical to three.js; validated against the game via the harness to about 0.5 mm |
| models.py | parts B and C |
| hands.py, fingermap.py, bonefit.py, render_hands.py, render_bones.py | part D |
| fixtest.py | numerical test of the finger correction |
| clips.py | part E |
| face.py | part F |
| shoulder.py, headturn.py | per-hero problems found on the way |
| build_audit.py | builds the JSON and tables |

Conventions:
- Quaternions are glTF/three.js (x,y,z,w), local = parent-relative, and `a*b` is Hamilton, the same as three.js `a.multiply(b)`.
- Positions are metres in the GLB bind space: Y up, feet at y=0, model faces +Z (six models face +X; see below). The character's right is -X.

## 0. Ranked concrete defects

### Kapwa: detailed home model, warrior_hd.glb

**1. HD finger skeleton is misplaced (model-side). This is the main cause of the "folded/squashed" fists.**
- Local rest rotations equal warrior.glb's (max difference 0.003 deg), but the joint translations were moved, so the bones no longer sit in the mesh fingers.
- Each bone chain is shifted about one finger toward the thumb:

| Finger | Bone minus mesh-finger, across the hand (L / R) | Notes |
|---|---|---|
| Index | 18.4 / 18.7 mm | Index chain lies outside the mesh |
| Middle | 13.3 / 15.5 mm | |
| Ring | 10.5 / 14.0 mm | |
| Pinky | 8.9 / 12.3 mm | |

  Mesh finger spacing is about 11 mm.
- Along the palm normal, the bone PIPs sit 7-11 mm from the palm plane while the mesh fingers sit at 18-35 mm.
- Which bones dominate each mesh finger (right hand):

| Mesh finger | Dominant bones |
|---|---|
| index | Middle1 33%, Ring2 27%, Middle2 20%; Index 0% |
| middle | Ring2 64%, Ring3 32% |
| ring | Pinky3 83% |
| pinky | Pinky3 100% |

  Index2/Index3 dominate 0-1 vertices (warrior: 16/26).
- Child offsets are no longer on the bone +Y axis: fingers 8-17 deg off (Index2/3 16.5, Middle2/3 15-16, Index1 14-16), Hand 10.7-10.9, Shoulder 18.4. On warrior.glb every one of these is 0.
- Fused webbing: Middle-Ring reaches 0.86-0.98 and Ring-Pinky 0.92-1.14 of finger length (warrior 0.21-0.27). 208 (L) and 242 (R) vertices carry more than 20% weight on two fingers (warrior 49 and 42).
- Effect: the fist curls around the wrong pivots, and ring + pinky bend as one block on Pinky3.

**2. Clip finger tracks over-curl (data-side, all heroes).**
- The finger tracks are "target rest local x source delta". For every PIP the minimum distance to the GLB rest is 0.0-0.1 deg, while the minimum distance to identity equals the rest angle (16-34 deg). Thumb1 never comes within 47-58 deg of identity.
- So the Mixamo T-pose straight finger maps to Kapwa's rest curl (HD rest MCP 18-32 / PIP 19-27 deg), and every fist gets that curl added on top.
- Measured curls:

| Pose | Hand | MCP | PIP | DIP |
|---|---|---|---|---|
| HD idle | right fist | 93 / 111 / 121 / 116 (I/M/R/P) | 111 / 112 / 115 / 121 | 45-48 |
| h_combo / h_taunt | static fist | — | Ring 133-142, Middle 114-126 | Pinky 119 |
| h_magic | left | — | 124-141 | 101-124 |

  Anatomical limits are about MCP 90, PIP 100-110, DIP 80-90.
- Fingertips end 4.4-6.2 cm from the wrist joint.
- Clip flags: 184 finger-extreme flags in idle, 432 in h_combo, 462 in h_shield, 405 in h_sword.

**3. HD face skinning: the lower face is a Head/Neck blend (model-side) and the idle turns the head 42 deg on the neck. This makes the lumpy, heavy jaw and mouth.**
- Head weights:

| Region | Head weight | Neck weight |
|---|---|---|
| Chin | 0.53 | 0.45 |
| Mouth zone | 0.50-0.73 (min 0.502) | max 0.475 |
| Nose | 0.78 | — |
| Eyes | 0.83 | — |

  Head weight first exceeds 0.9 only at y 0.886. All 634 jaw-zone vertices have Neck weight > 0.1.
- The Head joint sits at y 0.8734, about 10 mm above the mouth centre (y 0.8631) and 50 mm behind the lips. The Neck joint is at 0.8233. The Neck→Head offset is 0.050 m on the HD vs 0.027 on warrior.glb.
- Idle on warrior_hd:
  - Head-vs-neck rotation is 39-44 deg in every frame: head turned 44-50 deg toward the character's left relative to the chest, and the face pitched 12-18 deg down in world, which may add to the "sleepy" look.
  - Non-rigid skin displacement relative to the skull at idle@0.3: mouth zone mean 9.55 mm, max 15.0 mm; jaw max 54.4 mm (p90 37.5) at (-0.046, 0.816, -0.018).
  - h_roar@1.5: mouth max 16.8 mm, jaw 52 mm. h_combo@1.0: mouth max 3.5 mm.
- The light warrior.glb has the same design but milder (chin 0.75 head weight; mouth mean 8.4 / max 11.3 mm).
- face-curvature.png panel 6 shows this.

**4. HD arm bones sit off the limb centre (model-side).**
- Mid-slab offset of the bone from the limb centroid (mostly z): LeftArm -24.8 mm, LeftForeArm -17.2 mm, LeftHand -19.7 mm; the right side is similar. warrior.glb: 4-7 mm.
- Hand bone offset/radius ratio: HD 0.79/0.82 vs warrior 0.12/0.25.
- Wrist bends and twists pivot about a point about 2 cm outside the wrist centre, so the wrist volume collapses on one side.

**5. Wrist twist is concentrated at the wrist joint (data plus LBS candy-wrapper).**
- Hand twist relative to the forearm:

| Pose | Twist (deg) | Wrist rotation from rest (deg) |
|---|---|---|
| idle, left | -21 to -30 (all frames) | — |
| h_combo@0.8, left | -35 | 38 |
| run@0.2, left | -41 | — |
| h_magic@1.5, left | -65 | — |
| h_taunt@0.6 (L / R) | -87 / +67 | 98 / 77 |

- Maximum over clips: h_slash 143, h_magic 102, fall 98.7, h_threat 97.6, h_taunt 92.6, h_mutant 90.5, slide 89.7.
- LBS keeps about cos(theta/2) of the wrist radius: 0.92 at 23-35 deg, 0.71 at 90 deg.
- The wrist blend zone itself is normal: hand weight goes 0.11 → 0.89 from -2 to +1 cm on both HD and warrior.
- In idle and h_combo the forearm-hand bend is small (4-34 deg; flex -25..+15, deviation -23..+25), so the wrist is not over-bent. The "folded at the wrist" look comes from defects 1, 2, 4 and 5.

**6. HD face mesh lumps (model-side, small).**
- **Lip bump on the character's right mouth corner (B2):**
  - Centre (-0.0175, 0.8653, 0.0216), radius about 4.5 mm.
  - Height +1.19 mm above an 8 mm-scale smoothed surface (+0.94 mm at 3 mm scale).
  - Peak vertex (-0.0149, 0.8645, 0.0197), mean curvature -779 1/m.
  - Position: 14.6 mm right of the mouth centre, 2.2 mm up, 4.2 mm back. Weights Head 0.71 / Neck 0.29.
  - It also sticks out +1.18 mm vs its mirror twin (after the symmetry-plane fit) at (-0.0222, 0.8661, 0.0219), r 6.2 mm. The left corner has no matching bump.
- Other lumps:

| Lump | Centre | Size |
|---|---|---|
| Right nostril wing (B1) | (-0.0149, 0.8823, 0.026) | r 4.3 mm, +1.30 mm (left wing B3 (0.0088, 0.8823, 0.0267) only +0.86) |
| Upper lip left of centre (B4) | (0.0034, 0.8666, 0.0292) | r 7.4 mm, +0.79 mm |
| Above upper lip (B5) | (-0.0019, 0.8731, 0.0306) | +0.74 mm |
| Under-chin / neck junction | (-0.0012, 0.8296, -0.0008) | r 10.1 mm, +1.54 mm, Neck weight 0.67 |
| Mentolabial groove dent | (-0.0058, 0.842, 0.0293) | r 7.7 mm, -1.63 mm |

- Right half sticks out more:
  - Symmetry plane fit: x-offset -1.73 mm, yaw -1.95 deg; median mirror gap 2.23 → 1.95 mm.
  - Upper-lip / right-nostril region +1.4 to +1.65 mm vs mirror at (-0.0091, 0.8829, 0.0335), r 5.5 mm, and (-0.0081, 0.8802, 0.0312).

**7. Scale and proportion.**
- The HD head bone is at 0.873 vs 0.851 on warrior.glb, so `attachRig` scales the HD by 0.975.
- HD arms rest 63.3/63.5 deg below horizontal vs 65.6/65.5; wrist rest bend 10.1/14.6 vs 12.7/12.7.

### Other heroes (not yet in HERO_OUT; they break when switched on)

**8. Right shoulder bone roll differs from warrior.glb, so the shoulder skin is twisted by the raw clips.**
- Rotation the skin between Spine2 and RightShoulder must absorb, idle@0.3 (warrior 17.6 deg):

| Model | Degrees |
|---|---|
| gas | 172.6 |
| minjun | 170.2 |
| robot | 168.1 |
| shaolin | 105.5 |
| blake | 73.9 |
| anaya | 66.3 |
| layla | 54.6 |
| samurai | 51.2 |

- Local RightShoulder rest is (0, 0.70, 0.71, 0.05-0.10) on minjun/gas/robot vs (0.874, -0.063, 0.018, 0.482) on warrior.
- The minjun back view shows a smeared upper back: shots/shoulder/minjun_shoulder_zoom.png.

**9. Neck/Head rest frames differ by 19-35 deg from warrior.glb, so every clip turns and tilts these heroes' heads differently.**
- Head vs chest, h_combo@1.0, turn/pitch (warrior 0/+1):

| Model | Turn | Pitch |
|---|---|---|
| luana | +37 | +41 |
| selam | +24 | +30 |
| kicker | +19 | +20 |
| rapper | +12 | +23 |
| anaya | +12 | +21 |
| queen | +10 | +13 |

- run@0.2 pitch: luana +50, selam +39 (warrior +11). The heads look up and to the side.
- Visible in shots/headturn/headturn_row.png.

**10. Six models rest facing +X** (Hips local = identity: anaya, dmitri, layla, luana, minjun, selam).
- Harmless for clips, because the clip Hips rotation is absolute.
- It breaks `rigProcPose` (world-axis Euler turns) and the `loadRig` back/chestZ measure, which assumes +Z.

**11. winddancer.glb (archer, Aria) is not rigged.** It uses the procedural `J` skinning, so it gets none of the moves.

### Clip-data defects

**12. h_hurri is a frozen statue.**
- Only Hips rotates (163.7 deg spin); every other bone and the hips height (0.559 m on warrior, 104% of rest) are constant.
- Used by minjun and kicker.

**13. Loop seams in clips that loop in game.**
- Large seams: dance 52.9 deg (RightHand), spin 30.1, run 16.9 (LeftArm), wave 16.8, dizzy 14.3, h_strut 8.7.
- Fine: idle 2.3, cheer 2.8, flex 2.8, h_sword/h_shield/h_mutant/h_threat 0.9-4.6.

**14. Hips height extremes on warrior (y in m and % of rest):**

| Clip | Range |
|---|---|
| crouch | 0.237-1.092 (44-203%) |
| fall | 0.070-0.517 |
| slide | 0.157-0.528 |
| jump | up to 0.698 (130%) |
| h_sit | constant 0.296 (55%); unused |
| idle | 0.441-0.462 (82-86%) |

**15. Data hygiene.**
- No non-normalised quaternions (all within 0.005).
- Sign flips between frames are common (up to 183 per clip in fall). Harmless in three.js slerpFlat, but they break naive lerp or compression.
- 13 end-bone tracks per 65-track clip are wasted.
- Many static finger tracks: 30 in idle, run, h_shield, h_taunt, h_combo, h_hurri, h_strut and h_sit.
- The legacy 22-bone clips (dance, spin, crouch, wave, dizzy, slide) have no finger tracks, so the fingers stay at rest curl.
- Wrist-bend flags (bend > 80, flex > 75 or deviation > 35): h_threat 52, h_slash 17, h_flexm 16, wave 13 (frame 10: bend 76, flex -74, deviation 62), run 8 (right hand radial deviation 45-51), spin 8.

## 1. Exact corrections

### F1. Finger over-curl (clip data or in rigClips/homeAttach at load)

Apply to Thumb, Index, Middle, Ring and Pinky joints 1-3, both hands:

```
X2, X3:   q_new = L_b^-1 * q_clip
X1 (and Thumb1):   q_new = Z_b * L_b^-1 * q_clip,   Z_b = shortestArc(+Y, normalize(T_b))
```

- L_b is the GLB rest local rotation of bone b. It is identical on warrior.glb and warrior_hd.glb and is listed in hero-audit.json `models.*.local_rest_q`.
- T_b is the bone's rest translation in its parent (Hand) frame. Z_b makes a "straight" finger continue its metacarpal (the source T-pose has straight fingers).
- X3 rest rotations are identity, so DIP values are unchanged.
- In three.js: `qNew = Z.clone().multiply(Linv).multiply(qClip)`.
- Tested in fixtest.py / fixtest.json (V3):

| Pose | Before (MCP / PIP / DIP) | After |
|---|---|---|
| warrior.glb idle right fist | 110-121 / 106-124 / 48 | 94-95 / 95 / 48 |
| warrior.glb h_combo | PIP 93-142 | PIP 85-113 |
| warrior.glb run | MCP 102-120 | MCP 82-104 |
| warrior_hd idle right fist | — | MCP 80/90/105/102 (uneven because of defect 1) |

- Pinky DIP 119 in h_combo / h_taunt is in the source data; clamp it to at most 90 by scaling that joint's angle.
- The same formula with each hero's own L_b and T_b fixes all heroes, because every clip finger track follows the "warrior rest x delta" pattern.

### F2. Hand (wrist rest offset)

The arm correction left the Hand local unchanged, so the hand follows C_ForeArm. The correct per-bone form is:

```
q_hand_new = C_fa^-1 * q_hand_cur * C_hand,   C_hand = Wsrc_hand_rest^-1 * Wtgt_hand_rest  (≈ C_fa * L_hand)
```

- C_fa values: L (0.523, 0, 0.082, 0.848), R (-0.516, 0.001, -0.074, 0.854).
- The residual it removes equals the target rest wrist bend: warrior 12.7/12.7 deg, HD 10.1/14.6 deg (fit residual 3.7/6.8 deg).
- This is small next to F1 and F3.

### F3. Twist redistribution (data or runtime after mixer.update)

```
q_hand = swing * twist,  twist = rotation about the hand's local +Y by theta   (swing-twist decomposition)
q_fa'   = q_fa * T(alpha*theta)
q_hand' = T(alpha*theta)^-1 * q_hand,   alpha ≈ 0.5-0.6
```

- T(phi) is a rotation about the forearm's local +Y. The forearm's +Y points along the hand bone direction within about 11-13 deg; for exactness use the axis `(R_fa^-1 * R_hand * Y)`.
- The hand's world pose is unchanged.
- The wrist skin twist drops from θ to (1-α)θ: h_taunt 87 → 35-44 deg, idle 30 → 12-15 deg.

### F4. Per-hero roll alignment (runtime, in rigClips, one constant per bone per hero)

```
K_b = twistY( Wrest_warrior,b^-1 * Wrest_hero,b )      (roll part only, both rest world rotations in the canonical body frame)
q_hero,b = K_parent^-1 * q_clip,b * K_b
```

- Bone directions are unchanged, because K_b is a rotation about the bone's own +Y. Anatomical roll is restored.
- This fixes the RightShoulder flips (minjun/gas/robot roll about -180 deg) and the Neck/Head yaw offsets (roll -14..-25 deg).
- Do not use the full rotation K_b (swing + roll): that would copy each hero's rest arm angle into every pose.

### F5. Face (model)

- Make the face rigid to Head: Head weight 1.0 above the jaw line (y > about 0.845 at the front), with the Neck blend only below the chin and on the neck.
- Smooth the B2 lump: centre (-0.0175, 0.8653, 0.0216), r 4.5 mm, height 1.2 mm (Laplacian smooth within 5 mm, or move the vertices -1.2 mm along the normal). Also B1 on the right nostril wing.
- Optional clip-side fix: move about 50% of the idle Head rotation into Neck (`q_neck' = q_neck * h^0.5`, `q_head' = h^-0.5 * q_head` in the matching frames). This halves the Head-vs-Neck rotation the blended jaw absorbs.

### F6. HD model rig (model)

- Move the finger joints onto the mesh fingers: shift each chain about one finger toward the pinky (9-19 mm) and 10-24 mm toward the palm-normal side where the mesh is. Keep the rotations equal to warrior.glb, put the child offsets back on +Y, recompute the IBMs, and re-weight the fingers.
- Separate the Middle-Ring-Pinky webbing.
- Move the Arm/ForeArm/Hand joints about 2 cm (+Z) into the limb centre.
- Lower the Head joint toward the warrior.glb proportion (Neck→Head 0.027 m).
- Tools: gltf-transform plus numpy. No Blender was needed for the analysis; a rig edit would need a skinning tool.


## 2. B: models (all models/*.glb + models/skins/*.glb)

- Every rigged GLB has the 65 standard Mixamo joints with prefix `mixamorig:`, including 4 joints per finger x 5 fingers x 2 hands (20 per hand). None are missing.
- warrior.glb has one extra joint, `neutral_bone`.
- No GLB has baked animations. Each has one material with a webp base colour; warrior_hd adds a 2048 webp normal map, uses KHR_mesh_quantization (int16 positions, bind D scale 0.48746) and has 150k tris.
- Bind consistency (W x IBM constant), node TRS vs IBM: max deviation 1.9e-5; positions within 3e-6 m; rotations within 0.0011 deg; bone directions within 0.0054 deg. They agree everywhere.
- Weights: no zero-weight vertices, and sums equal 1.
- Heights are in the GLB's own units (all about 0.98 tall). `hips` and `head` are bone world heights; `yaw` is the rest facing (90 = faces +X).

| model | KB | tris | verts | textures | joints | extra | fingers L/R | bbox h | hips | head | headtop | yaw | anims |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| anaya.glb | 1575 | 18461 | 23171 | 1024x1024 webp 275KB | 65 | - | 20/20 | 0.977 | 0.529 | 0.849 | 0.940 | 90.0 | 0 |
| blake.glb | 1329 | 21258 | 20838 | 1024x1024 webp 128KB | 65 | - | 20/20 | 0.970 | 0.510 | 0.828 | 0.990 | 0.0 | 0 |
| dmitri.glb | 1807 | 19139 | 28740 | 1024x1024 webp 220KB | 65 | - | 20/20 | 0.978 | 0.529 | 0.888 | 1.034 | 90.0 | 0 |
| gas.glb | 1527 | 23635 | 23766 | 1024x1024 webp 163KB | 65 | - | 20/20 | 0.978 | 0.491 | 0.759 | 0.905 | 0.0 | 0 |
| kicker.glb | 1270 | 22371 | 19220 | 1024x1024 webp 144KB | 65 | - | 20/20 | 0.979 | 0.511 | 0.813 | 0.977 | 0.0 | 0 |
| knight.glb | 1333 | 21998 | 19769 | 1024x1024 webp 182KB | 65 | - | 20/20 | 0.978 | 0.491 | 0.834 | 0.944 | 0.0 | 0 |
| layla.glb | 1676 | 19893 | 24740 | 1024x1024 webp 287KB | 65 | - | 20/20 | 0.978 | 0.579 | 0.869 | 0.987 | 90.0 | 0 |
| luana.glb | 1916 | 19828 | 29219 | 1024x1024 webp 300KB | 65 | - | 20/20 | 0.978 | 0.552 | 0.835 | 0.917 | 90.0 | 0 |
| minjun.glb | 1712 | 18892 | 26012 | 1024x1024 webp 265KB | 65 | - | 20/20 | 0.978 | 0.529 | 0.854 | 1.009 | 90.0 | 0 |
| queen.glb | 1325 | 21999 | 19815 | 1024x1024 webp 171KB | 65 | - | 20/20 | 0.979 | 0.484 | 0.774 | 0.883 | 0.0 | 0 |
| rapper.glb | 1409 | 21999 | 22039 | 1024x1024 webp 142KB | 65 | - | 20/20 | 0.979 | 0.449 | 0.816 | 0.989 | 0.0 | 0 |
| robot.glb | 1286 | 22000 | 19360 | 1024x1024 webp 156KB | 65 | - | 20/20 | 0.979 | 0.484 | 0.755 | 0.856 | 0.0 | 0 |
| samurai.glb | 1417 | 22000 | 22143 | 1024x1024 webp 145KB | 65 | - | 20/20 | 0.977 | 0.513 | 0.834 | 0.971 | 0.0 | 0 |
| selam.glb | 1714 | 19058 | 25407 | 1024x1024 webp 297KB | 65 | - | 20/20 | 0.977 | 0.544 | 0.838 | 0.956 | 90.0 | 0 |
| shaolin.glb | 1290 | 21999 | 19809 | 1024x1024 webp 137KB | 65 | - | 20/20 | 0.980 | 0.519 | 0.852 | 1.007 | -0.0 | 0 |
| viking.glb | 1329 | 22000 | 20091 | 1024x1024 webp 162KB | 65 | - | 20/20 | 0.978 | 0.449 | 0.900 | 1.109 | 0.0 | 0 |
| warrior.glb | 965 | 20673 | 13290 | 1024x1024 webp 151KB | 66 | neutral_bone | 20/20 | 0.979 | 0.537 | 0.851 | 0.915 | -1.2 | 0 |
| warrior_hd.glb | 6575 | 149996 | 119285 | 2048x2048 webp 469KB, 2048x2048 webp 602KB | 65 | - | 20/20 | 0.975 | 0.545 | 0.873 | 0.993 | -1.2 | 0 |
| winddancer.glb | 812 | 20665 | 17783 | 1024x1024 webp 134KB | - | - | -/- | 0.981 | - | - | - | - | 0 |
| skins/continentchamp.glb | 1488 | 21422 | 19017 | 1024x1024 webp 179KB | 65 | - | 20/20 | 0.974 | 0.541 | 0.824 | 0.961 | 0.0 | 0 |
| skins/garage.glb | 1236 | 21170 | 19452 | 1024x1024 webp 107KB | 65 | - | 20/20 | 0.979 | 0.499 | 0.843 | 1.081 | 0.0 | 0 |
| skins/mechpilot.glb | 1255 | 20859 | 19278 | 1024x1024 webp 136KB | 65 | - | 20/20 | 0.977 | 0.491 | 0.807 | 0.962 | 0.0 | 0 |
| skins/neonhacker.glb | 1849 | 31187 | 30002 | 1024x1024 webp 125KB | 65 | - | 20/20 | 0.979 | 0.438 | 0.817 | 0.880 | 0.0 | 0 |
| skins/redblack.glb | 1354 | 19827 | 17943 | 1024x1024 webp 123KB | 65 | - | 20/20 | 0.973 | 0.541 | 0.824 | 0.961 | 0.0 | 0 |
| skins/stormking.glb | 1268 | 18874 | 16657 | 1024x1024 webp 118KB | 65 | - | 20/20 | 0.975 | 0.541 | 0.824 | 0.961 | 0.0 | 0 |
| skins/stormtiger.glb | 1220 | 22000 | 19194 | 1024x1024 webp 99KB | 65 | - | 20/20 | 0.980 | 0.507 | 0.798 | 0.962 | 0.0 | 0 |

## 3. C: rest pose

### 3.1 Directions

- Arms are in degrees below horizontal (T = 0, A about 45-65); legs are in degrees from vertical; `wrist bend` is the forearm→hand angle.
- Computed from node TRS; the IBM-derived directions agree within 0.0054 deg.
- Per-finger MCP/PIP/DIP rest curls are in models.txt (warrior: In 28/11/0, Mi 24-28/30/0, Ri 17-19/27-29/0, Pi 19-21/22-25/0).

| model | upperarm L/R | forearm L/R | hand L/R | wrist bend L/R | thigh L/R | shin L/R | foot from vertical | #bones >5deg vs warrior (world) |
|---|---|---|---|---|---|---|---|---|
| anaya.glb | 65.51/65.51 | 57.12/55.65 | 62.44/63.1 | 5.42/7.52 | 4.18/4.18 | 7.78/7.78 | 58.04 | 38 |
| blake.glb | 66.01/66.01 | 67.59/64.3 | 76.7/77.09 | 9.43/13.89 | 5.92/5.92 | 7.74/7.74 | 58.17 | 46 |
| dmitri.glb | 60.92/60.92 | 53.35/50.66 | 66.33/68.24 | 19.65/27.39 | 7.34/7.34 | 12.51/12.51 | 57.79 | 42 |
| gas.glb | 59.45/59.45 | 54.94/54.23 | 48.04/44.97 | 7.44/14.99 | 7.88/7.88 | 12.14/12.14 | 54.28 | 46 |
| kicker.glb | 56.91/56.91 | 49.88/48.94 | 51.06/50.51 | 1.86/4.39 | 5.01/5.01 | 10.39/10.39 | 59.9 | 49 |
| knight.glb | 53.76/53.76 | 50.32/48.24 | 48.8/44.58 | 3.1/7.69 | 5.39/5.39 | 10.96/11.36 | 59.35 | 47 |
| layla.glb | 70.66/70.66 | 59.09/58.91 | 71.85/66.49 | 12.81/7.65 | 5.43/4.56 | 11.51/13.08 | 49.34 | 44 |
| luana.glb | 61.74/61.74 | 54.65/54.18 | 62.56/61.2 | 8.02/7.19 | 6.2/6.2 | 11.35/11.35 | 38.16 | 49 |
| minjun.glb | 66.57/66.57 | 58.97/56.31 | 67.41/70.35 | 8.58/14.42 | 3.87/3.87 | 6.85/6.85 | 55.95 | 41 |
| queen.glb | 52.92/52.92 | 45.74/47.52 | 45.98/43.32 | 2.91/4.22 | 5.11/5.11 | 8.49/8.49 | 50.49 | 43 |
| rapper.glb | 62.31/62.31 | 49.17/48.65 | 52.78/52.69 | 4.66/5.08 | 6.55/6.55 | 11.12/11.12 | 61.53 | 47 |
| robot.glb | 51.87/51.87 | 46.3/46.18 | 58.77/56.63 | 15.4/13.59 | 7.89/8.81 | 13.33/13.33 | 50.51 | 46 |
| samurai.glb | 48.24/48.24 | 48.84/47.74 | 52.16/51.95 | 3.63/4.31 | 4.04/4.04 | 10.21/10.21 | 56.71 | 48 |
| selam.glb | 62.81/63.32 | 55.72/54.1 | 57.43/57.27 | 2.49/3.29 | 0.92/0.92 | 6.6/6.6 | 45.07 | 49 |
| shaolin.glb | 57.14/57.14 | 51.17/49.52 | 56.08/57.9 | 5.08/8.39 | 6.33/6.33 | 11.93/11.93 | 57.85 | 48 |
| viking.glb | 65.67/65.67 | 55.72/55.12 | 63.01/63.23 | 8.28/9.05 | 4.81/5.94 | 13.83/13.83 | 61.26 | 42 |
| warrior.glb | 65.56/65.51 | 62.61/61.62 | 64.4/62.12 | 12.66/12.67 | 7.21/7.07 | 7.08/7.68 | 50.51 | 0 |
| warrior_hd.glb | 63.3/63.47 | 63.52/61.23 | 62.1/63.4 | 10.1/14.62 | 8.21/8.04 | 6.71/6.54 | 56.7 | 0 |
| skins/continentchamp.glb | 61.06/61.06 | 59.94/58.85 | 62.09/62.12 | 3.09/3.58 | 3.58/3.58 | 9.69/9.69 | 55.52 | 44 |
| skins/garage.glb | 68.55/68.55 | 68.02/66.41 | 73.41/74.11 | 5.43/7.86 | 2.79/2.79 | 13.1/13.1 | 66.42 | 45 |
| skins/mechpilot.glb | 70.94/70.94 | 65.04/66.29 | 74.06/70.77 | 13.03/7.72 | 5.8/5.8 | 11.14/11.14 | 47.41 | 44 |
| skins/neonhacker.glb | 65.46/65.46 | 70.26/68.19 | 68.06/68.26 | 7.05/3.41 | 7.07/7.07 | 5.32/5.95 | 54.9 | 40 |
| skins/redblack.glb | 61.06/61.06 | 59.94/58.85 | 62.09/62.12 | 3.09/3.58 | 3.58/3.58 | 9.69/9.69 | 55.52 | 44 |
| skins/stormking.glb | 61.06/61.06 | 59.94/58.85 | 62.09/62.12 | 3.09/3.58 | 3.58/3.58 | 9.69/9.69 | 55.52 | 44 |
| skins/stormtiger.glb | 60.46/60.46 | 57.01/56.58 | 56.04/54.45 | 2.84/4.85 | 4.65/4.65 | 6.22/6.22 | 59.92 | 48 |

### 3.2 Each hero vs warrior.glb (the skeleton the moves were authored on)

- Cells are world rest rotation difference / roll about the bone axis, in degrees, in the canonical body frame. Directions don't matter for raw-quaternion playback; roll does, see F4.
- Every listed hero has 38-49 bones over 5 deg. The full bone-by-bone list is in hero-audit.json `models.<file>.vs_warrior_gt5deg` and in models.txt.

| model | Neck | Head | LShoulder | RShoulder | LArm | RArm | LForeArm | RForeArm | LHand | RHand | LUpLeg | RUpLeg | LLeg | RLeg | LFoot | RFoot | fingers >5 (max) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| anaya | 24/-18 | 24/-18 | 21/-3 | 72/-70 | 3/+2 | 1/+1 | 12/+7 | 20/+18 | 6/+3 | 5/+4 | 4/+2 | 4/+3 | 4/-2 | 6/-3 | 13/+8 | 14/+10 | 24 (LeftThumb1 34) |
| blake | 19/-14 | 19/-14 | 25/-6 | 86/-84 | 3/-1 | 8/-6 | 9/+3 | 24/+18 | 10/-3 | 11/-2 | 9/+6 | 11/+9 | 6/-2 | 8/-4 | 10/+7 | 13/+10 | 30 (RightThumb1 31) |
| dmitri | 21/-15 | 21/-15 | 12/-2 | 33/-31 | 5/+0 | 7/-4 | 19/+11 | 33/+29 | 10/+5 | 14/+3 | 9/+6 | 11/+9 | 9/-5 | 12/-8 | 10/+5 | 13/+8 | 24 (LeftThumb1 51) |
| gas | 21/-15 | 21/-15 | 32/+0 | 180/-180 | 7/-1 | 11/-7 | 8/+2 | 9/+5 | 23/-2 | 28/-11 | 3/+2 | 4/+3 | 6/-3 | 8/-6 | 7/+4 | 8/+6 | 30 (RightMiddle2 55) |
| kicker | 5/-4 | 5/-4 | 21/+0 | 21/+0 | 11/+4 | 12/+8 | 13/+4 | 16/+9 | 16/+1 | 14/+1 | 6/+5 | 8/+7 | 5/-3 | 8/-5 | 13/+8 | 16/+12 | 30 (LeftMiddle2 45) |
| knight | 21/-15 | 21/-15 | 7/+1 | 23/+22 | 12/-2 | 16/-9 | 15/+6 | 23/+18 | 17/+4 | 22/+12 | 8/+6 | 10/+8 | 9/-5 | 12/-8 | 11/+7 | 15/+11 | 30 (LeftMiddle2 41) |
| layla | 19/-14 | 19/-14 | 22/-1 | 55/-51 | 6/+2 | 5/+1 | 14/+8 | 21/+18 | 6/+2 | 7/+6 | 5/+4 | 7/+6 | 8/-5 | 11/-8 | 3/+0 | 4/-0 | 28 (LeftThumb1 35) |
| luana | 35/-25 | 35/-25 | 9/+1 | 21/+18 | 6/+3 | 6/+4 | 9/+3 | 10/+7 | 8/-1 | 9/-3 | 5/+4 | 7/+6 | 5/-3 | 8/-5 | 16/-9 | 18/-12 | 30 (RightMiddle2 43) |
| minjun | 24/-18 | 24/-18 | 32/+0 | 180/-180 | 1/+0 | 5/-4 | 15/+9 | 27/+23 | 6/+4 | 7/+4 | 6/+4 | 7/+6 | 4/-1 | 6/-3 | 9/+6 | 10/+8 | 26 (LeftMiddle2 22) |
| queen | 8/-6 | 8/-6 | 21/+0 | 21/+0 | 16/+6 | 20/+15 | 17/+3 | 16/+9 | 23/+1 | 24/-1 | 4/+3 | 5/+4 | 6/-3 | 9/-5 | 3/+1 | 2/+1 | 30 (RightMiddle2 58) |
| rapper | 29/-21 | 29/-21 | 27/+0 | 27/+0 | 6/-2 | 13/-10 | 14/+2 | 14/+5 | 20/-3 | 21/-10 | 5/+4 | 7/+6 | 8/-4 | 10/-7 | 15/+10 | 18/+15 | 30 (LeftMiddle2 39) |
| robot | 8/-6 | 8/-6 | 33/-1 | 178/-178 | 15/-3 | 20/-13 | 17/+5 | 21/+14 | 9/+1 | 10/+3 | 8/+6 | 11/+8 | 11/-7 | 14/-10 | 4/+1 | 4/+3 | 30 (LeftMiddle2 57) |
| samurai | 12/-9 | 12/-9 | 18/-4 | 57/-55 | 17/+1 | 18/-2 | 14/+2 | 16/+7 | 19/-1 | 19/-5 | 10/+7 | 12/+9 | 4/-2 | 6/-4 | 9/+4 | 12/+7 | 30 (RightMiddle2 42) |
| selam | 25/-18 | 25/-18 | 12/-0 | 12/+1 | 14/+8 | 15/+13 | 15/+8 | 28/+25 | 11/+6 | 16/+12 | 9/+5 | 10/+6 | 4/-1 | 7/-3 | 11/-3 | 10/-4 | 30 (RightMiddle2 57) |
| shaolin | 20/-14 | 20/-14 | 29/-6 | 105/-102 | 8/+0 | 10/-4 | 17/+9 | 29/+25 | 13/+5 | 12/+8 | 4/+3 | 5/+4 | 6/-3 | 8/-6 | 11/+5 | 14/+8 | 29 (RightMiddle2 36) |
| viking | 28/-20 | 28/-20 | 9/-1 | 12/-8 | 4/-2 | 10/-8 | 11/+6 | 19/+16 | 4/+2 | 3/+2 | 8/+6 | 10/+8 | 12/-7 | 15/-11 | 15/+7 | 19/+12 | 24 (RightIndex1 25) |
| warrior_hd | 0/-0 | 0/-0 | 0/+0 | 0/+0 | 0/+0 | 0/+0 | 0/+0 | 0/+0 | 0/+0 | 0/+0 | 0/+0 | 0/+0 | 0/+0 | 0/+0 | 0/+0 | 0/+0 | 0 |
| skins/continentchamp | 22/-16 | 22/-16 | 16/-1 | 31/-26 | 6/-2 | 12/-9 | 3/+1 | 4/+3 | 9/-2 | 10/-6 | 7/+5 | 8/+7 | 5/-3 | 7/-5 | 7/+5 | 8/+7 | 30 (RightPinky2 23) |
| skins/garage | 10/-8 | 10/-8 | 28/-6 | 99/-96 | 4/-1 | 8/-6 | 14/+6 | 18/+13 | 7/-1 | 9/-4 | 10/+7 | 11/+9 | 12/-7 | 15/-10 | 21/+13 | 26/+21 | 28 (LeftThumb1 34) |
| skins/mechpilot | 6/-5 | 6/-5 | 24/-2 | 69/-65 | 8/-2 | 12/-8 | 2/+0 | 5/-0 | 9/-3 | 11/-8 | 9/+7 | 11/+9 | 9/-5 | 12/-8 | 6/-3 | 8/-5 | 26 (RightThumb1 23) |
| skins/neonhacker | 23/-17 | 23/-17 | 13/-1 | 29/-26 | 6/-3 | 14/-11 | 11/+3 | 12/+7 | 6/+1 | 4/-0 | 9/+7 | 12/+9 | 4/-0 | 5/-2 | 9/+2 | 9/+4 | 22 (LeftPinky2 19) |
| skins/redblack | 22/-16 | 22/-16 | 16/-1 | 31/-26 | 6/-2 | 12/-9 | 3/+1 | 4/+3 | 9/-2 | 10/-6 | 7/+5 | 8/+7 | 5/-3 | 7/-5 | 7/+5 | 8/+7 | 30 (RightPinky2 23) |
| skins/stormking | 22/-16 | 22/-16 | 16/-1 | 31/-26 | 6/-2 | 12/-9 | 3/+1 | 4/+3 | 9/-2 | 10/-6 | 7/+5 | 8/+7 | 5/-3 | 7/-5 | 7/+5 | 8/+7 | 30 (RightPinky2 23) |
| skins/stormtiger | 19/-14 | 19/-14 | 23/+0 | 23/+0 | 5/+1 | 6/-1 | 8/-1 | 10/-6 | 17/-4 | 19/-11 | 4/+3 | 5/+4 | 5/-1 | 7/-3 | 14/+9 | 16/+13 | 30 (LeftMiddle2 44) |

### 3.3 warrior_hd vs warrior

- Same joint names and same local rest rotations: max 0.0030 deg.
- 61 joint translations differ, so the child offsets in the bone frame are no longer on +Y.
- Finger rest curl on HD: MCP 18-32 / PIP 19-27; warrior: MCP 17-28 / PIP 11-31.

| bone | warrior child dir (local) | HD child dir (local) | off-axis deg HD |
|---|---|---|---|
| RightShoulder | [0.0, 1.0, -0.0] | [0.055, 0.949, -0.311] | 18.4 |
| LeftShoulder | [0.0, 1.0, 0.0] | [0.04, 0.949, 0.313] | 18.4 |
| LeftHandIndex2 | [-0.0, 1.0, -0.0] | [0.283, 0.958, -0.045] | 16.7 |
| LeftHandIndex3 | [-0.0, 1.0, -0.0] | [0.283, 0.958, -0.044] | 16.6 |
| RightHandIndex3 | [-0.0, 1.0, -0.0] | [0.282, 0.959, -0.001] | 16.4 |
| RightHandIndex2 | [-0.0, 1.0, -0.0] | [0.282, 0.959, -0.001] | 16.4 |
| RightHandMiddle3 | [0.0, 1.0, -0.0] | [0.172, 0.96, -0.222] | 16.3 |
| RightHandMiddle2 | [0.0, 1.0, 0.0] | [0.172, 0.96, -0.221] | 16.3 |
| LeftHandIndex1 | [0.0, 1.0, -0.0] | [0.065, 0.96, 0.271] | 16.2 |
| LeftHandMiddle3 | [0.0, 1.0, -0.0] | [0.222, 0.965, 0.14] | 15.2 |
| LeftHandMiddle2 | [0.0, 1.0, -0.0] | [0.222, 0.965, 0.14] | 15.2 |
| LeftHandPinky3 | [-0.0, 1.0, -0.0] | [-0.153, 0.969, -0.196] | 14.4 |
| LeftHandPinky2 | [0.0, 1.0, 0.0] | [-0.153, 0.969, -0.196] | 14.4 |
| RightHandIndex1 | [0.0, 1.0, 0.0] | [0.107, 0.97, -0.219] | 14.1 |
| LeftHandThumb1 | [0.0, 1.0, -0.0] | [-0.14, 0.971, -0.195] | 13.9 |
| LeftHandRing1 | [-0.0, 1.0, 0.0] | [0.037, 0.977, -0.21] | 12.3 |
| RightHand | [0.127, 0.992, -0.007] | [0.159, 0.982, 0.104] | 10.9 |
| LeftHand | [0.113, 0.993, 0.044] | [0.182, 0.982, 0.04] | 10.7 |
| LeftHandThumb3 | [0.0, 1.0, -0.0] | [-0.151, 0.984, -0.099] | 10.4 |
| LeftHandThumb2 | [0.0, 1.0, 0.0] | [-0.151, 0.984, -0.099] | 10.4 |
| RightHandRing1 | [0.0, 1.0, 0.0] | [0.008, 0.984, 0.18] | 10.4 |
| LeftHandPinky1 | [-0.0, 1.0, -0.0] | [-0.014, 0.989, -0.148] | 8.5 |
| RightHandPinky3 | [-0.0, 1.0, 0.0] | [-0.106, 0.99, 0.096] | 8.2 |
| RightHandPinky2 | [-0.0, 1.0, -0.0] | [-0.106, 0.99, 0.096] | 8.2 |


## 4. D: hands

### 4.1 Wrist and finger angles on warrior_hd in clip poses (hands.py, rig validated against the game)

| pose | side | forearm-hand bend | flex (+palmar) | dev (+radial) | twist vs forearm | wrist rot from rest | MCP/PIP/DIP Th In Mi Ri Pi | tip-to-wrist cm I/M/R/P |
|---|---|---|---|---|---|---|---|---|
| REST | L | 10.1 | | | | | 13/23/0 18/20/-0 22/20/-0 31/22/-0 32/27/-0 | |
| REST | R | 14.6 | | | | | 2/26/0 21/22/-0 21/19/-0 26/20/-0 23/25/-0 | |
| idle@0.00 | L | 11.3 | 0.9 | 1.0 | -23.4 | 23.5 | 30/51/12 23/32/6 34/32/6 43/34/6 44/40/6 | 10.6/10.0/8.9/7.9 |
| idle@0.00 | R | 12.3 | -11.2 | 0.7 | 3.2 | 11.6 | 20/79/22 93/111/45 111/112/47 121/115/47 116/121/48 | 5.8/4.8/4.4/4.8 |
| idle@0.30 | L | 7.1 | -1.1 | -2.8 | -29.8 | 29.9 | 30/51/12 23/32/6 34/32/6 43/34/6 44/40/6 | 10.6/10.0/8.9/7.9 |
| idle@0.30 | R | 12.3 | -11.6 | 0.7 | 3.4 | 12.0 | 20/79/22 93/111/45 111/112/47 121/115/47 116/121/48 | 5.8/4.8/4.4/4.8 |
| idle@0.75 | L | 9.8 | -3.6 | 0.2 | -21.4 | 21.7 | 30/51/12 23/32/6 34/32/6 43/34/6 44/40/6 | 10.6/10.0/8.9/7.9 |
| idle@0.75 | R | 12.5 | -12.2 | 0.8 | 3.9 | 12.8 | 20/79/22 93/111/45 111/112/47 121/115/47 116/121/48 | 5.8/4.8/4.4/4.8 |
| idle@1.20 | L | 8.5 | -3.8 | -1.3 | -23.0 | 23.3 | 30/51/12 23/32/6 34/32/6 43/34/6 44/40/6 | 10.6/10.0/8.9/7.9 |
| idle@1.20 | R | 12.5 | -12.3 | 0.7 | 2.7 | 12.6 | 20/79/22 93/111/45 111/112/47 121/115/47 116/121/48 | 5.8/4.8/4.4/4.8 |
| h_combo@0.20 | L | 21.7 | 14.6 | 4.2 | 0.9 | 14.5 | 10/62/29 48/103/49 59/114/50 71/134/62 78/112/119 | 6.2/5.4/5.6/5.8 |
| h_combo@0.20 | R | 33.8 | -7.2 | 24.6 | 4.5 | 23.4 | 17/68/32 49/106/49 57/113/51 65/133/63 67/110/119 | 6.2/5.6/5.5/5.8 |
| h_combo@0.40 | L | 4.8 | 1.8 | -10.5 | -7.1 | 12.8 | 10/62/29 48/103/49 59/114/50 71/134/62 78/112/119 | 6.2/5.4/5.6/5.8 |
| h_combo@0.40 | R | 34.3 | -20.3 | 23.9 | 5.0 | 28.5 | 17/68/32 49/106/49 57/113/51 65/133/63 67/110/119 | 6.2/5.6/5.5/5.8 |
| h_combo@0.80 | L | 11.8 | -13.2 | -3.9 | -35.1 | 38.1 | 10/62/29 48/103/49 59/114/50 71/134/62 78/112/119 | 6.2/5.4/5.6/5.8 |
| h_combo@0.80 | R | 13.8 | 4.8 | -9.8 | 7.7 | 13.0 | 17/68/32 49/106/49 57/113/51 65/133/63 67/110/119 | 6.2/5.6/5.5/5.8 |
| h_combo@1.00 | L | 23.0 | -25.2 | -6.3 | -19.6 | 33.6 | 10/62/29 48/103/49 59/114/50 71/134/62 78/112/119 | 6.2/5.4/5.6/5.8 |
| h_combo@1.00 | R | 23.2 | 11.9 | -22.9 | 0.0 | 25.8 | 17/68/32 49/106/49 57/113/51 65/133/63 67/110/119 | 6.2/5.6/5.5/5.8 |
| h_combo@1.50 | L | 14.7 | -14.6 | -0.6 | -10.6 | 18.0 | 10/62/29 48/103/49 59/114/50 71/134/62 78/112/119 | 6.2/5.4/5.6/5.8 |
| h_combo@1.50 | R | 3.8 | -5.5 | -9.9 | -21.3 | 23.7 | 17/68/32 49/106/49 57/113/51 65/133/63 67/110/119 | 6.2/5.6/5.5/5.8 |
| h_combo@2.00 | L | 20.9 | -21.5 | 0.1 | -2.3 | 21.7 | 10/62/29 48/103/49 59/114/50 71/134/62 78/112/119 | 6.2/5.4/5.6/5.8 |
| h_combo@2.00 | R | 25.5 | -2.7 | 14.2 | 4.4 | 14.1 | 17/68/32 49/106/49 57/113/51 65/133/63 67/110/119 | 6.2/5.6/5.5/5.8 |
| flex@0.50 | L | 26.1 | -25.8 | -21.1 | 12.3 | 34.6 | 23/30/10 20/42/25 41/60/44 54/72/50 54/71/62 | 10.0/7.6/6.1/5.6 |
| flex@0.50 | R | 28.3 | 19.6 | -19.6 | -30.1 | 42.2 | 29/34/35 43/90/61 62/87/41 84/68/54 70/70/25 | 6.2/5.5/4.5/5.1 |
| flex@1.20 | L | 19.3 | -21.2 | -14.5 | 9.5 | 26.9 | 23/30/10 20/39/24 40/58/42 54/70/48 54/69/60 | 10.2/7.8/6.2/5.6 |
| flex@1.20 | R | 4.0 | -11.7 | -13.7 | -6.6 | 19.3 | 29/34/35 43/90/61 62/87/41 84/68/54 70/70/25 | 6.2/5.5/4.5/5.1 |
| cheer@0.60 | L | 30.8 | 9.2 | 20.8 | -4.1 | 21.5 | 7/40/22 -14/42/6 18/43/10 46/44/13 46/46/14 | 10.9/10.2/8.4/7.4 |
| cheer@0.60 | R | 20.9 | -26.5 | -1.6 | -19.2 | 33.5 | 29/34/35 43/90/61 62/87/41 84/68/54 70/70/25 | 6.2/5.5/4.5/5.1 |
| run@0.20 | L | 18.1 | -19.6 | -3.0 | -41.2 | 46.0 | 14/49/16 81/77/47 102/79/48 115/82/47 134/88/49 | 5.5/4.1/3.5/3.9 |
| run@0.20 | R | 56.6 | -42.0 | 48.1 | 19.7 | 52.4 | 4/54/15 82/79/47 100/78/48 115/81/48 115/86/49 | 5.5/4.2/3.3/3.8 |
| h_roar@1.50 | L | 36.5 | -25.5 | 23.4 | -53.0 | 57.2 | 24/47/22 61/76/61 80/77/57 92/79/58 93/85/58 | 6.1/5.0/4.4/4.1 |
| h_roar@1.50 | R | 35.4 | -9.8 | 26.5 | 6.3 | 25.8 | 30/54/44 60/99/35 74/83/64 83/84/65 79/108/34 | 5.8/5.2/4.7/4.3 |
| h_taunt@0.60 | L | 26.8 | -23.8 | -25.6 | -86.9 | 97.9 | 10/62/29 48/103/49 59/114/50 71/134/62 78/112/119 | 6.2/5.4/5.6/5.8 |
| h_taunt@0.60 | R | 27.8 | -33.8 | -5.3 | 66.8 | 76.5 | 17/68/32 49/106/49 57/113/51 65/133/63 67/110/119 | 6.2/5.6/5.5/5.8 |
| h_magic@1.50 | L | 38.2 | -22.2 | 27.7 | -64.7 | 67.3 | 22/52/63 85/130/101 105/128/107 120/128/103 126/126/124 | 7.2/6.4/5.7/5.6 |
| h_magic@1.50 | R | 33.8 | -33.6 | -31.1 | 5.4 | 50.7 | 5/46/11 29/69/38 46/76/45 60/85/60 79/91/78 | 8.1/6.7/5.3/4.8 |
| h_round@1.00 | L | 21.5 | 15.1 | 3.2 | 13.2 | 19.6 | 14/32/17 20/44/11 26/51/10 38/52/10 47/52/27 | 10.1/9.6/8.4/6.9 |
| h_round@1.00 | R | 13.9 | -7.3 | 2.4 | 46.7 | 47.2 | 11/41/11 17/35/9 23/44/1 39/42/7 53/42/12 | 10.8/10.1/8.8/7.1 |
| wave@2.00 | L | 14.7 | -16.7 | -4.7 | 7.4 | 18.7 | 13/23/0 18/20/-0 22/20/-0 31/22/-0 32/27/-0 | 11.1/10.9/9.9/8.8 |
| wave@2.00 | R | 17.9 | -17.2 | 4.9 | -20.0 | 27.2 | 2/26/0 21/22/-0 21/19/-0 26/20/-0 23/25/-0 | 11.3/10.8/10.1/8.9 |

warrior.glb in the same poses: see hands.txt. The fists are the same data. On warrior, idle right MCP is 110-121 and PIP 106-124; h_combo Ring PIP is 142.

### 4.2 Which bones drive which mesh finger (fingermap.py)

| model side | mesh finger -> dominant bones (%) | bone minus mesh finger across (mm) I/M/R/P | bone PIP palm-normal mm | mesh finger palm-normal mm |
|---|---|---|---|---|
| warrior_hd_Left | Index: Middle1 33, Ring2 24, Middle2 22; Middle: Ring2 69, Ring3 31; Ring: Pinky3 54, Ring2 16, Pinky2 15; Pinky: Pinky3 95, Pinky2 5 | 18.4/13.3/10.5/8.9 | 7.3/8.4/13.0/13.3 | 17.8/20.9/27.8/36.8 |
| warrior_hd_Right | Index: Middle1 33, Ring2 27, Middle2 20; Middle: Ring2 64, Ring3 32, Ring1 4; Ring: Pinky3 83, Ring3 10, Pinky2 4; Pinky: Pinky3 100 | 18.7/15.5/14.0/12.3 | 6.6/7.7/11.3/10.4 | 17.6/18.6/29.7/35.4 |
| warrior_Left | Index: Index2 39, Index1 36, Middle1 14; Middle: Middle2 39, Ring2 26, Middle1 17; Ring: Ring2 40, Ring3 25, Pinky3 20; Pinky: Pinky3 100 | 3.4/7.7/7.4/5.5 | 12.8/9.2/8.0/10.9 | 11.9/11.6/17.5/26.7 |
| warrior_Right | Index: Index1 57, Index2 35, Middle1 9; Middle: Middle2 55, Middle1 30, Middle3 10; Ring: Ring2 65, Ring3 17, Middle2 9; Pinky: Pinky3 77, Pinky2 8, Ring3 8 | 0.9/0.8/0.4/1.4 | 15.2/12.4/10.7/12.6 | 14.1/14.1/15.9/26.5 |

### 4.3 Bone vs limb centre (bonefit.py: centroid offset of the bone's dominant vertices from the bone segment, and offset/radius)

| bone | HD offset mm / ratio | warrior offset mm / ratio |
|---|---|---|
| LeftArm | 20.6 / 0.48 | 5.0 / 0.13 |
| LeftForeArm | 17.5 / 0.59 | 6.1 / 0.24 |
| LeftHand | 16.2 / 0.79 | 2.2 / 0.12 |
| RightArm | 21.2 / 0.49 | 4.1 / 0.1 |
| RightForeArm | 18.1 / 0.59 | 6.9 / 0.27 |
| RightHand | 19.3 / 0.82 | 4.7 / 0.25 |
| Neck | 11.9 / 0.3 | 4.6 / 0.15 |
| Head | 20.9 / 0.44 | 19.8 / 0.42 |

### 4.4 Skin around the wrist

- Hand+finger weight vs distance past the wrist joint is the same on HD and warrior: -2 cm 0.11, -1 cm 0.28-0.30, 0 cm 0.56-0.62, +1 cm 0.84-0.90, +2 cm 0.94-0.98.
- No hand weight on non-hand bones.
- HD finger vertices closer to another finger's bones: 11 (L) and 9 (R); warrior 1 and 0.
- Pictures: audit/hands_sheet.png, audit/hands_bones.png.

## 5. E: clips (anims.json + anims_home.json)

- Hips heights are on warrior (k = 0.537/0.541).
- `seam` is the largest first-vs-last frame difference.
- `wrist flags` counts frames with bend > 80, flex > 75 or deviation > 35.
- `finger flags` counts (frame, side, finger) cases with MCP > 95, PIP > 115, DIP > 90, or any joint < -30 (thumb excluded).
- `max twist` is the largest |hand twist vs forearm| among frames over 45 deg (None = never over 45).
- Clips are sampled at up to about 40 frames each and posed on warrior.glb.
- Per-clip details are in clips.txt and clips.json.

| clip | file | fps | N | dur s | bones | loops in game | used by | seam deg (bone) | hips m on warrior (% rest) | wrist flags | max twist | finger flags | static finger tracks |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| run | anims | 24 | 24 | 0.96 | 65 | Y | race (driveRig), race/shared | 16.9 LeftArm | [0.481, 0.503] ([89.5, 93.5]) | 8 | 46.8 | 192 | 30 |
| idle | anims | 30 | 46 | 1.50 | 65 | Y | anaya:home-idle, archer:home-idle, blake:home-idle, kicker:h | 2.3 LeftHand | [0.441, 0.462] ([82.1, 86.0]) | 0 | None | 184 | 30 |
| jump | anims | 30 | 28 | 0.90 | 65 | once | race (driveRig), race/shared | 118.7 LeftArm | [0.455, 0.698] ([84.7, 129.9]) | 1 | None | 0 | 1 |
| fall | anims | 30 | 68 | 2.23 | 65 | once | race (driveRig), race/shared | 159.5 LeftHand | [0.07, 0.517] ([12.9, 96.3]) | 1 | 98.7 | 140 | 10 |
| cheer | anims | 30 | 57 | 1.87 | 65 | Y | race (driveRig), warrior | 2.8 Neck | [0.422, 0.486] ([78.6, 90.4]) | 5 | 46.6 | 3 | 15 |
| flex | anims | 30 | 57 | 1.87 | 65 | Y | race (driveRig), warrior | 2.8 LeftUpLeg | [0.452, 0.488] ([84.1, 90.8]) | 0 | None | 0 | 17 |
| dance | anims | 12 | 97 | 8.00 | 22 | Y | anaya, layla, race (driveRig), rapper | 52.9 RightHand | [0.513, 0.549] ([95.4, 102.2]) | 2 | 59.1 | 0 | 0 |
| spin | anims | 12 | 85 | 7.00 | 22 | Y | race (driveRig), race/shared | 30.1 RightHand | [0.539, 0.557] ([100.4, 103.7]) | 8 | 79.2 | 0 | 0 |
| crouch | anims | 24 | 91 | 3.75 | 22 | once | race (driveRig), race/shared | 61.5 LeftUpLeg | [0.237, 1.092] ([44.2, 203.1]) | 6 | 52.9 | 0 | 0 |
| wave | anims | 12 | 49 | 4.00 | 22 | Y | archer, luana, race (driveRig), warrior | 16.8 RightHand | [0.53, 0.533] ([98.7, 99.3]) | 13 | 75.6 | 0 | 0 |
| dizzy | anims | 12 | 49 | 4.00 | 22 | Y | race (driveRig), race/shared | 14.3 RightHand | [0.526, 0.531] ([98.0, 98.9]) | 0 | None | 0 | 0 |
| slide | anims | 24 | 14 | 0.54 | 22 | once | race (driveRig), race/shared | 103.0 RightLeg | [0.157, 0.528] ([29.2, 98.3]) | 0 | 89.7 | 0 | 0 |
| h_sword | anims_home | 30 | 78 | 2.57 | 65 | Y | samurai:home-idle | 0.9 LeftShoulder | [0.503, 0.506] ([93.5, 94.1]) | 0 | 52.9 | 405 | 21 |
| h_shield | anims_home | 30 | 77 | 2.53 | 65 | Y | minjun:home-idle | 1.8 RightForeArm | [0.451, 0.46] ([83.9, 85.6]) | 0 | None | 462 | 30 |
| h_mutant | anims_home | 30 | 116 | 3.83 | 65 | Y | dmitri:home-idle | 4.6 RightHandPinky1 | [0.469, 0.484] ([87.2, 90.0]) | 6 | 90.5 | 32 | 15 |
| h_flexm | anims_home | 30 | 101 | 3.33 | 65 | Y | dmitri | 1.0 LeftFoot | [0.415, 0.495] ([77.3, 92.1]) | 16 | 52.9 | 8 | 0 |
| h_roar | anims_home | 30 | 131 | 4.33 | 65 | once | warrior, dmitri | 0.1 Head | [0.402, 0.477] ([74.9, 88.7]) | 4 | 52.9 | 0 | 0 |
| h_taunt | anims_home | 30 | 40 | 1.30 | 65 | once | warrior, samurai, rapper | 0.0 RightHandRing3 | [0.454, 0.489] ([84.5, 90.9]) | 0 | 92.6 | 240 | 30 |
| h_tauntg | anims_home | 30 | 48 | 1.57 | 65 | once | blake, rapper, queen | 0.7 RightHandThumb1 | [0.465, 0.505] ([86.5, 93.9]) | 0 | None | 46 | 10 |
| h_threat | anims_home | 30 | 94 | 3.10 | 65 | Y | dmitri | 1.6 RightHand | [0.519, 0.524] ([96.7, 97.6]) | 52 | 97.6 | 21 | 0 |
| h_bow | anims_home | 30 | 121 | 4.00 | 65 | once | archer | 0.0 Spine | [0.484, 0.517] ([90.0, 96.3]) | 5 | 65.6 | 135 | 15 |
| h_cast | anims_home | 30 | 28 | 0.90 | 65 | once | luana | 0.0 RightHandPinky1 | [0.498, 0.515] ([92.6, 95.9]) | 3 | 58.8 | 114 | 0 |
| h_cast2 | anims_home | 30 | 55 | 1.80 | 65 | once | blake, anaya, selam | 0.0 RightShoulder | [0.409, 0.523] ([76.2, 97.4]) | 1 | 48.0 | 0 | 0 |
| h_magic | anims_home | 30 | 103 | 3.40 | 65 | once | warrior, queen, layla, selam | 0.1 RightHandPinky3 | [0.422, 0.522] ([78.6, 97.2]) | 4 | 102.0 | 353 | 15 |
| h_throw | anims_home | 30 | 118 | 3.90 | 65 | once | blake | 0.1 Head | [0.421, 0.532] ([78.4, 99.1]) | 0 | 62.8 | 0 | 0 |
| h_combo | anims_home | 30 | 72 | 2.37 | 65 | once | warrior, minjun, kicker | 1.5 LeftHand | [0.448, 0.468] ([83.4, 87.1]) | 0 | None | 432 | 30 |
| h_round | anims_home | 30 | 61 | 2.00 | 65 | once | warrior, minjun, kicker | 0.0 RightHandRing2 | [0.453, 0.55] ([84.3, 102.4]) | 3 | 57.7 | 309 | 0 |
| h_hurri | anims_home | 30 | 45 | 1.47 | 65 | once | minjun, kicker | 0.0 RightToeBase | [0.559, 0.559] ([104.1, 104.1]) | 0 | None | 135 | 30 |
| h_slash | anims_home | 30 | 85 | 2.80 | 65 | once | samurai | 0.2 LeftForeArm | [0.415, 0.538] ([77.3, 100.2]) | 17 | 143.0 | 213 | 26 |
| h_strut | anims_home | 30 | 36 | 1.17 | 65 | Y | archer, queen, anaya, layla, luana, selam | 8.7 LeftLeg | [0.498, 0.524] ([92.6, 97.6]) | 0 | None | 0 | 30 |
| h_sit | anims_home | 30 | 118 | 3.90 | 65 | Y | unused | 0.2 LeftArm | [0.296, 0.296] ([55.1, 55.1]) | 0 | None | 0 | 30 |

## 6. Per-hero defects found on the way (shoulder.py, headturn.py)

### 6.1 Shoulder skin rotation in clip poses (deg)

Spine2→Shoulder is what the clavicle skin absorbs.

| model | idle L sh-vs-Spine2 / sh-vs-Arm | idle R sh-vs-Spine2 / sh-vs-Arm | run R sh-vs-Spine2 | h_combo R sh-vs-Spine2 |
|---|---|---|---|---|
| warrior | 11.2 / 71.2 | 17.6 / 73.5 | 16.9 | 43.6 |
| warrior_hd | 11.2 / 71.2 | 17.6 / 73.5 | 16.9 | 43.6 |
| queen | 34.3 / 73.7 | 35.8 / 79.7 | 26.9 | 43.5 |
| kicker | 40.5 / 77.0 | 39.5 / 79.2 | 35.9 | 53.6 |
| rapper | 38.1 / 89.5 | 40.3 / 84.7 | 26.2 | 36.5 |
| samurai | 23.9 / 63.9 | 51.2 / 71.4 | 56.5 | 63.8 |
| blake | 36.6 / 80.9 | 73.9 / 74.0 | 77.6 | 77.3 |
| anaya | 31.0 / 81.7 | 66.3 / 77.0 | 68.9 | 70.6 |
| layla | 32.1 / 88.3 | 54.6 / 75.5 | 54.2 | 57.6 |
| luana | 29.0 / 73.2 | 36.6 / 83.0 | 34.0 | 57.3 |
| dmitri | 21.8 / 73.7 | 32.2 / 66.3 | 33.5 | 46.2 |
| minjun | 43.3 / 94.7 | 170.2 / 145.7 | 174.1 | 167.6 |
| selam | 26.2 / 74.3 | 29.5 / 78.3 | 26.3 | 48.2 |
| gas | 43.5 / 90.3 | 172.6 / 145.7 | 177.2 | 171.2 |
| robot | 44.9 / 85.1 | 168.1 / 142.6 | 172.7 | 167.0 |
| shaolin | 37.8 / 76.5 | 105.5 / 90.5 | 114.1 | 117.9 |
| knight | 18.7 / 70.8 | 35.6 / 86.4 | 30.9 | 52.7 |
| viking | 29.3 / 78.2 | 25.7 / 74.6 | 9.5 | 26.3 |

### 6.2 Where the face points relative to the chest with the same clip

Values are degrees: + turn = toward the character's left, + pitch = up.

| model | idle turn/pitch | run turn/pitch | h_combo turn/pitch | cheer turn/pitch |
|---|---|---|---|---|
| warrior | +47/+2 | -22/+11 | -0/+1 | +11/+35 |
| warrior_hd | +47/+2 | -22/+11 | -0/+1 | +11/+35 |
| queen | +59/+6 | -12/+23 | +10/+13 | +27/+45 |
| kicker | +68/+8 | -3/+31 | +19/+20 | +42/+50 |
| rapper | +70/+10 | -6/+31 | +12/+23 | +38/+49 |
| samurai | +58/+5 | -14/+21 | +7/+12 | +24/+43 |
| blake | +56/+3 | -17/+18 | +2/+10 | +20/+40 |
| anaya | +68/+9 | -7/+30 | +12/+21 | +36/+49 |
| layla | +66/+8 | -8/+28 | +12/+19 | +33/+49 |
| luana | +94/+11 | +19/+50 | +37/+41 | +84/+56 |
| dmitri | +67/+8 | -8/+28 | +12/+20 | +34/+48 |
| minjun | +66/+8 | -8/+28 | +10/+20 | +33/+48 |
| selam | +80/+10 | +4/+39 | +24/+30 | +56/+54 |

## 7. F: face of warrior_hd (face.py, face.json, audit/face-curvature.png)

- Orientation: the model faces +Z. The nose tip (-0.0019, 0.8838, 0.0372) is the most forward head point; the Head joint is at z -0.024. LeftArm is at +X, so the character's right is -X.
- Landmarks:

| Landmark | Position |
|---|---|
| Eye L | (0.0184, 0.9008, 0.0136) |
| Eye R | (-0.0228, 0.9005, 0.0105) |
| Mouth centre | (-0.0029, 0.8631, 0.0258) |
| Lips | x ±0.0295, y 0.839-0.880 |
| Neck joint | y 0.8233 |
| Head joint | y 0.8734 |

- The mesh has 119285 verts; 74902 after welding UV seams.
- Lump height is measured above a Taubin-smoothed surface at about 8 mm (coarse) and about 3 mm (fine) scale. Mean curvature uses the cotangent Laplacian.
- Symmetry plane fit: {'x_offset_mm': -1.73, 'yaw_deg': -1.95, 'roll_deg': 0.0, 'median_mirror_gap_mm_before': 2.225, 'median_mirror_gap_mm_after': 1.951}.
- Posed non-rigid deformation (skin vs rigid skull): {"idle@0.3": {"head_local_rot_from_rest_deg": 42.1, "neck_local_rot_deg": 9.1, "mouth_zone_nonrigid_mm_max": 14.99, "mouth_zone_nonrigid_mm_mean": 9.55, "jaw_zone_nonrigid_mm_max": 54.43, "jaw_zone_nonrigid_mm_p90": 37.51, "jaw_max_at": [-0.046, 0.8162, -0.0175]}, "h_combo@1.0": {"head_local_rot_from_rest_deg": 11.5, "neck_local_rot_deg": 4.2, "mouth_zone_nonrigid_mm_max": 3.52, "mouth_zone_nonrigid_mm_mean": 1.67, "jaw_zone_nonrigid_mm_max": 15.22, "jaw_zone_nonrigid_mm_p90": 10.55, "jaw_max_at": [0.0414, 0.8132, -0.0087]}, "h_roar@1.5": {"head_local_rot_from_rest_deg": 38.4, "neck_local_rot_deg": 10.3, "mouth_zone_nonrigid_mm_max": 16.77, "mouth_zone_nonrigid_mm_mean": 8.57, "jaw_zone_nonrigid_mm_max": 52.01, "jaw_zone_nonrigid_mm_p90": 35.1, "jaw_max_at": [0.0371, 0.8133, -0.0029]}}.
- Weights: {"mouth_zone_verts": 477, "mouth_zone_head_weight_min": 0.502, "mouth_zone_neck_weight_max": 0.475, "jaw_zone_verts_with_neck_weight>0.1": 634, "jaw_zone_verts": 634, "lowest_y_with_head_weight>0.9": 0.8856}.
- face-curvature.png panels: texture with landmarks; coarse lump height ±1.5 mm; fine ±0.6 mm; mean curvature; L/R asymmetry after the plane fit; idle@0.3 non-rigid skin displacement (0-20 mm).

### Mouth bumps (coarse, about 8 mm scale)
| centre (m) | peak | radius mm | rel. mouth centre mm (x,y,z) | side | head w | mean curv 1/m |
|---|---|---|---|---|---|---|
| (-0.0149, 0.8823, 0.026) | 1.3 | 4.3 | (-12.1, 19.2, 0.3) | char-right(-X) | 0.79 | -260.5 |
| (-0.0175, 0.8653, 0.0216) | 1.19 | 4.5 | (-14.6, 2.2, -4.2) | char-right(-X) | 0.71 | -778.7 |
| (0.0088, 0.8823, 0.0267) | 0.86 | 3.9 | (11.6, 19.3, 1.0) | char-left(+X) | 0.79 | -171.4 |
| (0.0034, 0.8666, 0.0292) | 0.79 | 7.4 | (6.2, 3.6, 3.4) | char-left(+X) | 0.7 | -408.5 |
| (-0.0019, 0.8731, 0.0306) | 0.74 | 8.3 | (1.0, 10.0, 4.8) | mid | 0.74 | -150.2 |
| (-0.0045, 0.8757, 0.0308) | 0.74 | 6.8 | (-1.6, 12.7, 5.0) | char-right(-X) | 0.76 | -133.0 |

### Mouth dents
| centre (m) | peak | radius mm | rel. mouth centre mm (x,y,z) | side | head w | mean curv 1/m |
|---|---|---|---|---|---|---|
| (-0.0058, 0.842, 0.0293) | -1.63 | 7.7 | (-3.0, -21.0, 3.5) | char-right(-X) | 0.56 | -99.2 |
| (0.0064, 0.8813, 0.0242) | -1.51 | 7.0 | (9.3, 18.2, -1.6) | char-left(+X) | 0.77 | 188.1 |
| (0.0218, 0.8698, 0.015) | -1.43 | 7.6 | (24.7, 6.8, -10.8) | char-left(+X) | 0.75 | 31.0 |
| (-0.0078, 0.8652, 0.0267) | -1.4 | 6.5 | (-4.9, 2.2, 0.9) | char-right(-X) | 0.7 | 919.8 |

### Jaw / under-chin bumps
| centre (m) | peak | radius mm | rel. mouth centre mm (x,y,z) | side | head w | mean curv 1/m |
|---|---|---|---|---|---|---|
| (-0.0012, 0.8296, -0.0008) | 1.54 | 10.1 | (1.6, -33.4, -26.6) | mid | 0.14 | -61.9 |
| (-0.0068, 0.8304, -0.0016) | 1.15 | 8.6 | (-3.9, -32.7, -27.3) | char-right(-X) | 0.18 | -18.3 |
| (0.0028, 0.8297, -0.0006) | 1.13 | 7.6 | (5.7, -33.3, -26.3) | char-left(+X) | 0.19 | -18.6 |
| (-0.0336, 0.8616, -0.0214) | 0.97 | 7.7 | (-30.8, -1.4, -47.2) | char-right(-X) | 0.32 | -44.0 |

### Mouth-area L/R asymmetry (vertex sticks out vs mirror twin, mm)
| centre (m) | peak | radius mm | rel. mouth centre mm (x,y,z) | side | head w | mean curv 1/m |
|---|---|---|---|---|---|---|
| (-0.0091, 0.8829, 0.0335) | 1.65 | 5.5 | (-6.2, 19.9, 7.8) | char-right(-X) | 0.81 | -204.6 |
| (0.0061, 0.8671, 0.0269) | 1.54 | 0.0 | (9.0, 4.0, 1.1) | char-left(+X) | 0.73 | -140.2 |
| (-0.0081, 0.8802, 0.0312) | 1.4 | 5.2 | (-5.3, 17.1, 5.4) | char-right(-X) | 0.77 | -33.5 |
| (-0.0112, 0.8687, 0.0297) | 1.36 | 4.6 | (-8.3, 5.7, 3.9) | char-right(-X) | 0.73 | -109.1 |
| (-0.01, 0.8788, 0.0276) | 1.25 | 7.5 | (-7.1, 15.8, 1.8) | char-right(-X) | 0.77 | 16.7 |
| (0.0172, 0.8766, 0.0202) | 1.22 | 0.0 | (20.1, 13.6, -5.6) | char-left(+X) | 0.79 | -36.5 |

Lumps elsewhere on the face list (y > 0.94) are hairline/curls. The bump at (-0.0215, 0.9017, 0.0141), +1.84 mm, sits 3.9 mm in front of the right eye centre: it is the eyeball/lid convexity, not a defect.
