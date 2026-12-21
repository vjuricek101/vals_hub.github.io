// The night outside the window: sky dome (gradient + moon halo), twinkling star points, a big moon,
// dusky clouds, the city seen from ~20 floors up (round 5): a street grid with sodium-lit streets and moving
// traffic, snowy rooftops far below, towers making the skyline at eye level (windows computed in the shader from
// world position). Round 7: the moon pond is a city ice rink in a courtyard (setRink, built from pond.js's layout: a
// ring of buildings, boards, lamp posts, festoon lights, bare trees, a skate hut), so the flight lands on the 2D landing.
// Ground is y = GROUND = -62 (the room is on the 21st floor). The pond sits in a park ~710 m out. It is a rectangle with the
// VIEWPORT's aspect (area 24²) so the top-down camera frames it exactly like the full-screen landing; its texture
// is pond.js's canvas, shaded unlit through an inverse tone map (Neutral, round 13) so the output equals the canvas pixels.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js';
import { SCENE } from '../pond.js';

const { rand } = T;
export const GROUND = -62;                                       // street level: 20 storeys × 3.1 m below the room's floor
export const FACADE_Y0 = -4;                                      // the painted facade covers y ≥ this; the tower body below
export const GRID = { ox: 0, oz: -12, BX: 84, BZ: 56, SW: 14 };   // street centres at x = ox + k·BX, z = oz + k·BZ
const PARK_R = 70;
export const POND = { x: -126, y: GROUND + .04, z: -712, size: Math.sqrt(SCENE.area), corner: 4.5 };
export const MOON_DIR = new THREE.Vector3(-62, 52, -288).normalize();   // round 14: a little higher, clear of the window's transom from the hub
const MOON_LIGHT = new THREE.Vector3(-62, 37, -288).normalize();       // the city's moonlight keeps the old angle: raising it brightened the roofs ~40% and they must match the pond's rise

const HORIZON = new THREE.Color('#c79ac4'), DUSK = new THREE.Color('#3b2b5e'), N2 = new THREE.Color('#18214a'), N1 = new THREE.Color('#0c1430'), N0 = new THREE.Color('#060a18');

function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { cH: { value: HORIZON }, cD: { value: DUSK }, c2: { value: N2 }, c1: { value: N1 }, c0: { value: N0 }, moonDir: { value: MOON_DIR } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform vec3 cH,cD,c2,c1,c0,moonDir; varying vec3 vDir;
      void main(){ float h = vDir.y;
        vec3 col = mix(cH*0.55, cD*0.7, smoothstep(-0.01, 0.025, h));
        col = mix(col, c2*0.9, smoothstep(0.02, 0.07, h));
        col = mix(col, c1, smoothstep(0.06, 0.16, h));
        col = mix(col, c0, smoothstep(0.2, 0.6, h));
        if (h < 0.0) col = mix(cD*0.6, col, smoothstep(-0.12, 0.0, h));
        float m = max(dot(vDir, moonDir), 0.0);
        col += vec3(0.85,0.82,0.95) * (pow(m, 90.0)*0.55 + pow(m, 12.0)*0.06);
        gl_FragColor = vec4(col, 1.0); }`,  // THREE.Color uniforms are already linear
  });
}

export function buildOutside({ reduced }) {
  const group = new THREE.Group(); group.name = 'outside';
  const updaters = [];

  // ---------- sky + stars ----------
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), skyMaterial()); sky.renderOrder = -10; sky.frustumCulled = false;
  group.add(sky);
  {
    const N = 2200, pos = new Float32Array(N * 3), sd = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const u = rand(), v = Math.pow(rand(), .8); // bias toward horizon a little less
      const th = u * Math.PI * 2, el = Math.asin(.03 + v * .97);
      const r = 1100; pos[i * 3] = Math.cos(el) * Math.cos(th) * r; pos[i * 3 + 1] = Math.sin(el) * r; pos[i * 3 + 2] = Math.cos(el) * Math.sin(th) * r;
      const b = rand(); sd[i * 2] = b > .985 ? 3.2 : b > .93 ? 2.0 : 1.0 + rand() * .5; sd[i * 2 + 1] = rand() * 100;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('sd', new THREE.BufferAttribute(sd, 2));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTime: { value: 0 }, uPx: { value: 1 } },
      vertexShader: `attribute vec2 sd; uniform float uTime; uniform float uPx; varying float vB;
        void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv;
          float tw = 0.65 + 0.35*sin(uTime*(0.6+fract(sd.y)*1.6) + sd.y*6.0);
          vB = sd.x * tw * smoothstep(0.0, 0.12, normalize(position).y);
          gl_PointSize = uPx * (1.2 + sd.x*1.1); }`,
      fragmentShader: `varying float vB; void main(){ vec2 c = gl_PointCoord-0.5; float d = length(c);
          float a = smoothstep(0.5, 0.0, d); a *= a; vec3 col = vec3(1.0,0.96,0.88)*vB*1.1; gl_FragColor = vec4(col*a, a); }`,
    });
    const stars = new THREE.Points(geo, mat); stars.frustumCulled = false; stars.renderOrder = -9; group.add(stars);
    updaters.push((dt, t) => { if (!reduced) mat.uniforms.uTime.value = t; });
    group.userData.starMat = mat;
  }

  // ---------- moon + halo ---------- (round 14: dimmer, so bloom + the fog no longer melt it into a blurry sun; its craters read)
  const moonPos = MOON_DIR.clone().multiplyScalar(300);
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(19, 19), new THREE.MeshBasicMaterial({ map: T.moonTexture(), color: new THREE.Color(1.75, 1.67, 1.5), transparent: true, depthWrite: false, fog: false }));
  moon.position.copy(moonPos); moon.lookAt(0, 0, 0); moon.renderOrder = -8; group.add(moon);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(64, 64), new THREE.MeshBasicMaterial({ map: T.glowTexture(128, 2.8), color: new THREE.Color(.24, .23, .32), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  halo.position.copy(moonPos).multiplyScalar(1.01); halo.lookAt(0, 0, 0); halo.renderOrder = -9; group.add(halo);

  // ---------- dusky clouds near the horizon ----------
  {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
    for (let i = 0; i < 26; i++) {
      const x = 40 + rand() * 430, y = 40 + rand() * 50, rw = 60 + rand() * 120, rh = 8 + rand() * 14;
      const grd = g.createRadialGradient(x, y, 0, x, y, rw); grd.addColorStop(0, 'rgba(255,255,255,.55)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.save(); g.translate(x, y); g.scale(1, rh / rw); g.translate(-x, -y); g.fillStyle = grd; g.beginPath(); g.arc(x, y, rw, 0, Math.PI * 2); g.fill(); g.restore();
    }
    const tex = new THREE.CanvasTexture(c);
    const cmat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(.55, .28, .42), transparent: true, depthWrite: false, fog: false, opacity: .85 });
    for (const [az, el, w] of [[-.32, .06, 260], [.05, .085, 220], [-.12, .13, 160], [.35, .05, 240]]) {
      const cl = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), cmat);
      const d = new THREE.Vector3(Math.sin(az), el, -Math.cos(az)).normalize().multiplyScalar(420);
      cl.position.copy(d); cl.lookAt(0, d.y * .2, 0); cl.renderOrder = -8; group.add(cl);
    }
  }

  // ---------- the city, seen from ~20 floors up (round 5) ----------
  // One street grid (blocks BX × BZ, streets SW wide) shared by the ground shader, the buildings, the street lamps
  // and the traffic, so everything lines up. Near blocks are low (their snowy roofs are well below the window); the
  // heights climb with distance until a band of towers makes the skyline at eye level. Windows are computed in the
  // shader from world position and fade to their average brightness once a window is smaller than a pixel (no
  // shimmer). Everything hazes toward the horizon colour with distance.
  const HAZE = HORIZON.clone().multiplyScalar(.42).lerp(DUSK, .45);
  let cityMat = null;   // the city's building shader (the courtyard's buildings reuse it, so they match the city you flew over)
  const inPark = (x, z) => Math.hypot(x - POND.x, (z - POND.z) * 1.1) < PARK_R + 8;
  {
    const items = [];
    const near = (x, z) => Math.hypot(x, z);
    for (let bz = -1; bz > -60; bz--) {
      for (let bx = -40; bx <= 40; bx++) {
        const x0 = GRID.ox + bx * GRID.BX + GRID.SW / 2, z0 = GRID.oz + bz * GRID.BZ + GRID.SW / 2;   // block interior min corner
        const cxB = x0 + (GRID.BX - GRID.SW) / 2, czB = z0 + (GRID.BZ - GRID.SW) / 2;
        const dist = near(cxB, czB);
        if (dist > 3200 || Math.abs(cxB) > 260 + -czB * 1.25) continue;             // a wedge in front of the window
        if (inPark(cxB, czB)) continue;
        if (Math.abs(cxB) < 45 && czB > -30) continue;                               // our own block
        const lots = 1 + Math.floor(rand() * 3), lw = (GRID.BX - GRID.SW) / lots;
        for (let k = 0; k < lots; k++) {
          const sb = 1.5 + rand() * 3, w = lw - sb * 2, d = GRID.BZ - GRID.SW - (2 + rand() * 6);
          if (w < 6) continue;
          let h = 10 + Math.pow(rand(), 1.6) * 34;
          if (dist < 160) h = 8 + rand() * 18;                                      // the street below: low roofs
          else if (dist > 420) h *= 1 + (dist - 420) / 1100;
          const towerP = Math.min(.3, Math.max(.02, (dist - 260) / 1600));
          if (rand() < towerP) h = 60 + rand() * (dist < 700 ? 30 : 95);              // the skyline: towers around eye level (+63 m)
          if (Math.hypot(cxB - POND.x, czB - POND.z) < 340) h = Math.min(h, 22);     // round 7: a low-rise neighbourhood round the rink (the glide down is clear)
          const bxk = x0 + sb + k * lw + w / 2, bzk = z0 + (GRID.BZ - GRID.SW) / 2 + (rand() - .5) * 2;
          items.push({ x: bxk, z: bzk, w, d, h: Math.min(190, h) });
        }
      }
    }
    // our own tower: the lower storeys under the painted facade, its side walls and roof (seen on the rise)
    items.push({ x: 0, z: 16, w: 60, d: 38.5, h: FACADE_Y0 - GROUND, own: true });
    items.push({ x: -30.4, z: 16, w: .8, d: 38.5, h: 9.6 - GROUND }, { x: 30.4, z: 16, w: .8, d: 38.5, h: 9.6 - GROUND });
    items.push({ x: 0, z: 16, w: 61.6, d: 38.6, h: 10.3 - GROUND, roofOnly: true });
    const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, .5, 0);
    const mat = cityMat = new THREE.ShaderMaterial({
      fog: false,
      uniforms: { haze: { value: HAZE }, moonDir: { value: MOON_LIGHT }, frost: { value: new THREE.Color('#cdd8ec') }, uGround: { value: GROUND } },
      vertexShader: `varying vec3 vW; varying vec3 vN; varying float vSeed; varying float vDist;
        void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position,1.0); vW = w.xyz;
          vN = normalize(mat3(instanceMatrix) * normal);
          vec4 c = instanceMatrix * vec4(0.0,0.0,0.0,1.0); vSeed = fract(sin(dot(c.xz, vec2(12.9898,78.233)))*43758.5453);
          vec4 mv = viewMatrix * w; vDist = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 haze; uniform vec3 moonDir; uniform vec3 frost; uniform float uGround;
        varying vec3 vW; varying vec3 vN; varying float vSeed; varying float vDist;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        void main(){
          float moon = max(0.0, dot(vN, moonDir));
          vec3 col = vec3(0.022,0.026,0.06) + vec3(0.03,0.034,0.07) * moon;
          if (vN.y > 0.5) {                                   // snowy roof, moonlit
            col = frost * (0.05 + 0.1 * moon) + vec3(0.01, 0.012, 0.03);
          } else {
            vec2 fc = vec2(abs(vN.x) > 0.5 ? vW.z : vW.x, vW.y - uGround);
            vec2 cell = vec2(2.2, 3.3); vec2 id = floor(fc / cell); vec2 f = fract(fc / cell);
            float win = step(0.2, f.x) * step(f.x, 0.8) * step(0.28, f.y) * step(f.y, 0.78);
            float r = h(id + vSeed * 31.0);
            float lit = step(0.7 - vSeed * 0.2, r) * step(1.2, fc.y);
            vec3 warm = mix(vec3(2.1,1.3,0.55), vec3(1.5,1.42,1.25), step(0.88, h(id.yx + 3.1)));
            warm *= 0.5 + 0.6 * h(id * 1.7);
            vec3 pat = win * lit * warm + win * (1.0 - lit) * vec3(0.025,0.03,0.055);
            vec3 avg = 0.36 * (0.3 + vSeed * 0.2) * vec3(1.8,1.2,0.6) * 0.8;
            float px = max(fwidth(fc.x / cell.x), fwidth(fc.y / cell.y));
            col += mix(pat, avg, smoothstep(0.35, 1.0, px));
            col *= 0.75 + 0.25 * smoothstep(0.0, 12.0, vW.y - uGround);   // darker at street level
          }
          float fogK = 1.0 - exp(-max(0.0, vDist - 120.0) / 1500.0);
          col = mix(col, haze, clamp(fogK, 0.0, 0.92));
          gl_FragColor = vec4(col, 1.0); }`,
    });
    mat.extensions = { derivatives: true };
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    const m = new THREE.Matrix4();
    items.forEach((b, i) => { m.makeScale(b.w, b.roofOnly ? .7 : b.h, b.d); m.setPosition(b.x, b.roofOnly ? GROUND + b.h - .7 : GROUND, b.z); im.setMatrixAt(i, m); });
    im.frustumCulled = false;
    group.add(im);
    // rooftop clutter (water tanks, plant rooms) on some roofs
    const tops = items.filter((b) => !b.own && b.w > 8 && rand() < .45);
    const topIm = new THREE.InstancedMesh(geo, mat, tops.length);
    tops.forEach((b, i) => { const s = 3 + rand() * 4; m.makeScale(s, 2 + rand() * 3, s * (.7 + rand() * .6)); m.setPosition(b.x + (rand() - .5) * (b.w - s), GROUND + b.h, b.z + (rand() - .5) * (b.d - s)); topIm.setMatrixAt(i, m); });
    topIm.frustumCulled = false; group.add(topIm);
    // aviation lights on the towers
    const tall = items.filter((b) => b.h > 95);
    const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, .25, .2), fog: false });
    const reds = new THREE.InstancedMesh(new THREE.SphereGeometry(1.1, 8, 6), red, tall.length);
    tall.forEach((b, i) => reds.setMatrixAt(i, new THREE.Matrix4().makeTranslation(b.x, GROUND + b.h + 1.2, b.z)));
    group.add(reds);
    updaters.push((dt, t) => { if (reduced) return; const k = (Math.sin(t * 2.2) > .6) ? 3 : .35; red.color.setRGB(k, k * .08, k * .07); });
  }

  // ---------- ground: snowy blocks, dark streets with sodium pools, the park around the rink ----------
  const GRID_GLSL = `
    uniform vec4 uGrid;   // ox, oz, BX, BZ
    uniform float uSW;
    float streetD(float c, float o, float period){ float f = mod(c - o, period); return min(f, period - f); }   // distance to the nearest street centre`;
  const gridUniforms = () => ({ uGrid: { value: new THREE.Vector4(GRID.ox, GRID.oz, GRID.BX, GRID.BZ) }, uSW: { value: GRID.SW } });
  {
    const mat = new THREE.ShaderMaterial({
      fog: false,
      uniforms: { ...gridUniforms(), haze: { value: HAZE }, uPond: { value: new THREE.Vector2(POND.x, POND.z) }, uPark: { value: PARK_R }, snow: { value: new THREE.Color('#8e9bb8') } },
      vertexShader: `varying vec3 vW; varying float vDist; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vDist = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `${GRID_GLSL}
        uniform vec3 haze; uniform vec2 uPond; uniform float uPark; uniform vec3 snow; varying vec3 vW; varying float vDist;
        void main(){
          float dx = streetD(vW.x, uGrid.x, uGrid.z), dz = streetD(vW.z, uGrid.y, uGrid.w);
          float aa = max(fwidth(vW.x), fwidth(vW.z));
          float hw = uSW * 0.5;
          float sx = 1.0 - smoothstep(hw - aa, hw + aa, dx), sz = 1.0 - smoothstep(hw - aa, hw + aa, dz);
          float street = max(sx, sz);
          float park = 1.0 - smoothstep(uPark - 6.0, uPark + 6.0, length((vW.xz - uPond) * vec2(1.0, 1.1)));
          street *= 1.0 - park;
          // sodium pools every 26 m along both kerbs (period along the street, a soft falloff across it)
          float alongX = mod(vW.x - uGrid.x, 26.0) - 13.0, alongZ = mod(vW.z - uGrid.y, 26.0) - 13.0;
          float poolZ = exp(-(alongX * alongX) / 30.0) * exp(-pow(dz - hw + 1.5, 2.0) / 14.0);   // streets running along x
          float poolX = exp(-(alongZ * alongZ) / 30.0) * exp(-pow(dx - hw + 1.5, 2.0) / 14.0);
          float pools = max(poolZ, poolX);
          float far = smoothstep(500.0, 1800.0, vDist);
          pools = mix(pools, 0.35, far);                       // far away the pools merge into a glowing line
          vec3 col = snow * (0.13 + 0.03 * park);
          vec3 asphalt = vec3(0.02, 0.022, 0.035);
          col = mix(col, asphalt + vec3(1.0, 0.62, 0.26) * pools * 0.55, street);
          float fogK = 1.0 - exp(-max(0.0, vDist - 120.0) / 1400.0);
          col = mix(col, haze, clamp(fogK, 0.0, 0.97));
          gl_FragColor = vec4(col, 1.0); }`,
    });
    mat.extensions = { derivatives: true };
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), mat); ground.rotation.x = -Math.PI / 2; ground.position.y = GROUND - .02; ground.frustumCulled = false;
    group.add(ground);
  }
  // the square round the courtyard: the same snowy paving colour as the landing's plaza
  const plazaMesh = new THREE.Mesh(new THREE.CircleGeometry(PARK_R + 8, 48), flatMat({ color: srgb(55, 59, 76), polygonOffset: true, polygonOffsetFactor: -1 }));
  plazaMesh.rotation.x = -Math.PI / 2; plazaMesh.position.set(POND.x, GROUND + .005, POND.z); group.add(plazaMesh);

  // ---------- street lamps + traffic (points, sized by distance) ----------
  {
    const lamp = [], car = [];
    for (let k = -1; k > -46; k--) {                       // streets running along x (constant z)
      const z = GRID.oz + k * GRID.BZ, span = 260 + -z * 1.25;
      if (-z > 2400) break;
      for (let x = -span; x < span; x += 26) for (const side of [-1, 1]) if (!inPark(x, z)) lamp.push(x + (side > 0 ? 13 : 0), GROUND + 6, z + side * (GRID.SW / 2 - 1.5));
    }
    for (let k = -30; k <= 30; k++) {                      // streets running along z (constant x)
      const x = GRID.ox + k * GRID.BX;
      for (let z = -12; z > -2400; z -= 26) { if (Math.abs(x) > 260 + -z * 1.25) continue; for (const side of [-1, 1]) if (!inPark(x, z)) lamp.push(x + side * (GRID.SW / 2 - 1.5), GROUND + 6, z - (side > 0 ? 13 : 0)); }
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lamp, 3));
    const glow = T.glowTexture(32, 1.8);
    const pmat = (col, size) => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTex: { value: glow }, uCol: { value: col }, uSize: { value: size }, uPx: { value: 1 }, uTime: { value: 0 }, haze: { value: HAZE } },
      vertexShader: `attribute vec4 lane; uniform float uSize; uniform float uPx; uniform float uTime; varying float vA;
        void main(){ vec3 p = position;
          #ifdef MOVING
          float s = fract(lane.z + uTime * lane.w); p += vec3(lane.x, 0.0, lane.y) * (s - 0.5);
          #endif
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          float d = -mv.z; vA = clamp(1.0 - (d - 300.0) / 3200.0, 0.3, 1.0);
          gl_PointSize = clamp(uPx * uSize * 260.0 / d, 1.7, 14.0); }`,
      fragmentShader: `uniform sampler2D uTex; uniform vec3 uCol; varying float vA; void main(){ float a = texture2D(uTex, gl_PointCoord).r * vA; gl_FragColor = vec4(uCol * a, a); }`,
    });
    const lampMat = pmat(new THREE.Color(2.4, 1.45, .6), 4.5);
    const lamps = new THREE.Points(lg, lampMat); lamps.frustumCulled = false; group.add(lamps);
    // traffic: head/tail lights sliding along a few avenues (moving in the vertex shader, one draw call each)
    const heads = [], tails = [], laneH = [], laneT = [];
    const addLane = (x0, z0, dx, dz, n) => {
      for (let i = 0; i < n; i++) {
        const s = rand(), sp = (.006 + rand() * .006) * 600 / Math.hypot(dx, dz);
        heads.push(x0 + dx / 2 + (dz ? 1.5 : 0), GROUND + .8, z0 + dz / 2 + (dx ? 1.5 : 0)); laneH.push(dx, dz, s, sp);
        tails.push(x0 + dx / 2 - (dz ? 1.5 : 0), GROUND + .8, z0 + dz / 2 - (dx ? 1.5 : 0)); laneT.push(-dx, -dz, rand(), sp);
      }
    };
    for (const k of [-3, -1, 1, 2, 4]) { const x = GRID.ox + k * GRID.BX; addLane(x, -12, 0, -1900, 26); }
    for (const k of [-1, -4, -8, -13]) { const z = GRID.oz + k * GRID.BZ, span = 260 + -z * 1.25; addLane(-span, z, span * 2, 0, 22); }
    const mk = (pos, lane, col) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('lane', new THREE.Float32BufferAttribute(lane, 4));
      const m = pmat(col, 2.2); m.defines = { MOVING: 1 }; const p = new THREE.Points(g, m); p.frustumCulled = false; group.add(p); return m;
    };
    const hm = mk(heads, laneH, new THREE.Color(2.2, 2.0, 1.6)), tm = mk(tails, laneT, new THREE.Color(2.4, .3, .2));
    group.userData.cityPoints = [lampMat, hm, tm];
    updaters.push((dt, t) => { if (!reduced) { hm.uniforms.uTime.value = t; tm.uniforms.uTime.value = t; } });
  }

  // ---------- the moon pond: one rectangle textured with pond.js's canvas (round 7: the courtyard floor, rink and plaza) ----------
  const pondMat = new THREE.MeshBasicMaterial({ color: 0x0c1430, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });   // round 7: wins over the plaza disc at any distance
  pondMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', `${INV_TONE}\nvoid main() {`)
      .replace('#include <map_fragment>', '#include <map_fragment>\n\tdiffuseColor.rgb = invTone(diffuseColor.rgb);');
  };
  const pond = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), pondMat); pond.position.set(POND.x, POND.y, POND.z); pond.name = 'pond'; group.add(pond);
  const dims = { w: POND.size, d: POND.size, aspect: 1 };
  /** The courtyard's world rectangle follows the viewport aspect (area SCENE.area): w × d metres, canvas top = far side (−z). */
  function setPondAspect(aspect) {
    aspect = Math.min(3.5, Math.max(.3, aspect || 1));
    if (Math.abs(aspect - dims.aspect) < 1e-4 && pond.geometry.parameters?.width) return dims;
    const w = Math.sqrt(SCENE.area * aspect), d = Math.sqrt(SCENE.area / aspect); Object.assign(dims, { w, d, aspect });
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.parameters = { width: w, height: d };
    pond.geometry.dispose(); pond.geometry = g;
    return dims;
  }
  setPondAspect(1.6);
  const rink = buildRink(group, dims, () => cityMat);

  // ---------- snow ----------
  {
    const N = 2600, pos = new Float32Array(N * 3), sd = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = -26 + rand() * 46; pos[i * 3 + 1] = rand() * 46; pos[i * 3 + 2] = -3.6 - Math.pow(rand(), 1.3) * 80; sd[i] = rand(); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('sd', new THREE.BufferAttribute(sd, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uFade: { value: 1 }, uTex: { value: T.glowTexture(32, 1.6) } },
      vertexShader: `attribute float sd; uniform float uTime; uniform float uPx; varying float vA;
        void main(){ vec3 p = position; float sp = 0.5 + sd*0.8;
          p.y = mod(p.y - uTime*sp, 46.0) - 24.0;
          p.x += sin(uTime*0.4 + sd*40.0)*0.6; p.z += cos(uTime*0.3 + sd*30.0)*0.3;
          vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv;
          gl_PointSize = clamp(uPx * (0.9 + sd) * 60.0 / -mv.z, 1.0, 26.0);
          vA = 0.55; }`,
      fragmentShader: `uniform sampler2D uTex; uniform float uFade; varying float vA; void main(){ float a = texture2D(uTex, gl_PointCoord).r * vA * uFade; gl_FragColor = vec4(vec3(0.85,0.88,1.0)*a, a); }`,
    });
    const snow = new THREE.Points(geo, mat); snow.frustumCulled = false; group.add(snow);
    group.userData.snowMat = mat;
    updaters.push((dt, t) => { if (!reduced) mat.uniforms.uTime.value = t; });
  }

  // ---------- pond hookup ----------
  let pond$ = null, pondTex = null, lastUp = -1e9, texW = 0, texH = 0;
  function setPond(p) { pond$ = p; lastUp = -1e9; }
  /** Upload the pond canvas when it changed, the pond is on screen, it's in texture mode (or forced), ≤ ~15 Hz.
   *  A canvas size change (mode switch / resize) gets a fresh texture (WebGL2 texStorage is immutable). */
  function updatePond(visible = true, force = false, fast = false) {   // fast: no 15 Hz cap (the hand-off fills the screen)
    if (!pond$?.canvas) return false;
    const c = pond$.canvas, nowMs = performance.now();
    if (!force && (!visible || !pond$.dirty || pond$.mode !== 'texture' || (!fast && nowMs - lastUp < 66))) return false;
    if (!pondTex || c.width !== texW || c.height !== texH) {
      pondTex?.dispose();
      pondTex = new THREE.CanvasTexture(c); pondTex.colorSpace = THREE.SRGBColorSpace; pondTex.anisotropy = 8;
      texW = c.width; texH = c.height; pondMat.map = pondTex; pondMat.color.set(0xffffff); pondMat.needsUpdate = true;
    }
    pondTex.needsUpdate = true; pond$.dirty = false; lastUp = nowMs;
    return true;
  }

  return { group, updaters, anchors: { pond }, setPond, updatePond, setPondAspect, setRink: rink.set, rinkGroup: rink.group, dims, pondMat, moon, snowMat: group.userData.snowMat };
}

/** the renderer's tone-mapping exposure (world.js uses this too, so the inverse below always matches) */
export const EXPOSURE = 1.05;
/* round 13: inverse of three r170's NeutralToneMapping at EXPOSURE: Neutral(invTone(c)) = c for every colour Neutral can
   output (max channel ≤ .985), so the unlit pond comes out of the OutputPass with exactly the canvas's colours (the
   hand-off from the DOM pond doesn't shift). Neutral desaturates highlights, so a very bright, very saturated canvas
   colour (a lantern core: under 0.1% of the pond) has no exact preimage and comes out a little paler.
   Forward: e = c·exposure; u = e − offset(min e); above a peak of .76 the colour is compressed to newPeak and
   desaturated toward it. Undone here in reverse order: desaturation, compression, then the toe offset. */
const INV_TONE = `
vec3 invTone(vec3 y){
  const float S = 0.76, D = 0.24, DS = 0.15;
  y = clamp(y, 0.0, 0.985);
  vec3 u = y;
  float np = max(y.r, max(y.g, y.b));
  if (np >= S) {
    float p = D * D / (1.0 - np) - D + S;
    float g = 1.0 - 1.0 / (DS * (p - np) + 1.0);
    u = (y - np * g) / (1.0 - g) * (p / np);
  }
  float k = max(min(u.r, min(u.g, u.b)), 0.0), off = 0.04;
  if (k < 0.04) { float m = sqrt(k / 6.25); off = m - k; }
  return max(u + off, 0.0) / ${EXPOSURE.toFixed(4)};
}`;

/** A small scene for a PMREM env map of the night (used by the ice so it reflects moon + sky, not a white room). */
export function nightEnvScene() {
  const s = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMaterial()); s.add(sky);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(3, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 4.2, 3.6) }));
  moon.position.copy(MOON_DIR).multiplyScalar(40); s.add(moon);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(45, 45, 4, 48, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(.35, .22, .12), side: THREE.BackSide }));
  band.position.y = 1; s.add(band);
  return s;
}

/* ---------- round 7: the courtyard rink, as geometry ----------
   pond.js lays the courtyard out in canvas px for the landing's top-down camera (SCENE) and paints it; this builds the
   same layout in metres (s = depth / H metres per px, canvas y → world +z, canvas z → height). The plane under it is
   the pond canvas itself (ground, ice, floaters); the buildings use the city's own shader with the atlas-painted
   facades laid over their courtyard walls; the boards, posts, trees and lights are unlit (inverse tone map) so at the end
   of the flight the frame matches the canvas the landing then fades in. */
const srgb = (r, g, b) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
/** unlit, and its colour survives the tone map unchanged (the props match the canvas at the hand-off) */
function flatMat(opts) {
  const m = new THREE.MeshBasicMaterial(opts);
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `${INV_TONE}\nvoid main() {`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.rgb = invTone(diffuseColor.rgb);');
  };
  m.customProgramCacheKey = () => 'flat-invTone';
  return m;
}
/** additive glow points sized in metres (so at the landing pose they're the canvas's dot sizes) */
function glowPoints(list, tex) {   // list: [x, y, z, sizeMetres, r, g, b] (linear tint, premultiplied by its alpha)
  const n = list.length, pos = new Float32Array(n * 3), size = new Float32Array(n), tint = new Float32Array(n * 3);
  list.forEach((p, i) => { pos.set(p.slice(0, 3), i * 3); size[i] = p[3]; tint.set(p.slice(4, 7), i * 3); });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('size', new THREE.BufferAttribute(size, 1)); geo.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTex: { value: tex }, uHalfH: { value: 400 } },
    vertexShader: `attribute float size; attribute vec3 tint; uniform float uHalfH; varying vec3 vT;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(size * projectionMatrix[1][1] * uHalfH / -mv.z, 1.0, 400.0); vT = tint; }`,
    fragmentShader: `uniform sampler2D uTex; varying vec3 vT; void main(){ float a = texture2D(uTex, gl_PointCoord).a; gl_FragColor = vec4(vT * a, a); }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
  pts.onBeforeRender = (r) => { const rt = r.getRenderTarget(); if (rt) mat.uniforms.uHalfH.value = rt.height / 2; };
  return pts;
}
function buildRink(parent, dims, getCity) {
  const group = new THREE.Group(); group.name = 'rink'; parent.add(group);
  const glow = T.glowTexture(64, 2.4);
  let key = '', owned = [];
  const own = (x) => { owned.push(x); return x; };
  function clear() { for (const o of owned) o.dispose?.(); owned = []; group.clear(); }
  function set(L) {
    if (!L) return false;
    const k = `${L.ver}|${L.W}x${L.H}`; if (k === key) return false; key = k; clear();
    const s = dims.d / L.H, X = (x) => POND.x + (x - L.W / 2) * s, Z = (y) => POND.z + (y - L.H / 2) * s, Y = (z) => POND.y + z * s;
    const m = L.pxm * s;   // = 1: canvas metres are world metres
    // buildings: boxes in the city's shader (snowy roofs, lit windows), the atlas facades over their courtyard walls
    const box = own(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0)), mtx = new THREE.Matrix4();
    const im = new THREE.InstancedMesh(box, getCity(), L.buildings.length);
    L.buildings.forEach((b, i) => { mtx.makeScale((b.x1 - b.x0) * s, b.h * s + (POND.y - GROUND), (b.y1 - b.y0) * s); mtx.setPosition(X((b.x0 + b.x1) / 2), GROUND, Z((b.y0 + b.y1) / 2)); im.setMatrixAt(i, mtx); });
    im.frustumCulled = false; group.add(im);
    const h = L.hut, hutM = own(flatMat({ color: srgb(48, 40, 38) }));
    const hut = new THREE.Mesh(box, hutM); hut.scale.set((h.x1 - h.x0) * s, h.h * s, (h.y1 - h.y0) * s); hut.position.set(X((h.x0 + h.x1) / 2), POND.y, Z((h.y0 + h.y1) / 2)); group.add(hut);
    const atlas = own(new THREE.CanvasTexture(L.atlas)); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8;
    const AW = L.atlas.width, AH = L.atlas.height, pos = [], uv = [];
    const quad = (p00, p10, p01, p11, t) => {   // top-left, top-right, bottom-left, bottom-right
      const u0 = t.x / AW, u1 = (t.x + t.w) / AW, v0 = 1 - t.y / AH, v1 = 1 - (t.y + t.h) / AH;
      pos.push(...p00, ...p01, ...p10, ...p10, ...p01, ...p11); uv.push(u0, v0, u0, v1, u1, v0, u1, v0, u0, v1, u1, v1);
    };
    for (const f of L.faces) {
      const ox = f.n[0] * .03, oz = f.n[1] * .03, ax = X(f.A[0]) + ox, az = Z(f.A[1]) + oz, bx = X(f.B[0]) + ox, bz = Z(f.B[1]) + oz;
      quad([ax, Y(f.z1), az], [bx, Y(f.z1), bz], [ax, Y(f.z0), az], [bx, Y(f.z0), bz], f.tex);
    }
    for (const rf of L.roofs) { const y = Y(rf.z) + .03; quad([X(rf.x0), y, Z(rf.y0)], [X(rf.x1), y, Z(rf.y0)], [X(rf.x0), y, Z(rf.y1)], [X(rf.x1), y, Z(rf.y1)], rf.tex); }
    const fg = own(new THREE.BufferGeometry()); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    group.add(new THREE.Mesh(fg, own(flatMat({ map: atlas, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))));
    // boards: inner face (moonlit toward the bottom of the frame, like the canvas gradient), kick plate, cap rail
    {
      const bc = L.boardCol, I = L.ice, mid = bc.dark.map((v, i) => v + (bc.lit[i] - v) * .55), t = L.boards.t, hb = L.boards.h, kick = .26 * L.pxm;
      const mixc = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u), c3 = (c) => srgb(c[0], c[1], c[2]);
      const wallAt = (y) => { const u = Math.min(1, Math.max(0, (y - I.y0) / (I.y1 - I.y0))); return u < .55 ? mixc(bc.dark, mid, u / .55) : mixc(mid, bc.lit, (u - .55) / .45); };
      const P = [], Cc = [], pts = L.rinkPts(0, 4);
      const q4 = (a, b, c, d, ca, cb) => { P.push(...a, ...c, ...b, ...b, ...c, ...d); for (const col of [ca, ca, cb, cb, ca, cb]) Cc.push(col.r, col.g, col.b); };
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length], px = X(p[0]), pz = Z(p[1]), qx = X(q[0]), qz = Z(q[1]);
        const pox = X(p[0] + p[2] * t), poz = Z(p[1] + p[3] * t), qox = X(q[0] + q[2] * t), qoz = Z(q[1] + q[3] * t);
        const wp = wallAt(p[1]), wq = wallAt(q[1]), kp = c3(mixc(wp, bc.kick, .85)), kq = c3(mixc(wq, bc.kick, .85));
        q4([px, Y(kick), pz], [qx, Y(kick), qz], [px, Y(0), pz], [qx, Y(0), qz], kp, kq);
        q4([px, Y(hb), pz], [qx, Y(hb), qz], [px, Y(kick), pz], [qx, Y(kick), qz], c3(wp), c3(wq));
        q4([pox, Y(hb), poz], [qox, Y(hb), qoz], [px, Y(hb), pz], [qx, Y(hb), qz], c3(bc.cap), c3(bc.cap));
        q4([pox, Y(hb), poz], [qox, Y(hb), qoz], [pox, Y(0), poz], [qox, Y(0), qoz], c3(bc.dark), c3(bc.dark));
      }
      const g = own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
      group.add(new THREE.Mesh(g, own(flatMat({ vertexColors: true, side: THREE.DoubleSide }))));
    }
    // lamp posts + heads
    const dark = own(flatMat({ color: srgb(40, 34, 36) })), lit = [];
    {
      const post = own(new THREE.CylinderGeometry(.05, .08, 1, 6).translate(0, .5, 0)), head = own(new THREE.SphereGeometry(.17, 10, 8));
      const pm = new THREE.InstancedMesh(post, dark, L.lamps.length), hm = new THREE.InstancedMesh(head, own(flatMat({ color: srgb(251, 231, 181) })), L.lamps.length);
      L.lamps.forEach((l, i) => { mtx.makeScale(1, (l.h - .2 * L.pxm) * s, 1); mtx.setPosition(X(l.x), POND.y, Z(l.y)); pm.setMatrixAt(i, mtx); mtx.makeTranslation(X(l.x), Y(l.h), Z(l.y)); hm.setMatrixAt(i, mtx); });
      group.add(pm, hm);
      const lan = srgb(245, 196, 106), crm = srgb(251, 231, 181);
      for (const l of L.lamps) lit.push([X(l.x), Y(l.h), Z(l.y), 5.5 * m, lan.r * .3, lan.g * .3, lan.b * .3], [X(l.x), Y(l.h), Z(l.y), 1.3 * m, crm.r * .9, crm.g * .9, crm.b * .9]);
      for (const f of L.festoons) for (let i = 1; i < f.length - 1; i++) { const [x, y, z] = f[i]; lit.push([X(x), Y(z), Z(y), .5 * m, crm.r * .85, crm.g * .75, crm.b * .55]); }
      for (const t of L.trees) { lit.push([X(t.x), Y(4.4 * L.pxm), Z(t.y), 7 * m, lan.r * .08, lan.g * .08, lan.b * .08]); for (const [x, y, z] of t.bulbs) lit.push([X(x), Y(z), Z(y), .36 * m, lan.r * .7, lan.g * .6, lan.b * .45]); }
    }
    // festoon wires
    {
      const P = [];
      for (const f of L.festoons) for (let i = 0; i < f.length - 1; i++) { const [x0, y0, z0] = f[i], [x1, y1, z1] = f[i + 1]; P.push(X(x0), Y(z0), Z(y0), X(x1), Y(z1), Z(y1)); }
      const g = own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      group.add(new THREE.LineSegments(g, own(new THREE.LineBasicMaterial({ color: srgb(10, 12, 26), transparent: true, opacity: .6 }))));
    }
    // bare trees: tapered limbs, merged
    {
      const geos = [], up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), dir = new THREE.Vector3(), qn = new THREE.Quaternion();
      for (const t of L.trees) for (const sg of t.segs) {
        a.set(X(sg[0]), Y(sg[2]), Z(sg[1])); b.set(X(sg[3]), Y(sg[5]), Z(sg[4])); dir.subVectors(b, a); const len = dir.length(); if (len < 1e-3) continue;
        const c = new THREE.CylinderGeometry(sg[7] * s / 2, sg[6] * s / 2, len, 5, 1, true); c.deleteAttribute('uv');
        qn.setFromUnitVectors(up, dir.normalize()); c.applyQuaternion(qn); c.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); geos.push(c);
      }
      if (geos.length) { const g = own(mergeGeometries(geos, false)); geos.forEach((x) => x.dispose()); group.add(new THREE.Mesh(g, own(flatMat({ color: srgb(30, 26, 28) })))); }
    }
    const gp = glowPoints(lit, glow); own(gp.geometry); own(gp.material); group.add(gp);
    return true;
  }
  return { group, set };
}
