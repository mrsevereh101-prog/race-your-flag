# Part F: face of warrior_hd. Locate geometric bumps (mean curvature + height above a smoothed surface), landmarks, skinning around the jaw.
import sys, os, json, math, io
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rig import *
from PIL import Image, ImageDraw

OUT = os.path.dirname(os.path.abspath(__file__))
rig = Rig(ROOT + '/warrior_hd.glb')
V0 = rig.rest_verts
F0 = rig.F
names = rig.names

# ---- weld seams (same position) so curvature is not broken by UV splits
key = np.round(V0 / 2e-5).astype(np.int64)
_, wid, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
inv = inv.ravel()
V = V0[wid]
F = inv[F0]
F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
nv = len(V)
print('verts', len(V0), 'welded', nv, 'tris', len(F))

# ---- head weight per welded vertex
hk = rig.idx['Head']; nk = rig.idx['Neck']
hw0 = (rig.WT * (rig.JI == hk)).sum(1); nw0 = (rig.WT * (rig.JI == nk)).sum(1)
hw = np.zeros(nv); nw = np.zeros(nv); cnt = np.zeros(nv)
np.add.at(hw, inv, hw0); np.add.at(nw, inv, nw0); np.add.at(cnt, inv, 1)
hw /= cnt; nw /= cnt

# ---- texture colour per vertex (for landmarks and the picture)
tex = Image.open(io.BytesIO(rig.g.image_bytes(0))).convert('RGB'); TW, TH = tex.size; T = np.asarray(tex)
uv = rig.UV
px = np.clip((uv[:, 0] % 1) * TW, 0, TW - 1).astype(int); py = np.clip((uv[:, 1] % 1) * TH, 0, TH - 1).astype(int)
col0 = T[py, px].astype(float)
col = np.zeros((nv, 3)); np.add.at(col, inv, col0); col /= cnt[:, None]

# ---- normals, cotan Laplacian, mean curvature
def vnormals(V, F):
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    n = np.zeros_like(V)
    for k in range(3): np.add.at(n, F[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

N = vnormals(V, F)
# region: head and upper neck, front half
REG = (V[:, 1] > 0.80) & (np.abs(V[:, 0]) < 0.08) & (V[:, 2] > -0.11)
Fr = F[REG[F].all(1)]

def cot_lap(V, F, nv):
    L = np.zeros((nv, 3)); A = np.zeros(nv)
    for i, j, k in [(0, 1, 2), (1, 2, 0), (2, 0, 1)]:
        a = V[F[:, i]]; b = V[F[:, j]]; c = V[F[:, k]]
        u = a - c; w = b - c
        cot = np.sum(u * w, 1) / np.maximum(np.linalg.norm(np.cross(u, w), axis=1), 1e-14)
        cot = np.clip(cot, -10, 10)
        d = (b - a) * cot[:, None] * 0.5
        np.add.at(L, F[:, i], d); np.add.at(L, F[:, j], -d)
    ar = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1) / 6
    for k in range(3): np.add.at(A, F[:, k], ar)
    return L, A

L, A = cot_lap(V, Fr, nv)
Hc = np.zeros(nv)
ok = A > 0
Hc[ok] = 0.5 * np.einsum('ij,ij->i', L[ok] / A[ok, None], N[ok])  # >0 convex (bump), <0 concave, units 1/m

# ---- height above a smoothed surface (lump height), umbrella smoothing on the region
nbr_sum = np.zeros((nv, 3)); deg = np.zeros(nv)
E = np.concatenate([Fr[:, [0, 1]], Fr[:, [1, 2]], Fr[:, [2, 0]]]); E = np.unique(np.sort(E, 1), axis=0)
boundary = np.zeros(nv, bool)
ec = {}
for a, b in np.concatenate([Fr[:, [0, 1]], Fr[:, [1, 2]], Fr[:, [2, 0]]]):
    k = (min(a, b), max(a, b)); ec[k] = ec.get(k, 0) + 1
for (a, b), c in ec.items():
    if c == 1: boundary[a] = boundary[b] = True

def smooth(V, iters, lam=0.5):
    S = V.copy()
    for _ in range(iters):
        acc = np.zeros_like(S); dg = np.zeros(nv)
        np.add.at(acc, E[:, 0], S[E[:, 1]]); np.add.at(acc, E[:, 1], S[E[:, 0]]); np.add.at(dg, E[:, 0], 1); np.add.at(dg, E[:, 1], 1)
        m = (dg > 0) & ~boundary
        S[m] = S[m] + lam * (acc[m] / dg[m, None] - S[m])
    return S

# Taubin (lambda/mu) to avoid shrinking, two scales: fine (~3 mm features) and coarse (~8 mm lumps)
def taubin(V, iters):
    S = V.copy()
    for _ in range(iters):
        S = smooth(S, 1, 0.5); S = smooth(S, 1, -0.53)
    return S

S_f = taubin(V, 15); S_c = taubin(V, 60)
lump_f = np.einsum('ij,ij->i', V - S_f, N) * 1000  # mm, + = sticks out
lump_c = np.einsum('ij,ij->i', V - S_c, N) * 1000

# ---- landmarks
face = REG & (hw > 0.5) & (V[:, 2] > -0.02)
fi = np.where(face)[0]
mid = face & (np.abs(V[:, 0]) < 0.006) & (V[:, 1] > 0.86) & (V[:, 1] < 0.93)
nose = np.where(mid)[0][np.argmax(V[mid, 2])]
lum = col.mean(1); sat = col.max(1) - col.min(1)
# eyes: bright, unsaturated texels on the face above the nose
eyes = face & (lum > 170) & (sat < 60) & (V[:, 1] > V[nose, 1]) & (V[:, 1] < V[nose, 1] + 0.04)
eyeL = eyes & (V[:, 0] > 0.004); eyeR = eyes & (V[:, 0] < -0.004)
EyeL = V[eyeL].mean(0) if eyeL.sum() else None; EyeR = V[eyeR].mean(0) if eyeR.sum() else None
# mouth: reddish band under the nose near the midline; lips = redder than the surrounding skin
red = col[:, 0] - 0.5 * (col[:, 1] + col[:, 2])
below = face & (V[:, 1] < V[nose, 1] - 0.004) & (V[:, 1] > V[nose, 1] - 0.045) & (np.abs(V[:, 0]) < 0.03)
skin_red = np.median(red[face])
lips = below & (red > skin_red + 15)
Mouth = V[lips].mean(0) if lips.sum() else V[nose] - np.array([0, 0.02, 0])
lip_x = (V[lips, 0].min(), V[lips, 0].max()) if lips.sum() else (None, None)
lip_y = (V[lips, 1].min(), V[lips, 1].max()) if lips.sum() else (None, None)
chin = face & (np.abs(V[:, 0]) < 0.01)
chinp = np.where(chin)[0][np.argmin(V[chin, 1])]

land = {'nose_tip': V[nose].round(4).tolist(), 'eye_left(+X)': None if EyeL is None else EyeL.round(4).tolist(), 'eye_right(-X)': None if EyeR is None else EyeR.round(4).tolist(),
        'eye_texel_counts': [int(eyeL.sum()), int(eyeR.sum())], 'mouth_centre': Mouth.round(4).tolist(), 'lips_x_range': [round(float(x), 4) for x in lip_x] if lip_x[0] is not None else None,
        'lips_y_range': [round(float(x), 4) for x in lip_y] if lip_y[0] is not None else None, 'lip_texels': int(lips.sum()), 'lowest_face_midline_point': V[chinp].round(4).tolist(),
        'Head_joint': rig.rest_world['Head'][:3, 3].round(4).tolist(), 'Neck_joint': rig.rest_world['Neck'][:3, 3].round(4).tolist()}
print(json.dumps(land))

# ---- outliers (clusters) around the mouth/jaw and over the whole face
def clusters(mask, score, radius=0.006, top=12, sign=1):
    idx = np.where(mask)[0]
    order = idx[np.argsort(-sign * score[idx])]
    picked = []
    for i in order:
        if sign * score[i] <= 0: break
        if all(np.linalg.norm(V[i] - V[j]) > radius for j in picked):
            picked.append(i)
        if len(picked) >= top: break
    out = []
    for i in picked:
        d = np.linalg.norm(V - V[i], axis=1)
        m = mask & (d < radius * 1.5) & (sign * score > 0.5 * sign * score[i])
        c = V[m].mean(0); r = float(np.percentile(np.linalg.norm(V[m] - c, axis=1), 90)) if m.sum() > 2 else 0.0
        out.append({'pos': c.round(4).tolist(), 'peak_vertex': V[i].round(4).tolist(), 'peak': round(float(score[i]), 2), 'radius_mm': round(r * 1000, 1), 'verts': int(m.sum()),
                    'rel_mouth_mm': ((c - Mouth) * 1000).round(1).tolist(), 'side': 'char-right(-X)' if c[0] < -0.002 else ('char-left(+X)' if c[0] > 0.002 else 'mid'),
                    'head_w': round(float(hw[i]), 2), 'neck_w': round(float(nw[i]), 2), 'H_curv_1pm': round(float(Hc[i]), 1), 'lump_f_mm': round(float(lump_f[i]), 2), 'lump_c_mm': round(float(lump_c[i]), 2)})
    return out

mouthzone = face & (np.linalg.norm((V - Mouth) * np.array([1, 1, 0.5]), axis=1) < 0.03)
jawzone = REG & (V[:, 1] < Mouth[1] + 0.005) & (V[:, 1] > Mouth[1] - 0.05) & (V[:, 2] > -0.03)
res = {'landmarks': land,
       'model_faces': '+Z (nose tip z=%.3f is the max z of the head; Head joint z=%.3f); character right = -X (LeftArm at +X)' % (V[nose, 2], rig.rest_world['Head'][2, 3]),
       'mouth_bumps_coarse(lump_c>0, ~8mm scale)': clusters(mouthzone, lump_c, 0.006, 10),
       'mouth_bumps_fine(lump_f>0, ~3mm scale)': clusters(mouthzone, lump_f, 0.004, 10),
       'mouth_dents_coarse': clusters(mouthzone, lump_c, 0.006, 6, sign=-1),
       'jaw_bumps_coarse': clusters(jawzone & ~mouthzone, lump_c, 0.008, 8),
       'face_bumps_coarse(top)': clusters(face, lump_c, 0.008, 12),
       'face_curvature_outliers(H>0)': clusters(face, Hc, 0.005, 10),
       }
# ---- left/right asymmetry: fit a symmetry plane first (x-offset c, yaw a about Y, roll r about Z), then mirror
fv = np.where(face)[0]
P = V[fv]
def Rm(a, r):
    ca, sa, cr, sr = np.cos(a), np.sin(a), np.cos(r), np.sin(r)
    Ry = np.array([[ca, 0, sa], [0, 1, 0], [-sa, 0, ca]]); Rz = np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])
    return Rz @ Ry
def mirror(X, c, a, r):
    R = Rm(a, r); Y = (X - np.array([c, 0, 0])) @ R  # into plane frame (R^T applied)
    Y[:, 0] *= -1
    return Y @ R.T + np.array([c, 0, 0])
rng = np.random.default_rng(1); sub = P[rng.choice(len(P), min(1500, len(P)), replace=False)]
def cost(c, a, r):
    M = mirror(sub, c, a, r); d = ((M[:, None, :] - sub[None, :, :]) ** 2).sum(-1).min(1)
    return float(np.median(np.sqrt(d)))
par = [0.0, 0.0, 0.0]; steps = [0.004, np.radians(6), np.radians(4)]
c0 = cost(*par)
for it in range(6):
    for k in range(3):
        best = (cost(*par), par[k])
        for v in np.linspace(par[k] - steps[k], par[k] + steps[k], 9):
            pp = list(par); pp[k] = v; cc = cost(*pp)
            if cc < best[0]: best = (cc, v)
        par[k] = best[1]
    steps = [s_ * 0.4 for s_ in steps]
res['symmetry_plane_fit'] = {'x_offset_mm': round(par[0] * 1000, 2), 'yaw_deg': round(float(np.degrees(par[1])), 2), 'roll_deg': round(float(np.degrees(par[2])), 2),
                             'median_mirror_gap_mm_before': round(c0 * 1000, 3), 'median_mirror_gap_mm_after': round(cost(*par) * 1000, 3)}
Pm = mirror(P, *par)
asym = np.zeros(len(fv))
for a in range(0, len(fv), 300):
    d = ((Pm[a:a + 300, None, :] - P[None, :, :]) ** 2).sum(-1)
    j = d.argmin(1)
    # distance of this vertex's mirror image from the nearest real vertex on the other side, signed along the normal
    asym[a:a + 300] = -np.einsum('ij,ij->i', P[j] - Pm[a:a + 300], N[fv[j]]) * 1000
AS = np.zeros(nv); AS[fv] = asym   # mm: how far this vertex sticks out compared with its mirror twin
res['mouth_asymmetry(vertex sticks out vs mirror twin, mm)'] = clusters(mouthzone, AS, 0.005, 8)
res['face_asymmetry_top'] = clusters(face, AS, 0.006, 8)

# ---- skinning around the jaw/mouth: Head vs Neck weights, and what the idle pose does to the face shape
res['weights'] = {'mouth_zone_verts': int(mouthzone.sum()), 'mouth_zone_head_weight_min': round(float(hw[mouthzone].min()), 3), 'mouth_zone_neck_weight_max': round(float(nw[mouthzone].max()), 3),
                  'jaw_zone_verts_with_neck_weight>0.1': int((jawzone & (nw > 0.1)).sum()), 'jaw_zone_verts': int(jawzone.sum()),
                  'lowest_y_with_head_weight>0.9': round(float(V[REG & (hw > 0.9)][:, 1].min()), 4)}
clips = load_clips()
dev_stats = {}
for cn, t in [('idle', 0.3), ('h_combo', 1.0), ('h_roar', 1.5)]:
    q, hp = clip_frame(clips[cn], rig, t=t); W = rig.fk(q, hp)
    Vp = rig.skin(W)
    Mh = W['Head'] @ np.linalg.inv(rig.rest_world['Head'])
    rigid = (np.c_[V0, np.ones(len(V0))] @ Mh.T)[:, :3]
    dv = np.linalg.norm(Vp - rigid, axis=1) * 1000
    dw = np.zeros(nv); np.add.at(dw, inv, dv); dw /= cnt
    dev_stats['%s@%.1f' % (cn, t)] = {'head_local_rot_from_rest_deg': round(qangle(q['Head']), 1), 'neck_local_rot_deg': round(qangle(q['Neck']), 1),
                                      'mouth_zone_nonrigid_mm_max': round(float(dw[mouthzone].max()), 2), 'mouth_zone_nonrigid_mm_mean': round(float(dw[mouthzone].mean()), 2),
                                      'jaw_zone_nonrigid_mm_max': round(float(dw[jawzone].max()), 2), 'jaw_zone_nonrigid_mm_p90': round(float(np.percentile(dw[jawzone], 90)), 2),
                                      'jaw_max_at': V[np.where(jawzone)[0][np.argmax(dw[jawzone])]].round(4).tolist()}
res['posed_face_nonrigid_deformation'] = dev_stats
json.dump(res, open(OUT + '/face.json', 'w'), indent=1)

# ---- picture: front orthographic, 4 panels (texture, coarse lump height, fine lump height, mean curvature) + markers
def draw_panel(values, title, mode, lo=None, hi=None, marks=(), size=640):
    m = REG & (V[:, 2] > -0.03) & (V[:, 1] > 0.83)
    Fm = F[m[F].all(1)]
    fnrm = np.cross(V[Fm[:, 1]] - V[Fm[:, 0]], V[Fm[:, 2]] - V[Fm[:, 0]])
    front = fnrm[:, 2] > 0
    Fm = Fm[front]; fnrm = fnrm[front]
    fnrm /= np.linalg.norm(fnrm, axis=1, keepdims=True)
    cx, cy = 0.0, V[nose, 1] - 0.005; half = 0.062; sc = size / (2 * half)
    img = Image.new('RGB', (size, size), (35, 35, 45)); dr = ImageDraw.Draw(img)
    order = np.argsort(V[Fm].mean(1)[:, 2])
    shade = 0.45 + 0.55 * np.clip(fnrm @ unitv(np.array([0.3, 0.4, 1.0])), 0, 1)
    for t in order:
        ids = Fm[t]
        if mode == 'tex':
            c = col[ids].mean(0) * (0.6 + 0.4 * shade[t])
        else:
            v = values[ids].mean()
            x = np.clip((v - lo) / (hi - lo), 0, 1) * 2 - 1  # -1..1
            if x >= 0: c = np.array([255, 255 * (1 - x), 255 * (1 - x)])
            else: c = np.array([255 * (1 + x), 255 * (1 + x), 255])
            c = c * (0.55 + 0.45 * shade[t])
        pts = [((V[i, 0] - cx) * sc + size / 2, size / 2 - (V[i, 1] - cy) * sc) for i in ids]
        dr.polygon(pts, fill=tuple(int(x) for x in c))
    for (p, lab, colr) in marks:
        X = (p[0] - cx) * sc + size / 2; Y = size / 2 - (p[1] - cy) * sc
        dr.ellipse([X - 6, Y - 6, X + 6, Y + 6], outline=colr, width=2); dr.text((X + 8, Y - 6), lab, fill=colr)
    dr.text((6, 6), title, fill=(255, 255, 0))
    dr.text((6, size - 18), "image left = character's RIGHT (-X)", fill=(200, 200, 200))
    return img

def unitv(v): return v / np.linalg.norm(v)

mb = res['mouth_bumps_coarse(lump_c>0, ~8mm scale)'][:5]
marks = [(b['pos'], 'B%d %.1fmm' % (k + 1, b['peak']), (0, 255, 0)) for k, b in enumerate(mb)]
lm = [(V[nose], 'nose', (255, 255, 0)), (Mouth, 'mouth', (255, 128, 0))]
if EyeL is not None: lm.append((EyeL, 'eyeL', (0, 255, 255)))
if EyeR is not None: lm.append((EyeR, 'eyeR', (0, 255, 255)))
p1 = draw_panel(None, 'texture (front, +Z)', 'tex', marks=lm + marks)
p2 = draw_panel(lump_c, 'height above smoothed surface ~8mm scale (red=+1.5mm, blue=-1.5mm)', 'v', -1.5, 1.5, marks)
p3 = draw_panel(lump_f, 'height above smoothed surface ~3mm scale (+-0.6mm)', 'v', -0.6, 0.6, marks)
p4 = draw_panel(Hc, 'mean curvature (red convex +150/m, blue concave)', 'v', -150, 150, marks)
p5 = draw_panel(AS, 'L/R asymmetry after symmetry-plane fit (+-2mm)', 'v', -2, 2, [(b['pos'], 'A%d %.1f' % (k + 1, b['peak']), (0, 255, 0)) for k, b in enumerate(res['mouth_asymmetry(vertex sticks out vs mirror twin, mm)'][:4])])
dvv = np.zeros(nv)
q, hp = clip_frame(clips['idle'], rig, t=0.3); W = rig.fk(q, hp); Vp = rig.skin(W); Mh = W['Head'] @ np.linalg.inv(rig.rest_world['Head'])
rigid = (np.c_[V0, np.ones(len(V0))] @ Mh.T)[:, :3]; dv = np.linalg.norm(Vp - rigid, axis=1) * 1000; np.add.at(dvv, inv, dv); dvv /= cnt
p6 = draw_panel(dvv, 'idle@0.3: skin pulled off the skull (non-rigid, white 0 .. red 20mm)', 'v', -20, 20)
sheet = Image.new('RGB', (640 * 3, 640 * 2))
for k, p in enumerate([p1, p2, p3, p4, p5, p6]): sheet.paste(p, ((k % 3) * 640, (k // 3) * 640))
sheet.save(OUT + '/face-curvature.png')
for k, v in res.items():
    print(k, json.dumps(v)[:1500])
