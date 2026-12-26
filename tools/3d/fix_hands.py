#!/usr/bin/env python3
"""Gives a hero's hand bones the notes the game needs to pose them (index.html, rigFixTracks).

    python3 tools/3d/fix_hands.py models/blake.glb [more.glb ...]        # rewrites the files; safe to run again

The shared moves store every finger bone's whole turn, made on Kapwa's skeleton (models/warrior.glb), and captured
fingers are noisy: played as they are they bend sideways, through each other, or hang like claws. So the game only
takes from a move HOW CLOSED each hand is and slides the hand between two good poses of the hero's own:
open = the model's resting hand, closed = a clean fist worked out here. The notes (glTF extras -> bone.userData):
  clipRest  the rest turn the moves were made for (Kapwa's); on the hand bone too, for the wrist limit
  flex      how far Kapwa's joint may bend from rest about its bend axis (+X), radians: with clipRest it reads how
            closed the hand is in a move
  fist      this bone's turn in the fist: fingers side by side and rolled in, the thumb folded over them
Mesh and weights are not changed. Run it on every rigged hero and skin, the detailed Kapwa too (after fix_kapwa_hd.py).
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kapwa_glb import GLB, unit, mq
from stylize import world
from fix_kapwa_hd import DIGITS, FINGERS, FLEX_MIN, bend_x, hand_axes

REF = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'models', 'warrior.glb')
FIST = (80.0, 104.0, 66.0)          # the bend of a fist at knuckle, middle and end joint (degrees)
LEAN = {'Index': -0.09, 'Middle': 0.0, 'Ring': 0.06, 'Pinky': 0.13}      # fingers of a fist lean toward the middle one
ROOM = {'Index': 0.29, 'Middle': 0.0, 'Ring': 0.29, 'Pinky': 0.57}       # knuckle to middle knuckle, in index finger lengths: a wider hand leans more
FLEX_MAX = (80.0, 92.0, 55.0)       # most a finger may bend in all at knuckle, middle and end joint (degrees)


def skel(path):
    """the file, its bones by name (node numbers) and their rest places in the world"""
    g = GLB(open(path, 'rb').read()); W = world(g)
    node = {g.nodes[j]['name'].replace('mixamorig:', '').replace('mixamorig', ''): j for j in g.js['skins'][0]['joints']}
    P = {}
    for n, j in node.items(): P[n] = W[j].copy(); P[n][:3, :3] /= np.linalg.norm(P[n][:3, :3], axis=0)
    return g, node, P


def rests(path):
    """Kapwa's rest turns, and how far his finger joints may bend from there"""
    g, node, W = skel(path); out = {n: unit(g.nodes[j].get('rotation', [0, 0, 0, 1])) for n, j in node.items()}; out['flex'] = {}
    for side in ('Right', 'Left'):
        curl = np.sign(np.mean([bend_x(W, side, f) for f in FINGERS]))              # which way a curl turns about +X
        for f in FINGERS:
            for i, b in enumerate(bend_x(W, side, f)):
                lo, hi = math.radians(FLEX_MIN) - curl * b, math.radians(FLEX_MAX[i]) - curl * b
                out['flex'][side + 'Hand' + f + str(i + 1)] = sorted([round(float(curl * lo), 4), round(float(curl * hi), 4)])
    return out


def rot(axis, ang):
    a = unit(np.asarray(axis, float)); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + math.sin(ang) * K + (1 - math.cos(ang)) * K @ K


def chain(R0, P0, loc, tr):
    """joint places and turns down one digit: loc = local turns of joints 1..3, tr = local offsets of joints 1..4"""
    P, R = [], []; r, p = R0, P0
    for i in range(4):
        p = p + r @ tr[i]; P.append(p)
        if i < 3: r = r @ loc[i]; R.append(r)
    return np.array(P), R


def segs(P, Q, A, B, n=7):
    """smallest distance between two bones, by samples"""
    t = np.linspace(0, 1, n)[:, None]; u = P + (Q - P) * t; v = A + (B - A) * t; return np.linalg.norm(u[:, None] - v[None], axis=2).min()


def fists(g, node, W, side):
    """local turns of all fifteen finger joints in the fist"""
    from scipy.optimize import minimize
    H = W[side + 'Hand']; R0, P0 = H[:3, :3], H[:3, 3]; a = hand_axes(W, side)[2]; mid = W[side + 'HandMiddle1'][:3, 1] @ a; out = {}; pose = {}
    curl = np.sign(np.mean([bend_x(W, side, f) for f in FINGERS]))
    J = lambda f, i: W[side + 'Hand' + f + str(i)][:3, 3]
    L0 = sum(np.linalg.norm(J('Index', i + 1) - J('Index', i)) for i in (1, 2, 3))
    def lean(f):
        off = (J(f, 1) - J('Middle', 1)) @ a; wide = max(0.0, abs(off) - ROOM[f] * L0) / np.linalg.norm(J(f, 2) - J(f, 1))
        return LEAN[f] - np.sign(off) * min(0.42, 0.8 * wide)
    for f in DIGITS:
        names = [side + 'Hand' + f + str(i) for i in (1, 2, 3, 4)]; par = [side + 'Hand'] + names[:3]
        tr = [W[p][:3, :3].T @ (W[n][:3, 3] - W[p][:3, 3]) for p, n in zip(par, names)]; loc = [W[p][:3, :3].T @ W[n][:3, :3] for p, n in zip(par, names[:3])]
        if f != 'Thumb':
            beta = bend_x(W, side, f); X, Y = W[names[0]][:3, 0], W[names[0]][:3, 1]
            Y = unit(Y - a * (Y @ a - mid - lean(f))); X = a * np.sign(X @ a); X = unit(X - Y * (X @ Y)); loc[0] = R0.T @ np.c_[X, Y, np.cross(X, Y)]
            loc = [loc[0] @ rot([1, 0, 0], curl * math.radians(FIST[0]) - beta[0])] + [rot([1, 0, 0], curl * math.radians(m)) for m in FIST[1:]]
        pose[f] = (tr, loc)
    F = {f: chain(R0, P0, pose[f][1], pose[f][0]) for f in FINGERS}; Lf = np.linalg.norm(np.diff(F['Index'][0], axis=0), axis=1).sum(); r = 0.155 * Lf
    # over the middle bones of index and middle finger, on their outer side
    palm = P0 + 0.6 * (np.mean([F[f][0][0] for f in FINGERS], 0) - P0)
    def over(f, t):
        P = F[f][0]; m = P[1] + (P[2] - P[1]) * t; n = F[f][1][1][:, 2]; n = n * np.sign(n @ (m - palm)); return m + n * 1.6 * r
    tr, loc = pose['Thumb']; T1, T2 = over('Index', 0.45), over('Middle', 0.5)
    def turned(x): v = x[:3]; w = np.linalg.norm(v); return [loc[0] @ (rot(v, w) if w > 1e-9 else np.eye(3)), loc[1] @ rot([1, 0, 0], x[3]), loc[2] @ rot([1, 0, 0], x[4])]
    def cost(x):
        P, _ = chain(R0, P0, turned(x), tr); c = ((P[3] - T2) @ (P[3] - T2) + 0.6 * (P[2] - T1) @ (P[2] - T1)) / Lf ** 2
        for f in FINGERS[:3]:
            Q = F[f][0]
            for i in (1, 2):
                for j in (0, 1, 2): c += 3 * max(0.0, 1.5 * r - segs(P[i], P[i + 1], Q[j], Q[j + 1])) ** 2 / Lf ** 2
        return c + 0.010 * (x[:3] @ x[:3]) + 0.006 * (x[3] ** 2 + x[4] ** 2)
    best = min((minimize(cost, x0, method='Powell', bounds=[(-1.3, 1.3)] * 3 + [(-1.1, 1.1)] * 2, options=dict(maxiter=60)) for x0 in (np.zeros(5), np.array([0, 0, 0, .5 * curl, .5 * curl]))), key=lambda o: o.fun)
    pose['Thumb'] = (tr, turned(best.x))
    for f in DIGITS:
        for i in (1, 2, 3): out[side + 'Hand' + f + str(i)] = mq(pose[f][1][i - 1])
    P = chain(R0, P0, pose['Thumb'][1], tr)[0]
    print('  %s thumb tip off by %.1f%% of a finger' % (side, 100 * np.linalg.norm(P[3] - T2) / Lf)); return out


def notes(path, ref):
    g, node, W = skel(path); r6 = lambda q: [round(float(x), 6) for x in q]
    print(os.path.basename(path))
    for side in ('Right', 'Left'):
        fist = fists(g, node, W, side)
        hx = g.nodes[node[side + 'Hand']].setdefault('extras', {}); hx['handRest'] = r6(ref[side + 'Hand'])
        for f in DIGITS:
            for i in (1, 2, 3):
                n = side + 'Hand' + f + str(i); ex = g.nodes[node[n]].setdefault('extras', {}); ex['fist'] = r6(fist[n])
                ex['clipRest'] = r6(ref[n])
                if f != 'Thumb': ex['flex'] = ref['flex'][n]
    open(path, 'wb').write(g.tobytes())


if __name__ == '__main__':
    ref = rests(REF)
    for p in sys.argv[1:]: notes(p, ref)
