// Procedural canvas textures for the world (no image files). Everything is drawn once at start-up.
// Value noise (hash → bilinear → fbm) is the only maths here; grain, plaster, cork, knit and frost all lean on it.
import * as THREE from 'three';

const mk = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 4) { let s = 0, a = .5, f = 1; for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f); f *= 2; a *= .5; } return s; }
export const rand = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })();

function tex(c, { srgb = true, repeat = null, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = aniso;
  return t;
}
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/** Pixel shader on a canvas: fn(u, v) → [r,g,b] (0..255). Small sizes only — it runs on the CPU. */
function paint(w, h, fn) {
  const c = mk(w, h), g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = fn(x / w, y / h, x, y), i = (y * w + x) * 4;
    d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; d[i + 3] = p[3] ?? 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Wood grain. planks>0 → floorboards (rows of planks with tone variation). */
export function woodTexture({ light = '#b98a62', dark = '#7a5238', planks = 0, size = 512, repeat = [1, 1] } = {}) {
  const L = rgb(light), D = rgb(dark);
  const c = paint(size, size, (u, v) => {
    let plankTone = 0, seam = 1, uu = u, vv = v;
    if (planks) {
      const row = Math.floor(v * planks), off = hash(row, 3) * 2;
      const len = (u + off) * 1.5, col = Math.floor(len);
      plankTone = (hash(row, col) - .5) * .28;
      const fy = v * planks - row, fx = len - col;
      seam = (fy < .03 || fx < .006) ? .55 : 1;
      uu = len * 2.0; vv = fy * .25 + row * 7.3;
    }
    const n = fbm(uu * 3, vv * 40, 3);
    const ring = Math.sin((vv * 60 + n * 9 + fbm(uu * 1.5, vv * 6) * 6)) * .5 + .5;
    let t = Math.min(1, Math.max(0, ring * .55 + n * .45 + plankTone));
    const k = (a, b) => Math.round((a + (b - a) * t) * seam);
    return [k(L[0], D[0]), k(L[1], D[1]), k(L[2], D[2])];
  });
  return tex(c, { repeat });
}

/** Warm plaster wall — low-contrast mottling so moonlight and lamp light have something to graze. */
export function plasterTexture({ base = '#e6d3c2', size = 256, repeat = [3, 2] } = {}) {
  const B = rgb(base);
  const c = paint(size, size, (u, v) => {
    const n = fbm(u * 8, v * 8, 4) * .5 + fbm(u * 40, v * 40, 2) * .5;
    const k = .9 + n * .16;
    return [Math.min(255, B[0] * k), Math.min(255, B[1] * k), Math.min(255, B[2] * k)];
  });
  return tex(c, { repeat });
}

/** Chunky knit: rows of V stitches with soft shading. */
export function knitTexture({ base = '#d89aa3', size = 256, repeat = [3, 3] } = {}) {
  const B = rgb(base);
  const c = paint(size, size, (u, v) => {
    const cols = 8, rows = 10;
    const cx = u * cols, cy = v * rows, fx = cx - Math.floor(cx), fy = cy - Math.floor(cy);
    const side = fx < .5 ? fx * 2 : (1 - fx) * 2;              // 0 at stitch centre-line, 1 at edges
    const vshape = Math.abs(fy - side * .6 - .2);
    const s = Math.max(0, 1 - vshape * 3.2) * (0.55 + 0.45 * Math.sin(fx * Math.PI));
    const k = .78 + s * .38 + (fbm(u * 60, v * 60, 2) - .5) * .1;
    return [Math.min(255, B[0] * k), Math.min(255, B[1] * k), Math.min(255, B[2] * k)];
  });
  return tex(c, { repeat });
}

/** Fluffy rug / felt. */
export function fluffTexture({ base = '#efe2d2', size = 256, repeat = [2, 2] } = {}) {
  const B = rgb(base);
  const c = paint(size, size, (u, v) => {
    const k = .82 + fbm(u * 90, v * 90, 3) * .3;
    return [Math.min(255, B[0] * k), Math.min(255, B[1] * k), Math.min(255, B[2] * k)];
  });
  return tex(c, { repeat });
}

/** Cork board. */
export function corkTexture({ size = 256 } = {}) {
  const c = paint(size, size, (u, v) => {
    const n = fbm(u * 30, v * 30, 3), sp = hash(Math.floor(u * 180), Math.floor(v * 180));
    const k = .75 + n * .35 - (sp > .93 ? .3 : 0);
    return [196 * k, 150 * k, 104 * k];
  });
  return tex(c, { repeat: [2, 1.4] });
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
  const c = paint(size, size, (u, v) => {
    const x = u * 2 - 1, y = v * 2 - 1, r = Math.hypot(x, y);
    if (r > 1) return [0, 0, 0, 0];
    const maria = fbm(u * 5 + 3, v * 5, 4), crater = fbm(u * 22, v * 22, 2);
    const limb = Math.sqrt(1 - r * r) * .25 + .75;
    let k = (1 - Math.max(0, maria - .48) * 1.1 - Math.max(0, crater - .6) * .4) * limb;
    const a = Math.min(1, (1 - r) * 60);
    return [255 * k, 246 * k, 222 * k, 255 * a];
  });
  return tex(c);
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
  const c = paint(size, size, (u) => {
    const s = Math.cos(u * flutes * Math.PI * 2); // slope of a rippled surface
    const nx = s * .55, nz = Math.sqrt(1 - nx * nx);
    return [(nx * .5 + .5) * 255, 128, (nz * .5 + .5) * 255];
  });
  return tex(c, { srgb: false });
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
  const c = paint(size, size, (u, v) => {
    const x = u - .5, y = v - .5;
    const n = fbm(u * 18, v * 18, 3);
    const ring = Math.abs(Math.hypot(x * 1.0, y * 1.15) - .2);
    const path = Math.max(0, 1 - ring * 80) + Math.max(0, 1 - Math.abs(x + y * .3 - .05) * 120) * (Math.abs(y) > .2 ? 1 : 0);
    const k = .86 + n * .14 - Math.min(1, path) * .22;
    return [210 * k, 220 * k, 238 * k];
  });
  return tex(c);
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
  const c = paint(size, size, (u, v, x, y) => {
    const weave = ((x % 4 === 0) || (y % 4 === 0)) ? .92 : 1;
    const k = (0.9 + fbm(u * 6, v * 30, 2) * .1) * weave;
    return [255 * k, 246 * k, 236 * k];
  });
  return tex(c, { repeat: [4, 4] });
}

// ---------------------------------------------------------------- round 5: the cozy pass (rug, tulle, boucle)
/** Rug fibres for shell texturing: grey = strand height 0..1 in 2×2-texel strands, clumped into curly locks
 *  (sheepskin). Used as alphaMap on every shell layer; layer k keeps texels whose height ≥ k. No mipmaps (the
 *  strands must stay crisp, or the top shells vanish at a distance). */
export function rugFibreTexture(size = 256, repeat = [5, 4]) {
  const c = mk(size), g = c.getContext('2d'), img = g.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y += 2) for (let x = 0; x < size; x += 2) {
    const lock = fbm(x / size * 14, y / size * 14, 3);                  // locks of fibre
    const curl = .5 + .5 * Math.sin((x + y * .6) * .35 + lock * 9);     // curls inside a lock
    let hgt = Math.min(1, Math.max(0, .25 + lock * .65 + curl * .22 + (hash(x, y) - .5) * .55));
    if (hash(y, x) < .12) hgt *= .35;                                    // gaps between strands
    const v = Math.round(hgt * 255);
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = ((y + dy) * size + x + dx) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  }
  g.putImageData(img, 0, 0);
  const t = tex(c, { srgb: false, repeat, aniso: 1 });
  t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  return t;
}
/** Rug colour + alpha: a soft sheepskin outline (wobbly ellipse) in the alpha, so the pile rolls off at the edge. */
export function rugShapeTexture({ base = '#fbe7b5', size = 512 } = {}) {
  const B = rgb(base);
  const c = paint(size, size, (u, v) => {
    const x = (u - .5) * 2, y = (v - .5) * 2, a = Math.atan2(y, x);
    const edge = .86 + .05 * Math.sin(a * 5 + 1.3) + .035 * Math.sin(a * 11) + (fbm(Math.cos(a) * 3 + 5, Math.sin(a) * 3, 3) - .5) * .12;
    const r = Math.hypot(x, y) / edge;
    const alpha = Math.max(0, Math.min(1, (1.0 - r) / .16));             // 1 inside, soft fade over the rim
    const k = .9 + fbm(u * 12, v * 12, 3) * .14;
    return [Math.min(255, B[0] * k), Math.min(255, B[1] * k), Math.min(255, B[2] * k), Math.round(255 * alpha)];
  });
  const t = tex(c); return t;
}
/** Tulle (round 18e): bobbinet, a fine hexagonal net, as an alpha map. Threads are thin (about a third of the cloth),
 *  the holes are open, the hexes run a touch tall like real bobbinet, and the threads thicken a little where they
 *  cross (knots). Each thread's width wanders a bit (hash per cell, periodic, so the tile is seamless). Seen across
 *  the room the net is finer than a pixel and melts into a ~30% haze through the mipmaps: the visible character comes
 *  from the folds and the drape map (makeTulle), as with real tulle. Exact edge distance: nearest lattice point and
 *  the bisector to each neighbour (a Voronoi of the hex lattice). */
export function tulleTexture(size = 256, repeat = [30, 32]) {   // 8 × 16 cells a tile, 32 px a cell: cheap to draw, same net
  const N = 8, M = 16, SY = .95;                                        // N columns × M rows per tile (M even), row pitch
  const cell = (i, j) => hash(((i % N) + N) % N, ((j % M) + M) % M);
  const c = paint(size, size, (u, v) => {
    const x = u * N, y = v * M;
    const j0 = Math.floor(y);
    let best = Infinity, bi = 0, bj = 0, bx = 0, by = 0;
    const pts = [];
    for (let j = j0 - 1; j <= j0 + 2; j++) {
      const off = (j & 1) ? .5 : 0, i0 = Math.floor(x - off);
      for (let i = i0 - 1; i <= i0 + 2; i++) {
        const px = i + off, py = j, dx = x - px, dy = (y - py) * SY, d = dx * dx + dy * dy;
        pts.push([px, py, i, j]);
        if (d < best) { best = d; bi = i; bj = j; bx = px; by = py; }
      }
    }
    let edge = Infinity, second = Infinity;                               // distance to the nearest and next cell wall
    for (const [px, py] of pts) {
      if (px === bx && py === by) continue;
      const nx = px - bx, ny = (py - by) * SY, L = Math.hypot(nx, ny);
      const mx = (bx + px) / 2, my = (by + py) / 2;
      const dd = -((x - mx) * nx + (y - my) * SY * ny) / L;               // inside the cell: positive
      if (dd < edge) { second = edge; edge = dd; } else if (dd < second) second = dd;
    }
    const w = .075 * (.8 + .45 * cell(bi, bj));                            // thread half-width, wandering per cell
    const thread = 1 - Math.min(1, Math.max(0, (edge - w) / .035));       // soft 1-texel edge
    const knot = 1 - Math.min(1, Math.max(0, (second - w * 1.7) / .05));  // where two walls meet: a little knot
    const k = Math.min(1, Math.max(thread * (.82 + .18 * (1 - edge / Math.max(w, 1e-3))), knot * .95));
    const g = Math.round(255 * k);
    return [g, g, g, 255];
  });
  return tex(c, { srgb: false, repeat });
}
/** Tulle drape (round 18e), one per panel across its whole width and drop (not tiled): r = how dense the net looks
 *  there (.5 = as woven): long soft streaks down the length where the cloth hung folded on the bolt, and faint crushed
 *  creases; g = the doubled bits: a narrow hem at the bottom and both sides and a heading tape at the rod, each with a
 *  stitch line just inside. */
export function tulleDrapeTexture(w = 192, h = 384) {
  const c = paint(w, h, (u, v) => {
    const t = 1 - v;                                                      // canvas y runs down: t = 0 at the hem
    const streak = fbm(u * 46 + fbm(u * 6, t * 2, 2) * 1.5, t * 1.6, 3);   // long, slightly wavering vertical streaks
    const crease = Math.abs(fbm(u * 18 + 7, t * 9 + fbm(u * 9, t * 4, 2) * 2, 3) - .5) * 2;   // crushed creases
    const r = .5 + (streak - .5) * .55 + (.18 - crease) * .35;
    const band = (d, wd) => (d < wd ? 1 : 0) + Math.max(0, 1 - Math.abs(d - wd - .004) / .0025) * .6;   // hem + stitch
    const g = Math.min(1, Math.max(band(t, .028), band(u, .014), band(1 - u, .014), band(1 - t, .035)));
    return [Math.round(255 * Math.min(1, Math.max(0, r))), Math.round(255 * g), 0, 255];
  });
  const t = tex(c, { srgb: false }); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
/** Boucle: little loops as a tangent-space normal map (from a lumpy height field). */
export function boucleNormalTexture(size = 256, repeat = [3, 3]) {
  const hgt = (x, y) => { const u = x / size, v = y / size; return fbm(u * 38, v * 38, 2) * .7 + Math.abs(Math.sin(u * 140 + fbm(u * 9, v * 9) * 6) * Math.sin(v * 140)) * .4; };
  const c = paint(size, size, (u, v, x, y) => {
    const dx = hgt(x + 1, y) - hgt(x - 1, y), dy = hgt(x, y + 1) - hgt(x, y - 1);
    const n = new THREE.Vector3(-dx * 3, -dy * 3, 1).normalize();
    return [(n.x * .5 + .5) * 255, (n.y * .5 + .5) * 255, (n.z * .5 + .5) * 255];
  });
  return tex(c, { srgb: false, repeat });
}
