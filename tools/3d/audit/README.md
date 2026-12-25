# Hero measuring scripts

Python scripts (numpy and Pillow, no Blender) that measure hero models and moves. They were used to find the
causes of detailed Kapwa's hand and face problems before build 15. The findings are written up in
`docs/notes/hero-audit.md`. The game does not use these files.

Run them from this folder, for example `python3 hands.py`. They read the models in `models/` and write their
results (`*.json`, `*.png`, `*.txt`) next to the scripts; those result files are not saved in git.

| Script | What it measures |
|---|---|
| `glb.py`, `rig.py` | Shared helpers: read a `.glb`, build the skeleton, pose it with a move |
| `models.py` | Every model: size, bones, triangles, textures, which way it faces |
| `hands.py`, `fingermap.py`, `bonefit.py` | Finger bones against the finger mesh, finger weights, curl angles |
| `face.py`, `headturn.py` | Face weights, bumps on the face, how far the head turns in each move |
| `shoulder.py` | Shoulder roll differences between heroes |
| `clips.py`, `fixtest.py` | Loop seams and joint angles in the moves, and a test of the finger fix |
| `render_hands.py`, `render_bones.py` | Simple pictures of hands and bones |
| `build_audit.py` | Joins the results into one `hero-audit.json` |

Some scripts carry numbers measured on the build 14 version of `models/warrior_hd.glb` (for example the
positions of the face bumps), so check those before trusting them on a new model.
