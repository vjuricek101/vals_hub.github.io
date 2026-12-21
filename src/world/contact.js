// Contact shadows (round 14), baked ONCE at start-up: the soft dark where things meet the floor or the desk.
// An orthographic camera looks UP from just under the surface and draws the DOWN-facing faces of everything within
// `height` above it as darkness that fades with height (front faces only: the surface's own up-facing top is culled,
// and an object's bottom lands right at the contact, darkest). Two blur passes soften it; the pixels are read back into
// a plain DataTexture (so a lost GPU context restores it like any texture) and laid on transparent planes.
// Costs nothing per frame: a textured quad or two per surface. The chair's small idle sway isn't followed (centimetres).
import * as THREE from 'three';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const DEPTH_LINE = 'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );';

/**
 * @param {{x0:number,x1:number,z0:number,z1:number}} area  world rectangle on the surface
 * @param {number} y          the surface's height
 * @param {number} height     how far above the surface things still darken it
 * @param {Array<{area?:object, lift:number}>} planes  where to lay the result: the whole area (no `area`) or a part of
 *                            it, `lift` metres above the surface (e.g. the floor at 2 mm, and over the rug above its pile)
 * @param {Array<THREE.Object3D>} hide  objects that must not cast (flat things lying on the surface: the rug)
 * @returns {THREE.Group} the planes
 */
export function bakeContactShadow(renderer, scene, { area, y, height, planes = [{ lift: .002 }], pxPerM = 96, blur = 2.5, opacity = .6, hide = [] }) {
  const { x0, x1, z0, z1 } = area, w = x1 - x0, d = z1 - z0;
  const rw = Math.min(1024, Math.round(w * pxPerM)), rh = Math.min(1024, Math.round(d * pxPerM));
  const rtA = new THREE.WebGLRenderTarget(rw, rh), rtB = new THREE.WebGLRenderTarget(rw, rh, { depthBuffer: false });

  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, .0005, height + .001);
  cam.position.set((x0 + x1) / 2, y - .001, (z0 + z1) / 2); cam.rotation.x = Math.PI / 2; cam.updateMatrixWorld();   // looking up; image top = +z

  // nearest to the surface wins (depth test), drawn as black with alpha = closeness
  const depthMat = new THREE.MeshDepthMaterial({ side: THREE.FrontSide });
  depthMat.onBeforeCompile = (sh) => {
    if (!sh.fragmentShader.includes(DEPTH_LINE)) console.warn('[contact] three\'s depth shader changed: contact shadows will be wrong');
    sh.fragmentShader = sh.fragmentShader.replace(DEPTH_LINE, 'float k = 1.0 - fragCoordZ; gl_FragColor = vec4( vec3( 0.0 ), k * k );');   // squared: dark at the contact, a quick fade above
  };

  const prevTarget = renderer.getRenderTarget(), prevBg = scene.background, prevOverride = scene.overrideMaterial;
  const prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
  const hidden = [];
  const quad = new FullScreenQuad();
  const hMat = new THREE.ShaderMaterial(HorizontalBlurShader), vMat = new THREE.ShaderMaterial(VerticalBlurShader);
  hMat.depthTest = vMat.depthTest = false;
  const px = new Uint8Array(rw * rh * 4);
  try {
    for (const o of hide) if (o?.visible) { o.visible = false; hidden.push(o); }
    scene.traverse((o) => { if ((o.isPoints || o.isSprite || o.isLine) && o.visible) { o.visible = false; hidden.push(o); } });
    scene.background = null; scene.overrideMaterial = depthMat;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(rtA); renderer.clear(); renderer.render(scene, cam);
    scene.overrideMaterial = prevOverride; scene.background = prevBg;
    // blur (twice: wide, then a finer pass to smooth the taps' banding)
    for (const k of [blur, blur * .4]) {
      quad.material = hMat; hMat.uniforms.tDiffuse.value = rtA.texture; hMat.uniforms.h.value = k / rw;
      renderer.setRenderTarget(rtB); renderer.clear(); quad.render(renderer);
      quad.material = vMat; vMat.uniforms.tDiffuse.value = rtB.texture; vMat.uniforms.v.value = k / rh;
      renderer.setRenderTarget(rtA); renderer.clear(); quad.render(renderer);
    }
    renderer.readRenderTargetPixels(rtA, 0, 0, rw, rh, px);
  } finally {   // whatever happens, the room must not be left rendering as silhouettes
    scene.overrideMaterial = prevOverride; scene.background = prevBg;
    for (const o of hidden) o.visible = true;
    renderer.setRenderTarget(prevTarget); renderer.setClearColor(prevClear, prevAlpha);
    rtA.dispose(); rtB.dispose(); depthMat.dispose(); hMat.dispose(); vMat.dispose(); quad.dispose();
  }

  const tex = new THREE.DataTexture(px, rw, rh, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const group = new THREE.Group(); group.name = 'contact-shadow';
  for (const p of planes) {
    const a = p.area || area;
    const geo = new THREE.PlaneGeometry(a.x1 - a.x0, a.z1 - a.z0); geo.rotateX(Math.PI / 2);
    geo.translate((a.x0 + a.x1) / 2, y + p.lift, (a.z0 + a.z1) / 2);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - x0) / w, (pos.getZ(i) - z0) / d);   // the bake's frame: v = 1 → +z
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 1; m.castShadow = m.receiveShadow = false; m.matrixAutoUpdate = false;
    group.add(m);
  }
  return group;
}
