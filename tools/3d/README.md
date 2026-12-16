# 3D hero tools

Helpers used to bring Tripo models into the game. Run from this folder after `npm install`.
Headless rendering uses Playwright's Chromium (`/opt/pw-browsers/chromium-1194` in the cloud sessions).

- `prep.mjs <rigged.glb> <out.glb>`: drops baked animations, normal/metal pictures, shrinks to ~22k
  triangles and a 1024 webp texture. Use for every hero or skin before it goes into `models/`.
- `portrait.mjs <model.glb> <out.png>`: clean front picture (reference images for Gemini, store cards).
- `animview.mjs <model.glb> <out.png>`: strip of frames for every animation in a GLB (to judge them).
- `mkanims.mjs` / `mkready.mjs`: pull chosen clips out of a Tripo export into the compact format of
  `models/anims.json` (bone turns only, hips height, 12–24 fps). `mkready` builds one clip; merge it into
  `models/anims.json` by name (see git history of Oct 13–14 for examples).
- `strip.mjs`, `dump.mjs`, `sil.py`: older helpers (remove extra textures; outline-based joint finder).
- `fix_kapwa_hd.py` (+ `kapwa_glb.py`, numpy only, no Blender): rebuilds `models/warrior_hd.glb` (the detailed
  home-screen Kapwa) from its original version in git: finger/thumb joints on the real knuckles with each finger
  weighted to its own bones, wrist joints on the limb centre line, the face (lips, chin, jaw) moving with the head
  only, the small lip/nostril lumps smoothed. Run `python3 tools/3d/fix_kapwa_hd.py` from the repo root; it writes
  the same file every time. Its bone notes are read by `rigFixTracks` (finger curls, wrist twist, arm IK that keeps
  the hands where the moves put them) and `pvLook` (home-screen look at the player) in `index.html`.
