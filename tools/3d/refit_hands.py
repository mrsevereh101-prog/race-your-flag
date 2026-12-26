#!/usr/bin/env python3
"""Re-rigs the hands of a model whose finger bones do not sit in its fingers (the three Kapwa skins that borrowed
another model's skeleton). Bones keep their names and parents, the resting shape of the model does not change.

    python3 tools/3d/refit_hands.py models/skins/redblack.glb [more.glb ...]     # rewrites the files
    python3 tools/3d/fix_hands.py  models/skins/redblack.glb                     # then always this

1. finds the five digits on the mesh (branches by walking distance from the forearm),
2. puts the knuckle, middle and end joints on each digit's centre line and the wrist joint a palm's length behind,
3. turns the hand bone to the mesh hand as Kapwa's (models/warrior.glb) sits in his, so the moves aim it right,
4. gives every hand vertex new weights, only from its own finger, blended over each joint.
"""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kapwa_glb import mq, unit, arc, qmat
from fix_kapwa_hd import DIGITS, FINGERS, JOINT_SHARE, THUMB_SHARE, adjacency, dijkstra, segment_digits, seg_dist, smoothstep, laplace_smooth, pack_weights
from fix_hands import skel, REF
from stylize import weld

FREE = 0.78                 # the part of a finger (knuckle to tip) that is free of the web
# models whose arms do not fit the skeleton either: shoulder, elbow and wrist of each arm and the middle fingertip, read
# off the mesh. Cloth that hung on the arm bones (a cape) goes back to the body.
ARMS = {'stormking': {'Right': ((-0.122, 0.745, 0.022), (-0.186, 0.618, 0.032), (-0.212, 0.500, 0.078), (-0.200, 0.388, 0.088)),
                      'Left': ((0.122, 0.745, -0.010), (0.186, 0.612, -0.020), (0.212, 0.495, 0.010), (0.199, 0.384, 0.022))}}
PALM = 0.98                 # wrist to knuckle, in lengths of the middle finger


def frame(W, side):
    """hand axes from the joints: along the hand, across it (to the thumb side), out of it"""
    k = np.mean([W[side + 'Hand' + f + '1'][:3, 3] for f in FINGERS], 0); h = unit(k - W[side + 'Hand'][:3, 3])
    a = W[side + 'HandIndex1'][:3, 3] - W[side + 'HandPinky1'][:3, 3]; a = unit(a - h * (a @ h)); return np.c_[a, h, np.cross(a, h)]


def digits(V, E, src, ok, persist=0.007):
    L = np.linalg.norm(V[E[:, 0]] - V[E[:, 1]], axis=1); nb = adjacency(len(V), E, L, ok); d = dijkstra(nb, src)
    ok = ok & np.isfinite(d); label = segment_digits(nb, d, ok, persist, 4); ids = sorted(set(label[ok].tolist()) - {-1, -2, -3})
    out = []
    for k in ids:
        idx = np.where(label == k)[0]; tip = idx[np.argmax(d[idx])]; g = dijkstra(nb, [tip]); own = set(idx.tolist())
        rim = [v for v in idx if any(u not in own for u, _ in nb[v])]; web = float(np.median(g[rim]))
        # centre line: middles of slabs across the finger's own direction
        ax = unit(V[rim].mean(0) - V[tip]); t = (V[idx] - V[tip]) @ ax; C = []; S = np.linspace(0.12, 0.92, 7) * t.max(); w = t.max() * 0.16
        for s in S:
            q = V[idx][np.abs(t - s) < w]
            if len(q) >= 3: C.append(0.5 * (q.min(0) + q.max(0)) if len(q) < 6 else q.mean(0))
        C = np.array([V[tip] + ax * (t.max() * 0.04)] + C)
        out.append(dict(id=k, idx=idx, tip=V[tip], web=web, C=C, root=float(d[rim].min()), n=len(idx)))
    if os.environ.get('DBG'): print([(o['n'], round(o['web'], 3), np.round(o['tip'], 3).tolist()) for o in out])
    # only branches near each other are fingers: a cape can hang from the same arm
    T = np.array([o['tip'] for o in out]); near = np.linalg.norm(T[:, None] - T[None], axis=2) < 0.085; out = [o for o, m in zip(out, near[near.sum(1).argmax()]) if m]
    if len(out) < 5 and persist > 0.002: return digits(V, E, src, ok, persist - 0.001)
    if len(out) > 5: out = sorted(out, key=lambda o: -o['web'])[:5]
    assert len(out) == 5, 'found %d digits: %s' % (len(out), [(o['n'], round(o['web'], 3)) for o in out])
    # the thumb leaves the hand first; the others follow it in order across the hand
    out.sort(key=lambda o: o['root']); four = out[1:]; B = np.array([o['C'][-1] for o in four]); ax = np.linalg.svd(B - B.mean(0))[2][0]
    if (out[0]['C'][-1] - B.mean(0)) @ ax < 0: ax = -ax
    return [out[0]] + sorted(four, key=lambda o: -(o['C'][-1] @ ax)), label


def refit_arms(W, V, E, Wd, ix, side, joints, changed):
    S, El, wr, tip = (np.array(p) for p in joints[side]); A, Fo, Hd = (side + b for b in ('Arm', 'ForeArm', 'Hand'))
    hb = [i for b, i in ix.items() if b.startswith(Hd)]; arm = [ix[A], ix[Fo]] + hb; aw = Wd[:, arm].sum(1)
    d = np.stack([seg_dist(V, S, El) / 0.062, seg_dist(V, El, wr) / 0.045, seg_dist(V, wr, tip) / 0.065]).min(0)
    off = (d > 1) & (aw > 0.02) & ((V[:, 1] < 0.70) | (V[:, 2] < -0.035))                   # cape, not arm
    y = V[off, 1]; col = [ix[b] for b in ('Hips', 'Spine', 'Spine1', 'Spine2')]; ys = [0.5, 0.58, 0.65, 0.72]
    body = np.zeros((off.sum(), Wd.shape[1]))
    for k, c in enumerate(col): body[:, c] = np.interp(y, ys, np.eye(4)[k])
    keep = Wd[off].copy(); keep[:, arm] = 0; Wd[off] = keep + body * aw[off, None]
    on = (aw > 0.02) & ~off; t = smoothstep((V - El) @ unit(unit(El - S) + unit(wr - El)), 0.016); hw = Wd[:, arm].sum(1)
    Wd[np.ix_(on, arm)] = 0; Wd[on, ix[A]] = hw[on] * (1 - t[on]); Wd[on, ix[Fo]] = hw[on] * t[on]; changed |= on | off
    # the bones turn with the limb, so the moves still aim it right
    for b, o0, o1, n0, n1 in ((A, W[A][:3, 3], W[Fo][:3, 3], S, El), (Fo, W[Fo][:3, 3].copy(), W[Hd][:3, 3].copy(), El, wr)):
        W[b] = W[b].copy(); W[b][:3, :3] = qmat(arc(o1 - o0, n1 - n0)) @ W[b][:3, :3]; W[b][:3, 3] = n0
    W[Hd][:3, 3] = wr


def refit(path, ref):
    g, node, W = skel(path); W0 = {n: m.copy() for n, m in W.items()}; A = g.js['meshes'][0]['primitives'][0]
    F = g.read(A['indices']).astype(int).reshape(-1, 3); A = A['attributes']; P = g.read(A['POSITION']); inv = weld(P); n = inv.max() + 1
    V = np.zeros((n, 3)); V[inv] = P; Fw = inv[F]; E = np.concatenate([Fw[:, [0, 1]], Fw[:, [1, 2]], Fw[:, [2, 0]]]); E = np.unique(np.sort(E[E[:, 0] != E[:, 1]], 1), axis=0)
    names = [g.nodes[j]['name'].replace('mixamorig:', '').replace('mixamorig', '') for j in g.js['skins'][0]['joints']]; ix = {b: i for i, b in enumerate(names)}
    ji = g.read(A['JOINTS_0'], False).astype(int); jw = g.read(A['WEIGHTS_0']); D = np.zeros((len(P), len(names)))
    for k in range(4): np.add.at(D, (np.arange(len(P)), ji[:, k]), jw[:, k])
    first = np.zeros(n, int); first[inv] = np.arange(len(P)); Wd = D[first]; changed = np.zeros(n, bool)
    arms = next((j for k, j in ARMS.items() if k in os.path.basename(path)), None)
    for side in ('Right', 'Left'):
        if arms: refit_arms(W, V, E, Wd, ix, side, arms, changed)
        hb = [ix[b] for b in names if b.startswith(side + 'Hand')]; hw = Wd[:, hb].sum(1); fw = Wd[:, ix[side + 'ForeArm']]
        arm = (hw + fw + Wd[:, ix[side + 'Arm']]) > 0.6; Pe, Ph = W[side + 'ForeArm'][:3, 3], W[side + 'Hand'][:3, 3]; ax = unit(Ph - Pe); mid = np.linalg.norm(Ph - Pe)
        ts = (V - Pe) @ ax; src = np.where(arm & (np.abs(ts - 0.55 * mid) < 0.012) & (fw > 0.5))[0]; ok = arm & (ts > 0.5 * mid)
        dg, label = digits(V, E, src, ok)
        J = {}; base = np.mean([o['C'][-1] for o in dg[1:]], 0); back = unit(Ph + ax * -0.02 - base)
        # lengths: Kapwa's proportions between the digits, the size from what is free of the web on this mesh
        full = lambda f: np.linalg.norm(np.diff([ref[side + 'Hand' + f + str(i)][:3, 3] for i in (1, 2, 3, 4)], axis=0), axis=1).sum()
        size = np.median([o['web'] / FREE / full(f) for f, o in zip(FINGERS, dg[1:])])
        for f, o in zip(DIGITS, dg):
            C = o['C']; u = unit(C[-1] - C[len(C) // 2]); L = size * full(f)
            cl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]; keep = cl < 0.9 * L; C = o['C'] = C[keep]
            o['J1'] = C[-1] + unit(u + 1.6 * back) * max(0.0, L - np.linalg.norm(np.diff(np.vstack([o['tip'], C]), axis=0), axis=1).sum())
            o['f'] = f; path_ = np.vstack([o['J1'], C[::-1]]); cs = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path_, axis=0), axis=1))]
            sh = THUMB_SHARE if f == 'Thumb' else JOINT_SHARE[f]; at = lambda s: np.array([np.interp(s * cs[-1], cs, path_[:, j]) for j in range(3)])
            J[f] = [o['J1'], at(sh[0]), at(sh[1]), o['tip']]; o['L'] = cs[-1]
        # wrist: a palm's length behind the knuckles, in the middle of the arm there
        k = np.mean([J[f][0] for f in FINGERS], 0); wr = k + unit(Ph - 0.03 * ax - k) * PALM * dg[2]['L']
        for _ in range(3):
            h = unit(k - wr); m = ok & (np.abs((V - wr) @ h) < 0.008) & (np.linalg.norm(V - wr, axis=1) < 0.05); q = V[m]; c = 0.5 * (q.min(0) + q.max(0)); c = c - h * ((c - wr) @ h); wr = c
        for b in names:
            if b.startswith(side + 'Hand') and b[-1].isdigit():
                f, i = b[len(side) + 4:-1], int(b[-1]); W[b][:3, 3] = J[f][i - 1]
        W[side + 'Hand'][:3, 3] = wr; Fm = frame(W, side); Fr = frame(ref, side); W[side + 'Hand'][:3, :3] = Fm @ Fr.T @ ref[side + 'Hand'][:3, :3]
        for f in DIGITS:
            for i in (1, 2, 3):
                b = side + 'Hand' + f + str(i); Y = unit(J[f][i] - J[f][i - 1]); X = Fm @ Fr.T @ ref[b][:3, 0]
                if f != 'Thumb': X = Fm[:, 0] * np.sign(X @ Fm[:, 0])
                X = unit(X - Y * (X @ Y)); W[b][:3, :3] = np.c_[X, Y, np.cross(X, Y)]
            W[side + 'Hand' + f + '4'][:3, :3] = W[side + 'Hand' + f + '3'][:3, :3]
        # weights
        act = ok & (label != -2) | (hw > 0.02); mem = np.zeros((n, 5)); r = np.median([np.median(seg_dist(V[o['idx']], J[o['f']][1], J[o['f']][2])) for o in dg])
        for k_, o in enumerate(dg):
            q = J[o['f']]; dd = np.min([seg_dist(V, q[i], q[i + 1]) for i in range(3)], 0) - r; mem[:, k_] = np.exp(-0.5 * (np.maximum(dd, 0) / 0.004) ** 2)
        for k_, o in enumerate(dg): mem[o['idx']] = 0; mem[o['idx'], k_] = 1
        s = mem.sum(1); mem[s > 1] /= s[s > 1, None]; mem = laplace_smooth(mem, E, act, 1)
        for k_, o in enumerate(dg): mem[o['idx']] = 0.15 * mem[o['idx']] / np.maximum(mem[o['idx']].sum(1, keepdims=True), 1e-9); mem[o['idx'], k_] += 0.85
        new = np.zeros((n, len(names))); palm = 1 - mem.sum(1); H = ix[side + 'Hand']
        for k_, o in enumerate(dg):
            f = o['f']; q = J[f]; sg = [unit(q[i + 1] - q[i]) for i in range(3)]; bl = []
            for i in range(3):
                nrm = unit((unit(q[0] - wr) if i == 0 else sg[i - 1]) + sg[i]); wd = o['L'] * ((0.10, 0.07, 0.06)[i]); bi = smoothstep((V - q[i]) @ nrm, wd); bl.append(np.minimum(bi, bl[-1]) if bl else bi)
            for b, p in zip([H] + [ix[side + 'Hand' + f + str(i)] for i in (1, 2, 3)], [1 - bl[0], bl[0] - bl[1], bl[1] - bl[2], bl[2]]): new[:, b] += mem[:, k_] * p
        new[:, H] += palm; t = smoothstep((V - wr) @ unit(k - wr) , 0.014)[:, None]; new *= t; new[:, ix[side + 'ForeArm']] += 1 - t[:, 0]
        m = act & (Wd[:, ix[side + 'Arm']] < 0.05); Wd[m] = new[m]; changed |= m
        print(' ', side, 'finger lengths mm', [round(o['L'] * 1000) for o in dg], 'wrist moved mm', round(np.linalg.norm(wr - W0[side + 'Hand'][:3, 3]) * 1000))
    ibm = g.read(g.js['skins'][0]['inverseBindMatrices'])
    for i, b in enumerate(names):
        j = node[b]; p = g.par.get(j); pn = next((q for q in names if node[q] == p), None)
        if not b.startswith(('RightHand', 'LeftHand')) and not (arms and b.endswith('Arm')): continue
        Lm = np.linalg.inv(W[pn]) @ W[b]; g.nodes[j]['translation'] = [float(x) for x in Lm[:3, 3]]; g.nodes[j]['rotation'] = [float(x) for x in unit(mq(Lm[:3, :3]))]
        ibm[i] = np.linalg.inv(W[b]).T.reshape(16)
    g.write(g.js['skins'][0]['inverseBindMatrices'], ibm)
    v = changed[inv]; Jn, Qn = pack_weights(Wd[inv][v]); ji[v] = Jn; jw[v] = Qn / 255
    g.write(A['JOINTS_0'], ji); g.write(A['WEIGHTS_0'], jw); open(path, 'wb').write(g.tobytes()); print(os.path.basename(path), 'hands re-rigged')


if __name__ == '__main__':
    ref = skel(REF)[2]
    for p in sys.argv[1:]: refit(p, ref)
