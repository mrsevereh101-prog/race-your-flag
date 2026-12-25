# Gives a hero model the game's cartoon look (build 16): a bigger head, bigger eyes, smooth painted colours, and
# soft shading stored per vertex (COLOR_0: red = how open the spot is to light, green = edge (>.5) or crease (<.5)).
# The game's heroLook() shader in index.html reads those numbers. Bones, weights and moves are not changed.
#
#   python3 stylize.py in.glb out.glb [--key kapwa_hd]      (needs: pip install bpy pillow opencv-python-headless scipy)
#
# Always run it on the ORIGINAL model (git history), never on one that was already stylized: a marker stops a second run.
import sys, io, math, os, argparse
import numpy as np
from PIL import Image
from kapwa_glb import GLB, qmat
sys.path.insert(0, os.path.dirname(__file__))

# how much bigger the head gets: realistic models need more, the ones that were already cartoon-like need less
HEAD = {'warrior_hd': 1.28, 'warrior': 1.28, 'continentchamp': 1.24, 'redblack': 1.24, 'stormking': 1.24, 'winddancer': 1.08}
HEAD_DEFAULT = 1.18
SPARK = {'warrior_hd', 'warrior'}                             # eyes painted without a light spot: add one
from eyes import EYES


def world(g):
    W = {}
    def go(i, M):
        n = g.nodes[i]
        if 'matrix' in n: L = np.array(n['matrix'], float).reshape(4, 4).T
        else:
            L = np.eye(4); L[:3, :3] = qmat(n.get('rotation', [0, 0, 0, 1])) * np.array(n.get('scale', [1, 1, 1]), float); L[:3, 3] = n.get('translation', [0, 0, 0])
        W[i] = M @ L
        for c in n.get('children', []): go(c, W[i])
    kids = set(g.par)
    for i in range(len(g.nodes)):
        if i not in kids: go(i, np.eye(4))
    return W


def load(path):
    g = GLB(open(path, 'rb').read()); p = g.js['meshes'][0]['primitives'][0]; A = p['attributes']
    raw = g.read(A['POSITION']); nor = g.read(A['NORMAL']); W = world(g); M = dict(g=g, A=A, raw=raw)
    M['idx'] = g.read(p['indices']).astype(int).reshape(-1, 3); M['uv'] = g.read(A['TEXCOORD_0'])[:, :2]
    if g.js.get('skins'):
        sk = g.js['skins'][0]; J = sk['joints']; ib = g.read(sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
        D = W[J[0]] @ ib[0]                                   # stored numbers -> real bind-pose place (packed models)
        names = [g.nodes[j]['name'].replace('mixamorig:', '').replace('mixamorig', '') for j in J]
        ji = g.read(A['JOINTS_0'], False).astype(int); jw = g.read(A['WEIGHTS_0']); jw = jw / np.maximum(jw.sum(1, keepdims=True), 1e-9)
        at = {n: W[j][:3, 3] for n, j in zip(names, J)}
        up = {'Head'} | {n for n in names if n.startswith('HeadTop') or n.startswith('Head_')}
        hid = [k for k, n in enumerate(names) if n in up]
        wh = (jw * np.isin(ji, hid)).sum(1); M['head'] = at['Head']; a = at['LeftArm'] - at['RightArm']
        M['yaw'] = math.atan2(a[2], a[0])                     # 0 when the model faces +z
        M['D'], M['ib'], M['names'], M['at'] = D, ib, names, at
    else:                                                     # Aria: no skeleton in the file, the game builds one (head joint at 0.795)
        D = np.eye(4); M['D'] = D; M['head'] = np.array([0, 0.795, 0.0]); M['yaw'] = 0.0
        x = np.clip((raw[:, 1] - 0.745) / 0.05, 0, 1); wh = x * x * (3 - 2 * x)
    M['wh'] = wh; M['pos'] = raw @ D[:3, :3].T + D[:3, 3]
    n = nor @ np.linalg.inv(D[:3, :3]); M['nor'] = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    ti = g.js['materials'][p.get('material', 0)]['pbrMetallicRoughness']['baseColorTexture']['index']; t = g.js['textures'][ti]
    M['img'] = t.get('extensions', {}).get('EXT_texture_webp', {}).get('source', t.get('source'))
    M['tex'] = Image.open(io.BytesIO(g.image_bytes(M['img']))).convert('RGB'); M['prim'] = p
    return M


def weld(P):
    _, inv = np.unique(np.round(P / 2e-5).astype(np.int64), axis=0, return_inverse=True); return inv.ravel()


def smooth_normals(P, F, inv):
    fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); N = np.zeros((inv.max() + 1, 3))
    for k in range(3): np.add.at(N, inv[F[:, k]], fn)
    return (N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12))[inv]


def warp(M, eyes, head):
    P = M['pos'].copy(); yaw = M['yaw']; c, s = math.cos(yaw), math.sin(yaw)
    R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])          # model -> face +z (x' = x cos + z sin)
    Q = P @ R.T; h = R @ M['head']
    if eyes:
        hx, x0, y0, k = eyes; r = x0 * 0.98                   # the two bulges just meet at the nose, so they never pull on each other
        for sg in (-1, 1):
            d = Q - np.array([hx + sg * x0, y0, 0]); q = np.hypot(d[:, 0], d[:, 1] * 1.15) / r
            front = np.clip((Q[:, 2] - h[2]) / 0.02, 0, 1) * (M['wh'] > 0.5)
            f = np.where(q < 1, (1 - q * q) ** 2, 0) * front * (k - 1)
            Q[:, 0] += d[:, 0] * f; Q[:, 1] += d[:, 1] * f * 1.12
    Q = Q + M['wh'][:, None] * (head - 1) * (Q - h)
    return Q @ R


def curvature(P, N, F, inv):
    """+ on outer edges, - in creases, from how the neighbours lie against the normal; softened a little."""
    n = inv.max() + 1; PW = np.zeros((n, 3)); PW[inv] = P; NW = np.zeros((n, 3)); NW[inv] = N
    E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); E = inv[E]; E = np.concatenate([E, E[:, ::-1]]); E = np.unique(E[E[:, 0] != E[:, 1]], axis=0)
    d = PW[E[:, 0]] - PW[E[:, 1]]; L = np.linalg.norm(d, axis=1); v = np.einsum('ij,ij->i', d, NW[E[:, 0]]) / np.maximum(L, 1e-9)
    cnt = np.bincount(E[:, 0], minlength=n).clip(1); C = np.bincount(E[:, 0], v, n) / cnt
    for _ in range(2 if n < 60000 else 6): C = 0.5 * C + 0.5 * np.bincount(E[:, 0], C[E[:, 1]], n) / cnt
    return C[inv]


def ao(P, F, inv, samples=96, dist=0.16):
    import bpy
    n = inv.max() + 1; V = np.zeros((n, 3)); V[inv] = P; T = inv[F]; T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    me = bpy.data.meshes.new('m'); me.from_pydata([(p[0], -p[2], p[1]) for p in V], [], T.tolist()); me.shade_smooth()
    ob = bpy.data.objects.new('m', me); sc.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    ca = me.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color = ca
    me.materials.append(bpy.data.materials.new('m')); sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = False
    w = bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = dist
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    a = np.zeros(len(me.vertices) * 4, np.float32); me.color_attributes['ao'].data.foreach_get('color', a); a = a.reshape(-1, 4)[:, 0]
    E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); E = np.concatenate([E, E[:, ::-1]]); cnt = np.bincount(E[:, 0], minlength=n).clip(1)
    for _ in range(1 if n < 60000 else 4): a = 0.5 * a + 0.5 * np.bincount(E[:, 0], a[E[:, 1]], n) / cnt
    return a[inv]


def paint(im, strength):
    """smooth, hand-painted colours: flattens blotches, keeps drawn edges, richer colour"""
    import cv2
    a = np.array(im)[:, :, ::-1].copy(); k = im.width / 1024
    for _ in range(strength): a = cv2.bilateralFilter(a, int(7 * k) | 1, 22, 4 * k)
    lab = cv2.cvtColor(a, cv2.COLOR_BGR2LAB).astype(np.float32); lab[:, :, 1:] = 128 + (lab[:, :, 1:] - 128) * 1.14
    a = cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)
    return Image.fromarray(a[:, :, ::-1])


def texels(M, tris, W, H, grow=.15):
    """for each triangle: which texture pixels it covers (x, y) and their place inside it (corner weights)"""
    for f in tris:
        uv = M['uv'][M['idx'][f]] * [W, H]; lo = np.floor(uv.min(0)).astype(int) - 1; hi = np.ceil(uv.max(0)).astype(int) + 2
        X, Y = np.meshgrid(np.arange(max(lo[0], 0), min(hi[0], W)), np.arange(max(lo[1], 0), min(hi[1], H)))
        A = np.array([uv[1] - uv[0], uv[2] - uv[0]]).T; det = A[0, 0] * A[1, 1] - A[0, 1] * A[1, 0]
        if not X.size or abs(det) < 1e-9: continue
        dx, dy = X.ravel() + .5 - uv[0, 0], Y.ravel() + .5 - uv[0, 1]; b0 = (A[1, 1] * dx - A[0, 1] * dy) / det; b1 = (A[0, 0] * dy - A[1, 0] * dx) / det
        w = np.stack([1 - b0 - b1, b0, b1], 1); ok = w.min(1) > -grow
        if ok.any(): yield f, X.ravel()[ok], Y.ravel()[ok], w[ok]


def even_skin(M, im, inv):
    """evens out the skin on the head: colour is averaged along the surface (not in the picture, where it is cut in pieces),
    and put back only where a pixel is close to that average, so eyes, brows, lips and hair stay as painted"""
    a = np.asarray(im, np.float32).copy(); H, W = a.shape[:2]; F = M['idx']; n = inv.max() + 1
    vc = a[np.clip((M['uv'][:, 1] * H).astype(int), 0, H - 1), np.clip((M['uv'][:, 0] * W).astype(int), 0, W - 1)]
    cnt = np.bincount(inv, minlength=n).clip(1); C = np.stack([np.bincount(inv, vc[:, k], n) / cnt for k in range(3)], 1)
    head = np.bincount(inv, M['wh'], n) / cnt > .3; warm = (C[:, 0] - C[:, 2] > 45) & (C.mean(1) > 70) & head
    skin = warm & (np.linalg.norm(C - np.median(C[warm], 0), axis=1) < 42)
    E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); E = inv[E]; E = np.concatenate([E, E[:, ::-1]]); E = E[skin[E[:, 0]] & skin[E[:, 1]]]; d = np.bincount(E[:, 0], minlength=n)
    S = C.copy()
    for _ in range(60): S = np.stack([(S[:, k] + np.bincount(E[:, 0], S[E[:, 1], k], n)) / (1 + d) for k in range(3)], 1)
    src = a.copy()
    for f, x, y, w in texels(M, np.where(skin[inv[F]].all(1))[0], W, H):
        t = w @ S[inv[F[f]]]; p = src[y, x]; k = np.clip((46 - np.linalg.norm(p - t, axis=1)) / 18, 0, 1) * .85; a[y, x] = p + (t - p) * k[:, None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def spark(M, im, eyes):
    """a white light spot and a warm lower glow painted into each iris, by where each texture pixel sits on the face"""
    a = np.asarray(im, np.float32).copy(); hx, x0, y0, _ = eyes; H, W = a.shape[:2]; c, s = math.cos(M['yaw']), math.sin(M['yaw'])
    Q = M['pos'] @ np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]).T; F = M['idx']; T = Q[F]; mid = T.mean(1); z0 = M['head'][2]
    near = (np.abs(np.abs(mid[:, 0] - hx) - x0) < .012) & (np.abs(mid[:, 1] - y0) < .010) & (T[:, :, 2].min(1) > z0 + .02) & (M['wh'][F].min(1) > .5)
    for f, x, y, w in texels(M, np.where(near)[0], W, H):
        p = w @ T[f]; side = np.sign(p[:, 0] - hx); dx = p[:, 0] - hx - side * x0; dy = p[:, 1] - y0
        px = M['clean'][y, x]; dark = np.clip((110 - px.mean(1)) / 50, 0, 1)
        g = np.clip(1 - np.hypot(dx / .0034, (dy + .0018) / .0022), 0, 1) * dark; v = px + (np.array([176, 98, 44]) - px) * (g * .5)[:, None]
        k = np.clip((1 - np.hypot(dx - .0010, dy - .0010) / .0014) * 2.5, 0, 1); v = v + (255 - v) * k[:, None]; a[y, x] = v
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def add_view(g, data, target=34962):
    while len(g.bin) % 4: g.bin.append(0)
    g.js['bufferViews'].append(dict(buffer=0, byteOffset=len(g.bin), byteLength=len(data), target=target)); g.bin += data
    g.js['buffers'][0]['byteLength'] = len(g.bin); return len(g.js['bufferViews']) - 1


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('dst'); ap.add_argument('--key'); o = ap.parse_args()
    key = o.key or os.path.basename(o.src).split('.')[0]; M = load(o.src); g = M['g']; A = M['A']
    assert not g.js['asset'].get('extras', {}).get('stylized'), 'already stylized: start from the original model'
    P = warp(M, EYES.get(key), HEAD.get(key, HEAD_DEFAULT)); F = M['idx']; inv = weld(M['pos'])
    n0, n1 = smooth_normals(M['pos'], F, inv), smooth_normals(P, F, inv)
    ch = np.linalg.norm(P - M['pos'], axis=1) > 1e-7                                    # normals: the model's own, turned by how the warp turned the surface
    N = M['nor'] + np.where(ch[:, None], n1 - n0, 0); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    AO = ao(P, F, inv); C = curvature(P, n1, F, inv); s = np.percentile(np.abs(C), 90); cv = np.clip(0.5 + 0.5 * C / (s * 1.6), 0, 1)
    D = M['D']; Di = np.linalg.inv(D); raw = P @ Di[:3, :3].T + Di[:3, 3]; nr = N @ D[:3, :3]; nr /= np.linalg.norm(nr, axis=1, keepdims=True)
    acc = g.js['accessors'][A['POSITION']]
    if acc['componentType'] == 5122:                                                    # packed numbers: make room for the bigger head
        k = max(1.0, np.abs(raw).max() * 1.0001); ib = M['ib'] @ np.diag([k, k, k, 1]); g.write(g.js['skins'][0]['inverseBindMatrices'], ib.transpose(0, 2, 1).reshape(-1, 16))
        g.write(A['POSITION'], raw / k * 32767); g.write(A['NORMAL'], nr * 32767)
    else: g.write(A['POSITION'], raw); g.write(A['NORMAL'], nr)
    im = paint(M['tex'], 5 if M['tex'].width > 1500 else 2)
    if M['tex'].width > 1500: im = even_skin(M, im, inv)
    if key in SPARK: M['clean'] = np.asarray(im, np.float32); im = spark(M, im, EYES[key])
    b = io.BytesIO(); im.save(b, 'WEBP', quality=90, method=6); g.set_image(M['img'], b.getvalue())
    col = np.stack([AO, cv, np.zeros_like(AO), np.ones_like(AO)], 1); data = np.clip(np.rint(col * 255), 0, 255).astype(np.uint8).tobytes()
    bv = add_view(g, data); g.js['accessors'].append(dict(bufferView=bv, componentType=5121, normalized=True, count=len(P), type='VEC4')); A['COLOR_0'] = len(g.js['accessors']) - 1
    g.js['asset'].setdefault('extras', {})['stylized'] = 1
    open(o.dst, 'wb').write(g.tobytes()); print(key, 'top', round(P[:, 1].max(), 3), 'ao', AO.min().round(2), AO.mean().round(2), 'yaw', round(math.degrees(M['yaw'])), os.path.getsize(o.src), '->', os.path.getsize(o.dst))


if __name__ == '__main__': main()
