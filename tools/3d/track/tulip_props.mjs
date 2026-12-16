// Low-poly prop library for the "Tulip Dykes" track (see build_tulips.mjs).
// Every prop is a flat-shaded triangle soup with per-vertex colours, built in metres,
// standing on y=0, front facing +Z. Colours are given as the colour you want to SEE in
// the game and are turned into albedo here (the game's sun + sky light up-facing
// surfaces about 1.22x, see LIGHT).

export const LIGHT = 1.22;
export const MAX_ALBEDO = 0.65;

// display hex -> albedo [r,g,b]
export function A(hex, k = 1) {
  const n = typeof hex === 'number' ? hex : parseInt(hex.replace('#', ''), 16);
  const f = c => Math.min(MAX_ALBEDO, (c / 255) * k / LIGHT);
  return [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)];
}

// ---------- small vector / matrix helpers ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// 3x4 matrix: rotate Z, then X, then Y, scale first, then translate
export function M(tx = 0, ty = 0, tz = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const cz = Math.cos(rz), sz_ = Math.sin(rz), cx = Math.cos(rx), sx_ = Math.sin(rx), cy = Math.cos(ry), sy_ = Math.sin(ry);
  // R = Ry * Rx * Rz
  const Rz = [[cz, -sz_, 0], [sz_, cz, 0], [0, 0, 1]];
  const Rx = [[1, 0, 0], [0, cx, -sx_], [0, sx_, cx]];
  const Ry = [[cy, 0, sy_], [0, 1, 0], [-sy_, 0, cy]];
  const mul = (P, Q) => P.map((r, i) => [0, 1, 2].map(j => r[0] * Q[0][j] + r[1] * Q[1][j] + r[2] * Q[2][j]));
  const R = mul(Ry, mul(Rx, Rz));
  return { R, S: [sx, sy, sz], T: [tx, ty, tz] };
}
function applyP(m, p) {
  const q = [p[0] * m.S[0], p[1] * m.S[1], p[2] * m.S[2]];
  return [0, 1, 2].map(i => m.R[i][0] * q[0] + m.R[i][1] * q[1] + m.R[i][2] * q[2] + m.T[i]);
}
function applyN(m, n) {
  const q = [n[0] / m.S[0], n[1] / m.S[1], n[2] / m.S[2]];
  const r = [0, 1, 2].map(i => m.R[i][0] * q[0] + m.R[i][1] * q[1] + m.R[i][2] * q[2]);
  const l = Math.hypot(r[0], r[1], r[2]) || 1;
  return [r[0] / l, r[1] / l, r[2] / l];
}

// ---------- geometry builder ----------
export class Geo {
  constructor() { this.P = []; this.N = []; this.C = []; }
  get count() { return this.P.length / 3; }
  tri(a, b, c, col) {
    const n = cross(sub(b, a), sub(c, a)); const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-12) return this;
    for (const p of [a, b, c]) { this.P.push(p[0], p[1], p[2]); this.N.push(n[0] / l, n[1] / l, n[2] / l); this.C.push(col[0], col[1], col[2]); }
    return this;
  }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); return this; }
  add(g, m) {
    for (let i = 0; i < g.count; i++) {
      const p = applyP(m, [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]]);
      const n = applyN(m, [g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]]);
      this.P.push(...p); this.N.push(...n); this.C.push(g.C[i * 3], g.C[i * 3 + 1], g.C[i * 3 + 2]);
    }
    return this;
  }
  // axis-aligned box centred on (cx,cz), from y0 to y1; col may be {top,side,bottom,front}
  box(cx, y0, cz, sx, sy, sz, col, opt = {}) {
    const g = new Geo();
    const x0 = -sx / 2, x1 = sx / 2, z0 = -sz / 2, z1 = sz / 2, Y0 = 0, Y1 = sy;
    const c = k => (Array.isArray(col) ? col : (col[k] || col.side));
    if (!opt.noTop) g.quad([x0, Y1, z1], [x1, Y1, z1], [x1, Y1, z0], [x0, Y1, z0], c('top'));
    if (opt.bottom) g.quad([x0, Y0, z0], [x1, Y0, z0], [x1, Y0, z1], [x0, Y0, z1], c('bottom'));
    g.quad([x1, Y0, z1], [x1, Y0, z0], [x1, Y1, z0], [x1, Y1, z1], c('side'));
    g.quad([x0, Y0, z0], [x0, Y0, z1], [x0, Y1, z1], [x0, Y1, z0], c('side'));
    if (!opt.noFront) g.quad([x0, Y0, z1], [x1, Y0, z1], [x1, Y1, z1], [x0, Y1, z1], c('front'));
    if (!opt.noBack) g.quad([x1, Y0, z0], [x0, Y0, z0], [x0, Y1, z0], [x1, Y1, z0], c('side'));
    return this.add(g, M(cx, y0, cz, opt.ry || 0, opt.rx || 0, opt.rz || 0));
  }
  // box between two points (a thin beam), square section w x h
  beam(a, b, w, h, col) {
    const d = sub(b, a), len = Math.hypot(d[0], d[1], d[2]);
    const ry = Math.atan2(d[0], d[2]), rx = -Math.asin(d[1] / len);
    const g = new Geo().box(0, -h / 2, 0, w, h, len, col);
    return this.add(g, M((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, ry, rx, 0));
  }
  // gable roof: walls footprint sx x sz, eaves at y0, ridge (along z) at y1, overhang o
  gable(cx, y0, cz, sx, sz, h, roofCol, endCol, o = 0.3, ry = 0) {
    const g = new Geo();
    const x0 = -sx / 2 - o, x1 = sx / 2 + o, z0 = -sz / 2 - o, z1 = sz / 2 + o, Y0 = -o * h / (sx / 2), Y1 = h;
    const w0 = -sx / 2, w1 = sx / 2, zz0 = -sz / 2, zz1 = sz / 2;
    g.quad([x0, Y0, z1], [0, Y1, z1], [0, Y1, z0], [x0, Y0, z0], roofCol);
    g.quad([x1, Y0, z0], [0, Y1, z0], [0, Y1, z1], [x1, Y0, z1], roofCol);
    // underside of the overhang (dark) so the roof is not paper thin from below
    const under = roofCol.map(v => v * 0.55);
    g.quad([x0, Y0, z0], [0, Y1 - 0.15, z0], [0, Y1 - 0.15, z1], [x0, Y0, z1], under);
    g.quad([x1, Y0, z1], [0, Y1 - 0.15, z1], [0, Y1 - 0.15, z0], [x1, Y0, z0], under);
    // gable ends sit on the wall line
    g.tri([w0, 0, zz1], [w1, 0, zz1], [0, Y1 - 0.12, zz1], endCol);
    g.tri([w1, 0, zz0], [w0, 0, zz0], [0, Y1 - 0.12, zz0], endCol);
    return this.add(g, M(cx, y0, cz, ry));
  }
  // n-gon frustum around the Y axis
  cyl(cx, y0, cz, r0, r1, h, n, col, opt = {}) {
    const g = new Geo(); const a0 = opt.a0 || 0;
    const p = (r, y, i) => { const a = a0 + i / n * Math.PI * 2; return [r * Math.cos(a), y, r * Math.sin(a)]; };
    const top = opt.topCol || col;
    for (let i = 0; i < n; i++) {
      if (r1 <= 1e-6) g.tri(p(r0, 0, i + 1), p(r0, 0, i), [0, h, 0], col);
      else g.quad(p(r0, 0, i + 1), p(r0, 0, i), p(r1, h, i), p(r1, h, i + 1), col);
      if (r1 > 1e-6 && !opt.open) g.tri([0, h, 0], p(r1, h, i + 1), p(r1, h, i), top);
      if (opt.bottom) g.tri([0, 0, 0], p(r0, 0, i), p(r0, 0, i + 1), col);
    }
    return this.add(g, M(cx, y0, cz, opt.ry || 0, opt.rx || 0, opt.rz || 0));
  }
  // low-poly blob (icosahedron), radii rx, ry, rz
  blob(cx, cy, cz, rx, ry, rz, col, rot = 0) {
    const t = (1 + Math.sqrt(5)) / 2;
    const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
      .map(v => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; });
    const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const g = new Geo();
    F.forEach(f => { const shade = 0.92 + 0.08 * ((f[0] * 7 + f[1] * 3) % 5) / 4; g.tri(V[f[0]], V[f[1]], V[f[2]], col.map(c => c * shade)); });
    return this.add(g, M(cx, cy, cz, rot, 0, 0, rx, ry, rz));
  }
  // octahedron (cheap flower head)
  octa(cx, cy, cz, r, col) {
    const V = [[r, 0, 0], [-r, 0, 0], [0, r, 0], [0, -r, 0], [0, 0, r], [0, 0, -r]].map(v => [v[0] + cx, v[1] + cy, v[2] + cz]);
    [[2, 4, 0], [2, 0, 5], [2, 5, 1], [2, 1, 4], [3, 0, 4], [3, 5, 0], [3, 1, 5], [3, 4, 1]].forEach(f => this.tri(V[f[0]], V[f[1]], V[f[2]], col));
    return this;
  }
}

// ---------- palette (display colours) ----------
const WHITE = A('#ece8e0'), WHITE2 = A('#dcd6cc'), DARK = A('#2c3038'), GLASS = A('#34465a');
const BRICK = A('#a04a36'), BRICK2 = A('#7a3a30'), ROOF = A('#4a4c56'), ROOF_RED = A('#b85a3e');
const THATCH = A('#7a7058'), GREEN_DOOR = A('#2f6a48'), WOOD = A('#6a4a32');
const LEAF = A('#3f7f38'), LEAF2 = A('#5a9a44'), LEAF3 = A('#86a86a'), TRUNK = A('#5a4434');
export const TULIP = { red: A('#d8283a'), pink: A('#e8467c'), yellow: A('#f0b42a'), orange: A('#f07a2a'), white: A('#ece6e0'), purple: A('#8a3a9a'), magenta: A('#c83a8a') };

function windows(g, list) { // [x,y,z,w,h,ry]
  for (const [x, y, z, w, h, ry] of list) {
    const m = M(x, y, z, ry || 0);
    const f = new Geo().box(0, 0, 0, w + 0.2, h + 0.2, 0.08, WHITE).box(0, 0.1, 0.03, w, h, 0.08, GLASS);
    g.add(f, m);
  }
}

// ---------- props ----------
export const PROPS = {};

PROPS.windmill = () => { // smock mill, thatched body, white stage
  const g = new Geo(), n = 8, a0 = Math.PI / 8;
  g.cyl(0, 0, 0, 3.7, 3.5, 2.6, n, BRICK, { a0 });
  g.cyl(0, 2.6, 0, 3.4, 1.9, 10.6, n, THATCH, { a0, open: true });
  // stage (gallery) ring with struts and rail
  g.cyl(0, 5.0, 0, 5.4, 5.4, 0.22, n, WHITE2, { a0, bottom: true });
  for (let i = 0; i < n; i++) {
    const a = a0 + i / n * Math.PI * 2, b = a0 + (i + 1) / n * Math.PI * 2;
    g.beam([Math.cos(a) * 5.2, 5.3, Math.sin(a) * 5.2], [Math.cos(b) * 5.2, 5.3 + 0.0, Math.sin(b) * 5.2], 0.08, 0.08, WOOD);
    g.beam([Math.cos(a) * 5.2, 6.1, Math.sin(a) * 5.2], [Math.cos(b) * 5.2, 6.1, Math.sin(b) * 5.2], 0.1, 0.1, WHITE);
    g.beam([Math.cos(a) * 5.2, 5.0, Math.sin(a) * 5.2], [Math.cos(a) * 3.3, 3.2, Math.sin(a) * 3.3], 0.14, 0.14, WOOD);
  }
  // cap: boat shaped, dark
  const cap = new Geo();
  const sec = [[-2.2, 0], [-2.1, 0.9], [-1.5, 1.8], [-0.6, 2.4], [0.6, 2.4], [1.5, 1.8], [2.1, 0.9], [2.2, 0]];
  const z0 = -2.6, z1 = 2.6, CAPC = A('#3a4452');
  for (let i = 0; i < sec.length - 1; i++) {
    const [xa, ya] = sec[i], [xb, yb] = sec[i + 1];
    cap.quad([xa, ya, z1], [xb, yb, z1], [xb, yb, z0], [xa, ya, z0], CAPC);
  }
  for (let i = 1; i < sec.length - 1; i++) {
    cap.tri([0, 0, z1], [sec[i][0], sec[i][1], z1], [sec[i + 1][0], sec[i + 1][1], z1], WHITE2);
    cap.tri([0, 0, z0], [sec[i + 1][0], sec[i + 1][1], z0], [sec[i][0], sec[i][1], z0], CAPC);
  }
  g.add(cap, M(0, 13.1, 0.2));
  g.beam([0, 14.2, 1.6], [0, 14.2, 3.0], 0.5, 0.5, WOOD); // wind shaft
  // tail pole down to the stage
  g.beam([0, 13.4, -2.4], [0, 5.6, -6.2], 0.3, 0.3, WOOD);
  g.beam([0, 5.6, -6.2], [0, 5.3, -6.0], 0.6, 0.6, WOOD);
  // door + windows on the body
  g.add(new Geo().box(0, 0, 0, 1.3, 2.1, 0.2, GREEN_DOOR), M(0, 0, 3.55));
  windows(g, [[0, 8.0, 2.5, 0.6, 0.8, 0], [1.85, 7.0, 1.85, 0.55, 0.75, Math.PI / 4], [-1.85, 7.0, 1.85, 0.55, 0.75, -Math.PI / 4]]);
  return g;
};
PROPS.windmill_dark = () => { // tarred body variant
  const g = PROPS.windmill(); const T = A('#7a7058'), D = A('#30333a');
  for (let i = 0; i < g.C.length; i += 3) if (Math.abs(g.C[i] - T[0]) < 1e-6 && Math.abs(g.C[i + 1] - T[1]) < 1e-6) { g.C[i] = D[0]; g.C[i + 1] = D[1]; g.C[i + 2] = D[2]; }
  return g;
};
export const SAIL_HUB = [0, 14.2, 3.15]; // where the sails sit on the mill (mill local)
PROPS.sails = () => { // four lattice sails turning around +Z, centred on the hub
  const g = new Geo(), CLOTH = A('#efe4cc'), LAT = A('#8a2c24'), STOCK = A('#5a3e2c');
  g.box(0, -0.45, -0.1, 0.9, 0.9, 0.5, DARK);
  for (let k = 0; k < 4; k++) {
    const arm = new Geo();
    arm.box(0, 0.4, 0, 0.32, 11.4, 0.3, STOCK);
    arm.box(1.15, 2.3, 0.12, 1.9, 9.2, 0.05, CLOTH, { noBack: false });
    // the lattice is seen from the front only (the cloth has a back): flat strips just in front of the cloth
    for (let i = 0; i <= 6; i++) { const y = 2.3 + i * 1.5 - 0.05; arm.quad([0.1, y, 0.2], [2.2, y, 0.2], [2.2, y + 0.1, 0.2], [0.1, y + 0.1, 0.2], LAT); }
    arm.quad([2.1, 2.3, 0.2], [2.2, 2.3, 0.2], [2.2, 11.5, 0.2], [2.1, 11.5, 0.2], LAT);
    g.add(arm, M(0, 0, 0, 0, 0, k * Math.PI / 2));
  }
  return g;
};
PROPS.farmhouse = () => {
  const g = new Geo();
  g.box(0, 0, 0, 8, 3.6, 11, BRICK);
  g.gable(0, 3.6, 0, 8, 11, 5.2, ROOF, BRICK, 0.45);
  g.box(0, 0.3, 5.55, 1.1, 2.0, 0.12, GREEN_DOOR);
  windows(g, [[-2.5, 1.2, 5.52, 1.0, 1.2], [2.5, 1.2, 5.52, 1.0, 1.2], [0, 5.0, 5.52, 0.9, 1.1],
    [4.02, 1.2, -2.5, 1.0, 1.2, Math.PI / 2], [4.02, 1.2, 1.5, 1.0, 1.2, Math.PI / 2], [-4.02, 1.2, -2.5, 1.0, 1.2, -Math.PI / 2], [-4.02, 1.2, 1.5, 1.0, 1.2, -Math.PI / 2]]);
  g.box(1.8, 6.0, -2, 0.7, 3.2, 0.7, BRICK2);
  // white gable trim
  g.beam([-4.3, 3.45, 5.62], [0, 8.75, 5.62], 0.22, 0.12, WHITE);
  g.beam([4.3, 3.45, 5.62], [0, 8.75, 5.62], 0.22, 0.12, WHITE);
  return g;
};
PROPS.barn = () => {
  const g = new Geo(), WALL = A('#4f3a30');
  g.box(0, 0, 0, 11, 3.0, 17, WALL);
  g.gable(0, 3.0, 0, 11, 17, 6.4, A('#3e4048'), WALL, 0.55);
  g.box(0, 0, 8.55, 4.2, 3.6, 0.14, GREEN_DOOR);
  g.beam([-2.0, 0.1, 8.66], [2.0, 3.5, 8.66], 0.16, 0.1, WHITE); g.beam([2.0, 0.1, 8.66], [-2.0, 3.5, 8.66], 0.16, 0.1, WHITE);
  g.box(0, 3.55, 8.6, 4.4, 0.16, 0.16, WHITE);
  return g;
};
function townhouse(wall, trim) {
  const g = new Geo(), W = 6, D = 9, H = 6.4;
  g.box(0, 0, 0, W, H, D, wall);
  g.gable(0, H, -0.2, W, D - 0.4, 4.2, ROOF_RED, wall, 0.25);
  // stepped front gable
  [[6.0, 1.1], [4.6, 1.1], [3.2, 1.1], [1.8, 1.0]].forEach(([w, h], i) => g.box(0, H + i * 1.1, D / 2 - 0.2, w, h, 0.4, wall));
  g.box(0, H + 4.3, D / 2 - 0.2, 0.5, 0.6, 0.4, trim);
  g.box(-1.6, 0.25, D / 2 + 0.02, 1.1, 2.2, 0.12, GREEN_DOOR);
  windows(g, [[1.2, 0.9, D / 2 + 0.02, 1.6, 1.4], [-1.4, 3.7, D / 2 + 0.02, 1.1, 1.4], [1.4, 3.7, D / 2 + 0.02, 1.1, 1.4], [0, 6.9, D / 2 + 0.02, 0.9, 1.1]]);
  g.box(0, H - 0.25, D / 2 + 0.05, W + 0.1, 0.25, 0.1, trim);
  return g;
}
PROPS.house_red = () => townhouse(BRICK, WHITE);
PROPS.house_dark = () => townhouse(A('#6a3c34'), WHITE);
PROPS.house_white = () => townhouse(A('#e2dcd0'), A('#2f5a48'));
PROPS.house_sage = () => townhouse(A('#88a890'), WHITE);
PROPS.church = () => {
  const g = new Geo(), STONE = A('#d6cfc2'), SPIRE = A('#3a4656');
  g.box(0, 0, -6, 10, 9, 20, STONE);
  g.gable(0, 9, -6, 10, 20, 6, A('#4a4c56'), STONE, 0.4);
  g.box(0, 0, 6.5, 6, 19, 6, STONE);
  g.cyl(0, 19, 6.5, 3.2, 0.25, 15, 8, SPIRE, { a0: Math.PI / 8 });
  g.blob(0, 34.3, 6.5, 0.45, 0.45, 0.45, A('#e0b040'));
  g.box(0, 13.5, 9.52, 2.2, 2.2, 0.1, WHITE).box(0, 14.45, 9.6, 0.15, 0.9, 0.06, DARK);
  windows(g, [[0, 2.0, 9.52, 1.6, 4.0], [5.02, 3.0, -2, 1.0, 3.6, Math.PI / 2], [5.02, 3.0, -9, 1.0, 3.6, Math.PI / 2], [-5.02, 3.0, -2, 1.0, 3.6, -Math.PI / 2], [-5.02, 3.0, -9, 1.0, 3.6, -Math.PI / 2]]);
  return g;
};
PROPS.poplar = () => {
  const g = new Geo();
  g.cyl(0, 0, 0, 0.22, 0.16, 2.4, 5, TRUNK, { open: true });
  const rings = [[1.6, 0.05], [2.6, 1.1], [4.8, 1.6], [8.5, 1.5], [12.5, 0.9], [15.0, 0]];
  for (let i = 0; i < rings.length - 1; i++) g.cyl(0, rings[i][0], 0, rings[i][1], rings[i + 1][1], rings[i + 1][0] - rings[i][0], 6, LEAF.map((c, k) => c * (0.92 + i * 0.04)), { open: true, a0: i * 0.5 });
  return g;
};
PROPS.tree = () => {
  const g = new Geo();
  g.cyl(0, 0, 0, 0.3, 0.22, 3.0, 5, TRUNK, { open: true });
  g.blob(0, 5.0, 0, 3.2, 2.7, 3.2, LEAF2);
  g.blob(1.2, 6.6, -0.6, 2.2, 2.0, 2.2, LEAF2.map(c => c * 1.06), 0.7);
  return g;
};
PROPS.tree_dark = () => {
  const g = new Geo();
  g.cyl(0, 0, 0, 0.3, 0.22, 2.6, 5, TRUNK, { open: true });
  g.blob(0, 4.6, 0, 2.9, 2.6, 2.9, LEAF);
  g.blob(-0.9, 6.0, 0.7, 2.0, 1.8, 2.0, LEAF.map(c => c * 1.08), 1.1);
  return g;
};
PROPS.willow = () => {
  const g = new Geo();
  g.beam([0, -0.3, 0], [0.5, 2.6, 0.3], 0.5, 0.5, TRUNK);
  g.blob(0.5, 4.0, 0.3, 3.6, 2.4, 3.6, LEAF3);
  g.blob(0.5, 2.6, 0.3, 3.9, 1.6, 3.9, LEAF3.map(c => c * 0.93), 0.4);
  return g;
};
PROPS.cow = () => {
  const g = new Geo(), Wc = A('#ece6dc'), B = A('#26262a');
  g.box(-0.55, 0.75, 0, 0.6, 0.85, 0.75, Wc).box(0.05, 0.75, 0, 0.6, 0.85, 0.75, B).box(0.6, 0.75, 0, 0.5, 0.85, 0.75, Wc);
  g.box(1.05, 1.2, 0, 0.5, 0.5, 0.42, B).box(1.32, 1.22, 0, 0.12, 0.26, 0.3, A('#d8a0a0'));
  for (const [x, z] of [[-0.6, -0.25], [-0.6, 0.25], [0.6, -0.25], [0.6, 0.25]]) g.box(x, 0, z, 0.16, 0.78, 0.16, B);
  return g;
};
PROPS.bale = () => {
  const g = new Geo();
  g.cyl(0.6, 0.7, 0, 0.7, 0.7, 1.2, 8, A('#d2b866'), { rz: Math.PI / 2, topCol: A('#e0cc84'), bottom: true });
  return g;
};
PROPS.greenhouse = () => {
  const g = new Geo(), GL = A('#c4d8de'), FR = A('#e8ecee');
  g.box(0, 0, 0, 24, 3.0, 14, { top: GL, side: GL, front: GL });
  for (let i = 0; i < 4; i++) g.gable(-9 + i * 6, 3.0, 0, 6, 14, 1.3, GL.map(c => c * 1.04), GL, 0.02);
  for (let i = 0; i <= 4; i++) g.box(-12 + i * 6, 3.0, 0, 0.12, 0.12, 14.1, FR);
  for (let i = 0; i <= 8; i++) g.box(-12 + i * 3, 0, 7.02, 0.1, 3.0, 0.06, FR);
  return g;
};
PROPS.boat = () => {
  const g = new Geo(), HULL = A('#24467a'), DECK = A('#8a6a4a');
  const p = [[-3.0, -0.3, -1.0], [2.2, -0.3, -1.0], [3.4, -0.3, 0], [2.2, -0.3, 1.0], [-3.0, -0.3, 1.0]];
  const q = p.map(([x, y, z]) => [x * 1.05, 0.55, z * 1.08]);
  for (let i = 0; i < p.length; i++) { const j = (i + 1) % p.length; g.quad(p[j], p[i], q[i], q[j], HULL); }
  g.tri(q[0], q[4], q[1], DECK); g.tri(q[1], q[4], q[3], DECK); g.tri(q[1], q[3], q[2], DECK);
  g.box(-0.9, 0.55, 0, 2.8, 1.0, 1.6, WHITE).box(-0.9, 1.55, 0, 3.0, 0.12, 1.8, A('#2f5a48'));
  return g;
};
PROPS.fence = () => { // FLEX: 10 m post-and-rail fence running along -Z from z=0
  const g = new Geo(), Wf = A('#e4e0d8');
  for (let i = 0; i < 3; i++) g.box(0, -0.3, -i * 10 / 3, 0.14, 1.15, 0.14, Wf, { noBack: false });
  for (let i = 0; i < 3; i++) for (const y of [0.42, 0.75]) g.box(0.05, y, -(i + 0.5) * 10 / 3, 0.05, 0.12, 10 / 3, Wf, { noFront: true, noBack: true, noTop: true }); // 5 cm rails: sides only
  return g;
};
PROPS.rail = () => { // FLEX: 4 m bridge railing along -Z from z=0
  const g = new Geo(), Wr = A('#eceae6');
  for (let i = 0; i < 2; i++) g.box(0, -0.1, -i * 2, 0.09, 1.15, 0.09, Wr);
  for (const y of [0.5, 0.98]) for (let i = 0; i < 2; i++) g.box(0, y, -(i + 0.5) * 2, 0.07, 0.08, 2, Wr, { noFront: true, noBack: true });
  return g;
};
function deck(L) { // FLEX: bridge deck under the road, s from -L/2..L/2 (z = -s), abutments at both ends
  const g = new Geo(), BR = A('#8e4a3a'), CO = A('#d8d2c6'), n = Math.max(2, Math.round(L / 4));
  for (let i = 0; i < n; i++) {
    const z = -(-L / 2 + (i + 0.5) * L / n);
    for (const s of [-1, 1]) {
      g.box(s * 7.68, -0.85, z, 0.54, 0.69, L / n, BR, { noFront: true, noBack: true, bottom: true });
      g.box(s * 7.68, -0.16, z, 0.6, 0.14, L / n, CO, { noFront: true, noBack: true });
    }
    g.box(0, -0.86, z, 14.9, 0.06, L / n, A('#5a4a44'), { bottom: true, noFront: true, noBack: true });
  }
  for (const e of [-1, 1]) g.box(0, -2.7, e * (L / 2 + 0.5), 16.2, 2.4, 1.0, BR); // top 0.3 m under the road, like the ground there
  return g;
}
PROPS.deck20 = () => deck(22);
PROPS.deck14 = () => deck(16);
// Flower arch over the road: posts at x=+-8.3, inner span 16.1 m. The beam is a high round arch so the race camera
// never touches it, even at the top of a jump-pad leap (camera up to about 8.8 m, at |x| <= 2.7 m, or 4.5 m when it
// swings out): its underside is >= 8.3 m over the road, >= 9.1 m for |x| <= 4.5 and >= 9.6 m for |x| <= 2.7.
PROPS.arch = () => {
  const g = new Geo(), Wp = A('#ece6dc'), cols = [TULIP.pink, TULIP.red, TULIP.yellow, TULIP.white, TULIP.orange];
  for (const s of [-1, 1]) {
    g.box(s * 8.3, -0.4, 0, 0.5, 8.4, 0.5, Wp);
    g.box(s * 8.3, -0.4, 0, 0.8, 0.6, 0.8, Wp);
    for (let i = 0; i < 7; i++) { g.octa(s * (8.3 + 0.32), 0.9 + i * 1.1, 0.12 * ((i % 2) * 2 - 1), 0.3, LEAF2); g.octa(s * (8.3 + 0.38), 1.25 + i * 1.1, -0.1, 0.24, cols[(i + (s > 0 ? 2 : 0)) % 5]); }
  }
  const N = 12, top = (x) => 7.85 + 2.3 * Math.cos(x / 8.3 * Math.PI / 2);
  for (let i = 0; i < N; i++) {
    const xa = -8.3 + i * 16.6 / N, xb = xa + 16.6 / N;
    g.beam([xa, top(xa) + 0.05, 0], [xb, top(xb) + 0.05, 0], 0.62, 0.5, Wp);
    for (let k = 0; k < 3; k++) {
      const x = xa + (k + 0.5) * (xb - xa) / 3, y = top(x) + 0.42;
      g.octa(x, y, ((k + i) % 3 - 1) * 0.22, 0.32, cols[(i * 3 + k) % 5]);
      g.octa(x + 0.2, y - 0.05, -((k + i) % 2) * 0.3 + 0.15, 0.3, LEAF2);
    }
  }
  return g;
};
PROPS.drawbridge = () => { // portal ("galg") over the finish with balance beams; posts at x=+-8.7
  const g = new Geo(), Wb = A('#eeeae2'), DK = A('#2a3a34'), RED = A('#c8323c'), PINK = TULIP.pink;
  for (const s of [-1, 1]) {
    g.box(s * 8.7, -0.8, 0, 0.75, 11.0, 0.75, Wb);
    g.box(s * 8.7, -0.8, 0, 1.1, 1.0, 1.1, DK);
    for (const y of [1.2, 2.4, 3.6]) g.box(s * 8.7, y, 0, 0.79, 0.6, 0.79, RED); // red and white bands, like the bridge barriers
    g.beam([s * 7.1, 10.55, 7.2], [s * 7.1, 11.9, -8.5], 0.45, 0.55, Wb); // balance beams
    g.beam([s * 7.1, 10.4, 7.0], [s * 7.1, 1.0, 7.0], 0.09, 0.09, DK); // lift rods
    g.beam([s * 5.5, 9.6, 0], [s * 5.5, 6.95, 0], 0.07, 0.07, DK); // banner hangers
    g.box(s * 8.7, 10.4, 0, 0.9, 0.5, 0.9, RED);
  }
  g.box(0, 9.6, 0, 18.4, 0.8, 0.75, { top: Wb, side: PINK, front: PINK }, { bottom: true }); // pink cross beam (the track's colour)
  for (const z of [-4.5, -6.5, -8.3]) g.beam([-7.1, 11.0 + (-z) * 0.08, z], [7.1, 11.0 + (-z) * 0.08, z], 0.3, 0.3, Wb);
  g.box(0, 11.0 - 0.6, -7.4, 14.4, 1.3, 1.6, DK); // counterweight
  g.box(0, 10.4, 0, 3.2, 0.9, 0.2, RED);
  return g;
};
PROPS.flag_nl = () => {
  const g = new Geo();
  g.cyl(0, -0.2, 0, 0.06, 0.05, 6.4, 5, WHITE, { open: true });
  g.box(0.75, 5.0, 0, 1.4, 0.32, 0.03, A('#c8202c')).box(0.75, 5.32, 0, 1.4, 0.31, 0.03, WHITE).box(0.75, 5.63, 0, 1.4, 0.32, 0.03, A('#1e3c8c'));
  return g;
};
PROPS.flag_pink = () => {
  const g = new Geo();
  g.cyl(0, -0.2, 0, 0.06, 0.05, 6.4, 5, WHITE, { open: true });
  g.box(0.75, 5.0, 0, 1.4, 0.95, 0.03, TULIP.pink);
  g.box(0.75, 5.36, 0.02, 1.4, 0.22, 0.03, TULIP.yellow);
  return g;
};
PROPS.grandstand = () => { // small stand, front faces +Z
  const g = new Geo(), SEAT = [TULIP.pink, WHITE, A('#f0b42a')], ST = A('#8a8f98');
  for (let i = 0; i < 4; i++) {
    g.box(0, 0, 2.4 - i * 1.4, 16, 0.6 + i * 0.6, 1.4, ST);
    for (let k = 0; k < 16; k++) g.box(-7.5 + k, 0.6 + i * 0.6, 2.4 - i * 1.4 + 0.2, 0.8, 0.35, 0.5, SEAT[(k + i) % 3]);
  }
  for (const x of [-7.8, 7.8]) for (const z of [2.9, -3.6]) g.box(x, 0, z, 0.2, 5.4, 0.2, WHITE);
  for (let k = 0; k < 8; k++) g.box(-7 + k * 2, 5.4, -0.35, 2, 0.25, 7.4, k % 2 ? WHITE : TULIP.pink);
  return g;
};
PROPS.tulipstatue = () => { // giant tulip sculpture
  const g = new Geo();
  g.cyl(0, 0, 0, 1.3, 1.2, 0.5, 8, WHITE2);
  g.cyl(0, 0.5, 0, 0.16, 0.14, 3.6, 6, LEAF, { open: true });
  g.add(new Geo().box(0, 0, 0, 0.12, 1.4, 0.6, LEAF2), M(0.45, 1.2, 0, 0, 0, -0.6));
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2, r = i % 2 ? 0.55 : 0.75;
    g.add(new Geo().box(0, 0, 0, 0.9, 1.9, 0.12, i % 2 ? TULIP.pink.map(c => c * 0.9) : TULIP.pink), M(Math.cos(a) * r * 0.5, 3.9, Math.sin(a) * r * 0.5, -a + Math.PI / 2, -0.32, 0));
  }
  g.cyl(0, 3.8, 0, 0.5, 0.9, 0.5, 6, TULIP.pink);
  return g;
};
PROPS.lamp = () => {
  const g = new Geo(), P = A('#2a3a30');
  g.cyl(0, -0.2, 0, 0.09, 0.07, 4.4, 5, P, { open: true });
  g.box(0, 4.1, 0, 0.42, 0.5, 0.42, A('#f2e2a8')).cyl(0, 4.6, 0, 0.34, 0, 0.35, 4, P, { a0: Math.PI / 4 });
  return g;
};
PROPS.shed = () => {
  const g = new Geo(), Wd = A('#3f5a4a');
  g.box(0, 0, 0, 4, 2.4, 5, Wd);
  g.gable(0, 2.4, 0, 4, 5, 1.6, A('#4a4c56'), Wd, 0.25);
  g.box(0, 0, 2.52, 1.6, 2.0, 0.08, WHITE);
  return g;
};
PROPS.hedge = () => { // FLEX: 10 m low hedge along -Z
  const g = new Geo();
  for (let i = 0; i < 4; i++) g.box(0, -0.2, -(i + 0.5) * 2.5, 1.0, 1.25, 2.5, { top: LEAF2, side: LEAF, front: LEAF }, { noFront: true, noBack: true });
  return g;
};
