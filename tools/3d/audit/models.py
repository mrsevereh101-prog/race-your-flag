# Part B + C: per-model stats, joint lists, bind/rest pose directions, local rest quats, comparison vs warrior.glb
import sys, os, re, json, math, glob
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glb import *

ROOT = __import__('os').path.normpath(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'..','..','..','models'))
OUT = os.path.dirname(os.path.abspath(__file__))
san = lambda s: re.sub(r'[\[\]\.:\/ ]', '', s)
FING = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']
STD = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'HeadTop_End']
for s in ['Left', 'Right']:
    STD += [s + 'Shoulder', s + 'Arm', s + 'ForeArm', s + 'Hand']
    STD += [s + 'Hand' + f + str(i) for f in FING for i in (1, 2, 3, 4)]
    STD += [s + 'UpLeg', s + 'Leg', s + 'Foot', s + 'ToeBase', s + 'Toe_End']
assert len(STD) == 65
QBONES = ['Neck', 'Head'] + [s + b for s in ['Left', 'Right'] for b in ['Shoulder', 'Arm', 'ForeArm', 'Hand']] + \
         [s + 'Hand' + f + str(i) for s in ['Left', 'Right'] for f in FING for i in (1, 2, 3)]


def skinned_rest(g):
    """rest-pose world positions of the mesh via skinning with node TRS (and via the IBM-consistent D)."""
    mi = g.mesh_node(); pr = g.js['meshes'][g.nodes[mi]['mesh']]['primitives'][0]
    P = g.acc(pr['attributes']['POSITION'])
    J = g.joints(); IBM = g.ibms()
    Ws = np.array([g.world(j) for j in J])
    Dj = np.einsum('jab,jbc->jac', Ws, IBM)  # joint matrix for rest pose
    JI = g.acc_raw(pr['attributes']['JOINTS_0']).astype(int)
    WT = g.acc(pr['attributes']['WEIGHTS_0'])
    Ph = np.c_[P, np.ones(len(P))]
    out = np.zeros((len(P), 4))
    for k in range(4):
        M = Dj[JI[:, k]]
        out += WT[:, k:k + 1] * np.einsum('nab,nb->na', M, Ph)
    wsum = WT.sum(1)
    return P, out[:, :3] / np.maximum(wsum, 1e-9)[:, None], Dj, JI, WT, pr


def analyse(path, ref=None):
    g = GLB(path)
    r = {'file': os.path.relpath(path, ROOT), 'bytes': os.path.getsize(path)}
    js = g.js
    r['extensions'] = js.get('extensionsUsed', [])
    mi = g.mesh_node()
    pr = js['meshes'][js['nodes'][mi]['mesh']]['primitives'][0]
    pa = js['accessors'][pr['attributes']['POSITION']]
    r['verts'] = pa['count']
    r['tris'] = js['accessors'][pr['indices']]['count'] // 3 if 'indices' in pr else pa['count'] // 3
    r['attributes'] = {k: '%s%s%s' % (js['accessors'][v]['type'], {5120: 'i8', 5121: 'u8', 5122: 'i16', 5123: 'u16', 5125: 'u32', 5126: 'f32'}[js['accessors'][v]['componentType']], 'n' if js['accessors'][v].get('normalized') else '') for k, v in pr['attributes'].items()}
    r['textures'] = g.images()
    mat = js['materials'][pr.get('material', 0)] if js.get('materials') else {}
    r['material'] = {'name': mat.get('name', '')[:40], 'pbr': {k: v for k, v in mat.get('pbrMetallicRoughness', {}).items() if not isinstance(v, dict)}, 'maps': [k for k in ['normalTexture', 'occlusionTexture', 'emissiveTexture'] if k in mat] + [k for k in mat.get('pbrMetallicRoughness', {}) if k.endswith('Texture')], 'doubleSided': mat.get('doubleSided', False), 'ext': list(mat.get('extensions', {}).keys())}
    r['animations'] = len(js.get('animations', []))
    r['mesh_node_transform'] = {k: js['nodes'][mi].get(k) for k in ['translation', 'rotation', 'scale', 'matrix'] if k in js['nodes'][mi]}
    J = g.joints()
    if not J:
        P = g.acc(pr['attributes']['POSITION'])
        Wm = g.world(mi); Pw = (np.c_[P, np.ones(len(P))] @ Wm.T)[:, :3]
        r['rigged'] = False
        r['bbox'] = {'min': np.round(Pw.min(0), 4).tolist(), 'max': np.round(Pw.max(0), 4).tolist(), 'height': round(float(Pw[:, 1].max() - Pw[:, 1].min()), 4)}
        return r, None
    r['rigged'] = True
    raw = [g.nodes[j]['name'] for j in J]
    names = [san(n) for n in raw]
    r['joint_count'] = len(J)
    r['joint_prefix'] = sorted(set(re.match(r'^(mixamorig[:_]?|)', n).group(1) for n in raw))
    short = [n.replace('mixamorig', '') for n in names]
    r['missing_std'] = [b for b in STD if b not in short]
    r['extra'] = [n for n in short if n not in STD]
    r['fingers_per_hand'] = {s: sum(1 for b in short if b.startswith(s + 'Hand') and b != s + 'Hand') for s in ['Left', 'Right']}
    # root chain
    hips = g.byname.get([n for n in raw if san(n) == 'mixamorigHips'][0])
    chain = []; i = hips
    while i in g.par:
        i = g.par[i]; chain.append({k: g.nodes[i].get(k) for k in ['name', 'translation', 'rotation', 'scale'] if k in g.nodes[i]})
    r['hips_parents'] = chain
    r['hips_local'] = {k: g.nodes[hips].get(k) for k in ['translation', 'rotation', 'scale'] if k in g.nodes[hips]}
    # bind consistency: D_j = W_j * IBM_j should be the same for all joints
    P, Pw, Dj, JI, WT, _ = skinned_rest(g)
    dev = np.abs(Dj - Dj[0][None]).max(axis=(1, 2))
    r['bind_D0'] = np.round(Dj[0], 5).tolist()
    r['bind_consistency_maxdev'] = float(dev.max())
    r['bind_inconsistent_joints'] = [short[k] for k in np.where(dev > 1e-3)[0]]
    r['bbox'] = {'min': np.round(Pw.min(0), 4).tolist(), 'max': np.round(Pw.max(0), 4).tolist(), 'height': round(float(Pw[:, 1].max() - Pw[:, 1].min()), 4)}
    # weights
    r['weights'] = {'sum_min': float(WT.sum(1).min()), 'sum_max': float(WT.sum(1).max()), 'zero_weight_verts': int((WT.sum(1) < 1e-6).sum()), 'influences_hist': np.bincount((WT > 1e-4).sum(1), minlength=5).tolist()}
    # per joint vertex counts (dominant)
    dom = JI[np.arange(len(JI)), WT.argmax(1)]
    cnt = np.bincount(dom, minlength=len(J))
    r['dominant_vertex_count'] = {short[k]: int(cnt[k]) for k in range(len(J))}
    # skeleton (node TRS)
    idx = {short[k]: J[k] for k in range(len(J))}
    Wn = {b: g.world(idx[b]) for b in short}
    # IBM based world: D_hips * inv(IBM)
    IBM = g.ibms(); kh = short.index('Hips')
    Wi = {short[k]: Dj[kh] @ np.linalg.inv(IBM[k]) for k in range(len(J))}
    pos_dev = max(np.linalg.norm(Wn[b][:3, 3] - Wi[b][:3, 3]) for b in short)
    rot_dev = max(qang(mq(orthonorm(Wn[b][:3, :3])), mq(orthonorm(Wi[b][:3, :3]))) for b in short)
    r['trs_vs_ibm'] = {'max_pos_m': float(pos_dev), 'max_rot_deg': float(rot_dev)}
    r['scale_world_hips'] = float(np.linalg.norm(Wn['Hips'][:3, 0]))
    # canonical body frame: x = character's left, y = up, z = forward (warrior.glb rest already is this)
    pl = Wn['LeftArm'][:3, 3] - Wn['RightArm'][:3, 3]; pl[1] = 0; pl /= np.linalg.norm(pl)
    up = np.array([0, 1.0, 0]); fw = np.cross(pl, up); fw /= np.linalg.norm(fw)
    B4 = np.eye(4); B4[:3, :3] = np.stack([pl, up, fw])  # rows: world->canonical
    r['rest_yaw_deg'] = round(math.degrees(math.atan2(fw[0], fw[2])), 1)
    Wn = {b: B4 @ Wn[b] for b in Wn}
    Wi = {b: B4 @ Wi[b] for b in Wi}
    Y = lambda b: float(Wn[b][1, 3])
    r['heights'] = {'hips': Y('Hips'), 'head': Y('Head'), 'headtop': Y('HeadTop_End') if 'HeadTop_End' in Wn else None, 'neck': Y('Neck'), 'leftArm': Y('LeftArm'), 'spine2': Y('Spine2'), 'hips_local_y': g.nodes[idx['Hips']].get('translation', [0, 0, 0])[1]}
    # facing: toes direction
    toe = (Wn['LeftToeBase'][:3, 3] + Wn['RightToeBase'][:3, 3]) / 2 - (Wn['LeftFoot'][:3, 3] + Wn['RightFoot'][:3, 3]) / 2
    r['facing_toes_dir'] = np.round(toe / np.linalg.norm(toe), 3).tolist()
    r['left_side_x_sign'] = float(np.sign(Wn['LeftArm'][0, 3] - Wn['RightArm'][0, 3]))

    def d(Wd, a, b):
        v = Wd[b][:3, 3] - Wd[a][:3, 3]; return v
    dirs = {}
    for src, Wd in [('trs', Wn), ('ibm', Wi)]:
        D = {}
        for s in ['Left', 'Right']:
            for nm, a, b in [('upperarm', 'Arm', 'ForeArm'), ('forearm', 'ForeArm', 'Hand'), ('hand', 'Hand', 'HandMiddle1'), ('clavicle', 'Shoulder', 'Arm')]:
                v = d(Wd, s + a, s + b); u = v / np.linalg.norm(v)
                D[s + '_' + nm] = {'dir': np.round(u, 4).tolist(), 'below_horiz_deg': round(math.degrees(math.atan2(-u[1], math.hypot(u[0], u[2]))), 2), 'fwd_deg': round(math.degrees(math.atan2(u[2], abs(u[0]))), 2), 'len': round(float(np.linalg.norm(v)), 4)}
            for nm, a, b in [('thigh', 'UpLeg', 'Leg'), ('shin', 'Leg', 'Foot'), ('foot', 'Foot', 'ToeBase')]:
                v = d(Wd, s + a, s + b); u = v / np.linalg.norm(v)
                D[s + '_' + nm] = {'dir': np.round(u, 4).tolist(), 'from_vertical_deg': round(math.degrees(math.acos(max(-1, min(1, -u[1])))), 2), 'side_deg': round(math.degrees(math.atan2(u[0] * (1 if s == 'Left' else -1), -u[1])), 2), 'fwd_deg': round(math.degrees(math.atan2(u[2], -u[1])), 2), 'len': round(float(np.linalg.norm(v)), 4)}
            # fingers: segment dirs and curl between consecutive segments, curl vs hand direction
            hd = d(Wd, s + 'Hand', s + 'HandMiddle1'); hd /= np.linalg.norm(hd)
            fa = d(Wd, s + 'ForeArm', s + 'Hand'); fa /= np.linalg.norm(fa)
            D[s + '_wrist_bend_deg'] = round(ang(fa, hd), 2)
            for f in FING:
                segs = []
                for i in (1, 2, 3):
                    v = d(Wd, s + 'Hand' + f + str(i), s + 'Hand' + f + str(i + 1)); segs.append(v / np.linalg.norm(v))
                base = d(Wd, s + 'Hand', s + 'Hand' + f + '1'); base /= np.linalg.norm(base)
                D[s + '_' + f] = {'seg_dirs': [np.round(x, 3).tolist() for x in segs], 'vs_hand_deg': round(ang(hd, segs[0]), 2), 'mcp_deg': round(ang(base, segs[0]), 2), 'pip_deg': round(ang(segs[0], segs[1]), 2), 'dip_deg': round(ang(segs[1], segs[2]), 2)}
        dirs[src] = D
    r['dirs'] = dirs['trs']
    r['dirs_ibm_maxdiff_deg'] = max(ang(dirs['trs'][k]['dir'], dirs['ibm'][k]['dir']) for k in dirs['trs'] if isinstance(dirs['trs'][k], dict) and 'dir' in dirs['trs'][k])
    # local rest quats
    lq = {}
    for b in QBONES:
        n = g.nodes[idx[b]]
        lq[b] = np.round(n.get('rotation', [0, 0, 0, 1]), 4).tolist()
    r['local_rest_q'] = lq
    # bone axis convention: child offset in local frame
    conv = {}
    CH = {'Hips': 'Spine', 'Spine': 'Spine1', 'Spine1': 'Spine2', 'Spine2': 'Neck', 'Neck': 'Head', 'Head': 'HeadTop_End'}
    for s in ['Left', 'Right']:
        CH.update({s + 'Shoulder': s + 'Arm', s + 'Arm': s + 'ForeArm', s + 'ForeArm': s + 'Hand', s + 'Hand': s + 'HandMiddle1', s + 'UpLeg': s + 'Leg', s + 'Leg': s + 'Foot', s + 'Foot': s + 'ToeBase'})
        for f in FING:
            for i in (1, 2, 3): CH[s + 'Hand' + f + str(i)] = s + 'Hand' + f + str(i + 1)
    for b, c in CH.items():
        t = np.array(g.nodes[idx[c]].get('translation', [0, 0, 0]), float)
        conv[b] = np.round(t / (np.linalg.norm(t) or 1), 3).tolist()
    r['child_offset_local_dir'] = conv
    skel = {'W': {b: Wn[b] for b in short}, 'L': {b: np.array(g.nodes[idx[b]].get('rotation', [0, 0, 0, 1]), float) for b in short}, 'T': {b: np.array(g.nodes[idx[b]].get('translation', [0, 0, 0]), float) for b in short}, 'par': {b: (san(g.nodes[g.par[idx[b]]]['name']).replace('mixamorig', '') if idx[b] in g.par else None) for b in short}}
    return r, skel


def world_rot(W):
    return orthonorm(W[:3, :3])


def compare(skel, ref):
    """bone by bone vs reference skeleton: local quat diff, world direction diff (swing) and roll diff (twist)."""
    out = []
    for b in STD:
        if b not in skel['W'] or b not in ref['W'] or b.endswith('_End') or b.endswith('4'):
            continue
        lq = qang(skel['L'][b], ref['L'][b])
        Ra = world_rot(skel['W'][b]); Rb = world_rot(ref['W'][b])
        wq = qang(mq(Ra), mq(Rb))
        # swing/twist about bone local Y axis
        ya = Ra[:, 1]; yb = Rb[:, 1]
        swing = ang(ya, yb)
        # rotate a onto b direction then measure roll about Y
        v = np.cross(ya, yb); s = np.linalg.norm(v); c = float(np.dot(ya, yb))
        if s > 1e-9:
            k = v / s; K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]]); th = math.atan2(s, c)
            S = np.eye(3) + math.sin(th) * K + (1 - math.cos(th)) * (K @ K)
        else:
            S = np.eye(3)
        T = Rb.T @ (S @ Ra)
        twist = math.degrees(math.atan2(T[0, 2] - T[2, 0], T[0, 0] + T[2, 2]))
        out.append({'bone': b, 'local_q_deg': round(lq, 2), 'world_rot_deg': round(wq, 2), 'dir_swing_deg': round(swing, 2), 'roll_twist_deg': round(twist, 2)})
    return out


if __name__ == '__main__':
    files = sorted(glob.glob(ROOT + '/*.glb')) + sorted(glob.glob(ROOT + '/skins/*.glb'))
    res = {}; skels = {}
    for f in files:
        r, s = analyse(f)
        res[r['file']] = r; skels[r['file']] = s
    ref = skels['warrior.glb']
    for k, s in skels.items():
        if s is None or k == 'warrior.glb':
            continue
        cmpr = compare(s, ref)
        res[k]['vs_warrior'] = cmpr
        res[k]['vs_warrior_gt5'] = [c for c in cmpr if max(c['local_q_deg'], c['world_rot_deg']) > 5]
    json.dump(res, open(OUT + '/models.json', 'w'), indent=1, default=float)
    # printable summary
    for k, r in res.items():
        tx = ', '.join('%sx%s %s %dKB' % (t['w'], t['h'], (t['mime'] or '').split('/')[-1], t['bytes'] // 1024) for t in r['textures'])
        if not r['rigged']:
            print('%-26s %6dKB tris %6d verts %6d tex [%s] NOT RIGGED bboxH %.3f' % (k, r['bytes'] // 1024, r['tris'], r['verts'], tx, r['bbox']['height']))
            continue
        D = r['dirs']
        print('%-26s %6dKB tris %6d verts %6d tex [%s] joints %d %s missing %s extra %s fing %s bboxH %.3f hips %.3f head %.3f headtop %s anims %d bindDev %.2g trsVsIbm pos %.2g rot %.2g dirsIbm %.2g scale %.3f' % (
            k, r['bytes'] // 1024, r['tris'], r['verts'], tx, r['joint_count'], r['joint_prefix'], r['missing_std'], r['extra'], r['fingers_per_hand'], r['bbox']['height'], r['heights']['hips'], r['heights']['head'], None if r['heights']['headtop'] is None else round(r['heights']['headtop'], 3), r['animations'], r['bind_consistency_maxdev'], r['trs_vs_ibm']['max_pos_m'], r['trs_vs_ibm']['max_rot_deg'], r['dirs_ibm_maxdiff_deg'], r['scale_world_hips']))
        print('    arms below horiz: L up %.1f fore %.1f hand %.1f | R up %.1f fore %.1f hand %.1f | wrist bend L %.1f R %.1f | legs from vertical: L thigh %.1f shin %.1f | R thigh %.1f shin %.1f | foot L %.1f R %.1f | facing %s' % (
            D['Left_upperarm']['below_horiz_deg'], D['Left_forearm']['below_horiz_deg'], D['Left_hand']['below_horiz_deg'], D['Right_upperarm']['below_horiz_deg'], D['Right_forearm']['below_horiz_deg'], D['Right_hand']['below_horiz_deg'], D['Left_wrist_bend_deg'], D['Right_wrist_bend_deg'],
            D['Left_thigh']['from_vertical_deg'], D['Left_shin']['from_vertical_deg'], D['Right_thigh']['from_vertical_deg'], D['Right_shin']['from_vertical_deg'], D['Left_foot']['from_vertical_deg'], D['Right_foot']['from_vertical_deg'], 'yaw%s toes%s' % (r['rest_yaw_deg'], r['facing_toes_dir'])))
        print('    fingers L (mcp/pip/dip): ' + ' '.join('%s %.0f/%.0f/%.0f' % (f[:2], D['Left_' + f]['mcp_deg'], D['Left_' + f]['pip_deg'], D['Left_' + f]['dip_deg']) for f in FING) + ' | R: ' + ' '.join('%s %.0f/%.0f/%.0f' % (f[:2], D['Right_' + f]['mcp_deg'], D['Right_' + f]['pip_deg'], D['Right_' + f]['dip_deg']) for f in FING))
        if 'vs_warrior_gt5' in r:
            print('    vs warrior >5deg (%d): ' % len(r['vs_warrior_gt5']) + '; '.join('%s lq%.0f w%.0f sw%.0f tw%.0f' % (c['bone'], c['local_q_deg'], c['world_rot_deg'], c['dir_swing_deg'], c['roll_twist_deg']) for c in r['vs_warrior_gt5']))
