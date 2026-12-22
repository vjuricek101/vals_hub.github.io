// Pixel recipes for the procedural textures: pure maths (value noise → fbm), no DOM, no three.js, so the same code runs
// in the texture workers (texworker.js) and, as a fallback, on the main thread (textures.js). Each recipe returns
// { w, h, data } with RGBA bytes in a Uint8ClampedArray (the same rounding and clamping as a canvas's ImageData).
// round 28: moved out of textures.js so start-up no longer paints ~400 ms of pixels on the main thread.

export const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 4) { let s = 0, a = .5, f = 1; for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f); f *= 2; a *= .5; } return s; }
export const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

// A big texture can be painted as horizontal bands, one per worker: every recipe is per pixel, so a band is just
// rows y0..y1 of the same picture. runBand(name, opts, y0, y1) sets the band; data then holds only those rows.
let band = null;
const rowsOf = (h) => (band ? [Math.max(0, band[0]), Math.min(h, band[1])] : [0, h]);
export function runBand(name, opts, y0, y1) { band = [y0, y1]; try { return RECIPES[name](opts); } finally { band = null; } }

/** Pixel shader: fn(u, v, x, y) → [r,g,b(,a)] (0..255). */
function paint(w, h, fn) {
  const [y0, y1] = rowsOf(h), d = new Uint8ClampedArray(w * (y1 - y0) * 4);
  for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
    const p = fn(x / w, y / h, x, y), i = ((y - y0) * w + x) * 4;
    d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; d[i + 3] = p[3] ?? 255;
  }
  return { w, h, data: d };
}

export const RECIPES = {
  /** Wood grain. planks>0 → floorboards (rows of planks with tone variation). */
  wood({ light = '#b98a62', dark = '#7a5238', planks = 0, size = 512 } = {}) {
    const L = rgb(light), D = rgb(dark);
    return paint(size, size, (u, v) => {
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
      const t = Math.min(1, Math.max(0, ring * .55 + n * .45 + plankTone));
      const k = (a, b) => Math.round((a + (b - a) * t) * seam);
      return [k(L[0], D[0]), k(L[1], D[1]), k(L[2], D[2])];
    });
  },
  /** Warm plaster wall: low-contrast mottling so moonlight and lamp light have something to graze. */
  plaster({ base = '#e6d3c2', size = 256 } = {}) {
    const B = rgb(base);
    return paint(size, size, (u, v) => {
      const n = fbm(u * 8, v * 8, 4) * .5 + fbm(u * 40, v * 40, 2) * .5;
      const k = .9 + n * .16;
      return [Math.min(255, B[0] * k), Math.min(255, B[1] * k), Math.min(255, B[2] * k)];
    });
  },
  /** Chunky knit: rows of V stitches with soft shading. */
  knit({ base = '#d89aa3', size = 256 } = {}) {
    const B = rgb(base);
    return paint(size, size, (u, v) => {
      const cols = 8, rows = 10;
      const cx = u * cols, cy = v * rows, fx = cx - Math.floor(cx), fy = cy - Math.floor(cy);
      const side = fx < .5 ? fx * 2 : (1 - fx) * 2;              // 0 at stitch centre-line, 1 at edges
      const vshape = Math.abs(fy - side * .6 - .2);
      const s = Math.max(0, 1 - vshape * 3.2) * (0.55 + 0.45 * Math.sin(fx * Math.PI));
      const k = .78 + s * .38 + (fbm(u * 60, v * 60, 2) - .5) * .1;
      return [Math.min(255, B[0] * k), Math.min(255, B[1] * k), Math.min(255, B[2] * k)];
    });
  },
  /** Fluffy rug / felt. */
  fluff({ base = '#efe2d2', size = 256 } = {}) {
    const B = rgb(base);
    return paint(size, size, (u, v) => {
      const k = .82 + fbm(u * 90, v * 90, 3) * .3;
      return [Math.min(255, B[0] * k), Math.min(255, B[1] * k), Math.min(255, B[2] * k)];
    });
  },
  /** Cork board. */
  cork({ size = 256 } = {}) {
    return paint(size, size, (u, v) => {
      const n = fbm(u * 30, v * 30, 3), sp = hash(Math.floor(u * 180), Math.floor(v * 180));
      const k = .75 + n * .35 - (sp > .93 ? .3 : 0);
      return [196 * k, 150 * k, 104 * k];
    });
  },
  /** Moon disc with soft maria + limb darkening. Alpha outside the disc. */
  moon({ size = 256 } = {}) {
    return paint(size, size, (u, v) => {
      const x = u * 2 - 1, y = v * 2 - 1, r = Math.hypot(x, y);
      if (r > 1) return [0, 0, 0, 0];
      const maria = fbm(u * 5 + 3, v * 5, 4), crater = fbm(u * 22, v * 22, 2);
      const limb = Math.sqrt(1 - r * r) * .25 + .75;
      const k = (1 - Math.max(0, maria - .48) * 1.1 - Math.max(0, crater - .6) * .4) * limb;
      const a = Math.min(1, (1 - r) * 60);
      return [255 * k, 246 * k, 222 * k, 255 * a];
    });
  },
  /** Vertical flutes as a tangent-space normal map (fluted glass folder). */
  flute({ size = 128, flutes = 22 } = {}) {
    return paint(size, size, (u) => {
      const s = Math.cos(u * flutes * Math.PI * 2); // slope of a rippled surface
      const nx = s * .55, nz = Math.sqrt(1 - nx * nx);
      return [(nx * .5 + .5) * 255, 128, (nz * .5 + .5) * 255];
    });
  },
  /** Snowy park ground with darker footpaths looping the pond. Centred on the pond. */
  park({ size = 512 } = {}) {
    return paint(size, size, (u, v) => {
      const x = u - .5, y = v - .5;
      const n = fbm(u * 18, v * 18, 3);
      const ring = Math.abs(Math.hypot(x * 1.0, y * 1.15) - .2);
      const path = Math.max(0, 1 - ring * 80) + Math.max(0, 1 - Math.abs(x + y * .3 - .05) * 120) * (Math.abs(y) > .2 ? 1 : 0);
      const k = .86 + n * .14 - Math.min(1, path) * .22;
      return [210 * k, 220 * k, 238 * k];
    });
  },
  /** Sheer curtain weave (alpha via luminance in the map). */
  sheer({ size = 128 } = {}) {
    return paint(size, size, (u, v, x, y) => {
      const weave = ((x % 4 === 0) || (y % 4 === 0)) ? .92 : 1;
      const k = (0.9 + fbm(u * 6, v * 30, 2) * .1) * weave;
      return [255 * k, 246 * k, 236 * k];
    });
  },
  /** Rug fibres for shell texturing: grey = strand height 0..1 in 2×2-texel strands, clumped into curly locks. */
  rugFibre({ size = 256 } = {}) {
    const [y0, y1] = rowsOf(size), d = new Uint8ClampedArray(size * (y1 - y0) * 4);   // bands start on even rows
    for (let y = y0; y < y1; y += 2) for (let x = 0; x < size; x += 2) {
      const lock = fbm(x / size * 14, y / size * 14, 3);                  // locks of fibre
      const curl = .5 + .5 * Math.sin((x + y * .6) * .35 + lock * 9);     // curls inside a lock
      let hgt = Math.min(1, Math.max(0, .25 + lock * .65 + curl * .22 + (hash(x, y) - .5) * .55));
      if (hash(y, x) < .12) hgt *= .35;                                    // gaps between strands
      const v = Math.round(hgt * 255);
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = ((y - y0 + dy) * size + x + dx) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
    }
    return { w: size, h: size, data: d };
  },
  /** Rug colour + alpha: a soft sheepskin outline (wobbly ellipse) in the alpha, so the pile rolls off at the edge. */
  rugShape({ base = '#fbe7b5', size = 512 } = {}) {
    const B = rgb(base);
    return paint(size, size, (u, v) => {
      const x = (u - .5) * 2, y = (v - .5) * 2, a = Math.atan2(y, x);
      const edge = .86 + .05 * Math.sin(a * 5 + 1.3) + .035 * Math.sin(a * 11) + (fbm(Math.cos(a) * 3 + 5, Math.sin(a) * 3, 3) - .5) * .12;
      const r = Math.hypot(x, y) / edge;
      const alpha = Math.max(0, Math.min(1, (1.0 - r) / .16));             // 1 inside, soft fade over the rim
      const k = .9 + fbm(u * 12, v * 12, 3) * .14;
      return [Math.min(255, B[0] * k), Math.min(255, B[1] * k), Math.min(255, B[2] * k), Math.round(255 * alpha)];
    });
  },
  /** Tulle (round 18e): bobbinet, a fine hexagonal net, as an alpha map (see textures.js tulleTexture). */
  tulle({ size = 256 } = {}) {
    const N = 8, M = 16, SY = .95;                                        // N columns × M rows per tile (M even), row pitch
    const cell = (i, j) => hash(((i % N) + N) % N, ((j % M) + M) % M);
    return paint(size, size, (u, v) => {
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
  },
  /** Tulle drape (round 18e), one per panel: r = net density (streaks, creases), g = the doubled hems and heading. */
  tulleDrape({ w = 192, h = 384 } = {}) {
    return paint(w, h, (u, v) => {
      const t = 1 - v;                                                      // canvas y runs down: t = 0 at the hem
      const streak = fbm(u * 46 + fbm(u * 6, t * 2, 2) * 1.5, t * 1.6, 3);   // long, slightly wavering vertical streaks
      const crease = Math.abs(fbm(u * 18 + 7, t * 9 + fbm(u * 9, t * 4, 2) * 2, 3) - .5) * 2;   // crushed creases
      const r = .5 + (streak - .5) * .55 + (.18 - crease) * .35;
      const band = (d, wd) => (d < wd ? 1 : 0) + Math.max(0, 1 - Math.abs(d - wd - .004) / .0025) * .6;   // hem + stitch
      const g = Math.min(1, Math.max(band(t, .028), band(u, .014), band(1 - u, .014), band(1 - t, .035)));
      return [Math.round(255 * Math.min(1, Math.max(0, r))), Math.round(255 * g), 0, 255];
    });
  },
  /** Boucle: little loops as a tangent-space normal map (from a lumpy height field). */
  boucle({ size = 256 } = {}) {
    const hgt = (x, y) => { const u = x / size, v = y / size; return fbm(u * 38, v * 38, 2) * .7 + Math.abs(Math.sin(u * 140 + fbm(u * 9, v * 9) * 6) * Math.sin(v * 140)) * .4; };
    return paint(size, size, (u, v, x, y) => {
      const dx = hgt(x + 1, y) - hgt(x - 1, y), dy = hgt(x, y + 1) - hgt(x, y - 1);
      const nx = -dx * 3, ny = -dy * 3, L = Math.sqrt(nx * nx + ny * ny + 1) || 1;   // = Vector3(nx, ny, 1).normalize()
      return [(nx / L * .5 + .5) * 255, (ny / L * .5 + .5) * 255, (1 / L * .5 + .5) * 255];
    });
  },
};

// the window's fog haze (fog.js): alpha = fog density, with a breath patch where a line would be written
RECIPES.fogBase = ({ W, H }) => {
  const [y0, y1] = rowsOf(H), d = new Uint8ClampedArray(W * (y1 - y0) * 4);
  for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    const edge = Math.max(Math.abs(u - .5) * 2, 0) ** 3 * .35 + Math.max(0, v - .7) ** 1.6 * .9 + Math.max(0, .12 - v) * 1.4;   // round 5: a clearer lower band (the street far below)
    const n = fbm(u * 7, v * 5, 4);
    // a breath patch: denser fog where the greeting is written (someone breathed on the glass, then wrote in it)
    const bx = (u - .5) / .4, by = (v - .4) / .27, br = Math.sqrt(bx * bx + by * by);
    const breath = Math.max(0, 1 - Math.pow(Math.max(0, br + (fbm(u * 9 + 4, v * 9) - .5) * .35), 2.2)) * .74;
    const a = Math.min(.95, .07 + edge + breath + (n - .5) * .16);
    const i = ((y - y0) * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.max(0, a) * 255;
  }
  return { w: W, h: H, data: d };
};

/** The size a recipe will paint at, before it runs (so the canvas can be made up front). */
export function sizeOf(name, opts = {}) {
  if (name === 'tulleDrape') return [opts.w ?? 192, opts.h ?? 384];
  if (name === 'fogBase') return [opts.W, opts.H];
  const def = { wood: 512, park: 512, rugShape: 512, flute: 128, sheer: 128 }[name] ?? 256;
  const s = opts.size ?? def;
  return [s, s];
}
