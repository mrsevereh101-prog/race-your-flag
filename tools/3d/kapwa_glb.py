# Small numpy helpers for the Kapwa HD fix (fix_kapwa_hd.py): GLB read/write, quaternions,
# the skeleton's bind pose and bind-space vertices. No Blender, no scipy: numpy + Pillow only.
import json, struct, math, subprocess
import numpy as np

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
NORM = {5120: 127.0, 5121: 255.0, 5122: 32767.0, 5123: 65535.0}


def git_blob(repo, ref):
    """bytes of a file as stored in git: ref is a blob sha or 'commit:path'."""
    return subprocess.run(['git', '-C', repo, 'cat-file', 'blob', ref], check=True, capture_output=True).stdout


class GLB:
    """A GLB kept as JSON + one binary chunk. Accessor data can be read and written in place
    (same format, same size); images can be swapped (the binary chunk is then rebuilt)."""

    def __init__(self, data):
        magic, ver, length = struct.unpack('<4sII', data[:12])
        assert magic == b'glTF' and ver == 2
        off = 12; self.js = None; self.bin = None
        while off < length:
            clen, ctype = struct.unpack('<I4s', data[off:off + 8]); chunk = data[off + 8:off + 8 + clen]; off += 8 + clen
            if ctype == b'JSON': self.js = json.loads(chunk)
            elif ctype == b'BIN\x00': self.bin = bytearray(chunk)
        self.nodes = self.js['nodes']
        self.par = {}
        for i, n in enumerate(self.nodes):
            for c in n.get('children', []): self.par[c] = i
        self.byname = {n.get('name', ''): i for i, n in enumerate(self.nodes)}

    def _view(self, i):
        a = self.js['accessors'][i]
        dt = np.dtype(CT[a['componentType']]).newbyteorder('<'); n = NC[a['type']]
        bv = self.js['bufferViews'][a['bufferView']]
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        esz = dt.itemsize * n; stride = bv.get('byteStride', 0) or esz
        return a, dt, n, off, esz, stride

    def read(self, i, normalize=True):
        a, dt, n, off, esz, stride = self._view(i); cnt = a['count']
        raw = np.frombuffer(bytes(self.bin), dtype=np.uint8, count=stride * (cnt - 1) + esz, offset=off)
        arr = np.lib.stride_tricks.as_strided(raw, shape=(cnt, esz), strides=(stride, 1)).copy().view(dt).reshape(cnt, n)
        arr = arr.astype(np.float64)
        if normalize and a.get('normalized') and a['componentType'] in NORM:
            arr = arr / NORM[a['componentType']]
            if a['componentType'] in (5120, 5122): arr = np.maximum(arr, -1.0)
        return arr

    def write(self, i, arr):
        """write values (already in the stored integer/float units) back in place."""
        a, dt, n, off, esz, stride = self._view(i); cnt = a['count']
        arr = np.asarray(arr).reshape(cnt, n)
        if np.issubdtype(dt, np.integer):
            info = np.iinfo(dt); arr = np.clip(np.rint(arr), info.min, info.max)
        b = arr.astype(dt).tobytes()
        buf = np.frombuffer(self.bin, dtype=np.uint8)
        rows = np.frombuffer(b, dtype=np.uint8).reshape(cnt, esz)
        idx = off + np.arange(cnt)[:, None] * stride + np.arange(esz)[None, :]
        buf[idx] = rows
        if 'min' in a and 'max' in a and a['type'] != 'MAT4':
            vals = arr.astype(dt).astype(np.float64)
            a['min'] = [v.item() if hasattr(v, 'item') else v for v in (vals.min(0).astype(dt))]
            a['max'] = [v.item() if hasattr(v, 'item') else v for v in (vals.max(0).astype(dt))]

    def image_bytes(self, k):
        bv = self.js['bufferViews'][self.js['images'][k]['bufferView']]
        o = bv.get('byteOffset', 0); return bytes(self.bin[o:o + bv['byteLength']])

    def set_image(self, k, data):
        """replace an image's bytes and rebuild the binary chunk (every buffer view keeps 4-byte alignment)."""
        vi = self.js['images'][k]['bufferView']; views = self.js['bufferViews']
        blobs = []
        for j, bv in enumerate(views):
            o = bv.get('byteOffset', 0)
            blobs.append(bytes(data) if j == vi else bytes(self.bin[o:o + bv['byteLength']]))
        order = sorted(range(len(views)), key=lambda j: views[j].get('byteOffset', 0))
        out = bytearray()
        for j in order:
            while len(out) % 4: out.append(0)
            views[j]['byteOffset'] = len(out); views[j]['byteLength'] = len(blobs[j]); out += blobs[j]
        while len(out) % 4: out.append(0)
        self.bin = out; self.js['buffers'][0]['byteLength'] = len(out)

    def tobytes(self):
        j = json.dumps(self.js, separators=(',', ':')).encode()
        j += b' ' * ((4 - len(j) % 4) % 4)
        b = bytes(self.bin); b += b'\0' * ((4 - len(b) % 4) % 4)
        total = 12 + 8 + len(j) + 8 + len(b)
        return struct.pack('<4sII', b'glTF', 2, total) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(b), b'BIN\x00') + b


# ---------------- quaternions (x, y, z, w), Hamilton product like three.js ----------------
def qmat(q):
    x, y, z, w = np.asarray(q, float) / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def mq(m):
    m = np.asarray(m, float); t = m[0, 0] + m[1, 1] + m[2, 2]
    if t > 0:
        s = math.sqrt(t + 1) * 2; q = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, 0.25 * s]
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = math.sqrt(1 + m[0, 0] - m[1, 1] - m[2, 2]) * 2; q = [0.25 * s, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s, (m[2, 1] - m[1, 2]) / s]
    elif m[1, 1] > m[2, 2]:
        s = math.sqrt(1 + m[1, 1] - m[0, 0] - m[2, 2]) * 2; q = [(m[0, 1] + m[1, 0]) / s, 0.25 * s, (m[1, 2] + m[2, 1]) / s, (m[0, 2] - m[2, 0]) / s]
    else:
        s = math.sqrt(1 + m[2, 2] - m[0, 0] - m[1, 1]) * 2; q = [(m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, 0.25 * s, (m[1, 0] - m[0, 1]) / s]
    q = np.array(q); q /= np.linalg.norm(q)
    return -q if q[3] < 0 else q


def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz])


def qinv(q):
    return np.array([-q[0], -q[1], -q[2], q[3]]) / np.dot(q, q)


def arc(u, v):
    """shortest-arc quaternion turning direction u onto direction v."""
    u = np.asarray(u, float) / np.linalg.norm(u); v = np.asarray(v, float) / np.linalg.norm(v)
    d = float(np.dot(u, v))
    if d < -0.999999:
        ax = np.cross([1, 0, 0], u)
        if np.linalg.norm(ax) < 1e-6: ax = np.cross([0, 1, 0], u)
        ax /= np.linalg.norm(ax); return np.array([ax[0], ax[1], ax[2], 0.0])
    c = np.cross(u, v); q = np.array([c[0], c[1], c[2], 1 + d]); return q / np.linalg.norm(q)


def qangle(q):
    q = np.asarray(q, float) / np.linalg.norm(q); return math.degrees(2 * math.acos(min(1.0, abs(q[3]))))


def unit(v):
    v = np.asarray(v, float); n = np.linalg.norm(v); return v / n if n > 1e-12 else v


def orthonorm(M3):
    U, S, Vt = np.linalg.svd(M3); R = U @ Vt
    if np.linalg.det(R) < 0: U[:, -1] *= -1; R = U @ Vt
    return R


class Skel:
    """Joints of the first skin: names (without 'mixamorig:'), local TRS, parents, bind world matrices, IBMs."""

    def __init__(self, g):
        self.g = g; sk = g.js['skins'][0]; self.J = sk['joints']; self.ibm_acc = sk['inverseBindMatrices']
        self.names = [g.nodes[j]['name'].replace('mixamorig:', '') for j in self.J]
        self.idx = {n: k for k, n in enumerate(self.names)}
        self.node = {n: self.J[k] for k, n in enumerate(self.names)}
        js = set(self.J)
        self.parent = {}
        for k, j in enumerate(self.J):
            p = g.par.get(j); self.parent[self.names[k]] = g.nodes[p]['name'].replace('mixamorig:', '') if p in js else None
        self.T = {n: np.array(g.nodes[self.node[n]].get('translation', [0, 0, 0]), float) for n in self.names}
        self.R = {n: np.array(g.nodes[self.node[n]].get('rotation', [0, 0, 0, 1]), float) for n in self.names}
        for n in self.names: assert g.nodes[self.node[n]].get('scale', [1, 1, 1]) == [1, 1, 1] or np.allclose(g.nodes[self.node[n]].get('scale'), 1)
        self.children = {n: [c for c in self.names if self.parent[c] == n] for n in self.names}
        self.order = []; seen = set()
        def visit(n):
            if n in seen: return
            if self.parent[n]: visit(self.parent[n])
            seen.add(n); self.order.append(n)
        for n in self.names: visit(n)
        a = g.read(self.ibm_acc); self.IBM = np.array([m.reshape(4, 4).T for m in a])

    def world(self, T=None, R=None):
        T = T or self.T; R = R or self.R; W = {}
        for n in self.order:
            M = np.eye(4); M[:3, :3] = qmat(R[n]); M[:3, 3] = T[n]
            p = self.parent[n]; W[n] = W[p] @ M if p else M
        return W

    def write_back(self, T, R, D):
        """store new local TRS in the nodes and IBM = (bind world)^-1 * D, so the bind pose stays exactly as before."""
        W = self.world(T, R)
        for n in self.names:
            nd = self.g.nodes[self.node[n]]
            nd['translation'] = [float(x) for x in T[n]]
            if 'rotation' in nd or not np.allclose(R[n], [0, 0, 0, 1]): nd['rotation'] = [float(x) for x in unit(R[n])]
        ibm = np.array([(np.linalg.inv(W[n]) @ D).T.reshape(16) for n in self.names])
        self.g.write(self.ibm_acc, ibm)
        return W
