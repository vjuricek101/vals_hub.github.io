// The fairy-lit room. Units are metres. Back (window) wall is z = -3, floor y = 0, ceiling y = 3.1,
// side walls x = ±4. Layout (left → right on the back wall): bookcase (Notes) · a big window over the desk ·
// the wall calendar. On the desk: tulips, the open notepad (to-dos), a candle, a mug, the to-do easel, the lamp.
// Round 5 ("the cozy pass"): no floating motes; the window is bigger (3.0 × 1.9 m); the to-do easel + notepad
// draw Val's sticky notes and the wall calendar draws this month + deadlines, live from the store (paper.js);
// a cosy swivel desk chair (idle sway) with a fluffy blanket; a fuzzy white shell-textured sheepskin rug; tulle
// panels tied back to the sides of the window, softly folded and swaying. Round 6: the desk, chair and rug sit on the
// window's centre line (the hub camera's centre line too); the calendar is a little smaller; the bookcase is a
// narrow, tall case just left of the window so it stays in the zoomed hub frame. Room-level "spots" (easel, notepad, calendar, quilt, bookcase, window)
// are returned for picking and the keyboard links in world.js.
// Static meshes are tagged userData.merge and later baked into one mesh per material (see mergeStatic in world.js).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as T from './textures.js';
import { createFairyLights, swag, drop, chain } from './fairy.js';
import { createFogGlass } from './fog.js';
import { createTodoBoard, createNotepad, createCalendar, TOK } from './paper.js';
import { createRoomQuilt } from './quilt.js';

const { rand } = T;
export const ROOM = { W: 8, D: 6.5, H: 3.1, backZ: -3, win: { x0: -1.75, x1: 1.25, y0: .87, y1: 2.85 }, glassZ: -3.12 };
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
/** fog-glass line. Round 9: blank — the task count was hard to read without ray tracing (the hub cards carry it). */
export const fogLine = () => '';

export function buildRoom({ reduced, store = null, onPaint }) {
  const root = new THREE.Group(); root.name = 'room';
  const anchors = {}, updaters = [], lights = {}, spots = {}, offs = [];
  const motion = { k: reduced ? 0 : 1 };   // 1 = everything sways/flickers; 0 = rest pose (world eases it to 0 before path tracing)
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
  const paperMat = std({ color: TOK.starlight, roughness: .9 });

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
  box(ww + .36, .09, .03, trimMat, { x: cx, y: W.y1 + .11, z: bz + .015, parent: root });
  box(.09, wh + .18, .03, trimMat, { x: W.x0 - .13, y: cy + .04, z: bz + .015, parent: root });
  box(.09, wh + .18, .03, trimMat, { x: W.x1 + .13, y: cy + .04, z: bz + .015, parent: root });
  const sill = box(ww + .5, .05, .36, trimMat, { x: cx, y: W.y0 - .02, z: bz - .04, parent: root });
  const fogGlass = createFogGlass({ width: ww, height: wh, text: fogLine(), reduced });
  fogGlass.group.position.set(cx, cy, ROOM.glassZ);
  root.add(fogGlass.group);
  anchors.window = fogGlass.glass;
  updaters.push((dt) => fogGlass.update(dt));

  // curtain rod + tulle panels (folds baked in the geometry, a slow breeze in the vertex shader)
  mesh(new THREE.CylinderGeometry(.012, .012, ww + 1.1, 8), brass, { rz: Math.PI / 2, x: cx, y: 3.02, z: bz + .16, cast: false, parent: root });
  for (const sx of [-1, 1]) mesh(new THREE.SphereGeometry(.022, 12, 8), brass, { x: cx + sx * (ww / 2 + .55), y: 3.02, z: bz + .16, cast: false, parent: root });
  const tulle = makeTulle({ reduced, motion });                        // tied back to the sides at about mid-height
  tulle.add(W.x0 - .2, W.x0 + .78, W.y0 + .04, bz + .16, 1);
  tulle.add(W.x1 - .78, W.x1 + .2, W.y0 + .04, bz + .16, -1);
  root.add(tulle.group); updaters.push(tulle.update);

  // ---------- sill props: lantern, books, tiny ceramic house, bud vase ----------
  const sillY = W.y0 + .005, sillZ = bz - .02;
  const lantern = makeLantern({ brass, scale: 1.25, light: false, motion });
  lantern.group.position.set(W.x0 + .25, sillY, sillZ); root.add(lantern.group); updaters.push(lantern.update);
  lights.sillLantern = lantern.light;
  const books = []; // shared instanced books, filled below
  const pushBook = (x, y, z, w, h, d, col, ry = 0, rz = 0) => books.push({ x, y, z, w, h, d, col, ry, rz });
  pushBook(W.x0 + .62, sillY + .02, sillZ, .26, .04, .18, '#b8868b', .1);
  pushBook(W.x0 + .63, sillY + .06, sillZ, .24, .04, .17, '#e3d3b9', -.05);
  pushBook(W.x0 + .61, sillY + .095, sillZ, .22, .03, .16, '#5d6f8f', .15);
  const house = new THREE.Group(); house.position.set(W.x1 - .55, sillY, sillZ);
  mesh(new THREE.BoxGeometry(.1, .1, .09), ceramic, { y: .05, parent: house });
  const roof = new THREE.CylinderGeometry(.068, .068, .11, 3); roof.rotateX(-Math.PI / 2); roof.rotateY(Math.PI / 2); // ridge along x, apex up
  mesh(roof, std({ color: 0xc98a8f, roughness: .4 }), { y: .134, parent: house });
  const winGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.7, .7) });
  mesh(new THREE.PlaneGeometry(.022, .03), winGlow, { x: -.022, y: .055, z: .0455, cast: false, parent: house });
  mesh(new THREE.PlaneGeometry(.022, .03), winGlow, { x: .022, y: .055, z: .0455, cast: false, parent: house });
  root.add(house);
  const budVase = budVaseWithFlowers(); budVase.position.set(W.x1 - .25, sillY, sillZ + .03); root.add(budVase);

  // ---------- the desk (Planner station), under the window ----------
  const desk = new THREE.Group(); desk.name = 'desk'; root.add(desk);
  const dTopY = .76, dx0 = cx - 1.5, dx1 = cx + 1.5,   // centred under the window (and on the hub camera's centre line)
  dz0 = bz - .0, dz1 = bz + .8;
  const dcx = (dx0 + dx1) / 2, dcz = (dz0 + dz1) / 2;
  const deskTop = mesh(new RoundedBoxGeometry(dx1 - dx0, .045, dz1 - dz0, 2, .012), oak, { x: dcx, y: dTopY - .0225, z: dcz, parent: desk });
  for (const [x, z] of [[dx0 + .05, dz1 - .05], [dx0 + .05, dz0 + .05]]) box(.045, dTopY - .045, .045, oak, { x, y: (dTopY - .045) / 2, z, parent: desk });
  box(.5, dTopY - .045, dz1 - dz0 - .04, oak, { x: dx1 - .27, y: (dTopY - .045) / 2, z: dcz, parent: desk });
  const drawerFront = std({ color: 0xd9b48d, roughness: .5 });
  for (let i = 0; i < 3; i++) {
    box(.46, .2, .01, drawerFront, { x: dx1 - .27, y: .12 + i * .23, z: dz1 - .015, parent: desk });
    box(.08, .012, .02, brass, { x: dx1 - .27, y: .17 + i * .23, z: dz1 - .002, parent: desk });
  }
  anchors.desk = deskTop;

  // the open notepad (to-dos): two live pages in a shallow V + pen
  const pad = createNotepad(store);
  const nb = new THREE.Group(); nb.position.set(cx - .82, dTopY, bz + .47); nb.rotation.y = .08;
  mesh(new RoundedBoxGeometry(.54, .014, .36, 1, .004), std({ color: 0xc98a8f, roughness: .7 }), { y: .007, parent: nb });
  const pageGeo = new THREE.BoxGeometry(.255, .006, .34);
  mesh(pageGeo, [paperMat, paperMat, std({ map: pad.left, roughness: .9 }), paperMat, paperMat, paperMat], { x: -.128, y: .02, rz: .05, parent: nb, merge: false });
  mesh(pageGeo, [paperMat, paperMat, std({ map: pad.right, roughness: .9 }), paperMat, paperMat, paperMat], { x: .128, y: .02, rz: -.05, parent: nb, merge: false });
  mesh(new THREE.CylinderGeometry(.004, .004, .15, 8), brass, { x: .33, y: .016, z: .03, rx: Math.PI / 2, rz: .4, parent: nb });
  desk.add(nb);
  spots.notepad = { obj: nb, hash: '#planner/today', label: 'notepad · to-dos' };
  // mug with coffee
  const mug = new THREE.Group(); mug.position.set(cx + .36, dTopY, bz + .62);
  const prof = [V(0, 0, 0), V(.036, 0, 0), V(.04, .005, 0), V(.042, .09, 0), V(.039, .092, 0), V(.036, .01, 0), V(0, .01, 0)].map((p) => new THREE.Vector2(p.x, p.y));
  mesh(new THREE.LatheGeometry(prof, 24), std({ color: 0xe9c9c3, roughness: .35 }), { parent: mug });
  mesh(new THREE.TorusGeometry(.024, .006, 8, 16, Math.PI), std({ color: 0xe9c9c3, roughness: .35 }), { x: .042, y: .048, rz: -Math.PI / 2, parent: mug });
  mesh(new THREE.CircleGeometry(.037, 20), std({ color: 0x3b2418, roughness: .15 }), { y: .078, rx: -Math.PI / 2, parent: mug });
  mesh(new THREE.CylinderGeometry(.06, .06, .006, 24), std({ map: T.knitTexture({ base: '#c9b29a', repeat: [1, 1] }), roughness: 1 }), { y: .003, parent: mug });
  desk.add(mug);
  // candle in an amber jar (flicker light)
  const candle = makeCandle(motion); candle.group.position.set(cx - .4, dTopY, bz + .6); desk.add(candle.group); updaters.push(candle.update);
  lights.candle = candle.light;
  // tulips in a glass vase
  const tulips = tulipVase(); tulips.position.set(cx - 1.38, dTopY, bz + .22); desk.add(tulips);
  // book stack
  pushBook(cx + 1.12, dTopY + .02, bz + .58, .24, .04, .17, '#8fa58a', .3);
  pushBook(cx + 1.11, dTopY + .06, bz + .58, .22, .04, .16, '#dcb7a4', .2);
  pushBook(cx + 1.13, dTopY + .095, bz + .58, .2, .03, .15, '#4f5b7d', .38);
  // the to-do easel: a tabletop A-frame holding a cork board of Val's open sticky notes
  const todo = createTodoBoard(store);
  const easel = makeEasel({ oak, walnut, map: todo.texture });
  easel.group.position.set(cx + .72, dTopY, bz + .3); easel.group.rotation.y = -.14; desk.add(easel.group);
  spots.easel = { obj: easel.board, hash: '#planner/today', label: 'to-do board' };
  // desk lamp (warm spot, casts shadows) — the lower-right warm fill
  const lamp = makeLamp({ brass }); lamp.group.position.set(cx + 1.36, dTopY, bz + .2); lamp.group.rotation.y = -.35; desk.add(lamp.group);
  lights.lamp = lamp.light; lights.lampTarget = lamp.target;

  // ---------- the wall calendar (this month + deadlines), right of the window ----------
  const cal = createCalendar(store);
  const calW = .92, calH = calW * cal.canvas.height / cal.canvas.width;
  const calendar = makeHangingCalendar({ walnut, brass, map: cal.texture, w: calW, h: calH });
  calendar.group.position.set(W.x1 + .78, 1.98, bz + .02); root.add(calendar.group);
  spots.calendar = { obj: calendar.sheet, hash: '#planner/calendar', label: 'calendar' };

  // ---------- round 43: the fitness quilt, on its own rod under the calendar ----------
  const quilt = store?.state?.workouts ? createRoomQuilt({ store, walnut, onPaint }) : null;
  if (quilt) {
    quilt.group.position.x = calendar.group.position.x; quilt.group.position.z = calendar.group.position.z + .004; root.add(quilt.group);
    anchors.quilt = quilt.group; spots.quilt = { obj: quilt.cloth, hash: '#fitness', label: 'fitness quilt' }; offs.push(quilt.dispose);
  }

  // live paper: sticky notes → easel + notepad + the fog line; the calendar re-draws when the day rolls over
  if (store?.on) {
    offs.push(store.on('tasks', (tasks) => { todo.draw(); pad.draw(); }));
    offs.push(store.on('change', ({ evt } = {}) => { if (evt === 'deadlines') { cal.draw(); pad.draw(); } }));
  }
  let calCheck = 0;   // by the clock, not by frames: the loop may have been asleep over midnight
  updaters.push(() => { const now = performance.now(); if (now < calCheck) return; calCheck = now + 30000; if (cal.stale) { cal.draw(); pad.draw(); } if (quilt?.stale) quilt.draw(); });
  if (document.fonts?.ready) document.fonts.ready.then(() => { todo.draw(); pad.draw(); cal.draw(); }).catch(() => {});

  // ---------- the cozy chair + the sheepskin rug ----------
  const chair = makeChair(); chair.group.position.set(cx, 0, bz + 1.3); chair.group.rotation.y = Math.PI; root.add(chair.group);
  // idle sway on the swivel: a slow, small drift (motion.k → 0 at rest / reduced motion)
  updaters.push((dt, t) => { chair.swivel.rotation.y = (Math.sin(t * .23) * .07 + Math.sin(t * .071 + 1.1) * .05) * motion.k; });
  const rug = makeRug(); rug.position.set(cx, 0, bz + 1.35); rug.rotation.y = .04; root.add(rug);

  // ---------- bookcase (Notes station) ----------
  const shelf = new THREE.Group(); shelf.name = 'bookcase'; root.add(shelf);
  const sx0 = W.x0 - 1.12, sx1 = W.x0 - .38, sTop = 2.42, sd = .34, sz = bz + sd / 2;   // narrow + tall, just left of the window (in the hub frame)
  box(.04, sTop, sd, walnut, { x: sx0 + .02, y: sTop / 2, z: sz, parent: shelf });
  box(.04, sTop, sd, walnut, { x: sx1 - .02, y: sTop / 2, z: sz, parent: shelf });
  box(sx1 - sx0, .04, sd + .02, walnut, { x: (sx0 + sx1) / 2, y: sTop - .02, z: sz, parent: shelf });
  box(sx1 - sx0 - .06, sTop, .015, std({ color: 0xcdb6a2, roughness: .9 }), { x: (sx0 + sx1) / 2, y: sTop / 2, z: bz + .008, parent: shelf });
  const levels = [.06, .5, 1.0, 1.48, 1.96];
  for (const y of levels) box(sx1 - sx0 - .06, .03, sd - .02, walnut, { x: (sx0 + sx1) / 2, y, z: sz, parent: shelf });
  for (const ly of [.06, .5, 1.48, 1.96]) {
    let x = sx0 + .06; const end = sx1 - .06 - (ly === 1.48 ? .22 : ly === .5 ? .2 : 0);
    const pal = ['#b8868b', '#8fa58a', '#5d6f8f', '#e3d3b9', '#c9a35e', '#7c5a78', '#d9b7a8', '#3f4d6b', '#a8b9cf'];
    while (x < end) {
      const w = .03 + rand() * .035, h = .2 + rand() * .15, dd = .17 + rand() * .07;
      if (rand() < .08 && x + h < end) { pushBook(x + h / 2, ly + .015 + w / 2, sz + .02, h, w, dd, pal[Math.floor(rand() * pal.length)]); x += h + .01; continue; }
      pushBook(x + w / 2, ly + .015 + h / 2, sz + .02, w, h, dd, pal[Math.floor(rand() * pal.length)], 0, rand() < .12 ? .12 : 0);
      x += w + .002;
    }
  }
  const l2 = makeLantern({ brass, scale: .8, motion }); l2.group.position.set(sx1 - .13, 1.495, sz + .02); shelf.add(l2.group); updaters.push(l2.update);
  const l3 = makeLantern({ brass, scale: .7, light: false, motion }); l3.group.position.set(sx1 - .12, .515, sz + .02); shelf.add(l3.group); updaters.push(l3.update);
  lights.shelfLantern = l2.light;
  const pot = new THREE.Group(); pot.position.set(sx0 + .2, sTop, sz);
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
    f.position.set(sx0 + .2 + i * .17, 1.015, sz - .07 + i * .035); f.rotation.set(-.1, (i - 1) * .22, 0);   // fanned, overlapping (narrow shelf)
    const pm = new THREE.MeshPhysicalMaterial({ metalness: 0, specularIntensity: 1, envMapIntensity: .9, clearcoat: .4, clearcoatRoughness: .2, ...g.mat });
    const sheet = mesh(new RoundedBoxGeometry(.3, .34, .022, 3, .012), pm, { y: .17, cast: false, receive: false, merge: false, parent: f });
    mesh(new THREE.BoxGeometry(.27, .32, .004), paperMat, { y: .19, z: -.002, cast: false, parent: f });
    mesh(new THREE.PlaneGeometry(.12, .045), std({ map: T.labelTexture(g.code, { bg: g.tab }), roughness: .8 }), { x: -.06, y: .345, z: .0, cast: false, parent: f, merge: false });
    folders.add(f); anchors.folders.push(sheet);
  });
  anchors.shelf = folders;
  spots.bookcase = { obj: shelf, hash: '#notes/classes', label: 'course notes' };
  spots.window = { obj: fogGlass.glass, hash: '#pond', label: 'out to the pond' };

  // ---------- hanging star mobile + crescent moon in the window (the "dreamy doodle" touch) ----------
  const mobile = new THREE.Group(); root.add(mobile);
  const starGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.75, 1.05) });
  const starShape = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 + Math.PI / 2, r = i % 2 ? .022 : .05; i ? starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r) : starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: .01, bevelEnabled: true, bevelSize: .005, bevelThickness: .005, bevelSegments: 2 });
  const moonShape = new THREE.Shape(); moonShape.absarc(0, 0, .07, Math.PI * .3, Math.PI * 1.7, false); moonShape.absarc(.03, .01, .058, Math.PI * 1.55, Math.PI * .45, true);
  const moonGeo = new THREE.ExtrudeGeometry(moonShape, { depth: .012, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2 });
  const threadMat = new THREE.LineBasicMaterial({ color: 0xcfc2b0, transparent: true, opacity: .55 });
  const hangers = [];
  [[W.x0 + .38, .48, 'star'], [W.x0 + .85, .76, 'moon'], [W.x0 + 1.35, .4, 'star'], [W.x1 - .4, .6, 'star'], [W.x1 - .8, .34, 'star']].forEach(([x, L, kind], i) => {
    const h = new THREE.Group(); h.position.set(x, 3.0, bz + .22);
    const charm = new THREE.Mesh(kind === 'moon' ? moonGeo : starGeo, starGlow); charm.position.y = -L; charm.castShadow = false;
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, -L + .05, 0)]), threadMat);
    h.add(charm, line); mobile.add(h); hangers.push({ h, charm, ph: i * 1.7 });
  });
  updaters.push((dt, t) => { if (reduced) return; const a = motion.k; for (const k of hangers) { k.h.rotation.z = Math.sin(t * .6 + k.ph) * .04 * a; k.charm.rotation.y = Math.sin(t * .4 + k.ph) * .6 * a; } });

  // ---------- ivy hanging from the window head and the bookcase ----------
  root.add(makeIvy([
    [V(W.x0 + .1, 2.98, bz + .18), .9], [V(W.x0 + .5, 3.0, bz + .19), .5], [V(cx + .2, 3.0, bz + .19), .38], [V(W.x1 - .1, 2.98, bz + .18), 1.0],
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
    { points: chain([V(W.x0 - .5, 3.0, bz + .2), V(W.x0 + .7, 3.0, bz + .2), V(cx + .4, 3.0, bz + .2), V(W.x1 + .5, 3.0, bz + .2)], .16), density: 18 },
    { points: drop(V(W.x0 - .2, 2.98, bz + .19), V(W.x0 - .16, 1.0, bz + .19), .025), density: 15 },
    { points: drop(V(W.x1 + .2, 2.98, bz + .19), V(W.x1 + .17, 1.05, bz + .19), .025), density: 15 },
    { points: drop(V(W.x0 - .34, 2.98, bz + .18), V(W.x0 - .32, 1.4, bz + .18), .03), density: 12 },
    // swags over the calendar / right wall
    { points: chain([V(W.x1 + .5, 3.0, z0), V(W.x1 + .8, 2.86, z0), V(3.95, 2.98, z0)], .2), density: 16 },
    { points: swag(V(W.x1 + .3, 2.8, z0 + .03), V(W.x1 + 1.26, 2.8, z0 + .03), .08, 14), density: 20 },
    // bookcase top + a drop down its side
    { points: swag(V(sx0, sTop + .06, sz + .2), V(sx1, sTop + .06, sz + .2), .12, 14), density: 20 },
    { points: drop(V(sx0 - .02, sTop, sz + .2), V(sx0 - .03, .3, sz + .2), .03), density: 12 },
    // left + right walls (long swags)
    { points: chain([V(-3.96, 2.95, bz + .2), V(-3.96, 2.7, -1.2), V(-3.96, 2.95, .6), V(-3.96, 2.7, 2.4)], .28), density: 12 },
    { points: chain([V(3.96, 2.95, bz + .2), V(3.96, 2.7, -1.2), V(3.96, 2.95, .6), V(3.96, 2.7, 2.4)], .28), density: 12 },
    // a fairy-light curtain on the right wall near the corner
    ...[0, 1, 2, 3, 4].map((i) => ({ points: drop(V(3.96, 2.92, -2.75 + i * .22), V(3.96, 1.3 + rand() * .5, -2.75 + i * .22), .015, 8), density: 11 })),
  ], { reduced });
  root.add(fairy.group); updaters.push(fairy.update);
  lights.fairyCount = fairy.count;

  return {
    root, anchors, updaters, lights, fogGlass, sill, fairy, spots, tulle, motion,
    /** 1 = animate, 0 = rest pose (charms, tulle breeze, flame flicker) */
    setStill(k) { motion.k = reduced ? 0 : k; },
    paper: { todo, pad, cal }, quilt,
    dispose() { offs.forEach((f) => f?.()); },
  };
}

// ---------------------------------------------------------------- round 5 props
/** Tabletop A-frame easel: two raked front legs, a back strut, a ledge, and a framed cork board (live map). */
function makeEasel({ oak, walnut, map }) {
  const g = new THREE.Group(), bw = .66, bh = bw * 820 / 1024, lean = .2, ledgeY = .1;
  for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(.024, .86, .022), oak, { x: s * (bw / 2 - .05), y: .41, z: .05, rx: -lean, rz: s * -.06, parent: g });
  mesh(new THREE.BoxGeometry(.022, .8, .02), oak, { y: .37, z: -.13, rx: .32, parent: g });
  mesh(new THREE.BoxGeometry(.03, .02, .02), oak, { y: .82, z: -.04, parent: g });   // crown block
  const ledge = new THREE.Group(); ledge.position.set(0, ledgeY, .06); ledge.rotation.x = -lean; g.add(ledge);
  mesh(new THREE.BoxGeometry(bw + .06, .022, .07), oak, { parent: ledge });
  mesh(new THREE.BoxGeometry(bw + .06, .03, .012), oak, { y: .02, z: .03, parent: ledge });
  const board = new THREE.Group(); board.position.set(0, ledgeY + .012 + bh / 2 + .02, .055 - Math.sin(lean) * (bh / 2)); board.rotation.x = -lean; g.add(board);
  const frame = .026;
  for (const [x, y, w, h] of [[0, bh / 2 + frame / 2, bw + frame * 2, frame], [0, -bh / 2 - frame / 2, bw + frame * 2, frame], [-bw / 2 - frame / 2, 0, frame, bh], [bw / 2 + frame / 2, 0, frame, bh]])
    mesh(new THREE.BoxGeometry(w, h, .03), walnut, { x, y, parent: board });
  mesh(new THREE.BoxGeometry(bw, bh, .012), walnut, { z: -.008, parent: board });
  const face = mesh(new THREE.PlaneGeometry(bw, bh), std({ map, roughness: .95 }), { z: .0, cast: false, merge: false, parent: board });
  face.name = 'todo-board';
  return { group: g, board: face };
}

/** Wall calendar: a paper sheet hung from a walnut dowel on a string over a brass nail; the bottom curls a little. */
function makeHangingCalendar({ walnut, brass, map, w, h }) {
  const g = new THREE.Group();
  const geo = new THREE.PlaneGeometry(w, h, 1, 24), pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i), k = Math.max(0, (-y / h + .5 - .82) / .18); pos.setZ(i, .01 + k * k * .045 + (y / h + .5) * .004); }
  geo.computeVertexNormals();
  const sheet = mesh(geo, std({ map, roughness: .92, side: THREE.DoubleSide }), { cast: true, merge: false, parent: g });
  sheet.name = 'calendar';
  mesh(new THREE.CylinderGeometry(.014, .014, w + .1, 12), walnut, { rz: Math.PI / 2, y: h / 2 + .01, z: .02, parent: g });
  for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(.02, 12, 8), walnut, { x: s * (w / 2 + .06), y: h / 2 + .01, z: .02, parent: g });
  const string = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(-w / 2 + .05, h / 2 + .02, .02), V(0, h / 2 + .2, .012), V(w / 2 - .05, h / 2 + .02, .02)]), new THREE.LineBasicMaterial({ color: 0x8a7d72 }));
  g.add(string);
  mesh(new THREE.CylinderGeometry(.008, .008, .03, 8), brass, { rx: Math.PI / 2, y: h / 2 + .2, z: .01, parent: g });
  return { group: g, sheet };
}

/** Tulle: sheer net panels, each tied back to its side of the window at about mid-height. The panel hangs from the
 *  rod across its full width, sweeps in to a narrow gathered waist at the tie-back, and flares out again below it
 *  to the sill. Pleats keep a constant count across the fabric, so they bunch (and deepen) at the tie and open out
 *  above and below. Folds are baked in the geometry so the path tracer sees them too; a slow breeze sways the
 *  flared skirt below the tie in the vertex shader (uSway → 0 while path tracing). */
function makeTulle({ reduced, motion }) {
  const group = new THREE.Group(); group.name = 'tulle';
  const VT = .44;                                                        // tie height as a fraction of the drop (from the hem)
  const uni = { uTime: { value: 0 }, uSway: { value: reduced ? 0 : 1 }, uDrape: { value: T.tulleDrapeTexture() } };
  // round 18e: a fine bobbinet (alphaMap, ~30% thread) instead of a visible grid. What makes it read as tulle: it
  // thickens where a pleat turns edge-on (you look through more net there) and glows a little more there, it carries
  // long soft streaks and creases from the drape map, and its hems and heading are doubled.
  const mat = new THREE.MeshStandardMaterial({
    color: TOK.starlight, alphaMap: T.tulleTexture(), transparent: true, opacity: .78, side: THREE.DoubleSide, depthWrite: false,
    roughness: .85, emissive: new THREE.Color(TOK.cream), emissiveIntensity: .12,   // backlit: some of the window's light comes through
  });
  Object.assign(mat.userData, { ptNoAlpha: true, ptOpacity: .32, ptEmissive: .5 });   // tracer: plain sheer (stochastic opacity), no net texture
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uni.uTime; sh.uniforms.uSway = uni.uSway; sh.uniforms.uDrape = uni.uDrape;
    sh.vertexShader = 'uniform float uTime; uniform float uSway; varying vec2 vTUv;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
      vTUv = uv;
      vec3 transformed = vec3(position);
      float below = clamp((${VT.toFixed(2)} - uv.y) / ${VT.toFixed(2)}, 0.0, 1.0);   // 0 at the tie, 1 at the hem
      float hang = below * below + 0.12 * clamp((uv.y - ${VT.toFixed(2)}) * 4.0, 0.0, 1.0) * (1.0 - uv.y);
      transformed.z += uSway * sin(uTime * 0.55 + position.x * 2.6 + position.y * 1.3) * 0.028 * hang;
      transformed.x += uSway * sin(uTime * 0.4 + position.y * 1.9) * 0.014 * hang;`);
    sh.fragmentShader = 'uniform sampler2D uDrape; varying vec2 vTUv;\n' + sh.fragmentShader
      .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
      vec2 tDr = texture2D(uDrape, vTUv).rg;                                   // r: denser / thinner streaks, g: hems
      float tFace = abs(dot(normalize(vNormal), normalize(vViewPosition)));      // 1 face-on, 0 edge-on (either side)
      float tGraze = pow(1.0 - tFace, 1.6);
      float tNet = diffuseColor.a * (0.55 + 0.9 * tDr.r);                       // the net, thicker or thinner in streaks
      tNet = tNet + (1.0 - tNet) * tDr.g * 0.45;                                // doubled hem / heading
      diffuseColor.a = mix(tNet, max(tNet, opacity * 0.92), tGraze);           // a pleat's flank: more net in the way`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance *= 0.7 + 1.4 * tGraze + 0.5 * tDr.g;              // backlit threads glow most where they pile up`);
  };
  // tie-backs: a thin ivory satin ribbon (cream → starlight sheen), quiet against the tulle
  const ribbon = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(TOK.cream).lerp(new THREE.Color(TOK.starlight), .5).multiplyScalar(.92), roughness: .32, sheen: .6, sheenColor: new THREE.Color(TOK.starlight), sheenRoughness: .3, side: THREE.DoubleSide });
  const panels = [];
  const smooth = (x) => x * x * (3 - 2 * x);
  return {
    group, mat, uni, panels,
    /** a panel from x0..x1 at the rod, hem at yb, hung at z; side = +1 if the outer (tied) edge is at x0, -1 if at x1 */
    add(x0, x1, yb, z, side) {
      const w = x1 - x0, h = 3.0 - yb, wt = .2, wb = .5 * w, PLEATS = 15;
      const geo = new THREE.PlaneGeometry(1, 1, 96, 56), p = geo.attributes.position, uv = geo.attributes.uv;
      const width = (v) => v >= VT ? wt + (w - wt) * Math.pow((v - VT) / (1 - VT), 1.35)   // rod → waist: the inner edge sweeps in
        : wt + (wb - wt) * smooth(Math.min(1, (VT - v) / VT * 1.6));                          // waist → hem: flares, then hangs
      const outer = side > 0 ? x0 : x1, cxp = (x0 + x1) / 2, yc = (3.0 + yb) / 2;
      for (let i = 0; i < p.count; i++) {
        const u = uv.getX(i), v = uv.getY(i), s = side > 0 ? u : 1 - u;  // s: 0 at the tied outer edge → 1 at the inner edge
        const wv = width(v), squeeze = 1 - wv / w;                       // 0 where the fabric is open, → 1 at the waist
        const x = outer + side * s * wv;
        const tie = Math.exp(-(((v - VT) / .07) ** 2));
        // round 18e: pleats bunch unevenly (phase wanders), vary in depth, and lean a little down the drop, as real tulle does
        const seed = side > 0 ? 0 : 17, wander = (T.fbm(s * 7 + seed, v * 1.4, 2) - .5) * 3.2 + Math.sin(v * 3.1 + s * 4) * .3;
        const depth = .55 + .9 * T.fbm(s * 11 + seed + 5, v * .8, 2);
        const fold = Math.sin(s * PLEATS * Math.PI * 2 + Math.sin(s * 5) * .8 + wander) * (.012 + .045 * squeeze) * depth + Math.sin(s * 5.3 + 1.7) * .012;
        const puff = tie * .03 * Math.sin(Math.PI * s);                   // the gather bulges a little in front of the tie
        const sag = (v > VT ? 1 : 0) * Math.sin(Math.PI * Math.min(1, (v - VT) / (1 - VT))) * .03 * s;   // the swept edge droops a touch
        p.setXYZ(i, x - cxp, (v - .5) * h - sag, fold + puff + .02 * squeeze);
      }
      geo.computeVertexNormals();
      const m = mesh(geo, mat, { x: cxp, y: yc, z, cast: false, receive: true, merge: false, parent: group });
      m.renderOrder = 3; panels.push(m);
      // the tie-back: a thin satin band around the waist, a small bow at the front, two short tails
      const ty = yb + VT * h, tx = outer + side * wt / 2, bzF = z + .055;
      const band = new THREE.TorusGeometry(1, .06, 6, 32); band.scale(wt * .6, .06, .07); band.rotateX(Math.PI / 2);   // 6 mm satin band
      mesh(band, ribbon, { x: tx, y: ty, z: z + .03, cast: false, merge: false, parent: group });
      for (const k of [-1, 1]) {
        const loop = new THREE.TorusGeometry(.022, .004, 6, 18); loop.scale(1, .6, .5);                       // bow loops
        mesh(loop, ribbon, { x: tx + k * .022, y: ty + .004, z: bzF, rz: k * .35, cast: false, merge: false, parent: group });
        const tail = new THREE.PlaneGeometry(.012, .07, 1, 5), tp = tail.attributes.position;                  // tails
        for (let i = 0; i < tp.count; i++) tp.setZ(i, Math.sin((tp.getY(i) + .035) * 22) * .004);
        tail.computeVertexNormals();
        mesh(tail, ribbon, { x: tx + k * .012, y: ty - .035, z: bzF, rz: k * .22, cast: false, merge: false, parent: group });
      }
      mesh(new THREE.SphereGeometry(.007, 10, 8), ribbon, { x: tx, y: ty + .003, z: bzF + .002, cast: false, merge: false, parent: group });   // knot
      return m;
    },
    update(dt, t) { if (!reduced) uni.uTime.value = t; uni.uSway.value = motion.k; },
  };
}

/** Fuzzy white sheepskin rug: shell texturing. A solid backing + 20 alpha-tested shells; shell k keeps fibres whose
 *  height (rugFibreTexture) × rim softness (rugShapeTexture alpha) ≥ k, so the pile is dense at the root, wispy at the
 *  tips and rolls off at the wobbly edge. Roots sit in a cool frost-grey shadow, tips are warm starlight-white with a
 *  little sheen. Albedo tops out around .8 so the lamp + bloom never blow it out to flat white. */
function makeRug() {
  const g = new THREE.Group(); g.name = 'rug';
  const shape = T.rugShapeTexture({ base: TOK.starlight }), fib = T.rugFibreTexture();
  const geo = new THREE.PlaneGeometry(2.6, 1.8); geo.rotateX(-Math.PI / 2);
  const tip = new THREE.Color(TOK.starlight).lerp(new THREE.Color(TOK.frost), .55).multiplyScalar(.9), root = new THREE.Color(TOK.frostDim).lerp(new THREE.Color(TOK.sepia), .35), sheen = new THREE.Color(TOK.starlight);
  mesh(geo, new THREE.MeshStandardMaterial({ map: shape, alphaTest: .5, color: root.clone().lerp(tip, .3), roughness: 1 }), { y: .004, cast: false, merge: false, parent: g });
  const N = 20, PILE = .036;
  for (let i = 1; i <= N; i++) {
    const k = i / N;
    const m = new THREE.MeshPhysicalMaterial({
      map: shape, alphaMap: fib, alphaTest: .12 + k * .8, color: root.clone().lerp(tip, .4 + .6 * Math.pow(k, .55)), roughness: 1,
      sheen: .25 + .45 * k, sheenColor: sheen, sheenRoughness: .5, side: THREE.DoubleSide,
    });
    const s = mesh(geo, m, { x: k * k * .006, y: .004 + k * PILE, z: k * k * .004, cast: false, merge: false, parent: g });
    s.receiveShadow = true;
  }
  // tracer stand-in: alpha-tested shells only turn into speckle in a path tracer, so it traces a solid, soft-edged
  // white plush slab in the same wobbly outline (sheen + a boucle normal map for the pile), and skips the shells.
  for (const c of g.children) c.userData.ptSkip = true;
  const outline = new THREE.Shape();
  for (let i = 0; i <= 96; i++) {
    const a = i / 96 * Math.PI * 2, e = (.86 + .05 * Math.sin(a * 5 + 1.3) + .035 * Math.sin(a * 11)) * .93;
    const x = Math.cos(a) * e * 1.3, y = Math.sin(a) * e * .9;
    i ? outline.lineTo(x, y) : outline.moveTo(x, y);
  }
  const slab = new THREE.ExtrudeGeometry(outline, { depth: .012, bevelEnabled: true, bevelThickness: .014, bevelSize: .03, bevelSegments: 4, curveSegments: 4 });
  slab.rotateX(-Math.PI / 2);
  const pileN = T.boucleNormalTexture(); pileN.repeat.set(4, 4);
  const plush = new THREE.MeshPhysicalMaterial({ color: tip, roughness: 1, normalMap: pileN, normalScale: new THREE.Vector2(.8, .8), sheen: .7, sheenColor: sheen, sheenRoughness: .5 });
  const proxy = new THREE.Mesh(slab, plush); proxy.position.y = .014;
  g.userData.ptProxy = proxy;
  return g;
}

/** A plush swivel tub armchair. A round, low, padded barrel: the back curves around into padded arms (the wall is
 *  highest at the back and sweeps down toward the front), a rolled rim, a deep puffed round seat cushion and a small
 *  lumbar pillow, all in cream boucle, on a short swivel: a low round plinth + a column (dark sepia metal). The base
 *  stays put; `swivel` (the tub, cushions and blanket) turns with the room's idle sway. A fluffy dusk-glow blanket is
 *  draped over the back rim. Front is +z. Returns { group, swivel }. */
function makeChair() {
  const g = new THREE.Group(); g.name = 'chair';
  const boucle = new THREE.MeshPhysicalMaterial({
    color: TOK.cream, roughness: .95, normalMap: T.boucleNormalTexture(), normalScale: new THREE.Vector2(.7, .7),
    sheen: .8, sheenColor: new THREE.Color(TOK.starlight), sheenRoughness: .7, side: THREE.DoubleSide,
  });
  const metal = new THREE.MeshStandardMaterial({ color: TOK.sepiaDeep, metalness: .6, roughness: .35 });
  const o = (p, extra = {}) => ({ cast: true, merge: false, parent: p, ...extra });
  // ---- swivel base (static): a low round plinth + column ----
  // the plinth rests ON the rug's pile (top of the fur ≈ .04), so no fibre pokes through it as speckle
  mesh(new THREE.CylinderGeometry(.24, .26, .028, 40), metal, o(g, { y: .041 + .014 }));
  mesh(new THREE.CylinderGeometry(.045, .05, .16, 20), metal, o(g, { y: .069 + .08 }));
  const swivel = new THREE.Group(); swivel.name = 'swivel'; g.add(swivel);
  mesh(new THREE.CylinderGeometry(.16, .16, .02, 28), metal, o(swivel, { y: .225 }));          // mounting plate
  // ---- the tub ----
  const L = Math.PI * 1.36, t0 = Math.PI - L / 2, ro = .43, ri = .31, rim = (ro - ri) / 2, rm = (ro + ri) / 2;
  const y0 = .26, backH = .84, armH = .6;
  const hAt = (th) => armH + (backH - armH) * Math.pow(.5 + .5 * Math.cos(th - Math.PI), 1.3);   // high at the back, low at the arms
  const wall = (r, bulge) => {
    const geo = new THREE.CylinderGeometry(r, r, 1, 64, 8, true, t0, L), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), s = p.getY(i) + .5, th = Math.atan2(x, z) < 0 ? Math.atan2(x, z) + Math.PI * 2 : Math.atan2(x, z);
      const k = 1 + bulge * Math.sin(Math.PI * s);
      p.setXYZ(i, x * k, y0 + s * (hAt(th) - y0), z * k);
    }
    geo.computeVertexNormals(); return geo;
  };
  mesh(wall(ro, .04), boucle, o(swivel));
  mesh(wall(ri, -.03), boucle, o(swivel));
  const rimPts = []; for (let i = 0; i <= 64; i++) { const th = t0 + L * i / 64; rimPts.push(V(rm * Math.sin(th), hAt(th), rm * Math.cos(th))); }
  mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts), 96, rim * 1.08, 14, false), boucle, o(swivel));
  for (const th of [t0, t0 + L]) {                                                               // padded arm fronts
    const h = hAt(th) - y0;
    mesh(new THREE.CapsuleGeometry(rim * 1.08, h, 6, 16), boucle, o(swivel, { x: rm * Math.sin(th), y: y0 + h / 2, z: rm * Math.cos(th) }));
  }
  mesh(new THREE.CylinderGeometry(ro * 1.02, ro * .94, .09, 48), boucle, o(swivel, { y: y0 - .01 }));   // upholstered bottom
  // deep, puffed round seat cushion (lathe profile)
  const prof = [[0, .15], [.12, .148], [.22, .138], [.28, .118], [.302, .085], [.305, .045], [.29, .012], [.25, 0], [0, 0]].map(([x, y]) => new THREE.Vector2(x, y));
  mesh(new THREE.LatheGeometry(prof, 48), boucle, o(swivel, { y: y0 + .03, z: .03 }));
  // lumbar pillow leaning on the back
  const pil = new THREE.SphereGeometry(.15, 24, 16); pil.scale(1.3, .82, .45);
  mesh(pil, new THREE.MeshPhysicalMaterial({ color: TOK.frost, roughness: .9, sheen: .8, sheenColor: new THREE.Color(TOK.starlight), sheenRoughness: .5 }), o(swivel, { y: y0 + .32, z: -.19, rx: -.22 }));
  // ---- fluffy blanket draped over the back rim (cylindrical coords around the tub), hanging longer on one side ----
  const top = backH + rim + .012;
  const path = (v) => {   // v 0..1 along the blanket → [radius, y]: a short drop inside · over the rim · a long fall outside
    if (v < .26) { const k = v / .26; return [ri - .03 - (1 - k) * .03, top - (1 - k) * .26]; }
    if (v < .4) { const k = (v - .26) / .14, a = k * Math.PI; return [rm - Math.cos(a) * (rim + .03), top - .005 + Math.sin(a) * .02]; }
    const k = (v - .4) / .6; return [ro + .03 + k * .05, top - .02 - k * .5];
  };
  const tw = .7, TH0 = Math.PI + .16;                                       // width along the rim; centred a little off the back
  const bgeo = new THREE.PlaneGeometry(tw, 1, 44, 64), bpos = bgeo.attributes.position, buv = bgeo.attributes.uv;
  for (let i = 0; i < bpos.count; i++) {
    const u = buv.getX(i), v0 = 1 - buv.getY(i), x = (u - .5) * tw;
    const v = v0 < .4 ? v0 : .4 + (v0 - .4) * (.75 + .45 * u);              // diagonal hem: one corner hangs lower
    const [r0, y0b] = path(v), skirt = v > .4 ? (v - .4) / .6 : 0;
    const folds = (Math.sin(x * 13 + v * 3 + .6) * .03 + Math.sin(x * 29 + 1.3) * .008) * Math.sqrt(skirt);
    const r = r0 + (v > .4 ? Math.abs(folds) + .015 * Math.sqrt(skirt) : 0);
    const th = TH0 + x / r;
    const y = y0b + (Math.sin(x * 13 + 2) * .02 + Math.sin(x * 31) * .006) * skirt ** 3;
    bpos.setXYZ(i, r * Math.sin(th), y, r * Math.cos(th));
  }
  bgeo.computeVertexNormals();
  const blanket = new THREE.Group(); blanket.name = 'blanket'; swivel.add(blanket);
  const bBase = new THREE.Color(TOK.duskGlow).lerp(new THREE.Color(TOK.dusk), .12), bTip = new THREE.Color(TOK.duskGlow).lerp(new THREE.Color(TOK.starlight), .6).multiplyScalar(.9);
  const clumps = T.rugFibreTexture(256, [3, 4]);                          // sherpa clumps: colour + bump, so the pile reads even in shadow
  const cloth = new THREE.MeshPhysicalMaterial({ color: bBase.clone().multiplyScalar(1.15), map: clumps, bumpMap: clumps, bumpScale: 2.5, roughness: 1, sheen: 1, sheenColor: new THREE.Color(TOK.starlight), sheenRoughness: .45, side: THREE.DoubleSide });
  const clothMesh = mesh(bgeo, cloth, o(blanket));
  const nrm = bgeo.attributes.normal, fluff = T.rugFibreTexture(256, [5, 7]);
  const sgn = new Float32Array(bpos.count);                                // the side of the cloth that faces away from the tub's axis/rim
  for (let i = 0; i < bpos.count; i++) { const px = bpos.getX(i), py = bpos.getY(i) - (top - .1), pz = bpos.getZ(i); sgn[i] = Math.sign(nrm.getX(i) * px + nrm.getY(i) * py + nrm.getZ(i) * pz) || 1; }
  const shells = new THREE.Group(); shells.userData.ptSkip = true; blanket.add(shells);   // the tracer gets the solid sheen cloth only
  for (let s = 1; s <= 8; s++) {
    const k = s / 8, sg = bgeo.clone(), q = sg.attributes.position;
    for (let i = 0; i < q.count; i++) { const d = .0034 * s * sgn[i]; q.setXYZ(i, q.getX(i) + nrm.getX(i) * d, q.getY(i) + nrm.getY(i) * d, q.getZ(i) + nrm.getZ(i) * d); }
    mesh(sg, new THREE.MeshPhysicalMaterial({ color: bBase.clone().lerp(bTip, k), alphaMap: fluff, alphaTest: .16 + k * .7, roughness: 1, sheen: .6 + .4 * k, sheenColor: new THREE.Color(TOK.starlight), sheenRoughness: .4, side: THREE.DoubleSide }), { cast: false, merge: false, parent: shells });
  }
  // tracer stand-in for the cloth: no colour-map clumps (they'd read as noise), a touch brighter (no shells on top)
  clothMesh.userData.ptSkip = true;
  clothMesh.userData.ptProxy = new THREE.Mesh(bgeo, new THREE.MeshPhysicalMaterial({ color: bBase.clone().lerp(bTip, .45), roughness: 1, sheen: 1, sheenColor: new THREE.Color(TOK.starlight), sheenRoughness: .4, side: THREE.DoubleSide }));
  return { group: g, swivel };
}

// ---------------------------------------------------------------- props
function makeLantern({ brass, scale = 1, light = true, motion = { k: 1 } }) {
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
  if (light) { pl = new THREE.PointLight(0xffa860, .35, 2.2, 2); pl.position.y = .08; pl.userData.baseIntensity = .35; g.add(pl); }
  const ph = rand() * 10;
  return {
    group: g, light: pl,
    update(dt, t) { const f = 1 + (.15 * Math.sin(t * 13 + ph) * Math.sin(t * 7.3 + ph * 2) - .15 + .15) * motion.k; flame.scale.set(1, 1.9 * f, 1); if (pl) pl.intensity = .35 * f; },
  };
}

function makeCandle(motion = { k: 1 }) {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(.04, .038, .085, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xffb36a, transparent: true, opacity: .45, roughness: .15, side: THREE.DoubleSide, depthWrite: false, emissive: 0x6a2a08, emissiveIntensity: .6 }), { y: .0425, cast: false, receive: false, parent: g, merge: false });
  mesh(new THREE.CylinderGeometry(.034, .034, .06, 20), new THREE.MeshStandardMaterial({ color: 0xf6e7cf, roughness: .5, emissive: 0x5a2a10, emissiveIntensity: .35 }), { y: .03, parent: g, merge: false });
  const flame = mesh(new THREE.SphereGeometry(.009, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3, .9) }), { y: .078, cast: false, parent: g, merge: false });
  const light = new THREE.PointLight(0xff9a4a, .9, 3.2, 2); light.position.y = .12; light.userData.baseIntensity = .9; g.add(light);
  return {
    group: g, light,
    update(dt, t) { const f = 1 + .18 * (Math.sin(t * 11) * .5 + Math.sin(t * 17.3) * .3 + Math.sin(t * 5.1) * .2) * motion.k; flame.scale.set(1, 2 * f, 1); light.intensity = .9 * f; },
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
