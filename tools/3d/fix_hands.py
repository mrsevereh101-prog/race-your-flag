#!/usr/bin/env python3
"""Gives a hero's finger bones the notes the game needs to bend them properly (index.html, rigFixTracks).

    python3 tools/3d/fix_hands.py models/blake.glb [more.glb ...]        # rewrites the files; safe to run again

The shared moves store each finger bone's whole turn, made on Kapwa's skeleton (models/warrior.glb). Every other
hero's fingers rest at slightly different turns, so the same numbers bent them sideways, through each other and too
far. The notes on each finger bone (glTF extras -> bone.userData):
  clipRest  the rest turn the moves were made for (Kapwa's)
  flex      how far this joint may bend from this hero's own rest about its bend axis (+X), in radians
  fist      (knuckles only) the rest turn with the fan between the fingers taken out: a closing hand slides toward it,
            so the fingers of a fist lie side by side
With them the game bends every finger about its own knuckle, within the range of a real hand.
Mesh and weights are not changed. The detailed Kapwa has its own script, fix_kapwa_hd.py.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kapwa_glb import GLB, unit, mq
from stylize import world
from fix_kapwa_hd import DIGITS, FINGERS, FLEX_MIN, bend_x, hand_axes

REF = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'models', 'warrior.glb')
FLEX_MAX = (80.0, 92.0, 55.0)       # most a finger may bend in all at knuckle, middle and end joint (degrees)


def skel(path):
    """the file, its bones by name (node numbers) and their rest places in the world"""
    g = GLB(open(path, 'rb').read()); W = world(g)
    node = {g.nodes[j]['name'].replace('mixamorig:', '').replace('mixamorig', ''): j for j in g.js['skins'][0]['joints']}
    P = {}
    for n, j in node.items(): P[n] = W[j].copy(); P[n][:3, :3] /= np.linalg.norm(P[n][:3, :3], axis=0)
    return g, node, P


def rests(path):
    g, node, _ = skel(path); return {n: unit(g.nodes[j].get('rotation', [0, 0, 0, 1])) for n, j in node.items()}


def notes(path, ref):
    g, node, W = skel(path)
    for side in ('Right', 'Left'):
        curl = np.sign(np.mean([bend_x(W, side, f) for f in FINGERS]))      # which way a curl turns about +X
        a = hand_axes(W, side)[2]; H = W[side + 'Hand'][:3, :3]; mid = W[side + 'HandMiddle1'][:3, 1] @ a
        for f in DIGITS:
            beta = bend_x(W, side, f)
            for i in (1, 2, 3):
                n = side + 'Hand' + f + str(i); ex = {'clipRest': [round(float(x), 6) for x in ref[n]]}
                if f != 'Thumb':
                    lo, hi = math.radians(FLEX_MIN) - curl * beta[i - 1], math.radians(FLEX_MAX[i - 1]) - curl * beta[i - 1]
                    ex['flex'] = sorted([round(float(curl * lo), 4), round(float(curl * hi), 4)])
                    if i == 1:
                        X, Y = W[n][:3, 0], W[n][:3, 1]; Y = unit(Y - a * (Y @ a - mid)); X = a * np.sign(X @ a); X = unit(X - Y * (X @ Y))
                        ex['fist'] = [round(float(x), 6) for x in mq(H.T @ np.c_[X, Y, np.cross(X, Y)])]
                g.nodes[node[n]]['extras'] = ex
    open(path, 'wb').write(g.tobytes()); print(os.path.basename(path), 'finger notes written')


if __name__ == '__main__':
    ref = rests(REF)
    for p in sys.argv[1:]: notes(p, ref)
