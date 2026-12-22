// Procedural canvas textures for the world (no image files). Everything is drawn once at start-up.
// Value noise (hash → bilinear → fbm, in texpaint.js) is the only maths here; grain, plaster, cork, knit and frost lean on it.
// round 28: the per-pixel textures are painted by a small pool of workers (texworker.js), in parallel and off the main
// thread. Each call still returns its texture at once (blank); the pixels land a moment later and texturesReady()
// resolves when every one has. The world waits for that before its first visible frame.
import * as THREE from 'three';
import { hash, fbm, runBand, sizeOf } from './texpaint.js';

const mk = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export { fbm };
export const rand = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })();

function tex(c, { srgb = true, repeat = null, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = aniso;
  return t;
}

// ---------------------------------------------------------------- the worker pool (round 28)
const jobs = new Map();      // recipe + options → { canvas, ready }: the same texture asked twice is painted once
const pending = new Set();   // promises still painting
let pool = null, queue = [], nextId = 1, flushQueued = false;
const waiting = new Map();   // job id → { resolve, reject, name, opts }

function startPool() {
  if (pool !== null) return pool;
  pool = [];
  if (typeof Worker === 'undefined') return pool;
  const n = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 2) - 1));
  for (let k = 0; k < n; k++) {
    try {
      const w = new Worker(new URL('./texworker.js', import.meta.url), { type: 'module' });
      w.busy = 0;
      w.onmessage = ({ data }) => { w.busy--; const job = waiting.get(data.id); waiting.delete(data.id); feed(w); if (!job) return; if (data.error) job.reject(new Error(data.error)); else job.resolve(new Uint8ClampedArray(data.buf)); };
      w.onerror = (e) => { e.preventDefault?.(); retire(w); };
      pool.push(w);
    } catch { /* no module workers here: the main thread paints */ }
  }
  return pool;
}
/** a worker that failed to start: its jobs (and any later ones, if none are left) are painted on the main thread */
function retire(w) {
  pool = pool.filter((x) => x !== w);
  for (const [id, job] of waiting) if (job.worker === w) { waiting.delete(id); paintHere(job); }
  if (!pool.length) { const q = queue; queue = []; q.forEach(paintHere); }
}
function paintHere(job) { try { job.resolve(runBand(job.name, job.opts, job.y0, job.y1).data); } catch (e) { job.reject(e); } }
function feed(w) {
  const job = queue.shift(); if (!job) return;
  const id = nextId++; job.worker = w; w.busy++; waiting.set(id, job);
  w.postMessage({ id, name: job.name, opts: job.opts, y0: job.y0, y1: job.y1 });
}
/** start the queued jobs: biggest first, one per idle worker (the rest as workers free up) */
function flush() {
  flushQueued = false;
  if (!pool.length) { const q = queue; queue = []; q.forEach(paintHere); return; }
  queue.sort((a, b) => b.px - a.px);
  for (const w of pool) if (!w.busy) feed(w);
}
/** recipe `name` painted into a canvas: { canvas, ready } (the canvas is blank until ready resolves) */
export function painted(name, opts) {
  const key = name + JSON.stringify(opts);
  let job = jobs.get(key);
  if (job) return job;
  const [w, h] = sizeOf(name, opts), canvas = mk(w, h), g = canvas.getContext('2d');
  const workers = startPool().length;
  // big pictures go out as bands (even row counts, so 2×2 strands never split), about 64k pixels or more each
  const bands = Math.max(1, Math.min(workers || 1, Math.floor(w * h / 65536)));
  const step = Math.ceil(h / bands / 2) * 2, parts = [];
  for (let y0 = 0; y0 < h; y0 += step) {
    const y1 = Math.min(h, y0 + step), put = (d) => g.putImageData(new ImageData(d, w, y1 - y0), 0, y0);
    parts.push(new Promise((resolve, reject) => { queue.push({ name, opts, y0, y1, px: w * (y1 - y0), resolve, reject }); })
      .then(put)
      .catch((e) => { console.warn('[textures]', name, e); paintHere({ name, opts, y0, y1, resolve: put, reject: () => {} }); }));
  }
  const ready = Promise.all(parts).then(() => {});
  job = { canvas, ready }; jobs.set(key, job);
  pending.add(ready); ready.finally(() => pending.delete(ready));
  if (!flushQueued) { flushQueued = true; queueMicrotask(flush); }
  return job;
}
/** a texture painted by recipe `name`; its pixels arrive later (needsUpdate is set then) */
function job(name, opts, texOpts, after) {
  const { canvas, ready } = painted(name, opts);
  const t = tex(canvas, texOpts);
  after?.(t);
  ready.then(() => { t.needsUpdate = true; });
  return t;
}
/** resolves once every texture asked for so far has its pixels */
export function texturesReady() { return Promise.all([...pending]).then(() => (pending.size ? texturesReady() : undefined)); }

/** Wood grain. planks>0 → floorboards (rows of planks with tone variation). */
export function woodTexture({ light = '#b98a62', dark = '#7a5238', planks = 0, size = 512, repeat = [1, 1] } = {}) {
  return job('wood', { light, dark, planks, size }, { repeat });
}

/** Warm plaster wall — low-contrast mottling so moonlight and lamp light have something to graze. */
export function plasterTexture({ base = '#e6d3c2', size = 256, repeat = [3, 2] } = {}) {
  return job('plaster', { base, size }, { repeat });
}

/** Chunky knit: rows of V stitches with soft shading. */
export function knitTexture({ base = '#d89aa3', size = 256, repeat = [3, 3] } = {}) {
  return job('knit', { base, size }, { repeat });
}

/** Fluffy rug / felt. */
export function fluffTexture({ base = '#efe2d2', size = 256, repeat = [2, 2] } = {}) {
  return job('fluff', { base, size }, { repeat });
}

/** Cork board. */
export function corkTexture({ size = 256 } = {}) {
  return job('cork', { size }, { repeat: [2, 1.4] });
}

/** Notebook / paper page with ruled lines and a few handwritten scribbles. */
export function paperTexture({ lines = true, scribble = 'left', w = 256, h = 340, tint = '#f8f1e3' } = {}) {
  const c = mk(w, h), g = c.getContext('2d');
  g.fillStyle = tint; g.fillRect(0, 0, w, h);
  const grd = g.createLinearGradient(scribble === 'left' ? w : 0, 0, scribble === 'left' ? w - 40 : 40, 0);
  grd.addColorStop(0, 'rgba(120,90,60,.22)'); grd.addColorStop(1, 'rgba(120,90,60,0)');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  if (lines) { g.strokeStyle = 'rgba(110,140,190,.35)'; g.lineWidth = 1; for (let y = 40; y < h - 12; y += 15) { g.beginPath(); g.moveTo(14, y); g.lineTo(w - 14, y); g.stroke(); } }
  g.strokeStyle = 'rgba(60,52,70,.75)'; g.lineWidth = 1.4; g.lineCap = 'round';
  const rows = scribble === 'left' ? 12 : 7;
  for (let r = 0; r < rows; r++) {
    const y = 37 + r * 15; let x = 22 + (scribble === 'right' ? 16 : 0); const end = w - 24 - hash(r, 9) * 70;
    if (scribble === 'right') { g.strokeRect(22, y - 8, 8, 8); if (r < 3) { g.beginPath(); g.moveTo(23, y - 4); g.lineTo(26, y - 1); g.lineTo(31, y - 10); g.stroke(); } }
    g.beginPath(); g.moveTo(x, y - 3);
    while (x < end) { x += 3 + hash(x, r) * 3; g.lineTo(x, y - 3 - Math.sin(x * .9 + r) * 3 * hash(r, x)); }
    g.stroke();
  }
  if (scribble === 'left') { // a tiny moon + star doodle
    g.strokeStyle = 'rgba(200,140,60,.85)'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(w - 50, h - 50, 18, Math.PI * .3, Math.PI * 1.7); g.arc(w - 58, h - 52, 14, Math.PI * 1.6, Math.PI * .4, true); g.stroke();
    star(g, w - 90, h - 70, 8); g.stroke();
  }
  return tex(c);
}
function star(g, x, y, r, n = 5) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n - Math.PI / 2, rr = i % 2 ? r * .45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath();
}

/** Small wall calendar (December) for the cork board. */
export function calendarTexture() {
  const w = 256, h = 300, c = mk(w, h), g = c.getContext('2d');
  g.fillStyle = '#fbf6ec'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#c98a8f'; g.fillRect(0, 0, w, 58);
  g.fillStyle = '#fff8ee'; g.font = '600 34px Georgia, serif'; g.textAlign = 'center'; g.fillText('december', w / 2, 40);
  g.font = '14px sans-serif'; g.fillStyle = '#7d6b66';
  const startDow = 2; // Dec 1 2026 is a Tuesday
  for (let d = 1; d <= 31; d++) {
    const i = d - 1 + startDow, col = i % 7, row = Math.floor(i / 7), x = 22 + col * 35, y = 90 + row * 38;
    g.fillStyle = '#7d6b66'; g.fillText(String(d), x, y);
    if (d === 19) { g.strokeStyle = '#d99a3a'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y - 5, 13, 0, Math.PI * 2); g.stroke(); }
    if (d === 21) { g.fillStyle = 'rgba(201,138,143,.35)'; g.fillRect(x - 14, y - 18, 28, 26); }
  }
  return tex(c);
}

/** Text label (course codes on glass-folder tabs, etc.). */
export function labelTexture(text, { bg = '#f6efe2', fg = '#3a332f', w = 256, h = 96, font = '600 52px Georgia, serif' } = {}) {
  const c = mk(w, h), g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 3);
  return tex(c);
}

/** Moon disc with soft maria + limb darkening. Alpha outside the disc. */
export function moonTexture(size = 256) {
  return job('moon', { size });
}

/** Soft radial glow sprite (white; tint via material colour). */
export function glowTexture(size = 128, falloff = 2.2) {
  const c = mk(size), g = c.getContext('2d'), r = size / 2;
  const grd = g.createRadialGradient(r, r, 0, r, r, r);
  for (let i = 0; i <= 10; i++) { const t = i / 10; grd.addColorStop(t, `rgba(255,255,255,${Math.pow(1 - t, falloff).toFixed(3)})`); }
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  return tex(c, { srgb: false });
}

/** Vertical flutes as a tangent-space normal map (fluted glass folder). */
export function fluteNormalTexture(size = 128, flutes = 22) {
  return job('flute', { size, flutes }, { srgb: false });
}

/** Ice surface: roughness (G) with scratches, and a sparse star-glint emissive map. */
export function iceTextures(size = 512) {
  const r = mk(size), g = r.getContext('2d');
  const img = g.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = fbm(x / size * 6, y / size * 6, 4);
    const v = 40 + n * 90; const i = (y * size + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = 'rgba(200,200,200,.35)'; g.lineWidth = 1;
  for (let i = 0; i < 160; i++) { // old blade scratches
    const x = rand() * size, y = rand() * size, a = rand() * Math.PI * 2, L = 30 + rand() * 120;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + .4) * L * .5, y + Math.sin(a + .4) * L * .5, x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
  }
  const s = mk(size), sg = s.getContext('2d');
  sg.fillStyle = '#000'; sg.fillRect(0, 0, size, size);
  for (let i = 0; i < 260; i++) {
    const x = rand() * size, y = rand() * size, b = rand();
    sg.fillStyle = `rgba(${200 + b * 55},${215 + b * 40},255,${.25 + b * .75})`;
    sg.beginPath(); sg.arc(x, y, b > .97 ? 1.8 : .9, 0, Math.PI * 2); sg.fill();
  }
  return { roughness: tex(r, { srgb: false, repeat: [1, 1] }), glints: tex(s) };
}

/** Snowy park ground with darker footpaths looping the pond. Centred on the pond. */
export function parkTexture(size = 512) {
  return job('park', { size });
}

/** Heart-shaped leaf alpha + colour (ivy). */
export function leafTexture(size = 64) {
  const c = mk(size), g = c.getContext('2d');
  g.translate(size / 2, size * .92);
  g.fillStyle = '#4f7a4a';
  g.beginPath(); g.moveTo(0, 0);
  g.bezierCurveTo(-size * .55, -size * .35, -size * .38, -size * .95, 0, -size * .7);
  g.bezierCurveTo(size * .38, -size * .95, size * .55, -size * .35, 0, 0); g.fill();
  g.strokeStyle = 'rgba(190,220,170,.5)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -size * .66); g.stroke();
  return tex(c);
}

/** Sheer curtain weave (alpha via luminance in the map). */
export function sheerTexture(size = 128) {
  return job('sheer', { size }, { repeat: [4, 4] });
}

// ---------------------------------------------------------------- round 5: the cozy pass (rug, tulle, boucle)
/** Rug fibres for shell texturing: grey = strand height 0..1 in 2×2-texel strands, clumped into curly locks
 *  (sheepskin). Used as alphaMap on every shell layer; layer k keeps texels whose height ≥ k. No mipmaps (the
 *  strands must stay crisp, or the top shells vanish at a distance). */
export function rugFibreTexture(size = 256, repeat = [5, 4]) {
  return job('rugFibre', { size }, { srgb: false, repeat, aniso: 1 }, (t) => { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; });
}
/** Rug colour + alpha: a soft sheepskin outline (wobbly ellipse) in the alpha, so the pile rolls off at the edge. */
export function rugShapeTexture({ base = '#fbe7b5', size = 512 } = {}) {
  return job('rugShape', { base, size });
}
/** Tulle (round 18e): bobbinet, a fine hexagonal net, as an alpha map. Threads are thin (about a third of the cloth),
 *  the holes are open, the hexes run a touch tall like real bobbinet, and the threads thicken a little where they
 *  cross (knots). Each thread's width wanders a bit (hash per cell, periodic, so the tile is seamless). Seen across
 *  the room the net is finer than a pixel and melts into a ~30% haze through the mipmaps: the visible character comes
 *  from the folds and the drape map (makeTulle), as with real tulle. Exact edge distance: nearest lattice point and
 *  the bisector to each neighbour (a Voronoi of the hex lattice). */
export function tulleTexture(size = 256, repeat = [30, 32]) {   // 8 × 16 cells a tile, 32 px a cell: cheap to draw, same net
  return job('tulle', { size }, { srgb: false, repeat });
}
/** Tulle drape (round 18e), one per panel across its whole width and drop (not tiled): r = how dense the net looks
 *  there (.5 = as woven): long soft streaks down the length where the cloth hung folded on the bolt, and faint crushed
 *  creases; g = the doubled bits: a narrow hem at the bottom and both sides and a heading tape at the rod, each with a
 *  stitch line just inside. */
export function tulleDrapeTexture(w = 192, h = 384) {
  return job('tulleDrape', { w, h }, { srgb: false }, (t) => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; });
}
/** Boucle: little loops as a tangent-space normal map (from a lumpy height field). */
export function boucleNormalTexture(size = 256, repeat = [3, 3]) {
  return job('boucle', { size }, { srgb: false, repeat });
}
