#!/usr/bin/env python3
"""Make the detailed home-screen Kapwa (models/warrior_hd.glb) game-ready. Re-runnable: it always starts
from the original file as stored in git (blob SRC_BLOB), never from its own output.

    python3 tools/3d/fix_kapwa_hd.py                 # writes models/warrior_hd.glb
    python3 tools/3d/fix_kapwa_hd.py --out /tmp/x.glb --report /tmp/report.json

What it changes (bone names and hierarchy stay the same; the bind pose looks the same except for the face lumps):
 1. Hands. The finger and thumb joints are put at the knuckles of the mesh fingers. Each digit is found on
    the mesh (geodesic distance from the wrist; a finger is a branch that splits off before it merges with
    its neighbour at the web), its centre line is traced from rings of equal geodesic distance from the tip,
    the knuckle keeps the old knuckle line (it matches the mesh knuckles) and the middle/end joints sit at
    45% / 74% of the path knuckle-to-tip.
    Each finger bone's +Y now runs along its finger segment and its +X (the bend axis) along the knuckle line;
    the thumb keeps its old +X as far as it can. Every finger vertex
    gets weights only from its own finger chain, blended across each knuckle over a few mm; the web and palm
    share between neighbours. The forearm/hand split at the wrist is kept.
 2. Arms. The wrist joints move (sideways only) onto the centre line of the limb; world rotations do not change.
    The shoulder and elbow joints stay where they were: moving them onto the centre line too (they sit 2-3 cm in
    front of it) put the hands 2-5 cm away from where each move puts them (hands into each other at the belt in
    h_round), and an IK that puts the hands back then had to straighten the arms (idle, cheer). With the wrist
    alone the hands land up to 2 cm off; the game's IK (clipPos note below) puts them back with the elbow bend
    changed by a few degrees. --arm-joints picks other joints.
 3. Face. Everything above the jaw line (lips, chin, jaw, ears) is weighted 100% to Head; the Head-to-neck
    blend happens only in the neck. Small lumps (lip corner B2, right nostril wing B1, upper lip B4) and the
    dent under the lower lip are smoothed with a local Taubin smooth with radial falloff (positions only;
    normals recomputed in that area only, UV seams kept welded).
 4. Inverse bind matrices are recomputed from the new joints, so the skinned mesh in its bind pose does not move.
 5. Notes for the game in the bones' glTF extras (three.js puts them in bone.userData): clipRest (the finger rest
    the shared moves were made for), flex (how far each finger joint may bend from this model's rest) and, on the
    forearms, twistShare. On the upper arm, forearm and hand bones, clipPos: the bone's old position, the one the
    moves were made for. index.html (rigFixTracks) uses them when it builds this model's copy of the moves: each
    finger curls about its own bend axis within a real hand's range, half the wrist twist goes to the forearm, and
    a two-bone IK per frame puts each hand exactly where (and as) the move put it on the old skeleton.
    On the head bone, lookAt: the home screen turns this hero's head toward the player (pvLook in index.html).
    Models without these notes (every race model, every other hero) are not touched.

Needs Python 3 + numpy. No Blender.
"""
import argparse, heapq, json, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kapwa_glb import GLB, Skel, git_blob, qmat, mq, qmul, qinv, arc, qangle, unit

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
SRC_BLOB = 'a88762b6eb762fab5f707fc6699954ac3b43ea6d'   # models/warrior_hd.glb as added in commit 0319c3f (before any fix)
DIGITS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']
FINGERS = DIGITS[1:]
# where the joints sit along a finger, as a share of knuckle(MCP)-to-tip length (human hand proportions)
JOINT_SHARE = {'Index': (0.45, 0.74), 'Middle': (0.45, 0.74), 'Ring': (0.45, 0.74), 'Pinky': (0.44, 0.72)}
THUMB_SHARE = (0.45, 0.77)            # thumb: MCP and IP joint as a share of the path CMC -> tip


def log(*a):
    print('[kapwa]', *a, file=sys.stderr)


# ------------------------------------------------------------------ mesh helpers
class Mesh:
    def __init__(self, g):
        self.g = g; self.s = Skel(g)
        mi = [i for i, n in enumerate(g.nodes) if 'mesh' in n][0]
        self.pr = g.js['meshes'][g.nodes[mi]['mesh']]['primitives'][0]; at = self.pr['attributes']
        self.acc = {k: at[k] for k in at}; self.acc['indices'] = self.pr['indices']
        W = self.s.world()
        Ds = [W[n] @ self.s.IBM[k] for k, n in enumerate(self.s.names)]
        self.D = Ds[0]; dev = max(np.abs(d - self.D).max() for d in Ds)
        assert dev < 1e-4, 'bind matrices disagree (%g)' % dev
        self.Dinv = np.linalg.inv(self.D)
        self.Praw = g.read(at['POSITION'], normalize=False)                     # stored int16
        self.posnorm = 32767.0 if g.js['accessors'][at['POSITION']].get('normalized') else 1.0
        self.V = (np.c_[self.Praw / self.posnorm, np.ones(len(self.Praw))] @ self.D.T)[:, :3]
        self.Nraw = g.read(at['NORMAL'], normalize=False)
        self.nrmnorm = 32767.0 if g.js['accessors'][at['NORMAL']].get('normalized') else 1.0
        Mn = np.linalg.inv(self.D[:3, :3]).T
        N = (self.Nraw / self.nrmnorm) @ Mn.T; self.N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
        self.JI = g.read(at['JOINTS_0'], normalize=False).astype(int)
        self.WT = g.read(at['WEIGHTS_0']); self.WT /= self.WT.sum(1, keepdims=True)
        self.F = g.read(self.pr['indices'], normalize=False).astype(np.int64).reshape(-1, 3)
        # weld UV seams: identical stored positions are one point
        _, first, inv = np.unique(self.Praw.astype(np.int64), axis=0, return_index=True, return_inverse=True)
        self.first = first; self.inv = inv.reshape(-1); self.Vw = self.V[first]
        Fw = self.inv[self.F]; self.Fw = Fw[(Fw[:, 0] != Fw[:, 1]) & (Fw[:, 1] != Fw[:, 2]) & (Fw[:, 0] != Fw[:, 2])]
        E = np.sort(np.vstack([self.Fw[:, [0, 1]], self.Fw[:, [1, 2]], self.Fw[:, [2, 0]]]), 1)
        self.E = np.unique(E, axis=0)
        self.area = np.zeros(len(self.Vw)); fa = 0.5 * np.linalg.norm(np.cross(self.Vw[self.Fw[:, 1]] - self.Vw[self.Fw[:, 0]], self.Vw[self.Fw[:, 2]] - self.Vw[self.Fw[:, 0]]), axis=1)
        for k in range(3): np.add.at(self.area, self.Fw[:, k], fa / 3)
        self.W0 = W

    def weight_of(self, pred, welded=True):
        sel = np.array([pred(n) for n in self.s.names]); w = np.zeros(len(self.V))
        for k in range(4): w += self.WT[:, k] * sel[self.JI[:, k]]
        if not welded: return w
        out = np.zeros(len(self.Vw)); np.maximum.at(out, self.inv, w); return out

    def dense_weights(self):
        M = np.zeros((len(self.V), len(self.s.names)))
        for k in range(4): np.add.at(M, (np.arange(len(self.V)), self.JI[:, k]), self.WT[:, k])
        return M


def adjacency(n, E, L, mask):
    nb = [[] for _ in range(n)]
    for (a, b), l in zip(E, L):
        if mask[a] and mask[b]: nb[a].append((b, l)); nb[b].append((a, l))
    return nb


def dijkstra(nb, src):
    d = np.full(len(nb), np.inf); h = [(0.0, int(s)) for s in src]
    for _, s in h: d[s] = 0.0
    heapq.heapify(h)
    while h:
        du, u = heapq.heappop(h)
        if du > d[u]: continue
        for v, l in nb[u]:
            nd = du + l
            if nd < d[v]: d[v] = nd; heapq.heappush(h, (nd, v))
    return d


def smoothstep(x, w):
    t = np.clip((x + w) / (2 * w), 0, 1); return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ hands: find the digits on the mesh
def hand_axes(W, side):
    P = lambda b: W[side + b][:3, 3]
    Ph = P('Hand'); h = unit(np.mean([P('Hand' + f + '1') for f in FINGERS], 0) - Ph)
    a = unit(P('HandIndex1') - P('HandPinky1')); a = unit(a - h * np.dot(a, h))
    return Ph, h, a, np.cross(h, a)


def segment_digits(nb, d, ok, min_persist=0.006, min_size=30):
    """Branches of the hand by geodesic distance from the wrist (elder rule): each digit is a component of
    {d > level} until it merges with another digit at its web. Returns per-vertex label (digit id, -1 palm)."""
    n = len(d); order = np.where(ok)[0]; order = order[np.argsort(-d[order], kind='stable')]
    parent = np.arange(n); added = np.zeros(n, bool); birth = d.copy(); size = np.zeros(n, int)
    def find(x):
        r = x
        while parent[r] != r: r = parent[r]
        while parent[x] != r: parent[x], x = r, parent[x]
        return r
    tips = []
    for v in order:
        added[v] = True; size[v] = 1
        roots = sorted({find(u) for u, _ in nb[v] if added[u]}, key=lambda r: -birth[r])
        if not roots: continue
        keep = roots[0]
        for r in roots[1:]:
            if birth[r] - d[v] > min_persist and size[r] > min_size: tips.append(r)
            parent[r] = keep; size[keep] += size[r]
        parent[v] = keep; size[keep] += 1
    tipid = {r: i + 1 for i, r in enumerate(tips)}; tipid[order[0]] = 0
    parent = np.arange(n); added[:] = False; lab = {}; label = np.full(n, -2)
    for v in order:
        added[v] = True
        roots = sorted({find(u) for u, _ in nb[v] if added[u]}, key=lambda r: -birth[r])
        if not roots:
            lab[v] = tipid.get(v, -3); label[v] = lab[v]; continue
        labs = [lab[r] for r in roots]; dig = {l for l in labs if l >= 0}
        L = -1 if (-1 in labs or len(dig) > 1) else (dig.pop() if dig else -3)
        keep = roots[0]
        for r in roots[1:]: parent[r] = keep
        parent[v] = keep; lab[keep] = L; label[v] = L
    return label


def poly_curve(G, C, w, deg):
    B = np.vander(G, deg + 1); sw = np.sqrt(w)[:, None]
    coef, *_ = np.linalg.lstsq(B * sw, C * sw, rcond=None)
    return lambda g: np.vander(np.atleast_1d(np.asarray(g, float)), deg + 1) @ coef


def find_digits(M, side):
    """welded vertex sets and centre lines of the five digits of one hand (bind space)."""
    Vw = M.Vw; W = M.W0
    Ph, h, a, n = hand_axes(W, side)
    hw = M.weight_of(lambda nm: nm.startswith(side + 'Hand'))
    region = (hw > 0.2) & (np.linalg.norm(Vw - Ph, axis=1) < 0.13)
    L = np.linalg.norm(Vw[M.E[:, 0]] - Vw[M.E[:, 1]], axis=1)
    nb = adjacency(len(Vw), M.E, L, region)
    d = dijkstra(nb, np.where(region & (((Vw - Ph) @ h) < 0))[0]); ok = region & np.isfinite(d)
    label = segment_digits(nb, d, ok)
    ids = sorted(set(label[ok].tolist()) - {-1, -2, -3})
    assert len(ids) == 5, '%s hand: found %d digits, expected 5' % (side, len(ids))
    across = {k: float(((Vw[label == k] - Ph) @ a).mean()) for k in ids}
    name = dict(zip(sorted(ids, key=lambda k: -across[k]), DIGITS))    # thumb is the most radial, pinky the most ulnar
    out = {}
    for k in ids:
        f = name[k]; idx = np.where(label == k)[0]
        tip = idx[np.argmax(d[idx])]
        g = dijkstra(nb, [tip]); gi = g[idx]
        inside = set(idx.tolist())
        border = [v for v in idx if any(u not in inside and label[u] >= -1 for u, _ in nb[v])]
        g_web = float(min(g[border])) if border else float(gi.max())
        step = 0.0015; G = []; C = []; A = []; R = []
        for j in range(int(g_web / step) + 1):
            m = (gi >= j * step) & (gi < (j + 1) * step)
            if m.sum() < 3: continue
            ar = M.area[idx[m]]; c = (Vw[idx[m]] * ar[:, None]).sum(0) / ar.sum()
            G.append((j + 0.5) * step); C.append(c); A.append(ar.sum()); R.append(float(np.median(np.linalg.norm(Vw[idx[m]] - c, axis=1))))
        G = np.array(G); C = np.array(C); A = np.array(A)
        curve = poly_curve(G, C, A, 3 if len(G) >= 10 else 2)
        out[f] = dict(idx=idx, tip=Vw[tip], g=g, g_web=g_web, curve=curve, radius=float(np.median(R)), G=G, C=C)
    return out, label, (Ph, h, a, n)


def place_digit(M, D, f, side, axes):
    """joint positions J1..J4 of one digit (bind space). The knuckle (J1) keeps the old joint's distance along
    the hand (the old knuckle line matches the knuckle bumps of the mesh) but moves sideways and in depth onto
    the mesh finger: its sideways place comes from the finger's centre line, its depth is the middle of the hand
    there. For the thumb the old base joint (CMC) stays. The middle joints sit at fixed shares of the path
    knuckle -> centre line -> tip, the end joint at the tip."""
    Ph, h, a, n = axes; W = M.W0; Vw = M.Vw
    old = [W[side + 'Hand' + f + str(i)][:3, 3] for i in (1, 2, 3, 4)]
    gs = np.linspace(0, D['g_web'], 60); C = D['curve'](gs)            # tip -> proximal end of the free finger
    t0 = unit(C[0] - C[2])
    J4 = C[0] + t0 * max(0.0, float((D['tip'] - C[0]) @ t0))
    if f == 'Thumb':
        J1 = old[0]; share = THUMB_SHARE
    else:
        share = JOINT_SHARE[f]
        h1 = float((old[0] - Ph) @ h)
        # sideways: carry the finger line back to the knuckle line (straight line through the proximal half of the centre line)
        Gp = gs[gs > 0.5 * D['g_web']]; Cp = C[gs > 0.5 * D['g_web']]
        A = (Cp - Ph) @ a; Hh = (Cp - Ph) @ h
        k = np.polyfit(Hh, A, 1)[0] if np.ptp(Hh) > 0.003 else 0.0
        a1 = float(A[-1] + np.clip(k, -0.25, 0.25) * (h1 - Hh[-1]))
        # depth: middle of the hand's cross-section at (h1, a1)
        hw = M.weight_of(lambda nm: nm.startswith(side + 'Hand'))
        Hv = (Vw - Ph) @ h; Av = (Vw - Ph) @ a; Nv = (Vw - Ph) @ n
        m = (hw > 0.5) & (np.abs(Hv - h1) < 0.003) & (np.abs(Av - a1) < 0.004)
        assert m.sum() >= 4, '%s %s: no hand surface at the knuckle line' % (side, f)
        n1 = float(0.5 * (Nv[m].min() + Nv[m].max()))
        J1 = Ph + h * h1 + a * a1 + n * n1
    path = np.vstack([J1[None], C[::-1], J4[None]])
    cs = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    at = lambda s: np.array([np.interp(s, cs, path[:, j]) for j in range(3)])
    return [J1, at(share[0] * cs[-1]), at(share[1] * cs[-1]), J4]


# ------------------------------------------------------------------ arms: joints onto the limb centre line
def slab_centroid(M, mask, c, ax, half=0.004):
    s = (M.Vw - c) @ ax; m = mask & (np.abs(s) < half)
    if m.sum() < 10: return None
    ar = M.area[m]; q = M.Vw[m] - np.outer(s[m], ax)
    return (q * ar[:, None]).sum(0) / ar.sum()


def centre_line(M, mask, P0, P1, fr):
    """straight line through area-weighted cross-section centroids of a limb; returns f(t), t=0 at P0, t=1 at P1."""
    ax = unit(P1 - P0); L = np.linalg.norm(P1 - P0); T = []; C = []
    for t in fr:
        c = slab_centroid(M, mask, P0 + ax * L * t, ax)
        if c is not None: T.append(t); C.append(c)
    T = np.array(T); C = np.array(C)
    A = np.c_[T, np.ones_like(T)]; coef, *_ = np.linalg.lstsq(A, C, rcond=None)
    return lambda t: coef[0] * t + coef[1]


def centre_arms(M, side):
    """new bind positions of the shoulder (Arm), elbow (ForeArm) and wrist (Hand) joints: each moves only across its
    limb (never along it) onto the centre line of the mesh (upper arm measured past the shoulder pad, forearm before
    the cuff)."""
    W = M.W0; P = lambda b: W[side + b][:3, 3].copy()
    wa = M.weight_of(lambda n: n == side + 'Arm'); wf = M.weight_of(lambda n: n == side + 'ForeArm')
    wh = M.weight_of(lambda n: n.startswith(side + 'Hand'))
    up = centre_line(M, wa > 0.6, P('Arm'), P('ForeArm'), [0.5, 0.6, 0.7, 0.8])
    fo = centre_line(M, wf > 0.6, P('ForeArm'), P('Hand'), [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8])
    wrist = slab_centroid(M, (wf + wh) > 0.9, P('Hand'), unit(P('Hand') - P('ForeArm')))
    tgt = {'Arm': up(0.0), 'ForeArm': 0.5 * (up(1.0) + fo(0.0)), 'Hand': 0.5 * (fo(1.0) + wrist)}
    dirs = {'Arm': unit(P('ForeArm') - P('Arm')), 'ForeArm': unit(P('Hand') - P('Arm')), 'Hand': unit(P('Hand') - P('ForeArm'))}
    out = {}
    for b, t in tgt.items():
        d = t - P(b); d -= dirs[b] * (d @ dirs[b]); out[side + b] = P(b) + d
    return out


# ------------------------------------------------------------------ new skeleton (world bind matrices)
def new_skeleton(M, joints, arms):
    """world bind matrices with the new joint positions. Arms: same rotations, moved joints. Fingers: +Y along the
    segment, +X (the bending axis of the shoulder-down Mixamo hand) along the knuckle line, so a curl about +X
    closes the finger in its own plane. End bones keep their local turn."""
    S = M.s; W0 = M.W0; Wn = {n: W0[n].copy() for n in S.names}
    for n, p in arms.items(): Wn[n][:3, 3] = p
    for side in ('Right', 'Left'):
        Ph, h, a, nrm = hand_axes(W0, side)
        for f in DIGITS:
            J = joints[side][f]
            for i in range(4):
                b = side + 'Hand' + f + str(i + 1); Wn[b][:3, 3] = J[i]
            for i in range(3):
                b = side + 'Hand' + f + str(i + 1); Y = unit(J[i + 1] - J[i])
                X0 = W0[b][:3, 0]
                X = a if f != 'Thumb' else X0
                X = unit(X - Y * (X @ Y))
                if X @ X0 < 0: X = -X
                Z = np.cross(X, Y); Wn[b][:3, :3] = np.c_[X, Y, Z]
            b3, b4 = side + 'Hand' + f + '3', side + 'Hand' + f + '4'
            L4 = np.linalg.inv(W0[b3]) @ W0[b4]
            Wn[b4][:3, :3] = Wn[b3][:3, :3] @ L4[:3, :3]
    T = {}; R = {}
    for n in S.names:
        p = S.parent[n]
        Lm = np.linalg.inv(Wn[p]) @ Wn[n] if p else Wn[n]
        if p and np.allclose(Wn[n], W0[n], atol=1e-9) and np.allclose(Wn[p], W0[p], atol=1e-9):
            T[n] = S.T[n]; R[n] = S.R[n]; continue
        T[n] = Lm[:3, 3]; q = mq(Lm[:3, :3])
        R[n] = q if q @ S.R[n] >= 0 else -q
    return T, R


ARM_JOINTS = ('Hand',)              # arm joints moved onto the limb centre line ('Arm', 'ForeArm', 'Hand' possible)
FLEX_MAX = (88.0, 100.0, 70.0)      # most a finger may bend in all at MCP, PIP, DIP (degrees)
FLEX_MIN = -8.0                     # and back the other way
TWIST_SHARE = 0.5                   # share of the wrist's twist the game moves into the forearm


def bend_x(W, side, f):
    """signed bend (radians) of a finger at its three joints about each bone's +X axis (bind pose)."""
    P = [W[side + 'Hand'][:3, 3]] + [W[side + 'Hand' + f + str(i)][:3, 3] for i in (1, 2, 3, 4)]; out = []
    for i in (1, 2, 3):
        X = W[side + 'Hand' + f + str(i)][:3, 0]; u = P[i] - P[i - 1]; v = P[i + 1] - P[i]
        u = unit(u - X * (u @ X)); v = unit(v - X * (v @ X)); out.append(math.atan2(np.cross(u, v) @ X, u @ v))
    return np.array(out)


def bend(W, side, f):
    """bind-pose bend of a finger at its three joints (degrees), measured between consecutive segments."""
    P = [W[side + 'Hand'][:3, 3]] + [W[side + 'Hand' + f + str(i)][:3, 3] for i in (1, 2, 3, 4)]
    return [math.degrees(math.acos(np.clip(unit(P[i] - P[i - 1]) @ unit(P[i + 1] - P[i]), -1, 1))) for i in (1, 2, 3)]


# ------------------------------------------------------------------ weights
def seg_dist(P, A, B):
    ab = B - A; t = np.clip(((P - A) @ ab) / max(ab @ ab, 1e-12), 0, 1)
    return np.linalg.norm(P - (A + np.outer(t, ab)), axis=1)


def laplace_smooth(val, E, mask, iters, lam=0.5):
    """average each masked vertex with its neighbours (uniform weights), `iters` times; val is (n, k)."""
    v = val.copy()
    for _ in range(iters):
        acc = np.zeros_like(v); dg = np.zeros(len(v))
        np.add.at(acc, E[:, 0], v[E[:, 1]]); np.add.at(acc, E[:, 1], v[E[:, 0]])
        np.add.at(dg, E[:, 0], 1); np.add.at(dg, E[:, 1], 1)
        m = mask & (dg > 0); v[m] += lam * (acc[m] / dg[m, None] - v[m])
    return v


# blend half-widths across each joint (m): knuckle, middle, end joint; thumb base, MCP, IP
FINGER_BLEND = (0.0030, 0.0025, 0.0020)
THUMB_BLEND = (0.0060, 0.0030, 0.0025)


def hand_weights(M, side, digits, label, joints, Wd):
    """new weights of one hand (welded vertices, dense matrix Wd is changed in place). The share of each vertex
    that belonged to the hand (hand + all finger bones) is kept; only how it is split changes:
    - a vertex of a free finger (found on the mesh) belongs to that finger only; web and palm vertices belong to
      the nearby fingers by distance to each finger's centre line (smooth), the rest to the hand;
    - along a finger the weight passes from bone to bone across each joint (smoothstep over a few mm), using the
      plane that halves the joint angle."""
    S = M.s; Vw = M.Vw; names = S.names
    hb = [S.idx[n] for n in names if n.startswith(side + 'Hand')]
    hp = Wd[:, hb].sum(1); act = hp > 1e-4
    Ph = M.W0[side + 'Hand'][:3, 3]
    ids = {}
    for f in DIGITS:
        ids[f] = int(np.bincount(label[digits[f]['idx']] + 3).argmax()) - 3
    mem = np.zeros((len(Vw), 5))
    for k, f in enumerate(DIGITS):
        J = joints[side][f]; r = digits[f]['radius'] + 0.0005
        d = np.min([seg_dist(Vw, J[i], J[i + 1]) - (r if (i or f != 'Thumb') else r + 0.005) for i in range(3)], axis=0)
        mem[:, k] = np.exp(-0.5 * (np.maximum(d, 0) / 0.0035) ** 2)
    lab = label
    for k, f in enumerate(DIGITS):
        own = lab == ids[f]; mem[own] = 0; mem[own, k] = 1
    s = mem.sum(1); over = s > 1; mem[over] /= s[over, None]
    mem = laplace_smooth(mem, M.E, act, 4)
    s = mem.sum(1); over = s > 1; mem[over] /= s[over, None]
    palm = 1 - mem.sum(1)
    new = np.zeros((len(Vw), len(names)))
    new[:, S.idx[side + 'Hand']] = palm
    for k, f in enumerate(DIGITS):
        J = joints[side][f]; widths = THUMB_BLEND if f == 'Thumb' else FINGER_BLEND
        segs = [unit(J[i + 1] - J[i]) for i in range(3)]
        prev = unit(J[0] - Ph) if f != 'Thumb' else segs[0]
        b = []
        for i in range(3):
            nrm = unit((prev if i == 0 else segs[i - 1]) + segs[i])
            bi = smoothstep((Vw - J[i]) @ nrm, widths[i])
            b.append(np.minimum(bi, b[-1]) if b else bi)
        bones = [S.idx[side + 'Hand']] + [S.idx[side + 'Hand' + f + str(i)] for i in (1, 2, 3)]
        parts = [1 - b[0], b[0] - b[1], b[1] - b[2], b[2]]
        for bi, p in zip(bones, parts): new[:, bi] += mem[:, k] * p
    new *= hp[:, None]
    Wd[np.ix_(act, hb)] = new[np.ix_(act, hb)]
    return act


def jaw_plane_y(z):
    """height of the jaw line plane (bind space): through the throat under the chin and the nape."""
    return 0.832 - 0.486 * z


def face_weights(M, Wd, blend=0.014):
    """lips, chin, jaw and everything else above the jaw line: 100% Head. Below it, back to the old weights over
    `blend` m, so the head/neck blend happens in the neck only."""
    S = M.s; Vw = M.Vw; h = S.idx['Head']; nk = S.idx['Neck']
    reg = (np.abs(Vw[:, 0]) < 0.09) & (Vw[:, 1] > 0.79) & ((Wd[:, h] + Wd[:, nk]) > 0.5)
    s = np.clip((Vw[:, 1] - jaw_plane_y(Vw[:, 2]) + blend) / blend, 0, 1); s = s * s * (3 - 2 * s)
    s[~reg] = 0
    ch = reg & (s > 0) & (Wd[:, h] < 1 - 1e-6)
    tgt = np.zeros(len(S.names)); tgt[h] = 1
    Wd[ch] = (1 - s[ch, None]) * Wd[ch] + s[ch, None] * tgt
    return ch


def pack_weights(Wrow):
    """top-4 joints, weights as uint8 that add up to 255 (largest remainder)."""
    n = len(Wrow); J = np.argsort(-Wrow, axis=1)[:, :4]; w = np.take_along_axis(Wrow, J, 1)
    w = w / np.maximum(w.sum(1, keepdims=True), 1e-12) * 255
    q = np.floor(w); rem = (255 - q.sum(1)).astype(int); frac = w - q
    order = np.argsort(-frac, axis=1)
    for k in range(4):
        add = rem > k; q[np.arange(n)[add], order[add, k]] += 1
    J = np.where(q > 0, J, 0)
    o = np.argsort(-q, axis=1); return np.take_along_axis(J, o, 1), np.take_along_axis(q, o, 1)


# ------------------------------------------------------------------ face shape
# small lumps found by the audit (bind space, m; the model faces +Z, its right side is -X):
# centre, radius of the full effect (it fades out to twice that), strength
SPOTS = [((-0.0175, 0.8653, 0.0216), 0.0045, 1.0, 'lump at the right mouth corner (B2)'),
         ((-0.0149, 0.8823, 0.0260), 0.0043, 1.0, 'right nostril wing (B1)'),
         ((0.0034, 0.8666, 0.0292), 0.0040, 0.8, 'upper lip (B4)'),
         ((-0.0058, 0.8420, 0.0293), 0.0050, 0.5, 'dent under the lower lip (filled lightly)')]


def taubin(V, E, free, iters, lam=0.5, mu=-0.53):
    S = V.copy(); n = len(V)
    dg = np.zeros(n); np.add.at(dg, E[:, 0], 1); np.add.at(dg, E[:, 1], 1)
    m = free & (dg > 0)
    for _ in range(iters):
        for k in (lam, mu):
            acc = np.zeros_like(S); np.add.at(acc, E[:, 0], S[E[:, 1]]); np.add.at(acc, E[:, 1], S[E[:, 0]])
            S[m] += k * (acc[m] / dg[m, None] - S[m])
    return S


def smooth_face(M, spots=SPOTS, iters=60):
    """move the vertices near each spot toward a Taubin-smoothed copy of the face (no shrinking), with a radial
    falloff, so the lumps go and the rest of the face keeps its shape."""
    Vw = M.Vw; fall = np.zeros(len(Vw)); near = np.zeros(len(Vw), bool)
    for c, r, st, _ in spots:
        d = np.linalg.norm(Vw - np.array(c), axis=1); t = np.clip((d - r) / r, 0, 1)
        fall = np.maximum(fall, st * (1 - t * t * (3 - 2 * t))); near |= d < 0.03
    # Taubin on a patch around the spots; its border stays put
    E = M.E[near[M.E[:, 0]] & near[M.E[:, 1]]]
    border = np.zeros(len(Vw), bool); outer = M.E[near[M.E[:, 0]] != near[M.E[:, 1]]]
    border[outer.ravel()] = True
    S = taubin(Vw, E, near & ~border, iters)
    Vn = Vw.copy(); k = fall > 0; Vn[k] += fall[k, None] * (S[k] - Vw[k])
    return Vn, fall


def vertex_normals(V, F):
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); n = np.zeros_like(V)
    for k in range(3): np.add.at(n, F[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


# ------------------------------------------------------------------ main
def lump_heights(M, V, spots=SPOTS):
    """height (mm, along the normal) of each spot above a strongly smoothed copy of the face (as in the audit)."""
    near = np.zeros(len(V), bool)
    for c, *_ in spots: near |= np.linalg.norm(M.Vw - np.array(c), axis=1) < 0.03
    E = M.E[near[M.E[:, 0]] & near[M.E[:, 1]]]
    border = np.zeros(len(V), bool); border[M.E[near[M.E[:, 0]] != near[M.E[:, 1]]].ravel()] = True
    S = taubin(V, E, near & ~border, 60); N = vertex_normals(V, M.Fw)
    h = np.einsum('ij,ij->i', V - S, N) * 1000; out = []
    for c, r, _, name in spots:
        m = np.linalg.norm(M.Vw - np.array(c), axis=1) < r
        hm = h[m]; out.append(dict(spot=name, peak_mm=round(float(hm[np.argmax(np.abs(hm))]), 2), mean_mm=round(float(hm.mean()), 2)))
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--out', default=os.path.join(REPO, 'models', 'warrior_hd.glb'))
    ap.add_argument('--report', default=None, help='write a JSON report of what changed')
    ap.add_argument('--no-face-shape', action='store_true')
    ap.add_argument('--arm-joints', default=','.join(ARM_JOINTS), help='arm joints to move onto the limb centre line (default %(default)s; empty = none)')
    args = ap.parse_args()
    g = GLB(git_blob(REPO, SRC_BLOB)); M = Mesh(g); S = M.s
    rep = {'source_blob': SRC_BLOB}
    # 1. hands: digits on the mesh, new joints
    joints = {}; digits = {}; labels = {}
    for side in ('Right', 'Left'):
        D, label, axes = find_digits(M, side); digits[side] = D; labels[side] = label
        joints[side] = {f: place_digit(M, D[f], f, side, axes) for f in DIGITS}
    # 2. arms
    arms = {}
    keep = {b for b in args.arm_joints.split(',') if b}
    for side in ('Right', 'Left'): arms.update({n: p for n, p in centre_arms(M, side).items() if n[len(side):] in keep})
    rep['arm_joint_moves_mm'] = {n: [round(float(x) * 1000, 1) for x in (p - M.W0[n][:3, 3])] for n, p in arms.items()}
    # 3. skeleton + inverse bind matrices (bind pose unchanged)
    T, R = new_skeleton(M, joints, arms)
    Wn = S.write_back(T, R, M.D)
    rep['finger_joint_moves_mm'] = {n: round(float(np.linalg.norm(Wn[n][:3, 3] - M.W0[n][:3, 3])) * 1000, 1)
                                    for n in S.names if 'Hand' in n and n[-1].isdigit()}
    rep['bind_bend_deg'] = {s + f: [round(x, 1) for x in bend(Wn, s, f)] for s in ('Right', 'Left') for f in FINGERS}
    # 4. weights (worked out on welded points, copied to every copy of a point so UV seams stay together)
    Wd = M.dense_weights()[M.first]
    changed = np.zeros(len(M.Vw), bool)
    for side in ('Right', 'Left'):
        changed |= hand_weights(M, side, digits[side], labels[side], joints, Wd)
    changed |= face_weights(M, Wd)
    chv = changed[M.inv]
    Jn, Qn = pack_weights(Wd[M.inv][chv])
    JI = M.JI.copy(); WTraw = g.read(M.acc['WEIGHTS_0'], normalize=False)
    JI[chv] = Jn; WTraw[chv] = Qn
    g.write(M.acc['JOINTS_0'], JI); g.write(M.acc['WEIGHTS_0'], WTraw)
    rep['weights_changed_vertices'] = int(chv.sum())
    # 5. face shape: lumps smoothed, normals updated there only
    Praw = M.Praw.copy(); Nraw = M.Nraw.copy()
    if not args.no_face_shape:
        rep['lumps_before'] = lump_heights(M, M.Vw)
        Vn, fall = smooth_face(M)
        mv = np.linalg.norm(Vn - M.Vw, axis=1) > 1e-7
        rep['lumps_after'] = lump_heights(M, Vn)
        rep['face_vertices_moved'] = int(mv.sum()); rep['face_max_move_mm'] = round(float(np.abs(Vn - M.Vw).max()) * 1000, 2)
        loc = (np.c_[Vn, np.ones(len(Vn))] @ M.Dinv.T)[:, :3] * M.posnorm
        pv = mv[M.inv]; Praw[pv] = np.rint(loc[M.inv][pv])
        # normals: the change of the smooth normal is added to each stored normal (hard edges and seams kept)
        ring = mv.copy(); ring[M.E[mv[M.E[:, 0]] | mv[M.E[:, 1]]].ravel()] = True
        dN = vertex_normals(Vn, M.Fw) - vertex_normals(M.Vw, M.Fw); dN[~ring] = 0
        nv = ring[M.inv]
        Nn = Nraw[nv] / M.nrmnorm + dN[M.inv][nv]
        Nraw[nv] = np.rint(Nn / np.linalg.norm(Nn, axis=1, keepdims=True) * M.nrmnorm)
        g.write(M.acc['POSITION'], Praw); g.write(M.acc['NORMAL'], Nraw)
    # 6. notes for the game (index.html reads them from bone.userData): the finger rest the shared moves were
    #    made for, so the game can turn each move's finger curl onto these new finger bones
    #    (clipRest), and for the four fingers how far each joint may bend from this bind pose about the bone's +X
    #    (flex, radians), so a fist closes like a real hand: MCP <= 88, PIP <= 100, DIP <= 70 degrees in all.
    for side in ('Right', 'Left'):
        curl = np.sign(np.mean([bend_x(Wn, side, f) for f in FINGERS]))      # which way a curl turns about +X
        for f in DIGITS:
            beta = bend_x(Wn, side, f)
            for i in (1, 2, 3):
                n = side + 'Hand' + f + str(i)
                ex = {'clipRest': [round(float(x), 6) for x in unit(S.R[n])]}
                if f != 'Thumb':
                    lo, hi = math.radians(FLEX_MIN) - curl * beta[i - 1], math.radians(FLEX_MAX[i - 1]) - curl * beta[i - 1]
                    ex['flex'] = sorted([round(float(curl * lo), 4), round(float(curl * hi), 4)])
                g.nodes[S.node[n]]['extras'] = ex
        g.nodes[S.node[side + 'ForeArm']]['extras'] = {'twistShare': TWIST_SHARE}
        # the old (move-made) positions of the arm joints, for the game's IK that keeps the hands where the moves put them
        for b in ('Arm', 'ForeArm', 'Hand'):
            g.nodes[S.node[side + b]].setdefault('extras', {})['clipPos'] = [round(float(x), 7) for x in S.T[side + b]]
    g.nodes[S.node['Head']]['extras'] = {'lookAt': True}
    g.js['asset'].setdefault('extras', {})['kapwaFix'] = 'tools/3d/fix_kapwa_hd.py from blob ' + SRC_BLOB[:12]
    data = g.tobytes()
    with open(args.out, 'wb') as fo: fo.write(data)
    log('wrote', args.out, len(data), 'bytes')
    if args.report:
        with open(args.report, 'w') as fo: json.dump(rep, fo, indent=1)
    return rep


if __name__ == '__main__':
    main()
