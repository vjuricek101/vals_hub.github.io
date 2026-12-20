// PROTOTYPE — the fogged window glass, with an optional line written in the fog (setText() wipes and re-writes it).
// Round 9: the room passes no line — fog text was hard to read without ray tracing — so only the moon doodle shows.
// Two layers on the same canvas maths:
//  1. glass: MeshPhysicalMaterial transmission with a roughnessMap — foggy areas are rough (the outside goes
//     soft/bokeh through them), the finger-written letters are smooth (sharp view through the strokes).
//  2. film: a thin lit haze (alphaMap) — condensation catches the lamp + fairy light; letters are wiped clear.
// The writing is "drawn" left→right once at start (a growing clip), then holds. Reduced motion → final frame.
import * as THREE from 'three';
import { fbm, rand } from './textures.js';

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export function createFogGlass({ width, height, text = 'welcome <3', reduced = false }) {
  const W = 1024, H = Math.round(W * height / width);
  // --- base haze (alpha = fog density), pre-rendered once ---
  const base = mk(W, H), bg = base.getContext('2d');
  const img = bg.createImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    const edge = Math.max(Math.abs(u - .5) * 2, 0) ** 3 * .35 + Math.max(0, v - .7) ** 1.6 * .9 + Math.max(0, .12 - v) * 1.4;   // round 5: a clearer lower band (the street far below)
    const n = fbm(u * 7, v * 5, 4);
    // a breath patch: denser fog where the greeting is written (someone breathed on the glass, then wrote in it)
    const bx = (u - .5) / .4, by = (v - .4) / .27, br = Math.sqrt(bx * bx + by * by);
    const breath = Math.max(0, 1 - Math.pow(Math.max(0, br + (fbm(u * 9 + 4, v * 9) - .5) * .35), 2.2)) * .74;
    const a = Math.min(.95, .07 + edge + breath + (n - .5) * .16);
    const i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.max(0, a) * 255;
  }
  bg.putImageData(img, 0, 0);
  // droplets: little clear beads with bright rims, denser near the bottom
  for (let i = 0; i < 700; i++) {
    const x = rand() * W, y = Math.pow(rand(), .6) * H, r = .8 + rand() * 2.6;
    bg.globalCompositeOperation = 'destination-out'; bg.fillStyle = 'rgba(0,0,0,.7)';
    bg.beginPath(); bg.arc(x, y, r, 0, Math.PI * 2); bg.fill();
    bg.globalCompositeOperation = 'source-over'; bg.strokeStyle = 'rgba(255,255,255,.55)'; bg.lineWidth = .8;
    bg.beginPath(); bg.arc(x, y, r, Math.PI * 1.1, Math.PI * 1.7); bg.stroke();
  }
  // a couple of old runs (drips that cleared a track)
  bg.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9; i++) {
    const x = rand() * W, y0 = H * (.15 + rand() * .4), y1 = y0 + H * (.2 + rand() * .4);
    bg.strokeStyle = 'rgba(0,0,0,.55)'; bg.lineWidth = 2 + rand() * 2; bg.beginPath(); bg.moveTo(x, y0);
    for (let y = y0; y < y1; y += 6) bg.lineTo(x + Math.sin(y * .05) * 2, y); bg.stroke();
  }
  bg.globalCompositeOperation = 'source-over';

  // --- finger-writing mask (opaque where wiped) ---
  const mask = mk(W, H), mg = mask.getContext('2d');
  function drawMask() {
    mg.clearRect(0, 0, W, H);
    mg.save();
    if (text) {                                  // round 9: the hub leaves the glass blank by default
    let size = Math.round(H * .34);
    const face = (px) => `700 ${px}px Caveat, "Bradley Hand", "Segoe Print", "Comic Sans MS", cursive`;
    mg.font = face(size);
    const tw = mg.measureText(text).width; if (tw > W * .66) { size = Math.round(size * W * .66 / tw); mg.font = face(size); }
    mg.textAlign = 'center'; mg.textBaseline = 'middle';
    mg.lineJoin = 'round'; mg.lineCap = 'round';
    // soft fingertip: several jittered passes
    for (let p = 0; p < 6; p++) {
      mg.globalAlpha = .4; mg.fillStyle = '#000'; mg.strokeStyle = '#000'; mg.lineWidth = 6 + p * 2;
      const jx = (rand() - .5) * 3, jy = (rand() - .5) * 3;
      mg.strokeText(text, W * .5 + jx, H * .4 + jy); mg.fillText(text, W * .5 + jx, H * .4 + jy);
    }
    mg.globalAlpha = 1;
    // drips running down from the letters
    mg.strokeStyle = '#000';
    for (let i = 0; i < 7; i++) {
      const x = W * (.22 + rand() * .56), y0 = H * (.5 + rand() * .05), L = H * (.08 + rand() * .22);
      mg.lineWidth = 2 + rand() * 2.5; mg.globalAlpha = .7; mg.beginPath(); mg.moveTo(x, y0); mg.lineTo(x + (rand() - .5) * 3, y0 + L); mg.stroke();
      mg.beginPath(); mg.arc(x, y0 + L, 2.8, 0, Math.PI * 2); mg.fill();
    }
    }
    // a little moon doodle in the corner
    mg.globalAlpha = .8; mg.lineWidth = 6;
    mg.beginPath(); mg.arc(W * .86, H * .78, 30, Math.PI * .35, Math.PI * 1.65); mg.arc(W * .845, H * .77, 24, Math.PI * 1.55, Math.PI * .45, true); mg.stroke();
    mg.restore();
  }
  drawMask();

  // --- output canvases ---
  const fog = mk(W, H), fg = fog.getContext('2d');           // film alpha
  const rough = mk(W, H), rg = rough.getContext('2d');       // glass roughness (G)
  const fogTex = new THREE.CanvasTexture(fog); fogTex.colorSpace = THREE.NoColorSpace;
  const roughTex = new THREE.CanvasTexture(rough); roughTex.colorSpace = THREE.NoColorSpace;

  function compose(progress) {
    const clipW = W * Math.min(1, progress);
    fg.globalCompositeOperation = 'source-over'; fg.clearRect(0, 0, W, H); fg.drawImage(base, 0, 0);
    fg.save(); fg.beginPath(); fg.rect(0, 0, clipW, H); fg.clip();
    fg.globalCompositeOperation = 'destination-out'; fg.drawImage(mask, 0, 0); fg.restore();
    // roughness: grey ∝ fog alpha. Smooth (black) where wiped.
    rg.globalCompositeOperation = 'source-over'; rg.fillStyle = '#000'; rg.fillRect(0, 0, W, H);
    rg.globalAlpha = .8; rg.drawImage(fog, 0, 0); rg.globalAlpha = 1;
    rg.globalCompositeOperation = 'source-over'; rg.fillStyle = 'rgba(20,20,20,.2)'; rg.fillRect(0, 0, W, H);
    fogTex.needsUpdate = true; roughTex.needsUpdate = true;
  }

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f1ff, metalness: 0, roughness: 1, roughnessMap: roughTex, transmission: 1, thickness: .01, ior: 1.5,
    specularIntensity: .3, envMapIntensity: .3, depthWrite: false,
  });
  // map the film with fog colour so wiped letters let the sharp night through
  const filmMat = new THREE.MeshStandardMaterial({
    color: 0xf2eef4, map: fogTex, transparent: true, opacity: .72, depthWrite: false, roughness: 1, metalness: 0,
    emissive: 0xc9bfd0, emissiveIntensity: .62, // condensation scatters the room's warm light: mostly self-lit
  });
  const geo = new THREE.PlaneGeometry(width, height);
  const glass = new THREE.Mesh(geo, glassMat); glass.name = 'window-glass';
  const film = new THREE.Mesh(geo, filmMat); film.name = 'window-fog'; film.position.z = .004; film.renderOrder = 2;
  const group = new THREE.Group(); group.add(glass, film);

  let progress = reduced ? 1 : 0, writing = !reduced, delay = .6;
  compose(progress);
  // Redraw once fonts arrive so the hand font is used (non-blocking).
  if (document.fonts?.load) document.fonts.load('700 80px Caveat').then(() => { drawMask(); compose(progress); }).catch(() => {});

  return {
    group, glass, film,
    /** returns true while the writing animation still needs frames */
    update(dt) {
      if (!writing) return false;
      if (delay > 0) { delay -= dt; return true; }
      progress += dt / 1.8; compose(progress);
      if (progress >= 1) writing = false;
      return writing;
    },
    /** fade the film as the camera approaches/passes the glass (so the glide outside is clean) */
    setCameraZ(z, glassZ) {
      const k = THREE.MathUtils.clamp((z - glassZ - .25) / 1.6, 0, 1);
      filmMat.opacity = .72 * k; glass.visible = k > .02; film.visible = k > .02;
    },
    rewrite() { if (reduced) return; progress = 0; delay = .2; writing = true; },
    /** write a new line in the fog (wipes the old one; animated unless reduced motion) */
    setText(t) {
      if (t === text) return false;
      text = t; drawMask();
      if (reduced) { compose(1); return false; }
      progress = 0; delay = .15; writing = true; return true;
    },
    get text() { return text; },
  };
}
