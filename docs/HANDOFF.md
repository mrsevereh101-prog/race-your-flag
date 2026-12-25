# Race Your Flag: where the work stands (Dec 25, 2026)

Paste the block below into a new Claude chat to carry on. Start that chat on the PC that has Blender and
Chrome, because Blender, Tripo and Mixamo can only be reached from there.

```
Continue my Race Your Flag game work. Read this first, then carry on.

PROJECT
- Game: Race Your Flag (three.js r128, one index.html). Repo: mrsevereh101-prog/race-your-flag, main branch. Pushing to main deploys the live game with GitHub Pages.
- Live game: https://mrsevereh101-prog.github.io/race-your-flag/
- Live version: build 15 (the label at the bottom left of the hero window on the home screen). Pull main first.
- Read docs/HANDOFF.md and docs/notes/README.md in the repo for background.

WHERE WE ARE (Dec 25, 2026)
- The home screen shows ONE hero: Kapwa (I sometimes say "Capra" or "Papua"). HERO_OUT=['warrior']. The other heroes are switched off and come back later, one by one.
- The home screen uses the detailed model models/warrior_hd.glb (loaded as models/warrior_hd.glb?v=7). Races use the light model models/warrior.glb.
- Build 15 added: a new track "Tulip Dykes" (id tulips, world in models/tracks/tulips.glb); fixed detailed Kapwa (finger bones and weights, face tied to the Head bone, lip bump smoothed, he looks at the player); corrected shoulders, necks and facing for the other heroes.
- Moves are Mixamo bone rotations (bones named "mixamorig:...", 65 joints with finger bones) in models/anims.json and models/anims_home.json. The game skeleton rests in an A-pose. The T-pose to A-pose correction is for arms and legs ONLY (never spine, neck, head, shoulders or feet).
- Tools in the repo: tools/test/shot.mjs takes test screenshots (read tools/test/README.md). tools/3d/ has xfer.mjs, prep.mjs, fixrest.mjs and fix_kapwa_hd.py (read tools/3d/README.md). The game reads notes saved in the model for fingers, wrists, arms and the look-at (rigFixTracks, rigArmIK, pvLook in index.html).

WHAT TO DO NOW: KAPWA IN THE NEW ART STYLE
I chose a new art style for all characters. I will attach a picture. It is a STYLE guide only: never copy that man's face, badge or outfit. Kapwa stays Kapwa. Try it on Kapwa only.

Style rules:
- Big, simple, hand-sculpted forms with a clear outline. Strong, slightly exaggerated face features (brows, nose, jaw).
- Heroic chunky body: broad shoulders and chest, a slightly small head, big hands, sturdy legs.
- Hair as a few thick sculpted locks, not single strands.
- Thick cloth with a few big soft folds and slightly worn edges.
- Smooth matte surfaces with no skin pores. Only metal shines.
- Painted-looking colour: warm cheeks, ears and nose, soft colour changes, big clean colour blocks.

Do these steps yourself. I want this hands-off.
1. Tripo in Chrome (I am signed in): use Text to 3D with the description below. Check for a clean face, five separate fingers on each hand, and nothing fused. Show me a front picture and ask if I like it. Make at most 3 tries before asking, because each try uses credits. Choose the best texture quality. Download as GLB and as FBX.
2. Mixamo in Chrome: upload the FBX, place the markers (chin, wrists, elbows, knees, groin), set Skeleton LOD to Standard Skeleton (65), and download as FBX Binary, With Skin, T-pose, no animation.
3. Blender 5.3 (Blender connector): import the Mixamo FBX and clean up what Tripo got wrong (stray pieces, holes, fused fingers, face lumps, bad weights on fingers, lower face and skirt). The whole face above the jaw line must follow the Head bone only.
4. Game: put the new mesh on the game's skeleton (same bone names, hierarchy and A-pose rest as the current models/warrior_hd.glb), at the same height, with textures of 2k at most and a file of about 7 MB or less. Save it as models/warrior_hd.glb and raise ?v=7 to ?v=8 in index.html. Make sure the finger, wrist, arm and look-at notes still work, so his fists close cleanly and he looks at the player. Do not change models/warrior.glb, HERO_OUT, the home layout or the other heroes.
5. Test with tools/test/shot.mjs: the home screen in phone view (430x900) for idle and every home move (flex, cheer, h_combo, h_magic, h_taunt, h_roar, h_round, wave), close-ups of his face and hands, and one race picture to confirm races are unchanged. Look at the pictures closely before saying something is fixed.
6. Show me the home-screen pictures. Only after I approve: change the label to build 16 and push to main.

Description for Tripo:
Stylized 3D game character, hand-sculpted cartoon style, full body, front view, A-pose with arms slightly away from the body, fingers apart, mouth closed, no weapon, no base. Kapwa, a young Haitian warrior hero: brown skin, short black curly hair, confident friendly face, strong brows and jaw. Heroic chunky build: broad shoulders and chest, slightly small head, big hands, sturdy legs. Royal-blue fitted tunic with cream-gold trim and a round gold chest emblem, red sash belt with a round gold buckle, red-and-gold armoured skirt panels, blue arm bracers with red bands, blue shin guards with gold knee caps, leather sandals. Smooth matte surfaces, a few large cloth folds, hand-painted textures with warm cheeks and nose, no skin pores.

STILL TO DO LATER
1. The other heroes in the new style, one by one, each with their own idle, moves and sayings. Girls move differently from boys. Girls: Aria, Malkia, Ha-Neul, Anaya, Layla, Luana, Selam. Boys: Kapwa, Hayato, Blake, Kid Echo, Dmitri, Min-jun. (docs/HERO_PROMPTS.md has older build prompts for each hero.)
2. A lighter copy of the new Kapwa for races, after I like him on the home screen.
3. Art still needed: Aria needs a Mixamo rig. Missing props: sword (Hayato), shield (Min-jun), bow (Aria), an item for Blake to throw.
4. Older items: the hero card and store pictures still show the old Kapwa; Kapwa's 3 skins use the old body; check that his flag shows above his head on the live site.
5. I will change the interface layout myself, unless I ask you.

TOOLS
- Blender 5.3 on my Windows PC through the Blender connector.
- Chrome on that PC, signed in to Tripo, Mixamo and Google Drive.
- Unreal Engine is installed, but do not use it: the game is a web game.
- Ask me where my Mixamo downloads and Kapwa work files are on the PC.

MY RULES
- You may push to GitHub for this home-screen work. Raise the build number each push so I can tell my phone has the new version.
- Never type passwords. Tell me if anything costs money. Mixamo is free. Tripo credits are OK.
- Use Sonnet to save usage unless I switch the model.
- Explain simply; I am not a programmer. Use clear English at about 75% of top grammar level and correct my English mistakes.
- Put "What you need to do" at the very end, and put the links after it.
```

## What build 15 still leaves open

- **Kapwa (detailed model):** the face skin colour is patchy in close-ups. It is baked into the texture and needs
  a re-bake in Blender. In `cheer` he throws his head back; that comes from the move itself.
- **Tulip Dykes:** the 2.6 MB world file starts loading when the track is picked, so a slow connection shows a
  plain stand-in road for a few seconds. Not yet tested on a real phone GPU or in Safari.
- **Other heroes (still switched off on the home screen):** Aria needs a rig. Kid Echo has pale hands and a dark
  face, Min-jun a blurry face, Dmitri a pale face. Layla's shawl and hood, Malkia's and Selam's skirts,
  Ha-Neul's ponytail and Blake's drone need weight or shape fixes.
- **Shared game code:** each jump pad costs 6 draw calls; merging its sides would speed up every track. The
  "To save your progress" tip can stay on screen during a race for players who are not logged in.
