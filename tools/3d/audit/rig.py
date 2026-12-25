# FK + linear-blend skinning of a game hero with a clip frame, exactly like three.js does it in the game
# (clip quaternions replace the bones' local rotations; Hips position = (0, p/1000*k, 0) with k = hipsY/anims.hips).
import sys, os, re, json, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glb import *

ROOT = __import__('os').path.normpath(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'..','..','..','models'))
san = lambda s: re.sub(r'[\[\]\.:\/ ]', '', s)


def qmat_v(q):
    q = np.asarray(q, float); q = q / np.linalg.norm(q)
    return qmat(q)


class Rig:
    def __init__(self, path):
        g = GLB(path); self.g = g; self.path = path
        J = g.joints(); self.J = J
        self.names = [san(g.nodes[j]['name']).replace('mixamorig', '') for j in J]
        self.idx = {n: k for k, n in enumerate(self.names)}
        self.node_of = {n: J[k] for k, n in enumerate(self.names)}
        jset = set(J)
        self.parent = {}
        for k, j in enumerate(J):
            p = g.par.get(j)
            self.parent[self.names[k]] = (san(g.nodes[p]['name']).replace('mixamorig', '') if p in jset else None)
        self.root_parent_world = {}
        for k, j in enumerate(J):
            p = g.par.get(j)
            if p is not None and p not in jset:
                self.root_parent_world[self.names[k]] = g.world(p)
        self.T = {n: np.array(g.nodes[self.node_of[n]].get('translation', [0, 0, 0]), float) for n in self.names}
        self.R = {n: np.array(g.nodes[self.node_of[n]].get('rotation', [0, 0, 0, 1]), float) for n in self.names}
        self.S = {n: np.array(g.nodes[self.node_of[n]].get('scale', [1, 1, 1]), float) for n in self.names}
        self.IBM = g.ibms()
        mi = g.mesh_node(); pr = g.js['meshes'][g.nodes[mi]['mesh']]['primitives'][0]; self.pr = pr
        self.P = g.acc(pr['attributes']['POSITION'])
        self.N = g.acc(pr['attributes']['NORMAL']) if 'NORMAL' in pr['attributes'] else None
        self.JI = g.acc_raw(pr['attributes']['JOINTS_0']).astype(int)
        self.WT = g.acc(pr['attributes']['WEIGHTS_0'])
        self.WT = self.WT / np.maximum(self.WT.sum(1, keepdims=True), 1e-9)
        self.F = g.acc_raw(pr['indices']).astype(int).reshape(-1, 3) if 'indices' in pr else np.arange(len(self.P)).reshape(-1, 3)
        self.UV = g.acc(pr['attributes']['TEXCOORD_0']) if 'TEXCOORD_0' in pr['attributes'] else None
        self.order = []
        seen = set()
        def visit(n):
            if n in seen: return
            p = self.parent[n]
            if p: visit(p)
            seen.add(n); self.order.append(n)
        for n in self.names: visit(n)
        self.hipsY = self.T['Hips'][1]
        self.rest_world = self.fk({})
        self.rest_verts = self.skin(self.rest_world)

    def fk(self, local_q, hips_pos=None):
        W = {}
        for n in self.order:
            M = np.eye(4)
            q = local_q.get(n, self.R[n])
            M[:3, :3] = qmat_v(q) @ np.diag(self.S[n])
            M[:3, 3] = self.T[n] if not (n == 'Hips' and hips_pos is not None) else hips_pos
            p = self.parent[n]
            if p: M = W[p] @ M
            elif n in self.root_parent_world: M = self.root_parent_world[n] @ M
            W[n] = M
        return W

    def skin(self, W, mask=None):
        Dj = np.array([W[n] @ self.IBM[k] for k, n in enumerate(self.names)])
        JI = self.JI if mask is None else self.JI[mask]; WT = self.WT if mask is None else self.WT[mask]; P = self.P if mask is None else self.P[mask]
        Ph = np.c_[P, np.ones(len(P))]
        out = np.zeros((len(P), 3))
        for k in range(4):
            out += WT[:, k:k + 1] * np.einsum('nab,nb->na', Dj[JI[:, k]], Ph)[:, :3]
        return out

    def pos(self, W, n):
        return W[n][:3, 3]

    def rot(self, W, n):
        return orthonorm(W[n][:3, :3])


def load_clips():
    out = {}
    for f in ['anims.json', 'anims_home.json']:
        d = json.load(open(os.path.join(ROOT, f)))
        for c in d['clips']:
            c['_file'] = f; c['_hips'] = d['hips']; out[c['n']] = c
    return out


def clip_frame(c, rig, t=None, i=None):
    """local quats (dict bone->xyzw) and hips position for frame index i (or time t, nearest-lower frame + slerp)."""
    N = c['N']; fps = c['fps']
    if i is None:
        x = min(max(t * fps, 0), N - 1); i0 = int(math.floor(x)); i1 = min(i0 + 1, N - 1); a = x - i0
    else:
        i0 = i1 = i; a = 0
    q = {}
    for b, v in c['q'].items():
        n = b.replace('mixamorig', '')
        A = np.array(v[i0 * 4:i0 * 4 + 4], float) / 1000; B = np.array(v[i1 * 4:i1 * 4 + 4], float) / 1000
        if np.dot(A, B) < 0: B = -B
        Q = A * (1 - a) + B * a  # nlerp (close enough to slerp at clip fps)
        q[n] = Q / np.linalg.norm(Q)
    hp = None
    if c.get('p'):
        k = rig.hipsY / c['_hips']
        y = (c['p'][i0] * (1 - a) + c['p'][i1] * a) / 1000 * k
        hp = np.array([0, y, 0.0])
    return q, hp
