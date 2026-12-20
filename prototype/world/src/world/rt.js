// PROTOTYPE — progressive path tracing of the room (three-gpu-pathtracer 0.0.23 + three-mesh-bvh 0.8.3, vendored).
//
// How it fits the raster world:
//   • The world keeps rendering its raster frame every frame. When the camera has been still at a room station for
//     ~0.5 s, this module starts accumulating path-traced samples of a SNAPSHOT of the room (one sample = a few
//     tiles, one tile per frame, so no frame gets heavy) and the world's composer crossfades from the raster frame
//     to the traced one (blend pass, before bloom → bloom / tone map / grain apply to both). Any camera move,
//     resize or navigation drops back to raster at once; tracing resumes after the next 0.5 s of stillness.
//   • Snapshot = proxies of every visible room mesh (instanced meshes baked into merged geometry with vertex
//     colours, unlit MeshBasic glows turned into emissive surfaces), plus copies of the real lights (moon
//     directional, lamp spot, candle / lantern / fairy point lights). The BVH is built once, in a worker
//     (never blocks input); later rests only update the camera (and re-upload paper textures if the to-dos changed).
//   • The window glass + fog film and everything outside are NOT in the traced scene: rays that leave through the
//     window opening return alpha 0, so the blend keeps the live raster there (fog writing, snow, the city).
//     Moonlight still comes in through the opening; a dim night-sky gradient is the environment.
//   • Things the raster animates (tulle breeze, mobile charms, FOV breathing, flames) ease to their rest pose
//     before tracing starts (world.still → 0), so the snapshot and the raster agree. Fairy twinkle and the fog
//     writing keep running in the raster but freeze under the traced image.
// Off: ?rt=0, prefers-reduced-motion, coarse-pointer / narrow screens (unless ?rt=1), or no float render targets.
import * as THREE from 'three';
import { WebGLPathTracer, GradientEquirectTexture, DenoiseMaterial } from 'three-gpu-pathtracer';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { MeshBVH } from 'three-mesh-bvh';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Main-thread side of the vendored BVH worker (three-mesh-bvh's GenerateMeshBVHWorker, trimmed). */
class BVHWorker {
  constructor() {
    this.worker = new Worker(new URL('../../vendor/three-mesh-bvh/generateMeshBVH.worker.js', import.meta.url), { type: 'module' });
    this.running = false;
  }
  generate(geometry, options = {}) {
    if (this.running) return Promise.reject(new Error('BVH worker busy'));
    this.running = true;
    const worker = this.worker;
    const p = new Promise((resolve, reject) => {
      worker.onerror = (e) => reject(new Error(`BVH worker: ${e.message || 'failed to start'}`));
      worker.onmessage = ({ data }) => {
        if (data.error) { reject(new Error(data.error)); worker.onmessage = null; return; }
        if (!data.serialized) return;   // progress
        const { serialized, position } = data;
        const bvh = MeshBVH.deserialize(serialized, geometry, { setIndex: false });
        geometry.attributes.position.array = position;   // the transfer neutered the original
        if (serialized.index) { if (geometry.index) geometry.index.array = serialized.index; else geometry.setIndex(new THREE.BufferAttribute(serialized.index, 1, false)); }
        geometry.boundingBox = bvh.getBoundingBox(new THREE.Box3());
        resolve(bvh); worker.onmessage = null;
      };
      const index = geometry.index ? geometry.index.array : null, position = geometry.attributes.position.array;
      const transfer = [position.buffer]; if (index) transfer.push(index.buffer);
      worker.postMessage({ index, position, options: { ...options, onProgress: null, includedProgressCallback: false, groups: [...geometry.groups] } }, transfer);
    });
    p.finally(() => { this.running = false; });
    return p;
  }
  dispose() { this.worker.terminate(); }
}

/**
 * @param {object} o
 * @param {THREE.WebGLRenderer} o.renderer
 * @param {THREE.Camera} o.camera
 * @param {THREE.Object3D} o.room           room.root
 * @param {THREE.Object3D[]} o.exclude      subtrees left out of the traced scene (fog glass, …)
 * @param {THREE.Light[]} o.lights          scene-level lights to copy (moon, fairy fill); room lights are found by traversal
 */
const FILL = 1.2;   // ceiling fill intensity (see buildSnapshot)
const CLAMP = 2.5;  // max luminance of one path sample (linear) — fireflies are clipped to this
const SOFT = .55;   // minimum roughness in the traced scene
const RES = .4;     // trace resolution (× the canvas buffer), upscaled by the blend pass
export function createRayTracer({ renderer, camera, room, exclude = [], lights = [] }) {
  const gl = renderer.getContext();
  const ok = !!(renderer.capabilities.isWebGL2 && gl.getExtension('EXT_color_buffer_float'));
  const state = { ok, phase: ok ? 'idle' : 'off', samples: 0, fade: 0, error: null, buildMs: 0, sps: 0 };
  if (!ok) return stub(state);

  const pt = new WebGLPathTracer(renderer);
  pt.renderToCanvas = false; pt.renderDelay = 0; pt.minSamples = 0; pt.fadeDuration = 0; pt.dynamicLowRes = false; pt.rasterizeScene = false;
  pt.renderScale = RES; pt.tiles.set(1, 1); pt.bounces = 4; pt.transmissiveBounces = 4; pt.filterGlossyFactor = 1;   // full glossy filtering: kills diffuse→glossy→light fireflies
  pt.multipleImportanceSampling = true;
  pt.textureSize.set(1024, 1024);
  const bvhWorker = new BVHWorker(); pt.setBVHWorker(bvhWorker);
  // per-sample luminance clamp (no orange speckles: any single path brighter than CLAMP is scaled down before it is
  // accumulated). Patched into the vendored material's shader string at runtime; the vendored file is untouched.
  {
    const ptm = pt._pathTracer?.material, key = 'gl_FragColor.a *= opacity;';
    if (ptm && ptm.fragmentShader.split(key).length === 2) {
      ptm.fragmentShader = ptm.fragmentShader.replace(key, `{ float lum_ = dot( gl_FragColor.rgb, vec3( .2126, .7152, .0722 ) ); if ( lum_ > ${CLAMP.toFixed(2)} ) gl_FragColor.rgb *= ${CLAMP.toFixed(2)} / lum_; }\n` + key);
      ptm.needsUpdate = true; state.clamp = CLAMP;
    } else { state.clamp = 0; console.warn('[rt] luminance clamp not applied (shader changed)'); }
  }

  // ---------- snapshot scene ----------
  const ptScene = new THREE.Scene(); ptScene.background = null;
  const env = new GradientEquirectTexture(64);
  env.topColor.set(0x18214a).multiplyScalar(.9); env.bottomColor.set(0x3b2b5e).multiplyScalar(.35); env.exponent = 2; env.update();
  ptScene.environment = env; ptScene.environmentIntensity = 1.0;
  const matCache = new Map();
  // Small unlit glows (fairy bulbs, flames, star charms, the lamp bulb) as emitters only add fireflies: a ray hits a
  // 1 cm bulb rarely but very brightly. Their light already comes from the analytic point/spot lights, so in the
  // traced scene they are MATTE (camera rays that hit them return alpha 0 → the live raster glow, twinkle included,
  // shows through), they emit nothing and cast no shadow.
  const GLOW = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1 }); GLOW.matte = true; GLOW.castShadow = false;
  // The tracer samples alphaMap with the RAW uv (no repeat/offset) and does not keep a colour map's alpha reliably, so
  // a material that is cut out by alpha (tulle net, fur/fluff shells, the rug outline) gets a baked 1× alpha texture:
  // its alphaMap tiled by its repeat, times its map's alpha when it alpha-tests. Cached per (alphaMap, map) pair.
  const alphaCache = new Map();
  function bakeAlpha(m) {
    const a = m.alphaMap, mp = m.alphaTest > 0 && m.map?.image ? m.map : null, key = (a?.uuid || '-') + (mp?.uuid || '-');
    if (alphaCache.has(key)) return alphaCache.get(key);
    const N = 1024, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
    if (a?.image) {
      const rx = a.repeat.x, ry = a.repeat.y, tw = N / rx, th = N / ry;
      for (let i = 0; i < Math.ceil(rx); i++) for (let j = 0; j < Math.ceil(ry); j++) g.drawImage(a.image, i * tw, j * th, tw, th);
    }
    if (mp) {   // multiply by the map's alpha (canvas maps here are unflipped 2D canvases, same orientation)
      const d = g.getImageData(0, 0, N, N), mc = document.createElement('canvas'); mc.width = mc.height = N;
      const mg = mc.getContext('2d'); mg.drawImage(mp.image, 0, 0, N, N); const md = mg.getImageData(0, 0, N, N).data;
      for (let i = 0; i < d.data.length; i += 4) { const k = md[i + 3] / 255; d.data[i] *= k; d.data[i + 1] *= k; d.data[i + 2] *= k; }
      g.putImageData(d, 0, 0);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.flipY = (a || mp).flipY;
    alphaCache.set(key, t); return t;
  }
  function ptMat(m) {
    if (matCache.has(m)) return matCache.get(m);
    let out = m;
    if (!m || m.isShaderMaterial || m.isPointsMaterial || m.isLineBasicMaterial || m.blending === THREE.AdditiveBlending) out = null;
    else if (m.isMeshBasicMaterial) out = GLOW;   // small unlit glows (bulbs, flames, charms): see GLOW
    else {
      const noAlpha = !!m.userData.ptNoAlpha, cutout = !noAlpha && (!!m.alphaMap || (m.alphaTest > 0 && m.map));
      // raster-only emissive fakes (glow on petals, the candle jar, …) become real emitters in a path tracer → fireflies.
      // The real light comes from the point/spot lights, so drop them unless the material asks to keep (some of) it.
      const glowScale = m.userData.ptEmissive, fakeGlow = m.emissive && m.emissiveIntensity > 0 && glowScale == null;
      // soft look: no hard glints. Every lit material is traced rougher and less metallic; glass (transmission) is
      // traced as a frosted, semi-opaque solid (jars, vase, the glass folders), which converges without caustic noise.
      const glossy = m.roughness < SOFT || m.metalness > .45 || m.transmission > 0 || m.clearcoat > 0;
      if (glossy || cutout || noAlpha || fakeGlow || glowScale != null || m.userData.ptOpacity != null) {
        out = m.clone();
        if (glossy) {
          out.roughness = Math.max(m.roughness, SOFT); out.metalness = Math.min(m.metalness, .45);
          if (m.clearcoat) out.clearcoat = 0;
          if (m.transmission > 0) { out.transmission = 0; out.transparent = true; out.opacity = .55; out.roughness = .7; }
        }
        if (noAlpha) out.alphaMap = null;
        if (cutout) out.alphaMap = bakeAlpha(m);
        if (fakeGlow) out.emissiveIntensity = 0;
        else if (glowScale != null) out.emissiveIntensity = m.emissiveIntensity * glowScale;
        if (m.userData.ptOpacity != null) out.opacity = m.userData.ptOpacity;
      }
    }
    matCache.set(m, out); return out;
  }
  const excluded = new Set(); for (const e of exclude) e?.traverse((o) => excluded.add(o));
  const _m = new THREE.Matrix4(), _c = new THREE.Color();
  function addProxy(geo, mat, matrix) {
    // a single material on a geometry WITH groups (Box/Cylinder/Extrude…) would be read as a multi-material
    // mesh by the generator (group.materialIndex 0..5 → neighbouring materials): strip the groups, sharing the buffers
    if (geo.groups.length) {
      const g = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); geo = g;
    }
    const p = new THREE.Mesh(geo, mat); p.matrixAutoUpdate = false; p.matrix.copy(matrix); ptScene.add(p); return p;
  }
  function bakeInstanced(o) {
    const mat0 = Array.isArray(o.material) ? o.material[0] : o.material, mat = ptMat(mat0); if (!mat) return;
    let src = o.geometry;
    if (o.name === 'bulbs') src = new THREE.IcosahedronGeometry(src.parameters?.radius || .0105, 0);   // tiny emissive spheres: 20 tris is plenty
    src = src.index ? src.toNonIndexed() : src.clone();
    for (const k of Object.keys(src.attributes)) if (!['position', 'normal', 'uv'].includes(k)) src.deleteAttribute(k);
    const parts = [], colored = !!o.instanceColor && o.name !== 'bulbs';
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, _m); _m.premultiply(o.matrixWorld);
      const g = src.clone(); g.applyMatrix4(_m);
      if (colored) { o.getColorAt(i, _c); const n = g.attributes.position.count, col = new Float32Array(n * 3); for (let v = 0; v < n; v++) { col[v * 3] = _c.r; col[v * 3 + 1] = _c.g; col[v * 3 + 2] = _c.b; } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
      parts.push(g);
    }
    const merged = mergeGeometries(parts, false); if (!merged) return;
    let m = mat;
    if (colored) { m = mat.clone(); m.vertexColors = true; m.color.set(0xffffff); }
    if (o.name === 'bulbs') m = GLOW;
    addProxy(merged, m, new THREE.Matrix4());
  }
  function addMesh(o, matrix) {
    if (Array.isArray(o.material)) {   // this generator gives one material per MESH: split multi-material meshes by group
      const g0 = o.geometry, idx = g0.index; if (!idx) return;   // (all multi-material geometries here are indexed)
      for (const grp of g0.groups) {
        const m = ptMat(o.material[grp.materialIndex]); if (!m) continue;
        const g = new THREE.BufferGeometry(); for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]);
        g.setIndex(new THREE.BufferAttribute(idx.array.slice(grp.start, grp.start + grp.count), 1));
        addProxy(g, m, matrix);
      }
      return;
    }
    const mat = ptMat(o.material); if (!mat) return;
    addProxy(o.geometry, mat, matrix);
  }
  const _pm = new THREE.Matrix4();
  // userData.ptSkip: leave this subtree out of the traced scene; userData.ptProxy: a stand-in Object3D (local to this
  // object) traced in its place — the room uses these for shell-textured fur/fluff (solid sheen surfaces instead).
  function walk(o) {
    if (!o.visible || excluded.has(o)) return;
    const px = o.userData.ptProxy;
    if (px) { px.updateMatrixWorld(true); px.traverse((c) => { if (c.isMesh) addMesh(c, _pm.multiplyMatrices(o.matrixWorld, c.matrixWorld).clone()); }); }
    if (o.userData.ptSkip) return;
    if (o.isInstancedMesh) bakeInstanced(o);
    else if (o.isMesh) addMesh(o, o.matrixWorld);
    else if (o.isLight && o.intensity > 0) copyLight(o);
    for (const c of o.children) walk(c);
  }
  function buildSnapshot() {
    ptScene.clear(); ptScene.environment = env;
    room.updateMatrixWorld(true);
    walk(room);
    for (const l of lights) copyLight(l);
    // The raster frame has non-physical ambient (hemisphere .32 + a dim room environment) that a closed room never gets
    // in a path tracer, so the traced room came out far darker. A broad, dim, cool area light on the ceiling stands in
    // for it (frostDim = moonlit ambient); the bounce light around the room is then real.
    const fill = new THREE.RectAreaLight(new THREE.Color(0x8e9bb8).lerp(new THREE.Color(0xfbe7b5), .55), FILL, 7, 5);   // frostDim → cream: a hazy, warm-neutral fill fill.position.set(-.25, 3.05, .2); fill.lookAt(-.25, 0, .2); ptScene.add(fill);
    ptScene.updateMatrixWorld(true);
  }
  // Soft light stand-ins: point lights (candle, lanterns, the two fairy-garland fills) become pairs of hemispherical
  // spot lights WITH A RADIUS (a glowing disc: soft shadows, no pinpoint highlights). The garland fills get a big
  // radius (.35 m), the flames a small one. The lamp spot gets a wider radius too.
  const HEMI = Math.PI / 2 * .999;
  function softSpot(p, color, intensity, radius, dir, distance, decay) {
    const c = new THREE.SpotLight(color, intensity, distance, HEMI, 0, decay); c.radius = radius;
    c.position.copy(p); const t = new THREE.Object3D(); t.position.copy(p).add(dir); ptScene.add(t, c); c.target = t;
  }
  function copyLight(l) {
    const p = new THREE.Vector3(); l.getWorldPosition(p);
    if (l.isSpotLight) { const c = new THREE.SpotLight(l.color, l.intensity, l.distance, l.angle, Math.max(l.penumbra, .8), l.decay); const t = new THREE.Object3D(); l.target.getWorldPosition(t.position); ptScene.add(t); c.target = t; c.radius = .07; c.position.copy(p); ptScene.add(c); }
    else if (l.isDirectionalLight) { const c = new THREE.DirectionalLight(l.color, l.intensity); const t = new THREE.Object3D(); l.target.getWorldPosition(t.position); ptScene.add(t); c.target = t; c.position.copy(p); ptScene.add(c); }
    else if (l.isPointLight) {
      const I = l.userData.baseIntensity ?? l.intensity, r = l.userData.ptRadius ?? (l.distance >= 5 ? .35 : .05);
      softSpot(p, l.color, I, r, new THREE.Vector3(0, 1, 0), l.distance, l.decay);
      softSpot(p, l.color, I, r, new THREE.Vector3(0, -1, 0), l.distance, l.decay);
    }
  }

  // ---------- optional denoise (vendored DenoiseMaterial: an edge-aware 'smart' blur on the accumulated frame) ----------
  const dnMat = new DenoiseMaterial({ sigma: 2.2, kSigma: 1.0, threshold: .07 }); const dnQuad = new FullScreenQuad(dnMat);
  let dnRT = null;
  function denoise() {
    const src = pt.target;
    if (!dnRT || dnRT.width !== src.width || dnRT.height !== src.height) {
      dnRT?.dispose();
      dnRT = new THREE.WebGLRenderTarget(src.width, src.height, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    }
    dnMat.uniforms.map.value = src.texture;
    renderer.setRenderTarget(dnRT); dnQuad.render(renderer);
  }

  // ---------- lifecycle ----------
  // Val never sees grain: samples accumulate OFF-screen; the traced frame only starts to crossfade in once it has
  // SHOW samples, and if that can't happen within BUDGET ms the trace is abandoned for this rest
  // (phase 'skipped'), so the raster frame simply stays.
  // The denoiser is off by default: on this room it smeared the calendar and sticky-note text and left worm-like
  // artefacts (?rtdn=1 turns it back on for comparison).
  const SHOW = 96, FADE = 24, BUDGET = 4000, MAX = 512, DENOISE = new URLSearchParams(location.search).get('rtdn') === '1';
  let building = null, built = false, texturesDirty = false, t0 = 0, lastSamples = 0, spsT = 0, denoised = false;
  async function ensureBuilt() {
    if (built || building) return building;
    state.phase = 'building'; const tb = performance.now();
    buildSnapshot();
    building = pt.setSceneAsync(ptScene, camera).then(() => { built = true; building = null; state.buildMs = Math.round(performance.now() - tb); state.phase = 'ready'; })
      .catch((e) => { building = null; state.phase = 'off'; state.error = String(e?.message || e); console.warn('[rt] path tracer unavailable:', e); });
    return building;
  }
  return {
    state,
    /** the frame to blend once it is showable (≥ SHOW samples), else nothing */
    get texture() { return built && denoised ? (DENOISE ? dnRT.texture : pt.target.texture) : null; },
    /** whether `texture` is already premultiplied by alpha (the denoiser output is) */
    get premultiplied() { return DENOISE; },
    get samples() { return built ? pt.samples : 0; },
    /** begin (or resume) accumulating from the current camera pose */
    start() {
      if (state.phase === 'off' || state.phase === 'skipped') return;
      if (!built) { ensureBuilt(); return; }
      if (texturesDirty) { texturesDirty = false; pt.updateMaterials(); }
      pt.setCamera(camera); pt.reset(); denoised = false;
      state.phase = 'tracing'; state.fade = 0; t0 = performance.now(); lastSamples = 0; spsT = t0;
    },
    /** drop the traced image (camera moved / resized / navigated) */
    stop() { if (state.phase === 'tracing' || state.phase === 'skipped') state.phase = built ? 'ready' : 'idle'; state.fade = 0; denoised = false; if (built) pt.reset(); },
    /** paper textures changed (to-dos / calendar): re-upload before the next accumulation */
    texturesChanged() { texturesDirty = true; if (state.phase === 'tracing') { this.stop(); } },
    /** one step per frame while tracing; returns true while it still wants frames */
    step() {
      if (state.phase !== 'tracing' || !built || pt.isCompiling) return state.phase === 'tracing';
      const prevRT = renderer.getRenderTarget();
      const now = performance.now();
      if (pt.samples < MAX) {
        pt.renderSample();
        if (pt.samples >= SHOW) { if (DENOISE) denoise(); denoised = true; }
      }
      renderer.setRenderTarget(prevRT);
      state.samples = pt.samples;
      if (now - spsT > 1000) { state.sps = Math.round((pt.samples - lastSamples) * 1000 / (now - spsT) * 10) / 10; lastSamples = pt.samples; spsT = now; }
      if (!denoised && now - t0 > BUDGET) { state.phase = 'skipped'; state.fade = 0; return false; }   // too slow here: stay raster
      const k = Math.min(1, Math.max(0, (pt.samples - SHOW) / FADE)); state.fade = denoised ? k * k * (3 - 2 * k) : 0;
      return true;
    },
    /** debug: run n samples synchronously (blocks; for verification only) */
    debugSamples(n = 16) { if (state.phase !== 'tracing') return 0; for (let i = 0; i < n; i++) this.step(); return pt.samples; },
    debug: { scene: ptScene, pt, get raw() { return pt.target.texture; } },
    dispose() { bvhWorker.dispose(); pt.dispose?.(); env.dispose(); dnRT?.dispose(); dnMat.dispose(); dnQuad.dispose(); },
  };
}

function stub(state) {
  return { state, texture: null, samples: 0, start() {}, stop() {}, texturesChanged() {}, step() { return false; }, debugSamples() { return 0; }, debug: {}, dispose() {} };
}
