// The landing (#pond): the full-screen moon pond + its DOM layer, and the two ways into the room.
// DOM (round 4c): no greeting block (the ice floe says "hi ♡"; an off-screen h1 names the page), the doors (real links riding the floaters' luggage tags — positions come
// from pond.doors every tick, transform only), and a tucked-away "little settings" popover (how to cross into
// the room: rise | reflect, and what the skater's drawing means).
//
// Crossings (transform / opacity only; every step is guarded by a token so fast navigation never stacks):
//  • rise    — pond.setMode('texture') + force-upload, uncover the 3D view (which sits at the identical top-down frame),
//              fade the DOM pond out over the camera's slow first 0.4 s, then world.go(station) flies the rise.
//              Back: world.go('pond') descends; at the top-down frame the DOM pond fades back in, then covers.
//  • reflect — a ripple ring from the tap point (the window's reflection, or the door) swallows the screen: the water
//              itself splashes (pond.splash), rings scale out, the pond layer scales up + fades, and the room
//              surfaces underneath with a soft settle. Back: rings over the room, the room fades, the pond surfaces.
//  • round 7: room → pond is always the flight out (world.flyOut); reflect stays the way in. ?leave=ripple keeps the old ripple out.
//  • reduced motion — a short crossfade either way.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function createLanding({ host, pond, world, store, reducedMotion, getEnter, setEnter, iceCtx }) {
  host.classList.add('pond');
  host.innerHTML = `
    <div class="pond-edge" aria-hidden="true"></div>
    <h1 id="pond-hello" class="pond-hello sr-only" data-heading tabindex="-1">val's hub · the pond (hi ♡)</h1>
    <nav class="pond-doors" aria-label="ways in"></nav>
    <p class="pond-hint"><kbd>space</kbd> step inside</p>`;
  const canvas = pond.canvas; canvas.className = 'pond-canvas'; canvas.setAttribute('aria-hidden', 'true'); host.prepend(canvas);
  const doorsEl = host.querySelector('.pond-doors');
  const heading = host.querySelector('.pond-hello');
  const rings = document.createElement('div'); rings.className = 'ripple-rings'; rings.setAttribute('aria-hidden', 'true'); document.body.appendChild(rings);
  const worldCanvas = () => world.renderer.domElement;

  /* ---- doors ---- */
  // same order as DOORS in pond.js (index i rides pond.doors[i])
  const DOOR_LIST = [['calendar', 'calendar', '#planner/calendar', 'planet'], ['planner', 'planner', '#planner/today', 'star'], ['notes', 'notes', '#notes/classes', 'planet'], ['office', 'office', '#hub', 'jar']];
  // the <a> is the tag itself (so its box and focus ring are where the tag is); the sprite's hit circle is its child
  doorsEl.innerHTML = DOOR_LIST.map(([id, label, href, kind], i) => `<span class="fl ${kind}" data-i="${i}"><a class="tag" href="${href}" data-door="${id}">${esc(label)}<span class="hit" aria-hidden="true"></span></a></span>`).join('');
  const doors = [...doorsEl.querySelectorAll('.fl')].map((flt) => { const el = flt.querySelector('a'); return { el, flt, tag: el, i: +flt.dataset.i }; });
  let origin = null;
  for (const d of doors) {
    d.el.addEventListener('pointerenter', () => pond.setHot(d.i, true));
    d.el.addEventListener('pointerleave', () => pond.setHot(d.i, false));
    d.el.addEventListener('focus', () => pond.wake(d.i));
    d.el.addEventListener('blur', () => pond.setHot(d.i, false));
    d.el.addEventListener('click', () => { const p = pond.doors[d.i]; if (p) origin = { x: p.x, y: p.y }; });
  }
  function updateDoors() {
    const list = pond.doors;
    for (const d of doors) {
      const p = list[d.i]; if (!p) continue;
      d.flt.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`;
      d.tag.style.transform = `rotate(${p.rot.toFixed(2)}deg)`;
      d.flt.style.setProperty('--s', `${p.s}px`);
    }
    const L = pond.layout, ver = L ? `${L.ver}|${L.H}` : '';   // round 7b: the Space hint sits on the ice, just above the near boards
    if (ver !== hintVer) { hintVer = ver; if (L) host.style.setProperty('--rink-b', `${(L.H - L.ice.y1 + 12).toFixed(0)}px`); }
  }
  let hintVer = '';

  /* ---- Space = step inside (the ripple starts at the office jar), unless a control has focus ---- */
  const onKey = (e) => {
    if (!shown || e.code !== 'Space' || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const t = e.target; if (t?.closest?.('a, button, input, textarea, select, summary, [contenteditable="true"], [role="radio"]')) return;
    e.preventDefault(); origin = null; location.hash = '#hub';
  };
  document.addEventListener('keydown', onKey);

  /* ---- pointer on the pond: ripples, tap = star ---- */
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  let down = null;
  canvas.addEventListener('pointermove', (e) => {
    const p = pos(e); pond.pointer({ ...p, type: 'move', timeStamp: e.timeStamp, pointerType: e.pointerType });
  });
  canvas.addEventListener('pointerdown', (e) => { const p = pos(e); down = { ...p, t: e.timeStamp }; pond.pointer({ ...p, type: 'down', timeStamp: e.timeStamp }); });
  canvas.addEventListener('pointerup', (e) => {
    const p = pos(e), tap = down && Math.hypot(p.x - down.x, p.y - down.y) < 12 && e.timeStamp - down.t < 500; down = null;
    pond.pointer({ ...p, type: 'up', timeStamp: e.timeStamp, pointerType: e.pointerType });
  });
  canvas.addEventListener('pointerleave', () => { pond.pointer({ x: 0, y: 0, type: 'leave' }); });
  canvas.addEventListener('pointercancel', () => { pond.pointer({ x: 0, y: 0, type: 'cancel' }); down = null; });

  /* ---- sizing ---- */
  // The layer's own size, never its on-screen box: a crossing scales the layer (up to 1.16×), and a resize that landed
  // mid-crossing used to lay the pond out at the scaled size, so the canvas drew small and the tags hung off their floaters.
  const hostSize = () => ({ w: host.clientWidth, h: host.clientHeight });
  function layout() {
    const r = hostSize(); if (!r.w || !r.h) return;
    pond.resize(r.w, r.h); world.setPondSize(r.w, r.h);
    host.classList.toggle('is-tall', pond.tall);
    pond.setAvoid(null);   // round 4c: no greeting block to keep clear of — the ice says hi
    updateDoors();
  }
  let rzT = 0, first = true;
  new ResizeObserver(() => { if (first) { first = false; layout(); return; } clearTimeout(rzT); rzT = setTimeout(layout, 140); }).observe(host);
  document.fonts?.ready?.then(() => layout());
  const offTick = world.tick(() => { if (shown) updateDoors(); });

  /* ---- crossings ---- */
  let shown = true, seq = 0, running = [], canvasAnims = [];
  const track = (a) => { running.push(a); return a.finished.catch(() => {}); };
  // the world canvas's animations run fill:'none' and are NEVER committed: interrupting one just drops it
  const trackCanvas = (a) => { canvasAnims.push(a); return a.finished.catch(() => {}); };
  function clearCanvas() { const c = worldCanvas().style; c.opacity = ''; c.transform = ''; }
  function stopAnims() {   // host + ring animations commit (the next crossing continues from where this one was)
    for (const a of running) { try { a.commitStyles(); } catch { /* not rendered */ } a.cancel(); }
    for (const a of canvasAnims) a.cancel();
    running = []; canvasAnims = []; clearCanvas();
  }
  const curOp = () => { if (host.classList.contains('is-off')) return 0; const v = parseFloat(host.style.opacity); return Number.isFinite(v) ? v : 1; };
  function setLayer(visible, opacity = visible ? 1 : 0) {
    host.classList.toggle('is-off', !visible); host.style.opacity = String(opacity); host.style.transform = '';
    host.inert = !visible || opacity < 1;
    clearCanvas();
  }
  /** keep focus somewhere real while a crossing makes the landing inert (else it drops to <body> for ~2 s) */
  function parkFocus() {
    const a = document.activeElement, panels = document.getElementById('panels');
    if (panels && (!a || a === document.body || host.contains(a) || panels.contains(a))) panels.focus({ preventScroll: true });
  }
  const center = () => { const p = pond.doors.find((d) => d.id === 'office'); return p ? { x: p.x, y: p.y } : { x: innerWidth / 2, y: innerHeight / 2 }; };
  function ringBurst(o, { count = 4, dur = 1100, gap = 110, alpha = .9, delay = 0 } = {}) {
    const W = innerWidth, H = innerHeight, reach = Math.hypot(Math.max(o.x, W - o.x), Math.max(o.y, H - o.y)) * 2.2 / 100;
    for (let i = 0; i < count; i++) {
      const el = document.createElement('span'); el.className = 'ripple-ring'; el.style.left = `${o.x}px`; el.style.top = `${o.y}px`;
      rings.appendChild(el);
      const a = el.animate([{ transform: 'translate(-50%,-50%) scale(.05)', opacity: 0 }, { opacity: alpha * (1 - i * .15), offset: .12 }, { transform: `translate(-50%,-50%) scale(${reach})`, opacity: 0 }],
        { duration: dur, delay: delay + i * gap, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' });
      a.finished.catch(() => {}).finally(() => el.remove()); running.push(a);
    }
  }

  /** pond → room. Resolves true when the room is in view, false if superseded. */
  async function enter(station, { mode = getEnter(), origin: o = null } = {}) {
    const my = ++seq; shown = false; stopAnims(); parkFocus(); host.inert = true;
    // round 28: a click in the first moment, before the room's textures are painted, waits for them (a blink at most)
    if (world.ready && !world.isReady) { await world.ready; if (my !== seq) return false; }
    const op = curOp();
    if (reducedMotion) {
      world.go(station, { instant: true }); world.setCovered(false);
      await track(host.animate([{ opacity: op }, { opacity: 0 }], { duration: 220, fill: 'forwards' }));
      if (my !== seq) return false; stopAnims(); setLayer(false); pond.setMode('texture', { long: 1024 }); return true;
    }
    if (mode === 'reflect') {
      o = o || center();
      pond.splash(o.x, o.y, 1.5);
      world.go(station, { instant: true }); world.setCovered(false);
      ringBurst(o, { count: 4, dur: 1150 });
      host.style.transformOrigin = `${o.x}px ${o.y}px`;
      const fadeLayer = track(host.animate([{ transform: 'scale(1)', opacity: op }, { transform: 'scale(1.06)', opacity: op, offset: .3 }, { transform: 'scale(1.16)', opacity: 0 }], { duration: 1050, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' }));
      const surf = trackCanvas(worldCanvas().animate([{ transform: 'scale(1.07)', opacity: 0 }, { opacity: 0, offset: .28 }, { transform: 'scale(1)', opacity: 1 }], { duration: 1400, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'none' }));
      ringBurst({ x: innerWidth / 2, y: innerHeight * .55 }, { count: 2, dur: 1300, gap: 220, alpha: .35, delay: 650 });   // surfacing
      await fadeLayer;
      if (my !== seq) return false;
      setLayer(false); pond.setMode('texture', { long: 1024 });
      await surf;
      if (my !== seq) return false;
      clearCanvas(); return true;
    }
    // rise
    pond.setMode('texture', { long: 1536 }); world.syncPond(); world.setCovered(false);
    const fly = world.go(station);
    // only the fade's own end hides the layer; if a later crossing interrupts, it continues from this opacity
    track(host.animate([{ opacity: op }, { opacity: 0 }], { duration: Math.max(60, 420 * op), delay: 40, easing: 'ease-in-out', fill: 'forwards' }))
      .then(() => { if (my === seq) setLayer(false); });
    fly.then(() => { if (my === seq) pond.setMode('texture', { long: 1024 }); });
    await Promise.race([fly, wait(1550)]);   // the panel starts growing as the camera comes through the glass
    return my === seq;
  }

  /** room → pond. Resolves true when the full-screen pond has taken over. */
  /** re-measure if the window changed size while the pond was away */
  function syncSize() { const r = hostSize(), z = pond.size; if (r.w && r.h && (r.w !== z.W || r.h !== z.H)) layout(); }
  async function leave({ mode = getEnter() } = {}) {
    const my = ++seq; shown = true; stopAnims(); syncSize(); parkFocus();
    const op = curOp();
    if (reducedMotion) {
      pond.setMode('landing'); setLayer(true, op);
      await track(host.animate([{ opacity: op }, { opacity: 1 }], { duration: 220, fill: 'forwards' }));
      if (my !== seq) return false;
      stopAnims(); setLayer(true, 1); world.go('pond', { instant: true }); world.setCovered(true); return true;
    }
    if (mode === 'ripple' || new URLSearchParams(location.search).get('leave') === 'ripple') {   // round 7: kept for testing only (?leave=ripple)
      pond.setMode('landing'); setLayer(true, op); host.inert = true;
      const c = { x: innerWidth / 2, y: innerHeight / 2 };
      ringBurst(c, { count: 3, dur: 1000, gap: 120, alpha: .7 });
      // same length as the pond's surfacing, so the canvas snaps back (fill:'none') only once the pond is opaque
      trackCanvas(worldCanvas().animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.08)', opacity: 0, offset: .9 }, { transform: 'scale(1.08)', opacity: 0 }], { duration: 1000, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'none' }));
      host.style.transformOrigin = '50% 50%';
      const surf = track(host.animate([{ transform: 'scale(1.1)', opacity: op }, { opacity: op, offset: .25 }, { transform: 'scale(1)', opacity: 1 }], { duration: 1000, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' }));
      setTimeout(() => { if (my === seq) pond.splash(c.x, c.y, 1.2); }, 320);
      await surf;
      if (my !== seq) return false;
      stopAnims(); setLayer(true, 1); world.go('pond', { instant: true }); world.setCovered(true); return true;
    }
    // rise, reversed
    if (world.hand > .95) {   // the rise had barely left the pond: snap the camera back and fade the pond in from where it is
      world.go('pond', { instant: true }); pond.setMode('landing'); setLayer(true, op); host.inert = true;
      if (op < 1) await track(host.animate([{ opacity: op }, { opacity: 1 }], { duration: Math.max(60, 280 * (1 - op)), easing: 'ease-out', fill: 'forwards' }));
      if (my !== seq) return false;
      stopAnims(); setLayer(true, 1); world.setCovered(true); return true;
    }
    // round 7: the flight out (whatever the enter mode): out of the window, over the city, down onto the rink. At the
    // top-down frame the DOM pond fades in over the identical 3D picture. Esc or a click skips to the landing.
    pond.setMode('texture', { long: 1536 }); world.syncPond(); world.setCovered(false);
    setLayer(true, op); host.inert = true;
    if (op > 0) track(host.animate([{ opacity: op }, { opacity: 0 }], { duration: 200, fill: 'forwards' }));
    const skip = (e) => { if (e.type === 'keydown' && e.key !== 'Escape') return; world.skip?.(); };
    window.addEventListener('keydown', skip, true); window.addEventListener('pointerdown', skip, true);
    try { await world.go('pond'); } finally { window.removeEventListener('keydown', skip, true); window.removeEventListener('pointerdown', skip, true); }
    if (my !== seq) return false;
    stopAnims(); pond.setMode('landing'); setLayer(true, 0); host.inert = true;
    await track(host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: 'ease-out', fill: 'forwards' }));
    if (my !== seq) return false;
    stopAnims(); setLayer(true, 1); world.setCovered(true); return true;
  }

  function showInstant() { shown = true; seq++; stopAnims(); syncSize(); pond.setMode('landing'); setLayer(true, 1); world.go('pond', { instant: true }); world.setCovered(true); updateDoors(); }
  function hideInstant() { shown = false; seq++; stopAnims(); setLayer(false); pond.setMode('texture', { long: 1024 }); world.setCovered(false); }

  return {
    el: host, heading, enter, leave, showInstant, hideInstant,
    get shown() { return shown; },
    takeOrigin() { const o = origin; origin = null; return o; },
    dispose() { offTick(); document.removeEventListener('keydown', onKey); rings.remove(); },
  };
}
