// PROTOTYPE — the night outside the window: sky dome (gradient + moon halo), twinkling star points, a big moon,
// dusky clouds, an instanced city skyline (windows computed in the shader from world position, so no stretched
// textures), a snowy park with fir trees, lamp posts, and the frozen pond where the ice drawing + skater live.
// Ground is y = -4 (the room is a floor up). Pond centre (-2.5, -4, -70), a 24 m rounded square.
import * as THREE from 'three';
import * as T from './textures.js';

const { rand } = T;
export const POND = { x: -2.5, y: -3.96, z: -70, size: 24, corner: 4.5 };
export const MOON_DIR = new THREE.Vector3(-62, 37, -288).normalize();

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
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), skyMaterial()); sky.renderOrder = -10; sky.frustumCulled = false;
  group.add(sky);
  {
    const N = 2200, pos = new Float32Array(N * 3), sd = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const u = rand(), v = Math.pow(rand(), .8); // bias toward horizon a little less
      const th = u * Math.PI * 2, el = Math.asin(.03 + v * .97);
      const r = 520; pos[i * 3] = Math.cos(el) * Math.cos(th) * r; pos[i * 3 + 1] = Math.sin(el) * r; pos[i * 3 + 2] = Math.cos(el) * Math.sin(th) * r;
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

  // ---------- moon + halo ----------
  const moonPos = MOON_DIR.clone().multiplyScalar(300);
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(19, 19), new THREE.MeshBasicMaterial({ map: T.moonTexture(), color: new THREE.Color(2.4, 2.3, 2.05), transparent: true, depthWrite: false, fog: false }));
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

  // ---------- city skyline ----------
  {
    const items = [];
    const park = (x, z) => Math.abs(x - POND.x) < 48 && z > -112 && z < -28;
    for (let i = 0; i < 520; i++) {
      const z = -40 - Math.pow(rand(), .7) * 260, x = (rand() - .5) * 560;
      if (park(x, z) || z > -40) continue;
      const far = (-z - 40) / 260;
      let h = 4 + Math.pow(rand(), 2.2) * 13 * (0.5 + far * 1.2);
      if (z > -100) h = 4 + rand() * 5;
      else if (rand() < .03) h = 22 + rand() * 10;
      const w = 6 + rand() * 9, d = 6 + rand() * 9;
      items.push({ x, z, w, d, h });
    }
    const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, .5, 0);
    const mat = new THREE.ShaderMaterial({
      fog: false,
      uniforms: { haze: { value: N2.clone().lerp(DUSK, .5) }, uTime: { value: 0 } },
      vertexShader: `varying vec3 vW; varying vec3 vN; varying float vSeed; varying float vDist;
        void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position,1.0); vW = w.xyz;
          vN = normalize(mat3(instanceMatrix) * normal);
          vec4 c = instanceMatrix * vec4(0.0,0.0,0.0,1.0); vSeed = fract(sin(dot(c.xz, vec2(12.9898,78.233)))*43758.5453);
          vec4 mv = viewMatrix * w; vDist = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 haze; varying vec3 vW; varying vec3 vN; varying float vSeed; varying float vDist;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        void main(){
          vec3 base = vec3(0.025,0.03,0.07) + vec3(0.03,0.035,0.07) * max(0.0, dot(vN, normalize(vec3(-0.3,0.5,0.8))));
          vec3 col = base;
          if (abs(vN.y) < 0.5) {
            vec2 fc = vec2(abs(vN.x) > 0.5 ? vW.z : vW.x, vW.y + 4.0);
            vec2 cell = vec2(1.7, 2.3); vec2 id = floor(fc / cell); vec2 f = fract(fc / cell);
            float win = step(0.22, f.x) * step(f.x, 0.78) * step(0.25, f.y) * step(f.y, 0.75);
            float r = h(id + vSeed * 31.0);
            float lit = step(0.64 - vSeed * 0.18, r);
            vec3 warm = mix(vec3(2.2,1.35,0.55), vec3(1.6,1.5,1.3), step(0.9, h(id.yx + 3.1)));
            warm *= 0.55 + 0.6 * h(id * 1.7);
            col += win * lit * warm;
            col += win * (1.0 - lit) * vec3(0.03,0.035,0.06);
          }
          float fogK = smoothstep(80.0, 340.0, vDist) * 0.6;
          col = mix(col, haze * 0.55, fogK);
          gl_FragColor = vec4(col, 1.0); }`,
    });
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    const m = new THREE.Matrix4();
    items.forEach((b, i) => { m.makeScale(b.w, b.h, b.d); m.setPosition(b.x, -4, b.z); im.setMatrixAt(i, m); });
    group.add(im);
    // aviation lights on the tallest towers
    const tall = items.filter((b) => b.h > 21).slice(0, 8);
    const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, .25, .2) });
    const reds = new THREE.InstancedMesh(new THREE.SphereGeometry(.45, 8, 6), red, tall.length);
    tall.forEach((b, i) => reds.setMatrixAt(i, new THREE.Matrix4().makeTranslation(b.x, b.h - 3.6, b.z)));
    group.add(reds);
    updaters.push((dt, t) => { if (reduced) return; const k = (Math.sin(t * 2.2) > .6) ? 3 : .35; red.color.setRGB(k, k * .08, k * .07); });
  }

  // ---------- ground + park ----------
  const snowMat = new THREE.MeshStandardMaterial({ color: 0x55607e, roughness: .95 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), snowMat); ground.rotation.x = -Math.PI / 2; ground.position.y = -4.02; group.add(ground);
  const parkMat = new THREE.MeshStandardMaterial({ map: T.parkTexture(), roughness: .95, polygonOffset: true, polygonOffsetFactor: -1, color: 0x8390ad });
  const parkGeo = new THREE.CircleGeometry(60, 48);
  const parkMesh = new THREE.Mesh(parkGeo, parkMat); parkMesh.rotation.x = -Math.PI / 2; parkMesh.position.set(POND.x, -4.0, POND.z); group.add(parkMesh);

  // fir trees with snow caps (two instanced meshes)
  {
    const pts = [];
    for (let i = 0; i < 400 && pts.length < 90; i++) {
      const a = rand() * Math.PI * 2, r = 20 + Math.pow(rand(), .8) * 38;
      const x = POND.x + Math.cos(a) * r, z = POND.z + Math.sin(a) * r * .9;
      if (z > -16) continue;
      if (z > POND.z + 10 && Math.abs(x - POND.x) < 34) continue; // keep the window → pond sightline clear
      if (Math.abs(Math.hypot((x - POND.x), (z - POND.z) * 1.15 / .9) - 60 * .2 * 2) < 2.5) continue; // keep the ring path clear
      pts.push({ x, z, s: .8 + rand() * .9 });
    }
    const coneA = new THREE.ConeGeometry(1.6, 4.2, 9); coneA.translate(0, 2.1 + .6, 0);
    const coneB = new THREE.ConeGeometry(1.1, 2.6, 9); coneB.translate(0, 4.2 + .6, 0);
    const fir = new THREE.MeshStandardMaterial({ color: 0x23392f, roughness: .9, flatShading: true });
    const snowCap = new THREE.MeshStandardMaterial({ color: 0xdfe6f5, roughness: .8, flatShading: true });
    const A = new THREE.InstancedMesh(coneA, fir, pts.length), B = new THREE.InstancedMesh(coneB, snowCap, pts.length);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(.18, .22, 1.2, 6).translate(0, .6, 0), new THREE.MeshStandardMaterial({ color: 0x3a2a24 }), pts.length);
    const m = new THREE.Matrix4(), bulbs = [];
    pts.forEach((p, i) => {
      m.makeScale(p.s, p.s, p.s); m.setPosition(p.x, -4, p.z); A.setMatrixAt(i, m); B.setMatrixAt(i, m); trunk.setMatrixAt(i, m);
      if (i % 4 === 0) for (let k = 0; k < 26; k++) { // a few trees wrapped in warm lights
        const hh = rand() * 4.6, rr = (1.6 - hh / 4.6 * 1.4) * p.s, a = hh * 4.2 + k;
        bulbs.push(p.x + Math.cos(a) * rr, -4 + (.6 + hh) * p.s, p.z + Math.sin(a) * rr);
      }
    });
    group.add(A, B, trunk);
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bulbs, 3));
    const bm = new THREE.PointsMaterial({ color: new THREE.Color(3, 2, .9), size: 2.2, sizeAttenuation: false, transparent: true, depthWrite: false, map: T.glowTexture(32, 2), blending: THREE.AdditiveBlending });
    group.add(new THREE.Points(bg, bm));
  }

  // lamp posts around the pond with warm pools of light on the snow
  {
    const N = 10, posts = [], glowGeo = new THREE.PlaneGeometry(7, 7); glowGeo.rotateX(-Math.PI / 2);
    const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(.08, .1, 3.6, 6).translate(0, 1.8, 0), new THREE.MeshStandardMaterial({ color: 0x1d1f28, metalness: .6, roughness: .4 }), N);
    const head = new THREE.InstancedMesh(new THREE.SphereGeometry(.28, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 3, 1.4) }), N);
    const pool = new THREE.InstancedMesh(glowGeo, new THREE.MeshBasicMaterial({ map: T.glowTexture(64, 2), color: new THREE.Color(.55, .36, .16), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), N);
    const m = new THREE.Matrix4();
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2 + .2, x = POND.x + Math.cos(a) * 15.5, z = POND.z + Math.sin(a) * 15.5;
      m.makeTranslation(x, -4, z); post.setMatrixAt(i, m);
      m.makeTranslation(x, -.3, z); head.setMatrixAt(i, m);
      m.makeTranslation(x, -3.95, z); pool.setMatrixAt(i, m);
    }
    group.add(post, head, pool);
  }

  // ---------- the pond: ice (physical), the drawing overlay, snowbank rim ----------
  const S = POND.size / 2, R = POND.corner;
  const shape = new THREE.Shape();
  shape.moveTo(-S + R, -S); shape.lineTo(S - R, -S); shape.quadraticCurveTo(S, -S, S, -S + R); shape.lineTo(S, S - R); shape.quadraticCurveTo(S, S, S - R, S);
  shape.lineTo(-S + R, S); shape.quadraticCurveTo(-S, S, -S, S - R); shape.lineTo(-S, -S + R); shape.quadraticCurveTo(-S, -S, -S + R, -S);
  const iceGeo = new THREE.ShapeGeometry(shape, 12);
  { const uv = iceGeo.attributes.uv, p = iceGeo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / POND.size + .5, p.getY(i) / POND.size + .5); }
  iceGeo.rotateX(-Math.PI / 2);
  const iceT = T.iceTextures();
  const iceMat = new THREE.MeshPhysicalMaterial({
    color: 0x445479, roughness: .5, roughnessMap: iceT.roughness, metalness: 0, clearcoat: 1, clearcoatRoughness: .06,
    emissiveMap: iceT.glints, emissive: 0xb8c8ff, emissiveIntensity: .7, envMapIntensity: .9, specularIntensity: 1,
  });
  const ice = new THREE.Mesh(iceGeo, iceMat); ice.position.set(POND.x, POND.y, POND.z); ice.name = 'ice'; group.add(ice);

  const drawMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 1.85, 1.5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 });
  const drawing = new THREE.Mesh(iceGeo, drawMat); drawing.position.set(POND.x, POND.y + .01, POND.z); drawing.renderOrder = 1; drawing.visible = false; group.add(drawing);

  const rimShape = new THREE.Shape(); const o = S + 1.4, oR = R + 1.4;
  rimShape.moveTo(-o + oR, -o); rimShape.lineTo(o - oR, -o); rimShape.quadraticCurveTo(o, -o, o, -o + oR); rimShape.lineTo(o, o - oR); rimShape.quadraticCurveTo(o, o, o - oR, o);
  rimShape.lineTo(-o + oR, o); rimShape.quadraticCurveTo(-o, o, -o, o - oR); rimShape.lineTo(-o, -o + oR); rimShape.quadraticCurveTo(-o, -o, -o + oR, -o);
  rimShape.holes.push(new THREE.Path(shape.getPoints(16).reverse()));
  const rimGeo = new THREE.ExtrudeGeometry(rimShape, { depth: .25, bevelEnabled: true, bevelThickness: .25, bevelSize: .5, bevelSegments: 4, curveSegments: 12 });
  rimGeo.rotateX(-Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, new THREE.MeshStandardMaterial({ color: 0x9aa5c0, roughness: .9 })); rim.position.set(POND.x, -4.15, POND.z); group.add(rim);

  // ---------- the skater ----------
  const skater = makeSkater(); skater.group.position.set(POND.x, POND.y, POND.z); group.add(skater.group);

  // ---------- snow ----------
  {
    const N = 2600, pos = new Float32Array(N * 3), sd = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = -26 + rand() * 46; pos[i * 3 + 1] = rand() * 22; pos[i * 3 + 2] = -3.6 - Math.pow(rand(), 1.3) * 80; sd[i] = rand(); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('sd', new THREE.BufferAttribute(sd, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uTex: { value: T.glowTexture(32, 1.6) } },
      vertexShader: `attribute float sd; uniform float uTime; uniform float uPx; varying float vA;
        void main(){ vec3 p = position; float sp = 0.5 + sd*0.8;
          p.y = mod(p.y - uTime*sp, 22.0) - 4.0;
          p.x += sin(uTime*0.4 + sd*40.0)*0.6; p.z += cos(uTime*0.3 + sd*30.0)*0.3;
          vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv;
          gl_PointSize = clamp(uPx * (0.9 + sd) * 60.0 / -mv.z, 1.0, 26.0);
          vA = 0.55 * smoothstep(0.0, 1.5, p.y + 4.0); }`,
      fragmentShader: `uniform sampler2D uTex; varying float vA; void main(){ float a = texture2D(uTex, gl_PointCoord).r * vA; gl_FragColor = vec4(vec3(0.85,0.88,1.0)*a, a); }`,
    });
    const snow = new THREE.Points(geo, mat); snow.frustumCulled = false; group.add(snow);
    group.userData.snowMat = mat;
    updaters.push((dt, t) => { if (!reduced) mat.uniforms.uTime.value = t; });
  }

  // ---------- ice hookup ----------
  let ice$ = null, iceTex = null, lastUp = -1e9;
  const tmp = new THREE.Vector3();
  function setIce(i) {
    ice$ = i; if (!i?.canvas) return;
    iceTex = new THREE.CanvasTexture(i.canvas); iceTex.colorSpace = THREE.SRGBColorSpace; iceTex.anisotropy = 8;
    drawMat.map = iceTex; drawMat.needsUpdate = true; drawing.visible = true;
  }
  /** returns true if anything visible changed this frame. `visible` = the pond is on screen for this camera (world
   *  decides); off-screen the 1024² canvas isn't re-uploaded at all, on-screen uploads are capped at ~15 Hz. The
   *  canvas stays dirty while skipped, so the first visible frame uploads the latest drawing. Mipmaps are kept on
   *  purpose: the pond is seen at grazing angles (and tiny through the window), where thin gold lines alias without them. */
  function updateIce(dt, t, visible = true) {
    if (!ice$) return false;
    let changed = false;
    const nowMs = performance.now();
    if (ice$.dirty && iceTex && visible && nowMs - lastUp >= 66) { iceTex.needsUpdate = true; ice$.dirty = false; lastUp = nowMs; changed = true; }
    const pen = ice$.pen;
    if (pen) {
      tmp.set(POND.x + (pen.x - .5) * POND.size, POND.y, POND.z + (pen.y - .5) * POND.size);
      if (visible && tmp.distanceToSquared(skater.group.position) > 1e-6) changed = true;
      skater.place(tmp, pen.angle ?? 0, pen.speed ?? .5, dt, t, reduced);
    }
    return changed;
  }

  return { group, updaters, anchors: { pond: ice }, setIce, updateIce, skater, iceMat, moon };
}

/** Small layered skater: navy coat, dusty-pink skirt, cream beanie + pom, gold scarf; legs push alternately. */
function makeSkater() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const S = 1.55; body.scale.setScalar(S);
  const coat = new THREE.MeshStandardMaterial({ color: 0x2b3358, roughness: .7 });
  const skirt = new THREE.MeshStandardMaterial({ color: 0xd99aa8, roughness: .8 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xf0cdb6, roughness: .6 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xf3ead8, roughness: .9 });
  const scarf = new THREE.MeshStandardMaterial({ color: 0xe8b04f, roughness: .7, emissive: 0x5a3a08, emissiveIntensity: .5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1c24, roughness: .5 });
  const blade = new THREE.MeshStandardMaterial({ color: 0xdfe6f0, metalness: 1, roughness: .2 });
  const add = (geo, mat, x, y, z, p = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); p.add(m); return m; };
  add(new THREE.CapsuleGeometry(.13, .28, 4, 10), coat, 0, .82, 0);
  add(new THREE.ConeGeometry(.24, .3, 14, 1, true), skirt, 0, .6, 0).material.side = THREE.DoubleSide;
  add(new THREE.SphereGeometry(.11, 16, 12), skin, 0, 1.15, 0);
  add(new THREE.SphereGeometry(.118, 16, 10, 0, Math.PI * 2, 0, Math.PI * .55), cream, 0, 1.17, 0);
  add(new THREE.SphereGeometry(.045, 10, 8), cream, 0, 1.3, 0);
  add(new THREE.TorusGeometry(.1, .035, 8, 16), scarf, 0, 1.03, 0).rotation.x = Math.PI / 2;
  const tail = add(new THREE.BoxGeometry(.05, .2, .02), scarf, .04, .95, -.11); tail.rotation.x = .5;
  const arms = [];
  for (const sx of [-1, 1]) { const a = add(new THREE.CapsuleGeometry(.04, .3, 4, 8), coat, sx * .17, .85, 0); a.rotation.z = sx * .7; arms.push(a); }
  const legs = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(sx * .07, .5, 0); body.add(leg);
    add(new THREE.CapsuleGeometry(.04, .36, 4, 8), dark, 0, -.22, 0, leg);
    add(new THREE.BoxGeometry(.07, .06, .16), cream, 0, -.45, .02, leg);
    add(new THREE.BoxGeometry(.01, .03, .22), blade, 0, -.49, .02, leg);
    legs.push(leg);
  }
  // a warm glow under the skater so they read from across the room
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: T.glowTexture(64, 2.4), color: new THREE.Color(.9, .62, .25), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.position.y = .03; g.add(glow);
  g.traverse((o) => { if (o.isMesh && o !== glow) o.castShadow = false; });

  let heading = 0, phase = 0, lean = 0, init = false;
  return {
    group: g,
    place(p, angle, speed, dt, t, reduced) {
      g.position.copy(p);
      const target = Math.atan2(Math.cos(angle), Math.sin(angle)); // rink angle (canvas, y down) → world yaw
      if (!init) { heading = target; init = true; }
      let d = target - heading; d = Math.atan2(Math.sin(d), Math.cos(d));
      const k = reduced ? 1 : 1 - Math.exp(-dt * 8); heading += d * k;
      body.rotation.y = heading;
      lean += ((-d * 2.2) - lean) * (reduced ? 1 : 1 - Math.exp(-dt * 4));
      body.rotation.z = THREE.MathUtils.clamp(lean, -.35, .35);
      if (!reduced) phase += dt * (2 + speed * 3);
      const s = Math.sin(phase);
      legs[0].rotation.x = s * .35; legs[1].rotation.x = -s * .35;
      legs[0].rotation.z = Math.max(0, s) * .25; legs[1].rotation.z = -Math.max(0, -s) * .25;
      arms[0].rotation.x = -s * .3; arms[1].rotation.x = s * .3;
      body.position.y = Math.abs(s) * .02;
    },
  };
}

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
