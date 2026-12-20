// PROTOTYPE — the outside of Val's building (round 4), so the rise from the pond glides toward a real lit window.
// One plane facing the pond (−z) just outside the room's back wall, painted once on a canvas: night plaster with
// floor bands, a cornice, a few neighbours' windows (some warmly lit via the emissive map) and a HOLE where the
// room's window is (alphaTest), so from outside you look straight into the lit room. Extras: a warm halo around the
// window, a stone sill with a snowy flower box, a string of fairy lights draped outside, and light spilling on the
// snow below. Everything faces −z, so from inside the room it's back-face culled and invisible.
import * as THREE from 'three';
import * as T from './textures.js';
import { ROOM } from './room.js';
import { FACADE_Y0 } from './outside.js';

const X0 = -30, X1 = 30, Y0 = FACADE_Y0, Y1 = 9.6, Z = -3.245;

export function buildFacade() {
  const group = new THREE.Group(); group.name = 'facade';
  const W = ROOM.win, PX = 34; // px per metre on the facade canvas
  const cw = (X1 - X0) * PX, ch = (Y1 - Y0) * PX;
  const u = (x) => (X1 - x) * PX;           // plane is rotated 180° about y: world +x is the canvas's LEFT
  const v = (y) => (Y1 - y) * PX;           // canvas y down
  const col = document.createElement('canvas'); col.width = cw; col.height = ch;
  const emi = document.createElement('canvas'); emi.width = cw; emi.height = ch;
  const g = col.getContext('2d'), e = emi.getContext('2d');
  let s = 917; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

  // plaster: dusky lavender-grey, darker toward the ground, faint mottling
  const gr = g.createLinearGradient(0, 0, 0, ch); gr.addColorStop(0, '#4a4560'); gr.addColorStop(.6, '#3d3850'); gr.addColorStop(1, '#2a2638');
  g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '255,240,225' : '20,16,30'},${(.02 + rnd() * .03).toFixed(3)})`; g.beginPath(); g.arc(rnd() * cw, rnd() * ch, 4 + rnd() * 26, 0, Math.PI * 2); g.fill(); }
  // floor bands + cornice + plinth
  g.fillStyle = 'rgba(235,220,205,.16)';
  for (const y of [-.15, 3.35, 6.85]) g.fillRect(0, v(y), cw, .16 * PX);
  g.fillStyle = '#5a5470'; g.fillRect(0, 0, cw, .55 * PX); g.fillStyle = 'rgba(255,240,220,.22)'; g.fillRect(0, .55 * PX, cw, .08 * PX);
  g.fillStyle = '#25212f'; g.fillRect(0, v(-3.2), cw, .8 * PX);
  // neighbours' windows: three floors, skipping Val's
  e.fillStyle = '#000'; e.fillRect(0, 0, cw, ch);
  for (const [y0, y1] of [[-2.6, -1.0], [1.0, 2.75], [4.5, 6.25]]) {
    for (let x = X0 + 1.6; x < X1 - 2; x += 4.4) {
      const x1 = x + 2.2;
      if (y0 < W.y1 && y1 > W.y0 && x1 > W.x0 - 1.4 && x < W.x1 + 1.4) continue;   // Val's window (any size)
      const lit = rnd() < .38;
      g.fillStyle = '#e9dccb'; g.fillRect(u(x1) - .09 * PX, v(y1) - .09 * PX, (x1 - x + .18) * PX, (y1 - y0 + .18) * PX);   // trim
      g.fillStyle = lit ? '#e8b46a' : '#141a33'; g.fillRect(u(x1), v(y1), (x1 - x) * PX, (y1 - y0) * PX);
      g.fillStyle = '#e9dccb'; g.fillRect(u((x + x1) / 2) - 1.5, v(y1), 3, (y1 - y0) * PX);
      if (lit) {
        const warm = rnd() < .7 ? [255, 190, 110] : [240, 225, 200], a = .35 + rnd() * .4;
        e.fillStyle = `rgba(${warm[0]},${warm[1]},${warm[2]},${a.toFixed(2)})`; e.fillRect(u(x1), v(y1), (x1 - x) * PX, (y1 - y0) * PX);
        g.fillStyle = 'rgba(255,240,220,.35)'; g.fillRect(u(x1), v(y1), (x1 - x) * PX * .22, (y1 - y0) * PX);   // a drawn curtain
      }
      g.fillStyle = '#d9ccbb'; g.fillRect(u(x1) - .14 * PX, v(y0), (x1 - x + .28) * PX, .1 * PX);                   // sill
    }
  }
  // Val's window: casing + the hole (alpha 0 → alphaTest cuts it)
  const hx0 = W.x0 - .09, hx1 = W.x1 + .09, hy0 = W.y0 - .02, hy1 = W.y1 + .09;
  g.fillStyle = '#efe4d4'; g.fillRect(u(hx1) - .14 * PX, v(hy1) - .14 * PX, (hx1 - hx0 + .28) * PX, (hy1 - hy0 + .28) * PX);
  g.clearRect(u(hx1), v(hy1), (hx1 - hx0) * PX, (hy1 - hy0) * PX);
  // a warm wash on the wall around it (the room's light leaking out), baked into the emissive map
  const halo = e.createRadialGradient(u((W.x0 + W.x1) / 2), v((W.y0 + W.y1) / 2), PX * .5, u((W.x0 + W.x1) / 2), v((W.y0 + W.y1) / 2), PX * 4.2);
  halo.addColorStop(0, 'rgba(255,190,110,.55)'); halo.addColorStop(1, 'rgba(255,190,110,0)'); e.fillStyle = halo; e.fillRect(0, 0, cw, ch);

  const map = new THREE.CanvasTexture(col); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const emap = new THREE.CanvasTexture(emi); emap.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: emap, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 1.25, roughness: .95, alphaTest: .5 });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Y1 - Y0), mat);
  wall.rotation.y = Math.PI; wall.position.set((X0 + X1) / 2, (Y0 + Y1) / 2, Z); wall.receiveShadow = false; wall.castShadow = false;
  group.add(wall);

  const cx = (W.x0 + W.x1) / 2, cy = (W.y0 + W.y1) / 2, ww = W.x1 - W.x0;
  // stone sill + flower box with a snow cap
  const stone = new THREE.MeshStandardMaterial({ color: 0xd8cbb8, roughness: .85 });
  const sill = new THREE.Mesh(new THREE.BoxGeometry(ww + .5, .09, .32), stone); sill.position.set(cx, W.y0 - .06, Z - .16); group.add(sill);
  const box = new THREE.Mesh(new THREE.BoxGeometry(ww * .82, .26, .24), new THREE.MeshStandardMaterial({ color: 0x6b4a3a, roughness: .8 })); box.position.set(cx, W.y0 - .24, Z - .2); group.add(box);
  const snow = new THREE.Mesh(new THREE.BoxGeometry(ww * .84, .07, .27), new THREE.MeshStandardMaterial({ color: 0xe6ecf8, roughness: .8 })); snow.position.set(cx, W.y0 - .09, Z - .2); group.add(snow);

  // glow halo in front of the window (additive; reads warm from the pond, blooms a little)
  const glowMat = new THREE.MeshBasicMaterial({ map: T.glowTexture(128, 2.2), color: new THREE.Color(1.0, .62, .28), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .55 });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(ww * 2.6, (W.y1 - W.y0) * 2.8), glowMat); glow.rotation.y = Math.PI; glow.position.set(cx, cy, Z - .25); glow.renderOrder = 2; group.add(glow);

  // fairy lights draped across the outside of the window head
  const pts = [];
  for (let i = 0; i <= 26; i++) { const t = i / 26, x = W.x0 - .3 + t * (ww + .6), y = W.y1 + .16 - Math.sin(Math.PI * ((t * 3) % 1)) * .12; pts.push(x, y, Z - .1); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const bulbs = new THREE.Points(lg, new THREE.PointsMaterial({ color: new THREE.Color(3.2, 2.1, .9), size: 5, sizeAttenuation: false, transparent: true, depthWrite: false, map: T.glowTexture(32, 2), blending: THREE.AdditiveBlending }));
  group.add(bulbs);

  // (round 5: the room is 20 storeys up now — the tower body below this painted band is part of the city in outside.js)

  return { group };
}
