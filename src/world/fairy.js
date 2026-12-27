// Fairy-light strings. Each string is a sagging curve (parabolic catenary approximation) or a
// gently wavering drop. Wires are TubeGeometries merged into ONE mesh; bulbs are ONE InstancedMesh whose
// per-instance colour is an HDR warm white (values > 1 so only bulbs reach the bloom threshold).
// Twinkle: each bulb has its own phase/speed; brightness = base·(0.72 + 0.28·sin) plus a rare sparkle.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rand } from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Points along a sagging swag from a to b. */
export function swag(a, b, sag = .25, n = 14) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n; const p = a.clone().lerp(b, t); p.y -= sag * 4 * t * (1 - t); pts.push(p); }
  return pts;
}
/** A string hanging down from a to b with a soft lateral wobble (like the reference's window drops). */
export function drop(a, b, wobble = .03, n = 10) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n; const p = a.clone().lerp(b, t); p.x += Math.sin(t * 7 + a.x * 3) * wobble; p.z += Math.cos(t * 5) * wobble * .5; pts.push(p); }
  return pts;
}
/** Several swags chained a→b→c… */
export function chain(points, sag = .2, n = 12) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) { const s = swag(points[i], points[i + 1], sag, n); if (i) s.shift(); out.push(...s); }
  return out;
}

export function createFairyLights(strings, { reduced = false } = {}) {
  const group = new THREE.Group(); group.name = 'fairy-lights';
  const wires = [], bulbPos = [];
  for (const s of strings) {
    const curve = new THREE.CatmullRomCurve3(s.points, false, 'centripetal');
    const len = curve.getLength();
    wires.push(new THREE.TubeGeometry(curve, Math.max(8, Math.round(len * 24)), .0032, 3, false));
    const count = Math.max(2, Math.round(len * (s.density ?? 16)));
    for (let i = 0; i < count; i++) {
      const p = curve.getPointAt((i + .5) / count);
      p.y -= .012; bulbPos.push(p);
    }
  }
  const wireMesh = new THREE.Mesh(mergeGeometries(wires), new THREE.MeshStandardMaterial({ color: 0x2f3a2a, roughness: .6, metalness: .2 }));
  group.add(wireMesh);

  const N = bulbPos.length;
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.0105, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: true }), N);
  bulbs.name = 'bulbs';
  const m = new THREE.Matrix4(), c = new THREE.Color();
  const phase = new Float32Array(N), speed = new Float32Array(N), base = new Float32Array(N), hue = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    m.makeTranslation(bulbPos[i].x, bulbPos[i].y, bulbPos[i].z); bulbs.setMatrixAt(i, m);
    phase[i] = rand() * Math.PI * 2; speed[i] = .5 + rand() * 1.6; base[i] = 3.2 + rand() * 2.2; hue[i] = rand();
    c.setRGB(base[i], base[i] * .74, base[i] * .38); bulbs.setColorAt(i, c);
  }
  bulbs.instanceMatrix.needsUpdate = true; bulbs.instanceColor.needsUpdate = true;
  bulbs.frustumCulled = false;
  group.add(bulbs);

  const col = bulbs.instanceColor.array;
  let acc = 0, wave = -1;   // shimmer wave front (0..1.3 along the strings), -1 = idle
  function update(dt, t) {
    if (reduced) return;
    acc += dt; if (acc < 1 / 36) return; const step = acc; acc = 0; // ~30 Hz is plenty for a twinkle (a hair under: the idle loop runs at 30 too)
    if (wave >= 0) { wave += step / 1.6; if (wave > 1.3) wave = -1; }
    for (let i = 0; i < N; i++) {
      let k = base[i] * (.72 + .28 * Math.sin(t * speed[i] + phase[i]));
      if (wave >= 0) k *= 1 + 1.4 * Math.max(0, 1 - Math.abs(i / N - wave) * 7);   // a warm ripple runs along the strings
      const sp = Math.sin(t * .37 + phase[i] * 7.1); if (sp > .985) k *= 1.6; // rare sparkle
      const warm = hue[i];
      col[i * 3] = k; col[i * 3 + 1] = k * (.68 + warm * .12); col[i * 3 + 2] = k * (.3 + warm * .16);
    }
    bulbs.instanceColor.needsUpdate = true;
  }
  /** a done task (or any "the room noticed") → a warm shimmer ripples along every string once */
  function pulse() { if (!reduced) wave = 0; }
  return { group, update, count: N, pulse, positions: bulbPos };
}
export { V };
