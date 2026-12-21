// Fairy-light wash (round 14): the warm light the strings throw on the wall, ceiling and curtains right behind them.
// Real point lights for hundreds of bulbs would be far too costly, so each bulb gets a soft gaussian glow laid flat on
// the nearest surface (back wall, side walls, ceiling), brighter and tighter the closer the bulb hangs to it. One
// InstancedMesh, additive, static (the bulbs' twinkle stays on the bulbs). The window opening is cut out so no glow
// floats over the glass. Excluded from the path tracer.
import * as THREE from 'three';

/**
 * @param {THREE.Vector3[]} points  bulb positions (room space)
 * @param {{W:number,H:number,backZ:number,win:{x0:number,x1:number,y0:number,y1:number}}} room
 * @param {{ceiling?:boolean}} opts  ceiling: false skips the ceiling pools (the low tier)
 * @returns {{mesh: THREE.InstancedMesh|null, count:number}} mesh is null when no bulb hangs near a surface
 */
export function createWallWash(points, room, { color = '#ffb46a', strength = .3, reach = .5, ceiling = true } = {}) {
  const X = room.W / 2, H = room.H, bz = room.backZ, eps = .004;
  const walls = [
    { dist: (p) => p.z - bz, n: new THREE.Vector3(0, 0, 1), at: (p, o) => o.set(p.x, p.y, bz + eps) },
    { dist: (p) => p.x + X, n: new THREE.Vector3(1, 0, 0), at: (p, o) => o.set(-X + eps, p.y, p.z) },
    { dist: (p) => X - p.x, n: new THREE.Vector3(-1, 0, 0), at: (p, o) => o.set(X - eps, p.y, p.z) },
    { dist: (p) => H - p.y, n: new THREE.Vector3(0, -1, 0), at: (p, o) => o.set(p.x, H - eps, p.z), gain: .35 },   // the ceiling: softer, or the top swags read as a light strip
  ];
  if (!ceiling) walls.pop();
  const items = [];
  for (const p of points) {
    for (const w of walls) {
      const d = w.dist(p);
      if (d <= 0 || d > reach) continue;
      const r = .1 + d * 1.1;                    // farther from the wall → a wider, fainter pool
      const k = (w.gain ?? 1) / (1 + (d / .18) ** 2);   // inverse-square-ish falloff
      items.push({ pos: w.at(p, new THREE.Vector3()), n: w.n, r, k });
    }
  }
  if (!items.length) return { mesh: null, count: 0, uniforms: null };   // nothing near a wall: no mesh (instanceColor would be missing)
  const geo = new THREE.PlaneGeometry(2, 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color).multiplyScalar(strength) },
      uHole: { value: new THREE.Vector4(room.win.x0, room.win.x1, room.win.y0, room.win.y1) },
      uBackZ: { value: bz }, uCeil: { value: H },
    },
    vertexShader: `varying vec2 vQ; varying vec3 vW; varying float vK;
      void main(){ vQ = position.xy; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz;
        vK = instanceColor.r; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 uColor; uniform vec4 uHole; uniform float uBackZ; uniform float uCeil;
      varying vec2 vQ; varying vec3 vW; varying float vK;
      void main(){
        float r2 = dot(vQ, vQ); if (r2 > 1.0) discard;
        if (vW.y > uCeil || vW.y < 0.0) discard;
        if (abs(vW.z - uBackZ) < 0.02 && vW.x > uHole.x && vW.x < uHole.y && vW.y > uHole.z && vW.y < uHole.w) discard;   // the window
        float a = (exp(-r2 * 4.0) - 0.0183) / 0.9817;   // gaussian, exactly 0 at the rim
        gl_FragColor = vec4(uColor * (a * vK), 1.0); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), c = new THREE.Color();
  items.forEach((it, i) => {
    q.setFromUnitVectors(Z, it.n); s.set(it.r, it.r, 1);
    mesh.setMatrixAt(i, m.compose(it.pos, q, s)); mesh.setColorAt(i, c.setScalar(it.k));
  });
  mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.name = 'fairy-wash'; mesh.renderOrder = 2; mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = false;
  return { mesh, count: items.length, uniforms: mat.uniforms };
}
