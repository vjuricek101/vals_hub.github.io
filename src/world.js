// The one continuous 3D world (three r170). Owns: renderer + post (bloom, vignette/grain), the room,
// the outside, the camera rig between stations, the ONE rAF loop (world.tick), picking on the hub, rectFor().
//
// Camera rig: each station is {position, target, fov, lens-shift}. Lens shift writes the projection matrix's
// off-axis terms (e[8], e[9]) so the station's subject sits beside/above the DOM panel without rotating the view.
// Moves ease along a gentle curve: inside↔inside is a quadratic Bézier bowed toward the room centre; crossing the
// window threads a Catmull-Rom spline through two waypoints either side of the glass. Reduced motion → instant cut
// under a short CSS veil crossfade, every pending step guarded by a navigation token (no racing timeouts).
//
// Round 5 — path tracing (src/world/rt.js). When the camera has rested at a room station for ~0.5 s, the room is
// progressively path-traced and the blend pass (right after the RenderPass, so bloom / tone map / grain apply to
// both) crossfades raster → traced. Before it starts, everything that sways eases to its rest pose (`still`), so
// the traced snapshot and the live raster agree. Any camera move, resize or nav drops straight back to raster.
// ?rt=0, reduced motion and coarse-pointer / small screens keep it off (?rt=1 forces it on).
//
// Round 4 — the moon pond. Station 'pond' is a TOP-DOWN pose straight above the 3D pond, framed so the pond's
// rectangle (viewport aspect) exactly fills the screen with screen-up = far side (−z) — the same frame as the DOM
// landing. Leaving it ("rise") lifts off the ice while the view turns half a revolution (the up vector swings
// from −z through ±x to +z), then pitches toward the lit window and glides in through the glass. The camera's
// "hand-off" factor h (1 at the top-down pose) fades out everything the DOM pond doesn't have: bloom, vignette,
// snow, pointer parallax and FOV breathing; the pond material undoes the tone map, so at h = 1 the 3D frame equals the canvas.
//
// Round 7 — going OUT is a flight again (round 3's forward-facing swoop, longer): from the room it threads the left
// pane, climbs over the night city looking where it's going (a slight bank into the left turn, a FOV punch at speed),
// then glides down and pitches to look straight at the courtyard rink, the up vector easing to −z on the way, so it
// lands exactly on the top-down pose. The rink's buildings/boards/lamps are real geometry there (outside.setRink).
// Going in from the pond stays "reflect" (landing.js). Esc / a click → skip(): the flight jumps to its last frame.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildRoom, ROOM } from './world/room.js';
import { buildOutside, POND, EXPOSURE } from './world/outside.js';
import { buildFacade } from './world/facade.js';
import { SCENE } from './pond.js';
import { pickTier, startPR, createGovernor, flattenGlass } from './world/quality.js';
import { bakeContactShadow } from './world/contact.js';
import { createWallWash } from './world/glow.js';
import { texturesReady } from './world/textures.js';
import { daysWith } from './fitness.js';
import { createPace, EVERY, SMOOTH, IDLE } from './world/pace.js';

const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
// d = desktop / landscape, m = portrait phone (panel sits in the lower ~58%, so the subject is shifted up)
export const STATIONS = {
  // round 5: the hub is a close establishing shot of the desk under the big window (+ the easel and calendar), not the whole room
  hub: { d: { p: [-.25, 1.66, 1.35], t: [-.25, 1.42, -3], fov: 46, fitW: 5.9, s: [0, .1] }, m: { p: [-.25, 1.62, 2.35], t: [-.25, 1.45, -3], fov: 64, fitW: 3.9, s: [0, .12] } },   // centred on the window + desk (x = -.25)
  planner: { d: { p: [-1.75, 1.78, -.55], t: [.25, .92, -2.75], fov: 46, s: [-.42, 0] }, m: { p: [-.3, 2.05, .3], t: [-.05, .95, -2.7], fov: 62, s: [0, .52] } },
  notes: { d: { p: [-1.75, 1.55, -.3], t: [-2.45, 1.3, -2.85], fov: 46, s: [.42, 0] }, m: { p: [-2.2, 1.6, .55], t: [-2.5, 1.3, -2.8], fov: 60, s: [0, .52] } },
  fitness: { d: { p: [1.35, 1.3, .6], t: [2.03, .9, -3], fov: 46, s: [.47, -.66] }, m: { p: [1.4, 1.6, .3], t: [2.03, 1.1, -3], fov: 60, s: [0, .52] } },   // round 44: the quilt on the wall shows in the gap under the month's totals
  outside: { d: { p: [POND.x, POND.y + 25, POND.z + 10.5], t: [POND.x, POND.y, POND.z - .5], fov: 48, s: [.14, .02] }, m: { p: [POND.x, POND.y + 34, POND.z + 16], t: [POND.x, POND.y, POND.z - 1], fov: 62, s: [0, .42] } },
};
const WIN_IN = new THREE.Vector3(-1.0, 1.85, -2.2), WIN_OUT = new THREE.Vector3(-1.0, 1.6, -5.4);   // left pane: clear of the mullion + tulle
const UP = new THREE.Vector3(0, 1, 0), UP_POND = new THREE.Vector3(0, 0, -1), POND_FOV = SCENE.fov;
const ROOM_MID = new THREE.Vector3(-.25, 1.8, .9);
/** prefers-reduced-motion, or ?reduced in the URL (debug switch for verifying the reduced path). */
export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).has('reduced');
const easeInOut = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const smooth01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** path tracing wanted? OPT-IN ONLY (?rt=1), never under reduced motion. Measured on Val's Mac (round 6): ~9–12
 *  samples/s at 40–50 % resolution, so a clean frame (≥ 96 samples) can't be reached in the 4 s budget and the traced
 *  frame at what it can reach is grainier and darker than the raster room. The raster renderer is the default. */
export function rtWanted(reduced) {
  const q = new URLSearchParams(location.search).get('rt');
  return q === '1' && !reduced;
}

export function createWorld(host, { store, ice, pond: pond0 = null } = {}) {
  const reduced = prefersReducedMotion();
  // ---------- renderer ----------
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });   // the browser picks the GPU: asking for the fast one keeps a laptop's second GPU on
  const tier = pickTier(renderer.getContext());   // high (desktop) / low (phones, weak GPUs): src/world/quality.js
  let pr = startPR(tier);
  renderer.setPixelRatio(pr);
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = EXPOSURE;   // round 13: Val picked Neutral
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = tier.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const canvas = renderer.domElement; canvas.className = 'world-canvas'; canvas.setAttribute('aria-hidden', 'true'); canvas.tabIndex = -1;
  host.appendChild(canvas);

  const scene = new THREE.Scene(); scene.background = new THREE.Color('#060a18');
  const camera = new THREE.PerspectiveCamera(50, 1, .03, 6000);   // far: the city runs ~3 km out to the horizon

  // ---------- environment ----------
  function bakeEnvironment() {   // also re-run after a lost GPU context comes back (the baked map lives on the GPU only)
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment?.dispose();
    scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
    pmrem.dispose();
  }
  bakeEnvironment();
  scene.environmentIntensity = .05;

  // ---------- content ----------
  const room = buildRoom({ reduced, store, onPaint: () => quiltPainted() });
  const outside = buildOutside({ reduced });
  const facade = buildFacade();
  scene.add(room.root, outside.group, facade.group);
  // round 28: the procedural textures paint in workers. Until every one has its pixels nothing is shown (no warm-up,
  // no visible frame: the pond or the still covers the canvas), so the room never flashes blank surfaces.
  let texWait = true;
  const ready = texturesReady().then(precompile).then(() => { texWait = false; renderer.shadowMap.needsUpdate = true; pace.wake(); invalidate(); });
  /** Round 29: give the GPU every program while the textures are the only thing we wait on, and wait for them without
   *  blocking (KHR_parallel_shader_compile; three checks a program's status only when it's first used). Before this
   *  the first frame compiled them all in one ~0.3 s stall. Compiled into the composer's target, as real frames are
   *  drawn (programs made for the screen differ: tone mapping), with hidden meshes shown so their programs exist too. */
  function precompile() {
    const hidden = []; scene.traverse((o) => { if (!o.visible && o.material) { hidden.push(o); o.visible = true; } });
    let wait = null;
    try { wait = forFrames(() => renderer.compileAsync(scene, camera)); }
    catch (e) { console.warn('[world] precompile skipped', e); }
    finally { for (const o of hidden) o.visible = false; }
    return Promise.race([wait, new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
  }
  /** run fn with the composer's target bound, so programs compile the way frames are drawn (into it, not the screen) */
  function forFrames(fn) {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(composer.readBuffer);
    try { return fn(); } finally { renderer.setRenderTarget(prev); }
  }

  // ---------- lights (key = moon upper-left through the window, fill = lamp + candle, rim = fairy lights) ----------
  const moon = new THREE.DirectionalLight(0xa9bcff, 1.25);
  moon.position.set(-4.6, 7.4, -10.5); moon.target.position.set(-.3, .6, -1);
  moon.castShadow = true; moon.shadow.mapSize.set(tier.shadowSize, tier.shadowSize);
  Object.assign(moon.shadow.camera, { left: -5, right: 5, top: 4.5, bottom: -4.5, near: 2, far: 24 });
  moon.shadow.bias = -.0004; moon.shadow.normalBias = .03; moon.shadow.radius = 3;
  scene.add(moon, moon.target);
  scene.add(new THREE.HemisphereLight(0x58649a, 0x3a2a24, .18));   // round 14 (Val picked C): less fill, so the light pools carry the room
  const fairyA = new THREE.PointLight(0xffc27a, .6, 6, 2); fairyA.position.set(-.6, 2.25, -2.2);
  const fairyB = new THREE.PointLight(0xffbf7a, 1.0, 6, 2); fairyB.position.set(3.2, 2.55, -1.6);
  scene.add(fairyA, fairyB);
  // round 14: the desk lamp throws a real pool on the desk (aimed forward of its base, clear of the easel), like the board
  const lamp = room.lights.lamp, lampAim = room.lights.lampTarget;
  lampAim.removeFromParent(); scene.add(lampAim); lampAim.position.set(1.02, .76, ROOM.backZ + .38);   // desk top, right of the easel
  Object.assign(lamp, { intensity: 9, angle: .72, penumbra: .85 });
  const L = room.lights;

  // ---------- merge static meshes per material (fewer draw calls) ----------
  scene.updateMatrixWorld(true);
  const anchorBoxes = {
    hub: new THREE.Box3().setFromObject(room.anchors.window),
    planner: new THREE.Box3().setFromObject(room.anchors.desk),
    notes: new THREE.Box3().setFromObject(room.anchors.shelf),
    outside: new THREE.Box3().setFromObject(outside.anchors.pond),
    ...(room.anchors.quilt ? { fitness: new THREE.Box3().setFromObject(room.quilt.cloth) } : {}),
  };
  // pick targets = the room's spots (easel, notepad, calendar, quilt, bookcase, window) + the desk as a whole. Boxes are taken
  // BEFORE mergeStatic (it removes the merged source meshes from the tree). Order = keyboard order of the spot links.
  const SPOT_ORDER = ['easel', 'notepad', 'calendar', 'quilt', 'bookcase', 'window'];
  const pickBoxes = SPOT_ORDER.filter((k) => room.spots[k]).map((k) => ({ id: k, ...room.spots[k], box: new THREE.Box3().setFromObject(room.spots[k].obj) }));
  pickBoxes.find((p) => p.id === 'window')?.box.expandByVector(new THREE.Vector3(0, 0, .1));
  pickBoxes.push({ id: 'desk', box: new THREE.Box3().setFromObject(room.anchors.desk).expandByVector(new THREE.Vector3(0, .06, 0)), hash: '#planner/today', label: 'planner ✎', noLink: true });
  mergeStatic(room.root);
  if (tier.glass === 'flat') flattenGlass(scene);
  scene.traverse((o) => { if (o.isLight && o.castShadow && o.shadow.mapSize.x > tier.shadowSize) o.shadow.mapSize.set(tier.shadowSize, tier.shadowSize); });

  // round 14: sharper textures seen at an angle (the calendar, the easel, folder labels, the floor's planks)
  const aniso = Math.min(tier.name === 'low' ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  scene.traverse((o) => { for (const m of [].concat(o.material || [])) {
    if (m.alphaTest > 0) continue;   // cut-out shells (rug pile, tulle): sharper sampling only adds shimmer at their edges
    for (const k of ['map', 'normalMap', 'roughnessMap', 'bumpMap', 'alphaMap', 'emissiveMap']) if (m[k]?.isTexture && !m[k].isDataTexture) m[k].anisotropy = aniso;
  } });

  // ---------- round 14: the room's light pools — fairy-light wash on the walls, contact shadows (baked once) ----------
  const wash = createWallWash(room.fairy.positions, ROOM, { ceiling: tier.name !== 'low' });   // low tier: no ceiling pools (a third of the overdraw)
  if (wash.mesh) room.root.add(wash.mesh);
  const deskBox = anchorBoxes.planner, rug = room.root.getObjectByName('rug');
  const rugBox = rug && new THREE.Box3().setFromObject(rug);
  const contact = [
    bakeContactShadow(renderer, scene, {
      area: { x0: -ROOM.W / 2, x1: ROOM.W / 2, z0: ROOM.backZ, z1: ROOM.backZ + ROOM.D }, y: 0, height: .5, pxPerM: 64, blur: 2.5, opacity: .55, hide: [rug],
      planes: [{ lift: .002 }, ...(rugBox ? [{ area: { x0: rugBox.min.x, x1: rugBox.max.x, z0: rugBox.min.z, z1: rugBox.max.z }, lift: .044 }] : [])],   // the floor, and again just above the rug's pile so the chair grounds on it
    }),
    bakeContactShadow(renderer, scene, {   // the desk top; starts past the window sill, which would otherwise print as a stripe
      area: { x0: deskBox.min.x, x1: deskBox.max.x, z0: deskBox.min.z + .14, z1: deskBox.max.z }, y: deskBox.max.y, height: .22, pxPerM: 160, blur: 2, opacity: .6, planes: [{ lift: .0015 }],
    }),
  ];
  for (const c of contact) room.root.add(c);

  // ---------- cohesion echo: a done sticky note → the window flares gold (the pond's glint) + the fairy lights shimmer.
  // The pond itself is out of frame at the desk, so the room answers in view while the skater carves the flourish.
  const W0 = ROOM.win, echoMat = new THREE.MeshBasicMaterial({ map: echoTexture(), color: new THREE.Color(1.5, .98, .4), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: true });
  const echo = new THREE.Mesh(new THREE.PlaneGeometry(W0.x1 - W0.x0, W0.y1 - W0.y0), echoMat);
  echo.position.set((W0.x0 + W0.x1) / 2, (W0.y0 + W0.y1) / 2, ROOM.glassZ + .03); echo.renderOrder = 3; echo.visible = false; scene.add(echo);
  let echoT = -1, echoTimer = 0;
  const offDone = store?.on?.('task:done', () => {
    room.fairy?.pulse?.();
    if (reduced) { clearTimeout(echoTimer); echoMat.opacity = .55; echo.visible = true; invalidate(); echoTimer = setTimeout(() => { echoMat.opacity = 0; echo.visible = false; invalidate(); }, 1400); return; }
    echoT = -.55; pace.wake(8000);   // small delay: lands as the planner's spark reaches the window; long enough for the skater's flourish
  });
  // the easel, notepad and calendar have just been redrawn (room.js): show it even if the room is asleep
  const offPaper = store?.on?.('change', ({ evt } = {}) => { if (evt === 'tasks' || evt === 'deadlines') invalidate(); });
  // round 44: the quilt repaints a moment after a workout changes (quilt.js); a longer month hangs lower
  function quiltPainted() {
    const box = pickBoxes.find((p) => p.id === 'quilt')?.box; room.quilt.cloth.updateWorldMatrix(true, false); box?.setFromObject(room.quilt.cloth); if (box) anchorBoxes.fitness.copy(box);
    renderer.shadowMap.needsUpdate = true; spotsDirty = true; labelSpots(); tracer?.texturesChanged(); invalidate();
  }
  ready.then(() => room.quilt?.draw());   // painted after the room's first frame, which shows it as plain linen
  document.fonts?.ready?.then(() => invalidate());
  function stepEcho(dt) {
    if (echoT === -1) return;
    echoT += dt;
    const a = echoT < 0 ? 0 : echoT < .25 ? echoT / .25 : Math.max(0, 1 - (echoT - .25) / 2.2);
    echoMat.opacity = a * a * (3 - 2 * a); echo.visible = echoMat.opacity > .002;
    if (echoT > 2.5) { echoT = -1; echo.visible = false; }
  }

  // ---------- pond visibility (skip ice texture uploads when it can't be seen) ----------
  const frustum = new THREE.Frustum(), _pm = new THREE.Matrix4();
  let pondPts = [];
  function refreshPondBounds() {
    const { w, d } = outside.dims; outside.anchors.pond.updateMatrixWorld(true);
    anchorBoxes.outside.setFromObject(outside.anchors.pond); anchorBoxes.pond = anchorBoxes.outside;
    pondPts = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => new THREE.Vector3(POND.x + a * w / 2, POND.y, POND.z + b * d / 2));
  }
  refreshPondBounds();
  function pondVisible() {
    camera.updateMatrixWorld();
    _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(_pm);
    if (!frustum.intersectsBox(anchorBoxes.outside)) return false;
    const c = camera.position; if (isOut(c)) return true;
    return pondPts.some((p) => { const k = (ROOM.glassZ - c.z) / (p.z - c.z), x = c.x + (p.x - c.x) * k, y = c.y + (p.y - c.y) * k; return k > 0 && x > W0.x0 && x < W0.x1 && y > W0.y0 && y < W0.y1; });
  }

  // ---------- post ----------
  const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: tier.samples });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  // raster → path-traced crossfade (weight = fade × traced alpha; alpha 0 where rays left through the window)
  const ptBlend = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, tPT: { value: null }, uFade: { value: 0 }, uGain: { value: 1 }, uPremul: { value: 0 }, uDebug: { value: 0 } },   // uDebug 1 = traced only, 2 = traced alpha
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform sampler2D tPT; uniform float uFade; uniform float uGain; uniform float uPremul; uniform float uDebug; varying vec2 vUv;
      void main(){ vec4 r = texture2D(tDiffuse, vUv);
        if (uFade <= 0.0) { gl_FragColor = r; return; }
        vec4 p = texture2D(tPT, vUv);
        if (uDebug > 1.5) { gl_FragColor = vec4(vec3(p.a), 1.0); return; }
        if (uDebug > 0.5) { gl_FragColor = vec4(p.rgb * uGain, 1.0); return; }
        float pa = clamp(p.a, 0.0, 1.0), a = uFade * pa;   // escaped rays (window) → alpha 0: the live raster shows there
        vec3 pc = uPremul > 0.5 ? p.rgb : p.rgb * pa;
        gl_FragColor = vec4(r.rgb * (1.0 - a) + pc * uGain * uFade, r.a); }`,
  });
  ptBlend.uniforms.tPT.value = new THREE.DataTexture(new Uint8Array(4), 1, 1); ptBlend.uniforms.tPT.value.needsUpdate = true;
  composer.addPass(ptBlend);
  const BLOOM = .62, bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), BLOOM, .55, .95);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  // vignette only. (The animated film-grain noise was removed in round 6: it made the room shimmer at rest.)
  const grain = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uAspect: { value: 1 }, uVig: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uAspect; uniform float uVig; varying vec2 vUv;
      void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
        float v = smoothstep(1.15, 0.35, length(q)); c.rgb *= mix(1.0, mix(0.62, 1.0, v), uVig); gl_FragColor = c; }`,
  });
  composer.addPass(grain);

  // ---------- sizing ----------
  let W = 1, H = 1, portrait = false;
  function resize() {
    const r = host.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
    portrait = W / H < .85;
    renderer.setSize(W, H, false); composer.setPixelRatio(pr); composer.setSize(W, H);
    sinceResize = 0; tracer?.stop();
    bloom.setSize(W * pr * 2 / tier.bloomDiv, H * pr * 2 / tier.bloomDiv);   // the pass halves what it's given (r170): ½ res high, ¼ low
    grain.uniforms.uAspect.value = W / H;
    camera.aspect = W / H;
    const px = pr * Math.min(1.4, Math.max(.7, H / 900));
    for (const m of [outside.group.userData.snowMat, outside.group.userData.starMat, ...(outside.group.userData.cityPoints || [])]) if (m) m.uniforms.uPx.value = px;
    room.root.traverse((o) => { if (o.isPoints && o.material.uniforms?.uPx) o.material.uniforms.uPx.value = px; });
    if (!anim) Object.assign(cur, viewFor(station)); // re-frame for the new aspect
    spotsDirty = true;
    invalidate();
  }
  const ro = new ResizeObserver(resize);

  // ---------- camera rig ----------
  const viewFor = (s) => {
    if (s === 'pond') return pondView();
    const d = (STATIONS[s] || STATIONS.hub)[portrait ? 'm' : 'd'];
    // fitW: widen the FOV on narrow aspects so fitW metres (measured at the target's depth) always fit across
    const fov = d.fitW ? Math.max(d.fov, THREE.MathUtils.radToDeg(2 * Math.atan(d.fitW / 2 / (Math.abs(d.p[2] - d.t[2]) * camera.aspect)))) : d.fov;
    return { p: v3(d.p), t: v3(d.t), fov, s: new THREE.Vector2(d.s[0], d.s[1]), up: UP.clone() };
  };
  /** straight down at the pond; vertical FOV spans exactly its depth (canvas height), so width matches too (same aspect) */
  function pondView() {
    const hgt = (outside.dims.d / 2) / Math.tan(THREE.MathUtils.degToRad(POND_FOV / 2));
    return { p: new THREE.Vector3(POND.x, POND.y + hgt, POND.z), t: new THREE.Vector3(POND.x, POND.y, POND.z), fov: POND_FOV, s: new THREE.Vector2(0, 0), up: UP_POND.clone() };
  }
  /** rise up-vector: half a turn about the vertical while looking down (−z → ±x → +z), then blend to +y as it pitches */
  const _uh = new THREE.Vector3();
  function riseUp(k, out) {
    const phi = Math.PI * smooth01(0, .5, k), w = smooth01(.3, .66, k);
    _uh.set(-Math.sin(phi), 0, -Math.cos(phi));
    return out.copy(_uh).multiplyScalar(1 - w).addScaledVector(UP, w).normalize();
  }
  let station = 'hub', anim = null, seq = 0, covered = false, hand = 0, pond$ = pond0;
  let tracer = null, still = 1, restT = 0, sinceResize = 0;   // path tracing: the tracer, motion factor (1 live → 0 rest pose), rest timer
  const cur = viewFor('hub');
  const isOut = (p) => p.z < ROOM.glassZ;
  const ptr = { x: 0, y: 0, sx: 0, sy: 0 }; let stirred = -1e9;   // when the pointer last moved over the scene
  const _r = new THREE.Vector3(), _u = new THREE.Vector3();

  function applyCamera(dt, t) {
    if (anim) {
      anim.u = anim.freeze ?? Math.min(1, (performance.now() - anim.t0) / anim.dur);   // freeze: debug scrub
      const k = anim.ease(anim.u);
      anim.posAt(k, cur.p); anim.tgtAt(k, cur.t); anim.upAt(k, cur.up);
      cur.fov = THREE.MathUtils.lerp(anim.from.fov, anim.to.fov, k) + Math.sin(Math.PI * k) * anim.bump;
      cur.s.lerpVectors(anim.from.s, anim.to.s, k);
      hand = anim.handAt(k);
      if (anim.u >= 1) { const done = anim.resolve; Object.assign(cur, viewFor(station)); anim = null; pace.settle(); done(); }
    }
    if (!anim) hand = station === 'pond' ? 1 : 0;
    const live = reduced ? 0 : 1 - hand;
    camera.up.copy(cur.up); camera.position.copy(cur.p); camera.lookAt(cur.t);
    if (live > 0) {
      const settled = Math.abs(ptr.x - ptr.sx) < 2e-3 && Math.abs(ptr.y - ptr.sy) < 2e-3;
      if (!(tracer?.state.phase === 'tracing' && settled)) { ptr.sx += (ptr.x - ptr.sx) * Math.min(1, dt * 3); ptr.sy += (ptr.y - ptr.sy) * Math.min(1, dt * 3); }   // frozen while tracing
      const amp = (isOut(cur.p) ? .9 : .06) * live;
      _r.set(1, 0, 0).applyQuaternion(camera.quaternion); _u.set(0, 1, 0).applyQuaternion(camera.quaternion);
      camera.position.addScaledVector(_r, ptr.sx * amp).addScaledVector(_u, -ptr.sy * amp * .6);
      camera.lookAt(cur.t);
    }
    camera.fov = cur.fov + (reduced ? 0 : Math.sin(t * .45) * .3 * live * still);
    camera.updateProjectionMatrix();
    const e = camera.projectionMatrix.elements; e[8] = -cur.s.x; e[9] = -cur.s.y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    room.fogGlass.setCameraZ(camera.position.z, ROOM.glassZ);
    // the hand-off: at h = 1 the frame is just the pond canvas (no bloom / vignette / snow)
    bloom.strength = BLOOM * (1 - hand);   // never toggle .enabled: re-enabling compiles its shaders mid-flight (a visible stall)
    grain.uniforms.uVig.value = 1 - hand;
    if (outside.snowMat) outside.snowMat.uniforms.uFade.value = 1 - hand;
  }

  function go(next, { instant = false } = {}) {
    if (next !== 'pond' && !STATIONS[next]) next = 'hub';
    const token = ++seq;
    const from = { p: cur.p.clone(), t: cur.t.clone(), fov: cur.fov, s: cur.s.clone(), up: cur.up.clone() };
    const to = viewFor(next);
    const prev = station; station = next; pace.settle();
    if (prev !== next && next === 'hub' && prev !== 'hub') room.fogGlass.rewrite?.();
    const atPond = next === 'pond' && from.p.distanceTo(to.p) < .25;   // e.g. Back pressed as a rise was just leaving
    if (instant || atPond || prev === next && !anim) {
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
    if (next === 'pond' && !isOut(from.p)) return flyOut(from, to);
    const P0 = pondView(), P1 = new THREE.Vector3(POND.x, POND.y + (P0.p.y - POND.y) * 1.22 + 3, POND.z + 5), P2 = new THREE.Vector3((POND.x + WIN_OUT.x) / 2, 6.5, -26);
    let posAt, tgtAt, upAt = null, handAt = () => 0, dur = 700, bump = 2, ease = easeInOut;   // round 7: in-room moves were 1400 ms
    const h0 = hand;
    if (prev === 'pond' && next !== 'pond' && isOut(from.p) || next === 'pond') {
      // ---- rise (pond → room) / descend (room → pond): one spline, the descent is the rise played backward
      const rising = next !== 'pond';
      const room$ = rising ? to : from, out$ = rising ? from : to;
      const startOut = !rising && isOut(from.p);
      const nearHouse = rising && from.p.z > P2.z;   // a rise that starts mid-air near the building (interrupted descent)
      const pondC = new THREE.Vector3(POND.x, POND.y, POND.z), ahead = new THREE.Vector3(POND.x, POND.y, POND.z + 9);
      const winLow = new THREE.Vector3(WIN_OUT.x, 1.0, -3.1), inside = new THREE.Vector3(WIN_IN.x + .3, 1.65, -.4);
      // position + target control points pair up 1:1, so the target can follow the position SEGMENT by segment
      let pts, tps;
      const hop = startOut && from.p.distanceTo(P0.p) < P0.p.distanceTo(P1) * 1.2;   // interrupted early in a rise: no loop back
      if (hop) { pts = [to.p, from.p.clone().lerp(to.p, .5), from.p]; tps = [to.t, from.t.clone().lerp(to.t, .5), from.t]; }
      else if (startOut) { const mid = P2.clone().lerp(from.p, .4); pts = [out$.p, P1, mid, from.p]; tps = [pondC, ahead, winLow.clone().lerp(from.t, .5), from.t]; }
      else if (nearHouse) { pts = [from.p, WIN_OUT, WIN_IN, room$.p]; tps = [from.t, new THREE.Vector3(WIN_IN.x, 1.7, -1.5), inside, room$.t]; }
      else { pts = [out$.p, P1, P2, WIN_OUT, WIN_IN, room$.p]; tps = [out$.t, ahead, winLow, new THREE.Vector3(WIN_IN.x, 1.7, -1.6), inside, room$.t]; }
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', .5), tcurve = new THREE.CatmullRomCurve3(tps, false, 'centripetal', .5);
      const map = (k) => (rising ? k : 1 - k);
      posAt = (k, out) => out.copy(curve.getPointAt(map(k)));
      tgtAt = (k, out) => out.copy(tcurve.getPoint(curve.getUtoTmapping(map(k))));
      upAt = (k, out) => { riseUp(map(k), out); if (!rising) out.lerp(from.up, 1 - smooth01(0, .15, k)).normalize(); return out; };
      handAt = rising ? (k) => h0 * (1 - smooth01(0, .3, k)) : (k) => Math.max(1 - smooth01(0, .3, 1 - k), h0 * (1 - smooth01(0, .2, k)));
      dur = hop ? 500 + 700 * from.p.distanceTo(P0.p) / P0.p.distanceTo(P1) : startOut ? 1600 : 3000; bump = hop ? 0 : 2;   // round 5: a longer climb (the pond is far below)
      if (hop) upAt = (k, out) => out.copy(from.up).lerp(to.up, smooth01(0, .8, k)).normalize();
      ease = rising ? (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2) : easeInOut;
    } else {
      const crossing = isOut(from.p) !== isOut(to.p);
      if (crossing) {
        const goingOut = isOut(to.p), far = new THREE.Vector3(POND.x, POND.y + 13, POND.z + 32);
        const pts = goingOut ? [from.p, WIN_IN, WIN_OUT, far, to.p] : [from.p, ...(from.p.z < -40 ? [far] : []), WIN_OUT, WIN_IN, to.p];
        const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', .5);
        const tp = goingOut ? [from.t, new THREE.Vector3(-.8, 1.0, -14), new THREE.Vector3(POND.x, POND.y + 2, POND.z - 4), to.t] : [from.t, new THREE.Vector3(-.6, 1.6, -1.5), to.t];
        const tcurve = new THREE.CatmullRomCurve3(tp, false, 'centripetal', .5);
        posAt = (k, out) => out.copy(curve.getPointAt(k)); tgtAt = (k, out) => out.copy(tcurve.getPointAt(k));
        dur = 2300; bump = 6;
      } else {
        const ctrl = from.p.clone().lerp(to.p, .5).lerp(ROOM_MID, .35); ctrl.y += .12;
        const bez = new THREE.QuadraticBezierCurve3(from.p, ctrl, to.p);
        posAt = (k, out) => out.copy(bez.getPoint(k)); tgtAt = (k, out) => out.lerpVectors(from.t, to.t, k);
        if (from.p.distanceTo(to.p) < .01) dur = 300;
      }
      handAt = (k) => h0 * (1 - smooth01(0, .3, k));
    }
    upAt ||= (k, out) => out.copy(from.up).lerp(to.up, smooth01(0, .35, k)).normalize();
    return new Promise((resolve) => { anim = { from, to, posAt, tgtAt, upAt, handAt, ease, dur, bump, t0: performance.now(), u: 0, resolve }; invalidate(); });
  }

  /** room → rink: out of the window, over the city, down onto the top-down landing pose (~3.2 s) */
  const _fa = new THREE.Vector3(), _fb = new THREE.Vector3(), _fq = new THREE.Quaternion(), _fd = new THREE.Vector3();
  function flyOut(from, to) {
    const end = to.p, pondC = to.t;
    const pts = [from.p, WIN_IN, WIN_OUT, new THREE.Vector3(-6, 10, -45), new THREE.Vector3(-58, 50, -320),
      new THREE.Vector3(POND.x + 4, end.y + 40, POND.z + 130), new THREE.Vector3(POND.x, end.y + 10, POND.z + 26), end];
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', .5);
    const kLook = 2.5 / curve.getLength();   // hand the gaze from the room target to the path within the first 2.5 m (before the glass)
    const posAt = (k, out) => out.copy(curve.getPointAt(k));
    const tgtAt = (k, out) => {   // look where it's going (a little down over the city), then settle on the rink
      curve.getPointAt(k, _fa); curve.getPointAt(Math.min(1, k + .035), _fb);
      _fd.subVectors(_fb, _fa); if (_fd.lengthSq() < 1e-8) _fd.set(0, -1, -1e-3); _fd.normalize();
      out.copy(_fa).addScaledVector(_fd, 30); out.y -= 12 * smooth01(.2, .5, k);
      out.lerp(pondC, smooth01(.5, .95, k));
      return out.lerp(from.t, 1 - smooth01(0, kLook, k));
    };
    const upAt = (k, out) => {
      out.copy(UP).lerp(UP_POND, smooth01(.6, .97, k)).normalize();
      const roll = .085 * Math.sin(Math.PI * smooth01(.12, .72, k));   // bank into the left turn
      if (roll) { curve.getPointAt(k, _fa); tgtAt(k, _fb); _fd.subVectors(_fb, _fa).normalize(); out.applyQuaternion(_fq.setFromAxisAngle(_fd, roll)); }
      return out;
    };
    return new Promise((resolve) => { anim = { from, to, posAt, tgtAt, upAt, handAt: (k) => smooth01(.72, 1, k), ease: easeInOut, dur: 3200, bump: 9, t0: performance.now(), u: 0, resolve }; invalidate(); });
  }

  // ---------- rectFor ----------
  const _c = new THREE.Vector3();
  /** screen-space (host px) bounds of a world box, or null if it is behind the camera */
  function projectBox(box) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    camera.updateMatrixWorld();
    for (let i = 0; i < 8; i++) {
      _c.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
      if (_c.z > 1) continue; // behind the camera
      const x = (_c.x * .5 + .5) * W, y = (-_c.y * .5 + .5) * H;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    return isFinite(x0) ? { x0, y0, x1, y1 } : null;
  }
  function rectFor(s) {
    if (s === 'pond') { const hr = host.getBoundingClientRect(); return new DOMRect(hr.left, hr.top, hr.width, hr.height); }
    const box = anchorBoxes[s] || anchorBoxes.hub;
    let { x0, y0, x1, y1 } = projectBox(box) || { x0: W * .4, x1: W * .6, y0: H * .4, y1: H * .6 };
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
    if (hears(ev)) { ptr.x = ((ev.clientX - r.left) / r.width) * 2 - 1; ptr.y = ((ev.clientY - r.top) / r.height) * 2 - 1; stirred = performance.now(); }
    if (ev.target !== canvas) { if (hover) { hover = null; tip.classList.remove('on'); canvas.style.cursor = ''; } return; }
    const h = pick(ev);
    if (h !== hover) { hover = h; tip.textContent = h?.label || ''; tip.classList.toggle('on', !!h); canvas.style.cursor = h ? 'pointer' : ''; }
    if (h) tip.style.transform = `translate(${ev.clientX - r.left + 14}px, ${ev.clientY - r.top + 12}px)`;
  }
  function onClick(ev) { if (ev.target !== canvas) return; const h = pick(ev); if (h) { tip.classList.remove('on'); hover = null; canvas.style.cursor = ''; location.hash = h.hash; } }
  window.addEventListener('pointermove', onMove, { passive: true });
  canvas.addEventListener('click', onClick);

  // ---------- keyboard path to the room's things: real links laid over their projected rects (hub only) ----------
  // Invisible until focused (then a lantern ring + label), pointer-events: none so the canvas keeps the clicks.
  const spotNav = document.createElement('nav'); spotNav.className = 'room-spots'; spotNav.setAttribute('aria-label', 'things in the room');
  const spotLinks = pickBoxes.filter((p) => !p.noLink).map((p) => {
    const a = document.createElement('a'); a.className = 'room-spot'; a.href = p.hash; a.dataset.spot = p.id;
    a.innerHTML = '<span class="room-spot-label"></span>'; spotNav.appendChild(a); return { a, p };
  });
  host.appendChild(spotNav);
  const MON_L = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  function spotText() {
    const s = store?.state || {}, open = (s.tasks || []).filter((t) => !t.done).length, now = store?.now ? store.now() : new Date();
    const next = [...(s.deadlines || [])].filter((d) => !d.done && new Date(d.due) > now).sort((a, b) => new Date(a.due) - new Date(b.due))[0];
    const days = s.workouts && store.dayKey ? daysWith(s.workouts, store.dayKey(now).slice(0, 7)) : 0;
    return {
      easel: [`to-do board`, `to-do board: ${open ? `${open} open sticky note${open === 1 ? '' : 's'}` : 'all clear'} (opens the planner)`],
      notepad: ['notepad · to-dos', "notepad: today's to-do list (opens the planner)"],
      calendar: ['calendar', `calendar: ${MON_L[now.getMonth()]}${next ? `, next deadline ${next.title}` : ''} (opens the planner calendar)`],
      quilt: ['fitness quilt', `fitness quilt${days ? `: ${days} day${days === 1 ? '' : 's'} this month` : ''} (opens fitness)`],
      bookcase: ['course notes', 'bookcase: course notes'],
      window: ['out to the pond', 'window: out to the pond'],
    };
  }
  function labelSpots() { const t = spotText(); for (const { a, p } of spotLinks) { const [short, long] = t[p.id] || [p.label, p.label]; a.firstChild.textContent = short; a.setAttribute('aria-label', long); } }
  labelSpots();
  const offSpotTasks = store?.on?.('tasks', labelSpots), offSpotQuilt = store?.on?.('workouts', labelSpots);
  let spotsOn = null;
  function placeSpots() {
    const on = station === 'hub' && !anim;
    if (on !== spotsOn) { spotsOn = on; spotNav.hidden = !on; spotNav.inert = !on; }
    if (!on) return;
    for (const { a, p } of spotLinks) {
      const r = projectBox(p.box);
      if (!r) { a.style.display = 'none'; continue; }
      a.style.display = ''; a.style.transform = `translate(${r.x0}px, ${r.y0}px)`; a.style.width = `${r.x1 - r.x0}px`; a.style.height = `${r.y1 - r.y0}px`;
    }
  }

  // ---------- the ONE loop (how often it runs: src/world/pace.js) ----------
  const tickers = new Set();
  let last = performance.now(), time = 0, forced = true, writing = true, warm = 3, spotsDirty = true, lost = false;   // warm: render (and compile) behind the covering pond for the first frames
  const stats = { frames: 0, ms: 0 };
  // frame-time governor: steps the pixel ratio down when rendered frames run slow (and back up when there's room)
  // A step is applied at the start of a later frame, never mid-frame (resizing after a render shows a cleared canvas),
  // and not during a camera move or the pond hand-off (no render-target reallocation mid-flight).
  let pendingPR = 0;
  const governor = createGovernor(tier, pr, (next) => { pendingPR = next; });
  let lastDrawn = -1, gap = IDLE;   // rAF time of the previous frame, if that frame rendered live (else -1), and the gap asked for after it
  // How often to draw, and when to stop (pace.js). The pond and the hub are for looking at: they stay awake a minute. On a
  // page the room is only the backdrop: it settles in seconds, and only touching the room itself (not the page) wakes it.
  const onPage = () => station === 'planner' || station === 'notes' || station === 'fitness';
  const hears = (ev) => !onPage() || ev.target === canvas;
  const pace = createPace(frame, { linger: () => (onPage() ? 4000 : 60000), hears });
  function invalidate() { forced = true; pace.soon(); }
  /** the gap this moment needs: every refresh in a camera move, 60 a second while something answers the pointer, else 30 */
  function gapNow() {
    if (anim || tracer) return EVERY;
    if (writing || (hand < 1 ? Math.hypot(ptr.x - ptr.sx, ptr.y - ptr.sy) > 2e-3 : performance.now() - stirred < 1500)) return SMOOTH;   // the room leans with the pointer; the pond ripples under it
    return IDLE;
  }
  function frame(now) {
    const real = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
    const dt = reduced || tracer ? real : real * pace.flow(real); time += dt;   // everything that idles runs on `dt` + `time`; camera, effects and pointer on `real`
    if (lost) {   // no GPU: keep the pond, the ice and any camera move going (a crossing must still finish), draw nothing
      for (const fn of tickers) { try { fn(dt, now); } catch (e) { console.error(e); } }
      applyCamera(real, time);
      if (anim || !reduced && !pace.asleep) pace.next(now, gapNow());
      return;
    }
    if (pendingPR && !anim && hand === 0) { pr = pendingPR; pendingPR = 0; renderer.setPixelRatio(pr); resize(); lastDrawn = -1; }
    if (pond$) { pond$.visible = !covered && pondVisible(); pond$.fullRate = hand > .3; }
    for (const fn of tickers) { try { fn(dt, now); } catch (e) { console.error(e); } }
    applyCamera(real, time);
    stepTracer(real);
    if (spotsDirty || (station === 'hub' && !anim) !== spotsOn) { placeSpots(); spotsDirty = false; }
    writing = false;
    for (const u of room.updaters) { if (u(real, time) === true) writing = true; }
    for (const u of outside.updaters) u(real, time);
    stepEcho(real); if (echoT !== -1) writing = true;
    const iceChanged = !covered && outside.updatePond(pond$?.visible, false, hand > .3);
    const live = anim || writing || !reduced && (!!tracer || !pace.asleep);
    if (warm > 0 && covered && !texWait) {   // compile every program + upload every texture now, not on the first crossing's frames
      if (warm === 3) { outside.updatePond(true, true); forFrames(() => renderer.compile(scene, camera)); }
      let hidden = null;
      if (warm === 2) {            // once from the hub pose too, with hidden meshes shown: the room's programs, textures and buffers
        const v = viewFor('hub');
        camera.up.copy(v.up); camera.position.copy(v.p); camera.lookAt(v.t); camera.fov = v.fov; camera.updateProjectionMatrix();
        hidden = []; scene.traverse((o) => { if (!o.visible && o.material) { hidden.push(o); o.visible = true; } });
        forFrames(() => renderer.compile(scene, camera));
        scene.traverse((o) => {
          for (const m of [].concat(o.material || [])) {
            for (const k in m) { const x = m[k]; if (x && x.isTexture) renderer.initTexture(x); }
            for (const u of Object.values(m.uniforms || {})) if (u?.value?.isTexture) renderer.initTexture(u.value);
          }
        });
      }
      warm--; composer.render();
      if (hidden) for (const o of hidden) o.visible = false;
      if (warm === 1) applyCamera(0, time);   // back to the real pose for the last warm frame
    }
    if (!covered && !texWait && (live || forced || iceChanged)) {
      const t0 = performance.now();
      composer.render();
      stats.frames++; stats.ms += performance.now() - t0;
      forced = false;
      if (stats.frames === 1 || restoring) { restoring = false; revealCanvas(); }   // the still gives way to the live room
      if (lastDrawn >= 0 && live && stats.frames > 10) governor.sample(now - lastDrawn, gap);
      lastDrawn = live ? now : -1;
    } else lastDrawn = -1;
    if (live) pace.next(now, gap = gapNow());
  }
  /** fade the first live frame in over the still (html.room-poster / .world.is-lost), then drop the still */
  let revealT = 0;
  function revealCanvas() {
    const root = document.documentElement;
    if (!root.classList.contains('room-poster') && !host.classList.contains('is-lost')) return;
    host.classList.add('is-revealing');
    const done = () => {
      clearTimeout(revealT); canvas.removeEventListener('transitionend', done);
      root.classList.remove('room-poster'); host.classList.remove('is-lost', 'is-revealing');
    };
    canvas.addEventListener('transitionend', done); clearTimeout(revealT); revealT = setTimeout(done, 600);   // no transition under reduced motion
  }
  // ---------- path tracing at rest ----------
  function stepTracer(dt) {
    sinceResize += dt;
    if (!tracer) return;
    const settled = Math.abs(ptr.x - ptr.sx) < 2e-3 && Math.abs(ptr.y - ptr.sy) < 2e-3;
    const resting = !covered && !anim && hand === 0 && station !== 'pond' && settled && sinceResize > .3 && !document.hidden;
    restT = resting ? restT + dt : 0;
    still = Math.min(1, Math.max(0, still + (resting && restT > .05 ? -dt / .4 : dt / .3)));
    room.setStill(still);
    if (!resting) { if (tracer.state.phase === 'tracing' || tracer.state.phase === 'skipped' || tracer.state.fade > 0) tracer.stop(); }
    else if (restT > .5 && still === 0 && (tracer.state.phase === 'ready' || tracer.state.phase === 'idle')) tracer.start();
    if (tracer.state.phase === 'tracing') tracer.step();
    ptBlend.uniforms.uFade.value = tracer.state.phase === 'tracing' ? tracer.state.fade : 0;
    if (tracer.texture) { ptBlend.uniforms.tPT.value = tracer.texture; ptBlend.uniforms.uPremul.value = tracer.premultiplied ? 1 : 0; }
  }
  if (rtWanted(reduced)) {
    ready.then(() => import('./world/rt.js')).then(({ createRayTracer }) => {
      tracer = createRayTracer({ renderer, camera, room: room.root, exclude: [room.fogGlass.group, ...(wash.mesh ? [wash.mesh] : []), ...contact], lights: [moon, fairyA, fairyB] });
      api.rt = tracer;
      store?.on?.('tasks', () => tracer.texturesChanged());
    }).catch((e) => console.warn('[world] path tracer not loaded — raster only.', e));
  }

  // ---------- a lost GPU context (phones drop it under memory pressure, or the GPU driver resets) ----------
  // Lost: draw nothing and show the still behind the canvas (.world.is-lost); the loop keeps the pond and camera moves
  // running (it may never come back: Safari often doesn't restore after repeated losses). Restored: three re-uploads
  // geometry, textures and programs by itself; the baked environment map and shadow maps are redrawn here, and the
  // still stays up until the first frame is actually drawn (that frame recompiles every program).
  let restoring = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();   // tells the browser we want the context back
    lost = true; restoring = false; tracer?.stop();
    clearTimeout(revealT); host.classList.remove('is-revealing'); host.classList.add('is-lost');
    invalidate();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false; lastDrawn = -1; restoring = true;
    bakeEnvironment(); renderer.shadowMap.needsUpdate = true;
    if (pond$) outside.updatePond(true, true);
    resize();
  });

  // reduced motion: no loop; step the ice on a slow cadence and render only if it changed
  const slow = reduced ? setInterval(() => pace.soon(), 1000) : 0;
  function onVis() { lastDrawn = -1; if (document.hidden) pace.stop(); else { last = performance.now(); pace.wake(); invalidate(); } }
  document.addEventListener('visibilitychange', onVis);

  if (pond$) outside.setPond(pond$);
  renderer.shadowMap.needsUpdate = true;
  ro.observe(host); resize();
  applyCamera(0, 0);

  const api = {
    go, rectFor,
    /** resolves once the textures are painted (round 28); isReady says whether that has happened */
    ready, get isReady() { return !texWait; },
    tick(fn) { tickers.add(fn); invalidate(); return () => tickers.delete(fn); },
    setIce() { /* round 4: the ice is composited by pond.js */ },
    setPond(p) { pond$ = p; outside.setPond(p); invalidate(); },
    /** the pond's world rectangle follows the landing's aspect (W × H logical px) */
    setPondSize(w, h) {
      outside.setPondAspect(w / h); refreshPondBounds();
      if (outside.setRink(pond$?.layout)) {   // round 7: the courtyard rebuilt for this aspect — upload + compile now, not mid-flight
        outside.rinkGroup.traverse((o) => { for (const m of [].concat(o.material || [])) { if (m.map) renderer.initTexture(m.map); } });
        try { forFrames(() => renderer.compile(outside.rinkGroup, camera, scene)); } catch { /* compiled on first sight instead */ }   // round 29: with the scene's lights, into the frames' target
      }
      if (!anim) Object.assign(cur, viewFor(station)); invalidate();
    },
    /** jump a running camera move to its last frame (Esc / click during the flight out) */
    skip() { if (anim && anim.freeze == null) { anim.t0 = performance.now() - anim.dur - 1; invalidate(); } },
    /** debug: hold the running move at u (0..1); null lets it run on */
    scrub(u) { if (!anim) return false; if (u == null) { anim.t0 = performance.now() - anim.u * anim.dur; anim.freeze = null; } else anim.freeze = u; invalidate(); return true; },
    /** true while the full-screen DOM pond covers the view: the loop keeps ticking (pond, ice) but skips rendering */
    setCovered(on) { covered = !!on; invalidate(); },
    get covered() { return covered; },
    /** force-upload the pond canvas now (before the first frame of a hand-off) */
    syncPond() { outside.updatePond(true, true); invalidate(); },
    get hand() { return hand; },
    get station() { return station; },
    get moving() { return !!anim; },
    get pondVisible() { return pondVisible(); },   // debug: is the ice texture being uploaded for this view
    /** debug: which quality tier this device got, and the current pixel ratio (the governor may have lowered it) */
    get quality() { return { tier: tier.name, pr }; },
    get asleep() { return pace.asleep; },   // debug: the loop has stopped until something wakes it
    get lost() { return lost; },   // true while the GPU context is lost (the still shows)
    invalidate, stats, renderer, scene, camera, ptBlend,
    dispose() {
      pace.dispose(); clearInterval(slow); ro.disconnect(); offDone?.(); offPaper?.(); offSpotTasks?.(); offSpotQuilt?.(); room.dispose?.(); clearTimeout(echoTimer); spotNav.remove();
      document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pointermove', onMove);
      composer.dispose?.(); renderer.dispose(); canvas.remove(); tip.remove();
    },
  };
  window.__world = api; // debug handle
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
