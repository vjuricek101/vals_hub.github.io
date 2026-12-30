// The moon pond (R2-A "Moon pond", ported into a module). Round 4: the pond IS the pond outside the
// room's window, drawn once and seen two ways: full-screen on the landing (#pond), and as the texture of the 3D pond.
//
// Algorithm (unchanged from R2-A unless noted):
//  • Water: a height field in two Float32 buffers at 1/2 render-buffer res: next = (4-neighbour sum)/2 − next,
//    × damping × wet mask (0 on ice, so the floe's edge reflects ripples). Each frame the low-res buffer samples a
//    reflection texture (warm starfield + sleepy crescent moon, painted once per resize) at an offset = local slope,
//    plus a cream highlight ∝ slope, then is upscaled onto the canvas.
//  • Ice (round 4b–4e, was an edge shelf): the pond fills the screen and a frozen stretch of river sits in the middle:
//    angular outline with a zigzag broken edge, two bays, a jutting point, two broken-off chips. Thin and translucent
//    (stars show through), frosted toward the edge, trapped bubbles, straight pressure cracks, a lit hairline lip.
//    Painted once per (size, scale) and cached; blitted over the water. No mouse-drawn trails: the floe composites
//    `ice.canvas` (the always-drawing skater from ice.js) clipped to its outline, plus a skater sprite at `ice.pen`.
//  • Floaters: pre-rendered doodle sprites (sleepy stars, bubble planets, light jars) on damped springs toward a slow
//    elliptical current; they slide down the water slope and bob on its height. A dropped star wakes nearby stars.
//    Three floaters carry the luggage-tag doors; the DOM tags ride them (`doors`), and in texture mode the tags are
//    drawn on the canvas so the view from the room matches.
//  • Mobiles: damped pendulums with mirrored reflections that waver with the water.
//  • NEW: the room's warm window is reflected in the water (`reflectRect`): a pre-rendered sprite drawn in wavering
//    horizontal strips, with twinkling fairy-light dots.
// Layout is always in LOGICAL px (= the viewport). Only the backing scale differs: 'landing' → DPR ≤ 2,
// 'texture' → long side = texLong (default 1024). No own rAF: world.tick drives step(). No per-frame filters.
const TAU = Math.PI * 2, DAMP = .985, DISP = 4, SHADE = 80, WSTEP = 1 / 42, LIFE = 3, SS = 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const R = (a, b) => a + (b - a) * Math.random();
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function mulberry(s) { return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };

/** The doors: luggage tags riding floaters. Positions are fractions of the pond (wide / tall layouts). */
export const DOORS = [
  // the ice is the centre; the doors float in the open water around it. Inside = Space, or tap the window's reflection.
  // round 7: nudged inside the rink boards
  { id: 'calendar', label: 'calendar', href: '#planner/calendar', kind: 'planet', inner: 'star', wide: [.18, .18], tall: [.22, .15] },
  { id: 'planner', label: 'planner', href: '#planner/today', kind: 'star', wide: [.6, .155], tall: [.66, .15] },   // round 22: up off the moon on phones
  { id: 'notes', label: 'notes', href: '#notes/classes', kind: 'planet', inner: 'flower', wide: [.21, .8], tall: [.41, .81] },   // round 8: up a little so the hanging tag clears the boards; round 43: right on phones, room for fitness
  { id: 'fitness', label: 'fitness', href: '#fitness', kind: 'planet', inner: 'dumbbell', wide: [.85, .395], tall: [.15, .66] },   // round 43: phones: the open water at lower left
  { id: 'office', label: 'office', href: '#hub', kind: 'jar', v: 1, wide: [.84, .74], tall: [.7, .76] },   // the way inside (replaces the window's reflection)
];
/** Same rule as R2-A's media query: (max-width: 700px), (max-aspect-ratio: 5/6). */
export const isTall = (W, H) => W <= 700 || W / H < 5 / 6;
/** Round 7 — the landing IS a camera: the 3D courtyard is a rectangle of `area` m² with the viewport's aspect, seen
 *  straight down through a `fov`° lens from above its centre (world.js pondView, outside.js setPondAspect). The canvas
 *  paints the tall things (buildings, boards, lamps, trees) with that same projection, so the end of the flight and
 *  the 2D landing are the same picture. */
export const SCENE = { area: 3136, fov: 50 };

function readTokens() {
  const D = { 'night-0': '#060a18', 'night-1': '#0c1430', 'night-2': '#18214a', dusk: '#3b2b5e', frost: '#cdd8ec', lantern: '#f5c46a', ember: '#e88f4a', starlight: '#fff3d2', sepia: '#8a7d72', 'sepia-deep': '#3a332f', cream: '#fbe7b5', blush: '#e9b8b0' };
  const C = {};
  let cs = null; try { cs = getComputedStyle(document.documentElement); } catch { /* no DOM styles */ }
  for (const k of Object.keys(D)) {
    let h = (cs?.getPropertyValue('--' + k) || '').trim(); if (!/^#[0-9a-f]{6}$/i.test(h)) h = D[k];
    C[k.replace('-', '')] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  return C;
}

export function createPond({ canvas = document.createElement('canvas'), store = null, ice = null, reducedMotion = false, mode = 'landing', texLong = 1024 } = {}) {
  const C = readTokens();
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const ctx = canvas.getContext('2d');
  let rnd = mulberry(7);
  const reduced = !!reducedMotion;

  /* ---- sprites: doodle line art, pre-rendered once (the only glows we ever draw) ---- */
  function radial(s, stops) { const c = mk(s, s), g = c.getContext('2d'), h = s / 2, r = g.createRadialGradient(h, h, 0, h, h, h); stops.forEach(([o, col]) => r.addColorStop(o, col)); g.fillStyle = r; g.fillRect(0, 0, s, s); return c; }
  function spr(w, h, fn) { const c = mk(w * SS, h * SS), g = c.getContext('2d'); g.scale(SS, SS); g.translate(w / 2, h / 2); g.lineCap = g.lineJoin = 'round'; fn(g); return c; }
  const glow = (g, col, b) => { g.shadowColor = col; g.shadowBlur = b * SS; };
  const noGlow = (g) => { g.shadowBlur = 0; g.shadowColor = 'rgba(0,0,0,0)'; };
  function roundStar(g, R0, r) {
    const P = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? r : R0; P.push([Math.cos(a) * d, Math.sin(a) * d]); }
    const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], s = m(P[9], P[0]);
    g.beginPath(); g.moveTo(s[0], s[1]);
    for (let i = 0; i < 10; i++) { const v = P[i], n = m(P[i], P[(i + 1) % 10]); g.arcTo(v[0], v[1], n[0], n[1], i % 2 ? R0 * .1 : R0 * .2); }
    g.closePath();
  }
  function crescent(g, r) {
    const d = r * .36, r2 = r * .88, x = (r * r - r2 * r2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, r * r - x * x)), th = Math.atan2(y, x);
    g.beginPath(); g.arc(0, 0, r, th, TAU - th, false); g.arc(d, 0, r2, Math.atan2(-y, x - d), Math.atan2(y, x - d), true); g.closePath();
  }
  function heart(g, x, y, s) { g.beginPath(); g.moveTo(x, y + s * .9); g.bezierCurveTo(x - s * 1.4, y - s * .1, x - s * .6, y - s * 1.1, x, y - s * .35); g.bezierCurveTo(x + s * .6, y - s * 1.1, x + s * 1.4, y - s * .1, x, y + s * .9); g.closePath(); }
  function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function starSprite(m) { // 0 asleep, 1 awake, 2 plain gold (a dropped star)
    return spr(96, 96, (g) => {
      const R0 = 30; g.translate(0, 2); roundStar(g, R0, R0 * .58);
      const gr = g.createRadialGradient(-7, -9, 2, 0, 0, R0 * 1.05);
      gr.addColorStop(0, rgba(C.starlight, 1)); gr.addColorStop(.55, rgba(C.cream, 1)); gr.addColorStop(1, rgba(C.lantern, 1));
      glow(g, rgba(C.lantern, .9), 10); g.fillStyle = gr; g.fill(); noGlow(g);
      g.strokeStyle = rgba(C.ember, .55); g.lineWidth = 1.8; g.stroke();
      g.strokeStyle = rgba(C.starlight, .95); g.lineWidth = 2; g.beginPath(); g.arc(0, 0, R0 * .62, Math.PI * 1.22, Math.PI * 1.36); g.stroke();
      if (m === 2) return;
      const ink = rgba(C.sepiadeep, .92); g.strokeStyle = ink; g.lineWidth = 1.8;
      for (const s of [-1, 1]) {
        if (m) { g.fillStyle = ink; g.beginPath(); g.ellipse(s * 7, 2, 2.3, 3, 0, 0, TAU); g.fill(); g.fillStyle = rgba(C.starlight, 1); g.beginPath(); g.arc(s * 7 + .8, .9, .9, 0, TAU); g.fill(); }
        else { g.beginPath(); g.arc(s * 7, .5, 3.2, Math.PI * .15, Math.PI * .85); g.stroke(); }
        g.fillStyle = rgba(C.ember, .42); g.beginPath(); g.ellipse(s * 12.5, 7, 3.6, 2.2, 0, 0, TAU); g.fill();
      }
      g.beginPath(); if (m) g.arc(0, 6.5, 2.4, .1, Math.PI - .1); else g.arc(0, 6.5, 1.6, .25 * Math.PI, .75 * Math.PI); g.stroke();
    });
  }
  const INNER = {
    star: (g) => { g.save(); g.translate(0, 3); roundStar(g, 10, 5.8); glow(g, rgba(C.lantern, .9), 7); g.fillStyle = rgba(C.cream, 1); g.fill(); noGlow(g); g.strokeStyle = rgba(C.ember, .5); g.lineWidth = 1; g.stroke(); g.restore(); },
    flower: (g) => {
      g.strokeStyle = rgba(C.lantern, .9); g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 18); g.quadraticCurveTo(-2, 8, 0, 0); g.stroke();
      g.fillStyle = rgba(C.lantern, .55); g.beginPath(); g.ellipse(-4.5, 11, 4, 1.8, -.6, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(-6, -7); g.quadraticCurveTo(-7, 2, 0, 2); g.quadraticCurveTo(7, 2, 6, -7); g.lineTo(3, -4); g.lineTo(0, -9); g.lineTo(-3, -4); g.closePath();
      glow(g, rgba(C.ember, .8), 6); g.fillStyle = rgba(C.ember, .92); g.fill(); noGlow(g); g.strokeStyle = rgba(C.cream, .9); g.lineWidth = 1.2; g.stroke();
    },
    dumbbell: (g) => {
      g.save(); g.rotate(-.5); g.lineCap = 'round'; glow(g, rgba(C.lantern, .9), 7);
      g.strokeStyle = rgba(C.cream, 1); g.lineWidth = 2.6; g.beginPath(); g.moveTo(-15, 0); g.lineTo(15, 0); g.stroke();
      for (const s of [-1, 1]) for (const [x, h] of [[8, 8], [12, 5.2]]) { g.fillStyle = rgba(h > 6 ? C.lantern : C.cream, 1); g.beginPath(); g.roundRect(s * x - 1.9, -h, 3.8, h * 2, 1.7); g.fill(); }
      noGlow(g); g.strokeStyle = rgba(C.ember, .6); g.lineWidth = 1; for (const s of [-1, 1]) { g.beginPath(); g.roundRect(s * 8 - 1.9, -8, 3.8, 16, 1.7); g.stroke(); }
      g.restore();
    },
    moon: (g) => { g.save(); g.rotate(-.5); crescent(g, 11); glow(g, rgba(C.lantern, .9), 7); g.fillStyle = rgba(C.cream, 1); g.fill(); noGlow(g); g.restore(); },
  };
  function planetSprite(inner) {
    return spr(128, 128, (g) => {
      const pr = 30, rx = pr * 1.75, ry = pr * .45, tilt = -.32;
      const ring = (a0, a1, al) => {
        g.save(); g.rotate(tilt); glow(g, rgba(C.lantern, .75), 6); g.strokeStyle = rgba(C.cream, al); g.lineWidth = 2.2;
        g.beginPath(); g.ellipse(0, 0, rx, ry, 0, a0, a1); g.stroke(); noGlow(g);
        g.strokeStyle = rgba(C.starlight, al * .6); g.lineWidth = .8; g.beginPath(); g.ellipse(0, 0, rx * .88, ry * .78, 0, a0, a1); g.stroke(); g.restore();
      };
      ring(Math.PI, TAU, .45);
      const gr = g.createRadialGradient(-9, -10, 2, 0, 0, pr);
      gr.addColorStop(0, rgba(C.cream, .2)); gr.addColorStop(.65, rgba(C.lantern, .07)); gr.addColorStop(1, rgba(C.cream, .32));
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, pr, 0, TAU); g.fill();
      INNER[inner](g);
      glow(g, rgba(C.lantern, .85), 9); g.strokeStyle = rgba(C.cream, .95); g.lineWidth = 2; g.beginPath(); g.arc(0, 0, pr, 0, TAU); g.stroke(); noGlow(g);
      g.strokeStyle = rgba(C.starlight, .9); g.lineWidth = 2.4; g.beginPath(); g.arc(0, 0, pr * .74, Math.PI * 1.08, Math.PI * 1.36); g.stroke();
      g.fillStyle = rgba(C.starlight, .95); g.beginPath(); g.arc(Math.cos(Math.PI * 1.47) * pr * .74, Math.sin(Math.PI * 1.47) * pr * .74, 1.5, 0, TAU); g.fill();
      ring(0, Math.PI, .95);
      g.rotate(tilt); for (const a of [.5, 2.3]) { g.beginPath(); g.arc(Math.cos(a) * rx, Math.sin(a) * ry, 1.6, 0, TAU); g.fill(); }
    });
  }
  function jarSprite(seed) {
    const r = mulberry(seed);
    return spr(96, 96, (g) => {
      const body = () => { g.beginPath(); g.moveTo(-10, -22); g.lineTo(-10, -18); g.quadraticCurveTo(-20, -16, -20, -6); g.lineTo(-20, 20); g.quadraticCurveTo(-20, 28, -12, 28); g.lineTo(12, 28); g.quadraticCurveTo(20, 28, 20, 20); g.lineTo(20, -6); g.quadraticCurveTo(20, -16, 10, -18); g.lineTo(10, -22); g.closePath(); };
      body(); const gr = g.createRadialGradient(0, 8, 2, 0, 6, 28);
      gr.addColorStop(0, rgba(C.starlight, .85)); gr.addColorStop(.45, rgba(C.lantern, .5)); gr.addColorStop(1, rgba(C.lantern, .1));
      glow(g, rgba(C.lantern, .8), 10); g.fillStyle = gr; g.fill(); noGlow(g);
      g.save(); body(); g.clip(); g.fillStyle = rgba(C.starlight, .95);
      for (let i = 0; i < 8; i++) { g.beginPath(); g.arc(-15 + r() * 30, -12 + r() * 38, .8 + r() * 1.2, 0, TAU); g.fill(); }
      heart(g, 0, 9, 6); glow(g, rgba(C.starlight, .9), 6); g.fill(); noGlow(g); g.restore();
      body(); glow(g, rgba(C.lantern, .7), 5); g.strokeStyle = rgba(C.cream, .95); g.lineWidth = 2; g.stroke(); noGlow(g);
      g.strokeStyle = rgba(C.starlight, .7); g.lineWidth = 2; g.beginPath(); g.moveTo(-14, -4); g.lineTo(-14, 15); g.stroke();
      rrect(g, -12.5, -29, 25, 7.5, 2.5); g.fillStyle = rgba(C.sepia, 1); g.fill(); g.strokeStyle = rgba(C.cream, .9); g.lineWidth = 1.5; g.stroke();
      g.strokeStyle = rgba(C.cream, .7); g.lineWidth = 1.1; g.beginPath(); g.arc(0, -32, 5, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
    });
  }
  function sparkle(s) {
    const c = mk(s, s), g = c.getContext('2d'), r = s / 2; g.translate(r, r);
    for (const [len, w, rot] of [[r, 1.7, 0], [r, 1.7, TAU / 4], [r * .42, 1, TAU / 8], [r * .42, 1, -TAU / 8]]) {
      g.save(); g.rotate(rot); const gr = g.createLinearGradient(-len, 0, len, 0);
      gr.addColorStop(0, rgba(C.lantern, 0)); gr.addColorStop(.5, rgba(C.starlight, 1)); gr.addColorStop(1, rgba(C.lantern, 0));
      g.fillStyle = gr; g.beginPath(); g.moveTo(-len, 0); g.quadraticCurveTo(0, -w, len, 0); g.quadraticCurveTo(0, w, -len, 0); g.fill(); g.restore();
    }
    g.drawImage(radial(s * .4, [[0, rgba(C.starlight, 1)], [.3, rgba(C.lantern, .6)], [1, rgba(C.lantern, 0)]]), -s * .2, -s * .2);
    return c;
  }
  /** The little skater seen from above, facing up (−y): cream beanie + pom, navy coat, dusty-pink skirt, gold scarf. */
  const skaterSprite = spr(40, 40, (g) => {
    g.fillStyle = rgba(C.blush, .95); g.beginPath(); g.ellipse(0, 3, 9.5, 8, 0, 0, TAU); g.fill();               // skirt
    g.strokeStyle = rgba([43, 51, 88], 1); g.lineWidth = 3; g.beginPath(); g.moveTo(-5, 0); g.lineTo(-13, 4); g.moveTo(5, 0); g.lineTo(13, 4); g.stroke(); // arms out
    g.fillStyle = rgba([43, 51, 88], 1); g.beginPath(); g.ellipse(0, 1, 6, 7, 0, 0, TAU); g.fill();               // coat
    g.strokeStyle = rgba(C.lantern, 1); g.lineWidth = 2.6; g.beginPath(); g.moveTo(1, -2); g.quadraticCurveTo(5, 6, 2, 13); g.stroke(); // scarf tail
    g.fillStyle = rgba(C.lantern, 1); g.beginPath(); g.ellipse(0, -3.5, 5.2, 2.2, 0, 0, TAU); g.fill();            // scarf
    g.fillStyle = rgba([240, 205, 182], 1); g.beginPath(); g.arc(0, -6, 4.4, 0, TAU); g.fill();                    // face
    g.fillStyle = rgba([243, 234, 216], 1); g.beginPath(); g.arc(0, -5.2, 4.5, Math.PI * .95, Math.PI * 2.05); g.fill(); // beanie
    g.beginPath(); g.arc(0, -2.4, 2, 0, TAU); g.fill();                                                             // pom
    g.strokeStyle = rgba(C.sepiadeep, .5); g.lineWidth = .8; g.beginPath(); g.arc(0, -5.2, 4.5, Math.PI, TAU); g.stroke();
  });
  const NOISE = (() => { const s = 128, c = mk(s, s), g = c.getContext('2d'), d = g.createImageData(s, s), r = mulberry(77);
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = C.cream[0]; d.data[i + 1] = C.cream[1]; d.data[i + 2] = C.cream[2]; d.data[i + 3] = r() * 20 | 0; }
    g.putImageData(d, 0, 0); return c; })();
  const SP = {
    halo: radial(128, [[0, rgba(C.lantern, .5)], [.22, rgba(C.lantern, .2)], [.6, rgba(C.ember, .05)], [1, rgba(C.ember, 0)]]),
    dot: radial(32, [[0, rgba(C.starlight, 1)], [.22, rgba(C.lantern, .85)], [1, rgba(C.lantern, 0)]]),
    snow: radial(32, [[0, rgba(C.starlight, 1)], [.35, rgba(C.frost, .75)], [1, rgba(C.frost, 0)]]),   // blade snow: cool white, not lantern gold
    bulb: radial(32, [[0, rgba(C.cream, 1)], [.25, rgba(C.lantern, .85)], [.6, rgba(C.ember, .25)], [1, rgba(C.ember, 0)]]),   // round 7: a warm fairy-light bulb
    spark: sparkle(64),
    cloud: (() => { const w = 360, h = 150, c = mk(w, h), g = c.getContext('2d'), r = mulberry(5);
      for (let i = 0; i < 9; i++) { const x = w * (.18 + .64 * r()), y = h * (.45 + .2 * r()), rr = h * (.22 + .22 * r()), gr = g.createRadialGradient(x, y, 0, x, y, rr);
        gr.addColorStop(0, rgba(C.cream, .32)); gr.addColorStop(1, rgba(C.cream, 0)); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
      return c; })(),
    starS: starSprite(0), starA: starSprite(1), gold: starSprite(2),
    planet: { star: planetSprite('star'), flower: planetSprite('flower'), dumbbell: planetSprite('dumbbell'), moon: planetSprite('moon') },
    jar: [jarSprite(3), jarSprite(8)],
    cMoon: spr(32, 32, (g) => { g.rotate(-.6); crescent(g, 9); glow(g, rgba(C.lantern, .9), 6); g.fillStyle = rgba(C.cream, 1); g.fill(); noGlow(g); g.strokeStyle = rgba(C.lantern, .9); g.lineWidth = 1; g.stroke(); }),
    cStar: spr(32, 32, (g) => { roundStar(g, 9, 5.2); glow(g, rgba(C.lantern, .9), 6); g.fillStyle = rgba(C.cream, 1); g.fill(); noGlow(g); g.strokeStyle = rgba(C.lantern, .9); g.lineWidth = 1; g.stroke(); }),
  };

  /* ---- state ---- */
  const S = { W: 0, H: 0, k: 1, rs: .5, rW: 0, rH: 0, sW: 0, sH: 0, dc: 8 };
  let tall = false, cur, prv, wet, GX, GY, tex8, tex32, out8, out32, img, iceL = null, shelf = null;
  const iceCache = new Map();
  const buf = document.createElement('canvas'), bctx = buf.getContext('2d');
  let T = 0, plinkT = 0, zT = 0, acc = 0, thr = 0, stillAcc = 0;
  let fl = [], act = [], lights = [], skids = [], glitter = [], strings = [], mist = [], dust = [], tw = [], glints = [], zs = [];
  let ptr = null, lastPtr = null, down = null, lastMove = 0, TR = null;
  let snow = [], pen0 = null;   // blade snow: particles in logical px
  let ice$ = ice, RINK = { x: 0, y: 0, s: 1 }, WIN = { x: 0, y: 0, w: 0, h: 0 }, winSpr = null, winBuf = null, winHot = 0;
  const pv = { x: 0, y: 0 }, G = { x: 0, y: 0, h: 0 };
  const stats = { frames: 0, ms: 0 };

  /* ---- the ice floe (round 4d: angular) ----
     A frozen stretch of river: one polygon of straight facets from 10 seeded vertices around an ellipse (it lies flat, seen from a little above),
     two bays notched into it, one point jutting out, and a zigzag broken edge, never cutting into the box where the
     skater writes "hi ♡". Thin and translucent: the water's stars show through it (round 4e).
     Two small chips have broken off and float beside it. iceD is an exact signed distance to the union (> 0 on ice). */
  let FL = { x: 0, y: 0, rx: 1, ry: 1 }, POLY = [], CHIPS = [];
  function polyD(P, x, y) {
    let d = Infinity, inside = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const xi = P[i][0], yi = P[i][1], xj = P[j][0], yj = P[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
      const ex = xj - xi, ey = yj - yi, t = clamp(((x - xi) * ex + (y - yi) * ey) / (ex * ex + ey * ey || 1), 0, 1), dx = x - xi - ex * t, dy = y - yi - ey * t, dd = dx * dx + dy * dy;
      if (dd < d) d = dd;
    }
    d = Math.sqrt(d); return inside ? d : -d;
  }
  const iceD = (x, y) => { let d = polyD(POLY, x, y); for (const c of CHIPS) { const e = polyD(c, x, y); if (e > d) d = e; } return d; };
  function layoutFloe() {
    // round 4f: the centrepiece, so it's big. Wide: ~70% of the width; tall: nearly edge to edge.
    if (tall) { const r = Math.min(S.W * .46, S.H * .2); FL = { x: S.W * .5, y: S.H * .5, rx: Math.min(r * 1.25, S.W * .39), ry: r * .9 }; }   // round 7: .43 → .39 W, so the rink boards fit beside it on a phone
    else { const r = Math.min(S.W * .25, S.H * .36); FL = { x: S.W * .5, y: S.H * .54, rx: Math.min(r * 1.36, S.W * .34), ry: r * .84 }; }
    const r = mulberry(77), { x: cx, y: cy, rx, ry } = FL;
    // the writing box (rink units .1–.9 × .25–.72, see ice.js helloMode) in ellipse units: vertices stay outside it
    const sz = Math.min(rx, ry) * 2.15, bu = .4 * sz / rx, bt = .25 * sz / ry, bb = .22 * sz / ry;
    const boxR = (a) => { const c = Math.abs(Math.cos(a)), sn = Math.sin(a), v = sn < 0 ? bt : bb; return Math.min(c > 1e-3 ? bu / c : 9, Math.abs(sn) > 1e-3 ? v / Math.abs(sn) : 9); };
    const n = 10, V = [];
    for (let i = 0; i < n; i++) { const a = (i + (r() - .5) * .7) / n * TAU - Math.PI / 2; V.push([a, Math.max(.8 + r() * .3, boxR(a) * 1.22)]); }
    // shape it: two bays (a mid-edge vertex pulled in) and one jutting point (a mid-edge vertex pushed out)
    const edits = [[2, 'bay'], [5, 'point'], [7, 'bay']], out = [];
    V.forEach((v, i) => {
      out.push(v);
      const e = edits.find((x) => x[0] === i); if (!e) return;
      const w = V[(i + 1) % n], am = Math.atan2(Math.sin(v[0]) + Math.sin(w[0]), Math.cos(v[0]) + Math.cos(w[0]));
      out.push([am, e[1] === 'bay' ? Math.max(boxR(am) * 1.12, Math.min(v[1], w[1]) * .72) : Math.max(v[1], w[1]) * 1.2]);
    });
    // a broken ice edge: every straight edge gets two rounds of midpoint jags (river ice snaps in little zigzags)
    const jag = (P, amp) => {
      let Q = P;
      for (const k of [1, .45, .2]) {
        const N = [];
        Q.forEach((p, i) => {
          const q = Q[(i + 1) % Q.length], ex = q[0] - p[0], ey = q[1] - p[1], el = Math.hypot(ex, ey), o = (r() - .5) * 2 * amp * k * el, t = .35 + r() * .3;
          N.push(p, [p[0] + ex * t + ey / el * o, p[1] + ey * t - ex / el * o]);
        });
        Q = N;
      }
      return Q;
    };
    POLY = jag(out.map(([a, q]) => [cx + Math.cos(a) * q * rx, cy + Math.sin(a) * q * ry]), .045);
    // two chips that broke off: lower-right and upper-left, a little way out on the water
    const chip = (a, dist, size, k) => {
      const ox = cx + Math.cos(a) * dist * rx, oy = cy + Math.sin(a) * dist * ry, m = 5 + (k % 2), rot = r() * TAU;
      return Array.from({ length: m }, (_, i) => { const t = rot + (i + (r() - .5) * .5) / m * TAU, q = size * (.65 + r() * .45); return [ox + Math.cos(t) * q * 1.25, oy + Math.sin(t) * q * .8]; });
    };
    CHIPS = [jag(chip(3.35, tall ? 1.06 : 1.2, ry * .12, 0), .06), jag(chip(1.25, 1.22, ry * .15, 1), .06)];   // left · below (clear of moon + window; round 7: inside the boards on a phone)
  }
  /** the main floe's outline, closed (first point repeated) */
  function edgePts() { return [...POLY, POLY[0]]; }

  /* ---- round 7: the city rink around the floe ----
     The landing is a top-down camera (SCENE): the eye is cam.h px above the canvas centre, so a point (x, y) at height
     z px lands on screen at P = c + ((x, y) − c)·h/(h − z). Things that stand up lean outward; mirror images (z < 0)
     lean inward. A ring of buildings encloses a plaza; the plaza holds rink boards, lamp posts, festoon lights, bare
     trees with fairy lights, benches and a skate hut. Inside the boards is the pond, the floe and the floaters.
     Everything that stands up is painted with P into the `tall` layer (landing only). In 3D, outside.js setRink() builds
     the same layout as geometry (the facades share one atlas canvas), so the flight lands on the identical picture.
     Flat things (plaza snow, lamp pools, shop light, benches) live in the ground layer both views share. Reflections
     of the lamps, boards and facades are painted into the water's reflection texture, so they waver with the ripples. */
  const cam = { h: 1, pxm: 1 };   // eye height above the canvas (px) · px per metre at ground level
  const MOON_S = [-.21, -.98];    // the moon's direction in screen space (world MOON_DIR: far side, a little left)
  let RK = null, tallL = null, tallKey = '', layoutVer = 0;
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  function P(x, y, z) { const f = cam.h / (cam.h - z); return [S.W / 2 + (x - S.W / 2) * f, S.H / 2 + (y - S.H / 2) * f]; }
  function rinkD(x, y) {   // signed distance to the ice's rounded rectangle (> 0 inside)
    if (!RK) return 1e3;
    const { x0, y0, x1, y1, r } = RK.ice, hx = (x1 - x0) / 2 - r, hy = (y1 - y0) / 2 - r;
    const qx = Math.abs(x - (x0 + x1) / 2) - hx, qy = Math.abs(y - (y0 + y1) / 2) - hy;
    return -(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r);
  }
  /** the ice outline pushed o px outward, every ~step px, clockwise from the top-left: [x, y, nx, ny] (n = outward) */
  function rinkPts(o = 0, step = 6) {
    const { x0, y0, x1, y1, r } = RK.ice, R0 = r + o, out = [];
    const seg = [[x0 + r, y0 - o, x1 - r, y0 - o, 0, -1], [x1 + o, y0 + r, x1 + o, y1 - r, 1, 0], [x1 - r, y1 + o, x0 + r, y1 + o, 0, 1], [x0 - o, y1 - r, x0 - o, y0 + r, -1, 0]];
    const arcs = [[x1 - r, y0 + r, -Math.PI / 2], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, Math.PI / 2], [x0 + r, y0 + r, Math.PI]];
    for (let s = 0; s < 4; s++) {
      const [ax, ay, bx, by, nx, ny] = seg[s], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
      for (let i = 0; i < n; i++) out.push([ax + (bx - ax) * i / n, ay + (by - ay) * i / n, nx, ny]);
      const [cx, cy, a0] = arcs[s], m = Math.max(3, Math.ceil(R0 * Math.PI / 2 / step));
      for (let i = 0; i < m; i++) { const a = a0 + Math.PI / 2 * i / m; out.push([cx + Math.cos(a) * R0, cy + Math.sin(a) * R0, Math.cos(a), Math.sin(a)]); }
    }
    return out;
  }
  /** adds the outline at height z as a closed sub-path (no beginPath, so two calls + 'evenodd' make a ring) */
  const rrPath = (g, pts, z = 0) => { pts.forEach((p, i) => { const [x, y] = P(p[0], p[1], z); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); };

  function layoutRink() {
    const W = S.W, H = S.H;
    cam.pxm = H / Math.sqrt(SCENE.area * H / W); cam.h = (H / 2) / Math.tan(SCENE.fov * Math.PI / 360);
    const m = cam.pxm, rr = mulberry(101);
    // building lines (the facades' feet) and the ice; phones keep the long sides tight (the floe is nearly as wide)
    const B = tall ? { l: 0, r: W, t: H * .042, b: H - H * .034 } : { l: W * .042, r: W - W * .042, t: H * .07, b: H - H * .05 };
    const ice = tall ? { x0: W * .03, x1: W - W * .03, y0: H * .092, y1: H - H * .07 } : { x0: W * .08, x1: W - W * .08, y0: H * .127, y1: H - H * .084 };
    ice.r = Math.min(tall ? .3 * (ice.x1 - ice.x0) : .22 * (ice.y1 - ice.y0), 13 * m);
    RK = { B, ice, m, boards: { t: .22 * m, h: 1.1 * m }, buildings: [], faces: [], lamps: [], trees: [], benches: [], festoons: [], hut: null, shops: [], roofs: [] };

    /* buildings: a closed ring (so the 3D courtyard's ground rectangle is always hidden under them) */
    const D = 11 * m, G0 = 4.3 * m, ST = 3.2 * m, PAR = .7 * m, hOf = (n) => G0 + (n - 1) * ST + PAR;
    const WALLS = [C.sepiadeep, mix(C.dusk, C.night0, .35), mix(C.night2, C.sepiadeep, .4), mix(C.sepiadeep, C.ember, .16), mix(C.sepia, C.night1, .55)];
    const lots = (a0, a1) => { const out = []; let a = a0; while (a1 - a > 1) { let w = (7 + rr() * 6) * m; if (a1 - (a + w) < 5 * m) w = a1 - a; out.push([a, a + w]); a += w; } return out; };
    const bld = (x0, y0, x1, y1, side, n) => ({ x0, y0, x1, y1, side, n, h: hOf(n), wall: WALLS[(rr() * WALLS.length) | 0], seed: (rr() * 1e6) | 0 });
    const corner = (x0, y0, x1, y1) => bld(x0, y0, x1, y1, 'c', 5 + (rr() * 2 | 0));
    const ring = [corner(B.l - D, B.t - D, B.l, B.t)];
    for (const [a, b] of lots(B.l, B.r)) ring.push(bld(a, B.t - D, b, B.t, 't', 3 + (rr() * 3 | 0)));
    ring.push(corner(B.r, B.t - D, B.r + D, B.t));
    for (const [a, b] of lots(B.t, B.b)) ring.push(bld(B.r, a, B.r + D, b, 'r', 3 + (rr() * 3 | 0)));
    ring.push(corner(B.r, B.b, B.r + D, B.b + D));
    for (const [a, b] of lots(B.l, B.r).reverse()) ring.push(bld(a, B.b, b, B.b + D, 'b', 3 + (rr() * 2 | 0)));
    ring.push(corner(B.l - D, B.b, B.l, B.b + D));
    for (const [a, b] of lots(B.t, B.b).reverse()) ring.push(bld(B.l - D, a, B.l, b, 'l', 3 + (rr() * 3 | 0)));
    RK.buildings = ring;
    const cx = W / 2, cy = H / 2;
    const face = (p, q, n, z0, z1, b, kind) => {   // A = left end as seen from in front of the face
      const right = [n[1], -n[0]], s = (q[0] - p[0]) * right[0] + (q[1] - p[1]) * right[1];
      const [A, Bq] = s >= 0 ? [p, q] : [q, p];
      RK.faces.push({ A, B: Bq, n, z0, z1, b, kind, L: Math.hypot(Bq[0] - A[0], Bq[1] - A[1]) });
    };
    for (const b of ring) {
      if (b.side === 't') face([b.x0, B.t], [b.x1, B.t], [0, 1], 0, b.h, b, 'front');
      if (b.side === 'b') face([b.x0, B.b], [b.x1, B.b], [0, -1], 0, b.h, b, 'front');
      if (b.side === 'l' && B.l > 0) face([B.l, b.y0], [B.l, b.y1], [1, 0], 0, b.h, b, 'front');
      if (b.side === 'r' && B.r < W) face([B.r, b.y0], [B.r, b.y1], [-1, 0], 0, b.h, b, 'front');
    }
    for (let i = 0; i < ring.length; i++) {   // shared walls: the taller neighbour shows above the shorter one
      const a = ring[i], b = ring[(i + 1) % ring.length], e = .5;
      if (Math.abs(a.h - b.h) < 1) continue;
      const [T, Sh] = a.h > b.h ? [a, b] : [b, a];
      let p, q, n;
      if (Math.abs(T.x1 - Sh.x0) < e || Math.abs(T.x0 - Sh.x1) < e) { const x = Math.abs(T.x1 - Sh.x0) < e ? T.x1 : T.x0; p = [x, Math.max(T.y0, Sh.y0)]; q = [x, Math.min(T.y1, Sh.y1)]; n = [x === T.x1 ? 1 : -1, 0]; }
      else { const y = Math.abs(T.y1 - Sh.y0) < e ? T.y1 : T.y0; p = [Math.max(T.x0, Sh.x0), y]; q = [Math.min(T.x1, Sh.x1), y]; n = [0, y === T.y1 ? 1 : -1]; }
      if ((cx - p[0]) * n[0] + (cy - p[1]) * n[1] <= 0 || Math.hypot(q[0] - p[0], q[1] - p[1]) < 2) continue;   // faces away from the eye
      face(p, q, n, Sh.h, T.h, T, 'side');
    }

    /* the skate hut: a little timber kiosk in the lower-left corner of the plaza, its hatch toward the ice */
    const { x0, y0, x1, y1, r } = ice, out = RK.boards.t + 1.1 * m;
    const cornerPt = (ax, ay, dx, dy, bx, by, k) => { const px = ax + dx * (r + out), py = ay + dy * (r + out); return [px + (bx - px) * k, py + (by - py) * k]; };
    const SQ = Math.SQRT1_2;
    {
      const hw = 2.8 * m, hd = 2.2 * m; let [hx, hy] = cornerPt(x0 + r, y1 - r, -SQ, SQ, B.l, B.b, .5);
      hx = Math.max(hx, B.l + hw / 2 + 1.6 * m); hy = Math.min(hy, B.b - hd / 2 - .9 * m);   // fully inside the plaza, clear of the frame edge (its walls lean outward)
      const hb = { x0: hx - hw / 2, y0: hy - hd / 2, x1: hx + hw / 2, y1: hy + hd / 2, h: 2.5 * m, seed: 7 };
      RK.hut = hb;
      for (const [p, q, n] of [[[hb.x0, hb.y0], [hb.x1, hb.y0], [0, -1]], [[hb.x1, hb.y0], [hb.x1, hb.y1], [1, 0]], [[hb.x0, hb.y1], [hb.x1, hb.y1], [0, 1]], [[hb.x0, hb.y0], [hb.x0, hb.y1], [-1, 0]]])
        if ((cx - p[0]) * n[0] + (cy - p[1]) * n[1] > 0) face(p, q, n, 0, hb.h, hb, n[1] < 0 ? 'hatch' : 'plank');
      RK.roofs.push({ x0: hb.x0 - .25 * m, y0: hb.y0 - .25 * m, x1: hb.x1 + .25 * m, y1: hb.y1 + .25 * m, z: hb.h, kind: 'hut' });
    }
    /* lamps every ~16 m around the boards (only where they stand in the plaza), festoon lights between them */
    const lampPts = rinkPts(out, 2), segL = []; let per = 0;
    for (let i = 0; i < lampPts.length; i++) { const p = lampPts[i], q = lampPts[(i + 1) % lampPts.length]; segL.push(per); per += Math.hypot(q[0] - p[0], q[1] - p[1]); }
    const nL = Math.max(8, Math.round(per / (16 * m))), hl = 4.2 * m, pad = .7 * m, hut = RK.hut;
    for (let k = 0, j = 0; k < nL; k++) {
      const s = (k + .5) / nL * per; while (j < segL.length - 1 && segL[j + 1] < s) j++;
      const [x, y] = lampPts[j], okIn = x > B.l + pad && x < B.r - pad && y > B.t + pad && y < B.b - pad;
      const nearHut = x > hut.x0 - 1.6 * m && x < hut.x1 + 1.6 * m && y > hut.y0 - 1.6 * m && y < hut.y1 + 1.6 * m;
      RK.lamps.push({ x, y, h: hl, on: okIn && !nearHut, k });
    }
    const lit = RK.lamps.filter((l) => l.on);
    for (let i = 0; i < RK.lamps.length; i++) {
      const a = RK.lamps[i], b = RK.lamps[(i + 1) % RK.lamps.length]; if (!a.on || !b.on) continue;
      const dist = Math.hypot(b.x - a.x, b.y - a.y); if (dist > 24 * m || (Math.abs(a.x - b.x) > 2 && Math.abs(a.y - b.y) > 2)) continue;   // along a side, never across a corner
      const n = Math.max(6, Math.round(dist / (.85 * m))), sag = Math.min(1.1 * m, dist * .07), z0 = hl - .35 * m, pts = [];
      for (let k = 0; k <= n; k++) { const t = k / n; pts.push([a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, z0 - sag * 4 * t * (1 - t)]); }
      RK.festoons.push(pts);
    }
    void lit;
    /* bare trees with fairy lights in the other three corners */
    const tPos = [cornerPt(x0 + r, y0 + r, -SQ, -SQ, B.l, B.t, .3), cornerPt(x1 - r, y0 + r, SQ, -SQ, B.r, B.t, .3), cornerPt(x1 - r, y1 - r, SQ, SQ, B.r, B.b, .3)];
    tPos.forEach(([x, y], i) => RK.trees.push(makeTree(x, y, tall ? .85 : 1, 300 + i * 17)));
    /* benches on the long sides where the plaza is deep enough, facing the ice */
    for (const [i, dx, dy] of [[0, -SQ, -SQ], [2, SQ, SQ]]) {
      const t = RK.trees[i], a = Math.atan2(dy, dx) + Math.PI / 2, side = 2.3 * m * (i ? -1 : 1);
      const bx = t.x + Math.cos(a) * side - dx * .5 * m, by = t.y + Math.sin(a) * side - dy * .5 * m;
      if (bx > B.l + 1.2 * m && bx < B.r - 1.2 * m && by > B.t + 1.2 * m && by < B.b - 1.2 * m && rinkD(bx, by) < -(RK.boards.t + 1.2 * m)) RK.benches.push({ x: bx, y: by, a, back: [dx, dy] });
    }
    packAtlas();
    layoutVer++;
  }

  function makeTree(x, y, sc, seed) {
    const r = mulberry(seed), m = cam.pxm * sc, segs = [], bulbs = [];
    const T0 = [x, y, 0], T1 = [x + (r() - .5) * .3 * m, y + (r() - .5) * .3 * m, 2.3 * m];
    segs.push([...T0, ...T1, .3 * m, .2 * m, 0]);
    const nb = 5 + (r() * 2 | 0);
    for (let i = 0; i < nb; i++) {
      const a = (i + r() * .6) / nb * TAU, el = .55 + r() * .55, L = (2.2 + r() * 1.3) * m;
      const b1 = [T1[0] + Math.cos(a) * Math.cos(el) * L, T1[1] + Math.sin(a) * Math.cos(el) * L, T1[2] + Math.sin(el) * L];
      segs.push([...T1, ...b1, .16 * m, .07 * m, 1]);
      for (let j = 0, nt = 2 + (r() * 2 | 0); j < nt; j++) {
        const a2 = a + (r() - .5) * 1.5, el2 = el + (r() - .35) * .7, L2 = L * (.38 + r() * .3);
        const b2 = [b1[0] + Math.cos(a2) * Math.cos(el2) * L2, b1[1] + Math.sin(a2) * Math.cos(el2) * L2, b1[2] + Math.sin(el2) * L2];
        segs.push([...b1, ...b2, .065 * m, .022 * m, 2]);
      }
    }
    for (const s of segs) {
      if (!s[8]) continue;
      const len = Math.hypot(s[3] - s[0], s[4] - s[1], s[5] - s[2]), n = Math.max(1, Math.round(len / (.34 * m)));
      for (let k = 1; k <= n; k++) { const t = (k - r() * .5) / n; bulbs.push([s[0] + (s[3] - s[0]) * t + (r() - .5) * .12 * m, s[1] + (s[4] - s[1]) * t + (r() - .5) * .12 * m, s[2] + (s[5] - s[2]) * t]); }
    }
    segs.sort((a, b) => (a[2] + a[5]) - (b[2] + b[5]));   // lower first: higher limbs paint over (they're nearer the eye)
    return { x, y, segs, bulbs };
  }

  /* ---- the facade atlas: one canvas, every visible wall painted once, shared with outside.js as a texture ---- */
  function packAtlas() {
    const ts = 1, AW = 2048, list = [...RK.faces];
    const roofs = RK.roofs.map((rf) => ({ roof: rf, w: (rf.x1 - rf.x0), h: (rf.y1 - rf.y0) }));
    const items = [...list.map((f) => ({ f, w: f.L, h: f.z1 - f.z0 })), ...roofs].sort((a, b) => b.h - a.h);
    let x = 0, y = 0, rowH = 0;
    for (const it of items) {
      const w = Math.ceil(it.w * ts) + 4, h = Math.ceil(it.h * ts) + 4;
      if (x + w > AW) { x = 0; y += rowH; rowH = 0; }
      it.tex = { x: x + 2, y: y + 2, w: it.w * ts, h: it.h * ts }; x += w; rowH = Math.max(rowH, h);
      (it.f || it.roof).tex = it.tex;
    }
    const atlas = mk(AW, Math.max(4, y + rowH)), g = atlas.getContext('2d');
    RK.atlas = atlas; RK.ts = ts; RK.shops = [];
    for (const f of list) { g.save(); g.translate(f.tex.x, f.tex.y); g.scale(ts, ts); paintFace(g, f); g.restore(); }
    for (const it of roofs) { g.save(); g.translate(it.tex.x, it.tex.y); g.scale(ts, ts); paintRoof(g, it.roof, it.w, it.h); g.restore(); }
  }
  /** one wall in local px: u → along the face (A → B), y → down from its top (z1) to its foot (z0) */
  function paintFace(g, f) {
    const { L, z0, z1, b, kind, n } = f, Hh = z1 - z0, m = cam.pxm, r = mulberry(b.seed * 7 + Math.round(f.A[0] + f.A[1]));
    const zy = (z) => z1 - z, moon = Math.max(0, n[0] * MOON_S[0] + n[1] * MOON_S[1]);
    g.lineCap = 'butt';
    if (kind === 'hatch' || kind === 'plank') {   // the skate hut: warm timber, a lit serving hatch toward the ice
      const wood = mix(C.sepia, C.ember, .25);
      let gr = g.createLinearGradient(0, 0, 0, Hh); gr.addColorStop(0, css(mix(wood, C.sepiadeep, .55))); gr.addColorStop(1, css(mix(wood, C.sepiadeep, .2))); g.fillStyle = gr; g.fillRect(0, 0, L, Hh);
      g.strokeStyle = css(C.sepiadeep, .5); g.lineWidth = Math.max(.6, .04 * m);
      for (let y = .22 * m; y < Hh; y += .22 * m) { g.beginPath(); g.moveTo(0, y); g.lineTo(L, y); g.stroke(); }
      if (kind === 'hatch') {
        const hx = L * .18, hw = L * .64, hy = zy(2.0 * m), hh = .95 * m;
        gr = g.createLinearGradient(0, hy, 0, hy + hh); gr.addColorStop(0, css(C.cream)); gr.addColorStop(.6, css(C.lantern)); gr.addColorStop(1, css(C.ember));
        g.fillStyle = gr; g.fillRect(hx, hy, hw, hh);
        g.fillStyle = css(C.sepiadeep, .55); for (let i = 0; i < 4; i++) g.fillRect(hx + hw * (.12 + i * .22), hy + hh * .55, hw * .09, hh * .45);   // skates hanging in the hatch
        g.fillStyle = css(mix(wood, C.cream, .3)); g.fillRect(hx - .1 * m, hy + hh, hw + .2 * m, .12 * m);   // counter
        g.fillStyle = css(C.ember, .9); g.fillRect(hx - .15 * m, hy - .32 * m, hw + .3 * m, .26 * m);    // awning
        g.fillStyle = css(C.cream, .85); for (let x = hx - .15 * m; x < hx + hw + .15 * m; x += .5 * m) g.fillRect(x, hy - .32 * m, .25 * m, .26 * m);
      }
      return;
    }
    // wall: the building's tint, warmer at the foot (lamp + shop light from the plaza), cool where the moon reaches
    const wall = b.wall;
    let gr = g.createLinearGradient(0, 0, 0, Hh);
    gr.addColorStop(0, css(mix(wall, C.night0, .45))); gr.addColorStop(1, css(mix(wall, C.night0, .12)));
    g.fillStyle = gr; g.fillRect(0, 0, L, Hh);
    if (moon > .05) { g.fillStyle = css(C.frost, .07 * moon); g.fillRect(0, 0, L, Hh); }
    const footZ = Math.min(z1, 6 * m);
    if (z0 < footZ) { gr = g.createLinearGradient(0, zy(0), 0, zy(footZ)); gr.addColorStop(0, css(C.lantern, .2)); gr.addColorStop(1, css(C.lantern, 0)); g.fillStyle = gr; g.fillRect(0, zy(footZ), L, footZ - z0 + 1); }
    for (let i = 0; i < 26 * L * Hh / 40000; i++) { g.fillStyle = css(r() < .5 ? C.cream : C.night0, .025); g.fillRect(r() * L, r() * Hh, 2 + r() * 10, 1 + r() * 3); }   // weathering
    const G0 = 4.3 * m, ST = 3.2 * m, top = b.h;
    // cornices at each floor + a snowy parapet
    for (let z = G0; z < top - .5 * m; z += ST) if (z > z0) { g.fillStyle = css(C.cream, .1); g.fillRect(0, zy(z) - .1 * m, L, .12 * m); g.fillStyle = css(C.night0, .25); g.fillRect(0, zy(z) + .02 * m, L, .1 * m); }
    if (z1 >= top - 1) { g.fillStyle = css(mix(wall, C.cream, .12)); g.fillRect(0, 0, L, .55 * m); g.fillStyle = css(C.frost, .55); g.fillRect(0, 0, L, Math.max(1.2, .1 * m)); }
    if (kind === 'front') { g.fillStyle = css(mix(wall, C.cream, .16)); g.fillRect(0, 0, .35 * m, Hh); g.fillRect(L - .35 * m, 0, .35 * m, Hh); g.fillStyle = css(C.night0, .35); g.fillRect(L - .06 * m, 0, .06 * m, Hh); }
    // windows: bays ~2.7 m, rows per storey (in global height so neighbours line up)
    const bays = Math.max(1, Math.round(L / (2.7 * m))), bw = L / bays;
    const win = (x, y, w, h, lit, warmth) => {
      if (lit) {
        const hs = Math.max(w, h) * 1.7; const rg = g.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, hs);
        rg.addColorStop(0, css(C.lantern, .09)); rg.addColorStop(1, css(C.lantern, 0)); g.fillStyle = rg; g.fillRect(x + w / 2 - hs, y + h / 2 - hs, hs * 2, hs * 2);
        const lg = g.createLinearGradient(0, y, 0, y + h), dim = .55 + warmth * .45;
        lg.addColorStop(0, css(mix(C.cream, C.lantern, .4), dim)); lg.addColorStop(.6, css(mix(C.lantern, C.ember, .35 + warmth * .3), dim)); lg.addColorStop(1, css(mix(C.ember, C.sepiadeep, .3), dim));
        g.fillStyle = css(C.night0); g.fillRect(x, y, w, h); g.fillStyle = lg; g.fillRect(x, y, w, h);
        if (r() < .6) { g.fillStyle = css(C.cream, .32); g.fillRect(x, y, w * .2, h); g.fillRect(x + w * .8, y, w * .2, h); }   // curtains
        if (r() < .12) { g.fillStyle = css(C.sepiadeep, .6); g.beginPath(); g.arc(x + w * .5, y + h * .45, Math.min(w, h) * .12, 0, TAU); g.fill(); }   // a paper star in the window
      } else {
        const lg = g.createLinearGradient(0, y, 0, y + h); lg.addColorStop(0, css(mix(C.night2, C.dusk, .3))); lg.addColorStop(1, css(C.night0)); g.fillStyle = lg; g.fillRect(x, y, w, h);
        g.fillStyle = css(C.frost, .08); g.fillRect(x + w * .15, y + h * .1, w * .18, h * .8);
      }
      g.strokeStyle = css(mix(wall, C.night0, .3), .9); g.lineWidth = Math.max(.6, .07 * m); g.strokeRect(x, y, w, h);
      g.fillStyle = css(C.frost, .32); g.fillRect(x - .08 * m, y + h, w + .16 * m, Math.max(1, .07 * m));   // snow on the sill
    };
    const litP = [.08, .3, .45][(r() * 3) | 0];   // some buildings asleep, some busy
    gr = g.createLinearGradient(0, 0, 0, Hh); gr.addColorStop(0, css(C.night0, .3)); gr.addColorStop(Math.min(1, 6 * m / Hh), css(C.night0, 0)); g.fillStyle = gr; g.fillRect(0, 0, L, Hh);   // upper storeys sink into the night
    for (let z = G0, k = 0; z < top - 1.2 * m; z += ST, k++) {
      const wy0 = z + .85 * m, wy1 = z + 2.45 * m; if (wy1 < z0 + .2 * m) continue;
      for (let i = 0; i < bays; i++) {
        const w = Math.min(1.25 * m, bw * .5), x = i * bw + (bw - w) / 2;
        if (kind === 'side' && r() < .45) continue;
        win(x, zy(wy1), w, wy1 - wy0, r() < litP, r());
      }
    }
    if (kind === 'front' && z0 < 1) {   // the ground floor: shopfronts, most of them lit and spilling onto the snow
      g.fillStyle = css(C.night0, .5); g.fillRect(0, zy(.45 * m), L, .45 * m);
      const shop = r() < .72, nb = Math.max(1, Math.round(L / (3.1 * m))), sw = L / nb, door = (r() * nb) | 0;
      const awning = shop && r() < .4, aw = [mix(C.ember, C.sepiadeep, .45), mix(C.dusk, C.night0, .2), mix(C.sepia, C.sepiadeep, .4)][(r() * 3) | 0];
      for (let i = 0; i < nb; i++) {
        const isDoor = i === door && nb > 1, w = isDoor ? Math.min(1.3 * m, sw * .45) : sw - .5 * m, x = i * sw + (sw - w) / 2;
        const y0 = zy(isDoor ? 2.5 * m : 3.0 * m), y1 = zy(.5 * m), lit = shop && r() < .6;
        win(x, y0, w, y1 - y0, lit, .3 + r() * .4);
        if (lit && !isDoor) {
          g.fillStyle = css(C.sepiadeep, .35); for (let k = 0; k < 3; k++) { const px = x + w * (.15 + r() * .7), ph = (.3 + r() * .5) * m; g.fillRect(px, y1 - ph, (.25 + r() * .35) * m, ph); }   // things on display
          g.strokeStyle = css(C.sepiadeep, .5); g.lineWidth = Math.max(.6, .05 * m); g.beginPath(); g.moveTo(x + w / 2, y0); g.lineTo(x + w / 2, y1); g.stroke();
          RK.shops.push({ f, u0: x, u1: x + w });
        }
      }
      if (awning) {   // a striped awning over the shop, snow along its top edge
        const ay = zy(3.55 * m), ah = .5 * m;
        g.fillStyle = css(aw); g.fillRect(0, ay, L, ah);
        for (let x = .15 * m, k = 0; x < L; x += .7 * m, k++) { g.fillStyle = css(mix(aw, C.cream, .18)); g.fillRect(x, ay, .35 * m, ah); }
        g.fillStyle = css(C.frost, .45); g.fillRect(0, ay, L, Math.max(1, .08 * m));
      } else { g.fillStyle = css(mix(wall, C.night0, .3)); g.fillRect(0, zy(3.9 * m), L, .55 * m); }
      if (r() < .3) for (let x = .3 * m; x < L; x += .55 * m) { const y = zy(3.25 * m) + Math.sin(x / L * Math.PI * 3) * .12 * m; g.fillStyle = css(C.starlight, .95); g.beginPath(); g.arc(x, y, Math.max(.7, .05 * m), 0, TAU); g.fill(); }   // fairy string
    }
  }
  function paintRoof(g, rf, w, h) {   // the hut's roof: snow, a ridge, warm bulbs along the eaves
    const m = cam.pxm;
    g.fillStyle = css(mix(C.sepiadeep, C.ember, .12)); g.fillRect(0, 0, w, h);
    g.strokeStyle = css(C.night0, .35); g.lineWidth = Math.max(.5, .04 * m); for (let y = .2 * m; y < h; y += .25 * m) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    let gr = g.createLinearGradient(0, 0, 0, h);   // an even blanket of snow: the moon-side slope a touch brighter
    gr.addColorStop(0, css(mix(C.frost, C.night2, .5), .9)); gr.addColorStop(.48, css(mix(C.frost, C.night2, .56), .9)); gr.addColorStop(.52, css(mix(C.frost, C.night1, .7), .9)); gr.addColorStop(1, css(mix(C.frost, C.night1, .74), .9));
    g.fillStyle = gr; g.fillRect(.08 * m, .08 * m, w - .16 * m, h - .16 * m);
    g.strokeStyle = css(C.starlight, .6); g.lineWidth = Math.max(.8, .06 * m); g.beginPath(); g.moveTo(.1 * m, h / 2); g.lineTo(w - .1 * m, h / 2); g.stroke();
    g.fillStyle = css(C.starlight, 1);
    for (let x = .2 * m; x < w; x += .45 * m) for (const y of [.12 * m, h - .12 * m]) { g.beginPath(); g.arc(x, y, Math.max(.8, .06 * m), 0, TAU); g.fill(); }
  }

  /** a wall drawn with the camera's perspective, in thin horizontal strips (each an affine map of the atlas) */
  function drawFace(g, f, dk, mirror = false) {
    const { A, B, z0, z1, tex, L } = f, ts = RK.ts, n = mirror ? 10 : 20, s = mirror ? -1 : 1;
    for (let i = 0; i < n; i++) {
      const za = z0 + (z1 - z0) * i / n, zb = z0 + (z1 - z0) * (i + 1) / n;
      const a1 = P(A[0], A[1], s * zb), b1 = P(B[0], B[1], s * zb), a0 = P(A[0], A[1], s * za);
      const ty = tex.y + (z1 - zb) * ts, rows = (zb - za) * ts, Lt = L * ts;
      const ux = (b1[0] - a1[0]) / Lt, uy = (b1[1] - a1[1]) / Lt, vx = (a0[0] - a1[0]) / rows, vy = (a0[1] - a1[1]) / rows;
      g.setTransform(dk * ux, dk * uy, dk * vx, dk * vy, dk * (a1[0] - ux * tex.x - vx * ty), dk * (a1[1] - uy * tex.x - vy * ty));
      g.drawImage(RK.atlas, tex.x, ty, Lt, Math.min(rows + .9, tex.y + tex.h - ty), tex.x, ty, Lt, Math.min(rows + .9, tex.y + tex.h - ty));
    }
    g.setTransform(dk, 0, 0, dk, 0, 0);
  }
  function drawRoof(g, rf, dk) {
    const [ax, ay] = P(rf.x0, rf.y0, rf.z), [bx, by] = P(rf.x1, rf.y1, rf.z), t = rf.tex;
    g.setTransform(dk * (bx - ax) / t.w, 0, 0, dk * (by - ay) / t.h, dk * (ax - t.x * (bx - ax) / t.w), dk * (ay - t.y * (by - ay) / t.h));
    g.drawImage(RK.atlas, t.x, t.y, t.w, t.h, t.x, t.y, t.w, t.h);
    g.setTransform(dk, 0, 0, dk, 0, 0);
  }
  /** a tapered stick between two 3D points (widths in px at ground scale) */
  function stick(g, x0, y0, z0, x1, y1, z1, w0, w1) {
    const [ax, ay] = P(x0, y0, z0), [bx, by] = P(x1, y1, z1), fa = cam.h / (cam.h - z0), fb = cam.h / (cam.h - z1);
    let nx = by - ay, ny = -(bx - ax); const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
    const ha = w0 * fa / 2, hb = w1 * fb / 2;
    g.beginPath(); g.moveTo(ax + nx * ha, ay + ny * ha); g.lineTo(bx + nx * hb, by + ny * hb); g.lineTo(bx - nx * hb, by - ny * hb); g.lineTo(ax - nx * ha, ay - ny * ha); g.closePath(); g.fill();
  }
  const BOARD = () => ({ lit: mix(C.cream, C.sepia, .35), dark: mix(C.sepia, C.sepiadeep, .55), kick: mix(C.sepiadeep, C.night0, .3), cap: mix(C.sepia, C.ember, .3) });

  /** the plaza: everything flat outside the ice (shared by the landing and the 3D courtyard), painted into the ice layer */
  function paintPlaza(g, d) {
    const m = cam.pxm, { B, ice } = RK, r = mulberry(55), W = S.W, H = S.H, iceOut = rinkPts(0, 4);
    g.save();
    g.beginPath(); g.rect(-2, -2, W + 4, H + 4); iceOut.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.clip('evenodd');
    // snow on old paving: cool, dim; brighter in the open middle of each plaza strip
    g.fillStyle = css(mix(mix(C.night1, C.sepiadeep, .35), C.frost, .15)); g.fillRect(0, 0, W, H);
    let gr = g.createRadialGradient(W * .3, H * .2, 0, W * .3, H * .2, Math.max(W, H) * .9); gr.addColorStop(0, css(C.frost, .08)); gr.addColorStop(1, css(C.night0, .1)); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.globalAlpha = .9; g.fillStyle = g.createPattern(NOISE, 'repeat'); g.fillRect(0, 0, W, H); g.globalAlpha = 1;
    g.strokeStyle = css(C.night0, .09); g.lineWidth = .7;   // big stone slabs under the snow
    const slab = 2.4 * m, ox = W / 2 % slab, oy = H / 2 % slab;
    g.beginPath(); for (let x = ox; x < W; x += slab) { g.moveTo(x, 0); g.lineTo(x, H); } for (let y = oy; y < H; y += slab) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke();
    for (let i = 0; i < W * H / 9000; i++) {   // drifts and footprints of snow
      const x = r() * W, y = r() * H, rad = (.4 + r() * 1.6) * m; gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, css(C.frost, .07 + r() * .07)); gr.addColorStop(1, css(C.frost, 0)); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // snow banked against the boards (a soft bright rim just outside them)
    g.strokeStyle = css(C.frost, .16); g.lineWidth = .9 * m; g.lineJoin = 'round'; g.beginPath(); rinkPts(RK.boards.t + .35 * m, 6).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke();
    // the feet of the buildings: contact shadow, snow along the walls
    { const { B: Bd } = RK, w = 1.4 * m;   // one soft contact shadow along all four building lines
      for (const [x0, y0, x1, y1] of [[0, Bd.t, 0, Bd.t + w], [0, Bd.b, 0, Bd.b - w], [Bd.l, 0, Bd.l + w, 0], [Bd.r, 0, Bd.r - w, 0]]) {
        gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, css(C.night0, .5)); gr.addColorStop(1, css(C.night0, 0)); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      } }
    // warm light: lamp pools and the shop windows' spill (additive on the snow)
    g.globalCompositeOperation = 'lighter';
    for (const l of RK.lamps) {
      if (!l.on) continue; const rad = 6.5 * m; gr = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, rad);
      gr.addColorStop(0, css(C.lantern, .34)); gr.addColorStop(.35, css(C.lantern, .14)); gr.addColorStop(1, css(C.ember, 0)); g.fillStyle = gr; g.fillRect(l.x - rad, l.y - rad, rad * 2, rad * 2);
    }
    for (const s of RK.shops) {
      const { A, B: Bq, n, L } = s.f, ux = (Bq[0] - A[0]) / L, uy = (Bq[1] - A[1]) / L, x0 = A[0] + ux * s.u0, y0 = A[1] + uy * s.u0, x1 = A[0] + ux * s.u1, y1 = A[1] + uy * s.u1, w = 3.2 * m, sp = .5 * m;
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, half = Math.hypot(x1 - x0, y1 - y0) / 2 + sp;
      g.save(); g.translate(mx, my); g.rotate(Math.atan2(uy, ux)); g.scale(1, w / half);   // a soft oval of light on the snow in front of the window
      gr = g.createRadialGradient(0, 0, 0, 0, 0, half); gr.addColorStop(0, css(C.lantern, .2)); gr.addColorStop(1, css(C.ember, 0)); g.fillStyle = gr; g.fillRect(-half, -half, half * 2, half * 2); g.restore();
    }
    { const h = RK.hut, hx = (h.x0 + h.x1) / 2, hy = h.y0, rad = 3 * m; gr = g.createRadialGradient(hx, hy, 0, hx, hy, rad); gr.addColorStop(0, css(C.lantern, .4)); gr.addColorStop(1, css(C.ember, 0)); g.fillStyle = gr; g.fillRect(hx - rad, hy - rad, rad * 2, rad * 2); }
    g.globalCompositeOperation = 'source-over';
    // benches (low enough to live in the ground layer, drawn as the eye sees them): snow-capped slats + a shadow
    for (const b of RK.benches) {   // local frame: u along the seat, v toward its back
      const ux = Math.cos(b.a), uy = Math.sin(b.a), vx = b.back[0], vy = b.back[1], L = 1.8 * m, w = .5 * m;
      const quad = (u0, v0, u1, v1, z) => { g.beginPath(); [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].forEach(([u, v], i) => { const [x, y] = P(b.x + ux * u + vx * v, b.y + uy * u + vy * v, z); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); };
      g.fillStyle = css(C.night0, .4); quad(-L / 2 - .1 * m, -w / 2 - .1 * m, L / 2 + .3 * m, w / 2 + .4 * m, 0); g.fill();
      g.fillStyle = css(mix(C.sepiadeep, C.ember, .22)); quad(-L / 2, -w / 2, L / 2, w / 2, .45 * m); g.fill();
      g.strokeStyle = css(C.night0, .55); g.lineWidth = .6; for (const v of [-w / 6, w / 6]) { g.beginPath(); const [a1, a2] = P(b.x - ux * L / 2 + vx * v, b.y - uy * L / 2 + vy * v, .45 * m), [b1, b2] = P(b.x + ux * L / 2 + vx * v, b.y + uy * L / 2 + vy * v, .45 * m); g.moveTo(a1, a2); g.lineTo(b1, b2); g.stroke(); }
      g.fillStyle = css(mix(C.sepiadeep, C.ember, .12)); quad(-L / 2, w / 2, L / 2, w / 2 + .12 * m, .85 * m); g.fill();
      g.fillStyle = css(C.frost, .5); quad(-L * .3, -w * .3, L * (.05 + r() * .3), w * .25, .46 * m); g.fill();   // snow on the seat
    }
    // tree and lamp feet
    g.fillStyle = css(C.night0, .4);
    for (const t of RK.trees) { g.beginPath(); g.ellipse(t.x, t.y, .5 * m, .4 * m, 0, 0, TAU); g.fill(); }
    for (const l of RK.lamps) if (l.on) { g.beginPath(); g.ellipse(l.x, l.y, .22 * m, .18 * m, 0, 0, TAU); g.fill(); }
    g.restore();
    // on the ice: the boards' contact shadow, so the water meets them instead of stopping at a line
    g.save(); g.beginPath(); iceOut.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.clip();
    g.strokeStyle = css(C.night0, .3); g.lineWidth = 1.2 * m; g.stroke(); g.lineWidth = .45 * m; g.strokeStyle = css(C.night0, .35); g.stroke();
    g.restore();
    void d; void ice; void B;
  }

  /** the tall layer (landing only): boards, buildings, the hut, lamp posts, trees, festoon wires + their steady glows */
  function buildTall(dk) {
    const W = S.W, H = S.H, m = cam.pxm, L = mk(W * dk, H * dk), g = L.getContext('2d'); g.setTransform(dk, 0, 0, dk, 0, 0);
    g.lineCap = g.lineJoin = 'round';
    const bc = BOARD(), pts = rinkPts(0, 5), outer = rinkPts(RK.boards.t, 5), hb = RK.boards.h;
    // boards: the inner face as one ring (no seams), lit where it faces the moon; a dark kick plate; the cap rail
    let gr = g.createLinearGradient(0, RK.ice.y0, 0, RK.ice.y1); gr.addColorStop(0, css(bc.dark)); gr.addColorStop(.55, css(mix(bc.dark, bc.lit, .55))); gr.addColorStop(1, css(bc.lit));
    g.save(); g.beginPath(); rrPath(g, pts, hb); rrPath(g, pts, 0); g.fillStyle = gr; g.fill('evenodd');
    g.beginPath(); rrPath(g, pts, .26 * m); rrPath(g, pts, 0); g.fillStyle = css(bc.kick, .85); g.fill('evenodd');
    g.beginPath(); rrPath(g, outer, hb); rrPath(g, pts, hb); g.fillStyle = css(bc.cap); g.fill('evenodd');
    g.beginPath(); rrPath(g, pts, hb); g.strokeStyle = css(C.starlight, .55); g.lineWidth = .9; g.stroke();
    g.beginPath(); rrPath(g, pts, 0); g.strokeStyle = css(C.night0, .45); g.lineWidth = .8; g.stroke();
    g.restore();
    // buildings + hut, low to high (taller walls are nearer the eye where they overlap)
    const groups = new Map();
    for (const f of RK.faces) { if (!groups.has(f.b)) groups.set(f.b, []); groups.get(f.b).push(f); }
    const blds = [...RK.buildings, RK.hut].sort((a, b) => a.h - b.h);
    for (const b of blds) {
      for (const f of groups.get(b) || []) drawFace(g, f, dk);
      if (b === RK.hut) { drawRoof(g, RK.roofs[0], dk); continue; }
      const c = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => P(x, y, b.h));
      g.beginPath(); c.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
      g.fillStyle = css(mix(C.night2, C.frost, .26)); g.fill(); g.strokeStyle = css(C.frost, .35); g.lineWidth = 1; g.stroke();
    }
    // lamp posts
    for (const l of RK.lamps) {
      if (!l.on) continue;
      g.fillStyle = css(mix(C.sepiadeep, C.night0, .4)); stick(g, l.x, l.y, 0, l.x, l.y, l.h - .2 * m, .16 * m, .1 * m);
      g.fillStyle = css(C.lantern, .25); stick(g, l.x - .03 * m, l.y - .03 * m, 1, l.x - .03 * m, l.y - .03 * m, l.h - .3 * m, .05 * m, .03 * m);
    }
    // trees: dark limbs with a frosted moon side
    for (const t of RK.trees) for (const s of t.segs) {
      g.fillStyle = css(mix(C.sepiadeep, C.night0, .5)); stick(g, s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7]);
      g.fillStyle = css(mix(C.frost, C.lantern, .4), .1); stick(g, s[0] + MOON_S[0] * s[6] * .3, s[1] + MOON_S[1] * s[6] * .3, s[2], s[3] + MOON_S[0] * s[7] * .3, s[4] + MOON_S[1] * s[7] * .3, s[5], s[6] * .3, s[7] * .3);
    }
    // festoon wires
    g.strokeStyle = css(C.night0, .55); g.lineWidth = .7;
    for (const f of RK.festoons) { g.beginPath(); f.forEach(([x, y, z], i) => { const [a, b] = P(x, y, z); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.stroke(); }
    // steady light: lamp heads, festoon bulbs, fairy lights (a dim base; a few twinkle on top each frame)
    g.globalCompositeOperation = 'lighter';
    const dot = (x, y, z, size, a, img = SP.dot) => { const [px, py] = P(x, y, z), s = size * cam.h / (cam.h - z); g.globalAlpha = a; g.drawImage(img, px - s / 2, py - s / 2, s, s); };
    for (const l of RK.lamps) if (l.on) { dot(l.x, l.y, l.h, 5.5 * m, .55, SP.halo); dot(l.x, l.y, l.h, 1.3 * m, .95); dot(l.x, l.y, l.h, .55 * m, 1); }
    for (const f of RK.festoons) for (let i = 1; i < f.length - 1; i++) { const [x, y, z] = f[i]; dot(x, y, z, .9 * m, .3, SP.halo); dot(x, y, z, .4 * m, .9, SP.bulb); }
    for (const t of RK.trees) { dot(t.x, t.y, 4.4 * m, 7 * m, .16, SP.halo); for (const [x, y, z] of t.bulbs) dot(x, y, z, .3 * m, .6, SP.bulb); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    void W; void H; void gr;
    return L;
  }
  function getTall(k) {
    const key = `${k.toFixed(3)}|${layoutVer}`;
    if (tallKey !== key) { tallL = buildTall(k); tallKey = key; }
    return tallL;
  }
  /** per frame on the landing: a handful of bulbs brighten and fade (each its own slow phase) */
  let twinkle = [];
  function buildTwinkle() {
    const r = mulberry(61), all = [];
    for (const t of RK.trees) for (const b of t.bulbs) all.push(b);
    for (const f of RK.festoons) for (let i = 1; i < f.length - 1; i++) all.push(f[i]);
    twinkle = all.filter(() => r() < .3).map((b) => ({ b, ph: r() * TAU, sp: TAU / (3 + r() * 5), s: .5 + r() * .5 }));
  }
  function drawTwinkleBulbs() {
    const m = cam.pxm;
    for (const t of twinkle) {
      const a = Math.max(0, Math.sin(T * t.sp + t.ph)); if (a < .05) continue;
      const [x, y, z] = t.b, [px, py] = P(x, y, z), f = cam.h / (cam.h - z), s = (.55 + .5 * a) * m * f * t.s;
      ctx.globalAlpha = a * .7; ctx.drawImage(SP.bulb, px - s / 2, py - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }
  /** reflections in the rink's water (painted into the reflection texture, so ripples bend them) */
  function paintReflections(g) {
    const m = cam.pxm, pts = rinkPts(0, 6);
    g.save(); g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.clip();
    {   // mirrored facades on a scratch canvas, faded by distance from the boards (3 m), then added to the water
      const sc = mk(S.rW, S.rH), sg = sc.getContext('2d'); sg.setTransform(S.rs, 0, 0, S.rs, 0, 0);
      for (const f of RK.faces) if (f.kind === 'front') drawFace(sg, f, S.rs, true);
      const id = sg.getImageData(0, 0, S.rW, S.rH), px = id.data, fall = 2.6 * m;
      for (let j = 0; j < S.rH; j++) for (let i = 0; i < S.rW; i++) { const k = (j * S.rW + i) << 2; if (!px[k + 3]) continue; const dd = rinkD(i / S.rs, j / S.rs), a = dd <= 0 ? 0 : Math.exp(-dd / fall) * .5; px[k + 3] = px[k + 3] * a; }
      sg.putImageData(id, 0, 0);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'lighter'; g.drawImage(sc, 0, 0);
      g.globalCompositeOperation = 'source-over'; g.setTransform(S.rs, 0, 0, S.rs, 0, 0);
    }
    // the boards' mirror image: a soft cream band just inside them
    g.beginPath(); rrPath(g, pts, 0); rrPath(g, pts, -RK.boards.h); g.fillStyle = css(BOARD().lit, .16); g.fill('evenodd');
    g.globalCompositeOperation = 'lighter';
    for (const l of RK.lamps) {
      if (!l.on) continue;
      let gr = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, 7 * m); gr.addColorStop(0, css(C.lantern, .16)); gr.addColorStop(1, css(C.ember, 0)); g.fillStyle = gr; g.fillRect(l.x - 7 * m, l.y - 7 * m, 14 * m, 14 * m);   // the pool it throws on the ice
      const [rx, ry] = P(l.x, l.y, -l.h), s = 2.4 * m;
      gr = g.createRadialGradient(rx, ry, 0, rx, ry, s); gr.addColorStop(0, css(C.starlight, .9)); gr.addColorStop(.25, css(C.lantern, .45)); gr.addColorStop(1, css(C.ember, 0)); g.fillStyle = gr; g.fillRect(rx - s, ry - s, s * 2, s * 2);
    }
    const bulbs = [...RK.festoons.flatMap((f) => f.slice(1, -1)), ...RK.trees.flatMap((t) => t.bulbs)];
    for (const [x, y, z] of bulbs) { const [rx, ry] = P(x, y, -z), s = .5 * m; g.globalAlpha = .55; g.drawImage(SP.dot, rx - s / 2, ry - s / 2, s, s); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.restore();
  }

  /* ---- water ---- */
  function sample(x, y) {
    let sx = (x * S.rs * .5) | 0, sy = (y * S.rs * .5) | 0;
    sx = sx < 1 ? 1 : sx > S.sW - 2 ? S.sW - 2 : sx; sy = sy < 1 ? 1 : sy > S.sH - 2 ? S.sH - 2 : sy;
    const i = sy * S.sW + sx; G.x = GX[i]; G.y = GY[i]; G.h = cur[i]; return G;
  }
  function disturb(x, y, r, a) {
    const cx = x * S.rs * .5, cy = y * S.rs * .5, w = S.sW;
    const x0 = Math.max(1, Math.floor(cx - r)), x1 = Math.min(S.sW - 2, Math.ceil(cx + r)), y0 = Math.max(1, Math.floor(cy - r)), y1 = Math.min(S.sH - 2, Math.ceil(cy + r));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const d = Math.hypot(i - cx, j - cy); if (d < r) cur[j * w + i] += a * (.5 + .5 * Math.cos(Math.PI * d / r)) * wet[j * w + i]; }
  }
  function stepWater() {
    const n = prv, c = cur, w = S.sW, h = S.sH;
    for (let y = 1; y < h - 1; y++) { let i = y * w + 1; for (let x = 1; x < w - 1; x++, i++) n[i] = ((c[i - 1] + c[i + 1] + c[i - w] + c[i + w]) * .5 - n[i]) * DAMP * wet[i]; }
    prv = c; cur = n;
  }
  function buildWet() { const cell = 1 / (S.rs * .5); for (let j = 0; j < S.sH; j++) for (let i = 0; i < S.sW; i++) wet[j * S.sW + i] = clamp(-iceD(i * cell, j * cell) / cell, 0, 1) * clamp(rinkD(i * cell, j * cell) / cell, 0, 1); }   // round 7: ripples bounce off the boards too
  function renderWater() {
    const w = S.sW, h = S.sH, rW = S.rW, rH = S.rH;
    for (let y = 1; y < h - 1; y++) { let i = y * w + 1; for (let x = 1; x < w - 1; x++, i++) { GX[i] = cur[i + 1] - cur[i - 1]; GY[i] = cur[i + w] - cur[i - w]; } }
    for (let ry = 0; ry < rH; ry++) {
      const sy = ry >> 1, fy = (ry & 1) * .5, r0 = sy * w, r1 = Math.min(sy + 1, h - 1) * w;
      for (let rx = 0; rx < rW; rx++) {
        const sx = rx >> 1, fx = (rx & 1) * .5, sx2 = sx + 1 < w ? sx + 1 : sx, j = ry * rW + rx;
        let a = GX[r0 + sx], b = GX[r0 + sx2], top = a + (b - a) * fx;
        a = GX[r1 + sx]; b = GX[r1 + sx2]; const dx = top + (a + (b - a) * fx - top) * fy;
        a = GY[r0 + sx]; b = GY[r0 + sx2]; top = a + (b - a) * fx;
        a = GY[r1 + sx]; b = GY[r1 + sx2]; const dy = top + (a + (b - a) * fx - top) * fy;
        if (dx * dx + dy * dy < 4e-6) { out32[j] = tex32[j]; continue; }
        let tx = (rx + dx * DISP) | 0, ty = (ry + dy * DISP) | 0;
        tx = tx < 0 ? 0 : tx >= rW ? rW - 1 : tx; ty = ty < 0 ? 0 : ty >= rH ? rH - 1 : ty;
        const k = (ty * rW + tx) << 2, o = j << 2, s = ((dx + dy) + (Math.abs(dx) + Math.abs(dy)) * .6) * SHADE;
        out8[o] = tex8[k] + s; out8[o + 1] = tex8[k + 1] + s * .88; out8[o + 2] = tex8[k + 2] + s * .64; out8[o + 3] = 255;
      }
    }
    bctx.putImageData(img, 0, 0);
  }
  /* what the water reflects: painted once per resize at buffer resolution (soft by design) */
  function buildTexture() {
    const c = mk(S.rW, S.rH), g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(S.rs, 0, 0, S.rs, 0, 0);
    const W = S.W, H = S.H, big = Math.max(W, H), r2 = mulberry(23);
    const moon = tall ? { x: W * .8, y: H * .3, r: Math.min(W, H) * .09 } : { x: W * .8, y: H * .25, r: Math.min(W, H) * .075 };
    let gr = g.createRadialGradient(moon.x, moon.y, 0, moon.x, moon.y, big * 1.1);
    gr.addColorStop(0, rgba(C.night2, 1)); gr.addColorStop(.25, rgba(C.night1, 1)); gr.addColorStop(.8, rgba(C.night0, 1));
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (const [x, y, rad, col, a] of [[W * .75, H * .95, big * .6, C.sepiadeep, .6], [W, H * .5, big * .4, C.dusk, .22], [moon.x, moon.y, moon.r * 9, C.cream, .07]]) {
      gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, rgba(col, a)); gr.addColorStop(1, rgba(col, 0)); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    }
    for (let k = 0, n = Math.round(W * H / 2600); k < n; k++) {
      const m = r2(), p = r2(); g.fillStyle = rgba(p < .35 ? C.cream : p < .6 ? C.starlight : C.frost, .14 + r2() * .5);
      g.beginPath(); g.arc(r2() * W, r2() * H, .9 + m * m * m * 2.2, 0, TAU); g.fill();
    }
    const { x: mx, y: my, r: mr } = moon;
    for (const [rad, a] of [[mr * 5, .1], [mr * 2.2, .18]]) { gr = g.createRadialGradient(mx, my, mr * .6, mx, my, rad); gr.addColorStop(0, rgba(C.cream, a)); gr.addColorStop(1, rgba(C.cream, 0)); g.fillStyle = gr; g.fillRect(mx - rad, my - rad, rad * 2, rad * 2); }
    g.save(); g.translate(mx, my); g.rotate(-.35); crescent(g, mr);
    gr = g.createLinearGradient(-mr, -mr, mr, mr); gr.addColorStop(0, rgba(C.starlight, 1)); gr.addColorStop(.5, rgba(C.cream, 1)); gr.addColorStop(1, rgba(C.lantern, 1));
    g.fillStyle = gr; g.fill(); g.strokeStyle = rgba(C.lantern, 1); g.lineWidth = mr * .06; g.stroke();
    g.strokeStyle = rgba(C.sepiadeep, .85); g.lineWidth = mr * .07; g.lineCap = 'round'; // the moon is asleep too
    g.beginPath(); g.arc(-mr * .74, -mr * .12, mr * .13, Math.PI * .15, Math.PI * .85); g.stroke();
    g.fillStyle = rgba(C.ember, .45); g.beginPath(); g.ellipse(-mr * .7, mr * .2, mr * .12, mr * .07, 0, 0, TAU); g.fill();
    g.restore();
    if (RK) paintReflections(g);   // round 7: lamps, festoons, boards and facades mirrored in the rink
    tex8 = g.getImageData(0, 0, S.rW, S.rH).data; tex32 = new Uint32Array(tex8.buffer);
  }

  /* ---- the ice shelf: painted once per (size, scale), cached ---- */
  function buildIce(d) {
    // round 4e/4g: a thin sheet of river ice, not a slab. Translucent smoky sepia (the water and its stars show through),
    // frosted cream toward the broken edge, trapped air bubbles, straight pressure cracks, a hairline lit lip.
    const r = mulberry(31), { x: fx, y: fy, rx, ry } = FL;
    const L = mk(S.W * d, S.H * d), g = L.getContext('2d'); g.scale(d, d);
    if (RK) paintPlaza(g, d);   // round 7: the snowy plaza around the rink shares this layer (both views)
    g.lineCap = 'round'; g.lineJoin = 'miter'; g.miterLimit = 3;
    const path = (P, ox = 0, oy = 0) => { g.beginPath(); P.forEach(([x, y], i) => (i ? g.lineTo(x + ox, y + oy) : g.moveTo(x + ox, y + oy))); g.closePath(); };
    const LX = -.6, LY = -.8;   // the moon's direction (upper-left)
    const outward = (P, i) => {
      const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % P.length], ex = x1 - x0, ey = y1 - y0, el = Math.hypot(ex, ey) || 1;
      let nx = ey / el, ny = -ex / el; if (polyD(P, (x0 + x1) / 2 + nx * 2, (y0 + y1) / 2 + ny * 2) > 0) { nx = -nx; ny = -ny; }
      return [x0, y0, x1, y1, nx, ny];
    };
    function sheet(P, { main = false } = {}) {
      const h = main ? 3 : 2, bb = P.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [1e9, 1e9, -1e9, -1e9]);
      const [x0, y0, x1, y1] = bb, w = x1 - x0, hh = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, big = Math.max(w, hh);
      // a faint dark pool under it (thin ice floats almost flush)
      // (round 7b: only OUTSIDE the edge, so the water under the ice isn't darkened and the sheet stays see-through)
      g.save(); g.beginPath(); g.rect(-50, -50, S.W + 100, S.H + 100); P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.clip('evenodd');
      path(P, 2, 4); g.shadowColor = rgba(C.night0, .6); g.shadowBlur = (main ? 18 : 8) * d; g.shadowOffsetX = 3 * d; g.shadowOffsetY = 6 * d;
      g.fillStyle = rgba(C.night0, .28); g.fill(); g.shadowColor = 'transparent'; g.shadowBlur = g.shadowOffsetX = g.shadowOffsetY = 0; g.restore();
      // the thin edge you can see below the top surface: frosted, brighter where it faces the moon
      for (let i = 0; i < P.length; i++) {
        const [ax, ay, bx, by, nx, ny] = outward(P, i); if (ny < -.15) continue;
        const lit = clamp(.45 + .5 * (nx * LX + ny * LY) + .3, 0, 1);
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(bx, by + h); g.lineTo(ax, ay + h); g.closePath();
        g.fillStyle = rgba(C.cream, (.16 + .3 * lit).toFixed(3)); g.fill();
      }
      path(P, 0, h); g.strokeStyle = rgba(C.cream, .28); g.lineWidth = .8; g.stroke();
      // the surface: warm smoky ice you can half see through (the moodboard's sepia, lit gold)
      path(P); g.save(); g.clip();
      // round 7b: clear warm ice (the water and its stars show through the middle), milky frost hugging the broken
      // edge, and the moon laid across it as a soft streak. (Was sepia-deep .66 + a uniform glow: read as card.)
      g.fillStyle = rgba(C.sepiadeep, .4); g.fillRect(x0, y0, w, hh);
      let gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, rgba(mix(C.cream, C.lantern, .3), .09)); gr.addColorStop(.6, rgba(C.sepia, .04)); gr.addColorStop(1, rgba(C.sepia, .02)); g.fillStyle = gr; g.fillRect(x0, y0, w, hh);
      {   // the moon's streak: a broad band across the sheet, perpendicular to the light, brightest a third of the way in
        const L0 = Math.hypot(LX, LY), ux = -LX / L0, uy = -LY / L0, half = big * .75;
        gr = g.createLinearGradient(cx - ux * half, cy - uy * half, cx + ux * half, cy + uy * half);
        gr.addColorStop(0, rgba(C.starlight, 0)); gr.addColorStop(.2, rgba(C.starlight, main ? .05 : .03)); gr.addColorStop(.3, rgba(C.starlight, main ? .12 : .07)); gr.addColorStop(.42, rgba(C.starlight, .03)); gr.addColorStop(.62, rgba(C.starlight, 0));
        g.fillStyle = gr; g.fillRect(x0, y0, w, hh);
      }
      gr = g.createRadialGradient(cx + w * .25, cy + hh * .3, 0, cx + w * .25, cy + hh * .3, big * .5); gr.addColorStop(0, rgba(C.lantern, .12)); gr.addColorStop(1, rgba(C.lantern, 0)); g.fillStyle = gr; g.fillRect(x0, y0, w, hh);
      // frost builds up toward the broken edge: a soft inner glow (the edge stroke's blurred shadow, clipped inside)
      // (round 7b: from the exact distance to the edge on a quarter-res grid, smoothed up: no bands, no shadow-blur limits)
      {
        const q = .25, gw = Math.ceil(w * q) + 3, gh = Math.ceil(hh * q) + 3, gc = mk(gw, gh), gx = gc.getContext('2d'), id = gx.createImageData(gw, gh), px = id.data;
        const D1 = main ? 34 : 12, D2 = main ? 9 : 4, A1 = main ? .22 : .2, A2 = main ? .52 : .4, [cr, cgr, cb] = C.cream;
        for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
          const dd = polyD(P, x0 + (i - 1) / q, y0 + (j - 1) / q); if (dd < -6) continue;
          const e = Math.max(0, dd), a = A1 * Math.exp(-e / D1) + A2 * Math.exp(-e / D2), o = (j * gw + i) * 4;
          px[o] = cr; px[o + 1] = cgr; px[o + 2] = cb; px[o + 3] = Math.min(255, a * 255);
        }
        gx.putImageData(id, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
        g.drawImage(gc, x0 - 1 / q, y0 - 1 / q, gw / q, gh / q);
      }
      g.shadowColor = 'transparent'; g.shadowBlur = 0; g.lineJoin = 'miter';
      return { clip: () => g.restore(), x0, y0, w, hh };
    }
    function rim(P, k = 1) {
      path(P); g.shadowColor = rgba(C.lantern, .6); g.shadowBlur = 9 * d * k; g.strokeStyle = rgba(C.starlight, .5); g.lineWidth = 1.4 * k; g.stroke(); g.shadowBlur = 0; g.shadowColor = 'transparent';
      for (let i = 0; i < P.length; i++) {   // the edges that face the moon catch it
        const [ax, ay, bx, by, nx, ny] = outward(P, i), f = nx * LX + ny * LY; if (f < .15) continue;
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.strokeStyle = rgba(C.starlight, (.8 * f).toFixed(3)); g.lineWidth = 1.6 * k; g.stroke();
      }
    }
    function bubbles(n, inside, scale = 1) {   // air caught in the ice: little clusters, some in short rising strings
      for (let i = 0; i < n; i++) {
        let [x, y] = inside(); const m = 1 + (r() * 3 | 0);
        for (let j = 0; j < m; j++) {
          const br = (1 + r() * (j ? 1.6 : 2.8)) * scale; if (iceD(x, y) < br + 3) break;
          g.beginPath(); g.ellipse(x, y, br, br * (.75 + r() * .25), r() * TAU, 0, TAU);
          g.fillStyle = rgba(C.cream, .06); g.fill(); g.strokeStyle = rgba(C.starlight, (.14 + r() * .18).toFixed(3)); g.lineWidth = .6; g.stroke();
          g.beginPath(); g.arc(x - br * .35, y - br * .35, br * .28, 0, TAU); g.fillStyle = rgba(C.starlight, .3); g.fill();   // its glint (moon side)
          const ja = r() * TAU, jd = br * 2 + 2 + r() * 6; x += Math.cos(ja) * jd; y += Math.sin(ja) * jd;
        }
      }
    }

    for (const c of CHIPS) { const sc = sheet(c); bubbles(3, () => { const p = c[(r() * c.length) | 0], q = c[(r() * c.length) | 0]; return [(p[0] * .3 + q[0] * .3 + c.reduce((a, v) => a + v[0], 0) / c.length * .4), (p[1] * .3 + q[1] * .3 + c.reduce((a, v) => a + v[1], 0) / c.length * .4)]; }, .7); sc.clip(); rim(c, .7); }

    const sc = sheet(POLY, { main: true });
    const area = Math.PI * rx * ry;
    for (let i = 0, n = Math.max(6, area / 24000 | 0); i < n; i++) {   // milky frost clouds frozen in
      const [x, y] = pick(r, true, -20), rad = 24 + r() * Math.min(120, ry * .6), gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, rgba(C.cream, (.05 + r() * .06).toFixed(3))); gr.addColorStop(1, rgba(C.cream, 0)); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    g.globalAlpha = .25; g.fillStyle = g.createPattern(NOISE, 'repeat'); g.fillRect(sc.x0, sc.y0, sc.w, sc.hh); g.globalAlpha = 1;   // round 7b: .7 read as paper
    g.lineWidth = .6;
    for (let i = 0, n = area / 3200 | 0; i < n; i++) {   // fine frost scratches
      const x = sc.x0 + r() * sc.w, y = sc.y0 + r() * sc.hh, a = r() * TAU, l = 3 + r() * 6; if (iceD(x, y) < 6) continue;
      g.strokeStyle = rgba(C.cream, (.05 + r() * .07).toFixed(3)); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    // cracks: three fractures running in from the broken edge, finely jagged, each with a branch. A soft white
    // fracture plane under a dark hairline and a lit hairline: they read as IN the ice, not drawn on it.
    const N = POLY.length, crackLine = (pts) => { g.beginPath(); pts.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); };
    const fracture = (x, y, ang, len, segs) => {
      const pts = [[x, y]];
      for (let j = 1; j <= segs; j++) { ang += (r() - .5) * .5; const st = len / segs; x += Math.cos(ang) * st; y += Math.sin(ang) * st; pts.push([x, y]); }
      return pts;
    };
    for (const f of [.08, .43, .71]) {
      const [ex, ey] = POLY[Math.round(N * f) % N], ang = Math.atan2(fy - ey, fx - ex) + (r() - .5) * .7, len = Math.hypot(fx - ex, fy - ey) * (.26 + r() * .14);   // stop short of the writing
      const main = fracture(ex, ey, ang, len, 12), at = main[4 + (r() * 5 | 0)], br = fracture(at[0], at[1], ang + (r() < .5 ? 1 : -1) * (.5 + r() * .5), len * (.25 + r() * .2), 6);
      for (const pts of [main, br]) {
        crackLine(pts); g.lineJoin = 'round';
        g.strokeStyle = rgba(C.cream, .07); g.lineWidth = 7; g.stroke();
        g.save(); g.translate(.8, .8); crackLine(pts); g.strokeStyle = rgba(C.night0, .28); g.lineWidth = 1.1; g.stroke(); g.restore();
        crackLine(pts); g.strokeStyle = rgba(C.starlight, .34); g.lineWidth = .8; g.stroke();
        g.lineJoin = 'miter';
      }
    }
    bubbles(Math.max(8, area / 22000 | 0), () => pick(r, true, 20));
    sc.clip();
    rim(POLY);
    return L;
  }
  function getIceL(k) { const key = k.toFixed(3); let L = iceCache.get(key); if (!L) { L = buildIce(k); iceCache.set(key, L); } return L; }

  /* ---- the room's window, reflected in the water (round 4: the way through, for ?enter=reflect) ---- */
  function buildWindow() {
    WIN = tall ? { w: S.W * .15, h: S.H * .09, cx: S.W * .8, cy: S.H * .82 } : { w: Math.max(70, S.W * .07), h: S.H * .19, cx: S.W * .88, cy: S.H * .8 };
    WIN.x = WIN.cx - WIN.w / 2; WIN.y = WIN.cy - WIN.h / 2;
    const w = WIN.w, h = WIN.h, pad = 18;
    winSpr = spr(w + pad * 2, h + pad * 2, (g) => {
      g.translate(-w / 2, -h / 2);
      // the lit glass: warm at the top, streaking + fading downward like a reflection
      const body = g.createLinearGradient(0, 0, 0, h);
      body.addColorStop(0, rgba(C.starlight, .85)); body.addColorStop(.35, rgba(C.lantern, .7)); body.addColorStop(.75, rgba(C.ember, .32)); body.addColorStop(1, rgba(C.ember, 0));
      glow(g, rgba(C.lantern, .75), 14); g.fillStyle = body; rrect(g, 0, 0, w, h, 3); g.fill(); noGlow(g);
      // curtains at the sides (cream, soft)
      for (const [x0, x1] of [[0, w * .16], [w, w * .84]]) { const cg = g.createLinearGradient(x0, 0, x1, 0); cg.addColorStop(0, rgba(C.cream, .55)); cg.addColorStop(1, rgba(C.cream, 0)); g.fillStyle = cg; g.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0), h * .8); }
      // a little lamp glow in the lower-right pane
      const lg = g.createRadialGradient(w * .72, h * .55, 0, w * .72, h * .55, w * .22); lg.addColorStop(0, rgba(C.starlight, .9)); lg.addColorStop(1, rgba(C.lantern, 0)); g.fillStyle = lg; g.fillRect(0, 0, w, h);
      // mullion + transom (mirrored: the transom sits nearer the top in the reflection)
      g.strokeStyle = rgba(C.sepiadeep, .55); g.lineWidth = Math.max(2, w * .04);
      g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h * .85); g.moveTo(0, h * .3); g.lineTo(w, h * .3); g.stroke();
      g.strokeStyle = rgba(C.cream, .7); g.lineWidth = 1.6; rrect(g, 0, 0, w, h * .85, 3); g.stroke();
    });
    WIN.pad = pad;
  }
  function drawWindowRefl() {
    // strips on integer sprite rows into a scratch canvas (no overlaps → no seams), then one alpha'd blit
    const { x, y, w, h, pad } = WIN, src = winSpr, n = 30, rowPx = Math.ceil(src.height / n), m = 8 * SS;
    if (!winBuf || winBuf.width !== src.width + m * 2 || winBuf.height !== src.height) { winBuf = mk(src.width + m * 2, src.height); }
    const wb = winBuf.getContext('2d'); wb.clearRect(0, 0, winBuf.width, winBuf.height);
    for (let i = 0; i * rowPx < src.height; i++) {   // each strip nudged by a slow travelling wave + the local water slope
      const y0 = i * rowPx, hh = Math.min(rowPx, src.height - y0), f = y0 / src.height; sample(x + w / 2, y - pad + y0 / SS);
      const dx = (Math.sin(T * 1.5 - i * .35) * (.4 + f * 2.6) + clamp(G.x * S.dc * .6, -6, 6)) * SS;
      wb.drawImage(src, 0, y0, src.width, hh, m + dx, y0, src.width, hh);
    }
    ctx.globalAlpha = .3 + winHot * .25; const hs = Math.max(w, h) * 2.4; ctx.drawImage(SP.halo, x + w / 2 - hs / 2, y + h * .35 - hs / 2, hs, hs);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = Math.min(1, .8 + winHot * .25);
    ctx.drawImage(winBuf, x - pad - 8, y - pad, w + pad * 2 + 16, h + pad * 2);
    ctx.globalCompositeOperation = 'lighter';
    // fairy lights strung across the head of the window, twinkling
    for (let i = 0; i <= 8; i++) {
      const u = i / 8, fx = x + u * w + Math.sin(T * 1.6) * 1.2, fy = y + 3 + Math.sin(Math.PI * u) * Math.min(10, h * .08);
      const tw = .55 + .45 * Math.sin(T * (1.3 + (i % 3) * .5) + i * 1.7), z = 7 + tw * 4;
      ctx.globalAlpha = .5 + tw * .5; ctx.drawImage(SP.dot, fx - z / 2, fy - z / 2, z, z);
    }
    ctx.globalAlpha = 1;
  }

  /* ---- floaters ---- */
  const FREE = [['star', 74, 0, 1], ['star', 64, 0, 0], ['star', 70, 0, 1], ['star', 60, 0, 1], ['star', 68, 0, 0], ['planet', 112, 'moon', 1], ['jar', 70, 1, 1], ['jar', 60, 2, 0], ['star', 62, 0, 1], ['star', 56, 0, 0], ['jar', 64, 1, 1]];
  function makeFloaters() {
    rnd = mulberry(9);
    const navs = DOORS.map((d) => ({ kind: d.kind, inner: d.inner, v: d.v, hot: false, door: d, nav: { s: 60 } }));
    fl = [...navs, ...FREE.map(([kind, sz0, v, mob]) => ({ kind, sz0, v, mob, hot: false, nav: null }))].map((f) => Object.assign(f, {
      x: 0, y: 0, vx: 0, vy: 0, b: 0, vb: 0, hp: 0, hv: 0, e: 0, sz: 60, r: 20, ph: rnd() * TAU, or: .8 + rnd() * .2, oph: rnd() * TAU,
      osp: (rnd() < .5 ? -1 : 1) * TAU / (120 + rnd() * 60), light: null, slot: 0, orb: 40, wakeT: 0, poke: 0, wk: rnd(), dx: 0, dy: 0, tagRot: 0,
      img: f.kind === 'planet' ? SP.planet[f.inner || f.v] : f.kind === 'jar' ? SP.jar[f.v - 1] : null }));
    // spread the free floaters evenly around the current (seeded jitter), so no corner of the pond starts empty
    const free = fl.filter((f) => !f.nav); // one direction, so they never bunch up passing each other
    free.forEach((f, i) => { f.oph = (i + (rnd() - .5) * .5) / free.length * TAU; f.osp = Math.abs(f.osp); });
  }
  // the slow current circles the floe across the WHOLE pond (or ≥ .8 keeps the free floaters' paths off the big ice)
  const orbitBox = () => (tall ? { cx: S.W * .5, cy: S.H * .5, rx: S.W * .48, ry: S.H * .43 } : { cx: S.W * .5, cy: S.H * .54, rx: S.W * .47, ry: S.H * .44 });
  function measure() {
    for (const f of fl) {
      if (f.nav) { const s = f.kind === 'star' ? (tall ? 48 : 58) : f.kind === 'jar' ? (tall ? 56 : 66) : (tall ? 64 : 78); f.nav.s = s; const p = tall ? f.door.tall : f.door.wide; f.nav.ax = p[0] * S.W; f.nav.ay = p[1] * S.H; f.sz = f.kind === 'star' ? s * 1.5 : s * 1.35; f.r = s * .5; }
      else { f.sz = f.sz0 * (tall ? .74 : 1); f.r = f.sz * (f.kind === 'planet' ? .3 : .28); }
    }
  }
  function placeFloaters() {
    const O = orbitBox();
    for (const f of fl) {
      if (f.nav) { f.x = f.nav.ax; f.y = f.nav.ay; } else { const a = f.oph + T * f.osp; f.x = O.cx + Math.cos(a) * O.rx * f.or; f.y = O.cy + Math.sin(a) * O.ry * f.or; }
      f.vx = f.vy = 0; f.light = null; f.dx = f.x; f.dy = f.y;
    }
  }
  function wakeAround(L) {
    const R0 = Math.min(S.W, S.H) * .55, dist = (f) => Math.hypot(f.x - L.x, f.y - L.y); let k = 0;
    for (const f of act.filter((f) => f.kind === 'star' && dist(f) < R0).sort((a, b) => dist(a) - dist(b))) {
      f.wakeT = T + (f.nav ? 3 : L.life - .8); f.hv -= 110;
      if (!f.nav && k < 4) { f.light = L; f.slot = k; f.orb = f.r * 1.5 + 18 + (k % 2) * 18; k++; }
    }
  }
  function updateFloaters(dt) {
    const O = orbitBox(), tags = act.filter((f) => f.nav).map((f) => [f.x + 36, f.y + f.nav.s * .5 + 20]);   // round 8: tags hang straight below
    for (const f of act) {
      let hx, hy, k, c;
      if (f.nav) { hx = f.nav.ax + Math.sin(T / 9.7 + f.ph) * 8; hy = f.nav.ay + Math.cos(T / 12.3 + f.ph * 1.3) * 6; k = 3; c = 2.4; }
      else if (f.light && T - f.light.t0 < f.light.life - .8) { const a = f.slot * 2.4 + T * .22; hx = f.light.x + Math.cos(a) * f.orb; hy = f.light.y + Math.sin(a) * f.orb * .8; k = 1.2; c = 1.7; }
      else { f.light = null; const a = f.oph + T * f.osp; hx = O.cx + Math.cos(a) * O.rx * f.or; hy = O.cy + Math.sin(a) * O.ry * f.or; k = .3; c = 1.1; }
      sample(f.x, f.y); const gh = G.h;
      let ax = (hx - f.x) * k - f.vx * c - G.x * 120, ay = (hy - f.y) * k - f.vy * c - G.y * 120;
      for (const o of act) {
        if (o === f) continue;
        // round 8: door floaters get room of their own, so nothing else crowds them and their tag clearly belongs to them
        const door = o.nav && !f.nav, dx = f.x - o.x, dy = f.y - o.y, m = f.r + o.r + (door ? 40 : 6), d2 = dx * dx + dy * dy;
        if (d2 < m * m && d2 > .01) { const d = Math.sqrt(d2), s = (1 - d / m) * (door ? 320 : 90); ax += dx / d * s; ay += dy / d * s; }
      }
      if (!f.nav) for (const [tx, ty] of tags) {
        const dx = f.x - tx, dy = (f.y - ty) * 1.6, m = f.r + 52, d = Math.hypot(dx, dy);
        if (d < m && d > .01) { const s = (1 - d / m) * 120; ax += dx / d * s; ay += dy / d * s; }
      }
      const id = iceD(f.x, f.y) + f.r + 10;
      if (id > 0) { const nx = iceD(f.x + 2, f.y) - iceD(f.x - 2, f.y), ny = iceD(f.x, f.y + 2) - iceD(f.x, f.y - 2), nl = Math.hypot(nx, ny) || 1; ax -= nx / nl * id * 5; ay -= ny / nl * id * 5; }
      const m = f.r + 6, wd = rinkD(f.x, f.y) - m;   // round 7: the boards are the walls
      if (wd < 0) { const nx = rinkD(f.x + 2, f.y) - rinkD(f.x - 2, f.y), ny = rinkD(f.x, f.y + 2) - rinkD(f.x, f.y - 2), nl = Math.hypot(nx, ny) || 1; ax -= nx / nl * wd * 6; ay -= ny / nl * wd * 6; }
      if (tall && TR && !f.nav && f.y < TR.y + TR.h + f.r) ay += (TR.y + TR.h + f.r - f.y) * 4;
      f.vx += ax * dt; f.vy += ay * dt; f.x += f.vx * dt; f.y += f.vy * dt;
      f.vb += ((gh - f.b) * 40 - f.vb * 6) * dt; f.b += f.vb * dt;
      f.hv += (-f.hp * 90 - f.hv * 9) * dt; f.hp += f.hv * dt;
      if (ptr && Math.hypot(ptr.x - f.x, ptr.y - f.y) < f.r * 1.7) f.poke = T + 1.4; // they peek at the cursor
      const want = (f.light || f.hot || T < f.wakeT || T < f.poke) ? 1 : 0; f.e += (want - f.e) * Math.min(1, dt * (want ? 6 : 1.4));
      if ((f.wk -= dt) < 0) { f.wk = .55; const sp = Math.hypot(f.vx, f.vy); if (sp > 6) disturb(f.x, f.y, 1.5, -.025 * Math.min(3, sp / 12)); }
      sample(f.x, f.y); f.dx = f.x + G.x * S.dc * .4; f.dy = f.y + G.y * S.dc * .4 + f.hp;
      if (f.nav) f.tagRot = clamp(f.vx * .2, -6, 6) + Math.sin(T * .7 + f.ph) * 2.5;
    }
  }
  function drawFloater(f) {
    sample(f.x, f.y);
    const x = f.dx, y = f.dy, s = f.sz * (1 + clamp(f.b * .05, -.06, .06) - f.hp * .004);
    const rot = Math.sin(T * .35 + f.ph) * .12 + clamp(G.x * 2, -.2, .2), hs = s * (1.5 + .5 * f.e);
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = (f.kind === 'jar' ? .5 : .26) + .34 * f.e; ctx.drawImage(SP.halo, x - hs / 2, y - hs / 2, hs, hs);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    if (f.nav) { // round 8: the tag hangs straight down from its floater on a visible string (hole = top of the string)
      const n = f.nav.s, hy = y + n * .5 + 8 + 12.5, sway = Math.sin(T * .7 + f.ph) * 2.5;
      ctx.strokeStyle = rgba(C.cream, .8); ctx.lineWidth = 1.3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y + s * .36); ctx.quadraticCurveTo(x + sway, (y + s * .36 + hy) / 2, x, hy); ctx.stroke();
    }
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    if (f.kind === 'star') { ctx.drawImage(SP.starS, -s / 2, -s / 2, s, s); if (f.e > .02) { ctx.globalAlpha = f.e; ctx.drawImage(SP.starA, -s / 2, -s / 2, s, s); } }
    else ctx.drawImage(f.img, -s / 2, -s / 2, s, s);
    ctx.restore(); ctx.globalAlpha = 1;
  }
  /** texture mode only: the luggage tags painted on the canvas (the DOM tags only exist on the landing). */
  function drawTag(f) {
    const n = f.nav.s, x = f.dx - 8.5, y = f.dy + n * .5 + 8, h = 25;   // round 8: hangs below the floater (hole on the string)
    ctx.font = '700 13px Manrope, ui-sans-serif, system-ui, sans-serif'; try { ctx.letterSpacing = '0.78px'; } catch { /* older canvas */ }
    const w = ctx.measureText(f.door.label).width + 28;
    ctx.save(); ctx.translate(x + 8.5, y + h / 2); ctx.rotate(f.tagRot * Math.PI / 180); ctx.translate(-8.5, -h / 2);
    ctx.fillStyle = 'rgba(6,10,24,.35)'; ctx.beginPath(); ctx.roundRect(1, 4, w, h, [3, 9, 9, 3]); ctx.fill();
    ctx.fillStyle = rgba(C.cream, 1); ctx.beginPath(); ctx.roundRect(0, 0, w, h, [3, 9, 9, 3]); ctx.fill();
    ctx.strokeStyle = rgba(C.lantern, .55 + f.e * .4); ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = rgba(C.night1, 1); ctx.beginPath(); ctx.arc(8.5, h / 2, 2.5, 0, TAU); ctx.fill();
    ctx.fillStyle = rgba(C.sepiadeep, 1); ctx.textBaseline = 'middle'; ctx.fillText(f.door.label, 17, h / 2 + .5);
    ctx.restore();
    try { ctx.letterSpacing = '0px'; } catch { /* ignore */ }
  }

  /* ---- mobiles: strings of tiny moons and stars, damped pendulums ---- */
  function buildStrings() {
    const defs = tall ? [[.08, .14], [.86, .1], [.95, .2]] : [[.07, .3], [.4, .1], [.7, .1], [.92, .36]], q = tall ? .82 : 1;   // round 8: .26 → .4, off the calendar door
    strings = defs.map(([fx, fh], i) => {
      const L = fh * S.H, ch = [{ t: 1, k: i % 2 ? 'cMoon' : 'cStar', sz: (i % 2 ? 30 : 26) * q }];
      if (L > 120) ch.push({ t: .58, k: i % 2 ? 'cStar' : 'cMoon', sz: 17 * q });
      if (L > 230) ch.push({ t: .3, k: 'cStar', sz: 13 * q });
      return { x: fx * S.W, L, th: 0, tv: 0, ph: i * 1.9 + .4, ch };
    });
  }
  function stringPt(s, u) {
    const a = (s.th + .045 * Math.sin(T * TAU / 8.5 + s.ph)) * (.7 + .3 * u) + .015 * Math.sin(T * 1.3 + s.ph + u * 3);
    return [s.x + Math.sin(a) * u * s.L, -6 + Math.cos(a) * u * s.L, a];
  }
  function updateMobiles(dt) {
    for (const s of strings) {
      if (ptr && ptr.y < s.L + 24) { const [x] = stringPt(s, clamp(ptr.y / s.L, 0, 1)); if (Math.abs(ptr.x - x) < 30) s.tv += clamp(pv.x, -900, 900) * .008 * dt; }
      s.tv += (-6 * s.th - 1.1 * s.tv) * dt; s.th += s.tv * dt;
    }
  }
  function drawMobiles() {
    ctx.lineWidth = 1;
    for (const s of strings) {
      ctx.strokeStyle = rgba(C.cream, .45); ctx.beginPath();
      for (let j = 0; j <= 10; j++) { const [x, y] = stringPt(s, j / 10); j ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.stroke();
      for (const c of s.ch) {
        const [x, y, a] = stringPt(s, c.t), cy = y + c.sz * .3, hs = c.sz * 2.2;
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .35; ctx.drawImage(SP.halo, x - hs / 2, cy - hs / 2, hs, hs);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
        ctx.save(); ctx.translate(x, cy); ctx.rotate(a * 1.5 + Math.sin(T * .9 + c.t * 5 + s.ph) * .14); ctx.drawImage(SP[c.k], -c.sz / 2, -c.sz / 2, c.sz, c.sz); ctx.restore();
      }
    }
  }
  function drawMobileRefl() {
    ctx.lineWidth = 1; ctx.strokeStyle = rgba(C.cream, 1);
    for (const s of strings) {
      const ym = stringPt(s, 1)[1] + 26, pts = [];
      for (let j = 0; j <= 6; j++) {
        const [x, y] = stringPt(s, .45 + .55 * j / 6), ry = ym + (ym - y) * .55; if (iceD(x, ry) > -4 || rinkD(x, ry) < 4) { pts.length = 0; break; }
        sample(x, ry); pts.push([x + G.x * S.dc + Math.sin(T * 1.9 + ry * .05) * 2.5, ry]);
      }
      if (pts.length) { ctx.globalAlpha = .16; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
      for (const c of s.ch) {
        const [x, y] = stringPt(s, c.t), ry = ym + (ym - y - c.sz * .3) * .55; if (iceD(x, ry) > -4 || rinkD(x, ry) < 4) continue;
        sample(x, ry); ctx.globalAlpha = .3; ctx.save(); ctx.translate(x + G.x * S.dc + Math.sin(T * 1.9 + ry * .05) * 2.5, ry); ctx.scale(1, -.75);
        ctx.drawImage(SP[c.k], -c.sz / 2, -c.sz / 2, c.sz, c.sz); ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ---- glitter (only from plops + skids now; the ice carving belongs to the skater) ---- */
  function burstAt(x, y, n) {
    for (let i = 0; i < n; i++) {
      const v = R(25, 70), a = Math.random() * TAU, sp = Math.random() < .12;
      glitter.push({ x: x + R(-2, 2), y: y + R(-2, 2), age: 0, life: R(1, LIFE), ph: Math.random() * TAU, vx: Math.cos(a) * v, vy: Math.sin(a) * v * .6, sz: sp ? R(8, 15) : R(2, 4.5), sp });
    }
    if (glitter.length > 520) glitter.splice(0, glitter.length - 520);
  }
  function drawGlitter() {
    for (const p of glitter) { const a = Math.min(1, 1 - p.age / p.life) * (.55 + .45 * Math.sin(p.ph + p.age * 9)); if (a <= 0) continue; ctx.globalAlpha = a; ctx.drawImage(p.sp ? SP.spark : SP.dot, p.x - p.sz / 2, p.y - p.sz / 2, p.sz, p.sz); }
    ctx.globalAlpha = 1;
  }

  /* ---- dropped stars: plop on water, skid on ice (no trail) ---- */
  function dropStar(x, y, vx = 0, vy = 0) {
    if (reduced || !S.W || rinkD(x, y) < 4) return;   // round 7: taps on the plaza don't drop stars
    if (iceD(x, y) > 0) {
      const sp = Math.hypot(vx, vy);
      if (sp < 120) { const a = Math.random() * TAU; vx = Math.cos(a) * 260; vy = Math.sin(a) * 160; } else { const k = clamp(sp, 160, 560) / sp; vx *= k; vy *= k; }
      skids.push({ x, y, vx, vy, rot: 0, rest: 0 }); burstAt(x, y, 10); return;
    }
    lights.push({ x, y, t0: T, life: 7, pl: false, rot: Math.random() * TAU }); if (lights.length > 5) lights.shift();
  }
  function updateLights(dt) {
    for (const L of lights) if (!L.pl && T - L.t0 >= .3) { L.pl = true; disturb(L.x, L.y, 2.6, -1.6); burstAt(L.x, L.y, 12); wakeAround(L); }
    lights = lights.filter((L) => T - L.t0 < L.life);
    for (let i = skids.length - 1; i >= 0; i--) {
      const k = skids[i];
      if (k.rest) { if (T - k.rest > 2.6) skids.splice(i, 1); continue; }
      const f = Math.pow(.22, dt); k.vx *= f; k.vy *= f; k.x += k.vx * dt; k.y += k.vy * dt; k.rot += Math.hypot(k.vx, k.vy) * dt * .03;
      if (rinkD(k.x, k.y) < 8) { const nx = rinkD(k.x + 2, k.y) - rinkD(k.x - 2, k.y), ny = rinkD(k.x, k.y + 2) - rinkD(k.x, k.y - 2), nl = Math.hypot(nx, ny) || 1, vn = (k.vx * nx + k.vy * ny) / nl; if (vn < 0) { k.vx -= 1.6 * vn * nx / nl; k.vy -= 1.6 * vn * ny / nl; } k.x += k.vx * dt; k.y += k.vy * dt; }   // off the boards
      if (iceD(k.x, k.y) < -6) { skids.splice(i, 1); lights.push({ x: k.x, y: k.y, t0: T - .28, life: 7, pl: false, rot: k.rot }); continue; }
      if (Math.hypot(k.vx, k.vy) < 14) { k.rest = T; burstAt(k.x, k.y, 8); }
    }
  }
  function drawLightGlows() {
    for (const L of lights) {
      const age = T - L.t0; if (age < .3) continue;
      const a = Math.min(1, (age - .3) / .3) * (age > L.life - 2 ? Math.max(0, (L.life - age) / 2) : 1);
      sample(L.x, L.y); const x = L.x + G.x * S.dc * .5, y = L.y + G.y * S.dc * .5, s = 180 * (.75 + .25 * a);
      ctx.globalAlpha = .2 * a; ctx.drawImage(SP.halo, x - s * 1.3, y - s * 1.3, s * 2.6, s * 2.6);
      ctx.globalAlpha = .75 * a; ctx.drawImage(SP.halo, x - s / 2, y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }
  function drawLightStars() {
    for (const L of lights) {
      const age = T - L.t0; let x = L.x, y = L.y, sz = 40, a;
      if (age < .3) { const k = age / .3; sz = 40 * (2.1 - 1.1 * k * k); y -= (1 - k) * (1 - k) * 50; a = k; }
      else { sample(L.x, L.y); x += G.x * S.dc * .5; y += G.y * S.dc * .5; a = age > L.life - 2 ? Math.max(0, (L.life - age) / 2) : 1; sz = 40 * (.75 + .25 * a); }
      ctx.globalCompositeOperation = a < 1 && age > .3 ? 'lighter' : 'source-over';
      ctx.globalAlpha = a; ctx.save(); ctx.translate(x, y); ctx.rotate(L.rot + Math.sin(T * .8) * .1); ctx.drawImage(SP.gold, -sz / 2, -sz / 2, sz, sz); ctx.restore();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  function drawSkids() {
    for (const k of skids) {
      const a = k.rest ? Math.max(0, 1 - (T - k.rest) / 2.6) : 1;
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .55 * a; ctx.drawImage(SP.halo, k.x - 35, k.y - 35, 70, 70);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a; ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(k.rot); ctx.drawImage(SP.gold, -18, -18, 36, 36); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /* ---- the skater's carving (ice.js), composited into the shelf ---- */
  function buildRink() {   // the skater's square canvas, centred on the floe and clipped to it
    const E = edgePts(); shelf = new Path2D(); E.forEach(([x, y], i) => (i ? shelf.lineTo(x, y) : shelf.moveTo(x, y))); shelf.closePath();
    const sz = Math.min(FL.rx, FL.ry) * 2.15; RINK = { x: FL.x - sz / 2, y: FL.y - sz / 2, s: sz };
  }
  function drawIce() {
    if (!ice$?.canvas) return;
    const r = RINK;
    ctx.save(); ctx.clip(shelf); ctx.globalAlpha = .95; ctx.drawImage(ice$.canvas, r.x, r.y, r.s, r.s); ctx.restore(); ctx.globalAlpha = 1;
    const p = ice$.pen; if (!p) return;
    const x = r.x + p.x * r.s, y = r.y + p.y * r.s, z = tall ? 20 : 26;
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .55; ctx.drawImage(SP.halo, x - z * 1.4, y - z * 1.4, z * 2.8, z * 2.8);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.save(); ctx.translate(x, y); ctx.rotate((p.angle || 0) + Math.PI / 2); ctx.drawImage(skaterSprite, -z / 2, -z / 2, z, z); ctx.restore();
  }
  /* blade snow: the skate shaves ice. Spray leaves the OUTSIDE of the curve (plus a little behind), harder on tight
     turns and fast glides. Most flakes fly and fade in ~1 s; one in four settles on the ice and melts over ~4 s. */
  function updateSnow(dt) {
    const p = ice$?.pen;
    if (p && RINK.s && dt > 0) {
      const x = RINK.x + p.x * RINK.s, y = RINK.y + p.y * RINK.s, a = p.angle || 0;
      if (pen0) {
        let da = a - pen0.a; da = Math.atan2(Math.sin(da), Math.cos(da));
        const turn = da / dt, sp = Math.hypot(x - pen0.x, y - pen0.y) / dt;
        let n = Math.min(6, (sp * .045 + Math.abs(turn) * 1.4) * dt * 3) * (sp > 8 ? 1 : 0);
        const side = turn >= 0 ? -1 : 1;   // outside of the turn
        while (n > 0 && snow.length < 220) {
          if (n < 1 && Math.random() > n) break; n -= 1;
          const d = a + side * Math.PI / 2 + (Math.random() - .5) * 1.1 + (Math.random() < .3 ? Math.PI * .75 * side : 0), v = (18 + Math.random() * 46) * (.5 + Math.min(1, Math.abs(turn) / 4 + sp / 260));
          const settle = Math.random() < .25;
          snow.push({ x: x + (Math.random() - .5) * 4, y: y + (Math.random() - .5) * 4, vx: Math.cos(d) * v, vy: Math.sin(d) * v, age: 0, life: settle ? 3.5 + Math.random() * 1.5 : .6 + Math.random() * .6, sz: 1.4 + Math.random() * 2.2, settle });
        }
      }
      pen0 = { x, y, a };
    }
    const fr = Math.pow(.02, dt);
    for (let i = snow.length - 1; i >= 0; i--) {
      const f = snow[i]; f.age += dt; f.vx *= fr; f.vy *= fr; f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.age > f.life || (!f.settle && iceD(f.x, f.y) < -2)) { snow[i] = snow[snow.length - 1]; snow.pop(); }
    }
  }
  function drawSnow() {
    if (!snow.length) return;
    ctx.save(); ctx.clip(shelf);
    for (const f of snow) {
      const u = f.age / f.life, a = f.settle ? (1 - u) * .55 : (1 - u * u) * .9, z = f.sz * (f.settle ? 1 : 1.6 - u * .6) * 2.2;
      ctx.globalAlpha = a; ctx.drawImage(SP.snow, f.x - z / 2, f.y - z / 2, z, z);
    }
    ctx.restore(); ctx.globalAlpha = 1;
  }

  /* ---- atmosphere ---- */
  function pick(r, inIce, pad) {   // on the floe: sample its bounding box; on the water: the whole pond
    for (let i = 0; i < 60; i++) {
      const x = inIce ? FL.x + (r() * 2 - 1) * FL.rx * 1.05 : r() * S.W, y = inIce ? FL.y + (r() * 2 - 1) * FL.ry * 1.05 : r() * S.H, d = iceD(x, y);
      if (inIce ? d > pad : d < -pad && rinkD(x, y) > pad) return [x, y];
    }
    return inIce ? [FL.x, FL.y] : [S.W * .5, (RK ? RK.ice.y1 : S.H) - 30];
  }
  function buildAtmos() {
    const r = mulberry(41);
    dust = Array.from({ length: tall ? 36 : 70 }, () => ({ x: r() * S.W, y: r() * S.H, vx: 2 + r() * 5, vy: -(3 + r() * 7), ph: r() * TAU, sp: TAU / (3 + r() * 5), sz: 2 + r() * 3.5, big: r() < .14 }));
    mist = Array.from({ length: tall ? 4 : 6 }, () => ({ x: r() * S.W, y: S.H * (tall ? .3 + r() * .65 : .4 + r() * .62), w: S.W * (tall ? .9 : .42) * (.8 + r() * .5), a: .06 + r() * .06, v: 3 + r() * 6 }));
    tw = Array.from({ length: tall ? 34 : 64 }, () => { const m = r(), [x, y] = pick(r, false, 10); return { x, y, s: .6 + m * m * 1.4, big: m > .86, ph: r() * TAU, sp: TAU / (6 + r() * 9) }; });
    glints = Array.from({ length: tall ? 8 : 14 }, () => { const [x, y] = pick(r, true, 14); return { x, y, s: 10 + r() * 12, ph: r() * TAU, sp: TAU / (5 + r() * 7) }; });
  }
  function drawTwinkles() {
    for (const s of tw) {
      sample(s.x, s.y); const x = s.x + G.x * S.dc, y = s.y + G.y * S.dc, p = .5 + .5 * Math.sin(T * s.sp + s.ph), a = .15 + .6 * p * p * p, z = s.s * 7;
      ctx.globalAlpha = a; ctx.drawImage(SP.dot, x - z / 2, y - z / 2, z, z);
      if (s.big) { const q = s.s * 15; ctx.globalAlpha = a * .6; ctx.drawImage(SP.spark, x - q / 2, y - q / 2, q, q); }
    }
    ctx.globalAlpha = 1;
  }
  function drawGlints() { for (const g of glints) { const a = Math.max(0, Math.sin(T * g.sp + g.ph)) ** 6; if (a < .02) continue; const z = g.s * (.6 + .4 * a); ctx.globalAlpha = a * .9; ctx.drawImage(SP.spark, g.x - z / 2, g.y - z / 2, z, z); } ctx.globalAlpha = 1; }
  function drawMist() { for (const m of mist) { ctx.globalAlpha = m.a; ctx.drawImage(SP.cloud, m.x - m.w / 2, m.y - m.w * .21, m.w, m.w * .42); } ctx.globalAlpha = 1; }
  function drawDust() {
    for (const p of dust) { const q = .5 + .5 * Math.sin(T * p.sp + p.ph), a = .12 + .7 * q * q * q, z = p.big ? p.sz * 3.4 : p.sz; ctx.globalAlpha = a; ctx.drawImage(p.big ? SP.spark : SP.dot, p.x - z / 2, p.y - z / 2, z, z); }
    ctx.globalAlpha = 1;
  }
  function drawZs() {
    for (const z of zs) {
      const age = T - z.t0, a = Math.sin(Math.PI * age / 2.6); ctx.font = `600 ${(13 + age * 3).toFixed(1)}px Caveat, cursive`;
      ctx.fillStyle = rgba(C.cream, (.75 * a).toFixed(3)); ctx.fillText('z', z.x + age * 7 + Math.sin(age * 2.4) * 3, z.y - age * 15);
    }
  }

  /* ---- frame ---- */
  function update(dt) {
    const fd = Math.pow(.05, dt); pv.x *= fd; pv.y *= fd;
    updateLights(dt);
    for (let left = dt; left > 1e-6;) { const h = Math.min(left, 1 / 30); updateFloaters(h); left -= h; }
    updateMobiles(dt); updateSnow(dt);
    winHot += ((api.reflectHot ? 1 : 0) - winHot) * Math.min(1, dt * 6);
    const fr = Math.pow(.04, dt);
    for (let i = glitter.length - 1; i >= 0; i--) { const p = glitter[i]; p.age += dt; p.vx *= fr; p.vy *= fr; p.x += p.vx * dt; p.y += p.vy * dt; if (p.age > p.life) { glitter[i] = glitter[glitter.length - 1]; glitter.pop(); } }
    for (const m of mist) { m.x += m.v * dt; if (m.x - m.w / 2 > S.W) m.x = -m.w / 2; }
    for (const p of dust) { p.x += (p.vx + Math.sin(T * .3 + p.ph) * 4) * dt; p.y += p.vy * dt; if (p.y < -8) { p.y = S.H + 8; p.x = Math.random() * S.W; } if (p.x > S.W + 8) p.x = -8; }
    if (T > plinkT) { // a dew drop now and then, so the water is never quite still
      plinkT = T + 1.3 + Math.random() * 2.4;
      for (let i = 0; i < 8; i++) { const x = Math.random() * S.W, y = Math.random() * S.H; if (iceD(x, y) < -20 && rinkD(x, y) > 20) { disturb(x, y, 1.3, -.3); break; } }
    }
    if (T > zT) {
      zT = T + 2.4 + Math.random() * 2.2; const c = act.filter((f) => f.kind === 'star' && f.e < .05);
      if (c.length && zs.length < 4) { const f = c[Math.random() * c.length | 0]; zs.push({ x: f.x + f.sz * .2, y: f.y - f.sz * .26, t0: T }); }
    }
    zs = zs.filter((z) => T - z.t0 < 2.6);
  }
  function draw() {
    if (!S.W || !iceL) return;
    ctx.setTransform(S.k, 0, 0, S.k, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.lineCap = ctx.lineJoin = 'round';
    ctx.drawImage(buf, 0, 0, S.W, S.H);
    ctx.globalCompositeOperation = 'lighter'; drawTwinkles(); drawMobileRefl();   // (round 4f: the window's reflection is gone; the office jar is the way in)
    ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(iceL, 0, 0, S.W, S.H); drawIce(); drawSnow();
    ctx.globalCompositeOperation = 'lighter'; drawGlints(); drawLightGlows();
    ctx.globalCompositeOperation = 'source-over'; for (const f of act) drawFloater(f); drawLightStars();
    if (mode === 'texture') for (const f of act) if (f.nav) drawTag(f);
    ctx.globalCompositeOperation = 'lighter'; drawGlitter();
    ctx.globalCompositeOperation = 'source-over'; drawSkids();
    if (mode === 'landing' && RK) { ctx.drawImage(getTall(S.k), 0, 0, S.W, S.H); ctx.globalCompositeOperation = 'lighter'; drawTwinkleBulbs(); ctx.globalCompositeOperation = 'source-over'; }   // round 7: in 3D these are real geometry
    drawMobiles(); drawMist();
    ctx.globalCompositeOperation = 'lighter'; drawDust();
    ctx.globalCompositeOperation = 'source-over'; drawZs();
    api.dirty = true;
  }
  function consumePointer() {
    if (ptr && lastPtr) {
      const dx = ptr.x - lastPtr.x, dy = ptr.y - lastPtr.y, d = Math.hypot(dx, dy);
      if (d > .5) { const cell = 2 / S.rs, k = Math.min(12, Math.ceil(d / (cell * 1.5))), a = .1 * Math.min(1, d / 30); for (let i = 1; i <= k; i++) disturb(lastPtr.x + dx * i / k, lastPtr.y + dy * i / k, 1.8, a / Math.sqrt(k)); }
    }
    lastPtr = ptr ? { x: ptr.x, y: ptr.y } : null;
  }

  /* reduced motion: one composed still — a star just plopped, stars awake around it, the skater's carving */
  function composeStill() {
    if (!S.W) return;
    T = 100; cur.fill(0); prv.fill(0); ptr = lastPtr = null; glitter = []; skids = []; zs = [];
    const sp = tall ? [.5, .86] : [.76, .3], L = { x: sp[0] * S.W, y: sp[1] * S.H, t0: T - 2.4, life: 7, pl: true, rot: .5 };
    lights = [L]; disturb(L.x, L.y, 2.6, -1.6); for (let i = 0; i < 44; i++) stepWater(); renderWater();
    placeFloaters();
    for (const f of fl) { f.e = 0; f.b = f.vb = f.hp = f.hv = 0; f.tagRot = 0; }
    const dist = (f) => Math.hypot(f.x - L.x, f.y - L.y);
    act.filter((f) => f.kind === 'star' && !f.nav).sort((a, b) => dist(a) - dist(b)).slice(0, 4).forEach((f, k) => {
      const a = k * 2.4 + 1; f.orb = f.r * 1.5 + 18 + (k % 2) * 18; f.x = L.x + Math.cos(a) * f.orb; f.y = L.y + Math.sin(a) * f.orb * .8; f.e = 1;
    });
    for (const f of act) { sample(f.x, f.y); f.dx = f.x + G.x * S.dc * .4; f.dy = f.y + G.y * S.dc * .4; }
    draw(); lights = [L];
  }

  /* ---- sizing ---- */
  function applyScale() {
    if (!S.W) return;
    const k = mode === 'landing' ? Math.min(2, window.devicePixelRatio || 1) : Math.min(2, texLong / Math.max(S.W, S.H));
    S.k = k;
    const cw = Math.max(1, Math.round(S.W * k)), ch = Math.max(1, Math.round(S.H * k));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    iceL = getIceL(k);
  }
  function resize(W, H) {
    W = Math.round(W); H = Math.round(H); if (!W || !H) return;
    if (W === S.W && H === S.H) { applyScale(); redraw(); return; }
    tall = isTall(W, H); S.W = W; S.H = H;
    S.rs = Math.min(.5, Math.sqrt(190000 / (W * H))); S.rW = Math.ceil(W * S.rs); S.rH = Math.ceil(H * S.rs);
    S.sW = ((S.rW - 1) >> 1) + 2; S.sH = ((S.rH - 1) >> 1) + 2; S.dc = DISP / S.rs;
    const n = S.sW * S.sH; cur = new Float32Array(n); prv = new Float32Array(n); GX = new Float32Array(n); GY = new Float32Array(n); wet = new Float32Array(n);
    buf.width = S.rW; buf.height = S.rH; img = bctx.createImageData(S.rW, S.rH); out8 = img.data; out32 = new Uint32Array(out8.buffer);
    iceCache.clear();
    layoutFloe(); layoutRink(); buildTwinkle(); buildWet(); buildTexture(); buildStrings(); buildAtmos(); buildWindow(); buildRink();
    act = fl.filter((f) => f.nav || !tall || f.mob); measure(); placeFloaters();
    glitter = []; skids = []; lights = []; plinkT = 0;
    applyScale();
    renderWater(); redraw();
    // pre-build the other mode's shelf in idle time so a mode switch (the hand-off) never stalls
    const other = mode === 'landing' ? Math.min(2, texLong / Math.max(W, H)) : Math.min(2, window.devicePixelRatio || 1);
    (window.requestIdleCallback || ((f) => setTimeout(f, 400)))(() => { if (S.W === W && S.H === H) { getIceL(other); if (mode !== 'landing') getTall(Math.min(2, window.devicePixelRatio || 1)); } });   // the hand-off never waits on a paint
  }
  function redraw() { if (reduced) composeStill(); else draw(); }

  /* ---- public ---- */
  const api = {
    canvas, dirty: true, visible: true, fullRate: false, reflectHot: false, stats,   // fullRate: set by the world while the 3D pond fills the screen (hand-off)
    get mode() { return mode; }, get tall() { return tall; }, get size() { return { W: S.W, H: S.H }; }, get scale() { return S.k; },
    get reflectRect() { return { x: WIN.x, y: WIN.y, w: WIN.w, h: WIN.h }; },
    get rink() { return { ...RINK }; },
    /** round 7: the courtyard as data for outside.js (px; z in px above the canvas; ver bumps on every relayout) */
    get layout() { return RK && { ver: layoutVer, W: S.W, H: S.H, camH: cam.h, pxm: cam.pxm, B: RK.B, ice: RK.ice, boards: RK.boards, boardCol: BOARD(), buildings: RK.buildings, faces: RK.faces, roofs: RK.roofs, hut: RK.hut, atlas: RK.atlas, ts: RK.ts, lamps: RK.lamps.filter((l) => l.on), trees: RK.trees, festoons: RK.festoons, rinkPts: (o, st) => rinkPts(o, st) }; },
    inRink: (x, y) => rinkD(x, y) > 0,
    /** door floaters: where the DOM tag should ride (logical px), its tilt in degrees, size, wake amount */
    get doors() { return act.filter((f) => f.nav).map((f) => ({ id: f.door.id, label: f.door.label, href: f.door.href, x: f.dx, y: f.dy, s: f.nav.s, rot: f.tagRot, e: f.e })); },
    step(dt, now) {
      if (!S.W) return;
      if (reduced) { // composed still; refresh the skater's carving now and then
        stillAcc += dt; if (stillAcc > 1.5 && (mode === 'landing' || api.visible)) { stillAcc = 0; draw(); }
        return;
      }
      if (mode === 'texture') { // seen from the room: only while on screen, ≤ 15 Hz (full rate while it fills the screen)
        if (!api.visible) return;
        if (!api.fullRate) { thr += dt; if (thr < 1 / 16) return; dt = Math.min(.25, thr); }
        thr = 0;
      }
      const t0 = performance.now();
      T += dt;
      acc += dt; let k = 0; while (acc >= WSTEP && k < 3) { stepWater(); acc -= WSTEP; k++; } if (k === 3) acc = 0;
      consumePointer(); update(dt); renderWater(); draw();
      stats.frames++; stats.ms += performance.now() - t0;
    },
    /** pointer in logical px: {x, y, type: 'move'|'down'|'up'|'leave'|'cancel', pointerType, timeStamp}. Returns 'star' when a tap dropped one. */
    pointer(ev) {
      if (!S.W || reduced) return null;
      const p = { x: ev.x, y: ev.y }, ts = ev.timeStamp ?? performance.now();
      if (ev.type === 'move') {
        if (ptr && lastMove) { const d = Math.max(.008, (ts - lastMove) / 1000); pv.x += ((p.x - ptr.x) / d - pv.x) * .35; pv.y += ((p.y - ptr.y) / d - pv.y) * .35; }
        lastMove = ts; ptr = p; return null;
      }
      if (ev.type === 'down') { down = { ...p, t: ts }; return null; }
      if (ev.type === 'up') {
        let r = null;
        if (down && Math.hypot(p.x - down.x, p.y - down.y) < 12 && ts - down.t < 500) { dropStar(p.x, p.y, pv.x, pv.y); r = 'star'; }
        down = null; if (ev.pointerType && ev.pointerType !== 'mouse') { ptr = lastPtr = null; lastMove = 0; pv.x = pv.y = 0; }
        return r;
      }
      ptr = lastPtr = null; lastMove = 0; pv.x = pv.y = 0; if (ev.type === 'cancel') down = null;
      return null;
    },
    resize,
    setMode(m, { long } = {}) {
      if (long) texLong = long;
      if (m !== 'landing' && m !== 'texture') return;
      const changed = m !== mode || long; mode = m;
      if (changed) { applyScale(); redraw(); }
    },
    /** the skater stays on the main floe: ice.js gets a signed distance in rink units (> 0 = on the ice) */
    setIce(i) { ice$ = i; i?.setBounds?.((u, v) => (POLY.length < 3 || !RINK.s ? 1 : polyD(POLY, RINK.x + u * RINK.s, RINK.y + v * RINK.s) / RINK.s)); },
    /** tall layouts: keep free floaters below the greeting */
    setAvoid(rect) { TR = rect; },
    setHot(i, on) { const f = act.filter((x) => x.nav)[i]; if (f) f.hot = !!on; },
    /** focus wakes a door's floater: a hop + a star dropped beside it */
    wake(i) {
      const f = act.filter((x) => x.nav)[i]; if (!f) return; f.hot = true; if (reduced) return; f.hv -= 110;
      let x = f.x - f.r * 1.7; const y = f.y + f.r * 1.1; if (iceD(x, y) > -12) x = f.x + f.r * 1.7;
      dropStar(x, y);
    },
    dropStar,
    /** a big ripple from a point (the reflect transition): real water distortion + glitter + waking stars */
    splash(x, y, s = 1) { if (reduced || !S.W) return; disturb(x, y, 3.4 * s, -2.6 * s); burstAt(x, y, 16); wakeAround({ x, y, life: 4, t0: T }); },
    isIce: (x, y) => iceD(x, y) > 0,
    dispose() { canvas.width = canvas.height = 1; iceCache.clear(); },
  };
  makeFloaters();
  return api;
}
