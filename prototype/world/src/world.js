// PROTOTYPE — the one continuous 3D world (three r170). Owns: renderer + post (bloom, vignette/grain), the room,
// the outside, the camera rig between stations, the ONE rAF loop (world.tick), picking on the hub, rectFor().
//
// Camera rig: each station is {position, target, fov, lens-shift}. Lens shift writes the projection matrix's
// off-axis terms (e[8], e[9]) so the station's subject sits beside/above the DOM panel without rotating the view.
// Moves ease along a gentle curve: inside↔inside is a quadratic Bézier bowed toward the room centre; crossing the
// window threads a Catmull-Rom spline through two waypoints either side of the glass. Reduced motion → instant cut
// under a short CSS veil crossfade, every pending step guarded by a navigation token (no racing timeouts).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildRoom, ROOM } from './world/room.js';
import { buildOutside, nightEnvScene, POND } from './world/outside.js';

const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
// d = desktop / landscape, m = portrait phone (panel sits in the lower ~58%, so the subject is shifted up)
export const STATIONS = {
  hub: { d: { p: [.15, 1.74, 2.5], t: [-.5, 1.45, -3], fov: 50, s: [0, -.02] }, m: { p: [-.35, 1.7, 3.25], t: [-.6, 1.55, -3], fov: 68, s: [0, .1] } },
  planner: { d: { p: [-.95, 1.72, -.25], t: [.95, .95, -2.65], fov: 46, s: [-.42, 0] }, m: { p: [.15, 2.0, .45], t: [.8, .95, -2.6], fov: 62, s: [0, .52] } },
  notes: { d: { p: [-2.3, 1.55, -.3], t: [-2.95, 1.25, -2.85], fov: 46, s: [.42, 0] }, m: { p: [-2.75, 1.6, .55], t: [-3.15, 1.3, -2.8], fov: 60, s: [0, .52] } },
  outside: { d: { p: [POND.x, 21, POND.z + 10.5], t: [POND.x, POND.y, POND.z - .5], fov: 48, s: [.14, .02] }, m: { p: [POND.x, 30, POND.z + 16], t: [POND.x, POND.y, POND.z - 1], fov: 62, s: [0, .42] } },
};
const WIN_IN = new THREE.Vector3(-.6, 1.85, -2.2), WIN_OUT = new THREE.Vector3(-.6, 1.55, -5.2);
const ROOM_MID = new THREE.Vector3(.2, 1.8, .9);
/** prefers-reduced-motion, or ?reduced in the URL (prototype debug switch for verifying the reduced path). */
export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).has('reduced');
const easeInOut = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

export function createWorld(host, { store, ice } = {}) {
  const reduced = prefersReducedMotion();
  // ---------- renderer ----------
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', alpha: false });
  const pr = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(pr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  const canvas = renderer.domElement; canvas.className = 'world-canvas'; canvas.setAttribute('aria-hidden', 'true'); canvas.tabIndex = -1;
  host.appendChild(canvas);

  const scene = new THREE.Scene(); scene.background = new THREE.Color('#060a18');
  const camera = new THREE.PerspectiveCamera(50, 1, .03, 1500);

  // ---------- environment ----------
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .1;
  const nightEnv = pmrem.fromScene(nightEnvScene(), .02).texture;

  // ---------- content ----------
  const room = buildRoom({ reduced });
  const outside = buildOutside({ reduced });
  scene.add(room.root, outside.group);
  outside.iceMat.envMap = nightEnv;

  // ---------- lights (key = moon upper-left through the window, fill = lamp + candle, rim = fairy lights) ----------
  const moon = new THREE.DirectionalLight(0xa9bcff, 1.25);
  moon.position.set(-4.6, 7.4, -10.5); moon.target.position.set(-.3, .6, -1);
  moon.castShadow = true; moon.shadow.mapSize.set(1024, 1024);
  Object.assign(moon.shadow.camera, { left: -5, right: 5, top: 4.5, bottom: -4.5, near: 2, far: 24 });
  moon.shadow.bias = -.0004; moon.shadow.normalBias = .03; moon.shadow.radius = 3;
  scene.add(moon, moon.target);
  scene.add(new THREE.HemisphereLight(0x58649a, 0x3a2a24, .32));
  const fairyA = new THREE.PointLight(0xffc27a, .6, 6, 2); fairyA.position.set(-.6, 2.25, -2.2);
  const fairyB = new THREE.PointLight(0xffbf7a, 1.0, 6, 2); fairyB.position.set(3.2, 2.55, -1.6);
  scene.add(fairyA, fairyB);
  room.lights.lamp.intensity = 2.2;
  const L = room.lights;

  // ---------- merge static meshes per material (fewer draw calls) ----------
  scene.updateMatrixWorld(true);
  const anchorBoxes = {
    hub: new THREE.Box3().setFromObject(room.anchors.window),
    planner: new THREE.Box3().setFromObject(room.anchors.desk),
    notes: new THREE.Box3().setFromObject(room.anchors.shelf),
    outside: new THREE.Box3().setFromObject(outside.anchors.pond),
  };
  const pickBoxes = [
    { box: new THREE.Box3(new THREE.Vector3(-.5, 0, -3.1), new THREE.Vector3(2.4, 2.2, -2.1)), hash: '#planner/today', label: 'planner ✎' },
    { box: new THREE.Box3(new THREE.Vector3(-3.9, 0, -3.1), new THREE.Vector3(-2.45, 2.45, -2.55)), hash: '#notes/classes', label: 'course notes ✦' },
    { box: new THREE.Box3(new THREE.Vector3(ROOM.win.x0, ROOM.win.y0 + .05, -3.2), new THREE.Vector3(ROOM.win.x1, ROOM.win.y1, -3.0)), hash: '#outside', label: 'go outside ❄' },
  ];
  mergeStatic(room.root);

  // ---------- cohesion echo: a done sticky note → the window flares gold (the pond's glint) + the fairy lights shimmer.
  // The pond itself is out of frame at the desk, so the room answers in view while the skater carves the flourish.
  const W0 = ROOM.win, echoMat = new THREE.MeshBasicMaterial({ map: echoTexture(), color: new THREE.Color(1.5, .98, .4), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: true });
  const echo = new THREE.Mesh(new THREE.PlaneGeometry(W0.x1 - W0.x0, W0.y1 - W0.y0), echoMat);
  echo.position.set((W0.x0 + W0.x1) / 2, (W0.y0 + W0.y1) / 2, ROOM.glassZ + .03); echo.renderOrder = 3; echo.visible = false; scene.add(echo);
  let echoT = -1, echoTimer = 0;
  const offDone = store?.on?.('task:done', () => {
    room.fairy?.pulse?.();
    if (reduced) { clearTimeout(echoTimer); echoMat.opacity = .55; echo.visible = true; invalidate(); echoTimer = setTimeout(() => { echoMat.opacity = 0; echo.visible = false; invalidate(); }, 1400); return; }
    echoT = -.55; invalidate();   // small delay: lands as the planner's spark reaches the window
  });
  function stepEcho(dt) {
    if (echoT === -1) return;
    echoT += dt;
    const a = echoT < 0 ? 0 : echoT < .25 ? echoT / .25 : Math.max(0, 1 - (echoT - .25) / 2.2);
    echoMat.opacity = a * a * (3 - 2 * a); echo.visible = echoMat.opacity > .002;
    if (echoT > 2.5) { echoT = -1; echo.visible = false; }
  }

  // ---------- pond visibility (skip ice texture uploads when it can't be seen) ----------
  const frustum = new THREE.Frustum(), _pm = new THREE.Matrix4();
  const pondPts = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => new THREE.Vector3(POND.x + a * POND.size / 2, POND.y, POND.z + b * POND.size / 2));
  function pondVisible() {
    camera.updateMatrixWorld();
    _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(_pm);
    if (!frustum.intersectsBox(anchorBoxes.outside)) return false;
    const c = camera.position; if (isOut(c)) return true;
    return pondPts.some((p) => { const k = (ROOM.glassZ - c.z) / (p.z - c.z), x = c.x + (p.x - c.x) * k, y = c.y + (p.y - c.y) * k; return k > 0 && x > W0.x0 && x < W0.x1 && y > W0.y0 && y < W0.y1; });
  }

  // ---------- post ----------
  const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .62, .55, .95);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grain = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAspect: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uAspect; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + uTime) * 43758.5453); }
      void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
        float v = smoothstep(1.15, 0.35, length(q)); c.rgb *= mix(0.62, 1.0, v);
        c.rgb += (h(vUv * 913.0) - 0.5) * 0.025; gl_FragColor = c; }`,
  });
  composer.addPass(grain);

  // ---------- sizing ----------
  let W = 1, H = 1, portrait = false;
  function resize() {
    const r = host.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
    portrait = W / H < .85;
    renderer.setSize(W, H, false); composer.setPixelRatio(pr); composer.setSize(W, H);
    bloom.resolution.set(W * pr / 2, H * pr / 2);
    grain.uniforms.uAspect.value = W / H;
    camera.aspect = W / H;
    const px = pr * Math.min(1.4, Math.max(.7, H / 900));
    for (const m of [outside.group.userData.snowMat, outside.group.userData.starMat]) if (m) m.uniforms.uPx.value = px;
    room.root.traverse((o) => { if (o.isPoints && o.material.uniforms?.uPx) o.material.uniforms.uPx.value = px; });
    if (!anim) Object.assign(cur, viewFor(station)); // re-frame for the new aspect
    invalidate();
  }
  const ro = new ResizeObserver(resize);

  // ---------- camera rig ----------
  const viewFor = (s) => { const d = (STATIONS[s] || STATIONS.hub)[portrait ? 'm' : 'd']; return { p: v3(d.p), t: v3(d.t), fov: d.fov, s: new THREE.Vector2(d.s[0], d.s[1]) }; };
  let station = 'hub', anim = null, seq = 0;
  const cur = viewFor('hub');
  const isOut = (p) => p.z < ROOM.glassZ;
  const ptr = { x: 0, y: 0, sx: 0, sy: 0 };
  const _r = new THREE.Vector3(), _u = new THREE.Vector3();

  function applyCamera(dt, t) {
    if (anim) {
      anim.u = Math.min(1, (performance.now() - anim.t0) / anim.dur);
      const k = easeInOut(anim.u);
      anim.posAt(k, cur.p); anim.tgtAt(k, cur.t);
      cur.fov = THREE.MathUtils.lerp(anim.from.fov, anim.to.fov, k) + Math.sin(Math.PI * k) * anim.bump;
      cur.s.lerpVectors(anim.from.s, anim.to.s, k);
      if (anim.u >= 1) { const done = anim.resolve; Object.assign(cur, viewFor(station)); anim = null; done(); }
    }
    camera.position.copy(cur.p); camera.lookAt(cur.t);
    if (!reduced) {
      ptr.sx += (ptr.x - ptr.sx) * Math.min(1, dt * 3); ptr.sy += (ptr.y - ptr.sy) * Math.min(1, dt * 3);
      const amp = isOut(cur.p) ? .9 : .06;
      _r.set(1, 0, 0).applyQuaternion(camera.quaternion); _u.set(0, 1, 0).applyQuaternion(camera.quaternion);
      camera.position.addScaledVector(_r, ptr.sx * amp).addScaledVector(_u, -ptr.sy * amp * .6);
      camera.lookAt(cur.t);
    }
    camera.fov = cur.fov + (reduced ? 0 : Math.sin(t * .45) * .3);
    camera.updateProjectionMatrix();
    const e = camera.projectionMatrix.elements; e[8] = -cur.s.x; e[9] = -cur.s.y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    room.fogGlass.setCameraZ(camera.position.z, ROOM.glassZ);
  }

  function go(next, { instant = false } = {}) {
    if (!STATIONS[next]) next = 'hub';
    const token = ++seq;
    const from = { p: cur.p.clone(), t: cur.t.clone(), fov: cur.fov, s: cur.s.clone() };
    const to = viewFor(next);
    const prev = station; station = next;
    if (prev !== next && next === 'hub' && prev !== 'hub') room.fogGlass.rewrite?.();
    if (instant || prev === next && !anim) {
      if (anim) { anim.resolve(); anim = null; }
      Object.assign(cur, to); invalidate(); return Promise.resolve();
    }
    if (reduced) {
      if (anim) { anim.resolve(); anim = null; }
      host.classList.add('is-veiled');
      return new Promise((res) => setTimeout(() => {
        if (token !== seq) return res();
        Object.assign(cur, viewFor(station)); invalidate();
        requestAnimationFrame(() => { if (token === seq) host.classList.remove('is-veiled'); res(); });
      }, 170));
    }
    if (anim) anim.resolve();
    const crossing = isOut(from.p) !== isOut(to.p);
    let posAt, tgtAt, dur = 1400, bump = 3.5;
    if (crossing) {
      const goingOut = isOut(to.p);
      const pts = goingOut ? [from.p, WIN_IN, WIN_OUT, new THREE.Vector3(POND.x, 9, POND.z + 32), to.p] : [from.p, new THREE.Vector3(POND.x, 9, POND.z + 32), WIN_OUT, WIN_IN, to.p];
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', .5);
      const tp = goingOut ? [from.t, new THREE.Vector3(-.8, 1.0, -14), new THREE.Vector3(POND.x, POND.y + 2, POND.z - 4), to.t] : [from.t, new THREE.Vector3(-.6, 1.6, -1.5), to.t];
      const tcurve = new THREE.CatmullRomCurve3(tp, false, 'centripetal', .5);
      posAt = (k, out) => out.copy(curve.getPointAt(k)); tgtAt = (k, out) => out.copy(tcurve.getPointAt(k));
      dur = 2300; bump = 6;
    } else {
      const ctrl = from.p.clone().lerp(to.p, .5).lerp(ROOM_MID, .35); ctrl.y += .12;
      const bez = new THREE.QuadraticBezierCurve3(from.p, ctrl, to.p);
      posAt = (k, out) => out.copy(bez.getPoint(k)); tgtAt = (k, out) => out.lerpVectors(from.t, to.t, k);
      if (from.p.distanceTo(to.p) < .01) dur = 600;
    }
    return new Promise((resolve) => { anim = { from, to, posAt, tgtAt, dur, bump, t0: performance.now(), u: 0, resolve }; invalidate(); });
  }

  // ---------- rectFor ----------
  const _c = new THREE.Vector3();
  function rectFor(s) {
    const box = anchorBoxes[s] || anchorBoxes.hub;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    camera.updateMatrixWorld();
    for (let i = 0; i < 8; i++) {
      _c.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
      if (_c.z > 1) continue; // behind the camera
      const x = (_c.x * .5 + .5) * W, y = (-_c.y * .5 + .5) * H;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    if (!isFinite(x0)) { x0 = W * .4; x1 = W * .6; y0 = H * .4; y1 = H * .6; }
    x0 = Math.max(0, Math.min(W - 40, x0)); y0 = Math.max(0, Math.min(H - 40, y0));
    x1 = Math.min(W, Math.max(x0 + 40, x1)); y1 = Math.min(H, Math.max(y0 + 40, y1));
    const hr = host.getBoundingClientRect();
    return new DOMRect(hr.left + x0, hr.top + y0, x1 - x0, y1 - y0);
  }

  // ---------- picking on the hub (pointer shortcut; the nav links are the keyboard path) ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const tip = document.createElement('div'); tip.className = 'world-tip'; tip.setAttribute('aria-hidden', 'true'); host.appendChild(tip);
  let hover = null;
  function pick(ev) {
    if (station !== 'hub' || anim) return null;
    const r = host.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    let best = null, bd = Infinity; const hit = new THREE.Vector3();
    for (const p of pickBoxes) if (ray.ray.intersectBox(p.box, hit)) { const d = hit.distanceTo(ray.ray.origin); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  function onMove(ev) {
    const r = host.getBoundingClientRect();
    ptr.x = ((ev.clientX - r.left) / r.width) * 2 - 1; ptr.y = ((ev.clientY - r.top) / r.height) * 2 - 1;
    if (ev.target !== canvas) { if (hover) { hover = null; tip.classList.remove('on'); canvas.style.cursor = ''; } return; }
    const h = pick(ev);
    if (h !== hover) { hover = h; tip.textContent = h?.label || ''; tip.classList.toggle('on', !!h); canvas.style.cursor = h ? 'pointer' : ''; }
    if (h) tip.style.transform = `translate(${ev.clientX - r.left + 14}px, ${ev.clientY - r.top + 12}px)`;
  }
  function onClick(ev) { if (ev.target !== canvas) return; const h = pick(ev); if (h) { tip.classList.remove('on'); hover = null; canvas.style.cursor = ''; location.hash = h.hash; } }
  window.addEventListener('pointermove', onMove, { passive: true });
  canvas.addEventListener('click', onClick);

  // ---------- the ONE loop ----------
  const tickers = new Set();
  let raf = 0, last = performance.now(), time = 0, forced = true, writing = true;
  const stats = { frames: 0, ms: 0 };
  function invalidate() { forced = true; if (!raf && !document.hidden) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now; time += dt;
    for (const fn of tickers) { try { fn(dt, now); } catch (e) { console.error(e); } }
    applyCamera(dt, time);
    writing = false;
    for (const u of room.updaters) { if (u(dt, time) === true) writing = true; }
    for (const u of outside.updaters) u(dt, time);
    stepEcho(dt); if (echoT !== -1) writing = true;
    const iceChanged = outside.updateIce(dt, time, pondVisible());
    grain.uniforms.uTime.value = reduced ? 0 : (time % 10);
    const live = !reduced || anim || writing;
    if (live || forced || iceChanged) {
      const t0 = performance.now();
      composer.render();
      stats.frames++; stats.ms += performance.now() - t0;
      forced = false;
    }
    if (live && !document.hidden) raf = requestAnimationFrame(frame);
  }
  // reduced motion: no loop; step the ice on a slow cadence and render only if it changed
  const slow = reduced ? setInterval(() => { if (!document.hidden && !raf) raf = requestAnimationFrame(frame); }, 1000) : 0;
  function onVis() { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else { last = performance.now(); invalidate(); } }
  document.addEventListener('visibilitychange', onVis);

  if (ice) outside.setIce(ice);
  renderer.shadowMap.needsUpdate = true;
  ro.observe(host); resize();
  applyCamera(0, 0);

  const api = {
    go, rectFor,
    tick(fn) { tickers.add(fn); invalidate(); return () => tickers.delete(fn); },
    setIce(i) { outside.setIce(i); invalidate(); },
    get station() { return station; },
    get moving() { return !!anim; },
    get pondVisible() { return pondVisible(); },   // debug: is the ice texture being uploaded for this view
    invalidate, stats, renderer, scene, camera,
    dispose() {
      cancelAnimationFrame(raf); clearInterval(slow); ro.disconnect(); offDone?.(); clearTimeout(echoTimer);
      document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pointermove', onMove);
      composer.dispose?.(); renderer.dispose(); canvas.remove(); tip.remove();
    },
  };
  window.__world = api; // debug handle for the prototype
  return api;
}

/** Soft window-sized glow for the task:done echo: brightest along the bottom (where the pond sits), feathered edges. */
function echoTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const v = g.createLinearGradient(0, 64, 0, 0); v.addColorStop(0, 'rgba(255,255,255,1)'); v.addColorStop(.45, 'rgba(255,255,255,.55)'); v.addColorStop(1, 'rgba(255,255,255,.12)');
  g.fillStyle = v; g.fillRect(0, 0, 64, 64);
  g.globalCompositeOperation = 'destination-in';
  const hx = g.createLinearGradient(0, 0, 64, 0); hx.addColorStop(0, 'rgba(0,0,0,0)'); hx.addColorStop(.12, 'rgba(0,0,0,1)'); hx.addColorStop(.88, 'rgba(0,0,0,1)'); hx.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = hx; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Bake static meshes (userData.merge) into one mesh per material + shadow flags. */
function mergeStatic(root) {
  const groups = new Map(), victims = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.userData.merge || Array.isArray(o.material)) return;
    const g = o.geometry; if (!g.attributes.position || !g.attributes.normal || !g.attributes.uv) return;
    const key = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}`;
    if (!groups.has(key)) groups.set(key, { mat: o.material, cast: o.castShadow, receive: o.receiveShadow, list: [] });
    groups.get(key).list.push(o);
  });
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  for (const { mat, cast, receive, list } of groups.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      g.clearGroups();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      return g;
    });
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const mm = new THREE.Mesh(merged, mat); mm.castShadow = cast; mm.receiveShadow = receive;
    root.add(mm); victims.push(...list);
  }
  for (const v of victims) v.parent?.remove(v);
}
