# Combine every audit result into hero-audit.json (+ print markdown tables for hero-audit.md)
import json, os
A = __import__('os').path.dirname(__import__('os').path.abspath(__file__))
L = lambda f: json.load(open(os.path.join(A, f)))
models, clips, hands, fmap, bfit, face, fix = L('models.json'), L('clips.json'), L('hands.json'), L('fingermap.json'), L('bonefit.json'), L('face.json'), L('fixtest.json')
M = {}
for k, m in models.items():
    e = {kk: m.get(kk) for kk in ['bytes', 'verts', 'tris', 'textures', 'animations', 'rigged', 'joint_count', 'joint_prefix', 'missing_std', 'extra', 'fingers_per_hand', 'bbox', 'heights', 'rest_yaw_deg', 'bind_consistency_maxdev', 'trs_vs_ibm', 'dirs_ibm_maxdiff_deg', 'weights']}
    if m.get('rigged'):
        d = m['dirs']
        e['arms_below_horizontal_deg'] = {s: {p: d.get(s + '_' + p, {}).get('below_horiz_deg') for p in ['upperarm', 'forearm', 'hand']} for s in ['Left', 'Right']}
        e['legs_from_vertical_deg'] = {s: {p: d.get(s + '_' + p, {}).get('from_vertical_deg') for p in ['thigh', 'shin']} for s in ['Left', 'Right']}
        e['dirs'] = d
        e['local_rest_q'] = m['local_rest_q']
        e['child_offset_local_dir'] = m['child_offset_local_dir']
        e['vs_warrior_gt5deg'] = m.get('vs_warrior_gt5')
    M[k] = e
C = {}
for n, c in clips.items():
    C[n] = c
out = {
    'meta': {'repo': 'race-your-flag', 'build': 'build 14', 'scripts': A, 'pipeline_note': 'docs/notes/hero-pipeline.md', 'report': 'docs/notes/hero-pipeline.md'},
    'pipeline': {
        'runtime_retargeting': 'none: raw local quaternions from anims.json / anims_home.json are applied to every hero skeleton; only per-hero adaptation is Hips.position.y scaled by k = H.hipsY / file.hips (anims.json hips 0.541)',
        'hd_selection': "HERO3D[id+'@hd'] created for heroes with .hd (only warrior -> models/warrior_hd.glb), index.html:3441; pvKey (3442) uses it only in the home preview (buildModel opt.pv) once loaded, else starts loading it and shows warrior.glb",
        'hd_material': 'MeshStandardMaterial({map (LinearEncoding), normalMap, normalScale 0.28, roughness 0.74, metalness 0, skinning}) index.html:3533; no toon/ink (warrior@hd lacks toon:true); light models get MeshLambertMaterial',
    },
    'models': M,
    'clips': C,
    'hands': {'per_pose_angles': hands, 'hd_finger_bone_vs_mesh': fmap, 'bone_vs_limb_centre': bfit, 'correction_test': fix},
    'face_warrior_hd': face,
    'per_hero_shoulder_skin_rotation_deg': L('shoulder.json'),
    'per_hero_head_turn_pitch_vs_chest_deg': L('headturn.json'),
    'ranked_defects': [
        'HD finger joints misplaced ~1 finger toward thumb (bone-mesh across 8.9-18.7 mm; palm-normal bones 7-11 mm vs mesh 18-35 mm); mesh index driven by Middle1/Ring2, mesh ring+pinky by Pinky3; child offsets 8-17 deg off +Y; webbing fused 0.86-1.14 of finger length',
        'Clip finger tracks = target rest x source delta -> over-curl by rest curl 16-34 deg/joint: HD idle right fist MCP 93-121 PIP 111-121; h_combo Ring PIP 133-142, Pinky DIP 119',
        'HD lower face Head/Neck blended (mouth head w 0.50-0.73, chin 0.53); idle head-vs-neck 39-44 deg -> mouth non-rigid mean 9.6 / max 15 mm, jaw max 54 mm',
        'HD Arm/ForeArm/Hand joints ~2 cm off limb centre (LeftArm -24.8, ForeArm -17.2, Hand -19.7 mm; Hand ratio 0.79/0.82 vs 0.12/0.25)',
        'Wrist twist concentrated at wrist: idle L -21..-30, h_combo L -35, h_taunt -87/+67, max h_slash 143',
        'HD lip bump right mouth corner B2 centre (-0.0175,0.8653,0.0216) r 4.5 mm +1.19 mm; right nostril B1 (-0.0149,0.8823,0.026) +1.3 mm',
        'Other heroes: RightShoulder roll flip 168-177 deg (minjun, gas, robot), 105 shaolin, 74 blake, 66 anaya, 55 layla, 51 samurai',
        'Other heroes: Neck/Head rest frames differ 19-35 deg -> heads turned/pitched +10..+41 deg vs warrior in the same clip (luana worst)',
        'h_hurri frozen (only Hips spins 163.7 deg); loop seams dance 52.9, spin 30.1, run 16.9, wave 16.8, dizzy 14.3 deg',
    ],
    'corrections': {
        'fingers': 'X2,X3: q_new = L_b^-1 * q_clip ; X1 and Thumb1: q_new = Z_b * L_b^-1 * q_clip, Z_b = shortestArc(+Y, normalize(T_b)); L_b = GLB rest local rotation, T_b = rest translation in parent frame; three.js qNew = Z.clone().multiply(Linv).multiply(qClip)',
        'hand': 'q_hand_new = C_fa^-1 * q_hand_cur * C_hand, C_hand = Wsrc_hand_rest^-1 * Wtgt_hand_rest (~ C_fa * L_hand); C_fa L (0.523,0,0.082,0.848) R (-0.516,0.001,-0.074,0.854)',
        'twist': 'swing-twist decompose q_hand about local +Y (theta); q_fa = q_fa * T(a*theta); q_hand = T(a*theta)^-1 * q_hand; a 0.5-0.6',
        'per_hero_roll': 'K_b = twistY(Wrest_warrior,b^-1 * Wrest_hero,b) in canonical body frame; q_hero,b = K_parent^-1 * q_clip,b * K_b',
        'face': 'Head weight 1.0 above jaw line (y > ~0.845 front), smooth B2 lump; optionally move 50% of idle Head rotation into Neck',
    },
}
json.dump(out, open(os.path.join(A, 'hero-audit.json'), 'w'), indent=1)
print('wrote', os.path.getsize(os.path.join(A, 'hero-audit.json')), 'bytes')

# ---- markdown tables
print('\n| model | KB | tris | verts | textures | joints | extra | fingers L/R | bbox h | hips | head | headtop | yaw | anims |')
print('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
for k, m in models.items():
    tx = ', '.join('%dx%d %s %dKB' % (t['w'], t['h'], t['mime'].split('/')[-1], t['bytes'] // 1024) for t in m['textures'])
    h = m.get('heights') or {}
    fp = m.get('fingers_per_hand') or {}
    print('| %s | %d | %d | %d | %s | %s | %s | %s | %.3f | %s | %s | %s | %s | %d |' % (k, m['bytes'] // 1024, m['tris'], m['verts'], tx, m.get('joint_count', '-'), ','.join(m.get('extra') or []) or '-',
          '%s/%s' % (fp.get('Left', '-'), fp.get('Right', '-')), m['bbox']['height'], ('%.3f' % h['hips']) if h.get('hips') else '-', ('%.3f' % h['head']) if h.get('head') else '-', ('%.3f' % h['headtop']) if h.get('headtop') else '-', m.get('rest_yaw_deg', '-'), m['animations']))
print('\n| model | upperarm L/R | forearm L/R | hand L/R | wrist bend L/R | thigh L/R | shin L/R | foot from vertical | #bones >5deg vs warrior (world) |')
print('|---|---|---|---|---|---|---|---|---|')
for k, m in models.items():
    if not m.get('rigged'): continue
    d = m['dirs']; g = lambda s, p, f='below_horiz_deg': d.get(s + '_' + p, {}).get(f)
    wb = [d.get(s + '_wrist_bend_deg') for s in ['Left', 'Right']]
    vs = [x for x in (m.get('vs_warrior_gt5') or []) if x['world_rot_deg'] > 5]
    print('| %s | %s/%s | %s/%s | %s/%s | %s/%s | %s/%s | %s/%s | %s | %d |' % (k, g('Left', 'upperarm'), g('Right', 'upperarm'), g('Left', 'forearm'), g('Right', 'forearm'), g('Left', 'hand'), g('Right', 'hand'),
          wb[0], wb[1], g('Left', 'thigh', 'from_vertical_deg'), g('Right', 'thigh', 'from_vertical_deg'), g('Left', 'shin', 'from_vertical_deg'), g('Right', 'shin', 'from_vertical_deg'), d.get('Left_foot', {}).get('from_vertical_deg'), len(vs)))
print('\n| clip | file | fps | N | dur s | bones | loops in game | used by | seam deg (bone) | hips m on warrior (% rest) | wrist flags | max twist | finger flags | static finger tracks |')
print('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
for n, c in clips.items():
    fl = c['first_vs_last_max_deg'][0] if c['first_vs_last_max_deg'] else ['-', '-']
    print('| %s | %s | %d | %d | %.2f | %d | %s | %s | %s %s | %s (%s) | %d | %s | %d | %d |' % (n, c['file'].replace('.json', ''), c['fps'], c['frames'], c['duration_s'], c['bones'], 'Y' if c['in_game_loop'] else 'once', ', '.join(c['used_by'])[:60], fl[0], fl[1],
          c['hips_y_on_warrior_m'], c['hips_y_vs_rest_%'], c['wrist_bend_flag_count'], c['max_wrist_twist_deg'], c['finger_extreme_count'], c['static_finger_tracks']))
