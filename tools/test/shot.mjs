#!/usr/bin/env node
/* Race Your Flag: visual test harness.
   Boots the real game (index.html, never changed on disk) in headless Chromium, gets past the
   "Coming soon" gate and the first-visit tutorial, and saves screenshots of the home screen, a race,
   a clean fly-over of a track or one hero in isolation.

     node tools/test/shot.mjs <home|race|fly|hero|list|eval> [flags] --out <dir>

   Full usage, how it works and the known limits: tools/test/README.md */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFile, execFileSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const CACHE = path.join(HERE, '.cache');
const MODES = ['home', 'race', 'fly', 'hero', 'list', 'eval'];

/* =========================================================
   command line
   ========================================================= */
function parseArgs(argv) {
  const o = { _: [], map: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const eq = a.indexOf('=');
    let k, v;
    if (eq > 0) { k = a.slice(2, eq); v = a.slice(eq + 1); }
    else { k = a.slice(2); const n = argv[i + 1]; if (n !== undefined && !/^--[a-zA-Z]/.test(n)) { v = n; i++; } else v = true; }
    if (k === 'map') o.map.push(String(v)); else o[k] = v;
  }
  return o;
}
const A = parseArgs(process.argv.slice(2));
const MODE = A._[0];
const num = (v, d) => { if (v === undefined || v === true) return d; const n = Number(v); if (!Number.isFinite(n)) fail(`"${v}" is not a number`); return n; };
const list = (v, d) => (v === undefined || v === true ? d : String(v).split(',').map(s => s.trim()).filter(Boolean));
const nums = (v, d) => list(v, d.map(String)).map(s => { const n = Number(s); if (!Number.isFinite(n)) fail(`"${s}" is not a number`); return n; });
const str = (v, d) => (v === undefined || v === true ? d : String(v));
const flag = v => v !== undefined && v !== false && v !== 'false' && v !== '0';

const errors = [];      // everything that went wrong: page errors, console errors, harness errors
const notes = [];       // things worth knowing that are not errors
let fatal = false;      // makes the exit code non-zero
const files = [];
const stats = {};
let finished = false;

function log(...a) { console.error('[shot]', ...a); }
function fail(msg) { errors.push('harness: ' + msg); fatal = true; throw new Stop(msg); }
class Stop extends Error {}

const USAGE = `Race Your Flag visual test harness
  node tools/test/shot.mjs home --hero <id> [--move <clip>] [--frames 0.2,0.8,1.5] [--rot <rad>] [--crop hero|preview]
  node tools/test/shot.mjs race --track <theme> --hero <id> --at 20,300,700 [--lane 1..4] [--bots 0..7] [--warm 0.8]
  node tools/test/shot.mjs fly  --track <theme> --at 0,150,300 [--view chase,side,top,wide] [--h 4.2] [--back 9] [--dist 25] [--left] [--no-course] [--no-fog]
  node tools/test/shot.mjs hero --hero <id> --clip <name> [--frames 0,0.3,0.6] [--view front,side,back,34,face,face34,face34l,faceside,facehead,facehead34,hands] [--variant home|race] [--model file.glb] [--bg 808080]
  node tools/test/shot.mjs list            (heroes, tracks and clips the game knows, as JSON)
  node tools/test/shot.mjs eval --code "<js>"   (run an expression inside the game's own scope)
 every mode: --out <dir> --w 430 --h 900 --dpr 1 (--vw/--vh also work; in fly mode --h is the camera height)
             --stats --sheet --strict --seed 1 --fps 30 --timeout 60000 --offline --desktop --gpu --country HTI
             --map <url path>=<local file> (repeatable) --query "studio=1" --verbose
 see tools/test/README.md`;

/* =========================================================
   tiny static server for the repo root
   ========================================================= */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.avif': 'image/avif',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};
const mimeOf = f => MIME[path.extname(f).toLowerCase()] || 'application/octet-stream';
const missing = new Set();
function startServer() {
  const srv = http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); res.end(); return; }
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
    fs.stat(file, (e, st) => {
      if (e || !st.isFile()) { missing.add(p); res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return; }
      const head = { 'content-type': mimeOf(file), 'cache-control': 'no-store', 'accept-ranges': 'bytes' };
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (m && (m[1] || m[2])) {
        let a = m[1] ? +m[1] : st.size - +m[2], b = m[1] && m[2] ? +m[2] : st.size - 1;
        a = Math.max(0, a); b = Math.min(st.size - 1, b);
        if (a > b) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); res.end(); return; }
        res.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': b - a + 1 });
        if (req.method === 'HEAD') res.end(); else fs.createReadStream(file, { start: a, end: b }).pipe(res);
        return;
      }
      res.writeHead(200, { ...head, 'content-length': st.size });
      if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).pipe(res);
    });
  });
  return new Promise((ok, no) => { srv.on('error', no); srv.listen(0, '127.0.0.1', () => ok(srv)); });
}

/* =========================================================
   Playwright (installed globally: ESM import does not look in NODE_PATH, require does)
   ========================================================= */
async function loadPlaywright() {
  try { return await import('playwright'); } catch (e) { /* next */ }
  const req = createRequire(import.meta.url);
  try { return req('playwright'); } catch (e) { /* next */ }
  const roots = (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean);
  try { roots.push(execFileSync('npm', ['root', '-g'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch (e) { /* no npm */ }
  for (const r of roots) { try { return req(path.join(r, 'playwright')); } catch (e) { /* next */ } }
  fail('Playwright was not found (tried import, require, NODE_PATH and `npm root -g`). Install it with: npm i -g playwright');
}

/* =========================================================
   requests: the page only ever talks to this machine
   ========================================================= */
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const hostDown = new Set();
// Google Fonts only (public font files, nothing about the player is sent): fetched once with curl
// (it follows the HTTPS proxy settings of this machine) and kept in tools/test/.cache
function cachedFetch(url) {
  const key = crypto.createHash('sha1').update(url).digest('hex'), f = path.join(CACHE, key), meta = f + '.json';
  if (fs.existsSync(f) && fs.existsSync(meta)) { try { return Promise.resolve({ body: fs.readFileSync(f), type: JSON.parse(fs.readFileSync(meta, 'utf8')).type }); } catch (e) { /* refetch */ } }
  const host = new URL(url).hostname;
  if (flag(A.offline) || hostDown.has(host)) return Promise.resolve(null);
  fs.mkdirSync(CACHE, { recursive: true });
  const tmp = `${f}.tmp${process.pid}`;
  return new Promise(ok => execFile('curl', ['-sS', '-L', '--fail', '--max-time', '10', '-A', UA, '-o', tmp, '-w', '%{content_type}', url], { timeout: 15000 }, (e, so) => {
    if (e) { hostDown.add(host); try { fs.unlinkSync(tmp); } catch (_) { /* none */ } notes.push(`${host} could not be reached: fonts fall back to the system ones`); ok(null); return; }
    const type = String(so || '').trim() || 'application/octet-stream';
    try { fs.renameSync(tmp, f); fs.writeFileSync(meta, JSON.stringify({ url, type })); ok({ body: fs.readFileSync(f), type }); } catch (_) { ok(null); }
  }));
}
function firstFile(...c) { for (const f of c) if (fs.existsSync(f)) return f; return null; }
// counts what three.js is still loading (GLBs, textures), so the harness can wait for it in a generic way
const THREE_HOOK = `
;(function(){try{var M=THREE.DefaultLoadingManager,s=M.itemStart,e=M.itemEnd,x=M.itemError,L=window.__ryfLoad={pending:0,started:0,last:Date.now(),errors:[]};
M.itemStart=function(u){L.pending++;L.started++;L.last=Date.now();return s.call(M,u);};
M.itemEnd=function(u){L.pending=Math.max(0,L.pending-1);L.last=Date.now();return e.call(M,u);};
M.itemError=function(u){L.errors.push(String(u).slice(0,200));return x.call(M,u);};}catch(_){}})();`;
// The game's code lives inside one closure. This one line, added to the copy of index.html that the
// browser receives (the file on disk is not touched), lets the harness run code inside that closure.
const EVAL_HOOK = 'window.__ryf=function(__c){return eval(__c);};';
function patchIndex(html) {
  const at = html.search(/GLTFLoader[^"']*\.js["']\s*>\s*<\/script>/);
  const re = /<script>\s*\(function\(\)\{\s*'use strict';/g;
  re.lastIndex = Math.max(0, at);
  const m = re.exec(html);
  if (!m) throw new Error("could not find the game's main script (expected \"<script>(function(){'use strict';\" after the GLTFLoader tag): update patchIndex() in tools/test/shot.mjs");
  const cut = m.index + m[0].length;
  return html.slice(0, cut) + EVAL_HOOK + html.slice(cut);
}

/* =========================================================
   code that runs inside the page
   ========================================================= */
// before any of the game's scripts: saved choices, a repeatable Math.random and a clock the harness can hold
function initScript(cfg) {
  try { for (const k in cfg.ls) localStorage.setItem(k, cfg.ls[k]); } catch (e) { /* private mode */ }
  if (cfg.seed) {
    let a = cfg.seed >>> 0;
    Math.random = function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    window.__ryfSeed = n => { a = n >>> 0; };
  }
  // requestAnimationFrame: normal until C.manual is set; after that the game's loop only runs when
  // the harness calls C.step(ms), with a made-up time. Animations then advance by exact amounts.
  const real = window.requestAnimationFrame.bind(window);
  const C = window.__ryfClock = { manual: false, now: 0, q: [], errs: [], real };
  window.requestAnimationFrame = function (cb) { if (C.manual) { C.q.push(cb); return C.q.length; } return real(ts => { C.now = ts; cb(ts); }); };
  C.step = function (ms) { C.now += ms; const q = C.q; C.q = []; for (const cb of q) { try { cb(C.now); } catch (e) { C.errs.push(String(e && e.stack || e)); } } };
  try { if (window.speechSynthesis) window.speechSynthesis.speak = function () {}; } catch (e) { /* no speech */ }
}

// Evaluated INSIDE the game's closure (through window.__ryf), so every name below that is not
// defined here (THEMES, W, Hf, heading, buildWorld, HERO3D, pv, poseRunner ...) is the game's own.
/* eslint-disable no-undef */
function installHelpers() {
  const C = window.__ryfClock, H = window.__h = {};
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  H.heroOut0 = HERO_OUT.slice();
  H.table = () => {
    const h3 = {}; for (const k in HERO3D) { const e = HERO3D[k]; h3[k] = { url: e.url, rig: !!e.rig, hd: e.hd || null, toon: !!e.toon, hdModel: !!e.hdModel }; }
    const home = {}; for (const k in HOME) home[k] = { idle: HOME[k].idle, moves: HOME[k].moves.slice() };
    return { build: [...document.querySelectorAll('span')].map(e => e.textContent).find(t => /^build \d+$/.test(t)) || '', heroes: CHAR_IDS.slice(), heroOut: H.heroOut0.slice(), hero3d: h3, home, emotes: EMOTES.slice(),
      tracks: THEMES.map(t => ({ id: t.id, name: t.name, turns: (t.turns || []).length, weather: t.weather, side: t.side })), lanes: LANES.slice(), trackLength: TRACK, base: BASE,
      clips: ANIM.data ? ANIM.data.clips.map(c => c.n) : null, homeClips: ANIM.home ? ANIM.home.clips.map(c => c.n) : null };
  };
  H.gate = () => { const g = $('gate'); return { gated: GATED, hidden: !g || g.hidden, msg: g ? $('gateMsg').textContent : '', state, authReady: AUTH.ready, authOn: AUTH.on }; };
  // the gate: the game hides it for accounts on its developer list, so say this is one (in this page only)
  H.openGate = () => { AUTH.dev = true; renderGate(); try { renderDevBox(); } catch (e) { /* not there */ } const b = document.getElementById('boot'); if (b) b.remove(); return H.gate(); };
  H.info = R => { const i = (R || renderer).info; return { calls: i.render.calls, triangles: i.render.triangles, points: i.render.points, lines: i.render.lines, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs ? i.programs.length : 0 }; };
  H.loading = () => { const L = window.__ryfLoad || { pending: 0, last: 0, errors: [] }; let busy = 0; for (const k in HERO3D) if (HERO3D[k].busy) busy++; return { pending: L.pending, idleMs: Date.now() - L.last, heroBusy: busy, animBusy: !!(ANIM.busy || ANIM.homeBusy), errors: L.errors.slice() }; };
  H.manual = () => { C.manual = true; return true; };
  H.queued = () => C.q.length;
  H.step = (n, ms) => { for (let i = 0; i < n; i++) C.step(ms); return C.errs.splice(0); };
  H.present = () => new Promise(ok => C.real(() => C.real(() => ok(true))));
  // time for n frames; reading one pixel back makes the software renderer finish each frame first
  H.timeIt = (n, fn, alsoPreview) => {
    const ctx = [renderer.getContext()].concat(alsoPreview ? [pv.r.getContext()] : []), px = new Uint8Array(4), t = [];
    for (let i = 0; i < n; i++) { const a = performance.now(); fn(); ctx.forEach(gl => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)); t.push(performance.now() - a); }
    t.sort((a, b) => a - b); const r = x => Math.round(x * 10) / 10; return { medianMs: r(t[n >> 1]), minMs: r(t[0]), maxMs: r(t[n - 1]), frames: n, gl: 'software (SwiftShader): compare runs with each other, not with a phone' };
  };
  H.frameTime = n => H.timeIt(n, () => C.step(0), true);
  // hide every page layer except the 3D canvas (fly and hero modes)
  H.clean = () => {
    if (!document.getElementById('ryfClean')) { const s = document.createElement('style'); s.id = 'ryfClean'; s.textContent = 'body.ryf-clean>*:not(.ryf-keep),.ryf-hide{visibility:hidden!important;pointer-events:none!important}'; document.head.appendChild(s); }
    let el = renderer.domElement;
    while (el && el !== document.body) { const p = el.parentNode; if (!p) break; if (p === document.body) el.classList.add('ryf-keep'); else [...p.children].forEach(c => { if (c !== el) c.classList.add('ryf-hide'); }); el = p; }
    document.body.classList.add('ryf-clean'); return true;
  };
  // a hero that is not switched on yet is added to the launch list in this page only
  H.useHero = (hero, forceRig) => {
    if (!CHAR_IDS.includes(hero)) throw new Error(`unknown hero "${hero}". Heroes: ${CHAR_IDS.join(' ')}`);
    const out = { patchedHeroOut: false, patchedHero3d: false };
    if (!HERO_OUT.includes(hero)) { HERO_OUT.push(hero); out.patchedHeroOut = true; }
    if (forceRig && !HERO3D[hero]) { HERO3D[hero] = { url: 'models/' + hero + '.glb', rig: true }; out.patchedHero3d = true; }
    if (selChar !== hero) { selChar = hero; store.set('flagdash-char', hero); }
    return out;
  };
  // which model a hero uses: the detailed home model when there is one and it loaded, else the race model
  H.wantKey = (hero, home, skin) => {
    const base = rigKeyFor(hero, skin), c = [];
    if (home && base === hero && HERO3D[hero + '@hd']) c.push(hero + '@hd');
    c.push(base);
    for (const k of c) if (HERO3D[k] && !HERO3D[k].fail) return k;
    return null;
  };
  H.modelState = (m, want) => {
    const E = want ? HERO3D[want] : null, failed = Object.keys(HERO3D).filter(k => HERO3D[k].fail);
    if (!E) return { ok: true, model: 'procedural', key: null, failed };
    if (!hero3dReady(E)) { loadHero3D(want); return { ok: false, key: want, busy: !!E.busy, animsOk: !!ANIM.ok, failed }; }
    const on = !!(m && ((m.rig && m.rig.key === want) || m.glb));
    return { ok: on, key: want, model: E.rig ? 'rig' : 'auto-skinned', hd: !!E.hdModel, toon: !!(E.toon || TOON.all), failed };
  };

  /* ---------- home ---------- */
  H.homeSetup = o => {
    const p = H.useHero(o.hero, o.forceRig);
    if (state !== 'menu') toMenu('desk');
    if (pickOpen) closePicker();
    loadAnims(); loadHomeAnims();
    refreshMenu(null);      // draws the dock and card again and rebuilds the preview with this hero
    pv.autoT = 1e9;         // no random moves on their own
    return p;
  };
  H.homeReady = hero => {
    const r = pv.runner, m = r && r.m, want = H.wantKey(hero, true, skinById(mySkinId()));
    const s = H.modelState(m, want);
    if (s.ok && want && HERO3D[want].rig) { if (!ANIM.home) { loadHomeAnims(); s.ok = false; s.why = 'models/anims_home.json'; } else { homeAttach(r); s.ok = !!m.rig.homeOk; } }
    s.selChar = selChar; if (selChar !== hero) s.ok = false;
    if (s.ok && m.rig) s.clips = Object.keys(m.rig.acts);
    return s;
  };
  H.homeStart = o => {
    const r = pv.runner, R = r.m.rig; pv.autoT = 1e9; r.emote = null; H.moveRunner = r;
    if (R) homeAttach(r);   // as pvHeroMove() does: a preview the game has just rebuilt gets its home moves first
    if (o.rot != null) { pv.drag = { x: -1e6, r: o.rot }; pv.rotY = o.rot; pv.base = o.rot; }
    else { pv.drag = null; pv.rotY = (pv.base == null ? 1.25 : pv.base) + Math.sin(C.now / 2600) * (pv.base == null ? 0.3 : 0.12); }
    if (!o.move) return { move: null, idle: R ? R.cur : 'procedural', listed: true };
    if (R && !R.acts[o.move] && !EMOTES.includes(o.move)) throw new Error(`"${o.move}" is not a move this hero has. Moves: ${Object.keys(R.acts).join(' ')}`);
    // same as the game's pvHeroMove(), with the move chosen instead of random and no voice line
    r.emote = { id: o.move, t: Math.max(1.8, (R && R.acts[o.move] ? R.acts[o.move].getClip().duration : 1.8) + 0.25) };
    return { move: o.move, duration: R && R.acts[o.move] ? R.acts[o.move].getClip().duration : null, listed: !!(HOME[selChar] && HOME[selChar].moves.includes(o.move)) };
  };
  // false once the game has rebuilt the preview (new runner, the move in progress is lost)
  H.sameRunner = () => pv.runner === H.moveRunner;
  // where the hero is on screen (CSS pixels): the preview canvas, and a box around the hero's bones
  H.homeRects = () => {
    const c = pvCanvas.getBoundingClientRect(), m = pv.runner.m, v = V(0, 0, 0); m.root.updateMatrixWorld(true); pv.cam.updateMatrixWorld(true);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = 0;
    const add = p => { v.copy(p).project(pv.cam); const sx = c.left + (v.x * 0.5 + 0.5) * c.width, sy = c.top + (-v.y * 0.5 + 0.5) * c.height; x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy); n++; };
    if (m.rig) { const P = V(0, 0, 0); for (const k in m.rig.bones) { m.rig.bones[k].getWorldPosition(P); add(P); } }
    else { const b = new THREE.Box3().setFromObject(m.root); for (let i = 0; i < 8; i++) add(V(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z)); }
    const canvas = { x: c.left, y: c.top, width: c.width, height: c.height };
    if (!n) return { canvas, hero: null };
    const pad = (y1 - y0) * 0.16 + 8;
    return { canvas, hero: { x: x0 - pad, y: y0 - pad * 1.25, width: x1 - x0 + pad * 2, height: y1 - y0 + pad * 2.1 } };
  };

  /* ---------- race ---------- */
  H.raceStart = o => {
    const th = THEMES.find(t => t.id === o.track); if (!th) throw new Error(`unknown track "${o.track}". Tracks: ${THEMES.map(t => t.id).join(' ')}`);
    const p = H.useHero(o.hero, o.forceRig);
    selTrack = th.id; selMode = 'solo'; selLaps = 1; GP = null;
    const others = COUNTRIES.map(c => c[0]).filter(c => c !== selCountry);
    const roster = [{ id: 'me', local: true, nm: myName, cc: selCountry, ch: o.hero, tm: 0, sk: mySkinId() }];
    for (let i = 0; i < o.bots; i++) roster.push({ id: 'b' + i, bot: true, cc: others[(i * 7 + 3) % others.length], ch: H.heroOut0[i % H.heroOut0.length], tm: 0, sk: BOT_SKINS[i % BOT_SKINS.length] });
    if (window.__ryfSeed) window.__ryfSeed(o.seed);
    // the same call every kind of race in the game goes through (startOffline builds this object with random picks)
    startRaceFromGo({ id: 'shot' + o.seed, seed: o.seed, trk: th.id, mode: 'solo', laps: 1, lo: loOn, roster }, false);
    const h = $('swipeHint'); if (h) h.classList.remove('show');
    return Object.assign(p, { track: th.name, length: TRACK, runners: runners.length });
  };
  H.raceReady = () => {
    const wait = runners.filter(r => { const k = r.m.rigKey, E = HERO3D[k]; return E && !E.fail && !(r.m.rig || r.m.glb); }).map(r => r.m.rigKey);
    return { ok: !wait.length && !!ANIM.ok, waiting: wait, animsOk: !!ANIM.ok, state, failed: Object.keys(HERO3D).filter(k => HERO3D[k].fail) };
  };
  // while the harness moves runners about, nothing on the course may trip them: the lists the
  // simulation reads are empty for these frames (the things themselves stay on screen)
  H.quiet = fn => { const s = [obstacles, traps, pads, patches, boxes]; obstacles = []; traps = []; pads = []; patches = []; boxes = []; try { return fn(); } finally { [obstacles, traps, pads, patches, boxes] = s; } };
  H.raceGo = () => { if (state === 'countdown') { cd = Math.min(cd, 0.01); H.quiet(() => C.step(16)); } $('countdown').textContent = ''; goT = 0; return { state, errs: C.errs.splice(0) }; };
  H.racePlace = o => {
    if (state !== 'race') throw new Error('the race is not running (state: ' + state + ')');
    const P = player, li = Math.max(0, Math.min(LANES.length - 1, o.lane - 1)), D = Math.max(-60, Math.min(TRACK - 3, o.d));
    const sp = BASE * (P.st || STAT_BASE).speed, off = [7, 13, -5, 20, -9, 27, -14];
    let b = 0;
    runners.forEach(r => {
      Object.assign(r, { finished: false, stun: 0, slide: 0, slow: 0, boost: 0, phase: 0, y: 0, vx: 0, vy: 0, leaping: false, flip: 0, spin: 0, oi: 0, lastWall: null, lastPad: null, lap: 1, pose: null, emote: null, speed: sp, item: null });
      if (r.ai) r.ai.handled.clear();
      if (r === P) { r.x = LANES[li]; r.d = D - sp * o.warm; }
      else { const l = (li + 1 + b) % LANES.length; r.x = LANES[l]; r.ai.lane = l; r.ai.tx = LANES[l]; r.d = D - sp * o.warm + off[b % off.length]; b++; }
    });
    touchLane = li; input.left = input.right = false; camAng = 0; camL.init = true; shake = 0;
    // run the real simulation for the warm-up so the stride, the camera and the HUD are in step
    const n = Math.max(1, Math.round(o.warm * o.fps));
    H.quiet(() => { for (let i = 0; i < n; i++) C.step(1000 / o.fps); });
    // then slide the whole pack so the player is exactly on the asked distance, and draw once more with no time passing
    const k = D - P.d; runners.forEach(r => { r.d += k; });
    H.quiet(() => C.step(0));
    return { d: P.d, x: P.x, lane: li + 1, place: P.place, speed: P.speed, state, pose: P.m.rig ? P.m.rig.cur : 'procedural', info: H.info(), errs: C.errs.splice(0) };
  };
  H.raceFrameTime = n => H.timeIt(n, () => H.quiet(() => C.step(0)));

  /* ---------- fly ---------- */
  H.flySetup = o => {
    const th = THEMES.find(t => t.id === o.track); if (!th) throw new Error(`unknown track "${o.track}". Tracks: ${THEMES.map(t => t.id).join(' ')}`);
    if (plaza.active) plaza.exit(); locker.exit();
    state = 'menu'; selTrack = th.id; TRACK = LAP_LEN[1];
    if (window.__ryfSeed) window.__ryfSeed(o.seed);
    buildWorld(th);                           // the game's own world builder
    if (o.course) genCourse(o.courseSeed);    // hurdles, bars, walls, pads and coins, as on the menu backdrop
    world.visible = true; courseGroup.visible = !!o.course;
    if (o.noFog) scene.fog = null;
    H.clean();
    return { id: th.id, name: th.name, length: TRACK, turns: (th.turns || []).length, fog: [th.near, th.far] };
  };
  H.flyShot = o => {
    const d = o.d, t = heading(d), s = o.left ? -1 : 1, g = Hf(d);
    let pos, look, near = 0.1; camera.up.set(0, 1, 0);
    if (o.view === 'chase') { pos = W(0, d - o.back, Hf(d - o.back) + o.h); look = W(0, d + 12, Hf(d + 12) + 1.4); }
    else if (o.view === 'side') { pos = W(s * o.dist, d, g + o.h); look = W(0, d, g + 3); near = o.cut ? Math.max(0.1, o.dist - 7.5) : 0.1; }   // cut: nothing nearer than the track's edge is drawn, so houses on the camera's side do not hide the track
    else if (o.view === 'top') { pos = W(0, d, g + o.h); look = W(0, d, g); camera.up.set(-Math.sin(t), 0, -Math.cos(t)); }
    else if (o.view === 'wide') { const x = s * o.dist; pos = W(x, d - o.back, g + Math.max(0, Sf(x, d - o.back)) + o.h); look = W(0, d + 16, Hf(d + 16) + 1); }
    else throw new Error(`unknown view "${o.view}" (chase, side, top, wide)`);
    camera.position.copy(pos); camera.fov = o.fov; camera.near = near; camera.far = TH.far + 60; camera.updateProjectionMatrix(); camera.lookAt(look);
    // the per-frame world animation of the game's menu loop, without its camera
    animateStreet(1 / 30, d); animateStadium(C.now);
    for (let i = 0; i < 120; i++) updateWeather(1 / 30, C.now + i * 33);
    updateParticles(1 / 30);
    if (sunDisc) sunDisc.position.set(camera.position.x - 60, camera.position.y + 22, camera.position.z - 320);
    renderer.render(scene, camera);
    const r3 = v => [v.x, v.y, v.z].map(x => Math.round(x * 100) / 100);
    return { d, view: o.view, cam: r3(pos), look: r3(look), heading: Math.round(t * 1000) / 1000, groundY: Math.round(g * 100) / 100, info: H.info() };
  };
  H.flyFrameTime = n => H.timeIt(n, () => renderer.render(scene, camera));

  /* ---------- hero ---------- */
  H.heroSetup = o => {
    const p = H.useHero(o.hero, o.forceRig);
    if (plaza.active) plaza.exit(); locker.exit(); if (state !== 'menu') toMenu('desk');
    const S = H.hs = { o, scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(o.fov, innerWidth / innerHeight, 0.02, 80), skin: skinById(o.skin || 'classic'), now: 1000 };
    S.scene.background = new THREE.Color(o.bg);
    S.scene.add(new THREE.HemisphereLight(0xffffff, 0xa8a8a8, 0.92));
    S.key = new THREE.DirectionalLight(0xffffff, 0.5); S.scene.add(S.key); S.scene.add(S.key.target);
    loadAnims(); loadHomeAnims(); H.heroBuild(); H.clean();
    return p;
  };
  // built the way the game builds the home preview hero (variant home) or a race runner (variant race)
  H.heroBuild = () => {
    const S = H.hs, o = S.o; if (S.r) { S.scene.remove(S.r.m.root); disposeModel(S.r.m); }
    const r = fakeRunner(); r.anim = 0; r.home = null;
    r.m = buildModel(flagCanvas(selCountry), o.hero, { lane: 7, skin: S.skin, gear: [], pv: o.variant === 'home' });
    if (r.m.headFlag) r.m.headFlag.visible = false; if (r.m.shadow) r.m.shadow.visible = false; if (r.m.ring) r.m.ring.visible = false; if (r.m.tag) r.m.tag.visible = false;
    S.scene.add(r.m.root); S.r = r; S.started = null;
  };
  H.heroReady = () => {
    const S = H.hs, o = S.o, want = H.wantKey(o.hero, o.variant === 'home', S.skin);
    let s = H.modelState(S.r.m, want);
    if (!s.ok && want && hero3dReady(HERO3D[want])) { H.heroBuild(); s = H.modelState(S.r.m, want); }
    if (s.ok && S.r.m.rig) { if (!ANIM.home) { loadHomeAnims(); if (ANIM.homeBusy) { s.ok = false; s.why = 'models/anims_home.json'; } } else homeAttach(S.r); }
    if (s.ok && S.r.m.rig) { s.clips = Object.keys(S.r.m.rig.acts); s.url = HERO3D[want].url; }
    return s;
  };
  // put the hero in the pose of `clip` at `t` seconds. The move is started by the game's own
  // poseRunner -> driveRig -> rigPlay; the harness then only sets the time, so there is no blend
  // with the move before it.
  H.heroPose = (clip, t) => {
    const S = H.hs, r = S.r, m = r.m, R = m.rig, dt = 1 / 60;
    const modes = { '@run': ['run'], '@air': ['air'], '@leap': ['air', 'leap'], '@slide': ['slide'], '@set': ['set'], '@celebrate': ['celebrate'], '@stun': ['stun', 'trip'], '@knock': ['stun', 'knock'], '@slip': ['stun', 'slip'], '@idle': ['idle'] };
    if (clip === '@bind') {
      // the model's own bind pose (the pose it was skinned in, no clip at all): tells mesh/skinning faults from animation faults
      if (!R) throw new Error('@bind needs a rigged hero (this one has no Mixamo rig)');
      for (const k in R.acts) R.acts[k].stop();
      R.holder.traverse(o => { if (o.isSkinnedMesh) o.skeleton.pose(); });
      m.root.rotation.y = 0; m.root.position.set(0, 0, 0); m.root.updateMatrixWorld(true); S.started = '@bind';
      return { clip, t, cur: 'bind' };
    }
    if (modes[clip] || !R) {
      // a pose the game makes in code (jump, slide, crouch at the start ...): play it from its start for t seconds
      const md = modes[clip] || ['idle'], key = clip + '|live';
      if (S.started !== key || t < S.liveT) { H.heroBuild(); if (S.r.m.rig) homeAttach(S.r); S.started = key; S.liveT = 0; }
      const q = S.r; q.pose = md[0];
      if (md[0] === 'run') q.speed = BASE; if (md[0] === 'stun') { q.stun = 9; q.stunKind = md[1]; } if (md[1] === 'leap') q.leaping = true; if (md[0] === 'slide') q.slide = 9;
      if (!modes[clip] && EMOTES.includes(clip) && !q.emote) q.emote = { id: clip, t: 1e9 };
      while (S.liveT < t - 1e-6) { const k = Math.min(dt, t - S.liveT); S.now += k * 1000; S.liveT += k; poseRunner(q, k, S.now); }
      if (t === 0) poseRunner(q, 0, S.now);
      q.m.root.rotation.y = 0; q.m.root.position.set(0, 0, 0); q.m.root.updateMatrixWorld(true);
      return { clip, t, cur: q.m.rig ? q.m.rig.cur : 'procedural', live: true };
    }
    Object.assign(r, { pose: 'idle', speed: 0, stun: 0, slide: 0, y: 0, leaping: false, finished: false, emote: null, stunKind: 'trip', boost: 0, slow: 0 });
    if (!R.acts[clip]) throw new Error(`"${clip}" is not a clip this hero has. Clips: ${Object.keys(R.acts).join(' ')}  (code-made poses: ${Object.keys(modes).join(' ')})`);
    if (clip === 'run') { r.pose = 'run'; r.speed = BASE; } else if (clip !== 'idle') r.emote = { id: clip === 'wave' ? 'wave' : clip, t: 1e9 };
    S.now += 1000 / 60; poseRunner(r, dt, S.now);
    if (R.cur !== clip) throw new Error(`the game's driveRig chose "${R.cur}" instead of "${clip}"`);
    const a = R.acts[clip], dur = a.getClip().duration;
    for (const k in R.acts) if (R.acts[k] !== a) R.acts[k].stop();
    a.stopFading(); a.enabled = true; a.paused = false; a.setEffectiveWeight(1); a.setEffectiveTimeScale(1); if (!a.isRunning()) a.play();
    a.time = a.loop === THREE.LoopOnce ? Math.min(t, dur) : (dur > 0 ? t % dur : 0);
    R.mixer.update(0); R.pw = 0; m.root.rotation.y = 0; m.root.position.set(0, 0, 0); m.root.updateMatrixWorld(true);
    S.started = clip;
    return { clip, t, time: Math.round(a.time * 1000) / 1000, duration: Math.round(dur * 1000) / 1000, loop: a.loop !== THREE.LoopOnce, cur: R.cur };
  };
  // The part of the mesh that follows a bone (head, or a hand with its fingers), as a box in that
  // bone's own space: found once from the skin weights, so a close-up frames what is really there.
  const PARTS = { face: { ref: 'Head', bones: n => n === 'Head' || n === 'HeadTop_End' }, handL: { ref: 'LeftHand', bones: n => /^LeftHand/.test(n) }, handR: { ref: 'RightHand', bones: n => /^RightHand/.test(n) } };
  H.partBox = part => {
    const S = H.hs, R = S.r.m.rig, cache = S.parts || (S.parts = {}), key = R.key + '|' + part;
    if (key in cache) return cache[key];
    let mesh = null; R.holder.traverse(o => { if (o.isSkinnedMesh && !o.userData.ink && !mesh) mesh = o; });
    const P = PARTS[part], ref = R.bones[P.ref]; cache[key] = null;
    if (!mesh || !ref) return null;
    const sk = mesh.skeleton, ri = sk.bones.indexOf(ref), g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    if (ri < 0 || !si || !sw) return null;
    const use = sk.bones.map(b => P.bones(b.name.replace('mixamorig', ''))), A = pos.array;
    const nq = !pos.normalized ? 1 : A instanceof Int16Array ? 1 / 32767 : A instanceof Uint16Array ? 1 / 65535 : A instanceof Int8Array ? 1 / 127 : A instanceof Uint8Array ? 1 / 255 : 1;
    const M = new THREE.Matrix4().multiplyMatrices(sk.boneInverses[ri], mesh.bindMatrix), box = new THREE.Box3(), v = V(0, 0, 0); let n = 0;
    for (let i = 0; i < pos.count; i++) {
      const w = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)], b = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)]; let on = 0, tot = 0;
      for (let j = 0; j < 4; j++) { tot += w[j]; if (use[b[j]]) on += w[j]; }
      if (tot > 0 && on / tot > 0.5) { v.fromBufferAttribute(pos, i).multiplyScalar(nq).applyMatrix4(M); box.expandByPoint(v); n++; }
    }
    return cache[key] = n >= 8 ? { min: box.min.toArray(), max: box.max.toArray(), verts: n } : null;
  };
  // world points that matter for framing: all bones (or the box of one part), the top of the head and the feet
  H.heroPts = part => {
    const S = H.hs, m = S.r.m, R = m.rig, out = []; m.root.updateMatrixWorld(true);
    const wp = b => b.getWorldPosition(V(0, 0, 0));
    const ball = (c, r) => { [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach(d => out.push(c.clone().add(V(d[0], d[1], d[2]).multiplyScalar(r)))); return out; };
    if (!R) {
      // no Mixamo rig: an auto-skinned model (13 simple bones) or the game's built-in runner
      const g = m.glb, E0 = g ? HERO3D[m.rigKey] : null; let sk = null; if (g) m.root.traverse(o => { if (o.isSkinnedMesh && !sk) sk = o.skeleton; });
      if (part === 'face') { if (g) { const hh = Math.max(0.1, ((E0.top || g.J.head[1] * 1.2) - g.J.head[1]) * g.S / 2); return ball(wp(g.hd).add(V(0, hh, 0)), hh * 1.15); } return ball(wp(m.headP).add(V(0, 0.2, 0)), 0.34); }
      if (part === 'handL' || part === 'handR') { const L = part === 'handL'; if (g && sk && sk.bones[12]) return ball(wp(sk.bones[L ? 11 : 12]), 0.09 * g.S); return ball(wp((L ? m.armL : m.armR).hand), 0.2); }
      const b = new THREE.Box3().setFromObject(g ? g.pel.parent : (m.pelvis || m.root)); if (g) b.expandByPoint(V(0, 0, 0)).expandByPoint(V(0, (E0.top || 1) * g.S, 0));
      for (let i = 0; i < 8; i++) out.push(V(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z)); return out;
    }
    const E = HERO3D[R.key], sc = R.holder.scale.x, headH = ((E.top || E.headY * 1.14) - E.headY) * sc;
    if (part && PARTS[part]) {
      const pb = H.partBox(part), ref = R.bones[PARTS[part].ref];
      if (pb) { for (let i = 0; i < 8; i++) out.push(V(i & 1 ? pb.max[0] : pb.min[0], i & 2 ? pb.max[1] : pb.min[1], i & 4 ? pb.max[2] : pb.min[2]).applyMatrix4(ref.matrixWorld)); return out; }
      // no skin weights to go by: fall back to the bones themselves
      if (part === 'face') {
        const a = wp(ref), top = R.bones.HeadTop_End, up = top ? wp(top).sub(a) : V(0, 1, 0).applyQuaternion(ref.getWorldQuaternion(new THREE.Quaternion()));
        if (up.lengthSq() < 1e-8) up.set(0, 1, 0);
        const hh = Math.max(headH, 0.12 * sc) / 2;
        return ball(a.clone().addScaledVector(up.normalize(), hh), hh * 1.12);
      }
      if (!ref) throw new Error('this rig has no hand bones');
      ref.traverse(o => { if (o.isBone) out.push(wp(o)); });
      if (out.length < 2) { const a = wp(ref), f = wp(ref.parent); out.push(a.clone().add(a.clone().sub(f).normalize().multiplyScalar(0.1 * sc))); }
      return out;
    }
    for (const k in R.bones) out.push(wp(R.bones[k]));
    out.push(wp(R.bones.Head).add(V(0, headH, 0)), V(0, 0, 0));
    return out;
  };
  // camera for a view. Whole-body views get one box for all the frames (so the framing does not jump);
  // close-ups follow the head or the hand.
  H.heroDir = (view, yaw, pts) => {
    const d = { front: [0, 0.02, -1], back: [0, 0.02, 1], side: [1, 0.02, 0], right: [1, 0.02, 0], left: [-1, 0.02, 0], 34: [0.6, 0.14, -0.8], face: [0, 0.03, -1], face34: [0.6, 0.05, -0.8], face34l: [-0.6, 0.05, -0.8], faceside: [1, 0.03, 0] }[view];
    let v;
    if (view === 'facehead' || view === 'facehead34') {
      // camera fixed to the head: the same face picture in every pose (bind pose included), so a
      // dent or bump the skinning makes when the head turns shows up as a difference between frames
      const S = H.hs, R = S.r.m.rig, hb = R && R.bones.Head;
      if (!hb) throw new Error(`view "${view}" needs a rigged hero with a Head bone`);
      let mesh = null; R.holder.traverse(o => { if (o.isSkinnedMesh && !mesh) mesh = o; });
      const qNow = hb.getWorldQuaternion(new THREE.Quaternion());
      const keep = mesh.skeleton.bones.map(b => [b.position.clone(), b.quaternion.clone(), b.scale.clone()]);
      mesh.skeleton.pose(); S.r.m.root.updateMatrixWorld(true);
      const qBind = hb.getWorldQuaternion(new THREE.Quaternion());
      mesh.skeleton.bones.forEach((b, i) => { b.position.copy(keep[i][0]); b.quaternion.copy(keep[i][1]); b.scale.copy(keep[i][2]); });
      S.r.m.root.updateMatrixWorld(true);
      const base = view === 'facehead' ? V(0, 0.03, -1) : V(0.6, 0.05, -0.8);
      v = base.normalize().applyQuaternion(qBind.clone().invert()).applyQuaternion(qNow);
      return v.normalize().applyAxisAngle(V(0, 1, 0), (yaw || 0) * Math.PI / 180);
    }
    if (view === 'handL' || view === 'handR') { let cx = 0; pts.forEach(p => { cx += p.x; }); cx /= pts.length; const s = Math.abs(cx) > 0.02 ? Math.sign(cx) : (view === 'handR' ? 1 : -1); v = V(0.62 * s, 0.34, -0.7); }
    else if (d) v = V(d[0], d[1], d[2]); else throw new Error(`unknown view "${view}" (front, side, left, back, 34, face, face34, face34l, faceside, facehead, facehead34, hands)`);
    return v.normalize().applyAxisAngle(V(0, 1, 0), (yaw || 0) * Math.PI / 180);
  };
  H.heroFit = (view, yaw, pts, grow) => {
    const S = H.hs, cam = S.cam, dir = H.heroDir(view, yaw, pts);
    cam.aspect = innerWidth / innerHeight; cam.fov = S.o.fov; cam.updateProjectionMatrix();
    const right = V(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(right).normalize();
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    pts.forEach(p => { [p.dot(right), p.dot(up), p.dot(dir)].forEach((x, i) => { lo[i] = Math.min(lo[i], x); hi[i] = Math.max(hi[i], x); }); });
    const mid = i => (lo[i] + hi[i]) / 2, c = V(0, 0, 0).addScaledVector(right, mid(0)).addScaledVector(up, mid(1)).addScaledVector(dir, mid(2));
    const mn = (grow[3] || 0) * (S.r.m.rig ? S.r.m.rig.holder.scale.x : 2);
    const hw = Math.max((hi[0] - lo[0]) / 2, mn) * grow[0] + grow[2], hh = Math.max((hi[1] - lo[1]) / 2, mn) * grow[1] + grow[2];
    const tv = Math.tan(cam.fov * Math.PI / 360), dist = Math.max(hh / tv, hw / (tv * cam.aspect)) + (hi[2] - lo[2]) / 2;
    return { c: [c.x, c.y, c.z], dir: [dir.x, dir.y, dir.z], dist };
  };
  H.heroCam = f => {
    const S = H.hs, cam = S.cam, c = V(f.c[0], f.c[1], f.c[2]), dir = V(f.dir[0], f.dir[1], f.dir[2]);
    cam.position.copy(c).addScaledVector(dir, f.dist); cam.near = Math.max(0.01, f.dist * 0.05); cam.far = f.dist + 30; cam.updateProjectionMatrix(); cam.up.set(0, 1, 0); cam.lookAt(c);
    // soft key light from over the camera's left shoulder, the same for every view
    const right = V(0, 1, 0).cross(dir).normalize();
    S.key.position.copy(c).addScaledVector(dir, 4).addScaledVector(right, -2.2).add(V(0, 3, 0)); S.key.target.position.copy(c);
  };
  H.heroRender = () => { const S = H.hs; S.r.m.root.updateMatrixWorld(true); renderer.render(S.scene, S.cam); return H.info(); };
  H.heroFrameTime = n => H.timeIt(n, () => renderer.render(H.hs.scene, H.hs.cam));
  H.heroModel = () => {
    const S = H.hs, m = S.r.m, geos = new Set(), tex = new Map(), mats = new Set(); let tris = 0, verts = 0, bones = 0, skinned = 0, drawn = 0;
    m.root.traverseVisible(o => {
      if (!(o.isMesh || o.isSkinnedMesh) || !o.geometry) return; drawn++;
      const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(mt => { mats.add(mt.type); ['map', 'normalMap', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'alphaMap'].forEach(k => { const t = mt[k]; if (t && t.image) tex.set(t.uuid, { slot: k, w: t.image.width, h: t.image.height }); }); });
      if (o.isSkinnedMesh) { skinned++; bones = Math.max(bones, o.skeleton.bones.length); }
      if (geos.has(o.geometry)) return; geos.add(o.geometry);
      const g = o.geometry, p = g.attributes.position; verts += p.count; tris += (g.index ? g.index.count : p.count) / 3;
    });
    const R = m.rig, E = R ? HERO3D[R.key] : (m.glb ? HERO3D[m.rigKey] : null);
    return { key: R ? R.key : (m.glb ? m.rigKey : null), url: E ? E.url : null, triangles: Math.round(tris), vertices: verts, meshesDrawn: drawn, skinnedMeshes: skinned, bones, materials: [...mats], textures: [...tex.values()],
      heightUnits: E ? Math.round((E.top || 0) * 1000) / 1000 : null, scaleInGame: R ? Math.round(R.holder.scale.x * 1000) / 1000 : null, clips: R ? Object.keys(R.acts) : [] };
  };
  return true;
}
/* eslint-enable no-undef */

/* =========================================================
   PNG check: tells a real picture from a blank frame
   ========================================================= */
function readPng(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let o = 8, w = 0, h = 0, ct = 0, bd = 0; const idat = [];
  while (o < b.length) { const len = b.readUInt32BE(o), type = b.toString('latin1', o + 4, o + 8), d = b.subarray(o + 8, o + 8 + len); if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); bd = d[8]; ct = d[9]; } else if (type === 'IDAT') idat.push(d); else if (type === 'IEND') break; o += 12 + len; }
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[ct];
  if (bd !== 8 || !ch) throw new Error(`PNG kind not handled (depth ${bd}, colour type ${ct})`);
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * ch, px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], s = y * (stride + 1) + 1, t = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[t + x - ch] : 0, up = y ? px[t + x - stride] : 0, c = x >= ch && y ? px[t + x - stride - ch] : 0; let v = raw[s + x];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1; else if (f === 4) { const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      px[t + x] = v & 255;
    }
  }
  return { w, h, ch, px };
}
// mean and spread of brightness, and how much of the picture differs from its top-left corner colour
function pngStats(file) {
  const { w, h, ch, px } = readPng(file), rgb = i => (ch >= 3 ? [px[i], px[i + 1], px[i + 2]] : [px[i], px[i], px[i]]);
  const bg = rgb(0); let n = 0, s = 0, s2 = 0, diff = 0;
  const step = Math.max(1, Math.floor(Math.sqrt(w * h / 60000)));
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) { const c = rgb((y * w + x) * ch), l = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]; n++; s += l; s2 += l * l; if (Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]) > 24) diff++; }
  const mean = s / n, std = Math.sqrt(Math.max(0, s2 / n - mean * mean));
  return { w, h, mean: Math.round(mean * 10) / 10, std: Math.round(std * 10) / 10, notBg: Math.round(diff / n * 1000) / 1000 };
}

/* =========================================================
   main
   ========================================================= */
let W_ = 430, H_ = 900, DPR = 1, SEED = 1, FPS = 30, TIMEOUT = 60000, OUT = path.join(HERE, 'out'), STATS = false, VERBOSE = false;
function readCommon() {
  W_ = Math.round(num(A.vw !== undefined ? A.vw : A.w, MODE === 'hero' ? 720 : 430));
  H_ = Math.round(num(A.vh !== undefined ? A.vh : (MODE === 'fly' ? undefined : A.h), MODE === 'hero' ? 720 : 900));
  DPR = num(A.dpr, 1); SEED = Math.round(num(A.seed, 1)); FPS = Math.max(20, num(A.fps, 30)); TIMEOUT = num(A.timeout, 60000);
  OUT = path.resolve(str(A.out, path.join(HERE, 'out'))); STATS = flag(A.stats); VERBOSE = flag(A.verbose);
  if (W_ < 200 || H_ < 200 || W_ > 4096 || H_ > 4096) fail(`viewport ${W_}x${H_} is out of range (200..4096)`);
}
const fmtT = t => (Math.round(t * 100) / 100).toFixed(2);
const fmtD = d => String(Math.round(d)).padStart(4, '0');
const safe = s => String(s).replace(/[^a-zA-Z0-9_.@-]+/g, '-');

let browser = null, server = null, page = null;
const h = (name, ...args) => page.evaluate(([n, a]) => window.__h[n](...a), [name, args]);
const inGame = code => page.evaluate(c => window.__ryf(c), code);
function tickErrs(list) { for (const e of list || []) { errors.push('pageerror (in the game loop): ' + e.split('\n').slice(0, 3).join(' | ')); fatal = true; } }

async function waitFor(what, fn, { timeout = TIMEOUT, every = 100 } = {}) {
  const t0 = Date.now(); let last = null;
  for (;;) {
    last = await fn();
    if (last && (last === true || last.ok)) return last;
    if (Date.now() - t0 > timeout) fail(`timed out after ${Math.round(timeout / 1000)} s waiting for ${what}. Last state: ${JSON.stringify(last)}`);
    await new Promise(r => setTimeout(r, every));
  }
}
// generic wait for late assets: nothing on the network, nothing in three.js's loading manager, for 300 ms in a row
const net = { pending: new Set(), last: Date.now() };
async function settle(what = 'assets to finish loading', quietMs = 300) {
  await waitFor(what, async () => {
    const L = await h('loading');
    const quiet = Math.min(Date.now() - net.last, L.idleMs);
    return { ok: net.pending.size === 0 && L.pending === 0 && L.heroBusy === 0 && !L.animBusy && quiet >= quietMs, network: [...net.pending].slice(0, 5), three: L.pending, heroBusy: L.heroBusy, animBusy: L.animBusy };
  }, { every: 60 });
}
async function shoot(name, clip, info) {
  const file = path.join(OUT, name);
  await h('present');
  const g = await h('gate');
  if (!g.hidden) fail(`the "Coming soon" gate is on screen (${g.msg}); the bypass did not work`);
  try {
    const opt = { path: file, timeout: 30000, animations: 'allow', caret: 'initial' };
    if (clip) {
      const x = Math.max(0, Math.floor(clip.x)), y = Math.max(0, Math.floor(clip.y));
      opt.clip = { x, y, width: Math.max(8, Math.min(W_ - x, Math.ceil(clip.width))), height: Math.max(8, Math.min(H_ - y, Math.ceil(clip.height))) };
    }
    await page.screenshot(opt);
  } catch (e) { errors.push(`screenshot failed: ${name}: ${e.message.split('\n')[0]}`); fatal = true; return null; }
  let ps = null;
  try { ps = pngStats(file); } catch (e) { errors.push(`screenshot unreadable: ${name}: ${e.message}`); fatal = true; return null; }
  if (ps.std < 2) { errors.push(`blank frame: ${name} (brightness ${ps.mean}, spread ${ps.std})`); fatal = true; }
  files.push(file);
  (stats.shots = stats.shots || []).push(Object.assign({ file: name, png: ps }, info || {}));
  if (VERBOSE) log('saved', file, JSON.stringify(ps));
  return ps;
}

async function boot(ls, mapFor) {
  ls = Object.assign({ 'flagdash-name': 'Tester' }, flag(A['new-player']) ? {} : { 'flagdash-stats': JSON.stringify({ races: 1, wins: 0, top3: 0, coins: 0, gems: 0, hits: 0, powers: 0, items: 0, clears: 0, online: 0, teamWins: 0, best: {} }) }, ls);
  const pw = await loadPlaywright();
  const chromium = pw.chromium || (pw.default && pw.default.chromium);
  server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  // software WebGL (SwiftShader) by default: it works on machines with no graphics card and gives the same pixels everywhere
  const launch = { headless: true, args: [...(flag(A.gpu) ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']), '--mute-audio', '--autoplay-policy=no-user-gesture-required'] };
  browser = await chromium.launch(launch);
  const mobile = !flag(A.desktop);
  const ctx = await browser.newContext({ viewport: { width: W_, height: H_ }, deviceScaleFactor: DPR, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
  await ctx.addInitScript(initScript, { ls, seed: SEED });

  // --map <url path>=<local file>: answer a request for that path with another file
  const map = new Map();
  const addMap = (urlPath, file) => { const f = path.resolve(file); if (!fs.existsSync(f)) fail(`--map/--model: file not found: ${f}`); map.set('/' + String(urlPath).replace(/^\.?\/+/, ''), f); };
  for (const m of A.map) { const i = m.indexOf('='); if (i < 1) fail(`--map wants <url path>=<local file>, got "${m}"`); addMap(m.slice(0, i), m.slice(i + 1)); }
  let tableDone; const tableReady = new Promise(r => { tableDone = r; }); setTimeout(() => tableDone(), 25000).unref();
  const three = firstFile(path.join(ROOT, 'zombies/lib/three.min.js'), path.join(ROOT, 'tools/3d/node_modules/three/build/three.min.js'));
  const gltf = firstFile(path.join(ROOT, 'zombies/lib/GLTFLoader.js'), path.join(ROOT, 'tools/3d/node_modules/three/examples/js/loaders/GLTFLoader.js'));
  if (!three || !gltf) fail('three.min.js / GLTFLoader.js (r128) not found in zombies/lib or tools/3d/node_modules/three: run `npm install` in tools/3d');
  const blocked = new Set();

  await ctx.route('**/*', async route => {
    const req = route.request();
    let u; try { u = new URL(req.url()); } catch (e) { return route.continue(); }
    try {
      if (u.origin === base) {
        const p = decodeURIComponent(u.pathname);
        if (p === '/' || p === '/index.html') return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: patchIndex(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')) });
        if (/\.glb$/i.test(p)) await tableReady;      // hero models wait until the harness knows which one --model replaces
        if (map.has(p)) return route.fulfill({ status: 200, contentType: mimeOf(map.get(p)), body: fs.readFileSync(map.get(p)) });
        return route.continue();
      }
      const hp = u.hostname + u.pathname;
      if (/three(\.min)?\.js$/.test(u.pathname)) return route.fulfill({ status: 200, contentType: MIME['.js'], body: fs.readFileSync(three, 'utf8') + THREE_HOOK });
      if (/GLTFLoader\.js$/.test(u.pathname)) return route.fulfill({ status: 200, contentType: MIME['.js'], body: fs.readFileSync(gltf) });
      // Supabase (accounts, online rooms, leaderboards) is never contacted from a test
      if (/supabase/i.test(hp)) return /\.js$/.test(u.pathname) ? route.fulfill({ status: 200, contentType: MIME['.js'], body: '/* supabase-js: left out by tools/test/shot.mjs */' }) : route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' });
      if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
        const r = await cachedFetch(u.href);
        if (r) return route.fulfill({ status: 200, contentType: r.type, headers: { 'access-control-allow-origin': '*' }, body: r.body });
        return /googleapis/.test(u.hostname) ? route.fulfill({ status: 200, contentType: 'text/css', body: '/* fonts not available offline */' }) : route.abort();
      }
      blocked.add(u.origin + u.pathname);
      return route.abort();
    } catch (e) { errors.push('harness: request handler: ' + req.url() + ': ' + e.message); fatal = true; try { await route.abort(); } catch (_) { /* gone */ } }
  });

  page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') { const t = m.text(); if (!/^Failed to load resource/.test(t) || VERBOSE) errors.push('console: ' + t.slice(0, 400)); } });
  page.on('pageerror', e => { errors.push('pageerror: ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); fatal = true; });
  page.on('request', r => { net.pending.add(r.url()); net.last = Date.now(); });
  const done = r => { net.pending.delete(r.url()); net.last = Date.now(); };
  page.on('requestfinished', done);
  page.on('requestfailed', r => { done(r); const u = r.url(); if (u.startsWith(base) && !/\.(mp3|ogg|wav|m4a)(\?|$)/.test(u)) notes.push('request failed: ' + u.slice(base.length) + ' (' + (r.failure() ? r.failure().errorText : '') + ')'); });

  const q = str(A.query, '');
  log(`booting ${base}/index.html${q ? '?' + q : ''}  (${W_}x${H_} @${DPR}x, ${mobile ? 'phone' : 'desktop'}, seed ${SEED})`);
  try {
    await page.goto(`${base}/index.html${q ? '?' + q.replace(/^\?/, '') : ''}`, { waitUntil: 'domcontentloaded', timeout: TIMEOUT });
    await page.waitForFunction(() => typeof window.__ryf === 'function' && typeof window.THREE === 'object', null, { timeout: TIMEOUT, polling: 100 });
    await inGame('(' + installHelpers.toString() + ')()');
  } catch (e) {
    tableDone();
    if (e instanceof Stop) throw e;
    fail('the game did not start: ' + e.message.split('\n')[0] + (errors.length ? '  (see the page errors above it)' : ''));
  }
  const table = await h('table');
  // --model: swap the GLB this hero would load for another file
  try { if (mapFor) { const m = mapFor(table); if (m) { addMap(m.url, m.file); notes.push(`--model: requests for ${m.url} are answered with ${path.resolve(m.file)}`); } } } finally { tableDone(); }
  // manual clock from here on: the game only moves when the harness steps it
  await h('manual');
  await waitFor('the game loop to be held', async () => (await h('queued')) > 0, { timeout: 10000, every: 30 });
  // the gate: wait for the game's own sign-in check to finish (Supabase is stubbed, so it gives up at once), then open it
  await waitFor('the sign-in check to finish (AUTH.ready)', async () => { const g = await h('gate'); return { ok: g.authReady, ...g }; }, { timeout: 20000 });
  const g = await h('openGate');
  if (!g.hidden) fail('could not get past the gate: ' + JSON.stringify(g));
  if (blocked.size) notes.push('outside requests blocked: ' + [...blocked].join(', '));
  stats.viewport = { w: W_, h: H_, dpr: DPR, phone: mobile };
  stats.build = table.build;
  return table;
}

// a hero model that did not load is an error: the picture would show the game's simple stand-in runner
function modelFailures(st, table) {
  for (const k of (st && st.failed) || []) { errors.push(`3D model failed to load: ${k} (${table.hero3d[k] ? table.hero3d[k].url : '?'}); the game falls back to its simple built-in runner`); fatal = true; }
}
// one picture with every shot of this run side by side (--sheet)
async function makeSheet(name, cell) {
  if (!files.length) return;
  const cols = Math.min(files.length, Math.max(1, Math.round(num(A.cols, Math.min(6, files.length))))), ctx = await browser.newContext({ viewport: { width: cols * (cell + 8) + 8, height: 600 }, deviceScaleFactor: 1 });
  try {
    const pg = await ctx.newPage(), esc = t => t.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const cells = files.map(f => `<figure><figcaption>${esc(path.basename(f, '.png'))}</figcaption><img src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}"></figure>`).join('');
    await pg.setContent(`<style>body{margin:0;padding:8px 0 0 8px;background:#1c1c1c;display:grid;grid-template-columns:repeat(${cols},${cell}px);gap:8px;font:11px/1.3 monospace;color:#ffe600}figure{margin:0 0 8px}figcaption{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;direction:rtl;text-align:left}img{width:${cell}px;display:block}</style>${cells}`, { waitUntil: 'load' });
    const file = path.join(OUT, name); await pg.screenshot({ path: file, fullPage: true }); files.push(file); stats.sheet = name;
  } catch (e) { errors.push('harness: --sheet: ' + e.message.split('\n')[0]); } finally { await ctx.close(); }
}

function heroModelMap(hero, variant, file) {
  return table => {
    const E = table.hero3d[hero];
    if (!E) return { url: 'models/' + hero + '.glb', file };        // not in HERO3D yet: the harness adds it (see useHero)
    return { url: variant === 'home' && E.hd ? E.hd : E.url, file };
  };
}

async function modeHome() {
  const hero = str(A.hero, 'warrior'), move = A.move === undefined || A.move === true ? null : String(A.move), model = A.model && A.model !== true ? String(A.model) : null;
  const frames = nums(A.frames, move ? [0.2, 0.8, 1.5] : [0.5]).sort((a, b) => a - b), cropKind = str(A.crop, 'hero');
  const table = await boot({ 'flagdash-onboard': 'done', 'flagdash-char': hero, ...(A.country ? { 'flagdash-country': String(A.country) } : {}), ...(A.track ? { 'flagdash-track': String(A.track) } : {}) }, model ? heroModelMap(hero, 'home', model) : null);
  const p = await h('homeSetup', { hero, forceRig: !!model || flag(A.rig) });
  if (p.patchedHeroOut) notes.push(`${hero} is not in HERO_OUT (${table.heroOut.join(',')}): added in this page only`);
  if (p.patchedHero3d) notes.push(`${hero} has no HERO3D entry: {url:'models/${hero}.glb',rig:true} added in this page only`);
  let st = await waitFor(`the home preview of ${hero} (model + moves)`, () => h('homeReady', hero));
  await settle();
  st = await waitFor(`the home preview of ${hero} (after late files)`, () => h('homeReady', hero));
  modelFailures(st, table);
  if (st.model === 'procedural' && !st.failed.length) notes.push(`${hero}: no 3D model in HERO3D, the game draws its simple built-in runner`);
  try { await page.evaluate(() => document.fonts.ready); } catch (e) { /* fine */ }
  // let the screen lay itself out and the idle settle, then start the move
  tickErrs(await h('step', Math.round(FPS * 0.6), 1000 / FPS));
  // the game can rebuild the preview on its own while the move plays (a late file, a menu refresh): the
  // move in progress is then lost and later frames would show the idle. Detected, and the move restarted (3 tries).
  let mv;
  for (let attempt = 1; ; attempt++) {
    mv = await h('homeStart', { move, rot: A.rot === undefined ? null : num(A.rot, 0) });
    const f0 = files.length, s0 = (stats.shots || []).length;
    let t = 0, rebuilt = null;
    for (const ft of frames) {
      const n = Math.floor((ft - t) * FPS + 1e-9); if (n > 0) { tickErrs(await h('step', n, 1000 / FPS)); t += n / FPS; }
      if (ft - t > 1e-6) { tickErrs(await h('step', 1, (ft - t) * 1000)); t = ft; }
      if (ft === 0) tickErrs(await h('step', 1, 0));
      if (move && !(await h('sameRunner'))) { rebuilt = ft; break; }
      const tag = `home_${safe(hero)}_${safe(move || 'idle')}_t${fmtT(ft)}`;
      const info = { t: ft, preview: await page.evaluate(() => window.__h.info(window.__ryf('pv.r'))) };
      await shoot(tag + '_full.png', null, info);
      const rc = await h('homeRects'), c = cropKind === 'preview' || !rc.hero ? rc.canvas : rc.hero;
      await shoot(tag + '_crop.png', c, { t: ft, crop: cropKind });
    }
    if (rebuilt === null) break;
    files.length = f0; if (stats.shots) stats.shots.length = s0;
    if (attempt >= 3) { errors.push(`the game rebuilt the home preview during "${move}" ${attempt} times; the move could not be shot`); fatal = true; break; }
    notes.push(`the game rebuilt the home preview while "${move}" played (before t=${fmtT(rebuilt)}); the move was started again`);
  }
  if (move && !mv.listed) notes.push(`"${move}" is not in HOME.${hero}.moves (${(table.home[hero] || { moves: [] }).moves.join(',')}): players never see ${hero} do it on the home screen`);
  stats.home = { hero, key: st.key, model: st.model, hd: !!st.hd, move: mv.move, moveDuration: mv.duration, idle: table.home[hero] ? table.home[hero].idle : null };
  if (STATS) { stats.frame = await h('frameTime', 8); stats.renderer = { preview: await page.evaluate(() => window.__h.info(window.__ryf('pv.r'))), main: await h('info') }; }
}

async function modeRace() {
  const hero = str(A.hero, 'warrior'), track = str(A.track, 'haiti'), model = A.model && A.model !== true ? String(A.model) : null;
  const at = nums(A.at, [20, 300, 700]), lane = Math.round(num(A.lane, 2)), bots = Math.max(0, Math.min(7, Math.round(num(A.bots, 5)))), warm = num(A.warm, 0.8);
  const table = await boot({ 'flagdash-onboard': 'done', 'flagdash-char': hero, 'flagdash-track': track, ...(A.country ? { 'flagdash-country': String(A.country) } : {}) }, model ? heroModelMap(hero, 'race', model) : null);
  if (lane < 1 || lane > table.lanes.length) fail(`--lane must be 1..${table.lanes.length}`);
  const rs = await h('raceStart', { track, hero, bots, seed: SEED, forceRig: !!model || flag(A.rig) });
  if (rs.patchedHeroOut) notes.push(`${hero} is not in HERO_OUT (${table.heroOut.join(',')}): added in this page only`);
  if (rs.patchedHero3d) notes.push(`${hero} has no HERO3D entry: {url:'models/${hero}.glb',rig:true} added in this page only`);
  await waitFor('the runners\' 3D models', () => h('raceReady'));
  await settle();
  modelFailures(await waitFor('the runners\' 3D models (after late files)', () => h('raceReady')), table);
  try { await page.evaluate(() => document.fonts.ready); } catch (e) { /* fine */ }
  const go = await h('raceGo'); tickErrs(go.errs);
  if (go.state !== 'race') fail('the race did not start: state is ' + go.state);
  stats.race = { hero, track, trackName: rs.track, length: rs.length, runners: rs.runners, lane, warm };
  for (const d of at) {
    const r = await h('racePlace', { d, lane, warm, fps: FPS }); tickErrs(r.errs);
    if (Math.abs(r.d - d) > 0.01) notes.push(`asked for ${d} m, the runner is at ${r.d.toFixed(1)} m (kept inside the track)`);
    await shoot(`race_${safe(track)}_${safe(hero)}_d${fmtD(d)}.png`, null, { d: r.d, x: r.x, lane: r.lane, place: r.place, pose: r.pose, renderer: r.info });
  }
  if (STATS) { stats.frame = await h('raceFrameTime', 8); stats.renderer = await h('info'); }
}

async function modeFly() {
  const track = str(A.track, 'haiti'), at = nums(A.at, [0, 150, 300]), views = list(A.view, ['chase']);
  const camH = A.h === undefined ? null : num(A.h, null);
  if (camH != null && camH > 150) fail(`in fly mode --h is the camera height in metres (got ${camH}). Use --vh for the picture height.`);
  await boot({ 'flagdash-onboard': 'done', 'flagdash-track': track }, null);
  const fs_ = await h('flySetup', { track, seed: SEED, course: !flag(A['no-course']), courseSeed: Math.round(num(A.course, 7)), noFog: flag(A['no-fog']) });
  await settle('track scenery to finish loading');
  try { await page.evaluate(() => document.fonts.ready); } catch (e) { /* fine */ }
  stats.fly = fs_;
  const DEF = { chase: { h: 4.2, back: 9, dist: 0 }, side: { h: 5, back: 0, dist: 25 }, top: { h: 60, back: 0, dist: 0 }, wide: { h: 30, back: 34, dist: 12 } };
  for (const view of views) {
    if (!DEF[view]) fail(`unknown view "${view}" (chase, side, top, wide)`);
    for (const d of at) {
      const o = { d, view, h: camH != null ? camH : DEF[view].h, back: num(A.back, DEF[view].back), dist: num(A.dist, DEF[view].dist), fov: num(A.fov, 62), left: flag(A.left), cut: !flag(A['no-cut']) };
      const r = await h('flyShot', o);
      await shoot(`fly_${safe(track)}_${view}_d${fmtD(d)}.png`, null, { d, view, cam: r.cam, look: r.look, renderer: r.info });
    }
  }
  if (STATS) { stats.frame = await h('flyFrameTime', 8); stats.renderer = await h('info'); }
}

async function modeHero() {
  const hero = str(A.hero, 'warrior'), clip = str(A.clip, 'idle'), model = A.model && A.model !== true ? String(A.model) : null;
  const frames = nums(A.frames, [0, 0.3, 0.6]), views = list(A.view, ['front']), yaw = num(A.yaw, 0);
  let variant = str(A.variant, 'auto');
  if (!['auto', 'home', 'race'].includes(variant)) fail('--variant must be home, race or auto');
  // boot first so we know the tables; a model swap needs the variant before the table, so decide "auto" from the clip name
  if (variant === 'auto') variant = /^h_/.test(clip) ? 'home' : 'race';
  const table = await boot({ 'flagdash-onboard': 'done', 'flagdash-char': hero }, model ? heroModelMap(hero, variant, model) : null);
  const bg = '#' + str(A.bg, '808080').replace(/^#/, '');
  const p = await h('heroSetup', { hero, variant, fov: num(A.fov, 30), bg, skin: A.skin && A.skin !== true ? String(A.skin) : null, forceRig: !!model || flag(A.rig) });
  if (p.patchedHero3d) notes.push(`${hero} has no HERO3D entry: {url:'models/${hero}.glb',rig:true} added in this page only`);
  let st = await waitFor(`the 3D model and moves of ${hero}`, () => h('heroReady'));
  await settle();
  st = await waitFor(`the 3D model of ${hero} (after late files)`, () => h('heroReady'));
  modelFailures(st, table);
  if (st.model === 'procedural' && !st.failed.length) notes.push(`${hero}: no 3D model in HERO3D; this is the game's simple built-in runner, clips do not apply`);
  if (!table.heroOut.includes(hero)) notes.push(`${hero} is not in HERO_OUT (${table.heroOut.join(',')})`);
  stats.hero = { hero, clip, variant, key: st.key, model: st.model, hd: !!st.hd, toon: !!st.toon, url: st.url || null };
  const shots = [];
  for (const v of views) { if (v === 'hands') shots.push('handL', 'handR'); else shots.push(v); }
  // one fixed frame per whole-body view, from the union of every asked frame
  const GROW = { body: [1.1, 1.08, 0.06], face: [1.12, 1.12, 0.02], hand: [1.35, 1.35, 0.03, 0.04] };   // [wider, taller, metres added, smallest half-size as a share of the hero's scale]
  const kindOf = v => (/^face/.test(v) ? 'face' : /^hand/.test(v) ? 'hand' : 'body');   // face34, face34l, faceside: the face close-up from other angles
  const fits = {};
  for (const v of shots.filter(s => kindOf(s) === 'body')) {
    let pts = [];
    for (const t of frames) { await h('heroPose', clip, t); pts = pts.concat(await page.evaluate(() => window.__h.heroPts(null).map(p => [p.x, p.y, p.z]))); }
    fits[v] = await page.evaluate(([v, yaw, pts, grow]) => window.__h.heroFit(v, yaw, pts.map(p => new THREE.Vector3(p[0], p[1], p[2])), grow), [v, yaw, pts, GROW.body]);
  }
  let pi = null;
  for (const t of frames) {
    pi = await h('heroPose', clip, t);
    for (const v of shots) {
      const k = kindOf(v);
      let f = fits[v];
      if (k !== 'body') f = await page.evaluate(([v, yaw, part, grow]) => window.__h.heroFit(v, yaw, window.__h.heroPts(part), grow), [v, yaw, k === 'face' ? 'face' : v, GROW[k]]);
      await h('heroCam', f);
      const info = await h('heroRender');
      const ps = await shoot(`hero_${safe(hero)}_${safe(clip)}_${v}_t${fmtT(t)}.png`, null, { t, view: v, clipTime: pi.time, renderer: info });
      if (ps && ps.notBg < 0.01) { errors.push(`hero not in frame: hero_${hero}_${clip}_${v}_t${fmtT(t)}.png (only ${(ps.notBg * 100).toFixed(1)}% of the picture is not background)`); fatal = true; }
    }
  }
  if (pi) Object.assign(stats.hero, { duration: pi.duration, loop: pi.loop });
  stats.model = await h('heroModel');
  if (STATS) { stats.frame = await h('heroFrameTime', 8); stats.renderer = await h('info'); }
}

async function modeList() {
  const t = await boot({ 'flagdash-onboard': 'done' }, null);
  await waitFor('models/anims.json and anims_home.json', async () => { await inGame('loadAnims();loadHomeAnims();0'); const x = await h('table'); return { ok: !!(x.clips && x.homeClips) }; }, { timeout: 20000 });
  stats.list = await h('table');
  stats.list.heroOut = t.heroOut;
}
async function modeEval() {
  const code = str(A.code, ''); if (!code) fail('eval needs --code "<js expression>"');
  await boot({ 'flagdash-onboard': 'done', ...(A.hero ? { 'flagdash-char': String(A.hero) } : {}) }, null);
  await settle();
  let r; try { r = await inGame(code); } catch (e) { fail('eval: ' + e.message.split('\n')[0]); }
  await page.waitForTimeout(150);   // lets anything the code started (timers, promises) report its errors
  try { JSON.stringify(r); stats.eval = r === undefined ? null : r; } catch (e) { stats.eval = String(r); }
}

function finish(code) {
  if (finished) return; finished = true;
  if (missing.size) (flag(A.strict) ? errors : notes).push('files the game asked for that are not in the repo: ' + [...missing].join(', '));
  const uniq = a => [...new Set(a)];
  const out = { files, errors: uniq(errors), stats, notes: uniq(notes) };
  for (const e of out.errors) console.error('[shot] ERROR ' + e);
  for (const n of out.notes) console.error('[shot] note  ' + n);
  if (flag(A.strict) && out.errors.length) code = 1;
  console.log(JSON.stringify(out));
  process.exitCode = code;
}

(async () => {
  if (!MODE || flag(A.help) || !MODES.includes(MODE)) { console.error(USAGE); if (MODE && !MODES.includes(MODE)) console.error(`\nunknown mode "${MODE}"`); process.exitCode = MODE && MODES.includes(MODE) ? 0 : 2; finished = true; return; }
  const total = Math.max(60000, num(A.timeout, 60000) * 5);
  const hard = setTimeout(() => { errors.push('harness: gave up after ' + Math.round(total / 1000) + ' s in total'); fatal = true; finish(1); process.exit(1); }, total); hard.unref();
  try {
    readCommon();
    fs.mkdirSync(OUT, { recursive: true });
    stats.mode = MODE;
    await ({ home: modeHome, race: modeRace, fly: modeFly, hero: modeHero, list: modeList, eval: modeEval })[MODE]();
    // --code in any other mode: run it after the shots, inside the game's scope (window.__h.hs is the hero-mode stage)
    if (MODE !== 'eval' && A.code && A.code !== true) { try { const r = await inGame(String(A.code)); stats.eval = r === undefined ? null : r; } catch (e) { errors.push('harness: --code: ' + e.message.split('\n')[0]); fatal = true; } }
    if (flag(A.sheet) && files.length) await makeSheet(`${MODE}_sheet_${safe([A.hero, A.track, A.clip || A.move].filter(x => x && x !== true).join('_') || 'all')}.png`, Math.round(num(A.cell, 300)));
    if (MODE !== 'list' && MODE !== 'eval' && !files.length) { errors.push('harness: no screenshot was made'); fatal = true; }
  } catch (e) {
    if (!(e instanceof Stop)) { errors.push('harness: ' + String(e && e.message || e).split('\n')[0]); fatal = true; if (VERBOSE) console.error(e); }
  } finally {
    try { if (page) tickErrs(await page.evaluate(() => (window.__ryfClock ? window.__ryfClock.errs.splice(0) : [])).catch(() => [])); } catch (e) { /* page gone */ }
    try { if (browser) await browser.close(); } catch (e) { /* gone */ }
    try { if (server) server.close(); } catch (e) { /* gone */ }
    finish(fatal ? 1 : 0);
  }
})();
