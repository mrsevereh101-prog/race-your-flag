# Minimal, vectorised glTF/GLB reader for the hero audit (numpy only).
import json, struct, os, math, io
import numpy as np

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
NORM = {5120: 127.0, 5121: 255.0, 5122: 32767.0, 5123: 65535.0}


class GLB:
    def __init__(self, path):
        self.path = path
        b = open(path, 'rb').read()
        magic, ver, length = struct.unpack('<4sII', b[:12])
        off = 12
        self.js = None
        self.bin = None
        while off < length:
            clen, ctype = struct.unpack('<I4s', b[off:off + 8])
            data = b[off + 8:off + 8 + clen]
            off += 8 + clen
            if ctype == b'JSON':
                self.js = json.loads(data)
            elif ctype == b'BIN\x00':
                self.bin = data
        self.nodes = self.js['nodes']
        self.par = {}
        for i, n in enumerate(self.nodes):
            for c in n.get('children', []):
                self.par[c] = i
        self.byname = {n.get('name', ''): i for i, n in enumerate(self.nodes)}
        self._W = {}

    # ---------- accessors ----------
    def acc(self, i, normalize=True):
        a = self.js['accessors'][i]
        dt = np.dtype(CT[a['componentType']]).newbyteorder('<')
        n = NC[a['type']]
        cnt = a['count']
        if 'bufferView' not in a:
            return np.zeros((cnt, n))
        bv = self.js['bufferViews'][a['bufferView']]
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        esz = dt.itemsize * n
        stride = bv.get('byteStride', 0) or esz
        if stride == esz:
            arr = np.frombuffer(self.bin, dtype=dt, count=cnt * n, offset=off).reshape(cnt, n)
        else:
            raw = np.frombuffer(self.bin, dtype=np.uint8, count=stride * (cnt - 1) + esz, offset=off)
            arr = np.lib.stride_tricks.as_strided(raw, shape=(cnt, esz), strides=(stride, 1)).copy()
            arr = arr.view(dt).reshape(cnt, n)
        arr = arr.astype(np.float64)
        if normalize and a.get('normalized') and a['componentType'] in NORM:
            arr = arr / NORM[a['componentType']]
            if a['componentType'] in (5120, 5122):
                arr = np.maximum(arr, -1.0)
        return arr

    def acc_raw(self, i):
        return self.acc(i, normalize=False)

    # ---------- nodes ----------
    def local(self, i):
        n = self.nodes[i]
        if 'matrix' in n:
            return np.array(n['matrix'], dtype=float).reshape(4, 4).T
        M = np.eye(4)
        t = n.get('translation', [0, 0, 0]); r = n.get('rotation', [0, 0, 0, 1]); s = n.get('scale', [1, 1, 1])
        M[:3, :3] = qmat(r) @ np.diag(s)
        M[:3, 3] = t
        return M

    def world(self, i):
        if i in self._W:
            return self._W[i]
        M = self.local(i)
        if i in self.par:
            M = self.world(self.par[i]) @ M
        self._W[i] = M
        return M

    def skin(self):
        sks = self.js.get('skins', [])
        return sks[0] if sks else None

    def joints(self):
        sk = self.skin()
        return sk['joints'] if sk else []

    def ibms(self):
        sk = self.skin()
        if not sk or 'inverseBindMatrices' not in sk:
            return None
        a = self.acc(sk['inverseBindMatrices'])
        return np.array([m.reshape(4, 4).T for m in a])

    def mesh_node(self):
        for i, n in enumerate(self.nodes):
            if 'mesh' in n:
                return i
        return None

    def images(self):
        out = []
        for im in self.js.get('images', []):
            bv = self.js['bufferViews'][im['bufferView']]
            data = self.bin[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
            w = h = None
            try:
                from PIL import Image
                I = Image.open(io.BytesIO(data)); w, h = I.size; mode = I.mode
            except Exception as e:
                mode = 'err:' + str(e)[:40]
            out.append({'mime': im.get('mimeType'), 'bytes': bv['byteLength'], 'w': w, 'h': h, 'mode': mode, 'name': im.get('name')})
        return out

    def image_bytes(self, k):
        im = self.js['images'][k]
        bv = self.js['bufferViews'][im['bufferView']]
        return self.bin[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]


def qmat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def mq(m):
    t = m[0, 0] + m[1, 1] + m[2, 2]
    if t > 0:
        s = math.sqrt(t + 1) * 2; w = 0.25 * s; x = (m[2, 1] - m[1, 2]) / s; y = (m[0, 2] - m[2, 0]) / s; z = (m[1, 0] - m[0, 1]) / s
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = math.sqrt(1 + m[0, 0] - m[1, 1] - m[2, 2]) * 2; w = (m[2, 1] - m[1, 2]) / s; x = 0.25 * s; y = (m[0, 1] + m[1, 0]) / s; z = (m[0, 2] + m[2, 0]) / s
    elif m[1, 1] > m[2, 2]:
        s = math.sqrt(1 + m[1, 1] - m[0, 0] - m[2, 2]) * 2; w = (m[0, 2] - m[2, 0]) / s; x = (m[0, 1] + m[1, 0]) / s; y = 0.25 * s; z = (m[1, 2] + m[2, 1]) / s
    else:
        s = math.sqrt(1 + m[2, 2] - m[0, 0] - m[1, 1]) * 2; w = (m[1, 0] - m[0, 1]) / s; x = (m[0, 2] + m[2, 0]) / s; y = (m[1, 2] + m[2, 1]) / s; z = 0.25 * s
    q = np.array([x, y, z, w]); q /= np.linalg.norm(q)
    if q[3] < 0: q = -q
    return q


def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw * bx + ax * bw + ay * bz - az * by,
                     aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw,
                     aw * bw - ax * bx - ay * by - az * bz])


def qinv(q):
    return np.array([-q[0], -q[1], -q[2], q[3]]) / np.dot(q, q)


def qang(a, b):
    a = np.asarray(a) / np.linalg.norm(a); b = np.asarray(b) / np.linalg.norm(b)
    d = min(1.0, abs(float(np.dot(a, b))))
    return math.degrees(2 * math.acos(d))


def qangle(q):
    q = np.asarray(q) / np.linalg.norm(q)
    return math.degrees(2 * math.acos(min(1.0, abs(q[3]))))


def qaxis(q):
    q = np.asarray(q) / np.linalg.norm(q)
    if q[3] < 0: q = -q
    s = math.sqrt(max(0, 1 - q[3] * q[3]))
    return (q[:3] / s) if s > 1e-8 else np.array([0, 0, 0.0])


def orthonorm(M3):
    U, S, Vt = np.linalg.svd(M3)
    R = U @ Vt
    if np.linalg.det(R) < 0:
        U[:, -1] *= -1; R = U @ Vt
    return R


def ang(a, b):
    a = np.asarray(a, float); b = np.asarray(b, float)
    na = np.linalg.norm(a); nb = np.linalg.norm(b)
    if na < 1e-12 or nb < 1e-12: return float('nan')
    return math.degrees(math.acos(max(-1, min(1, float(np.dot(a, b) / na / nb)))))
