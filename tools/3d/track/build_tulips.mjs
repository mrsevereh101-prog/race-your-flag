#!/usr/bin/env node
// Generates models/tracks/tulips.glb, the world of the "Tulip Dykes" race track.
//
//   cd tools/3d && node track/build_tulips.mjs
//
// Deterministic: the same script always writes the same file (seeded random numbers only).
// Open the .glb in Blender (File > Import > glTF 2.0) to look at it or edit it; see README.md
// in this folder for the naming rules the game relies on.
//
// Everything is authored in STRAIGHT TRACK SPACE: X across the road (metres, + = right),
// Y up (road top exactly at 0, flat for |x| <= 6.6), -Z along the road (z = -s, s = metres
// from the start of the segment). The game bends every piece along its centreline when the
// world is built, adds the track's height profile, and lays the segments out to fit the
// chosen lap length.

import { Document, NodeIO, TextureInfo, VertexLayout } from '@gltf-transform/core';
import { EXTTextureWebP, KHRMaterialsUnlit } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { A, Geo, PROPS, SAIL_HUB, TULIP } from './tulip_props.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, '../../../models/tracks/tulips.glb');

export const WATER_Y = -0.8;
export const SEG_LEN = { start: 350, fields_a: 100, fields_b: 100, fields_c: 100, fields_s: 50, cross: 100, village: 150, dyke: 300, canal: 200, finish: 100, end: 100 };
const CHUNK = 100;

// ---------- deterministic randomness ----------
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hashStr = s => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
function hashf(i, j, seed) { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function vnoise(x, y, px, py, seed) { // tileable value noise, period px x py cells
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const h = (i, j) => hashf(((i % px) + px) % px, ((j % py) + py) % py, seed);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * sx, b = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * sx;
  return a + (b - a) * sy;
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
function interp(pts, x) { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])); return pts[pts.length - 1][1]; }

// ---------- terrain colours (display colours -> albedo, the detail map averages 0.88) ----------
const D = 1 / 0.88;
const C = {
  under: A('#3a3a30', D), verge: A('#86ba52', D), bank: A('#6a9a44', D), mud: A('#4a5a3a', D), headland: A('#7cb04c', D),
  grass: A('#74ac48', D), pasture: A('#8cc05a', D), garden: A('#5f9a42', D), dyke: A('#7ab44e', D), meadow: A('#82b850', D),
  leaf: A('#3a6a2c', D), soil: A('#7a5a3e', D), soil2: A('#8a6a4a', D), gravel: A('#c2b49a', D), ridge: A('#5f9a42', D),
};
const FLOWERS = [TULIP.red, TULIP.pink, TULIP.yellow, TULIP.white, TULIP.orange, TULIP.purple, TULIP.magenta].map(c => c.map(v => Math.min(0.74, v * D)));
const BAND_GREENS = [A('#6fb04a', D), A('#8cc05a', D), A('#5f9a3e', D), A('#a0c860', D)];

// ---------- the base cross-section (one side, ax = |x|) ----------
const DITCH = [[9.6, -0.08], [9.8, -0.12], [10.4, -1.05], [11.6, -1.05], [12.2, -0.2]];
const RIDGE = [[118, -0.3], [124, 1.3], [136, 1.3], [142, -0.3], [150, -0.6], [156, -2.2]];
// near field: 9 ridged tulip beds of 1.6 m (13.4..27.8), then flat stripes of the same beds out to 40.4
const BED0 = 13.4, BEDW = 1.6, NRIDGE = 9, RIDGE1 = BED0 + BEDW * NRIDGE, NEAR1 = 40.4, SPLIT = 44;
const BED_SOFT = 0.3, BED_END = 0.7; // field ends: grass -> soil over 0.3 m, bare soil up to 0.7 m, then flowers (crisp)
const BASE_COLS = [7.36, 8.4, 9.6, 9.8, 10.4, 11.0, 11.6, 12.2, 13.4, RIDGE1, NEAR1, 42.2, SPLIT, 118, 124, 136, 142, 150, 156];
for (let k = 0; k < NRIDGE; k++) BASE_COLS.push(BED0 + k * BEDW + 0.32, BED0 + k * BEDW + 1.28, BED0 + (k + 1) * BEDW);

function bedAt(ax) {
  const u = ax - BED0, k = Math.floor(u / BEDW), t = u - k * BEDW;
  if (ax >= RIDGE1) return { k, t, y: -0.3, furrow: false };
  return { k, t, y: t < 0.32 ? lerp(-0.44, -0.25, t / 0.32) : t <= 1.28 ? -0.25 : lerp(-0.25, -0.44, (t - 1.28) / 0.32), furrow: t < 0.05 || t > BEDW - 0.05 };
}

function newSide(R) { return { ditch: () => 1, plots: [], path: false, bands: null, bw: 3 + Math.floor(R() * 3) }; }

function makeBands(R, kind) {
  const out = []; let x = 44;
  while (x < 118) {
    const w = Math.min(118 - x, 7 + Math.floor(R() * 10)); let col;
    if (kind === 'tulip') col = FLOWERS[Math.floor(R() * FLOWERS.length)];
    else if (kind === 'meadow') col = C.meadow;
    else { const r = R(); col = r < 0.42 ? FLOWERS[Math.floor(R() * FLOWERS.length)] : r < 0.85 ? BAND_GREENS[Math.floor(R() * 4)] : C.soil2; }
    out.push({ x0: x, x1: x + w, col }); x += w;
  }
  return out;
}

class Seg {
  constructor(kind) {
    this.kind = kind; this.len = SEG_LEN[kind]; this.R = rng(hashStr('tulips:' + kind));
    this.L = newSide(this.R); this.Rt = newSide(this.R); this.canals = []; this.water = []; this.inst = [];
    this.rows = new Set([0, this.len]); this.cols = new Set(); this.noise = hashStr(kind) & 1023;
    this.nearRows = new Set(); // rows only the near part (|x| <= 44) needs: the ends of the fields beside the road
    for (let s = 0; s < this.len; s += 10) this.rows.add(s);
    for (let s = CHUNK; s < this.len; s += CHUNK) this.rows.add(s);
    for (const e of [6 - 0.05, 6 + 0.05, this.len - 6 - 0.05, this.len - 6 + 0.05]) this.rows.add(e);
  }
  side(x) { return x < 0 ? this.L : this.Rt; }
  plot(sideKey, s0, s1, kind, opt = {}) {
    const R = this.R, side = sideKey === 'L' ? this.L : this.Rt;
    if (opt.bw) side.bw = opt.bw;
    const p = { s0, s1, kind, bw: side.bw, cols: opt.cols || null };
    if (!p.cols) { const n = 3 + Math.floor(R() * 3), cols = []; let last = -1; for (let i = 0; i < n; i++) { let c; do c = Math.floor(R() * FLOWERS.length); while (c === last); cols.push(c); last = c; } p.cols = cols.map(i => FLOWERS[i]); }
    side.plots.push(p);
    // tulip and soil beds end in a short strip of bare soil (BED_END) with a crisp edge to the flowers,
    // and the ridges slope down to the grass, so a field ends cleanly instead of fading out
    const ends = kind === 'tulip' || kind === 'soil' ? [0, BED_SOFT, BED_END - 0.02, BED_END + 0.02] : [0];
    for (const e of ends) { this.nearRows.add(s0 + e); this.nearRows.add(s1 - e); }
    return p;
  }
  canal(x0, x1, s0, s1) {
    this.canals.push({ x0, x1, s0, s1 });
    for (const v of [x0 - 0.6, x0, x0 + 0.3, x0 + 1.6, x1 - 1.6, x1 - 0.3, x1, x1 + 0.6]) this.cols.add(v);
    for (const v of [s0 - 0.6, s0, s0 + 0.3, s0 + 1.6, s1 - 1.6, s1 - 0.3, s1, s1 + 0.6]) if (v > 0 && v < this.len) this.rows.add(v);
  }
  // height (local, before the game adds the road's height profile) and albedo at (x, s)
  at(x, s) {
    const ax = Math.abs(x), side = this.side(x), len = this.len;
    let y, c;
    if (ax < 7.36) { y = -0.3; c = C.under; }
    else if (ax < 9.6) { y = lerp(0, -0.08, (ax - 7.36) / 2.24); c = C.verge; }
    else if (ax < 12.2) {
      const f = side.ditch(s), flat = lerp(-0.08, -0.22, (ax - 9.6) / 2.6), dit = interp(DITCH, ax);
      y = flat + f * (dit - flat); c = mix(C.verge, ax > 10.2 && ax < 11.8 ? C.mud : C.bank, f);
    }
    else if (ax < BED0) { y = lerp(-0.2, -0.28, (ax - 12.2) / 1.2); c = C.headland; }
    else if (ax < NEAR1) {
      y = -0.28; c = C.grass;
      const p = side.plots.find(p => s >= p.s0 && s <= p.s1);
      if (p) {
        if (p.kind === 'tulip' || p.kind === 'soil') {
          const u = Math.min(s - p.s0, p.s1 - s), b = bedAt(ax); // u: metres from the nearer end of the field
          y = lerp(-0.28, b.y, smooth(u / BED_END));
          const soil = b.furrow ? C.soil.map(v => v * 0.8) : b.k % 2 ? C.soil : C.soil2;
          c = u < BED_SOFT * 0.5 ? C.grass : p.kind === 'soil' || u < BED_END ? soil : b.furrow ? C.leaf : p.cols[Math.floor(b.k / p.bw) % p.cols.length];
        } else c = C[p.kind] || C.grass;
      }
    }
    else if (ax < 44) { y = -0.28; c = side.path ? C.gravel : C.grass; }
    else if (ax < 118) {
      y = -0.3; c = C.grass;
      if (s > 6 && s < len - 6 && side.bands) { const b = side.bands.find(b => ax >= b.x0 && ax < b.x1); if (b) c = b.col; }
    }
    else { y = interp(RIDGE, ax); c = C.ridge; }
    // canals: lip, bank slope, bottom
    let dm = Infinity; for (const q of this.canals) { const d = Math.max(q.x0 - x, x - q.x1, q.s0 - s, s - q.s1); if (d < dm) dm = d; }
    if (dm < 0.6) {
      const lip = ax < 9.6 ? Math.min(0.1, y) : 0.1; // no raised lip under the road and curbs (it would poke through the road)
      if (dm >= 0) { y = lerp(lip, y, dm / 0.6); c = mix(C.bank, c, dm / 0.6); }
      else { y = lerp(lip, -2.2, clamp(-dm / 1.6, 0, 1)); c = dm > -0.25 ? C.bank : C.mud; }
    }
    // a little colour noise so big areas do not look flat
    const n = vnoise(x * 0.11, s * 0.11, 4096, 4096, this.noise) - 0.5, n2 = hashf(Math.round(x * 10), Math.round(s * 10), 7) - 0.5;
    const k = 1 + n * 0.12 + n2 * 0.03;
    return { y, c: c.map(v => clamp(v * k, 0, 1)) };
  }
  add(p, x, s, o = {}) { // place a library prop; y defaults to the ground height there
    const y = o.y != null ? o.y : this.at(x, s).y + (o.dy || 0);
    this.inst.push({ p, x, y, s, ry: o.ry || 0, sc: o.sc || 1, flex: !!o.flex, spin: !!o.spin });
  }
  mill(x, s, o = {}) { // windmill facing the road, with its sails as a separate turning piece
    const ry = o.ry != null ? o.ry : (x < 0 ? Math.PI / 2 : -Math.PI / 2), y = this.at(x, s).y;
    this.add(o.dark ? 'windmill_dark' : 'windmill', x, s, { ry, y });
    const hx = x + SAIL_HUB[2] * Math.sin(ry), hs = s - SAIL_HUB[2] * Math.cos(ry);
    this.inst.push({ p: 'sails', x: hx, y: y + SAIL_HUB[1], s: hs, ry, sc: 1, flex: false, spin: true });
  }
  fences(sideSign, ranges) { // white fences along the verge, 10 m pieces
    for (const [a, b] of ranges) for (let s = a; s + 10 <= b + 1e-6; s += 10) {
      if (sideSign > 0) this.add('fence', 9.55, s, { y: -0.06, flex: true });
      else this.add('fence', -9.55, s + 10, { y: -0.06, ry: Math.PI, flex: true });
    }
  }
  rails(s0, s1) { for (let s = s0; s + 4 <= s1 + 1e-6; s += 4) { this.add('rail', 7.75, s, { y: 0, flex: true }); this.add('rail', -7.75, s + 4, { y: 0, ry: Math.PI, flex: true }); } }
  ridgeTrees() {
    const R = this.R;
    for (const sg of [-1, 1]) for (let s = 3 + R() * 4; s < this.len - 2; s += 8 + R() * 5) this.add(R() < 0.5 ? 'tree' : 'tree_dark', sg * (127 + R() * 6), s, { ry: R() * 6.28, sc: 0.9 + R() * 0.4 });
  }
  poplars(sg, s0, s1, ax = 42.2) { for (let s = s0; s <= s1; s += 7.5) this.add('poplar', sg * ax, s, { ry: this.R() * 6.28, sc: 0.9 + this.R() * 0.25 }); }
  treeLineAcross(s) { const R = this.R; for (let x = -150; x <= 150; x += 5 + R() * 2) this.add(R() < 0.3 ? 'poplar' : R() < 0.5 ? 'tree_dark' : 'tree', x, s + R() * 4 - 2, { ry: R() * 6.28, sc: 0.9 + R() * 0.4 }); }
  cows(sg, s0, s1, n, ax0 = 16, ax1 = 38) { const R = this.R; for (let i = 0; i < n; i++) this.add('cow', sg * (ax0 + R() * (ax1 - ax0)), s0 + R() * (s1 - s0), { ry: R() * 6.28 }); }
  ditchWater() { // water strips in the roadside ditches where they are deep enough to hold water
    for (const sg of [-1, 1]) {
      const side = sg < 0 ? this.L : this.Rt; let a = null; const rows = [...this.rows].sort((p, q) => p - q);
      for (let i = 0; i <= rows.length; i++) {
        const s = rows[i], ok = i < rows.length && side.ditch(s) > 0.5;
        if (ok && a == null) a = s;
        if (!ok && a != null) { const b = rows[i - 1]; this.water.push({ x0: sg < 0 ? -11.9 : 10.1, x1: sg < 0 ? -10.1 : 11.9, s0: Math.max(0, a - 4), s1: Math.min(this.len, b + 4) }); a = null; }
      }
    }
  }
}

// ---------- the segment kinds ----------
function defaults(S, o = {}) {
  S.L.bands = S.L.bands || makeBands(S.R, o.bandsL); S.Rt.bands = S.Rt.bands || makeBands(S.R, o.bandsR);
  if (!o.noFence) { S.fences(1, o.fenceR || [[0, S.len]]); S.fences(-1, o.fenceL || [[0, S.len]]); }
  S.ridgeTrees(); S.ditchWater();
}
function farm(S, sg, ax, s) {
  const R = S.R, ry = sg > 0 ? -Math.PI / 2 : Math.PI / 2;
  S.add('farmhouse', sg * ax, s, { ry }); S.add('barn', sg * (ax + 16), s + 14, { ry }); S.add('shed', sg * (ax + 4), s - 13, { ry });
  for (let i = 0; i < 4; i++) S.add(R() < 0.5 ? 'tree' : 'tree_dark', sg * (ax + 22 + R() * 8), s - 12 + i * 9, { ry: R() * 6, sc: 0.9 + R() * 0.3 });
}
const KINDS = {
  start(S) {
    S.plot('L', 6, 120, 'tulip'); S.plot('L', 122, 250, 'pasture'); S.plot('L', 252, 296, 'grass'); S.plot('L', 302, 346, 'tulip');
    S.plot('R', 6, 90, 'soil'); S.plot('R', 92, 230, 'tulip'); S.plot('R', 232, 296, 'grass'); S.plot('R', 302, 346, 'tulip');
    S.L.path = true; S.poplars(-1, 130, 245);
    S.treeLineAcross(10); S.mill(-80, 190); farm(S, 1, 66, 110); S.cows(-1, 130, 240, 5);
    S.add('grandstand', 22, 276, { ry: -Math.PI / 2 }); S.add('grandstand', -22, 276, { ry: Math.PI / 2 });
    for (let s = 258, i = 0; s <= 296; s += 6, i++) { S.add(i % 2 ? 'flag_pink' : 'flag_nl', 13.2, s, { ry: Math.PI / 2 }); S.add(i % 2 ? 'flag_nl' : 'flag_pink', -13.2, s, { ry: Math.PI / 2 }); }
    S.add('tulipstatue', 14.6, 304); S.add('tulipstatue', -14.6, 304);
    S.add('arch', 0, 297, { y: 0 });
    defaults(S);
  },
  fields_a(S) {
    S.plot('L', 4, 96, 'tulip'); S.plot('R', 4, 54, 'tulip'); S.plot('R', 56, 96, 'pasture');
    S.L.path = true; S.poplars(-1, 8, 92); S.cows(1, 58, 94, 3); farm(S, 1, 64, 40);
    defaults(S);
  },
  fields_b(S) {
    S.plot('L', 4, 96, 'pasture'); S.plot('R', 4, 96, 'tulip', { bw: 4 });
    S.cows(-1, 8, 92, 4); for (let i = 0; i < 4; i++) S.add('bale', -(20 + S.R() * 16), 10 + S.R() * 80, { ry: S.R() * 6 });
    S.mill(-88, 50, { dark: true }); S.Rt.path = true; S.poplars(1, 8, 92);
    defaults(S);
  },
  fields_c(S) {
    S.plot('L', 4, 46, 'tulip'); S.plot('L', 48, 96, 'soil'); S.plot('R', 4, 96, 'tulip', { bw: 5 });
    S.add('greenhouse', 64, 30, { ry: Math.PI / 2 }); S.add('greenhouse', 64, 70, { ry: Math.PI / 2 });
    farm(S, -1, 84, 60);
    defaults(S, { bandsR: 'tulip' });
  },
  fields_s(S) {
    S.plot('L', 4, 46, 'tulip'); S.plot('R', 4, 46, 'tulip');
    S.add('tree', 58, 20, { sc: 1.2 }); S.add('tree_dark', 62, 30);
    defaults(S);
  },
  cross(S) { // a canal crosses under the road on a brick bridge
    S.canal(-110, 110, 40, 60); S.water.push({ x0: -109.7, x1: 109.7, s0: 40.3, s1: 59.7 });
    S.plot('L', 4, 34, 'tulip'); S.plot('L', 66, 96, 'tulip'); S.plot('R', 4, 34, 'tulip'); S.plot('R', 66, 96, 'tulip');
    S.add('deck20', 0, 50, { y: 0, flex: true }); S.rails(36, 64);
    S.mill(-100, 28); S.mill(100, 72, { dark: true });
    for (const [x, s] of [[-14.5, 33], [14.5, 67], [-30, 35], [34, 65], [58, 34], [-62, 66]]) S.add('willow', x, s, { ry: S.R() * 6 });
    S.add('boat', 30, 47, { y: WATER_Y }); S.add('boat', -46, 53, { y: WATER_Y, ry: Math.PI });
    defaults(S, { fenceL: [[0, 30], [70, 100]], fenceR: [[0, 30], [70, 100]] });
  },
  village(S) {
    S.plot('L', 4, 146, 'garden'); S.plot('R', 4, 146, 'garden');
    const kinds = ['house_red', 'house_white', 'house_dark', 'house_sage'];
    const rowsL = [10, 17, 24, 44, 51, 58, 65, 92, 99, 106, 126, 133], rowsR = [12, 19, 26, 33, 56, 63, 70, 96, 103, 110, 117, 136];
    rowsL.forEach((s, i) => S.add(kinds[(i * 3 + 1) % 4], -18.5, s, { ry: Math.PI / 2 }));
    rowsR.forEach((s, i) => S.add(kinds[(i * 3) % 4], 18.5, s, { ry: -Math.PI / 2 }));
    for (let s = 12; s < 146; s += 25) { S.add('lamp', 8.9, s); S.add('lamp', -8.9, s + 12); }
    for (let i = 0; i < 10; i++) S.add(S.R() < 0.5 ? 'tree' : 'tree_dark', (S.R() < 0.5 ? -1 : 1) * (31 + S.R() * 6), 8 + S.R() * 134, { sc: 0.8 + S.R() * 0.3, ry: S.R() * 6 });
    S.add('church', -70, 80, { ry: Math.PI / 2 }); farm(S, 1, 70, 90);
    defaults(S, { noFence: true });
  },
  dyke(S) { // THE wow moment: up on the dyke, canal and a row of windmills on the left, a sea of tulips on the right
    const L = S.len, fade = s => 1 - smooth((Math.min(s, L - s) - 6) / 24);
    S.L.ditch = fade; S.Rt.ditch = fade;
    S.canal(-47, -32, 8, L - 8); S.canal(-110, -47, 8, 24); S.canal(-110, -47, L - 24, L - 8);
    S.water.push({ x0: -46.7, x1: -32.3, s0: 8.3, s1: L - 8.3 }, { x0: -109.7, x1: -46.0, s0: 8.3, s1: 23.7 }, { x0: -109.7, x1: -46.0, s0: L - 23.7, s1: L - 8.3 });
    S.plot('L', 4, L - 4, 'dyke');
    S.L.bands = [{ x0: 44, x1: 118, col: C.meadow }];
    for (let k = 0; k < 6; k++) S.mill(-23, 40 + k * 44, { dark: k % 2 === 1 });
    S.cows(-1, 40, 250, 6, 60, 105); S.poplars(-1, 30, 270, 52);
    S.add('boat', -39, 128, { y: WATER_Y, ry: Math.PI / 2 }); S.add('boat', -40, 214, { y: WATER_Y, ry: -Math.PI / 2 });
    S.mill(84, 120); S.mill(92, 250, { dark: true });
    S.plot('R', 4, 100, 'tulip', { bw: 5 }); S.plot('R', 102, 198, 'tulip', { bw: 4 }); S.plot('R', 200, L - 4, 'tulip', { bw: 5 });
    S.add('farmhouse', 104, 228, { ry: -Math.PI / 2 }); S.add('tree', 112, 214); S.add('tree_dark', 112, 244);
    defaults(S, { bandsR: 'tulip' });
  },
  canal(S) { // a canal runs beside the road on the right, with boats and willows
    const L = S.len;
    S.canal(21, 44, 8, L - 8); S.canal(44, 110, 8, 24); S.canal(44, 110, L - 24, L - 8);
    S.water.push({ x0: 21.3, x1: 43.7, s0: 8.3, s1: L - 8.3 }, { x0: 43.0, x1: 109.7, s0: 8.3, s1: 23.7 }, { x0: 43.0, x1: 109.7, s0: L - 23.7, s1: L - 8.3 });
    S.plot('R', 4, L - 4, 'grass'); S.Rt.bands = [{ x0: 44, x1: 118, col: C.pasture }];
    for (let s = 30; s < L - 20; s += 34) S.add('willow', 17.0, s, { ry: S.R() * 6 });
    [[28, 40, 1], [37, 82, -1], [28, 126, 1], [36, 168, -1]].forEach(([x, s, d]) => S.add('boat', x, s, { y: WATER_Y, ry: d * Math.PI / 2 }));
    S.add('greenhouse', 70, 60, { ry: Math.PI / 2 }); S.add('greenhouse', 70, 100, { ry: Math.PI / 2 }); S.add('farmhouse', 64, 142, { ry: -Math.PI / 2 });
    S.mill(96, 150);
    S.plot('L', 4, 96, 'tulip'); S.plot('L', 98, 196, 'tulip'); S.L.path = true; S.poplars(-1, 100, 194); farm(S, -1, 66, 60);
    defaults(S);
  },
  finish(S) { // finish over a drawbridge
    S.canal(-110, 110, 43, 57); S.water.push({ x0: -109.7, x1: 109.7, s0: 43.3, s1: 56.7 });
    S.add('deck14', 0, 50, { y: 0, flex: true }); S.rails(40, 60); S.add('drawbridge', 0, 50, { y: 0 });
    S.plot('L', 4, 38, 'tulip'); S.plot('R', 4, 38, 'tulip'); S.plot('L', 62, 96, 'grass'); S.plot('R', 62, 96, 'grass');
    for (let s = 18, i = 0; s <= 36; s += 6, i++) { S.add(i % 2 ? 'flag_pink' : 'flag_nl', 13.2, s, { ry: Math.PI / 2 }); S.add(i % 2 ? 'flag_nl' : 'flag_pink', -13.2, s, { ry: Math.PI / 2 }); }
    S.add('grandstand', 22, 80, { ry: -Math.PI / 2 }); S.add('grandstand', -22, 80, { ry: Math.PI / 2 });
    S.mill(-100, 66, { dark: true }); S.mill(100, 34);
    defaults(S, { fenceL: [[0, 40], [60, 100]], fenceR: [[0, 40], [60, 100]] });
  },
  end(S) {
    S.plot('L', 4, 96, 'tulip'); S.plot('R', 4, 96, 'tulip'); S.treeLineAcross(88);
    defaults(S);
  },
};

function buildSeg(kind) {
  const S = new Seg(kind); KINDS[kind](S);
  const cols = new Set(S.cols);
  for (const c of BASE_COLS) { cols.add(c); cols.add(-c); }
  cols.add(0);
  for (const side of [S.L, S.Rt]) if (side.bands) for (const b of side.bands) for (const e of [b.x0, b.x1]) if (e > 44 && e < 118) { const sg = side === S.L ? -1 : 1; cols.add(sg * (e - 0.05)); cols.add(sg * (e + 0.05)); }
  for (const [side, sg] of [[S.L, -1], [S.Rt, 1]]) if (side.plots.some(p => p.kind === 'tulip' || p.kind === 'soil')) {
    for (let k = NRIDGE; BED0 + k * BEDW < NEAR1; k++) if (k % side.bw === 0) { const e = BED0 + k * BEDW; cols.add(sg * (e - 0.05)); cols.add(sg * (e + 0.05)); }
  }
  S.colList = [...cols].filter(x => Math.abs(x) <= 156).sort((a, b) => a - b);
  S.feat = new Set([...S.rows].filter(s => Math.abs(s / 10 - Math.round(s / 10)) > 1e-6)); // rows that are not on the 10 m grid
  S.rowList = [...S.rows].filter(s => s >= 0 && s <= S.len).sort((a, b) => a - b);
  S.nearRowList = [...new Set([...S.rows, ...S.nearRows])].filter(s => s >= 0 && s <= S.len).sort((a, b) => a - b);
  return S;
}

// ---------- meshes ----------
function terrainChunk(S, s0, s1, part) {
  const inPart = x => part === 'near' ? Math.abs(x) <= SPLIT + 1e-6 : part === 'farL' ? x <= -SPLIT + 1e-6 : x >= SPLIT - 1e-6;
  const grid = s => Math.abs(s / 10 - Math.round(s / 10)) < 1e-6 && Math.round(s) % 20 !== 0 && !S.feat.has(s);
  const rows = (part === 'near' ? S.nearRowList : S.rowList).filter(s => s >= s0 - 1e-6 && s <= s1 + 1e-6 && (part === 'near' || !grid(s) || s === s0 || s === s1)), cols = S.colList.filter(inPart), nc = cols.length, nv = rows.length * nc;
  const pos = new Float32Array(nv * 3), col = new Uint8Array(nv * 4), uv = new Float32Array(nv * 2), idx = [];
  rows.forEach((s, i) => cols.forEach((x, j) => {
    const v = i * nc + j, { y, c } = S.at(x, s);
    pos.set([x, y, -s], v * 3); uv.set([x / 10, s / 10], v * 2);
    col.set([Math.round(c[0] * 255), Math.round(c[1] * 255), Math.round(c[2] * 255), 255], v * 4);
  }));
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < nc - 1; j++) { const a = i * nc + j, b = a + 1, c = a + nc, d = c + 1; idx.push(a, b, d, a, d, c); }
  return { pos, col, uv, idx: new Uint16Array(idx) };
}
function waterMesh(rects, s0, s1) {
  const pos = [], uv = [], idx = [];
  for (const r of rects) {
    const a = Math.max(r.s0, s0), b = Math.min(r.s1, s1); if (b - a < 0.05) continue;
    const n = Math.max(1, Math.ceil((b - a) / 8)), base = pos.length / 3;
    for (let i = 0; i <= n; i++) { const s = a + (b - a) * i / n; for (const x of [r.x0, r.x1]) { pos.push(x, WATER_Y, -s); uv.push(x / 12, s / 12); } }
    for (let i = 0; i < n; i++) { const p = base + i * 2; idx.push(p, p + 1, p + 3, p, p + 3, p + 2); }
  }
  if (!pos.length) return null;
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}
// road: asphalt, gutter and real curbs (15-17 cm, chamfered); u = x / 7.4 (mirrored repeat), v = s / 8
const CURB = [[6.6, 0], [6.72, -0.02], [6.85, 0], [6.88, 0.14], [6.93, 0.17], [7.30, 0.17], [7.35, 0.14], [7.38, -0.05]];
function roadMesh(L) {
  const pos = [], nor = [], uv = [], idx = [], rows = []; for (let s = 0; s < L - 1e-6; s += 4) rows.push(s); rows.push(L); // 4 m rows: the chord on the tightest turn (R 250 m) is 8 mm off the curve
  const strip = (pts, us, normal, flip) => {
    const base = pos.length / 3, nc = pts.length;
    rows.forEach(s => pts.forEach(([x, y], j) => { pos.push(x, y, -s); nor.push(...normal); uv.push(us[j], s / 8); }));
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < nc - 1; j++) { const a = base + i * nc + j, b = a + 1, c = a + nc, d = c + 1; if (flip) idx.push(a, d, b, a, c, d); else idx.push(a, b, d, a, d, c); }
  };
  strip([[-6.6, 0], [0, 0], [6.6, 0]], [-6.6, 0, 6.6].map(x => x / 7.4), [0, 1, 0], false);
  let run = 0; const curbLen = []; for (let i = 0; i < CURB.length; i++) { if (i > 2) run += Math.hypot(CURB[i][0] - CURB[i - 1][0], CURB[i][1] - CURB[i - 1][1]); curbLen.push(run); }
  const total = run, uOf = i => i <= 2 ? CURB[i][0] / 7.4 : (6.85 + (curbLen[i] / total) * 0.52) / 7.4;
  for (let i = 0; i < CURB.length - 1; i++) {
    const [xa, ya] = CURB[i], [xb, yb] = CURB[i + 1], dx = xb - xa, dy = yb - ya, l = Math.hypot(dx, dy), n = [-dy / l, dx / l, 0];
    strip([[xa, ya], [xb, yb]], [uOf(i), uOf(i + 1)], n, false);
    strip([[-xa, ya], [-xb, yb]], [-uOf(i), -uOf(i + 1)], [-n[0], n[1], 0], true);
  }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}
function skyDome() { // unit hemisphere (+ a skirt 15 degrees below the horizon), faces inward
  const pos = [], uv = [], idx = [], NS = 48, els = [-15, -4, 0, 3, 7, 12, 18, 26, 36, 48, 62, 76, 90];
  els.forEach(e => { for (let i = 0; i <= NS; i++) { const a = i / NS * Math.PI * 2, el = e * Math.PI / 180; pos.push(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)); uv.push(i / NS, (e + 15) / 105); } });
  for (let r = 0; r < els.length - 1; r++) for (let i = 0; i < NS; i++) { const a = r * (NS + 1) + i, b = a + 1, c = a + NS + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}
export const RING_H = 16, RING_Y0 = -1.3;
function horizonRing() { // unit-radius ring, y in metres from 0 to RING_H, faces inward
  const pos = [], uv = [], idx = [], NS = 96;
  for (let i = 0; i <= NS; i++) { const a = i / NS * Math.PI * 2; for (const v of [0, 1]) { pos.push(Math.cos(a), v * RING_H, Math.sin(a)); uv.push(i / NS * 2, v); } }
  for (let i = 0; i < NS; i++) { const a = i * 2; idx.push(a, a + 3, a + 1, a, a + 2, a + 3); }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}
function farDisc() {
  const pos = [0, 0, 0], nor = [0, 1, 0], col = [], idx = [], NS = 48, g = A('#6fa850', 1); col.push(...g.map(v => Math.round(v * 255)), 255);
  for (let i = 0; i <= NS; i++) { const a = i / NS * Math.PI * 2; pos.push(Math.cos(a), 0, Math.sin(a)); nor.push(0, 1, 0); col.push(...g.map(v => Math.round(v * 255)), 255); }
  for (let i = 1; i <= NS; i++) idx.push(0, i + 1, i);
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), col: new Uint8Array(col), idx: new Uint16Array(idx) };
}

// ---------- textures ----------
const FOG = [0xbf / 255, 0xe3 / 255, 0xf2 / 255];
async function webp(w, h, ch, fn, q = 90) {
  const buf = Buffer.alloc(w * h * ch);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = fn(x, y), o = (y * w + x) * ch; for (let k = 0; k < ch; k++) buf[o + k] = Math.round(clamp(c[k], 0, 1) * 255); }
  return sharp(buf, { raw: { width: w, height: h, channels: ch } }).webp({ quality: q, alphaQuality: 100, effort: 6 }).toBuffer();
}
function roadTexel(x, y) { // 1024 x 1024: x across (0..7.4 m), y along (0..8 m)
  const X = x / 1024 * 7.4, S = y / 128;
  const h = hashf(x, y, 11), n2 = vnoise(x / 24, y / 32, 1000, 32, 3) - 0.5, n3 = vnoise(x / 96, y / 128, 1000, 8, 5) - 0.5;
  if (X < 6.6) {
    let v = 1 + (h - 0.5) * 0.10 + n2 * 0.07 + n3 * 0.07;
    if (h < 0.012) v += 0.12; else if (h > 0.99) v -= 0.10;
    if (S >= 7.4) v += 0.05; // one faint band every 8 m
    if (X > 6.56) v *= 0.75;
    return [0.353 * v, 0.333 * v, 0.376 * v];
  }
  if (X < 6.85) { const v = 1 + (h - 0.5) * 0.08 + n2 * 0.05; return [0.47 * v, 0.46 * v, 0.44 * v].map((c, i) => X < 6.62 ? c * 0.6 : c); }
  if (X < 7.37) {
    const blk = Math.floor(S / 0.5), inb = S - blk * 0.5, v = (1 + (h - 0.5) * 0.06 + n2 * 0.04) * (inb < 0.016 ? 0.72 : 1) * (X < 6.875 ? 0.82 : 1);
    const c = blk % 2 ? [0.63, 0.62, 0.60] : [0.65, 0.21, 0.39];
    return c.map(k => k * v);
  }
  return [0.33, 0.32, 0.31];
}
export const FLAT_UV = [4 / 512, 4 / 512], DETAIL_MEAN = 0.88;
function detailTexel(x, y) { // 512 x 512, tiles every 10 m; the 8 x 8 corner is flat (props merged into the terrain sample it)
  if (x < 8 && y < 8) return [DETAIL_MEAN, DETAIL_MEAN, DETAIL_MEAN * 0.98];
  const v = 0.88 + (vnoise(x / 16, y / 16, 32, 32, 21) - 0.5) * 0.14 + (vnoise(x / 4, y / 4, 128, 128, 22) - 0.5) * 0.12 + (hashf(x, y, 23) - 0.5) * 0.09;
  const g = clamp(v, 0.66, 1); return [g, g, g * 0.98];
}
function waterTexel(x, y) { // 256 x 256 unlit
  const n = vnoise(x / 32, y / 8, 8, 32, 31), m = vnoise(x / 8, y / 4, 32, 64, 32);
  let c = [0.40 + (n - 0.5) * 0.10, 0.57 + (n - 0.5) * 0.10, 0.64 + (n - 0.5) * 0.08];
  if (m > 0.78) c = mix(c, [0.70, 0.84, 0.90], (m - 0.78) * 3);
  return c;
}
const HOR = FOG, ZEN = [0.30, 0.58, 0.86];
function skyTexel(x, y) { // 1024 x 256, v = (elevation + 15) / 105
  const el = -15 + y / 255 * 105; if (el <= 0) return HOR;
  let c = mix(HOR, ZEN, Math.pow(el / 90, 0.55));
  if (el > 1 && el < 48) {
    const u = x / 1024, fb = 0.55 * vnoise(u * 12, el / 5, 12, 1000, 41) + 0.3 * vnoise(u * 24, el / 2.5, 24, 1000, 42) + 0.15 * vnoise(u * 48, el / 1.2, 48, 1000, 43);
    const fade = smooth((el - 1) / 6) * (1 - smooth((el - 28) / 20)), dens = smooth((fb - 0.5) / 0.14) * fade;
    if (dens > 0) { const lit = mix([0.80, 0.86, 0.92], [0.97, 0.975, 0.98], clamp((fb - 0.5) * 5, 0, 1)); c = mix(c, mix(lit, HOR, (1 - smooth(el / 10)) * 0.5), dens); }
  }
  return c;
}
function ringTexel() { // 2048 x 128 RGBA silhouettes of far tree lines, mills and farms
  const W = 2048, H = 128, PXM = H / RING_H, img = new Float32Array(W * H * 4), R = rng(777);
  const far = mix(FOG, [0.30, 0.44, 0.36], 0.24), near = mix(FOG, [0.26, 0.40, 0.30], 0.34), mill = mix(FOG, [0.22, 0.26, 0.30], 0.36);
  const put = (x, y, c) => { x = ((x % W) + W) % W; if (y < 0 || y >= H) return; const o = (y * W + x) * 4; img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]; img[o + 3] = 1; };
  const disc = (cx, cy, r, c) => { for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) put(x, y, c); };
  const line = (x0, y0, x1, y1, w, c) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2); for (let i = 0; i <= n; i++) disc(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, w, c); };
  for (let x = 0; x < W; x++) for (let y = 0; y < 3 * PXM; y++) put(x, y, far);
  for (let x = 0; x < W; x += 3 + R() * 5) { const h = (2.6 + 2.2 * vnoise(x / 64, 0, 32, 1, 5)) * PXM; disc(x, 1.3 * PXM + h * 0.6, h * 0.45, far); }
  for (let x = 0; x < W; x += 9 + R() * 30) if (R() < 0.5) { const h = (7 + R() * 4) * PXM; for (let y = 0; y < h; y++) { const w = 2.2 * Math.sin(Math.PI * Math.min(1, y / h + 0.05)); for (let k = -w; k <= w; k++) put(Math.round(x + k), Math.round(1.3 * PXM + y), near); } }
  for (let x = 40; x < W; x += 140 + R() * 220) { // farms
    const w = (14 + R() * 10), h = (4 + R() * 2) * PXM, by = 1.3 * PXM;
    for (let y = 0; y < h; y++) { const ww = y < h * 0.45 ? w : w * (1 - (y - h * 0.45) / (h * 0.55)); for (let k = -ww / 2; k <= ww / 2; k++) put(Math.round(x + k), Math.round(by + y), near); }
  }
  for (let x = 90; x < W; x += 230 + R() * 260) { // mills
    const by = 1.3 * PXM, h = 11 * PXM; for (let y = 0; y < h; y++) { const w = lerp(4.5, 2.0, y / h); for (let k = -w; k <= w; k++) put(Math.round(x + k), Math.round(by + y), mill); }
    const hy = by + h + 1, a = R() * Math.PI, r = 8 * PXM;
    for (let k = 0; k < 4; k++) { const t = a + k * Math.PI / 2; line(x, hy, x + Math.cos(t) * r * 0.5, hy + Math.sin(t) * r, 1.0, mill); }
  }
  return (x, y) => { const o = (y * W + x) * 4; return [img[o], img[o + 1], img[o + 2], img[o + 3]]; };
}

// ---------- write the glTF ----------
async function main() {
  const doc = new Document(); doc.getRoot().getAsset().generator = 'build_tulips.mjs (Race Your Flag)';
  const buf = doc.createBuffer('main');
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const unlitExt = doc.createExtension(KHRMaterialsUnlit);
  const acc = (type, arr, norm = false) => doc.createAccessor().setType(type).setArray(arr).setNormalized(norm).setBuffer(buf);
  const tex = async (name, w, h, ch, fn, q) => doc.createTexture(name).setImage(new Uint8Array(await webp(w, h, ch, fn, q))).setMimeType('image/webp').setURI(name + '.webp');
  const setTex = (mat, t, wrapS = TextureInfo.WrapMode.REPEAT, wrapT = TextureInfo.WrapMode.REPEAT) => { mat.setBaseColorTexture(t); mat.getBaseColorTextureInfo().setWrapS(wrapS).setWrapT(wrapT).setMinFilter(TextureInfo.MinFilter.LINEAR_MIPMAP_LINEAR).setMagFilter(TextureInfo.MagFilter.LINEAR); return mat; };

  const mRoad = setTex(doc.createMaterial('road').setMetallicFactor(0).setRoughnessFactor(1), await tex('road', 1024, 1024, 3, roadTexel, 92), TextureInfo.WrapMode.MIRRORED_REPEAT);
  const mTerrain = setTex(doc.createMaterial('terrain').setMetallicFactor(0).setRoughnessFactor(1), await tex('grass_detail', 512, 512, 3, detailTexel, 88));
  const mWater = setTex(doc.createMaterial('water').setMetallicFactor(0).setRoughnessFactor(1), await tex('water', 256, 256, 3, waterTexel, 88)); mWater.setExtension('KHR_materials_unlit', unlitExt.createUnlit());
  const mProps = doc.createMaterial('props').setMetallicFactor(0).setRoughnessFactor(1);
  const mSky = setTex(doc.createMaterial('sky').setMetallicFactor(0), await tex('sky', 1024, 256, 3, skyTexel, 90), TextureInfo.WrapMode.REPEAT, TextureInfo.WrapMode.CLAMP_TO_EDGE); mSky.setExtension('KHR_materials_unlit', unlitExt.createUnlit());
  const rt = ringTexel();
  const mRing = setTex(doc.createMaterial('horizon').setMetallicFactor(0).setAlphaMode('MASK').setAlphaCutoff(0.5).setDoubleSided(false), await tex('horizon', 2048, 128, 4, rt, 92), TextureInfo.WrapMode.REPEAT, TextureInfo.WrapMode.CLAMP_TO_EDGE); // clamp: no line at the top edge
  mRing.setExtension('KHR_materials_unlit', unlitExt.createUnlit());
  const mFar = doc.createMaterial('farground').setMetallicFactor(0).setRoughnessFactor(1);

  const scene = doc.createScene('TulipDykes');
  // library of props
  const LIB = doc.createNode('LIB').setTranslation([420, 0, 0]); scene.addChild(LIB);
  const lib = {}; let lx = 0;
  const geoMesh = (name, g, mat) => {
    const n = g.count, col = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) col.set([Math.round(clamp(g.C[i * 3], 0, 1) * 255), Math.round(clamp(g.C[i * 3 + 1], 0, 1) * 255), Math.round(clamp(g.C[i * 3 + 2], 0, 1) * 255), 255], i * 4);
    const prim = doc.createPrimitive().setMaterial(mat).setAttribute('POSITION', acc('VEC3', new Float32Array(g.P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(g.N))).setAttribute('COLOR_0', acc('VEC4', col, true));
    return doc.createMesh(name).addPrimitive(prim);
  };
  let tris = 0;
  for (const name of Object.keys(PROPS)) { const g = PROPS[name](); tris += g.count / 3; lib[name] = geoMesh(name, g, mProps); LIB.addChild(doc.createNode('lib_' + name).setMesh(lib[name]).setTranslation([lx, 0, 0])); lx += 30; }
  const roads = {};
  for (const L of [50, 100]) {
    const r = roadMesh(L);
    roads[L] = doc.createMesh('road_' + L).addPrimitive(doc.createPrimitive().setMaterial(mRoad).setAttribute('POSITION', acc('VEC3', r.pos)).setAttribute('NORMAL', acc('VEC3', r.nor)).setAttribute('TEXCOORD_0', acc('VEC2', r.uv)).setIndices(acc('SCALAR', r.idx)));
    LIB.addChild(doc.createNode('lib_road_' + L).setMesh(roads[L]).setTranslation([lx, 0, 0])); lx += 30;
  }
  // segments
  const SEGS = doc.createNode('SEGMENTS'); scene.addChild(SEGS);
  let z = 0; const stats = [];
  for (const kind of Object.keys(SEG_LEN)) {
    const S = buildSeg(kind), node = doc.createNode('seg_' + kind).setTranslation([0, 0, -z]).setExtras({ len: S.len }); SEGS.addChild(node);
    let segTris = 0;
    for (let s0 = 0, k = 0; s0 < S.len; s0 += CHUNK, k++) {
      const s1 = Math.min(S.len, s0 + CHUNK), mesh = doc.createMesh(`ch_${kind}_${k}`);
      for (const part of ['near', 'farL', 'farR']) { // near the road / far left / far right, so the far parts can be culled
        const t = terrainChunk(S, s0, s1, part);
        mesh.addPrimitive(doc.createPrimitive().setMaterial(mTerrain).setAttribute('POSITION', acc('VEC3', t.pos)).setAttribute('COLOR_0', acc('VEC4', t.col, true)).setAttribute('TEXCOORD_0', acc('VEC2', t.uv)).setIndices(acc('SCALAR', t.idx)));
        segTris += t.idx.length / 3;
      }
      const w = waterMesh(S.water, s0, s1);
      if (w) mesh.addPrimitive(doc.createPrimitive().setMaterial(mWater).setAttribute('POSITION', acc('VEC3', w.pos)).setAttribute('TEXCOORD_0', acc('VEC2', w.uv)).setIndices(acc('SCALAR', w.idx)));
      node.addChild(doc.createNode(`ch_${k}`).setMesh(mesh).setExtras({ s0, s1 }));
      node.addChild(doc.createNode(`rd_${k}`).setMesh(roads[s1 - s0]).setTranslation([0, 0, -s0]).setExtras({ s0, s1 }));
    }
    S.inst.forEach((it, i) => {
      const n = doc.createNode(`i_${it.p}_${i}`).setMesh(lib[it.p]).setTranslation([it.x, it.y, -it.s]).setRotation([0, Math.sin(it.ry / 2), 0, Math.cos(it.ry / 2)]);
      if (it.sc !== 1) n.setScale([it.sc, it.sc, it.sc]);
      const ex = { p: it.p }; if (it.flex) ex.flex = 1; if (it.spin) ex.spin = 1; n.setExtras(ex);
      node.addChild(n);
    });
    stats.push(`${kind}: ${S.len} m, ${S.colList.length} cols x ${S.rowList.length} rows, terrain ${segTris} tris, ${S.inst.length} props`);
    z += S.len + 40;
  }
  // environment: sky dome, horizon ring, far ground (unit size, scaled by the game)
  const ENV = doc.createNode('ENV').setTranslation([0, 0, 700]); scene.addChild(ENV); // kept away from the segments so Blender's view is clear
  const sd = skyDome(), hr = horizonRing(), fd = farDisc();
  ENV.addChild(doc.createNode('sky_dome').setScale([400, 400, 400]).setMesh(doc.createMesh('sky_dome').addPrimitive(doc.createPrimitive().setMaterial(mSky).setAttribute('POSITION', acc('VEC3', sd.pos)).setAttribute('TEXCOORD_0', acc('VEC2', sd.uv)).setIndices(acc('SCALAR', sd.idx)))));
  ENV.addChild(doc.createNode('horizon_ring').setTranslation([0, RING_Y0, 0]).setScale([330, 1, 330]).setMesh(doc.createMesh('horizon_ring').addPrimitive(doc.createPrimitive().setMaterial(mRing).setAttribute('POSITION', acc('VEC3', hr.pos)).setAttribute('TEXCOORD_0', acc('VEC2', hr.uv)).setIndices(acc('SCALAR', hr.idx)))));
  ENV.addChild(doc.createNode('far_ground').setTranslation([0, -1.3, 0]).setScale([450, 1, 450]).setMesh(doc.createMesh('far_ground').addPrimitive(doc.createPrimitive().setMaterial(mFar).setAttribute('POSITION', acc('VEC3', fd.pos)).setAttribute('NORMAL', acc('VEC3', fd.nor)).setAttribute('COLOR_0', acc('VEC4', fd.col, true)).setIndices(acc('SCALAR', fd.idx)))));

  const io = new NodeIO().registerExtensions([EXTTextureWebP, KHRMaterialsUnlit]).setVertexLayout(VertexLayout.SEPARATE);
  const glb = await io.writeBinary(doc);
  mkdirSync(dirname(OUT), { recursive: true }); writeFileSync(OUT, glb);
  console.log(stats.join('\n'));
  console.log(`props library: ${Object.keys(PROPS).length} props, ${tris} tris`);
  console.log(`wrote ${OUT} (${(glb.length / 1048576).toFixed(2)} MB)`);
}
main().catch(e => { console.error(e); process.exit(1); });
