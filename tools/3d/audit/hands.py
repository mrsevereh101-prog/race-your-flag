# Part D: hands. Posed wrist/finger angles from the real clips on warrior_hd and warrior, skin-weight checks, pictures.
import sys, os, json, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rig import *
from PIL import Image, ImageDraw

OUT = os.path.dirname(os.path.abspath(__file__))
FING = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']


def unit(v):
    v = np.asarray(v, float); n = np.linalg.norm(v); return v / n if n > 1e-12 else v


def hand_frame_rest(rig, s):
    """anatomical frame of the hand at rest: h = wrist->middle knuckle, a = radial (pinky->index), n = palm normal (palmar side)."""
    W = rig.rest_world
    P = lambda b: W[b][:3, 3]
    h = unit(P(s + 'HandMiddle1') - P(s + 'Hand'))
    a = P(s + 'HandIndex1') - P(s + 'HandPinky1'); a = unit(a - h * np.dot(a, h))
    n = unit(np.cross(h, a))
    # make n point to the palm: the palm side is where the thumb tip curls / the fingers bend towards.
    # use the rest finger curl: middle finger tip lies on the palmar side of the hand plane
    tip = P(s + 'HandMiddle4') - P(s + 'Hand')
    if np.dot(tip, n) < 0: n = -n
    return h, a, n


def angles(rig, W, s, restF):
    P = lambda b: W[b][:3, 3]
    R = lambda b: orthonorm(W[b][:3, :3])
    R0 = lambda b: orthonorm(rig.rest_world[b][:3, :3])
    h0, a0, n0 = restF
    # carry the rest anatomical axes with the forearm bone and with the hand bone
    Mfa = R(s + 'ForeArm') @ R0(s + 'ForeArm').T
    Mh = R(s + 'Hand') @ R0(s + 'Hand').T
    f = unit(P(s + 'Hand') - P(s + 'ForeArm'))
    h = unit(P(s + 'HandMiddle1') - P(s + 'Hand'))
    nf = Mfa @ n0; af = Mfa @ a0   # palm normal / radial axis as the forearm carries them
    # forearm-relative wrist angles. neutral = the same relative pose as at rest
    hf_rest = Mfa @ h0              # where the hand would point if the wrist kept its rest bend
    flex = math.degrees(math.atan2(np.dot(h, nf), np.dot(h, f)))
    dev = math.degrees(math.atan2(np.dot(h, af), np.dot(h, f)))
    flex0 = math.degrees(math.atan2(np.dot(h0, Mfa.T @ nf), np.dot(h0, unit(rig.rest_world[s + 'Hand'][:3, 3] - rig.rest_world[s + 'ForeArm'][:3, 3]))))
    # twist of the hand relative to the forearm about the hand axis
    ah = Mh @ a0
    ah_p = unit(ah - h * np.dot(ah, h)); af_p = unit(af - h * np.dot(af, h))
    twist = math.degrees(math.atan2(np.dot(np.cross(af_p, ah_p), h), np.dot(af_p, ah_p)))
    # rotation of hand relative to forearm compared with rest (what the skin around the wrist has to absorb)
    Drel = (R(s + 'ForeArm').T @ R(s + 'Hand')) @ (R0(s + 'ForeArm').T @ R0(s + 'Hand')).T
    wrist_delta = math.degrees(math.acos(max(-1, min(1, (np.trace(Drel) - 1) / 2))))
    out = {'bend_total': round(ang(f, h), 1), 'flex_palmar': round(flex, 1), 'dev_radial': round(dev, 1), 'twist_vs_forearm': round(twist, 1), 'wrist_rot_from_rest': round(wrist_delta, 1)}
    nh = Mh @ n0
    for fn in FING:
        segs = [unit(P(s + 'Hand' + fn + str(i + 1)) - P(s + 'Hand' + fn + str(i))) for i in (1, 2, 3)]
        base = unit(P(s + 'Hand' + fn + '1') - P(s + 'Hand'))
        hh = Mh @ h0; axp = unit(np.cross(hh, nh))   # rotating the hand axis towards the palm normal = palmar flexion
        def curl(u, v):  # signed: + = towards the palm (flexion), - = backwards (hyper-extension)
            c = ang(u, v); return c if (fn == 'Thumb' or np.dot(np.cross(u, v), axp) >= 0) else -c
        out[fn] = [round(curl(base, segs[0]), 1), round(curl(segs[0], segs[1]), 1), round(curl(segs[1], segs[2]), 1)]
        # how far each finger bone has turned from its own rest, relative to its parent (what the skin absorbs)
        rel = []
        for i in (1, 2, 3):
            b = s + 'Hand' + fn + str(i); p = rig.parent[b]
            D = (R(p).T @ R(b)) @ (R0(p).T @ R0(b)).T
            rel.append(round(math.degrees(math.acos(max(-1, min(1, (np.trace(D) - 1) / 2)))), 1))
        out[fn + '_fromRest'] = rel
    # fingertip penetration: how deep each fingertip goes past the palm plane (palm plane through Hand..knuckles)
    pk = [P(s + 'Hand' + f + '1') for f in ['Index', 'Middle', 'Ring', 'Pinky']]
    c = np.mean(pk + [P(s + 'Hand')], 0)
    pen = {}
    for fn in ['Index', 'Middle', 'Ring', 'Pinky']:
        tip = P(s + 'Hand' + fn + '4')
        pen[fn] = round(float(np.dot(tip - c, nh)) * 100, 2)  # cm on the palm side of the palm centre plane
    out['tip_palm_side_cm'] = pen
    # distance from fingertip to the wrist (fist that folds back on the wrist)
    out['tip_to_wrist_cm'] = {fn: round(float(np.linalg.norm(P(s + 'Hand' + fn + '4') - P(s + 'Hand'))) * 100, 2) for fn in ['Index', 'Middle', 'Ring', 'Pinky']}
    return out


def skin_checks(rig, s):
    names = rig.names; WT = rig.WT; JI = rig.JI; V = rig.rest_verts
    hand_set = {k for k, n in enumerate(names) if n.startswith(s + 'Hand')}
    finger_of = {}
    for k, n in enumerate(names):
        if n.startswith(s + 'Hand') and n != s + 'Hand':
            for fn in FING:
                if fn in n: finger_of[k] = fn
    W = rig.rest_world; P = lambda b: W[b][:3, 3]
    hw = np.zeros(len(V))
    for k in range(4):
        hw += WT[:, k] * np.isin(JI[:, k], list(hand_set))
    res = {}
    region = hw > 0.5
    res['hand_verts(>50% hand/finger weight)'] = int(region.sum())
    res['hand_tris_approx'] = int(np.isin(rig.F, np.where(region)[0]).all(1).sum())
    # verts that carry hand/finger weight but are far from every hand bone
    segs = []
    for fn in FING:
        for i in (1, 2, 3):
            segs.append((s + 'Hand' + fn + str(i), P(s + 'Hand' + fn + str(i)), P(s + 'Hand' + fn + str(i + 1))))
        segs.append((s + 'Hand', P(s + 'Hand'), P(s + 'Hand' + fn + '1')))
    segs.append((s + 'ForeArm', P(s + 'ForeArm'), P(s + 'Hand')))

    def segdist(X, a, b):
        ab = b - a; t = np.clip(((X - a) @ ab) / max(np.dot(ab, ab), 1e-12), 0, 1)
        return np.linalg.norm(X - (a + t[:, None] * ab[None]), axis=1), t
    D = np.stack([segdist(V, a, b)[0] for _, a, b in segs], 1)
    dmin = D.min(1)
    some = hw > 0.05
    res['verts_with_hand_weight>5%'] = int(some.sum())
    far = some & (dmin > 0.06)
    res['hand_weighted_verts_farther_than_6cm_from_hand_bones'] = int(far.sum())
    if far.sum():
        res['far_examples'] = {'centroid': np.round(V[far].mean(0), 3).tolist(), 'max_dist_cm': round(float(dmin[far].max() * 100), 1), 'max_hand_weight': round(float(hw[far].max()), 3)}
    # what else do hand-region verts carry?
    other = {}
    for k in range(4):
        sel = region & (WT[:, k] > 0.02)
        for j in np.unique(JI[sel, k]):
            n = names[j]
            if not (n.startswith(s + 'Hand') or n == s + 'ForeArm'):
                other[n] = other.get(n, 0) + int((sel & (JI[:, k] == j)).sum())
    res['hand_region_weights_on_other_bones(>2%)'] = other
    # nearest-finger vs dominant-finger mismatch, and verts shared by two fingers
    seg_finger = [None] * len(segs)
    for i, (b, _, _) in enumerate(segs):
        for fn in FING:
            if fn in b: seg_finger[i] = fn
    near = np.argmin(D, 1)
    dom = JI[np.arange(len(JI)), WT.argmax(1)]
    mism = 0; shared = 0; exm = {}
    fw = {fn: np.zeros(len(V)) for fn in FING}
    for k in range(4):
        for j, fn in finger_of.items():
            fw[fn] += WT[:, k] * (JI[:, k] == j)
    FW = np.stack([fw[fn] for fn in FING], 1)
    for i in np.where(region)[0]:
        dj = dom[i]
        if dj in finger_of:
            nf = seg_finger[near[i]]
            if nf is not None and nf != finger_of[dj] and D[i, near[i]] < 0.8 * D[i][[q for q in range(len(segs)) if seg_finger[q] == finger_of[dj]]].min():
                mism += 1; key = finger_of[dj] + '->' + nf; exm[key] = exm.get(key, 0) + 1
    two = (np.sort(FW, 1)[:, -2] > 0.2) & region
    res['finger_verts_closer_to_another_finger'] = mism
    res['mismatch_pairs'] = exm
    res['verts_with_>20%_on_two_fingers'] = int(two.sum())
    # wrist blend: verts near the wrist joint, Hand weight vs signed distance along forearm axis
    fa = unit(P(s + 'Hand') - P(s + 'ForeArm'))
    dpar = (V - P(s + 'Hand')) @ fa
    radial = np.linalg.norm((V - P(s + 'Hand')) - dpar[:, None] * fa[None], axis=1)
    hb = np.zeros(len(V))
    for k in range(4):
        hb += WT[:, k] * np.isin(JI[:, k], list(hand_set))
    near_w = (radial < 0.05) & (np.abs(dpar) < 0.06)
    prof = []
    for lo in np.arange(-0.04, 0.045, 0.01):
        m = near_w & (dpar >= lo) & (dpar < lo + 0.01)
        if m.sum():
            prof.append({'from_cm': round(lo * 100), 'n': int(m.sum()), 'hand_weight_mean': round(float(hb[m].mean()), 3), 'min': round(float(hb[m].min()), 2), 'max': round(float(hb[m].max()), 2)})
    res['wrist_profile(hand+finger weight vs cm past wrist joint)'] = prof
    # webbing: triangles joining two different fingers' dominant vertices, and how far out along the finger they sit
    domf = np.array([finger_of.get(d, None) for d in dom], dtype=object)
    Fm = rig.F
    fa_ = domf[Fm[:, 0]]; fb_ = domf[Fm[:, 1]]; fc_ = domf[Fm[:, 2]]
    web = {}
    for fn in ['Index', 'Middle', 'Ring', 'Pinky']:
        pass
    pairs = [('Index', 'Middle'), ('Middle', 'Ring'), ('Ring', 'Pinky')]
    for A, B in pairs:
        m = ((fa_ == A) | (fb_ == A) | (fc_ == A)) & ((fa_ == B) | (fb_ == B) | (fc_ == B))
        if m.sum():
            cen = V[Fm[m]].mean(1)
            # distance along finger A from its knuckle (X1), normalised by finger length (X1..X4)
            a1 = P(s + 'Hand' + A + '1'); a4 = P(s + 'Hand' + A + '4'); L = np.linalg.norm(a4 - a1)
            t = ((cen - a1) @ unit(a4 - a1)) / L
            web[A + '-' + B] = {'tris': int(m.sum()), 'reach_p90_of_finger_len': round(float(np.percentile(t, 90)), 2), 'reach_max': round(float(t.max()), 2)}
    res['webbing_tris_between_fingers'] = web
    # finger separation: gap between neighbouring fingers at mid-finger (rest)
    gaps = {}
    for A, B in pairs:
        ma = region & (domf == A); mb = region & (domf == B)
        if ma.sum() and mb.sum():
            a2 = P(s + 'Hand' + A + '2'); b2 = P(s + 'Hand' + B + '2')
            sa = ma & (np.linalg.norm(V - a2, axis=1) < 0.015); sb = mb & (np.linalg.norm(V - b2, axis=1) < 0.015)
            if sa.sum() and sb.sum():
                from itertools import product
                Va = V[sa]; Vb = V[sb]
                dd = np.sqrt(((Va[:, None, :] - Vb[None, :, :]) ** 2).sum(-1)).min()
                gaps[A + '-' + B] = {'min_surface_gap_mm_near_pip': round(float(dd) * 1000, 2), 'joint_spacing_mm': round(float(np.linalg.norm(a2 - b2)) * 1000, 1)}
    res['finger_gaps'] = gaps
    res['zero_weight_verts_total_mesh'] = int((rig.g.acc(rig.pr['attributes']['WEIGHTS_0']).sum(1) < 1e-6).sum())
    return res


# ---------- tiny rasteriser for pictures ----------
def render(rig, Vp, mask, view_dir, up, size=420, color_by='bone', title='', focus=None, half=None):
    F = rig.F[np.isin(rig.F, np.where(mask)[0]).all(1)]
    d = unit(view_dir); r_ = unit(np.cross(up, d)); u = np.cross(d, r_)
    X = Vp @ r_; Y = Vp @ u; Z = Vp @ d
    cx, cy = (focus @ r_, focus @ u) if focus is not None else (X[mask].mean(), Y[mask].mean())
    if half is None: half = max(np.ptp(X[mask]), np.ptp(Y[mask])) * 0.55
    sc = size / (2 * half)
    img = Image.new('RGB', (size, size), (60, 60, 70)); dr = ImageDraw.Draw(img)
    tri = Vp[F]; nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-12)
    shade = np.abs(nrm @ (-d)) * 0.75 + 0.25
    depth = Z[F].mean(1); order = np.argsort(depth)  # camera sits on the +d side: draw the far (small Z) triangles first
    dom = rig.JI[np.arange(len(rig.JI)), rig.WT.argmax(1)]
    pal = {}
    rng = np.random.RandomState(3)
    for k, n in enumerate(rig.names):
        if 'Thumb' in n: base = (230, 120, 60)
        elif 'Index' in n: base = (90, 200, 90)
        elif 'Middle' in n: base = (80, 140, 240)
        elif 'Ring' in n: base = (220, 200, 70)
        elif 'Pinky' in n: base = (200, 90, 200)
        elif n.endswith('Hand'): base = (230, 230, 230)
        elif 'ForeArm' in n: base = (150, 110, 90)
        else: base = (120, 120, 120)
        lvl = n[-1] if n[-1] in '1234' else '0'
        f = {'1': 1.0, '2': 0.8, '3': 0.62, '4': 0.5, '0': 1.0}[lvl]
        pal[k] = np.array(base) * f
    for t in order:
        ids = F[t]
        col = np.mean([pal[dom[i]] for i in ids], 0) * shade[t]
        pts = [((X[i] - cx) * sc + size / 2, size / 2 - (Y[i] - cy) * sc) for i in ids]
        dr.polygon(pts, fill=tuple(int(c) for c in col))
    dr.text((4, 4), title, fill=(255, 255, 0))
    return img


if __name__ == '__main__':
    clips = load_clips()
    rigs = {'warrior_hd': Rig(ROOT + '/warrior_hd.glb'), 'warrior': Rig(ROOT + '/warrior.glb')}
    frames = {'idle': [0.0, 0.3, 0.75, 1.2], 'h_combo': [0.2, 0.4, 0.8, 1.0, 1.5, 2.0], 'flex': [0.5, 1.2], 'cheer': [0.6], 'run': [0.2], 'h_roar': [1.5], 'h_taunt': [0.6], 'h_magic': [1.5], 'h_round': [1.0], 'wave': [2.0]}
    res = {}
    for rn, rig in rigs.items():
        R = {'rest': {}, 'skin': {}, 'poses': {}}
        for s in ['Left', 'Right']:
            rf = hand_frame_rest(rig, s)
            R['rest'][s] = angles(rig, rig.rest_world, s, rf)
            R['skin'][s] = skin_checks(rig, s)
            for cn, ts in frames.items():
                for t in ts:
                    q, hp = clip_frame(clips[cn], rig, t=t)
                    W = rig.fk(q, hp)
                    R['poses'].setdefault('%s@%.2f' % (cn, t), {})[s] = angles(rig, W, s, rf)
        res[rn] = R
    json.dump(res, open(OUT + '/hands.json', 'w'), indent=1)
    for rn in res:
        print('=====', rn)
        for s in ['Left', 'Right']:
            a = res[rn]['rest'][s]
            print(' REST %s bend %.1f flex %.1f dev %.1f | ' % (s, a['bend_total'], a['flex_palmar'], a['dev_radial']) + ' '.join('%s %s' % (f[:2], a[f]) for f in FING))
        for k, v in res[rn]['poses'].items():
            for s in ['Left', 'Right']:
                a = v[s]
                print(' %-13s %s bend %5.1f flex %6.1f dev %6.1f twist %6.1f wristRot %5.1f | ' % (k, s[0], a['bend_total'], a['flex_palmar'], a['dev_radial'], a['twist_vs_forearm'], a['wrist_rot_from_rest']) + ' '.join('%s %s' % (f[:2], a[f]) for f in FING) + ' | tipPalm %s' % a['tip_palm_side_cm'])
        for s in ['Left', 'Right']:
            print(' SKIN', s, json.dumps(res[rn]['skin'][s]))
