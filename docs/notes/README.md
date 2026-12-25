# Study notes (December 2026)

Background notes written while building build 15 (the Tulip Dykes track and the detailed Kapwa fixes).
They are for whoever continues the work. The game does not load them.

| File | What it covers |
|---|---|
| `track-system.md` | How the game builds tracks: themes, turns, heights, scenery, obstacles, loaders, three.js r128 rules |
| `research-tracks.md` | How good running and racing game tracks look, and the theme ideas that were ranked |
| `baseline-tracks.md` | Weak points of the older tracks and the targets set for new ones |
| `hero-audit.md` | Every hero's model and rig: problems found, measurements, and the fix formulas |
| `hero-pipeline.md` | How a hero model gets from a file into the game |
| `baseline-heroes.md` | How each hero looked before the fixes |

Line numbers refer to `index.html` at build 14 (commit 1d9cd2e), so they may have moved since.
Picture paths that start with `/tmp/` pointed at temporary test pictures, which were not kept.
Make new ones with `tools/test/shot.mjs` (see `tools/test/README.md`).
