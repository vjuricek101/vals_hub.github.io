// The fitness quilt on the wall (round 44): this month's patches, hung from a walnut rod under the calendar. The same
// cloth as the page (../cloth.js). It's painted off to the side and copied over once it's whole, so the wall never shows
// a half-sewn sheet, and only a while after a workout is logged, so it never slows a tap on the page.
import * as THREE from 'three';
import { createQuilt } from '../cloth.js';
import { quiltModel } from '../fitness.js';

const WIDTH = .8, TOP = 1.23, PATCH = 96;   // metres, metres above the floor (the rod), canvas px
const CALM = .32;                           // how much colour the lamplight takes out of the fabrics
const AFTER = 900;                          // ms between a change and the repaint: the page's own stitching goes first
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** @param onPaint called once per finished repaint: draw a frame */
export function createRoomQuilt({ store, walnut, onPaint = () => {} }) {
  const group = new THREE.Group(); group.name = 'quilt'; group.position.y = TOP;
  const quilt = createQuilt({ patch: PATCH, bump: true });
  const face = document.createElement('canvas'), g = face.getContext('2d'), relief = document.createElement('canvas'), rg = relief.getContext('2d');
  const map = new THREE.CanvasTexture(face), bumpMap = new THREE.CanvasTexture(relief); map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshPhysicalMaterial({ map, bumpMap, bumpScale: 3, roughness: 1, sheen: .35, sheenColor: new THREE.Color(css('--starlight')), sheenRoughness: .6, side: THREE.DoubleSide });
  const cloth = new THREE.Mesh(new THREE.BufferGeometry(), material); cloth.name = 'fitness-quilt';
  cloth.castShadow = cloth.receiveShadow = true; cloth.userData.merge = false; group.add(cloth);

  const rod = new THREE.Mesh(new THREE.CylinderGeometry(.013, .013, WIDTH + .1, 14), walnut); rod.rotation.z = Math.PI / 2; rod.position.set(0, .004, .018);
  const ends = [-1, 1].map((s) => { const m = new THREE.Mesh(new THREE.SphereGeometry(.019, 14, 10), walnut); m.position.set(s * (WIDTH / 2 + .055), .004, .018); return m; });
  for (const m of [rod, ...ends]) { m.castShadow = m.receiveShadow = true; m.userData.merge = true; group.add(m); }
  const light = new THREE.PointLight(0xffc98a, .34, 1.05, 2); light.position.set(.05, -.42, .52); light.castShadow = false; group.add(light);   // a small warm pool, this corner only

  let rows = 0, month = '', timer = 0, gone = false;
  /** Cut the sheet for a month of `n` weeks: soft folds that grow toward the hem. */
  function hang(n) {
    rows = n; const h = WIDTH * (n + .26) / 7.26, geo = new THREE.PlaneGeometry(WIDTH, h, 60, 44), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), k = .5 - p.getY(i) / h;
      p.setZ(i, .016 + (Math.sin(x * 17 + .6) * .009 + Math.sin(x * 7 + 2) * .007) * k + k * k * .012);
      p.setY(i, p.getY(i) - h / 2 + Math.sin(x * 9 + 1) * .004 * k);
    }
    geo.computeVertexNormals(); cloth.geometry.dispose(); cloth.geometry = geo;
  }
  function size(w, h) { if (face.width === w && face.height === h) return; face.width = relief.width = w; face.height = relief.height = h; map.dispose(); bumpMap.dispose(); }
  const now = () => { const day = store.dayKey(store.now()); return quiltModel(store.state.workouts, day.slice(0, 7), day); };

  /** The sheet before its first painting: flat linen in its binding. */
  function plain() {
    const m = now(), B = Math.round(PATCH * .13), W = PATCH * 7 + B * 2, H = PATCH * m.rows + B * 2; hang(m.rows); size(W, H);
    g.fillStyle = css('--quilt-bind'); g.fillRect(0, 0, W, H); g.fillStyle = css('--quilt-linen'); g.fillRect(B, B, W - B * 2, H - B * 2);
    rg.fillStyle = css('--sepia'); rg.fillRect(0, 0, W, H);
  }
  async function draw() {
    clearTimeout(timer); const m = now(); month = m.month;
    await quilt.show(m); if (gone || m.month !== month) return;
    if (m.rows !== rows) hang(m.rows);
    const { w, h } = quilt.size; size(w, h);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.drawImage(quilt.canvas, 0, 0);
    g.globalCompositeOperation = 'saturation'; g.globalAlpha = CALM; g.fillStyle = css('--black'); g.fillRect(0, 0, w, h);   // canvas filters don't exist in Safari
    rg.drawImage(quilt.bump, 0, 0); map.needsUpdate = bumpMap.needsUpdate = true; onPaint();
  }
  plain();
  const off = store.on('workouts', () => { clearTimeout(timer); timer = setTimeout(draw, AFTER); });

  return {
    group, cloth, light, draw,
    /** a new month has begun since it was last painted */
    get stale() { return !!month && !store.dayKey(store.now()).startsWith(month); },
    dispose() { gone = true; off(); clearTimeout(timer); quilt.dispose(); map.dispose(); bumpMap.dispose(); },
  };
}
