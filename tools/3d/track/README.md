# tools/3d/track: the Tulip Dykes track world

`build_tulips.mjs` writes `models/tracks/tulips.glb`, the whole world of the "Tulip Dykes" track (theme id
`tulips`): ground, road with curbs, canals, props and sky. `tulip_props.mjs` is its library of low-poly props
(windmills, houses, trees, fences, the flower arch, the drawbridge...). `make_tulip_icon.mjs` renders the
track tile icon `img/icons/trk_tulips.webp` from the real track (it uses `tools/test/shot.mjs`).

```
cd tools/3d && node track/build_tulips.mjs        # about 5 s, the same file every time
node tools/3d/track/make_tulip_icon.mjs           # from the repo root, after the .glb
```

When the .glb changes, raise `?v=` in `TRACK3D` in `index.html` so players do not keep an old copy.

## Opening it in Blender

File > Import > glTF 2.0. Blender shows Y-up as Z-up; nothing else changes. The file uses only plain glTF
2.0 with `EXT_texture_webp` and `KHR_materials_unlit` (no Draco, Meshopt or KTX2). Export back with
File > Export > glTF 2.0 (.glb), "+Y Up" on, custom properties ("extras") on, and without compression.

## What the game reads (keep these names)

Everything is in **straight track space**: X across the road in metres (+ is right), Y up, and the road runs
along **-Z** (z = -s, s = metres from the start of the segment). The road top is exactly at Y = 0 and flat for
|x| <= 6.6. The game bends every vertex along the track's centreline and adds its height profile, and it lays
the segments end to end to fit the lap length (1500, 900 or 700 m), so one file serves all three.

- `SEGMENTS` / `seg_<kind>`: one stretch of world (start, fields_a/b/c/s, cross, village, dyke, canal, finish,
  end). Extras: `len` (metres). In the file they sit one after another along -Z with gaps; their position does
  not matter, the game places them.
  - `ch_<n>`: terrain of one chunk of about 100 m, extras `s0`, `s1`. Its meshes use material `terrain`
    (vertex colours times a grass detail map; the game splits them into near / far-left / far-right parts
    by where they lie) and `water` (canals and ditches, at Y = -0.8).
  - `rd_<n>`: the road and curbs of one chunk, material `road`, extras `s0`.
  - `i_<prop>_<n>`: one placed prop. Extras: `p` = the prop's name in `LIB`, `flex` = bend the prop with the
    road (fences, rails, bridge decks; otherwise it stays rigid and only turns), `spin` = windmill sails that
    turn. Its translation (x, y, -s), Y rotation and uniform scale are used; the mesh is taken from `LIB`.
- `LIB` / `lib_<name>`: one mesh per prop, built facing +Z and standing on Y = 0, material `props`
  (vertex colours). Props sample the flat 8 x 8 texel corner of the detail map, so they need no UVs of
  their own.
- `ENV`: `sky_dome` (material `sky`, unlit), `horizon_ring` (material `horizon`, unlit, alpha mask: far tree
  lines and mills), `far_ground` (material `farground`). The game scales them and keeps them centred on the
  camera.

Colours are albedo for the game's Lambert lighting (sun from above gives about 1.22 x): keep albedo at or
under 0.65, and do not use metalness (the game swaps every material to Lambert or Basic and reads only the
colour map). Textures are used as they are (linear, no sRGB conversion).

Flower arches are not in the file's segments: the game places `lib_arch` every 170 m (clear of bridges and
the finish). Start and finish lines, lane lines, pickups and obstacles stay in the game's code.
