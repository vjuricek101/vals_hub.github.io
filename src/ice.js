// Ice desk (motion-engineer). Contract: docs/contract.md § Ice.
/* ice.js — the always-drawing skater: the CARVING layer of the frozen pond.
 *
 * What it is
 *   One square 2D canvas in rink space (0..1, y down) with a TRANSPARENT background, so it composites over any ice
 *   material. A skater ("pen") walks along polyline PATHS at a set speed and carves them incrementally: each step
 *   only the few pixels the pen just crossed are stroked — 3 passes: a wide faint lantern glow, a pale frost scratch,
 *   a thin warm-gold line — plus sparse glitter stamped from pre-rendered sprites. No full redraws, no filters.
 *
 * Where the paths come from
 *   The active MODE turns REAL store data into paths: schedule blocks → figures on a clock dial, done tasks →
 *   flourishes, deadlines → a star route, the class you're in → cursive letters, nav → arcs between regions,
 *   focus → a spiral. When nothing is queued the mode hands out an idle path (a faint lazy glide), so the skater
 *   never stops and never follows the mouse. Gaps between paths become faint "skating" connectors (cubic Bézier
 *   from the pen's heading into the next path's start tangent).
 *
 * Healing
 *   Old strokes fade by `destination-out` over 16 horizontal bands, round-robin, two bands per step, and a band is
 *   only touched once its accumulated fade reaches ≥ 15 % (smaller alphas round away in 8-bit and leave ghosts).
 *   The heal mask has the mode's FROZEN marks cut out (clock ticks, deadline stars, region labels) so they never
 *   heal. Each mode sets a half-life; modes that accumulate on purpose use long ones. A "resurface" is a zamboni
 *   sweep left → right that clears columns and re-stamps the frozen layer.
 *
 * Determinism
 *   No Math.random / Date.now inside step(): a seeded PRNG and a VIRTUAL clock (clockMin, day) advanced by
 *   dt × timeLapse. Same dt sequence + same store events → same pixels.
 *
 * API (contract)  createIce({ size, store, mode = 'daywins' }) → { canvas, dirty, pen, step(dt, now), setMode(id), mode, dispose() }
 * Extras (for ice-concepts.html / demos): timeLapse (number), clock {min, day}, setClock(min, day), resurface(sec),
 *   prime(sec) (fast-forward, for reduced-motion stills), status() (one-line text), skip() (cursive: next phrase).
 */

const TAU = Math.PI * 2;
const DAY0 = 7 * 60, DAY1 = 24 * 60;            // the clock dial runs 7:00 → 24:00
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => t * t * (3 - 2 * t);
const hhmm = (m) => { m = ((Math.floor(m) % 1440) + 1440) % 1440; return `${String(m / 60 | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

export const MODES = [
  { id: 'clock', name: 'Day clock', ties: 'Planner › Schedule',
    meaning: 'The rink is today’s clock face. The skater stands at “now” and has carved your planned day behind it, with one figure per kind of block.' },
  { id: 'flourish', name: 'Done flourishes', ties: 'Planner › Today (sticky notes)',
    meaning: 'Every sticky note you check off becomes a flourish carved in a fresh spot. By evening the ice is full of today’s wins, and it gets resurfaced at midnight.' },
  { id: 'constellation', name: 'Deadline constellation', ties: 'Planner › Calendar (hard deadlines)',
    meaning: 'Hard deadlines are stars frozen in the ice, spiralling outward by days away. Nearer ones glow brighter. The skater visits them in due order, and a missed one becomes a crack.' },
  { id: 'cursive', name: 'Formula cursive', ties: 'Course notes › Notes + Formula sheets',
    meaning: 'The skater writes the key formula of the class you’re in as one continuous cursive line, lets it melt, then writes the next one.' },
  { id: 'trail', name: 'Where you’ve been', ties: 'Navigation (every page)',
    meaning: 'Each area of the site is a region of the rink. The skater arcs to wherever you go and lingers there, so the session leaves a memory map.' },
  { id: 'spiral', name: 'Focus spiral', ties: 'Focus timer (hub / planner)',
    meaning: 'Starting a focus session makes the skater carve a spiral inward that closes exactly when the timer ends. If you stop early, the spiral stays partial.' },
  { id: 'hello', name: 'hi ♡', ties: 'The pond (landing)',
    meaning: 'A little “hi” is already carved into the ice floe, and every time you open the pond the skater draws a heart beside it.' },
  { id: 'daywins', name: 'Day clock + wins', ties: 'Planner › Schedule + Today', hybrid: true,
    meaning: 'Hybrid: today’s schedule is the clock face, and each finished sticky note is pinned as a flourish at the time you did it.' },
];

/* ------------------------------------------------------------------ utils */
function readTokens() {
  const D = { lantern: '#f5c46a', starlight: '#fff3d2', frost: '#cdd8ec', 'frost-dim': '#8e9bb8', ember: '#e88f4a',
    blush: '#e9b8b0', 'dusk-glow': '#c79ac4', 'night-0': '#060a18' };
  try {
    const cs = getComputedStyle(document.documentElement);
    for (const k in D) { const v = cs.getPropertyValue('--' + k).trim(); if (/^#[0-9a-f]{6}$/i.test(v)) D[k] = v; }
  } catch { /* no DOM: defaults */ }
  return D;
}
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// uniform Catmull-Rom through [x,y,...] → dense [x,y,...]
function catmull(p, sub = 6) {
  const n = p.length / 2; if (n < 3) return linear(p, sub);
  const P = (i) => { i = clamp(i, 0, n - 1); return [p[i * 2], p[i * 2 + 1]]; }, out = [p[0], p[1]];
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = P(i - 1), [x1, y1] = P(i), [x2, y2] = P(i + 1), [x3, y3] = P(i + 2);
    for (let s = 1; s <= sub; s++) {
      const t = s / sub, t2 = t * t, t3 = t2 * t;
      out.push(.5 * (2 * x1 + (-x0 + x2) * t + (2 * x0 - 5 * x1 + 4 * x2 - x3) * t2 + (-x0 + 3 * x1 - 3 * x2 + x3) * t3),
        .5 * (2 * y1 + (-y0 + y2) * t + (2 * y0 - 5 * y1 + 4 * y2 - y3) * t2 + (-y0 + 3 * y1 - 3 * y2 + y3) * t3));
    }
  }
  return out;
}
function linear(p, sub = 4) {
  const out = [p[0], p[1]];
  for (let i = 2; i < p.length; i += 2) for (let s = 1; s <= sub; s++) { const t = s / sub; out.push(p[i - 2] + (p[i] - p[i - 2]) * t, p[i - 1] + (p[i + 1] - p[i - 1]) * t); }
  return out;
}
function bez3(x0, y0, x1, y1, x2, y2, x3, y3, n) {
  const out = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push(u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3); }
  return out;
}
function bez2(x0, y0, x1, y1, x2, y2, n) {
  const out = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push(u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2); }
  return out;
}
function circle(cx, cy, r, a0, turns = 1, n = 64, dir = 1) {
  const out = [], N = Math.max(8, Math.ceil(n * turns));
  for (let i = 0; i <= N; i++) { const a = a0 + dir * TAU * turns * i / N; out.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
  return out;
}

/* ------------------------------------------------------------------ single-stroke script font
   Hand-drawn monoline cursive on a grid: baseline y=0, x-height 5, ascender 9, descender -4, caps 8 (y up).
   Lowercase glyphs enter at (0,~1) and exit at (w,~1) so consecutive letters join into ONE stroke.
   Strokes split by '|'. Prefix '!' = sharp polyline (no smoothing), '*' = deferred (i-dots, t-bars, A-bar are
   drawn after the word, like real handwriting). [advance, strokes] */
const FONT = {
  a: [5.4, '0,1 2.6,4.3 3.8,4.8 2.2,5.1 0.8,3.8 0.7,1.4 1.8,0.2 3.2,1 3.9,3.2 4,5 3.9,2 4.3,0.3 5.4,1'],
  c: [4.4, '0,1 2.4,3.8 3.6,4.7 2.4,5 0.9,3.7 0.7,1.4 1.8,0.2 3.2,0.4 4.4,1.2'],
  d: [5.4, '0,1 2.6,4.3 3.8,4.8 2.2,5.1 0.8,3.8 0.7,1.4 1.8,0.2 3.2,1 3.9,3.2 4.4,9 4.1,4 4,1.5 4.4,0.3 5.4,1'],
  e: [4.4, '0,1 1.6,2 3.4,3.2 3.6,4.4 2.8,5 1.6,4.4 0.8,2.6 1,0.9 2,0.1 3.4,0.4 4.4,1.2'],
  f: [3.8, '0,1 1.8,4 3,7.6 2.8,9 2,8.6 1.6,6 1.6,1 1.4,-2.5 1,-4 0.6,-3 1.2,-0.8 2.6,0.4 3.8,1.2'],
  g: [5, '0,1 2.6,4.3 3.8,4.8 2.2,5.1 0.8,3.8 0.7,1.6 1.8,0.4 3.2,1.2 3.9,3.2 4,5 3.8,0 3.2,-3 2,-4 0.9,-3.4 1.6,-1.6 3.4,-0.2 5,1'],
  h: [5.4, '0,1 1.6,4 2.4,7.4 2.1,9 1.4,7.8 1.1,3 1,0 1.6,2.6 2.6,4.6 3.6,4.8 4,3.6 3.8,1 4.2,0.2 5.4,1'],
  i: [3.4, '0,1 1.2,3 2,5 1.7,2 1.6,0.6 2.2,0.1 3.4,1|*1.9,6.6 2.2,7'],
  k: [4.8, '0,1 1.6,4 2.4,7.4 2.1,9 1.4,7.8 1.1,3 1,0 1.3,2 2.6,4.2 3.6,4.6 3.4,3.2 1.6,2.4 2.8,1.6 3.6,0.2 4.8,1'],
  l: [3.4, '0,1 1.8,4.2 2.8,7.6 2.5,9 1.7,7.8 1.3,3 1.4,0.6 2,0.1 3.4,1'],
  m: [6.6, '0,1 0.8,3.6 1,5 1,0 1.3,3 2.2,4.8 3,4.6 3.1,0 3.4,3 4.3,4.8 5.1,4.6 5.1,1.2 5.5,0.2 6.6,1'],
  n: [4.8, '0,1 0.8,3.6 1,5 1,0 1.3,3 2.3,4.8 3.2,4.6 3.3,1.2 3.7,0.2 4.8,1'],
  o: [5, '0,1 2.4,3.6 3,4.9 1.8,5 0.7,3.6 0.8,1.2 1.8,0.1 3,0.8 3.4,2.8 3,4.9 3.8,4.4 5,4.2'],
  p: [4.6, '0,1 1,3.4 1.4,5 1.2,0 0.8,-4 1.2,-1 1.4,2.8 2.4,4.6 3.4,4.6 3.9,3 3.4,0.8 2.2,0.1 1.3,0.6 2.8,0.6 4.6,1.2'],
  r: [3.8, '0,1 1,3.4 1.4,5 2,4.4 2.8,4.6 2.4,3.6 2.2,1 2.6,0.2 3.8,1'],
  s: [4.2, '0,1 1.6,3.4 2.4,5 2.9,3.4 3.3,1.6 2.6,0.2 1.2,0.3 0.6,1 2.4,0.6 4.2,1.2'],
  t: [3.4, '0,1 1.4,3.6 2.2,7 1.7,3 1.6,0.8 2.2,0.1 3.4,1|*0.6,5 3.4,5.2'],
  u: [4.9, '0,1 0.8,3.6 1,5 0.9,1.4 1.5,0.2 2.6,0.8 3.3,3 3.5,5 3.4,1.2 3.8,0.2 4.9,1'],
  v: [5.2, '0,1 0.9,3.8 1.2,5 2.2,0.1 3.6,5 4.4,4.6 5.2,4.4'],
  y: [5, '0,1 0.8,3.6 1,5 0.9,1.4 1.5,0.2 2.6,0.8 3.3,3 3.5,5 3.4,0 2.8,-3 1.8,-4 0.8,-3.2 1.6,-1.4 3.4,-0.2 5,1'],
  A: [6.4, '!0.2,0 3.2,8 6,0|*!1.4,3 5,3'],
  B: [5.4, '!1,0 1,8|0.4,7.4 2,8.2 3.8,8 4.6,6.8 3.8,4.6 1.4,4.2 3.8,4.2 5,3 4.6,0.8 3,0 1.2,0.2 0.4,0.8'],
  C: [5.6, '5,7 4,8 2.6,8.1 1,6.8 0.4,4 0.9,1.4 2.4,0.1 4,0.2 5.4,1.2'],
  I: [3.6, '!0.4,8 3.2,8|!1.8,8 1.8,0|!0.4,0 3.2,0'],
  P: [5.2, '!1,0 1,8|1,8 3.4,8 4.6,7 4.6,5.4 3.4,4.4 1,4.4'],
  T: [5.4, '!0,8 5.2,8|!2.6,8 2.6,0'],
  W: [7, '!0,8 1.7,0 3.5,6 5.3,0 7,8'],
  '=': [4.8, '!0.6,3.4 4.2,3.4|!0.6,1.6 4.2,1.6'],
  '·': [2.4, '1.2,2.4 1.6,2.7 1.2,3.1 0.8,2.7 1.2,2.4'],
  '(': [3.2, '2.6,9 1,6 0.6,2.5 1,-1 2.6,-3'],
  ')': [3.2, '0.6,9 2.2,6 2.6,2.5 2.2,-1 0.6,-3'],
  ',': [2.4, '1.4,0.6 1.4,0 0.6,-1.8'],
  '≥': [4.8, '!0.6,5.6 4.2,3.8 0.6,2|!0.6,0.4 4.2,0.4'],
  '0': [4.6, '2.3,8 0.9,6.6 0.5,4 0.9,1.2 2.3,0 3.7,1.2 4.1,4 3.7,6.6 2.3,8'],
};
const SPACE = 2.6, TRACK = .3, JOIN = 3.6, SLANT = .2;
// the key formula / term per class (store course ids); 'none' = hub & planner greetings
const PHRASES = {
  ee180: ['CPI', 'T = IC·CPI·t', 'Amdahl'],
  cs217: ['min(peak, BW·AI)', 'roofline', 'systolic'],
  ee292a: ['slack ≥ 0', 'setup', 'timing'],
  none: ['heyy val', 'one thing at a time', 'you got this'],
};
const glyphW = (line) => [...line].reduce((w, ch) => w + (ch === ' ' ? SPACE : (FONT[ch]?.[0] ?? 3) + TRACK), 0);

// → [{ pts:[gx,gy,...] in glyph units (absolute x), sharp }] in writing order (deferred marks after each word)
function textStrokes(line) {
  const out = [], deferred = []; let cx = 0, cur = null;
  const flush = () => { out.push(...deferred); deferred.length = 0; cur = null; };
  for (const ch of line) {
    if (ch === ' ') { flush(); cx += SPACE; continue; }
    const g = FONT[ch]; if (!g) { cx += 3; continue; }
    g[1].split('|').forEach((raw, j) => {
      let s = raw.trim(), def = false, sharp = false;
      while (s[0] === '*' || s[0] === '!') { if (s[0] === '*') def = true; else sharp = true; s = s.slice(1); }
      const pts = s.split(/\s+/).flatMap((pair) => { const [x, y] = pair.split(',').map(Number); return [x + cx, y]; });
      if (def) { deferred.push({ pts, sharp }); return; }
      if (j === 0 && cur && !cur.sharp && !sharp && Math.hypot(cur.pts.at(-2) - pts[0], cur.pts.at(-1) - pts[1]) < JOIN) { cur.pts.push(...pts); return; }
      cur = { pts, sharp }; out.push(cur);
    });
    cx += g[0] + TRACK;
  }
  flush();
  return out;
}

/* ------------------------------------------------------------------ flourish shapes (unit radius, y up) */
const SHAPES = {
  star() { const p = []; for (let i = 0; i <= 10; i++) { const a = Math.PI / 2 + i * TAU / 10, r = i % 2 ? .42 : 1; p.push(Math.cos(a) * r, Math.sin(a) * r); } return linear(p, 8); },
  heart() { const p = []; for (let i = 0; i <= 96; i++) { const t = i / 96 * TAU; p.push(16 * Math.sin(t) ** 3 / 17, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17 + .2); } return p; },
  curl() { const p = []; for (let i = 0; i <= 120; i++) { const u = i / 120; p.push(-1.1 + 2.2 * u - .42 * Math.sin(3 * TAU * u), .42 * Math.cos(3 * TAU * u) - .42 + .5 * Math.sin(Math.PI * u)); } return p; },
  moon() {
    const p = [], c = .55, R = Math.hypot(Math.cos(2.2) - c, Math.sin(2.2));
    for (let i = 0; i <= 60; i++) { const a = 2.2 + (TAU - 4.4) * i / 60; p.push(Math.cos(a), Math.sin(a)); }
    const b0 = Math.atan2(Math.sin(TAU - 2.2), Math.cos(TAU - 2.2) - c) + TAU, b1 = Math.atan2(Math.sin(2.2), Math.cos(2.2) - c);
    for (let i = 1; i <= 60; i++) { const a = b0 + (b1 - b0) * i / 60; p.push(c + Math.cos(a) * R, Math.sin(a) * R); }
    return p;
  },
};
const SHAPE_FOR = { butter: 'star', rose: 'heart', sage: 'curl', sky: 'moon', lilac: 'curl', blush: 'heart', berry: 'heart', peach: 'star' };
const SHAPE_LIST = ['star', 'heart', 'curl', 'moon'];
function shapeAt(name, x, y, size, rot) {
  const u = SHAPES[name](), out = [], c = Math.cos(rot), s = Math.sin(rot);
  for (let i = 0; i < u.length; i += 2) { const ux = u[i], uy = -u[i + 1]; out.push(x + (ux * c - uy * s) * size, y + (ux * s + uy * c) * size); }
  return out;
}

/* ------------------------------------------------------------------ sprites (pre-rendered glows) */
function makeSprites(T, k) {
  const radial = (s, stops) => {
    const c = mk(s, s), g = c.getContext('2d'), r = s / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
    for (const [o, col] of stops) gr.addColorStop(o, col); g.fillStyle = gr; g.fillRect(0, 0, s, s); return c;
  };
  const [lr, lg, lb] = rgb(T.lantern), [sr, sg, sb] = rgb(T.starlight), [fr, fg, fb] = rgb(T.frost);
  const L = (a) => `rgba(${lr},${lg},${lb},${a})`, St = (a) => `rgba(${sr},${sg},${sb},${a})`, F = (a) => `rgba(${fr},${fg},${fb},${a})`;
  const spark = (() => {
    const s = Math.max(16, Math.round(64 * k)), c = mk(s, s), g = c.getContext('2d'), r = s / 2; g.translate(r, r);
    for (const [len, w, rot] of [[r, s * .028, 0], [r, s * .028, TAU / 4], [r * .42, s * .016, TAU / 8], [r * .42, s * .016, -TAU / 8]]) {
      g.save(); g.rotate(rot); const gr = g.createLinearGradient(-len, 0, len, 0);
      gr.addColorStop(0, L(0)); gr.addColorStop(.5, St(1)); gr.addColorStop(1, L(0));
      g.fillStyle = gr; g.beginPath(); g.moveTo(-len, 0); g.quadraticCurveTo(0, -w, len, 0); g.quadraticCurveTo(0, w, -len, 0); g.fill(); g.restore();
    }
    g.drawImage(radial(Math.round(s * .4), [[0, St(1)], [.3, L(.6)], [1, L(0)]]), -s * .2, -s * .2);
    return c;
  })();
  return {
    spark,
    dot: radial(Math.max(8, Math.round(24 * k)), [[0, St(1)], [.25, L(.8)], [1, L(0)]]),
    frostDot: radial(Math.max(8, Math.round(24 * k)), [[0, F(1)], [.35, F(.5)], [1, F(0)]]),
    halo: radial(Math.max(16, Math.round(128 * k)), [[0, L(.45)], [.3, L(.12)], [1, L(0)]]),
  };
}

/* ================================================================== engine */
export function createIce({ size = 1024, store = null, mode = 'daywins', clock = null, seed = 20261219, timeLapse = 1 } = {}) {
  const S = size, k = S / 1024, T = readTokens(), SP = makeSprites(T, k), rnd = mulberry32(seed);
  const canvas = mk(S, S), ctx = canvas.getContext('2d');
  const frozen = mk(S, S), fctx = frozen.getContext('2d');
  const mask = mk(S, S), mctx = mask.getContext('2d');
  const [lr, lg, lb] = rgb(T.lantern), [fr, fg, fb] = rgb(T.frost);
  const styleCache = new Map();
  const sty = (which, a) => {   // quantised rgba strings so we don't build a string per segment
    const q = Math.round(clamp(a, 0, 1) * 200), key = which * 1000 + q;
    let s = styleCache.get(key);
    if (!s) { s = which ? `rgba(${fr},${fg},${fb},${q / 200})` : `rgba(${lr},${lg},${lb},${q / 200})`; styleCache.set(key, s); }
    return s;
  };

  // virtual clock — seeded from the store's shared now() so ice, hub and planner agree. Day 0 = the day the ice started.
  const realNow = () => (store?.now ? store.now() : new Date());
  const originMs = (() => { const r = realNow(); return new Date(r.getFullYear(), r.getMonth(), r.getDate()).getTime(); })();
  const minOf = (d) => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  const dayOf = (d) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - originMs) / 864e5);
  let clockMin = clock ?? minOf(realNow());
  let day = clock == null ? dayOf(realNow()) : 0;

  // walker state
  const pen = { x: .5, y: .5, angle: 0, speed: 0 };
  let cur = null, dist = 0, idx = 0, queue = [];
  let pend = [], pendLen = 0, glitAcc = 0;
  // heal state
  const NB = 16, BH = S / NB, bandLast = new Float64Array(NB);
  let bandIx = 0, healT = 0, healHalf = 600, resurf = null;
  let M = null;
  const unsub = [];

  const ice = {
    canvas, dirty: true, pen, mode: null, timeLapse,
    setBounds: (f) => { bound = typeof f === 'function' ? f : null; },
    step, setMode, dispose, resurface, prime, setClock: (min, d) => { pinned = true; setClock(min, d); }, status: () => M?.status?.() ?? '', skip: () => M?.skip?.(),
    get clock() { return { min: clockMin, day }; },
  };

  /* ---------- carving ---------- */
  /* bounds (set by the pond): every path point is kept ≥ EDGE inside the ice, pulled straight toward the rink centre */
  let bound = null; const EDGE = .03;
  function keepIn(xy) {
    if (!bound) return xy;
    const out = Array.from(xy), cx = .5, cy = .49;
    for (let i = 0; i < out.length; i += 2) {
      const x = out[i], y = out[i + 1]; if (bound(x, y) >= EDGE) continue;
      let lo = 0, hi = 1; for (let k = 0; k < 12; k++) { const t = (lo + hi) / 2; if (bound(x + (cx - x) * t, y + (cy - y) * t) >= EDGE) hi = t; else lo = t; }
      out[i] = x + (cx - x) * hi; out[i + 1] = y + (cy - y) * hi;
    }
    return out;
  }
  function makePath(xy, o = {}) {
    xy = keepIn(xy);
    const n = xy.length / 2, pts = Float32Array.from(xy), cum = new Float32Array(n);
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
    return { pts, cum, n, len: cum[n - 1] || 0, gold: o.gold ?? 0, gArr: o.gArr || null, frost: o.frost ?? 1, fArr: o.fArr || null,
      speed: o.speed ?? .1, lapse: !!o.lapse, idle: !!o.idle, glit: o.glit ?? 1, onEnd: o.onEnd || null, tag: o.tag || '', conn: o.conn || null };
  }
  function carve(xy, g, f, glit = 1) {
    if (xy.length < 4) return;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
    const line = (w, style) => {
      ctx.lineWidth = w; ctx.strokeStyle = style; ctx.beginPath(); ctx.moveTo(xy[0] * S, xy[1] * S);
      for (let i = 2; i < xy.length; i += 2) ctx.lineTo(xy[i] * S, xy[i + 1] * S); ctx.stroke();
    };
    if (g > .02) line(11 * k, sty(0, .07 * g));       // warm glow
    if (f > .01) line(3.2 * k, sty(1, .5 * f));       // pale frost scratch
    if (g > .02) line(1.8 * k, sty(0, .9 * g));       // gold line
    ice.dirty = true;
    if (g > .25 && glit > 0) {                          // sparse glitter, stamped (persists until healed)
      let len = 0; for (let i = 2; i < xy.length; i += 2) len += Math.hypot(xy[i] - xy[i - 2], xy[i + 1] - xy[i - 1]);
      glitAcc += len * g * glit;
      while (glitAcc > .016) {
        glitAcc -= .016 * (.6 + rnd() * .8);
        if (rnd() < .5) { const j = (rnd() * (xy.length / 2 - 1) | 0) * 2; stamp(xy[j] + (rnd() - .5) * .006, xy[j + 1] + (rnd() - .5) * .006, rnd() < .12); }
      }
    }
  }
  function stamp(x, y, big, alpha) {
    const img = big ? SP.spark : SP.dot, s = big ? (10 + rnd() * 10) * k : (3 + rnd() * 4) * k;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = alpha ?? (.45 + rnd() * .5);
    ctx.drawImage(img, x * S - s / 2, y * S - s / 2, s, s); ctx.globalAlpha = 1; ice.dirty = true;
  }
  function burst(x, y, r) {   // little firework of rays + sparkles at the end of a figure
    for (let i = 0; i < 10; i++) {
      const a = i * TAU / 10 + rnd() * .3, r0 = r * .35, r1 = r * (.75 + rnd() * .35);
      carve([x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a) * r1, y + Math.sin(a) * r1], .85, .5, 0);
    }
    for (let i = 0; i < 9; i++) { const a = rnd() * TAU, d = r * (.3 + rnd() * .9); stamp(x + Math.cos(a) * d, y + Math.sin(a) * d, i < 3); }
    stamp(x, y, true, 1);
  }

  /* ---------- walker ---------- */
  function flush() {
    if (cur && pend.length >= 4) {
      const i = Math.min(idx, cur.n - 1);
      carve(pend, cur.gArr ? cur.gArr[i] : cur.gold, (cur.fArr ? cur.fArr[i] : 1) * cur.frost, cur.glit);
    }
    pend = [pen.x, pen.y]; pendLen = 0;
  }
  function connector(p) {
    const ex = p.pts[0], ey = p.pts[1], L = Math.hypot(ex - pen.x, ey - pen.y);
    let tx = (p.pts[2] ?? ex + 1) - ex, ty = (p.pts[3] ?? ey) - ey; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    const c = L * .4, xy = bez3(pen.x, pen.y, pen.x + Math.cos(pen.angle) * c, pen.y + Math.sin(pen.angle) * c, ex - tx * c, ey - ty * c, ex, ey, Math.ceil(12 + L * 160));
    const o = p.conn || {};
    return makePath(xy, { frost: o.frost ?? .2, gold: o.gold ?? 0, speed: o.speed ?? Math.max(.1, p.lapse ? 0 : p.speed), idle: p.idle, glit: 0, tag: 'conn' });
  }
  function nextPath() {
    const p = queue.length ? queue.shift() : M?.next?.();
    if (!p || p.n < 2) return p && p.n < 2 ? (p.onEnd?.(), null) : null;
    if (Math.hypot(p.pts[0] - pen.x, p.pts[1] - pen.y) > .006) { queue.unshift(p); return connector(p); }
    return p;
  }
  function abortCur() { flush(); cur = null; queue = queue.filter((p) => !p.idle); }
  function enqueue(paths, { interrupt = false, front = false } = {}) {
    const arr = (Array.isArray(paths) ? paths : [paths]).filter(Boolean);
    if (front) queue.unshift(...arr); else queue.push(...arr);
    if (interrupt && cur?.idle) abortCur();
  }
  function walk(dt) {
    let budget = dt, guard = 0; const x0 = pen.x, y0 = pen.y;
    while (budget > 1e-7 && guard++ < 48) {
      if (!cur) { cur = nextPath(); dist = 0; idx = 0; pend = [pen.x, pen.y]; pendLen = 0; if (!cur) break; }
      const spd = cur.speed * (cur.lapse ? ice.timeLapse : 1);
      if (spd <= 0) break;
      const go = Math.min(cur.len - dist, spd * budget), nd = dist + go;
      while (idx < cur.n - 1 && cur.cum[idx + 1] <= nd) { idx++; pend.push(cur.pts[idx * 2], cur.pts[idx * 2 + 1]); }
      let x = cur.pts[idx * 2], y = cur.pts[idx * 2 + 1];
      if (idx < cur.n - 1) {
        const seg = cur.cum[idx + 1] - cur.cum[idx], t = seg > 0 ? (nd - cur.cum[idx]) / seg : 0;
        x += (cur.pts[idx * 2 + 2] - x) * t; y += (cur.pts[idx * 2 + 3] - y) * t; pend.push(x, y);
      }
      pendLen += go; dist = nd; budget -= go / spd;
      const dx = x - pen.x, dy = y - pen.y;
      if (dx * dx + dy * dy > 1e-12) { const ta = Math.atan2(dy, dx); let da = ta - pen.angle; da = Math.atan2(Math.sin(da), Math.cos(da)); pen.angle += da * Math.min(1, .5 + dt * 10); }
      pen.x = x; pen.y = y;
      if (pendLen > 4 / 1024) { const keep = [x, y]; carveFrom(); pend = keep; pendLen = 0; }
      if (dist >= cur.len - 1e-9) { const p = cur; carveFrom(); cur = null; pend = [pen.x, pen.y]; p.onEnd?.(); }
    }
    pen.speed += (Math.hypot(pen.x - x0, pen.y - y0) / Math.max(dt, 1e-4) - pen.speed) * Math.min(1, dt * 8);
  }
  function carveFrom() {
    if (!cur || pend.length < 4) return;
    const i = Math.min(idx, cur.n - 1);
    carve(pend, cur.gArr ? cur.gArr[i] : cur.gold, (cur.fArr ? cur.fArr[i] : 1) * cur.frost, cur.glit);
  }

  /* ---------- healing + resurfacing ---------- */
  function setHeal(h) { healHalf = h; bandLast.fill(healT); }
  function heal(dt) {
    healT += dt;
    if (resurf) return;
    for (let n = 0; n < 2; n++) {
      const b = bandIx; bandIx = (bandIx + 1) % NB;
      if (!Number.isFinite(healHalf)) { bandLast[b] = healT; continue; }
      const a = 1 - Math.pow(.5, (healT - bandLast[b]) / healHalf);
      if (a < .15) continue;   // ≥ 15 % per touch: residue that 8-bit rounding can't remove stays ≤ 3/255
      ctx.globalCompositeOperation = 'destination-out'; ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(mask, 0, b * BH, S, BH, 0, b * BH, S, BH);
      bandLast[b] = healT; ice.dirty = true;
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  }
  function wipe() { ctx.clearRect(0, 0, S, S); ctx.drawImage(frozen, 0, 0); bandLast.fill(healT); ice.dirty = true; }
  function resurface(sec = 3) { resurf = { x: 0, dur: Math.max(.05, sec) }; }
  function resurfStep(dt) {
    if (!resurf) return;
    const nx = Math.min(1, resurf.x + dt / resurf.dur), a = Math.floor(resurf.x * S), b = Math.min(S, Math.ceil(nx * S) + 1), w = b - a;
    if (w > 0) { ctx.clearRect(a, 0, w, S); ctx.drawImage(frozen, a, 0, w, S, a, 0, w, S); ice.dirty = true; }
    resurf.x = nx; if (nx >= 1) { resurf = null; bandLast.fill(healT); }
  }
  function buildMask() {   // hard silhouette of the frozen layer (alpha-thresholded, dilated 2px) cut out of a white mask
    const tmp = mk(S, S), tg = tmp.getContext('2d');
    for (const [dx, dy] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) tg.drawImage(frozen, dx * k, dy * k);
    const im = tg.getImageData(0, 0, S, S), d = im.data;
    for (let i = 3; i < d.length; i += 4) { const solid = d[i] > 1; d[i - 3] = d[i - 2] = d[i - 1] = 255; d[i] = solid ? 0 : 255; }
    mctx.putImageData(im, 0, 0);
  }
  /** Frozen marks changed but the carving must stay: rebuild frozen + mask, clear and re-stamp only inside clip(g). */
  function refreshFrozen(clip) {
    fctx.clearRect(0, 0, S, S); fctx.save(); M?.frozen?.(fctx); fctx.restore(); buildMask();
    ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.beginPath(); clip(ctx); ctx.clip('evenodd');
    ctx.clearRect(0, 0, S, S); ctx.drawImage(frozen, 0, 0); ctx.restore(); ice.dirty = true;
  }
  function rebuildFrozen(sweep = 1.2) {   // frozen marks changed (new day, a deadline passed): zamboni them in
    fctx.clearRect(0, 0, S, S); fctx.save(); M?.frozen?.(fctx); fctx.restore(); buildMask(); resurface(sweep);
  }

  /* ---------- mode plumbing ---------- */
  const I = {
    S, k, T, SP, rnd, store, pen, path: makePath, enqueue, abort: abortCur, clear: () => { flush(); cur = null; queue = []; }, carve, stamp, burst, setHeal, resurface, rebuildFrozen, refreshFrozen, wipe,
    originMs, get clockMin() { return clockMin; }, get day() { return day; }, get timeLapse() { return ice.timeLapse; }, get cur() { return cur; },
    get queued() { return queue.length; },
  };
  function setMode(id) {
    const f = FACTORIES[id] || FACTORIES.clock;
    M?.exit?.();
    ctx.clearRect(0, 0, S, S); cur = null; queue = []; resurf = null; pend = [pen.x, pen.y]; pendLen = 0;
    M = f(I); ice.mode = FACTORIES[id] ? id : 'clock';
    fctx.clearRect(0, 0, S, S); fctx.save(); M.frozen?.(fctx); fctx.restore(); buildMask(); ctx.drawImage(frozen, 0, 0);
    setHeal(M.heal ?? 600); M.enter?.(); ice.dirty = true;
  }
  function step(dt /* seconds */, _now) {
    if (!M) return;
    dt = clamp(+dt || 0, 0, .25);
    clockMin += dt * ice.timeLapse / 60;
    while (clockMin >= 1440) { clockMin -= 1440; day++; M.onDay?.(); }
    M.tick?.(dt);
    if (cur?.idle && M.wantsInterrupt?.()) abortCur();
    walk(dt);
    heal(M.healVirtual ? dt * ice.timeLapse : dt);
    resurfStep(dt);
  }
  function prime(sec, dt = 1 / 30) { for (let t = 0; t < sec; t += dt) step(dt); }
  function setClock(min, d = day) { clockMin = clamp(min, 0, 1439.99); const changed = d !== day; day = d; M?.onClockSet?.(changed); }
  function dispose() { unsub.forEach((u) => u()); unsub.length = 0; M?.exit?.(); M = null; canvas.width = frozen.width = mask.width = 1; }
  /** Real-time re-sync (only at 1× and when the caller didn't pin a clock): hidden tabs and clamped dt make the virtual
   *  clock fall behind; snap it back to store.now() on visibility and every minute (≥ 1 min drift only). */
  let pinned = false;   // a caller set the clock by hand (demos: "rewind to 7:00") → stop auto-syncing
  function syncClock() {
    if (clock != null || pinned || ice.timeLapse !== 1 || !M) return;
    const n = realNow(), m = minOf(n), d = dayOf(n);
    if (d !== day || Math.abs(m - clockMin) >= 1) setClock(m, d);
  }
  if (typeof document !== 'undefined') {
    const onVis = () => { if (!document.hidden) syncClock(); };
    document.addEventListener('visibilitychange', onVis); unsub.push(() => document.removeEventListener('visibilitychange', onVis));
    const iv = setInterval(() => { if (!document.hidden) syncClock(); }, 60000); unsub.push(() => clearInterval(iv));
  }
  ice.syncClock = () => { pinned = false; syncClock(); };

  if (store?.on) for (const evt of ['task:done', 'nav', 'focus', 'tasks', 'schedule']) unsub.push(store.on(evt, (p) => M?.on?.(evt, p)));
  setMode(mode);
  return ice;
}

/* ================================================================== modes
   A mode = { heal, healVirtual?, frozen(g), enter(), next() → idle path, on(evt, payload), tick(dt),
              wantsInterrupt(), onDay(), onClockSet(), status(), skip() } — all optional. */

// faint lazy glide from the pen to a random point in a disc (idle filler)
function glide(I, { cx = .5, cy = .5, r = .4, frost = .1, speed = .045 } = {}) {
  const { pen, rnd } = I, a = rnd() * TAU, d = Math.sqrt(rnd()) * r, tx = cx + Math.cos(a) * d, ty = cy + Math.sin(a) * d;
  const L = Math.hypot(tx - pen.x, ty - pen.y), c = Math.max(.06, L * .45), b = rnd() * TAU;
  const xy = bez3(pen.x, pen.y, pen.x + Math.cos(pen.angle) * c, pen.y + Math.sin(pen.angle) * c, tx + Math.cos(b) * c, ty + Math.sin(b) * c, tx, ty, Math.ceil(20 + L * 120));
  return I.path(xy, { frost, gold: 0, speed, idle: true, glit: 0 });
}
const sched = (I) => (I.store?.state?.schedule || []).slice().sort((a, b) => a.start - b.start);
const blockAt = (I, m) => sched(I).find((b) => m >= b.start && m < b.end) || null;
const KIND_COL = (T) => ({ deep: T.lantern, class: T.frost, rest: T.blush, review: T['dusk-glow'], light: T['frost-dim'] });
const KIND_NAME = { deep: 'deep work', class: 'class', rest: 'rest', review: 'review', light: 'light tasks' };
function txt(g, s, x, y, px, col, a, { align = 'center', font = 'Manrope, ui-sans-serif, system-ui, sans-serif', weight = 500, italic = false } = {}) {
  g.save(); g.globalAlpha = a; g.fillStyle = col; g.textAlign = align; g.textBaseline = 'middle';
  g.font = `${italic ? 'italic ' : ''}${weight} ${Math.round(px)}px ${font}`; g.fillText(s, x, y); g.restore();
}

/* ---------- 1 · Day clock ---------- */
function clockMode(I, { wins = false } = {}) {
  const R0 = .35, ang = (m) => -Math.PI / 2 + TAU * (m - DAY0) / (DAY1 - DAY0);
  let carved = DAY0, winSpots = [];
  // the dial path at minute m: base circle + the block kind's figure (enveloped at block edges so it stays continuous)
  function dial(m) {
    const b = blockAt(I, m); let r = R0, t = 0, g = 0, f = .35;
    if (b) {
      const ph = m - b.start, e = smooth(clamp(Math.min(ph, b.end - m) / 5, 0, 1));
      switch (b.kind) {
        case 'deep': { const w = TAU * ph / 10; t = -.024 * Math.sin(w); r += .024 * (1 - Math.cos(w)); break; }      // tight loops
        case 'class': r += .03; break;                                                                                   // steady glide
        case 'rest': r += .032 * Math.sin(TAU * ph / 30); break;                                                        // lazy wave
        case 'review': { const w = TAU * ph / 18; t = .036 * Math.sin(w); r += .028 * Math.sin(2 * w); break; }       // figure-eight
        case 'light': { const q = (ph / 7) % 1; r += .026 * (Math.abs(q * 4 - 2) - 1); break; }                        // zig-zag
      }
      r = R0 + (r - R0) * e; t *= e; g = .2 + .8 * e; f = .35 + .65 * e;
    }
    const a = ang(m) + t / R0;
    return [.5 + r * Math.cos(a), .5 + r * Math.sin(a), g, f];
  }
  const target = () => clamp(I.clockMin, DAY0, DAY1);
  function chunk() {
    const m0 = carved, m1 = Math.min(target(), carved + 90), n = Math.max(2, Math.ceil((m1 - m0) / .25));
    const xy = [], gA = new Float32Array(n + 1), fA = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) { const [x, y, g, f] = dial(m0 + (m1 - m0) * i / n); xy.push(x, y); gA[i] = g; fA[i] = f; }
    carved = m1;
    const p = I.path(xy, { gArr: gA, fArr: fA, frost: 1, tag: 'clock' });
    p.speed = Math.max(.2, 1.25 * p.len / Math.max(.05, (m1 - m0) * 60 / I.timeLapse));
    p.conn = { frost: .12 };
    return p;
  }
  function hold() {   // skater waits at "now": slow small loop just inside the dial, barely scratching
    const a = ang(target()), cx = .5 + (R0 - .075) * Math.cos(a), cy = .5 + (R0 - .075) * Math.sin(a);
    const a0 = Math.atan2(I.pen.y - cy, I.pen.x - cx);
    return I.path(circle(cx, cy, .016, a0, 1, 48), { frost: .05, gold: 0, speed: .022, idle: true, glit: 0, conn: { frost: .08 } });
  }
  return {
    heal: 8 * 3600, healVirtual: true,   // the morning fades behind you over the day (half-life 8 virtual hours)
    frozen(g) {
      const S = I.S, k = I.k, T = I.T, KC = KIND_COL(T);
      g.lineCap = 'round';
      for (let h = 7; h <= 24; h++) {     // hour ticks + numbers
        const a = ang(h * 60), major = h % 3 === 0, r0 = .447, r1 = major ? .474 : .462;
        g.strokeStyle = T.frost; g.globalAlpha = major ? .5 : .28; g.lineWidth = (major ? 2.4 : 1.4) * k; g.beginPath();
        g.moveTo((.5 + Math.cos(a) * r0) * S, (.5 + Math.sin(a) * r0) * S); g.lineTo((.5 + Math.cos(a) * r1) * S, (.5 + Math.sin(a) * r1) * S); g.stroke();
        if (major || h === 7) { const la = a + (h === 7 ? .07 : h === 24 ? -.07 : 0); txt(g, String(h), (.5 + Math.cos(la) * .49) * S, (.5 + Math.sin(la) * .49) * S, 22 * k, T.frost, .6); }
      }
      g.globalAlpha = 1;
      for (const b of sched(I)) {        // the plan: thin arcs coloured by kind (what the skater will carve)
        g.strokeStyle = KC[b.kind] || T.frost; g.globalAlpha = .38; g.lineWidth = 3.2 * k; g.beginPath();
        g.arc(.5 * S, .5 * S, .428 * S, ang(Math.max(DAY0, b.start)) + .006, ang(Math.min(DAY1, b.end)) - .006); g.stroke();
      }
      const d = new Date(I.originMs); d.setDate(d.getDate() + I.day);
      txt(g, d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' }).toLowerCase(), .5 * S, .5 * S, 26 * k, T.frost, .32, { font: 'Fraunces, Georgia, serif', italic: true, weight: 300 });
    },
    enter() { carved = DAY0; winSpots = []; if (wins) for (const t of I.store?.state?.tasks || []) if (t.done) winSpots.push(null); },
    next() { return target() - carved > 3 ? chunk() : hold(); },
    wantsInterrupt() { return target() - carved > 3; },
    on(evt, t) {
      if (evt === 'schedule') {   // a block was stretched: re-stamp the plan ring (r ≈ .428) without wiping the carving
        I.refreshFrozen((g) => { g.arc(.5 * I.S, .5 * I.S, .442 * I.S, 0, TAU); g.moveTo(.5 * I.S + .414 * I.S, .5 * I.S); g.arc(.5 * I.S, .5 * I.S, .414 * I.S, 0, TAU); });
        return;
      }
      if (!wins || evt !== 'task:done') return;
      const m = target(), a = ang(m), near = winSpots.filter((s) => s && Math.abs(Math.atan2(Math.sin(s.a - a), Math.cos(s.a - a))) < .3).length;
      const r = .225 - .065 * (near % 3), x = .5 + Math.cos(a) * r, y = .5 + Math.sin(a) * r, size = .042;
      winSpots.push({ a, r });
      const shape = SHAPE_FOR[t?.color] || SHAPE_LIST[winSpots.length % 4];
      I.enqueue(I.path(shapeAt(shape, x, y, size, a + Math.PI / 2), { gold: 1, frost: 1, speed: .12, onEnd: () => I.burst(x, y, size * .9), conn: { frost: .15 } }), { interrupt: true });
    },
    onDay() { carved = DAY0; winSpots = []; I.rebuildFrozen(2.5); },
    onClockSet(dayChanged) { if (dayChanged || I.clockMin < carved) { carved = DAY0; winSpots = []; I.abort(); I.rebuildFrozen(.8); } },
    status() {
      const m = I.clockMin, b = blockAt(I, m);
      return `${hhmm(m)} · ${m < DAY0 ? 'asleep, the dial starts at 7:00' : b ? `${KIND_NAME[b.kind]}: ${b.label}` : 'free time'}`;
    },
  };
}

/* ---------- 2 · Done flourishes ---------- */
function flourishMode(I) {
  let spots = [], wins = 0;
  function fresh() {
    let best = null, bs = -1;
    for (let i = 0; i < 32; i++) {
      const a = I.rnd() * TAU, d = Math.sqrt(I.rnd()) * .34, x = .5 + Math.cos(a) * d, y = .5 + Math.sin(a) * d;
      const s = spots.reduce((m, p) => Math.min(m, Math.hypot(p.x - x, p.y - y)), .3);
      if (s > bs) { bs = s; best = { x, y }; }
    }
    spots.push(best); return best;
  }
  function win(t, speed) {
    const p = fresh(), size = .07 + I.rnd() * .025, shape = SHAPE_FOR[t?.color] || SHAPE_LIST[wins % 4]; wins++;
    return I.path(shapeAt(shape, p.x, p.y, size, (I.rnd() - .5) * .7), { gold: 1, frost: 1, speed, onEnd: () => I.burst(p.x, p.y, size * .85), conn: { frost: .14 } });
  }
  return {
    heal: 3600,
    enter() { spots = []; wins = 0; for (const t of I.store?.state?.tasks || []) if (t.done) I.enqueue(win(t, .2)); },
    next() { return glide(I, { frost: .09, speed: .045 }); },
    on(evt, t) { if (evt === 'task:done') I.enqueue(win(t, .13), { interrupt: true }); },
    onDay() { spots = []; wins = 0; I.resurface(4); },
    onClockSet(dayChanged) { if (dayChanged) this.onDay(); },
    status() { return `${wins} win${wins === 1 ? '' : 's'} carved today · resurfaced at midnight`; },
  };
}

/* ---------- 3 · Deadline constellation ---------- */
function constellationMode(I) {
  const SIZE = { exam: 1, lab: .72, hw: .62, admin: .5 };
  let stars = [], missed = [], lap = [], key = '', acc = 0, side = 1;
  const nowMs = () => I.originMs + I.day * 864e5 + I.clockMin * 6e4;
  const place = (days) => { const r = .1 + .33 * Math.sqrt(clamp(days / 45, 0, 1)), a = -Math.PI / 2 + days * TAU / 30; return [.5 + Math.cos(a) * r, .5 + Math.sin(a) * r]; };
  function layout() {
    const now = nowMs(), ds = (I.store?.state?.deadlines || []).filter((d) => !d.done).sort((a, b) => new Date(a.due) - new Date(b.due));
    stars = []; missed = [];
    for (const d of ds) {
      const days = (new Date(d.due).getTime() - now) / 864e5;
      if (days < 0) { const a = -Math.PI / 2 - .9 - missed.length * .9; missed.push({ d, x: .5 + Math.cos(a) * .1, y: .5 + Math.sin(a) * .1, a }); continue; }
      const [x, y] = place(days); stars.push({ d, days, x, y, size: SIZE[d.kind] ?? .6, prox: Math.exp(-days / 7) });
    }
    key = missed.map((m) => m.d.id).join() + '|' + stars.length;
  }
  function buildLap() {
    lap = []; let px = .5, py = .5;
    for (const s of stars) {
      const dx = s.x - px, dy = s.y - py, L = Math.hypot(dx, dy) || 1; side = -side;
      const cx = px + dx / 2 - dy / L * L * .3 * side, cy = py + dy / 2 + dx / L * L * .3 * side, g = .3 + .7 * s.prox;
      lap.push(I.path(bez2(px, py, cx, cy, s.x - dx / L * .001, s.y - dy / L * .001, Math.ceil(16 + L * 120)), { gold: g, frost: .8, speed: .09, glit: .7 }));
      const r = .02 + .022 * s.size, a0 = Math.atan2(py - s.y, px - s.x);
      lap.push(I.path(circle(s.x, s.y, r, a0, 1, 56, side), { gold: g, frost: .9, speed: .07, glit: 1.2 }));
      px = s.x + Math.cos(a0) * r; py = s.y + Math.sin(a0) * r;
    }
    const L = Math.hypot(px - .5, py - .5) || 1;     // glide home to "today" for the next lap, frost only
    lap.push(I.path(bez2(px, py, .5 + (py - .5) * .8, .5 - (px - .5) * .8, .5, .5, Math.ceil(20 + L * 100)), { gold: 0, frost: .25, speed: .1, glit: 0 }));
  }
  layout();
  return {
    heal: 45,
    frozen(g) {
      const S = I.S, k = I.k, T = I.T;
      g.fillStyle = T.frost;                       // the days-away spiral as a dotted guide, with week marks
      for (let d = 0; d <= 45; d += .35) { const [x, y] = place(d); g.globalAlpha = .1; g.beginPath(); g.arc(x * S, y * S, 1.3 * k, 0, TAU); g.fill(); }
      for (let w = 1; w <= 6; w++) { const [x, y] = place(w * 7); g.globalAlpha = .4; g.beginPath(); g.arc(x * S, y * S, 2.6 * k, 0, TAU); g.fill(); txt(g, `${w}w`, x * S, y * S - 16 * k, 17 * k, T.frost, .45); }
      g.globalAlpha = 1;
      for (const s of stars) {
        const px = (34 + 46 * s.size) * k * (.75 + .25 * s.prox), x = s.x * S, y = s.y * S, hs = px * 2.6;
        g.globalAlpha = .25 + .5 * s.prox; g.drawImage(I.SP.halo, x - hs / 2, y - hs / 2, hs, hs);
        g.globalAlpha = .55 + .45 * s.prox; g.drawImage(I.SP.spark, x - px / 2, y - px / 2, px, px);
        const right = s.x < .72, lx = x + (right ? 1 : -1) * (px * .45 + 10 * k);
        const due = new Date(s.d.due), ds = due.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toLowerCase();
        txt(g, s.d.title, lx, y - 12 * k, 25 * k, T.starlight, .6 + .4 * s.prox, { align: right ? 'left' : 'right', weight: 600 });
        txt(g, `${ds} · ${s.days < 1 ? `${Math.max(1, Math.round(s.days * 24))}h` : `${Math.round(s.days)}d`}`, lx, y + 13 * k, 20 * k, T.frost, .6, { align: right ? 'left' : 'right' });
      }
      for (const m of missed) {                    // a missed deadline is a crack, not a star
        let x = m.x * S, y = m.y * S, a = m.a + Math.PI; const pts = [[x, y]], rr = mulberry32(m.d.id.length * 977 + m.d.title.length);
        for (let i = 0; i < 9; i++) { a += (rr() - .5) * 1.1; x += Math.cos(a) * 11 * k; y += Math.sin(a) * 11 * k; pts.push([x, y]); }
        for (const [off, col, lw, al] of [[1.2, T['night-0'], 2.4, .6], [0, T.frost, 1.3, .75]]) {
          g.strokeStyle = col; g.globalAlpha = al; g.lineWidth = lw * k; g.beginPath();
          pts.forEach(([px, py], i) => (i ? g.lineTo(px + off * k, py + off * k) : g.moveTo(px + off * k, py + off * k)));
          const [bx, by] = pts[4]; g.moveTo(bx, by); g.lineTo(bx + Math.cos(m.a + 1) * 22 * k, by + Math.sin(m.a + 1) * 22 * k); g.stroke();
        }
        txt(g, `missed · ${m.d.title}`, pts.at(-1)[0], pts.at(-1)[1] + 18 * k, 20 * k, T.frost, .65);
      }
      g.globalAlpha = 1;
      txt(g, '☾ today', .5 * S, .5 * S, 24 * k, T.starlight, .6, { font: 'Fraunces, Georgia, serif', italic: true });
    },
    enter() { buildLap(); },
    next() { if (!lap.length) buildLap(); return lap.shift() || glide(I); },
    tick(dt) { acc += dt * I.timeLapse; if (acc > 30) { acc = 0; const old = key; layout(); if (key !== old) { I.rebuildFrozen(); lap = []; } } },
    onDay() { layout(); I.rebuildFrozen(); lap = []; I.abort(); },
    onClockSet() { this.onDay(); },
    status() { const n = stars[0]; return n ? `next: ${n.d.title} in ${n.days < 1 ? `${Math.round(n.days * 24)}h` : `${Math.round(n.days)} days`}${missed.length ? ` · ${missed.length} missed` : ''}` : 'no upcoming deadlines'; },
  };
}

/* ---------- 4 · Formula cursive ---------- */
function cursiveMode(I) {
  let state = 'write', timer = 0, course = 'none', text = '', count = {};
  const pick = () => {
    const nav = I.store?.state?.nav || {};
    if (nav.course && PHRASES[nav.course]) return nav.course;
    if (PHRASES[nav.sub]) return nav.sub;
    const b = blockAt(I, I.clockMin);
    if ((nav.station === 'notes' || nav.station === 'planner') && b?.course && PHRASES[b.course]) return b.course;
    return 'none';
  };
  function layout(str) {
    let lines = [str];
    if (glyphW(str) > 56 && str.includes(' ')) {      // split long phrases onto two lines at the most central space
      let best = -1, bd = 1e9; [...str].forEach((c, i) => { if (c === ' ' && Math.abs(i - str.length / 2) < bd) { bd = Math.abs(i - str.length / 2); best = i; } });
      lines = [str.slice(0, best), str.slice(best + 1)];
    }
    const maxW = Math.max(...lines.map(glyphW)), s = Math.min(.03, .8 / (maxW + 2)), gap = 15 * s;
    const paths = [];
    lines.forEach((ln, li) => {
      const ox = .5 - glyphW(ln) * s / 2 - SLANT * 4 * s / 2, oy = .52 + 3 * s - ((lines.length - 1) * gap) / 2 + li * gap;
      for (const st of textStrokes(ln)) {
        const xy = []; for (let i = 0; i < st.pts.length; i += 2) xy.push(ox + (st.pts[i] + SLANT * st.pts[i + 1]) * s, oy - st.pts[i + 1] * s);
        paths.push(I.path(st.sharp ? linear(xy, 6) : catmull(xy, 7), { gold: 1, frost: 1, speed: .24, glit: .8, conn: { frost: .16, speed: .3 } }));
      }
    });
    return paths;
  }
  function write() {
    course = pick(); const list = PHRASES[course]; count[course] = (count[course] ?? -1) + 1; text = list[count[course] % list.length];
    const paths = layout(text); paths.at(-1).onEnd = () => { state = 'hold'; timer = 0; };
    state = 'write'; I.setHeal(240); I.enqueue(paths, { interrupt: true });
  }
  return {
    heal: 240,
    enter() { count = {}; write(); },
    next() {   // between phrases: small slow loops below the text, like waiting for the ink to dry
      const a0 = Math.atan2(I.pen.y - .86, I.pen.x - .5);
      return I.path(circle(.5 + Math.sin(timer) * .03, .86, .022, a0, 1, 40), { frost: .05, speed: .03, idle: true, glit: 0, conn: { frost: .1 } });
    },
    tick(dt) {
      if (state === 'hold') { timer += dt; if (timer > 3.5 || pick() !== course) { state = 'fade'; timer = 0; I.setHeal(.7); } }
      else if (state === 'fade') { timer += dt; if (timer > 3.2) { I.wipe(); write(); } }
    },
    on(evt) { if (evt === 'nav' && state === 'hold' && pick() !== course) timer = 99; },
    skip() { I.clear(); state = 'fade'; timer = 0; I.setHeal(.5); },
    status() { const c = I.store?.state?.courses?.find((x) => x.id === course); return `${state === 'write' ? 'writing' : state === 'hold' ? 'wrote' : 'melting'} “${text}” · ${c ? c.code : 'no class: greeting'}`; },
  };
}

/* ---------- 0 · hi ♡ (the landing) ----------
   "hi" is pre-carved: it lives in the FROZEN layer, so it is there the instant the mode starts and never heals.
   The skater starts where the "i" leaves off and carves one heart beside it (one continuous stroke from the top
   dip), finishes with a few sparkles, then waits in slow small loops under the word. Entering the mode again
   (the pond opening again) wipes the heart and draws a fresh one. */
function helloMode(I) {
  const SC = .05, HS = .14, GAP = .07, wHi = glyphW('hi') * SC, total = wHi + GAP + HS * 1.9;
  const ox = .5 - total / 2, oy = .68, hx = ox + wHi + GAP + HS * .95, hy = .6;
  const toRink = (st) => { const xy = []; for (let i = 0; i < st.pts.length; i += 2) xy.push(ox + (st.pts[i] + SLANT * st.pts[i + 1]) * SC, oy - st.pts[i + 1] * SC); return st.sharp ? linear(xy, 6) : catmull(xy, 7); };
  const hi = textStrokes('hi').map(toRink);
  const exit = hi[0].slice(-2);   // where the joined h-i stroke leaves off (the i-dot comes after it)
  let state = 'draw';
  const col = (hex, a) => { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${a})`; };
  function frozen(g) {   // the same three passes as a live carving, plus a little seeded glitter
    const { S, k, T, SP } = I, r = mulberry32(7);
    g.lineCap = 'butt'; g.lineJoin = 'round';
    for (const [w, c, a] of [[11, T.lantern, .1], [3.2, T.frost, .6], [1.8, T.lantern, .95], [1.8, T.lantern, .6]]) {   // a live carving overlaps itself; one extra gold pass matches its weight
      g.lineWidth = w * k; g.strokeStyle = col(c, a);
      for (const xy of hi) { g.beginPath(); g.moveTo(xy[0] * S, xy[1] * S); for (let i = 2; i < xy.length; i += 2) g.lineTo(xy[i] * S, xy[i + 1] * S); g.stroke(); }
    }
    for (const xy of hi) for (let i = 0; i < xy.length; i += 2) if (r() < .05) {
      const big = r() < .15, s = (big ? 10 + r() * 8 : 3 + r() * 4) * k; g.globalAlpha = .45 + r() * .5;
      g.drawImage(big ? SP.spark : SP.dot, xy[i] * I.S - s / 2, xy[i + 1] * I.S - s / 2, s, s);
    }
    g.globalAlpha = 1;
  }
  /* figures (rink units, y down), kept off the writing box (.1–.9 × .25–.72) except the big lap, which circles it */
  let moveIx = 0;
  const from = (cx, cy) => Math.atan2(I.pen.y - cy, I.pen.x - cx);
  const lap = () => { const cx = .5, cy = .49, a0 = from(cx, cy), out = []; for (let i = 0; i <= 120; i++) { const a = a0 + TAU * i / 120; out.push(cx + Math.cos(a) * .44, cy + Math.sin(a) * .31); } return out; };
  lap.speed = .2;
  const eight = () => { const out = [], cx = .5, cy = .83; for (let i = 0; i <= 140; i++) { const t = TAU * i / 140; out.push(cx + Math.sin(t) * .26, cy + Math.sin(t) * Math.cos(t) * .09); } return out; };
  eight.speed = .17;
  const SPOTS = [[.22, .82], [.8, .82], [.5, .15]];
  const spin = () => {   // glide in, wind a tight spiral (the blade sprays snow on the turns), then exit straight
    const [cx, cy] = SPOTS[(I.rnd() * SPOTS.length) | 0], out = [], turns = 3.2, a0 = from(cx, cy), dir = I.rnd() < .5 ? 1 : -1;
    for (let i = 0; i <= 160; i++) { const u = i / 160, a = a0 + dir * TAU * turns * u, rr = .075 - .06 * Math.sqrt(u); out.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * .85); }
    const [ex, ey] = out.slice(-2), [px, py] = out.slice(-4, -2), dl = Math.hypot(ex - px, ey - py) || 1;
    for (let i = 1; i <= 14; i++) out.push(ex + (ex - px) / dl * .01 * i, ey + (ey - py) / dl * .01 * i);
    return out;
  };
  spin.speed = .15;
  const cross = () => {   // crossovers: a sinuous glide across the top band, left→right or back
    const out = [], ltr = I.pen.x < .5, y0 = .19; for (let i = 0; i <= 120; i++) { const u = i / 120, x = ltr ? .12 + .76 * u : .88 - .76 * u; out.push(x, y0 + Math.sin(u * TAU * 2.5) * .03); } return out;
  };
  cross.speed = .22;
  const MOVES = [lap, spin, cross, eight, spin];
  function heart() {
    const xy = shapeAt('heart', hx, hy, HS, 0);
    I.enqueue(I.path(catmull(xy, 2), { gold: 1, frost: 1, speed: .2, glit: 1, conn: { frost: .14, speed: .22 }, onEnd: () => {
      for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * .5, d = HS * (1.25 + (i % 2) * .2); I.stamp(hx + Math.cos(a) * d, hy - HS * .1 + Math.sin(a) * d, i % 3 === 0); }
      state = 'done';
    } }), { interrupt: true });
  }
  return {
    heal: 1800,
    frozen,
    enter() { state = 'draw'; I.pen.x = exit[0]; I.pen.y = exit[1]; I.pen.angle = -Math.PI / 5; heart(); },
    next() {   // between hearts the skater skates figures around the word (faint frost, no gold): never just circles
      const k = moveIx++ % MOVES.length;
      return I.path(MOVES[k](), { frost: .2, gold: 0, speed: MOVES[k].speed, idle: true, glit: 0, conn: { frost: .12, speed: .16 } });
    },
    status() { return state === 'draw' ? 'drawing a heart beside “hi”' : 'skating figures around “hi ♡”'; },
  };
}

/* ---------- 5 · Where you've been ---------- */
const REGIONS = { hub: { x: .5, y: .5, label: 'hub' }, planner: { x: .23, y: .26, label: 'planner' }, notes: { x: .77, y: .26, label: 'notes' }, pond: { x: .5, y: .8, label: 'pond' } };
const SUBS = { planner: ['scratchpad', 'today', 'schedule', 'calendar'], notes: ['classes', 'notes'] };
function trailMode(I) {
  let here = 'hub', sub = null, side = 1, visits = 0;
  const spot = (st, sb) => {
    const R = REGIONS[st] || REGIONS.hub, i = (SUBS[st] || []).indexOf(sb);
    if (i < 0) return [R.x, R.y];
    const a = -Math.PI / 2 + (i - 1) * 1.6; return [R.x + Math.cos(a) * .055, R.y + .01 + Math.sin(a) * .045];
  };
  function arrive(st, sb) {
    if (st === here && sb === sub) return;   // e.g. only the course changed
    I.clear();                               // drop queued-but-unstarted arcs and cut any in-progress one: head for HERE
    const [tx, ty] = spot(st, sb), { pen } = I, dx = tx - pen.x, dy = ty - pen.y, L = Math.hypot(dx, dy);
    here = st; sub = sb; visits++;
    if (L < .01) return;
    side = -side;
    const cx = pen.x + dx / 2 - dy / L * L * .32 * side, cy = pen.y + dy / 2 + dx / L * L * .32 * side;
    const arc = I.path(bez2(pen.x, pen.y, cx, cy, tx, ty, Math.ceil(24 + L * 140)), { gold: 1, frost: 1, speed: .2, glit: 1, tag: 'trail' });
    const a0 = Math.atan2(cy - ty, cx - tx) + Math.PI;
    const curl = I.path(circle(tx, ty, .022, a0, 1, 40, side), { gold: .8, frost: .9, speed: .12, tag: 'trail', onEnd: () => I.stamp(tx, ty, true, .9) });
    I.enqueue([arc, curl], { interrupt: true });
  }
  return {
    heal: 900,   // the session's memory map; lingering slowly brightens the regions you spend time in
    frozen(g) {
      const S = I.S, k = I.k, T = I.T;
      for (const [id, R] of Object.entries(REGIONS)) {
        g.strokeStyle = T.frost; g.globalAlpha = .16; g.lineWidth = 1.4 * k; g.setLineDash([3 * k, 7 * k]);
        g.beginPath(); g.arc(R.x * S, R.y * S, .105 * S, 0, TAU); g.stroke(); g.setLineDash([]);
        txt(g, R.label, R.x * S, (R.y + .135) * S, 30 * k, T.frost, .5, { font: 'Fraunces, Georgia, serif', italic: true, weight: 300 });
        (SUBS[id] || []).forEach((sb) => { const [x, y] = spot(id, sb); g.globalAlpha = .3; g.fillStyle = T.frost; g.beginPath(); g.arc(x * S, y * S, 2.2 * k, 0, TAU); g.fill(); });
      }
      g.globalAlpha = 1;
    },
    enter() {
      const nav = I.store?.state?.nav || { station: 'hub' }; here = nav.station || 'hub'; sub = nav.sub; visits = 0;
      const [x, y] = spot(here, sub); I.pen.x = x; I.pen.y = y + .03;
    },
    next() {     // linger: a slow lissajous loop around where you are
      const [cx, cy] = spot(here, sub), r = sub ? .028 : .05, ph = I.rnd() * TAU, fx = 1 + (I.rnd() * 2 | 0), xy = [];
      for (let i = 0; i <= 90; i++) { const t = i / 90 * TAU; xy.push(cx + Math.sin(t + ph) * r, cy + Math.sin(fx * t) * r * .7); }
      return I.path(xy, { frost: .09, gold: .05, speed: .03, idle: true, glit: 0, conn: { frost: .1 } });
    },
    on(evt, p) { if (evt === 'nav' && p) arrive(p.station, p.sub); },
    status() { return `here: ${REGIONS[here]?.label || here}${sub ? ' › ' + sub : ''} · ${visits} move${visits === 1 ? '' : 's'} this session`; },
  };
}

/* ---------- 6 · Focus spiral ---------- */
function spiralMode(I) {
  let active = null, done = 0, label = '', minutes = 0, startedClock = 0, prior = false;
  function rim() {      // waiting at the edge of the rink: lazy partial laps along the rim
    const a0 = Math.atan2(I.pen.y - .5, I.pen.x - .5), xy = [];
    for (let i = 0; i <= 60; i++) { const a = a0 + i / 60 * TAU / 3, r = .455 + Math.sin(a * 3) * .012; xy.push(.5 + Math.cos(a) * r, .5 + Math.sin(a) * r); }
    return I.path(xy, { frost: .09, speed: .035, idle: true, glit: 0, conn: { frost: .1 } });
  }
  function start(f) {
    if (prior) I.resurface(.9);
    minutes = f.minutes || 25; label = f.label || 'focus'; startedClock = I.clockMin + I.day * 1440;
    const turns = 6, N = turns * 140, xy = [];
    for (let i = 0; i <= N; i++) { const u = i / N, a = -Math.PI / 2 + u * turns * TAU, r = .41 - .375 * u; xy.push(.5 + Math.cos(a) * r, .5 + Math.sin(a) * r); }
    const p = I.path(xy, { gold: 1, frost: 1, lapse: true, glit: 1.1, conn: { frost: .2, speed: .2 } });
    p.speed = p.len / (minutes * 60);        // × timeLapse in the walker: the spiral closes exactly when the timer ends
    p.onEnd = () => { active = null; done++; prior = true; I.burst(.5, .5, .06); I.setHeal(300); };
    active = p; I.setHeal(Infinity); I.abort(); I.enqueue(p, { interrupt: true, front: true });
  }
  return {
    heal: 300,
    enter() { const f = I.store?.state?.focus; if (f) start(f); },
    next() { return rim(); },
    on(evt, f) {
      if (evt !== 'focus') return;
      if (f) start(f);
      else if (active) {   // stopped early: leave it partial, with a small notch where it stopped
        const { pen } = I, nx = Math.cos(pen.angle + Math.PI / 2) * .012, ny = Math.sin(pen.angle + Math.PI / 2) * .012;
        I.abort(); active = null; prior = true; I.carve([pen.x - nx, pen.y - ny, pen.x + nx, pen.y + ny], .9, .8, 0); I.setHeal(300);
      }
    },
    status() {
      if (!active) return done ? `${done} spiral${done > 1 ? 's' : ''} closed · waiting at the rim` : 'waiting at the rim for a focus session';
      const left = Math.max(0, minutes - ((I.clockMin + I.day * 1440) - startedClock));
      return `${label}: ${Math.floor(left)}:${String(Math.floor((left % 1) * 60)).padStart(2, '0')} left`;
    },
  };
}

const FACTORIES = {
  clock: (I) => clockMode(I),
  flourish: flourishMode,
  constellation: constellationMode,
  cursive: cursiveMode,
  trail: trailMode,
  spiral: spiralMode,
  daywins: (I) => clockMode(I, { wins: true }),
  hello: helloMode,
};
