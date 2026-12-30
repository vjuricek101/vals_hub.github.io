// The fitness quilt as cloth (round 43): one painter for the page (src/pages/fitness.js) and the room (src/world/quilt.js).
// A patch is painted whole and alone: printed fabrics first (canvas 2D), then a height field from its seams and quilting
// lines shades it, puffed between the lines and pulled in along them. Its edges are seams (height 0), so neighbours always
// meet. Finished patches are kept, so logging a workout repaints one patch and changing month mostly copies.
// Colours are read from tokens.css. Nothing here animates: long jobs are cut into short slices with setTimeout, never rAF.
import { HOWS, KIND, changedCells } from './fitness.js';

const BINDING = .13;      // the binding's width, in patches
const SLICE_MS = 12;      // how long a slice may hold up the page
const LOOKS = 4;          // the same block cut from four places of its fabric, so a month isn't stamped out
const KEEP = 240;         // finished patches kept

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join('')}`; };
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
};
const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const poly = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
const ring = (pts) => pts.map((p, i) => [...p, ...pts[(i + 1) % pts.length]]);

let palette = null;
/** Each fabric's paper and ink, from the note colours; tone 0 light, 1 middle, 2 deep (= easy, medium, hard). */
function colours() {
  return (palette ??= {
    linen: css('--quilt-linen'), outside: css('--quilt-linen-2'), bind: css('--quilt-bind'), thread: css('--quilt-thread'),
    ...Object.fromEntries(Object.values(KIND).map((k) => {
      const n = css(`--note-${k.note}`), white = css('--paper-pick'), ink = css(`--tint-${k.note}`), t = k.note === 'butter' ? mix(ink, css('--lantern'), .35) : ink;   // the butter tint is olive as cloth: warmed
      return [k.id, { base: [mix(n, white, .12), mix(n, t, .38), mix(t, n, .14)], ink: [mix(n, t, .5), mix(n, white, .35), mix(n, t, .28)], tint: ink }];
    })),
  });
}

// ---------- the six prints, each drawn on one repeating tile `s` wide ----------
const PRINTS = {
  snowflakes(g, s, at) {
    for (const [x, y, r] of [[.25, .25, .2], [.75, .7, .7]]) at(x, y, r, () => {
      g.lineWidth = s * .035;
      for (let k = 0; k < 6; k++) { g.rotate(Math.PI / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, s * .15); g.moveTo(-s * .045, s * .13); g.lineTo(0, s * .085); g.lineTo(s * .045, s * .13); g.stroke(); }
    });
  },
  gingham(g, s) { g.globalAlpha = .5; g.fillRect(0, 0, s / 2, s); g.fillRect(0, 0, s, s / 2); g.globalAlpha = 1; },
  stripes(g, s) { for (const [x, w, a] of [[.1, .1, 1], [.6, .1, 1], [.3, .03, .5], [.8, .03, .5]]) { g.globalAlpha = a; g.fillRect(s * x, 0, s * w, s); } g.globalAlpha = 1; },
  flowers(g, s, at, paper) {
    for (const [x, y, r, k] of [[.28, .3, .3, 1], [.76, .74, 1.1, .8]]) at(x, y, r, () => {
      const ink = g.fillStyle;
      for (let p = 0; p < 5; p++) { g.rotate(Math.PI * .4); g.beginPath(); g.ellipse(0, s * .085 * k, s * .05 * k, s * .075 * k, 0, 0, 7); g.fill(); }
      g.fillStyle = paper; g.beginPath(); g.arc(0, 0, s * .04 * k, 0, 7); g.fill(); g.fillStyle = ink;
    });
  },
  dots(g, s, at) { for (const p of [.25, .75]) at(p, p, 0, () => { g.beginPath(); g.arc(0, 0, s * .1, 0, 7); g.fill(); }); },
  leaves(g, s, at) {
    for (const [x, y, r] of [[.3, .28, .5], [.74, .76, -.6]]) at(x, y, r, () => {
      g.lineWidth = s * .025; g.beginPath(); g.moveTo(0, s * .17); g.lineTo(0, -s * .12); g.stroke();
      for (let k = 0; k < 3; k++) for (const d of [-1, 1]) { g.beginPath(); g.ellipse(d * s * .06, s * (.1 - k * .09), s * .06, s * .028, d * -.6, 0, 7); g.fill(); }
    });
  },
};
const TILE = { gingham: .11, stripes: .13, leaves: .32, flowers: .24, snowflakes: .23 }, STRAIGHT = new Set(['gingham', 'stripes']);
const fabrics = new Map();
function fabric(kind, tone, P) {
  const key = `${kind}${tone}@${P}`; let c = fabrics.get(key); if (c) return c;
  const { base, ink } = colours()[kind], print = KIND[kind].print, s = Math.max(10, Math.round(P * (TILE[print] || .2)));
  c = canvas(s); const g = c.getContext('2d');
  // drawn nine times over, so a motif that crosses the tile's edge carries on at the other side
  const at = (x, y, r, draw) => { for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) { g.save(); g.translate(x * s + dx, y * s + dy); g.rotate(r); draw(); g.restore(); } };
  g.fillStyle = base[tone]; g.fillRect(0, 0, s, s); g.fillStyle = g.strokeStyle = ink[tone]; g.lineCap = 'round';
  PRINTS[print](g, s, at, base[tone]); fabrics.set(key, c); return c;
}

// ---------- the blocks, in 0..1: pieces [corners, tone], the seams between them, and the hand-quilted lines on top ----------
const Q = .25, M = .5, T = .75, SQUARE = [[0, 0], [1, 0], [1, 1], [0, 1]], EDGE = ring(SQUARE), CROSS = [[.12, .12, .88, .88], [.88, .12, .12, .88]];
const DIAMOND = [[M, 0], [1, M], [M, 1], [0, M]], CENTRE = [[Q, Q], [T, Q], [T, T], [Q, T]];
const POINTS = [[[Q, Q], [M, Q], [Q, 0]], [[M, Q], [T, Q], [T, 0]], [[T, Q], [T, M], [1, Q]], [[T, M], [T, T], [1, T]], [[T, T], [M, T], [T, 1]], [[M, T], [Q, T], [Q, 1]], [[Q, T], [Q, M], [0, T]], [[Q, M], [Q, Q], [0, Q]]];
const BLOCKS = {
  easy: { pieces: [[SQUARE, 0]], seams: [], quilt: CROSS },
  medium: { pieces: [[SQUARE, 1], [DIAMOND, 0]], seams: ring(DIAMOND), quilt: ring([[M, .2], [.8, M], [M, .8], [.2, M]]) },
  hard: { pieces: [[SQUARE, 0], [CENTRE, 1], ...POINTS.map((p) => [p, 2])], seams: POINTS.flatMap(ring), quilt: ring([[.34, .34], [.66, .34], [.66, .66], [.34, .66]]) },
};
const HALVES = [[[0, 0], [1, 0], [0, 1]], [[1, 0], [1, 1], [0, 1]]], QUARTERS = [[[0, 0], [1, 0], [M, M]], [[1, 0], [1, 1], [M, M]], [[1, 1], [0, 1], [M, M]], [[0, 1], [0, 0], [M, M]]];
const inward = (pts, k) => { const [cx, cy] = [0, 1].map((i) => pts.reduce((n, p) => n + p[i], 0) / pts.length); return pts.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]); };

/** Distance from (u, v) to the nearest of some lines. */
function nearest(lines, u, v) {
  let d2 = 81;
  for (const [a, b, e, f] of lines) {
    const dx = e - a, dy = f - b, k = Math.max(0, Math.min(1, ((u - a) * dx + (v - b) * dy) / (dx * dx + dy * dy))), px = u - a - dx * k, py = v - b - dy * k, n = px * px + py * py;
    if (n < d2) d2 = n;
  }
  return Math.sqrt(d2);
}
/** Light from the upper left on a height field, plus the weave. Writes into `px`, and the heights into `bump` if there is one. */
function shade(px, bump, h, W, H, P, x0 = 0, y0 = 0) {
  const relief = P * .052;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    if (h[i] < 0) continue;   // not cloth (the hole in the binding)
    const o = i * 4, at = (j) => (h[j] < 0 ? h[i] : h[j]);
    const lit = ((at(x < W - 1 ? i + 1 : i) - at(x ? i - 1 : i)) * .75 + at(y < H - 1 ? i + W : i) - at(y ? i - W : i)) * relief, grain = hash(x + x0, y + y0) - .5;
    const f = 1.03 + Math.max(-.2, Math.min(.12, lit * .13)) + (Math.min(1, h[i]) - .8) * .34 + (((x + y) & 1 ? .018 : -.018) + grain * .05 + (noise((x + x0) * .018, (y + y0) * .018) - .5) * .1) * .8;
    for (let k = 0; k < 3; k++) px[o + k] = Math.min(250, px[o + k] * f - (k === 2 ? 3 : 0));
    if (bump) { bump[o] = bump[o + 1] = bump[o + 2] = 40 + h[i] * 170 + grain * 14; bump[o + 3] = 255; }
  }
}

const finished = new Map();
/** → { cloth, bump }: one patch, `P` pixels square. `look` picks where its fabrics are cut from. */
function patch(sewn, P, { look = 0, outside = false, bump = false } = {}) {
  const key = `${outside ? 'outside' : sewn.map((s) => `${s.kind}-${s.how}`).join('+')}|${P}|${look}|${bump}`; let done = finished.get(key); if (done) return done;
  const c = canvas(P), g = c.getContext('2d', { willReadFrequently: true }), C = colours(), rnd = (k) => hash(look * 7 + 3, k + 1);
  const cut = (kind, tone, i, pts) => {   // one piece of printed cloth
    const p = g.createPattern(fabric(kind, tone, P), 'repeat'), turn = Math.floor(rnd(i) * 4);
    p.setTransform(new DOMMatrix().translate(rnd(i + 9) * P * .3, rnd(i + 5) * P * .3).rotate(STRAIGHT.has(KIND[kind].print) ? (turn % 2) * 90 : turn * 90 + 8));
    g.fillStyle = p; poly(g, pts.map(([u, v]) => [u * P, v * P])); g.fill();
  };
  g.fillStyle = outside ? C.outside : C.linen; g.fillRect(0, 0, P, P);
  let seams = EDGE, quilt = CROSS; const crosses = [];
  if (sewn.length === 1) {
    const b = BLOCKS[sewn[0].how]; b.pieces.forEach(([pts, tone], i) => cut(sewn[0].kind, tone, i, pts));
    seams = [...EDGE, ...b.seams]; quilt = b.quilt;
  } else if (sewn.length) {   // several workouts: a triangle each, depth of colour and thread crosses for how hard
    const parts = sewn.length === 2 ? HALVES : QUARTERS;
    sewn.forEach((s, i) => { const n = HOWS.indexOf(s.how); cut(s.kind, n, i, parts[i]); crosses.push([parts[i], n, s.kind]); });
    seams = [...EDGE, ...(sewn.length === 2 ? [[1, 0, 0, 1]] : [[0, 0, 1, 1], [1, 0, 0, 1]])]; quilt = parts.flatMap((p) => ring(inward(p, .62)));
  }
  // quilting thread: short hand stitches sunk in their lines
  g.lineCap = 'round'; g.strokeStyle = C.thread; g.lineWidth = Math.max(1, P * .012); g.setLineDash([P * .032, P * .03]); g.globalAlpha = .85;
  for (const [a, b, e, f] of quilt) { g.beginPath(); g.moveTo(a * P, b * P); g.lineTo(e * P, f * P); g.stroke(); }
  g.setLineDash([]); g.globalAlpha = 1; g.lineWidth = Math.max(1, P * .02);
  for (const [pts, n, kind] of crosses) {
    const x = pts.reduce((t, p) => t + p[0], 0) / 3, y = pts.reduce((t, p) => t + p[1], 0) / 3, r = P * .024; g.strokeStyle = n > 1 ? C.thread : C[kind].tint;   // light thread only shows on the deep cloth
    for (let i = 0; i <= n; i++) { const cx = (x + (i - n / 2) * .078) * P, cy = y * P; g.beginPath(); g.moveTo(cx - r, cy - r); g.lineTo(cx + r, cy + r); g.moveTo(cx + r, cy - r); g.lineTo(cx - r, cy + r); g.stroke(); }
  }
  // the height: puffed between the lines, puckered close to them
  const h = new Float32Array(P * P), k = 120 / P, sx = look * 31;
  for (let y = 0, i = 0; y < P; y++) for (let x = 0; x < P; x++, i++) {
    const u = (x + .5) / P, v = (y + .5) / P, ds = nearest(seams, u, v), dq = nearest(quilt, u, v), X = x * k + sx, Y = y * k;
    const puck = (noise(X * .13, Y * .13) - .5) * .5 + (noise(X * .05 + 9, Y * .05) - .5) * .45;
    h[i] = Math.max(0, (1 - Math.exp(-ds / .055)) * (.35 + .65 * (1 - Math.exp(-dq / .075))) + puck * (.05 + .42 * Math.exp(-Math.min(ds, dq) / .07)) * Math.min(1, ds / .02));
  }
  const im = g.getImageData(0, 0, P, P), bc = bump ? canvas(P) : null, bg = bc?.getContext('2d'), bi = bg?.createImageData(P, P);
  shade(im.data, bi?.data, h, P, P, P, look * 53, look * 17); g.putImageData(im, 0, 0); bg?.putImageData(bi, 0, 0);
  if (finished.size >= KEEP) finished.delete(finished.keys().next().value);
  finished.set(key, done = { cloth: c, bump: bc }); return done;
}
/** One patch on its own, for a button or a total. The caller gets its own canvas. */
export function paintPatch(sewn, P) { const c = canvas(P); c.getContext('2d').drawImage(patch(sewn, P).cloth, 0, 0); return c; }

/** The whole quilt on one canvas (and its height on `bump`, if asked for). `show(model)` paints only what changed. */
export function createQuilt({ patch: P, bump = false, onPaint = () => {} }) {
  const c = canvas(1), g = c.getContext('2d'), bc = bump ? canvas(1) : null, bg = bc?.getContext('2d'), B = Math.round(P * BINDING);
  let shown = null, rows = 0, turn = 0, timer = 0, finish = null;
  const place = (i) => [B + (i % 7) * P, B + Math.floor(i / 7) * P];

  function lay(n) {   // a new size: the binding, then flat linen
    rows = n; const W = c.width = P * 7 + B * 2, H = c.height = P * rows + B * 2, C = colours();
    g.fillStyle = C.bind; g.fillRect(0, 0, W, H);
    const h = new Float32Array(W * H).fill(-1);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const e = Math.min(x, y, W - 1 - x, H - 1 - y); if (e >= B) { x = W - B - 1; i = y * W + x; continue; }   // skip the middle
      h[i] = .45 + Math.sin(Math.PI * Math.min(1, (e + .5) / B)) * .3 + noise(x * .09, y * .09) * .12;
    }
    const im = g.getImageData(0, 0, W, H), bi = bg ? (bc.width = W, bc.height = H, bg.createImageData(W, H)) : null;
    shade(im.data, bi?.data, h, W, H, P); g.putImageData(im, 0, 0); if (bg) { bg.fillStyle = '#808080'; bg.putImageData(bi, 0, 0); bg.fillRect(B, B, W - B * 2, H - B * 2); }
    g.fillStyle = C.linen; g.fillRect(B, B, W - B * 2, H - B * 2);
  }
  function put(i, cell) {
    const [x, y] = place(i), p = patch(cell.sewn, P, { look: (i * 5 + Math.floor(i / 7)) % LOOKS, outside: !cell.day, bump });
    g.drawImage(p.cloth, x, y); bg?.drawImage(p.bump, x, y); shown.cells[i] = cell;
  }
  const settle = () => { const f = finish; finish = null; f?.(); };

  return {
    canvas: c, bump: bc,
    get size() { return { w: c.width, h: c.height, binding: B, patch: P, rows }; },
    /** Resolves once every patch is painted (or a newer show() has taken over). */
    show(model) {
      clearTimeout(timer); settle(); const mine = ++turn;
      if (rows !== model.rows) { lay(model.rows); shown = null; }
      const todo = changedCells(shown, model); shown ??= { cells: model.cells.map(() => ({ key: null })) };
      return new Promise((done) => {
        finish = done;
        const work = (all) => {
          if (mine !== turn) return;
          const until = performance.now() + SLICE_MS;
          while (todo.length && (all || performance.now() < until)) { const i = todo.shift(); put(i, model.cells[i]); }
          onPaint(); if (todo.length) timer = setTimeout(work, 0); else settle();
        };
        work(todo.length <= 2);
      });
    },
    dispose() { turn++; clearTimeout(timer); settle(); },
  };
}
