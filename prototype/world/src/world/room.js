// PROTOTYPE — the fairy-lit room. Units are metres. Back (window) wall is z = -3, floor y = 0, ceiling y = 3.1,
// side walls x = ±4. Layout (left → right on the back wall): bookcase (Notes) · window · desk + cork board (Planner).
// Static meshes are tagged userData.merge and later baked into one mesh per material (see mergeStatic in world.js).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as T from './textures.js';
import { createFairyLights, swag, drop, chain } from './fairy.js';
import { createFogGlass } from './fog.js';

const { rand } = T;
export const ROOM = { W: 8, D: 6.5, H: 3.1, backZ: -3, win: { x0: -2.0, x1: .8, y0: 1.0, y1: 2.75 }, glassZ: -3.12 };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function mesh(geo, mat, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, cast = true, receive = true, merge = true, parent } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  m.castShadow = cast; m.receiveShadow = receive; m.userData.merge = merge;
  parent?.add(m);
  return m;
}
const box = (w, h, d, mat, o) => mesh(new THREE.BoxGeometry(w, h, d), mat, o);
const std = (o) => new THREE.MeshStandardMaterial(o);

export function buildRoom({ reduced }) {
  const root = new THREE.Group(); root.name = 'room';
  const anchors = {}, updaters = [], lights = {};
  const W = ROOM.win;

  // ---------- materials ----------
  const wallMat = std({ map: T.plasterTexture({ base: '#ead7c7' }), roughness: .95 });
  const ceilMat = std({ map: T.plasterTexture({ base: '#d9c6b8', repeat: [4, 3] }), roughness: 1 });
  const floorMat = std({ map: T.woodTexture({ light: '#a7774f', dark: '#6b4631', planks: 9, repeat: [2, 2] }), roughness: .62 });
  const trimMat = std({ color: 0xf1e6d6, roughness: .55 });
  const oak = std({ map: T.woodTexture({ light: '#c79a6e', dark: '#8f6343', repeat: [1, 1] }), roughness: .5 });
  const walnut = std({ map: T.woodTexture({ light: '#8a5f43', dark: '#4e3224' }), roughness: .55 });
  const brass = std({ color: 0xc9a25a, metalness: .85, roughness: .32 });
  const ceramic = std({ color: 0xf0e4d6, roughness: .35 });
  const paperMat = std({ color: 0xfaf3e6, roughness: .9 });

  // ---------- shell ----------
  const H = ROOM.H, bz = ROOM.backZ, t = .22;
  const backL = box(W.x0 + 4, H, t, wallMat, { x: (-4 + W.x0) / 2, y: H / 2, z: bz - t / 2, parent: root });
  const backR = box(4 - W.x1, H, t, wallMat, { x: (W.x1 + 4) / 2, y: H / 2, z: bz - t / 2, parent: root });
  box(W.x1 - W.x0, W.y0, t, wallMat, { x: (W.x0 + W.x1) / 2, y: W.y0 / 2, z: bz - t / 2, parent: root });
  box(W.x1 - W.x0, H - W.y1, t, wallMat, { x: (W.x0 + W.x1) / 2, y: (H + W.y1) / 2, z: bz - t / 2, parent: root });
  [backL, backR].forEach((m) => (m.geometry.attributes.uv.array.forEach((v, i, a) => { a[i] = v * 1.5; })));
  mesh(new THREE.PlaneGeometry(8, 6.5), floorMat, { rx: -Math.PI / 2, y: 0, z: .25, cast: false, parent: root });
  mesh(new THREE.PlaneGeometry(8, 6.5), ceilMat, { rx: Math.PI / 2, y: H, z: .25, cast: false, receive: false, parent: root });
  mesh(new THREE.PlaneGeometry(6.5, H), wallMat, { ry: Math.PI / 2, x: -4, y: H / 2, z: .25, cast: false, parent: root });
  mesh(new THREE.PlaneGeometry(6.5, H), wallMat, { ry: -Math.PI / 2, x: 4, y: H / 2, z: .25, cast: false, parent: root });
  mesh(new THREE.PlaneGeometry(8, H), wallMat, { ry: Math.PI, y: H / 2, z: 3.5, cast: false, parent: root });
  // skirting boards
  box(8, .1, .02, trimMat, { y: .05, z: bz + .01, parent: root });
  box(.02, .1, 6.5, trimMat, { x: -3.99, y: .05, z: .25, parent: root });
  box(.02, .1, 6.5, trimMat, { x: 3.99, y: .05, z: .25, parent: root });

  // ---------- window: frame, mullions, sill, glass + fog ----------
  const ww = W.x1 - W.x0, wh = W.y1 - W.y0, cx = (W.x0 + W.x1) / 2, cy = (W.y0 + W.y1) / 2, fz = bz - .1;
  const fw = .075;
  box(ww + fw * 2, fw, .26, trimMat, { x: cx, y: W.y1 + fw / 2, z: fz, parent: root });
  box(fw, wh, .26, trimMat, { x: W.x0 - fw / 2 + .0, y: cy, z: fz, parent: root });
  box(fw, wh, .26, trimMat, { x: W.x1 + fw / 2, y: cy, z: fz, parent: root });
  box(.045, wh, .06, trimMat, { x: cx, y: cy, z: ROOM.glassZ, parent: root });           // mullion
  box(ww, .045, .06, trimMat, { x: cx, y: W.y0 + wh * .7, z: ROOM.glassZ, parent: root }); // transom
  // outer casing on the wall face
  box(ww + .36, .09, .03, trimMat, { x: cx, y: W.y1 + .12, z: bz + .015, parent: root });
  box(.09, wh + .2, .03, trimMat, { x: W.x0 - .13, y: cy + .05, z: bz + .015, parent: root });
  box(.09, wh + .2, .03, trimMat, { x: W.x1 + .13, y: cy + .05, z: bz + .015, parent: root });
  const sill = box(ww + .5, .05, .36, trimMat, { x: cx, y: W.y0 - .02, z: bz - .04, parent: root });
  const fogGlass = createFogGlass({ width: ww, height: wh, reduced });
  fogGlass.group.position.set(cx, cy, ROOM.glassZ);
  root.add(fogGlass.group);
  anchors.window = fogGlass.glass;
  updaters.push((dt) => fogGlass.update(dt));

  // curtain rod + sheer curtains (vertex sway in the shader)
  mesh(new THREE.CylinderGeometry(.012, .012, ww + 1.2, 8), brass, { rz: Math.PI / 2, x: cx, y: 2.98, z: bz + .12, cast: false, parent: root });
  const sheer = T.sheerTexture();
  const curtainUniforms = { uTime: { value: 0 } };
  const curtainMat = new THREE.MeshStandardMaterial({ map: sheer, color: 0xfff4ea, transparent: true, opacity: .5, side: THREE.DoubleSide, roughness: .9, depthWrite: false, emissive: 0x2a1c14, emissiveIntensity: .4 });
  curtainMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = curtainUniforms.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = vec3(position);
      float hang = 1.0 - uv.y;                         // 0 at the rod, 1 at the hem
      transformed.z += sin(position.x * 26.0) * 0.035 + sin(position.x * 9.0 + 1.3) * 0.02;   // folds
      transformed.z += sin(uTime * 0.7 + position.x * 3.0 + position.y * 1.7) * 0.025 * hang;  // breeze from the draughty window
      transformed.x += sin(uTime * 0.5 + position.y * 2.0) * 0.012 * hang;`);
  };
  const mkCurtain = (x0, x1, yb) => {
    const g = new THREE.PlaneGeometry(x1 - x0, 2.96 - yb, 28, 24);
    const m = mesh(g, curtainMat, { x: (x0 + x1) / 2, y: (2.96 + yb) / 2, z: bz + .1, cast: false, receive: false, merge: false, parent: root });
    m.renderOrder = 3; return m;
  };
  mkCurtain(W.x0 - .42, W.x0 + .2, .02);
  mkCurtain(W.x1 - .25, W.x1 + .38, W.y0 + .02);
  updaters.push((dt, t) => { if (!reduced) curtainUniforms.uTime.value = t; });

  // ---------- sill props: lantern, books, tiny ceramic house, bud vase ----------
  const sillY = W.y0 + .005, sillZ = bz - .02;
  const lantern = makeLantern({ brass, scale: 1.25, light: false });
  lantern.group.position.set(W.x0 + .25, sillY, sillZ); root.add(lantern.group); updaters.push(lantern.update);
  lights.sillLantern = lantern.light;
  const books = []; // shared instanced books, filled below
  const pushBook = (x, y, z, w, h, d, col, ry = 0, rz = 0) => books.push({ x, y, z, w, h, d, col, ry, rz });
  pushBook(W.x0 + .62, sillY + .02, sillZ, .26, .04, .18, '#b8868b', .1);
  pushBook(W.x0 + .63, sillY + .06, sillZ, .24, .04, .17, '#e3d3b9', -.05);
  pushBook(W.x0 + .61, sillY + .095, sillZ, .22, .03, .16, '#5d6f8f', .15);
  // ceramic house: box + prism roof + glowing windows
  const house = new THREE.Group(); house.position.set(W.x0 + .95, sillY, sillZ);
  mesh(new THREE.BoxGeometry(.1, .1, .09), ceramic, { y: .05, parent: house });
  const roof = new THREE.CylinderGeometry(.068, .068, .11, 3); roof.rotateX(-Math.PI / 2); roof.rotateY(Math.PI / 2); // ridge along x, apex up
  mesh(roof, std({ color: 0xc98a8f, roughness: .4 }), { y: .134, parent: house });
  const winGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.7, .7) });
  mesh(new THREE.PlaneGeometry(.022, .03), winGlow, { x: -.022, y: .055, z: .0455, cast: false, parent: house });
  mesh(new THREE.PlaneGeometry(.022, .03), winGlow, { x: .022, y: .055, z: .0455, cast: false, parent: house });
  root.add(house);
  // bud vase with dried gypsophila
  const budVase = budVaseWithFlowers(); budVase.position.set(W.x0 + 1.25, sillY, sillZ + .03); root.add(budVase);

  // ---------- the desk (Planner station) ----------
  const desk = new THREE.Group(); desk.name = 'desk'; root.add(desk);
  const dTopY = .76, dx0 = -.45, dx1 = 2.35, dz0 = bz - .0, dz1 = bz + .78;
  const dcx = (dx0 + dx1) / 2, dcz = (dz0 + dz1) / 2;
  const deskTop = mesh(new RoundedBoxGeometry(dx1 - dx0, .045, dz1 - dz0, 2, .012), oak, { x: dcx, y: dTopY - .0225, z: dcz, parent: desk });
  for (const [x, z] of [[dx0 + .05, dz1 - .05], [dx0 + .05, dz0 + .05]]) box(.045, dTopY - .045, .045, oak, { x, y: (dTopY - .045) / 2, z, parent: desk });
  // drawer unit on the right
  box(.5, dTopY - .045, dz1 - dz0 - .04, oak, { x: dx1 - .27, y: (dTopY - .045) / 2, z: dcz, parent: desk });
  for (let i = 0; i < 3; i++) {
    box(.46, .2, .01, std({ color: 0xd9b48d, roughness: .5 }), { x: dx1 - .27, y: .12 + i * .23, z: dz1 - .015, parent: desk });
    box(.08, .012, .02, brass, { x: dx1 - .27, y: .17 + i * .23, z: dz1 - .002, parent: desk });
  }
  anchors.desk = deskTop;

  // open notebook (two pages in a shallow V) + pen
  const nb = new THREE.Group(); nb.position.set(.62, dTopY, bz + .43); nb.rotation.y = -.12;
  mesh(new RoundedBoxGeometry(.46, .012, .31, 1, .004), std({ color: 0xc98a8f, roughness: .7 }), { y: .006, parent: nb });
  const pageL = mesh(new THREE.BoxGeometry(.215, .006, .295), [paperMat, paperMat, std({ map: T.paperTexture({ scribble: 'left' }), roughness: .9 }), paperMat, paperMat, paperMat], { x: -.108, y: .018, rz: .06, parent: nb, merge: false });
  const pageR = mesh(new THREE.BoxGeometry(.215, .006, .295), [paperMat, paperMat, std({ map: T.paperTexture({ scribble: 'right' }), roughness: .9 }), paperMat, paperMat, paperMat], { x: .108, y: .018, rz: -.06, parent: nb, merge: false });
  mesh(new THREE.CylinderGeometry(.004, .004, .15, 8), brass, { x: .29, y: .016, z: .02, rx: Math.PI / 2, rz: .4, parent: nb });
  desk.add(nb);
  // mug with coffee
  const mug = new THREE.Group(); mug.position.set(1.22, dTopY, bz + .55);
  const prof = [V(0, 0, 0), V(.036, 0, 0), V(.04, .005, 0), V(.042, .09, 0), V(.039, .092, 0), V(.036, .01, 0), V(0, .01, 0)].map((p) => new THREE.Vector2(p.x, p.y));
  mesh(new THREE.LatheGeometry(prof, 24), std({ color: 0xe9c9c3, roughness: .35 }), { parent: mug });
  mesh(new THREE.TorusGeometry(.024, .006, 8, 16, Math.PI), std({ color: 0xe9c9c3, roughness: .35 }), { x: .042, y: .048, rz: -Math.PI / 2, parent: mug });
  mesh(new THREE.CircleGeometry(.037, 20), std({ color: 0x3b2418, roughness: .15 }), { y: .078, rx: -Math.PI / 2, parent: mug });
  mesh(new THREE.CylinderGeometry(.06, .06, .006, 24), std({ map: T.knitTexture({ base: '#c9b29a', repeat: [1, 1] }), roughness: 1 }), { y: .003, parent: mug }).position.y = -.0;
  desk.add(mug);
  // candle in an amber jar (flicker light)
  const candle = makeCandle(); candle.group.position.set(.02, dTopY, bz + .52); desk.add(candle.group); updaters.push(candle.update);
  lights.candle = candle.light;
  // tulips in a glass vase
  const tulips = tulipVase(); tulips.position.set(-.22, dTopY, bz + .2); desk.add(tulips);
  // book stack + small books on the desk
  pushBook(1.75, dTopY + .02, bz + .5, .24, .04, .17, '#8fa58a', .3);
  pushBook(1.76, dTopY + .06, bz + .5, .22, .04, .16, '#dcb7a4', .2);
  pushBook(1.74, dTopY + .095, bz + .5, .2, .03, .15, '#4f5b7d', .38);
  // desk lamp (warm spot, casts shadows)
  const lamp = makeLamp({ brass }); lamp.group.position.set(2.05, dTopY, bz + .2); lamp.group.rotation.y = -.5; desk.add(lamp.group);
  lights.lamp = lamp.light; lights.lampTarget = lamp.target;

  // cork board + calendar + pinned notes, above the desk right of the window
  const board = new THREE.Group(); board.position.set(1.72, 1.72, bz + .015); root.add(board);
  box(1.12, .78, .03, walnut, { parent: board });
  mesh(new THREE.PlaneGeometry(1.04, .7), std({ map: T.corkTexture(), roughness: 1 }), { z: .016, cast: false, parent: board });
  mesh(new THREE.PlaneGeometry(.26, .3), std({ map: T.calendarTexture(), roughness: .9 }), { x: .3, y: .02, z: .02, rz: -.02, parent: board });
  const notes = [['#fbe9a6', -.34, .16, .06], ['#f6c9cf', -.12, .2, -.08], ['#cfe3c4', -.3, -.14, -.05], ['#c9dcf2', -.06, -.12, .09], ['#dcd0f2', .06, .12, .04]];
  for (const [c, x, y, r] of notes) {
    mesh(new THREE.PlaneGeometry(.13, .13), std({ color: c, roughness: .9 }), { x, y, z: .019, rz: r, cast: false, parent: board });
    mesh(new THREE.SphereGeometry(.009, 8, 6), std({ color: 0xc9524a, roughness: .4 }), { x: x + .01, y: y + .05, z: .028, parent: board });
  }
  // polaroid
  mesh(new THREE.PlaneGeometry(.11, .13), paperMat, { x: .42, y: -.24, z: .021, rz: .1, cast: false, parent: board });
  mesh(new THREE.PlaneGeometry(.09, .085), std({ color: 0x3b3a66, roughness: .6, emissive: 0x241e48, emissiveIntensity: .4 }), { x: .422, y: -.228, z: .0215, rz: .1, cast: false, parent: board });

  // chair with a knit blanket
  const chair = makeChair({ oak }); chair.position.set(.72, 0, bz + 1.25); chair.rotation.y = Math.PI + .25; root.add(chair);
  // rug
  const rug = new THREE.CircleGeometry(1.3, 48); rug.scale(1.35, 1, 1);
  mesh(rug, std({ map: T.fluffTexture({ base: '#e9d8cc' }), roughness: 1 }), { rx: -Math.PI / 2, x: .2, y: .006, z: -.6, cast: false, parent: root });

  // ---------- bookcase (Notes station) ----------
  const shelf = new THREE.Group(); shelf.name = 'bookcase'; root.add(shelf);
  const sx0 = -3.88, sx1 = -2.48, sTop = 2.3, sd = .38, sz = bz + sd / 2;
  box(.04, sTop, sd, walnut, { x: sx0 + .02, y: sTop / 2, z: sz, parent: shelf });
  box(.04, sTop, sd, walnut, { x: sx1 - .02, y: sTop / 2, z: sz, parent: shelf });
  box(sx1 - sx0, .04, sd + .02, walnut, { x: (sx0 + sx1) / 2, y: sTop - .02, z: sz, parent: shelf });
  box(sx1 - sx0 - .06, sTop, .015, std({ color: 0xcdb6a2, roughness: .9 }), { x: (sx0 + sx1) / 2, y: sTop / 2, z: bz + .008, parent: shelf });
  const levels = [.06, .52, 1.0, 1.5, 1.95];
  for (const y of levels) box(sx1 - sx0 - .06, .03, sd - .02, walnut, { x: (sx0 + sx1) / 2, y, z: sz, parent: shelf });
  // fill shelves with books (skip the folder shelf at 1.0)
  for (const ly of [.06, .52, 1.5, 1.95]) {
    let x = sx0 + .07; const end = sx1 - .07 - (ly === 1.5 ? .34 : ly === .52 ? .25 : 0);
    const pal = ['#b8868b', '#8fa58a', '#5d6f8f', '#e3d3b9', '#c9a35e', '#7c5a78', '#d9b7a8', '#3f4d6b', '#a8b9cf'];
    while (x < end) {
      const w = .022 + rand() * .03, h = .17 + rand() * .12, dd = .15 + rand() * .07;
      if (rand() < .08 && x + h < end) { pushBook(x + h / 2, ly + .015 + w / 2, sz + .02, h, w, dd, pal[Math.floor(rand() * pal.length)]); x += h + .01; continue; }
      pushBook(x + w / 2, ly + .015 + h / 2, sz + .02, w, h, dd, pal[Math.floor(rand() * pal.length)], 0, rand() < .12 ? .12 : 0);
      x += w + .002;
    }
  }
  // small lanterns on shelves + a candle-jar on top
  const l2 = makeLantern({ brass, scale: .8 }); l2.group.position.set(sx1 - .19, 1.515, sz + .02); shelf.add(l2.group); updaters.push(l2.update);
  const l3 = makeLantern({ brass, scale: .7, light: false }); l3.group.position.set(sx1 - .15, .535, sz + .02); shelf.add(l3.group); updaters.push(l3.update);
  lights.shelfLantern = l2.light;
  // potted pothos on top
  const pot = new THREE.Group(); pot.position.set(sx0 + .3, sTop, sz);
  mesh(new THREE.CylinderGeometry(.09, .07, .14, 16), std({ color: 0xd8b9a2, roughness: .6 }), { y: .07, parent: pot });
  shelf.add(pot);

  // three glass folders (classes) standing on the 1.0 shelf, fanned, leaning back
  const folders = new THREE.Group(); folders.name = 'folders'; shelf.add(folders);
  const flute = T.fluteNormalTexture();
  const glassDefs = [
    { code: 'CS 217', tab: '#d9ccf5', mat: { color: 0xe3d8ff, roughness: .42, transmission: 1, thickness: .02, ior: 1.45, attenuationColor: new THREE.Color(0xb9a6f0), attenuationDistance: .12 } },
    { code: 'EE 180', tab: '#b9c3d9', mat: { color: 0x8d93a8, roughness: .08, transmission: .92, thickness: .02, ior: 1.5, attenuationColor: new THREE.Color(0x2e3448), attenuationDistance: .05 } },
    { code: 'EE 292A', tab: '#bfe8d2', mat: { color: 0xd2f5e2, roughness: .16, transmission: 1, thickness: .02, ior: 1.5, normalMap: flute, normalScale: new THREE.Vector2(.9, .9), attenuationColor: new THREE.Color(0x8fd9b3), attenuationDistance: .15 } },
  ];
  anchors.folders = [];
  glassDefs.forEach((g, i) => {
    const f = new THREE.Group();
    f.position.set(sx0 + .27 + i * .41, 1.015, sz - .03); f.rotation.set(-.12, (i - 1) * .1, 0);
    const pm = new THREE.MeshPhysicalMaterial({ metalness: 0, specularIntensity: 1, envMapIntensity: .9, clearcoat: .4, clearcoatRoughness: .2, ...g.mat });
    const sheet = mesh(new RoundedBoxGeometry(.3, .34, .022, 3, .012), pm, { y: .17, cast: false, receive: false, merge: false, parent: f });
    // papers inside (sticking out at the top) + a label tab
    mesh(new THREE.BoxGeometry(.27, .32, .004), paperMat, { y: .19, z: -.002, cast: false, parent: f });
    mesh(new THREE.PlaneGeometry(.12, .045), std({ map: T.labelTexture(g.code, { bg: g.tab }), roughness: .8 }), { x: -.06, y: .345, z: .0, cast: false, parent: f, merge: false });
    folders.add(f); anchors.folders.push(sheet);
  });
  anchors.shelf = folders;

  // ---------- hanging star mobile + crescent moon near the window (the "dreamy doodle" touch) ----------
  const mobile = new THREE.Group(); root.add(mobile);
  const starGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.75, 1.05) });
  const starShape = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 + Math.PI / 2, r = i % 2 ? .022 : .05; i ? starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r) : starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: .01, bevelEnabled: true, bevelSize: .005, bevelThickness: .005, bevelSegments: 2 });
  const moonShape = new THREE.Shape(); moonShape.absarc(0, 0, .07, Math.PI * .3, Math.PI * 1.7, false); moonShape.absarc(.03, .01, .058, Math.PI * 1.55, Math.PI * .45, true);
  const moonGeo = new THREE.ExtrudeGeometry(moonShape, { depth: .012, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2 });
  const threadMat = new THREE.LineBasicMaterial({ color: 0xcfc2b0, transparent: true, opacity: .55 });
  const hangers = [];
  [[W.x0 + .35, .5, 'star'], [W.x0 + .8, .78, 'moon'], [W.x0 + 1.3, .42, 'star'], [W.x1 - .35, .62, 'star'], [W.x1 - .75, .36, 'star']].forEach(([x, L, kind], i) => {
    const h = new THREE.Group(); h.position.set(x, 2.96, bz + .2);
    const charm = new THREE.Mesh(kind === 'moon' ? moonGeo : starGeo, starGlow); charm.position.y = -L; charm.castShadow = false;
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, -L + .05, 0)]), threadMat);
    h.add(charm, line); mobile.add(h); hangers.push({ h, charm, ph: i * 1.7 });
  });
  updaters.push((dt, t) => { if (reduced) return; for (const k of hangers) { k.h.rotation.z = Math.sin(t * .6 + k.ph) * .04; k.charm.rotation.y = Math.sin(t * .4 + k.ph) * .6; } });

  // ---------- ivy hanging from the window head and the bookcase ----------
  root.add(makeIvy([
    [V(W.x0 + .1, 2.88, bz + .14), .9], [V(W.x0 + .5, 2.9, bz + .15), .55], [V(cx + .2, 2.9, bz + .15), .4], [V(W.x1 - .1, 2.88, bz + .14), 1.1],
    [V(sx0 + .28, sTop + .12, sz + .06), 1.2], [V(sx0 + .36, sTop + .12, sz + .1), .8], [V(sx0 + .22, sTop + .1, sz + .12), .55],
  ]));

  // ---------- instanced books ----------
  {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std({ roughness: .75 }), books.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
    books.forEach((b, i) => { p.set(b.x, b.y, b.z); e.set(0, b.ry, b.rz); q.setFromEuler(e); s.set(b.w, b.h, b.d); m.compose(p, q, s); im.setMatrixAt(i, m); im.setColorAt(i, c.set(b.col)); });
    im.castShadow = true; im.receiveShadow = true; root.add(im);
  }

  // ---------- fairy lights ----------
  const z0 = bz + .06;
  const fairy = createFairyLights([
    { points: chain([V(W.x0 - .5, 2.98, bz + .14), V(W.x0 + .55, 2.98, bz + .14), V(cx + .3, 2.98, bz + .14), V(W.x1 + .5, 2.98, bz + .14)], .2), density: 18 },
    { points: drop(V(W.x0 - .2, 2.96, bz + .13), V(W.x0 - .16, 1.05, bz + .13), .025), density: 15 },
    { points: drop(V(W.x1 + .2, 2.96, bz + .13), V(W.x1 + .17, 1.1, bz + .13), .025), density: 15 },
    { points: drop(V(W.x0 - .32, 2.96, bz + .12), V(W.x0 - .3, 1.4, bz + .12), .03), density: 12 },
    { points: drop(V(W.x1 + .33, 2.96, bz + .12), V(W.x1 + .3, 1.5, bz + .12), .03), density: 12 },
    // swags over the cork board / right wall
    { points: chain([V(W.x1 + .5, 2.95, z0), V(1.75, 2.75, z0), V(2.9, 2.95, z0), V(3.95, 2.8, z0)], .22), density: 16 },
    { points: chain([V(1.1, 2.2, z0 + .02), V(1.72, 2.08, z0 + .02), V(2.35, 2.2, z0 + .02)], .08), density: 22 },
    // bookcase top + a drop down its side
    { points: swag(V(sx0, sTop + .06, sz + .2), V(sx1, sTop + .06, sz + .2), .12, 14), density: 20 },
    { points: drop(V(sx1 + .02, sTop, sz + .2), V(sx1 + .03, .3, sz + .2), .03), density: 12 },
    // left + right walls (long swags, frame the hub view)
    { points: chain([V(-3.96, 2.95, bz + .2), V(-3.96, 2.7, -1.2), V(-3.96, 2.95, .6), V(-3.96, 2.7, 2.4)], .28), density: 12 },
    { points: chain([V(3.96, 2.95, bz + .2), V(3.96, 2.7, -1.2), V(3.96, 2.95, .6), V(3.96, 2.7, 2.4)], .28), density: 12 },
    // a fairy-light curtain on the right wall near the corner
    ...[0, 1, 2, 3, 4].map((i) => ({ points: drop(V(3.96, 2.92, -2.75 + i * .22), V(3.96, 1.3 + rand() * .5, -2.75 + i * .22), .015, 8), density: 11 })),
  ], { reduced });
  root.add(fairy.group); updaters.push(fairy.update);
  lights.fairyCount = fairy.count;

  // ---------- dust motes / floating sparkles (magic) ----------
  const motes = makeMotes(reduced); root.add(motes.points); updaters.push(motes.update);

  return { root, anchors, updaters, lights, fogGlass, sill, fairy };
}

// ---------------------------------------------------------------- props
function makeLantern({ brass, scale = 1, light = true }) {
  const g = new THREE.Group(); g.scale.setScalar(scale);
  const w = .09, h = .16;
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) mesh(new THREE.BoxGeometry(.007, h, .007), brass, { x: x * w / 2, y: h / 2 + .012, z: z * w / 2, parent: g });
  mesh(new THREE.BoxGeometry(w + .02, .014, w + .02), brass, { y: .007, parent: g });
  mesh(new THREE.ConeGeometry(w * .78, .05, 4), brass, { y: h + .04, ry: Math.PI / 4, parent: g });
  mesh(new THREE.TorusGeometry(.014, .003, 6, 12), brass, { y: h + .075, parent: g });
  mesh(new THREE.BoxGeometry(w - .004, h - .01, w - .004), new THREE.MeshStandardMaterial({ color: 0xfff1d8, transparent: true, opacity: .16, roughness: .1, depthWrite: false }), { y: h / 2 + .012, cast: false, receive: false, parent: g, merge: false });
  mesh(new THREE.CylinderGeometry(.016, .016, .045, 12), new THREE.MeshStandardMaterial({ color: 0xf4ead8, roughness: .6 }), { y: .036, parent: g, merge: false });
  const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.6, .8) });
  const flame = mesh(new THREE.SphereGeometry(.008, 8, 6), flameMat, { y: .068, cast: false, parent: g, merge: false }); flame.scale.y = 1.9;
  let pl = null;
  if (light) { pl = new THREE.PointLight(0xffa860, .35, 2.2, 2); pl.position.y = .08; g.add(pl); }
  const ph = rand() * 10;
  return {
    group: g, light: pl,
    update(dt, t) { const f = .85 + .15 * Math.sin(t * 13 + ph) * Math.sin(t * 7.3 + ph * 2); flame.scale.set(1, 1.9 * f, 1); if (pl) pl.intensity = .35 * f; },
  };
}

function makeCandle() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(.04, .038, .085, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xffb36a, transparent: true, opacity: .45, roughness: .15, side: THREE.DoubleSide, depthWrite: false, emissive: 0x6a2a08, emissiveIntensity: .6 }), { y: .0425, cast: false, receive: false, parent: g, merge: false });
  mesh(new THREE.CylinderGeometry(.034, .034, .06, 20), new THREE.MeshStandardMaterial({ color: 0xf6e7cf, roughness: .5, emissive: 0x5a2a10, emissiveIntensity: .35 }), { y: .03, parent: g, merge: false });
  const flame = mesh(new THREE.SphereGeometry(.009, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3, .9) }), { y: .078, cast: false, parent: g, merge: false });
  const light = new THREE.PointLight(0xff9a4a, .9, 3.2, 2); light.position.y = .12; g.add(light);
  return {
    group: g, light,
    update(dt, t) { const f = .82 + .18 * (Math.sin(t * 11) * .5 + Math.sin(t * 17.3) * .3 + Math.sin(t * 5.1) * .2); flame.scale.set(1, 2 * f, 1); light.intensity = .9 * f; },
  };
}

function makeLamp({ brass }) {
  const g = new THREE.Group();
  const cream = new THREE.MeshStandardMaterial({ color: 0xf1e3cc, roughness: .5 });
  mesh(new THREE.CylinderGeometry(.08, .09, .025, 24), cream, { y: .0125, parent: g });
  const arm1 = new THREE.CylinderGeometry(.008, .008, .42, 8); arm1.translate(0, .21, 0);
  const a1 = mesh(arm1, brass, { y: .02, rz: .25, parent: g });
  const arm2 = new THREE.CylinderGeometry(.008, .008, .36, 8); arm2.translate(0, .18, 0);
  const a2 = mesh(arm2, brass, { x: -Math.sin(.25) * .42, y: .02 + Math.cos(.25) * .42, rz: -1.15, parent: g });
  const head = new THREE.Group();
  const hx = a2.position.x + Math.sin(1.15) * .36, hy = a2.position.y + Math.cos(1.15) * .36;
  head.position.set(hx, hy, 0); head.rotation.z = -.55; g.add(head);
  const shadeProfile = [new THREE.Vector2(.03, .0), new THREE.Vector2(.045, -.03), new THREE.Vector2(.09, -.12), new THREE.Vector2(.095, -.125)];
  const shade = mesh(new THREE.LatheGeometry(shadeProfile, 28), new THREE.MeshStandardMaterial({ color: 0xf6ead8, roughness: .55, side: THREE.DoubleSide, emissive: 0xffb060, emissiveIntensity: .25 }), { cast: false, receive: false, parent: head, merge: false });
  const bulb = mesh(new THREE.SphereGeometry(.028, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 5.2, 3) }), { y: -.07, cast: false, receive: false, parent: head, merge: false });
  const light = new THREE.SpotLight(0xffd29a, 6, 0, .9, .75, 2);
  light.position.set(0, -.07, 0); head.add(light);
  const target = new THREE.Object3D(); target.position.set(.15, -1, 0); head.add(target); light.target = target;
  light.castShadow = true; light.shadow.mapSize.set(1024, 1024); light.shadow.camera.near = .05; light.shadow.camera.far = 3; light.shadow.bias = -.0006; light.shadow.normalBias = .02; light.shadow.radius = 4;
  return { group: g, light, target, shade, bulb };
}

function tulipVase() {
  const g = new THREE.Group();
  const vase = new THREE.MeshPhysicalMaterial({ color: 0xeef6ff, transmission: 1, roughness: .05, thickness: .02, ior: 1.45, metalness: 0, specularIntensity: 1 });
  const prof = [[.0, 0], [.038, 0], [.045, .03], [.04, .12], [.028, .17], [.03, .19]].map(([x, y]) => new THREE.Vector2(x, y));
  mesh(new THREE.LatheGeometry(prof, 24), vase, { cast: false, receive: false, parent: g, merge: false });
  mesh(new THREE.CylinderGeometry(.036, .036, .09, 16), new THREE.MeshStandardMaterial({ color: 0xbfd9e6, transparent: true, opacity: .25, roughness: .05, depthWrite: false }), { y: .05, cast: false, parent: g, merge: false });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x6f9a5c, roughness: .6 });
  const petal = new THREE.MeshStandardMaterial({ color: 0xf2a7b6, roughness: .55, side: THREE.DoubleSide, emissive: 0x3a1018, emissiveIntensity: .2 });
  const head = new THREE.LatheGeometry([[0, 0], [.018, .006], [.024, .03], [.02, .05], [.012, .058]].map(([x, y]) => new THREE.Vector2(x, y)), 12);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2, lean = .18 + rand() * .2, L = .26 + rand() * .1;
    const end = V(Math.cos(a) * lean * L, L, Math.sin(a) * lean * L);
    const curve = new THREE.QuadraticBezierCurve3(V(0, .02, 0), V(end.x * .2, L * .6, end.z * .2), end);
    mesh(new THREE.TubeGeometry(curve, 10, .0035, 5), stemMat, { parent: g });
    const h = mesh(head, petal, { x: end.x, y: end.y, z: end.z, parent: g }); h.rotation.set(Math.sin(a) * lean, 0, -Math.cos(a) * lean);
  }
  return g;
}

function budVaseWithFlowers() {
  const g = new THREE.Group();
  const prof = [[0, 0], [.025, 0], [.03, .03], [.012, .09], [.014, .11]].map(([x, y]) => new THREE.Vector2(x, y));
  mesh(new THREE.LatheGeometry(prof, 16), new THREE.MeshStandardMaterial({ color: 0xbcd0d9, transparent: true, opacity: .45, roughness: .08, depthWrite: false }), { cast: false, parent: g, merge: false });
  const stem = new THREE.MeshStandardMaterial({ color: 0x8f8f6a, roughness: .8 });
  const bloom = new THREE.MeshStandardMaterial({ color: 0xfff6ea, roughness: .8, emissive: 0x403020, emissiveIntensity: .3 });
  const pts = [];
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2, r = .03 + rand() * .07, L = .18 + rand() * .14;
    const end = V(Math.cos(a) * r, L, Math.sin(a) * r);
    mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(V(0, .05, 0), V(end.x * .3, L * .6, end.z * .3), end), 6, .0015, 3), stem, { cast: false, parent: g });
    for (let k = 0; k < 6; k++) pts.push(end.clone().add(V((rand() - .5) * .04, (rand() - .3) * .03, (rand() - .5) * .04)));
  }
  const im = new THREE.InstancedMesh(new THREE.SphereGeometry(.005, 5, 4), bloom, pts.length);
  pts.forEach((p, i) => im.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
  g.add(im);
  return g;
}

function makeChair({ oak }) {
  const g = new THREE.Group();
  const fabric = new THREE.MeshStandardMaterial({ color: 0xe8d9c8, roughness: .95, map: T.fluffTexture({ base: '#efe3d6', repeat: [1, 1] }) });
  mesh(new RoundedBoxGeometry(.5, .08, .48, 3, .03), fabric, { y: .47, parent: g });
  mesh(new RoundedBoxGeometry(.5, .5, .07, 3, .03), fabric, { y: .78, z: -.22, rx: -.1, parent: g });
  for (const [x, z] of [[-.21, -.2], [.21, -.2], [-.21, .2], [.21, .2]]) mesh(new THREE.CylinderGeometry(.018, .014, .44, 8), oak, { x, y: .22, z, parent: g });
  // knit blanket draped over the backrest: a strip bent along a path (front-hang → over the top → back-hang)
  const geo = new THREE.PlaneGeometry(.44, 1.1, 18, 40), pos = geo.attributes.position;
  const path = (v) => { // v: 0..1 along the blanket length → (y, z) in chair space
    const topY = 1.05, topZ = -.22;
    if (v < .45) { const k = v / .45; return [topY - (1 - k) * .55, topZ + .07 + Math.sin(k * Math.PI * .5) * .0]; }
    if (v < .55) { const k = (v - .45) / .1, a = k * Math.PI; return [topY + Math.sin(a) * .04, topZ + .07 - k * .14]; }
    const k = (v - .55) / .45; return [topY - k * .62, topZ - .07 - k * .03];
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), v = pos.getY(i) / 1.1 + .5;
    const [y, z] = path(v);
    const wr = Math.sin(x * 22 + v * 9) * .012 * Math.min(1, Math.abs(v - .5) * 4);
    pos.setXYZ(i, x * (1 + Math.abs(v - .5) * .2), y, z + wr);
  }
  geo.computeVertexNormals();
  mesh(geo, new THREE.MeshStandardMaterial({ map: T.knitTexture({ base: '#d9a0a8', repeat: [3, 7] }), roughness: 1, side: THREE.DoubleSide }), { parent: g });
  return g;
}

function makeIvy(vines) {
  const g = new THREE.Group();
  const leafTex = T.leafTexture();
  const leafGeo = new THREE.PlaneGeometry(.06, .06); leafGeo.translate(0, -.026, 0);
  const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: .5, side: THREE.DoubleSide, roughness: .7, color: 0xb8d0a8 });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5a6e45, roughness: .8 });
  const mats = [], stems = [];
  for (const [top, L] of vines) {
    const pts = []; for (let i = 0; i <= 8; i++) { const k = i / 8; pts.push(V(top.x + Math.sin(k * 5 + top.x) * .05, top.y - k * L, top.z + Math.sin(k * 3) * .03 + k * .03)); }
    const curve = new THREE.CatmullRomCurve3(pts);
    stems.push(new THREE.TubeGeometry(curve, 16, .003, 4));
    const n = Math.round(L * 22);
    for (let i = 0; i < n; i++) {
      const p = curve.getPointAt(i / n);
      const m = new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler((rand() - .5) * .8, rand() * Math.PI * 2, (rand() - .5) * 1.2 + (i % 2 ? .7 : -.7))), new THREE.Vector3().setScalar(.7 + rand() * .6 - i / n * .3));
      mats.push(m);
    }
  }
  for (const s of stems) { const m = new THREE.Mesh(s, stemMat); m.userData.merge = true; g.add(m); }
  const im = new THREE.InstancedMesh(leafGeo, leafMat, mats.length);
  mats.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = true;
  g.add(im);
  return g;
}

function makeMotes(reduced) {
  const N = 140, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3] = -3.5 + rand() * 7; pos[i * 3 + 1] = .3 + rand() * 2.6; pos[i * 3 + 2] = -2.9 + rand() * 4.5; seed[i] = rand() * 100; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uTex: { value: T.glowTexture(64, 3) } },
    vertexShader: `attribute float seed; uniform float uTime; uniform float uPx; varying float vA;
      void main(){ vec3 p = position; float t = uTime*0.08 + seed;
        p += vec3(sin(t*1.3)*0.25, sin(t*0.9+seed)*0.18, cos(t*1.1)*0.25);
        vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv;
        vA = 0.35 + 0.65*pow(0.5+0.5*sin(uTime*0.9+seed*3.0), 3.0);
        gl_PointSize = uPx * (8.0 / -mv.z); }`,
    fragmentShader: `uniform sampler2D uTex; varying float vA;
      void main(){ float a = texture2D(uTex, gl_PointCoord).r * vA; gl_FragColor = vec4(vec3(1.5,1.05,0.5)*a*0.8, a); }`,
  });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false;
  return { points, mat, update(dt, t) { if (!reduced) mat.uniforms.uTime.value = t; } };
}
