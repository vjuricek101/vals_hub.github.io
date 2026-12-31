// App shell: hash router, nav chrome, panel host + morph transitions, page/ice/pond loading.
// Routes: #pond (landing; '#', unknown and #outside land here) · #hub · #planner/scratchpad|today|schedule|calendar (← → step through them, ← past the first → #hub) ·
// #fitness (round 44) · #notes/classes|notes (round 9: formula sheets live inside each class). Crossing between the pond and the room is landing.enter/leave (?enter=rise|reflect).
// Navigation IS the transition: world.go() eases the camera while the new panel morphs out of its station's
// anchor (world.rectFor) and the old one folds back into its own. Sub-page switches call update(sub) in place.
import { store } from './store.js';
import { createWorld, prefersReducedMotion } from './world.js';
import { createStillWorld } from './world/still.js';
import { createPond } from './pond.js';
import { createLanding } from './landing.js';
import hubPage from './pages/hub.js';
import { bootSync } from './sync/index.js';

bootSync();   // signed-in browsers start syncing now; everyone else never loads the sync client
// after a new deploy, an open tab may ask for page chunks that no longer exist: reload once to pick up the new build.
// Only page chunks (ice, sync and the path tracer have their own fallbacks). The flag is cleared only once a page
// chunk loads, so a connection that keeps failing gets the retry card, never a reload loop.
const RELOADED = 'hub.v1.reloaded';
addEventListener('vite:preloadError', (e) => {
  if (!/\/(planner|notes|fitness)-[\w-]+\.(js|css)\b/.test(String(e.payload?.message || e.payload || ''))) return;
  try { if (sessionStorage.getItem(RELOADED)) return; sessionStorage.setItem(RELOADED, '1'); } catch { return; }
  e.preventDefault(); location.reload();
});
const reducedMotion = prefersReducedMotion();
if (reducedMotion) document.documentElement.classList.add('reduced-motion');
const params = new URLSearchParams(location.search);
// round 28: a service worker keeps the hashed scripts for repeat visits (public/sw.js). Live site only, registered once
// the page has loaded so it never competes with start-up; ?nosw takes it away again.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  if (params.has('nosw')) navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
  else addEventListener('load', () => setTimeout(() => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}), 1500), { once: true });
}
const NAV = {
  pond: { label: 'Pond', subs: [] },
  hub: { label: 'Hub', subs: [] },
  planner: { label: 'Planner', subs: ['scratchpad', 'today', 'schedule', 'calendar'], home: 'today', main: 'scratchpad', navSubs: ['today', 'schedule', 'calendar'], arrows: true, subLabels: { today: 'To-dos', calendar: 'Calendar', schedule: 'Schedule', scratchpad: 'Scratchpad' } },
  notes: { label: 'Notes', subs: ['classes', 'notes'], main: 'classes', navSubs: [], subLabels: { classes: 'Classes', notes: 'Notes' } },
  fitness: { label: 'Fitness', subs: [] },   // round 44
};
const LIGHT = { key: 'moonlight, upper-left (cool)', fill: 'lamp + candle, lower-right (warm)', rim: 'fairy lights' };

// ---------- pond + world + landing + ice ----------
const worldHost = document.getElementById('world');
const pond = createPond({ store, reducedMotion, mode: 'landing' });
// no WebGL (or ?webgl=0): the room's still picture stands in for the 3D; the pond, planner and notes all still work.
// On the live site any failure building the 3D falls back too (a still room beats a dead page); in dev only a missing
// WebGL does, so real bugs in world.js still throw.
function hasWebGL() {
  try { const gl = document.createElement('canvas').getContext('webgl2'); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; } catch { return false; }
}
let world;
const noGL = params.get('webgl') === '0' || !hasWebGL();
try {
  if (noGL) throw new Error(params.get('webgl') === '0' ? '?webgl=0' : 'WebGL 2 unavailable');
  world = createWorld(worldHost, { store, pond });
} catch (e) {
  if (import.meta.env.DEV && !noGL) throw e;
  console.warn('[world] no 3D — showing the still room instead.', e?.message || e);
  worldHost.querySelector('canvas')?.remove();
  world = createStillWorld(worldHost, { pond, reduced: reducedMotion });
}
world.tick((dt, now) => pond.step(dt, now));
let enterMode = params.get('enter') === 'rise' ? 'rise' : 'reflect';   // round 4b: Val picked reflect
let ice = null, iceModes = [];
// the skater: on the pond it's "hi ♡" (hi pre-carved, a heart drawn each time the pond opens); inside the room it's
// the day clock + wins. ?ice=<mode> or a pick in "little settings" pins one meaning everywhere.
const askedIce = params.get('ice');
let icePinned = !!askedIce, iceWhere = /^#?(pond)?$/.test(location.hash) ? 'pond' : 'room';
const iceModeFor = (where) => (where === 'pond' ? 'hello' : 'daywins');
function iceFor(where) {
  iceWhere = where;
  if (!ice || icePinned) return;
  const m = iceModeFor(where);
  if (ice.mode !== m) { ice.setMode(m); if (reducedMotion) ice.prime?.(10); }
}
const iceReady = (async () => {
  try {
    const mod = await import('./ice.js');
    ice = mod.createIce({ size: 1024, store, mode: askedIce || iceModeFor(iceWhere) });
    iceModes = mod.MODES || [];
  } catch (e) {
    console.warn('[world] ice.js not available yet — using a local stub.', e?.message || e);
    ice = createIceStub();
    iceModes = [{ id: 'stub', name: 'placeholder line', meaning: 'placeholder' }];
  }
  if (reducedMotion) ice.prime?.(14);
  pond.setIce(ice); window.__ice = ice;   // debug handle, like window.__pond
  world.tick((dt, now) => ice.step(dt, now));
  return ice;
})();
const landing = createLanding({
  host: document.getElementById('pond'), pond, world, store, reducedMotion,
  getEnter: () => enterMode,
  setEnter: (m) => {
    enterMode = m === 'reflect' ? 'reflect' : 'rise';
    const q = new URLSearchParams(location.search); q.set('enter', enterMode);
    history.replaceState(history.state, '', `${location.pathname}?${q}${location.hash}`);
  },
  iceCtx: { get ice() { return ice; }, get iceModes() { return iceModes; }, iceReady, getIceModes: () => iceModes, onPick: () => { icePinned = true; } },
});


// ---------- pages ----------
const pageCache = new Map([['hub', Promise.resolve(hubPage)]]);
// lazy page chunks (each brings its own CSS; Vite waits for it before the module resolves)
const PAGE_MODULES = { planner: () => import('./pages/planner.js'), notes: () => import('./pages/notes.js'), fitness: () => import('./pages/fitness.js') };
function loadPage(id) {
  if (!pageCache.has(id)) {
    pageCache.set(id, (async () => {
      try {
        const mod = await PAGE_MODULES[id]();
        try { sessionStorage.removeItem(RELOADED); } catch { /* private mode */ }
        return mod.default;
      } catch (e) {
        console.warn(`[world] pages/${id}.js didn't load — showing a retry card.`, e?.message || e);
        pageCache.delete(id);   // a later visit tries again
        return placeholderPage(id);
      }
    })());
  }
  return pageCache.get(id);
}
function placeholderPage(id) {
  const n = NAV[id];
  return {
    id, subs: n.subs, label: n.label, subLabels: n.subLabels || {},
    mount(el, ctx) {
      el.innerHTML = `<div class="placeholder glass"><p class="eyebrow">${n.label.toLowerCase()}</p><h2 data-heading tabindex="-1"></h2>
        <p>This part didn’t load. Check your connection, then try again.</p><button type="button" class="placeholder-retry">reload</button></div>`;
      el.querySelector('.placeholder-retry').addEventListener('click', () => location.reload());
      const h = el.querySelector('h2');
      const set = (sub) => { h.textContent = (n.subLabels?.[sub] || n.label).toLowerCase(); };
      set(ctx.sub);
      return { update: set, unmount() { el.innerHTML = ''; } };
    },
  };
}
// warm the cache so later navigations are instant
setTimeout(() => { loadPage('planner'); loadPage('notes'); loadPage('fitness'); }, 400);

// ---------- nav chrome ----------
const navEl = document.getElementById('nav');
function buildNav() {
  const groups = ['planner', 'notes', 'fitness'].map((id) => {   // no pond tab: the room's window is the way back out to the pond
    // `main`: where the station's own button goes (planner → the scratchpad, notes → the shelf); `navSubs`: the tabs
    // shown beside it (the scratchpad and an open class have no tab of their own)
    const n = NAV[id], first = n.main || n.home || n.subs[0], shown = n.navSubs || n.subs;
    const subs = shown.length ? `<ul class="nav-subs">${shown.map((s) => `<li><a href="#${id}/${s}" data-station="${id}" data-sub="${s}">${n.subLabels[s]}</a></li>`).join('')}</ul>` : '';
    return `<li class="nav-group" data-group="${id}"><a class="nav-main" href="#${id}${first ? '/' + first : ''}" data-station="${id}">${n.label}</a>${subs}</li>`;
  }).join('');
  navEl.innerHTML = `<ul class="nav-top">${groups}</ul>`;
}
buildNav();
function markNav(station, sub) {
  for (const g of navEl.querySelectorAll('.nav-group')) g.classList.toggle('is-active', g.dataset.group === station);
  for (const a of document.querySelectorAll('.chrome a')) {
    const hit = a.dataset.sub ? (a.dataset.station === station && a.dataset.sub === sub)
      : a.classList.contains('nav-main') ? (a.dataset.station === station && (!NAV[station].subs.length || NAV[station].navSubs?.length === 0 || (!!NAV[station].main && NAV[station].main === sub)))
      : a.classList.contains('wordmark') && station === 'hub';
    if (hit) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  for (const a of navEl.querySelectorAll('a.nav-main')) {   // the hub's P / N / F (round 18d, 44)
    const k = { planner: 'p', notes: 'n', fitness: 'f' }[a.dataset.station];
    if (k && station === 'hub') a.setAttribute('aria-keyshortcuts', k); else a.removeAttribute('aria-keyshortcuts');
  }
  document.documentElement.dataset.station = station;
  document.documentElement.dataset.sub = sub || '';
}

// ---------- router ----------
function parse(hash) {
  const [rawSt, rawSub] = (hash || '').replace(/^#\/?/, '').split('/');
  const station = rawSt === 'outside' ? 'pond' : NAV[rawSt] ? rawSt : 'pond';
  const subs = NAV[station].subs;
  const want = station === 'notes' && rawSub === 'formulas' ? 'notes' : rawSub; // old #notes/formulas links
  const sub = subs.length ? (subs.includes(want) ? want : NAV[station].home || subs[0]) : null;   // #planner still opens Today
  return { station, sub };
}

const panelsEl = document.getElementById('panels');
let current = null;   // { station, sub, el, handle, page }
// round 8: the heavy pages stay mounted when you leave them (hidden, inert), so coming back is instant: no rebuild,
// and they keep their scroll, open folder and half-typed text
const KEEP = new Set(['planner', 'notes', 'fitness']);
const parked = new Map();   // station → the old `current`
function park(old) {
  const el = old.el;
  el.hidden = true; el.classList.remove('is-in', 'is-out'); el.style.transform = ''; el.style.transition = '';
  parked.set(old.station, old);
}

// round 8: the planner window's offset (round 21: set only by growing it from a bottom corner; the grip is gone).
// The offset rides on the CSS `translate` property, so it composes with the FLIP transform. Remembered per station.
const POS_KEY = 'valhub.panelpos.v1';
let panelPos = {};
try { panelPos = JSON.parse(localStorage.getItem(POS_KEY) || '{}') || {}; } catch { panelPos = {}; }
const savePos = () => { try { localStorage.setItem(POS_KEY, JSON.stringify(panelPos)); } catch { /* private mode */ } };
function setPos(el, station, x, y) {
  // offsetLeft/Top/Width ignore transforms and `translate`: the panel's resting box
  const L = el.offsetLeft, T = el.offsetTop, W = el.offsetWidth, H = el.offsetHeight;
  x = Math.min(Math.max(x, 160 - W - L), innerWidth - 160 - L);
  y = Math.min(Math.max(y, 8 - T), innerHeight - 80 - T);
  if (!H) { x = 0; y = 0; }
  panelPos[station] = { ...panelPos[station], x: Math.round(x), y: Math.round(y) };   // keeps its size (w, h)
  el.style.setProperty('--dx', `${panelPos[station].x}px`); el.style.setProperty('--dy', `${panelPos[station].y}px`);
  overNav(el, station);
}
// round 18b: a window pulled up past its usual top (72px) sits over the name and nav until it's moved or shrunk back
const overNav = (el, station) => document.documentElement.classList.toggle('panel-over', el.offsetTop + (panelPos[station]?.y || 0) < TOP);
// round 21: no grip any more (Val: "remove the arrows and draggy button at the top"). The window keeps the place its
// bottom corners give it when grown; an ungrown window, or one dragged off-centre by the old grip, sits centred again.
function addGrip(el, station) {
  const p = panelPos[station] || { x: 0, y: 0 };
  if (!p.w && !p.h && (p.x || p.y)) { panelPos[station] = { ...p, x: 0, y: 0 }; savePos(); }
  const q = panelPos[station] || { x: 0, y: 0 };
  el.style.setProperty('--dx', `${q.x || 0}px`); el.style.setProperty('--dy', `${q.y || 0}px`);
  addCorners(el, station);
}

// round 18b: drag a corner to make the window bigger; its starting size is the smallest it gets. The extra size rides
// on --gw / --gh (world.css adds them to the width and bottom), a left or top corner also shifts --dx / --dy so the
// opposite corner stays put. Edges stay 8px inside the screen; a top corner can pull the window up over the name and
// nav (overNav puts it above them while it's up there). Keys: the bottom-right corner is a button
// (arrows grow / shrink it, Home = smallest); double-click any corner for the smallest size.
const EDGE = 8, TOP = 72;   // TOP = the planner's own top (world.css): the name and nav sit above it
// one axis of a corner drag. s0: the extra size at the start, d: how far the pointer moved, near: a left/top corner.
// roomNear/roomFar: how far the near/far edge may still move out. Growing takes room on the dragged side first, then the
// other, so every corner grows diagonally even against a screen edge (a bottom corner at the bottom pulls the top up).
// Shrinking from a bottom corner gives back the nav's space first: the top returns toward its usual place (pos < 0 =
// above it) before the bottom comes up. Sideways there's nothing to give back, so pos is 0 there.
function axis(s0, d, near, roomNear, roomFar, pos) {
  const want = Math.max(0, near ? s0 - d : s0 + d);
  if (want <= s0) return { size: want, move: near ? s0 - want : Math.min(s0 - want, Math.max(0, -pos)) };
  const a = Math.min(want - s0, Math.max(0, near ? roomNear : roomFar));
  const b = Math.min(want - s0 - a, Math.max(0, near ? roomFar : roomNear));
  return { size: s0 + a + b, move: -(near ? a : b) };   // move: how far the near edge shifts (negative = out)
}
function sizeFrom(el, station, s, edges, mx, my) {
  const now = cur(station);   // offsetLeft/Top ignore `translate`; offsetWidth/Height include the current growth
  const L = el.offsetLeft + s.x, T = el.offsetTop + s.y, W0 = el.offsetWidth - now.w, H0 = el.offsetHeight - now.h;
  let { x, y, w, h } = s;
  const hx = axis(s.w, mx, edges.includes('l'), L - EDGE, innerWidth - EDGE - (L + W0 + s.w), 0);
  const vy = axis(s.h, my, edges.includes('t'), T - EDGE, innerHeight - EDGE - (T + H0 + s.h), s.y);   // the top may go up over the nav
  w = hx.size; x = s.x + hx.move; h = vy.size; y = s.y + vy.move;
  setSize(el, station, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
}
function setSize(el, station, p) {
  panelPos[station] = p;
  el.style.setProperty('--dx', `${p.x}px`); el.style.setProperty('--dy', `${p.y}px`);
  el.style.setProperty('--gw', `${p.w}px`); el.style.setProperty('--gh', `${p.h}px`);
  overNav(el, station);
}
const cur = (station) => ({ x: 0, y: 0, w: 0, h: 0, ...panelPos[station] });
// a grown window on a smaller screen (or one saved on a bigger screen): shrink the extra size until it fits, then keep
// the whole window on screen. A window at its smallest keeps the grip's rules (it may hang partly off screen).
function fitPanel(el, station) {
  const p = cur(station);
  if (!p.w && !p.h) return false;
  if (!el.querySelector('.panel-size')?.offsetParent) return true;   // phone layout: no corners, the size waits for a desktop
  const W0 = el.offsetWidth - p.w, H0 = el.offsetHeight - p.h;
  if (W0 <= 0 || H0 <= 0) return true;   // hidden or not laid out yet
  const w = Math.min(p.w, Math.max(0, innerWidth - 2 * EDGE - W0)), h = Math.min(p.h, Math.max(0, innerHeight - 2 * EDGE - H0));
  setSize(el, station, { ...p, w, h });
  const L = el.offsetLeft, T = el.offsetTop, W = el.offsetWidth, H = el.offsetHeight;
  const x = Math.min(Math.max(p.x, EDGE - L), Math.max(EDGE - L, innerWidth - EDGE - L - W));
  const y = Math.min(Math.max(p.y, EDGE - T), Math.max(EDGE - T, innerHeight - EDGE - T - H));
  setSize(el, station, { x: Math.round(x), y: Math.round(y), w, h });
  return true;
}
// smallest: keeps the window's middle where it was, but never above its usual top, so the name and nav come back
function smallest(el, station) { const p = cur(station); setSize(el, station, { ...p, w: 0, h: 0 }); setPos(el, station, 0, 0); savePos(); }   // round 21: smallest = centred (no grip to move it)
function addCorners(el, station) {
  const p = cur(station);
  el.style.setProperty('--gw', `${p.w}px`); el.style.setProperty('--gh', `${p.h}px`);
  requestAnimationFrame(() => fitPanel(el, station));   // once it's on the page (a size saved on a bigger screen)
  for (const edges of ['bl', 'br']) {   // round 21: the top corners are gone; the bottom two still grow it diagonally
    const kb = edges === 'br';
    const c = document.createElement(kb ? 'button' : 'span');
    c.className = 'panel-size'; c.dataset.edges = edges;
    if (kb) { c.type = 'button'; c.setAttribute('aria-label', 'Resize window: arrow keys make it bigger or smaller. Home, or Space anywhere on the page, makes it the normal size.'); }
    else c.setAttribute('aria-hidden', 'true');
    el.appendChild(c);
    let drag = null;
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, s: cur(station) };
      c.setPointerCapture(e.pointerId); el.classList.add('is-sizing'); e.preventDefault();
    });
    c.addEventListener('pointermove', (e) => { if (drag && e.pointerId === drag.id) sizeFrom(el, station, drag.s, edges, e.clientX - drag.x0, e.clientY - drag.y0); });
    const end = (e) => { if (!drag || e.pointerId !== drag.id) return; drag = null; el.classList.remove('is-sizing'); savePos(); };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('dblclick', () => smallest(el, station));
    if (kb) c.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 96 : 24;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (d) { sizeFrom(el, station, cur(station), 'br', d[0], d[1]); savePos(); } else if (e.key === 'Home') smallest(el, station); else return;
      e.preventDefault();
    });
  }
}
addEventListener('resize', () => {
  for (const st of ['planner']) {
    const el = (current?.station === st ? current.el : parked.get(st)?.el);
    if (!el || !panelPos[st] || el.hidden) continue;
    if (!fitPanel(el, st)) setPos(el, st, panelPos[st].x, panelPos[st].y);
  }
});
let navSeq = 0, booted = false, view = null;   // view: 'pond' | 'room' (what is showing / becoming shown)

function ctxFor(station, sub) {
  return {
    store, sub, reducedMotion, light: LIGHT, ice, iceModes, iceReady, getIceModes: () => iceModes, world,
    go: (s, sb) => { location.hash = sb ? `#${s}/${sb}` : `#${s}`; },
  };
}

/** Focus the first *visible* heading (pages may keep hidden sub-views in the DOM); retry once next frame. */
function focusHeading(el, retry = true) {
  const visible = (n) => n.getClientRects().length > 0 && !n.closest('[hidden], [aria-hidden="true"]');
  const pick = [...el.querySelectorAll('[data-heading]')].find(visible) || [...el.querySelectorAll('h1, h2')].find(visible);
  const target = pick || el;
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
  if (retry && document.activeElement !== target) requestAnimationFrame(() => { if (el.isConnected) focusHeading(el, false); });
}

function closeMenus(el) {   // data-stays: a folder or section that is meant to be as it was left
  el.querySelectorAll('details[open]').forEach((d) => { d.open = false; });
  el.querySelectorAll('[aria-expanded="true"]:not([data-stays])').forEach((b) => { b.setAttribute('aria-expanded', 'false'); });
  el.querySelectorAll('dialog[open]').forEach((d) => { try { d.close(); } catch { /* ignore */ } });
  if (el.contains(document.activeElement)) document.activeElement.blur();
}

/** FLIP from an anchor rect to the panel's laid-out rect. */
function morphIn(el, from) {
  if (reducedMotion) { el.classList.add('is-in'); return; }
  const to = el.getBoundingClientRect();
  if (!to.width || !to.height) { el.classList.add('is-in'); return; }
  const sx = Math.max(.08, from.width / to.width), sy = Math.max(.08, from.height / to.height);
  el.style.transition = 'none';
  el.style.transformOrigin = '0 0';
  el.style.transform = `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${sx}, ${sy})`;
  el.getBoundingClientRect(); // commit
  el.style.transition = '';
  requestAnimationFrame(() => { el.style.transform = ''; el.classList.add('is-in'); });
}
function morphOut(el, to, done) {
  closeMenus(el);
  el.classList.remove('is-in'); el.classList.add('is-out'); el.setAttribute('aria-hidden', 'true'); el.inert = true;
  if (!reducedMotion && to) {
    const r = el.getBoundingClientRect();
    if (r.width && r.height) {
      el.style.transformOrigin = '0 0';
      el.style.transform = `translate(${to.left - r.left}px, ${to.top - r.top}px) scale(${Math.max(.08, to.width / r.width)}, ${Math.max(.08, to.height / r.height)})`;
    }
  }
  setTimeout(done, reducedMotion ? 270 : 320);   // a little longer than the fold-out / reduced-motion fade (--dur-base, .25s)
}

async function route() {
  const { station, sub } = parse(location.hash);
  // canonicalise (#planner → #planner/today) without adding history
  const canon = sub ? `#${station}/${sub}` : `#${station}`;
  const segs = location.hash.replace(/^#\/?/, '').split('/');
  if (location.hash && (segs[0] !== station || (sub && segs[1] !== sub) || (!sub && segs.length > 1))) history.replaceState(null, '', canon);

  if (current && current.station === station) {           // sub-page switch: no remount
    if (current.sub !== sub) {
      current.sub = sub; store.actions.setNav(station, sub); markNav(station, sub);
      const byArrow = arrowStep; arrowStep = null;
      try { current.handle?.update?.(sub, { byArrow: !!byArrow }); } catch (e) { console.error(e); }   // byArrow: don't jump into the view's text
      // if focus came from the nav, or the page just hid the focused element, land on the new heading
      const cur = current;
      requestAnimationFrame(() => {
        if (cur !== current) return;
        // ← / → switch: stay where you can keep stepping (the nav tab, or the view's title, not its text editor)
        if (byArrow === 'nav') { (navEl.querySelector(`a[data-station="${station}"][data-sub="${sub}"]`) || navEl.querySelector(`a.nav-main[data-station="${station}"]`))?.focus(); return; }
        if (byArrow === 'page') {   // the view's title (it may still be fading in, so try once more a beat later)
          const toTitle = () => { const t = [...cur.el.querySelectorAll('.pl-title')].find((n) => !n.closest('[inert], [aria-hidden="true"]')); t?.focus({ preventScroll: true }); return !!t && document.activeElement === t; };
          if (!toTitle()) setTimeout(() => { if (cur === current && current.sub === sub && (document.activeElement === document.body || !document.activeElement)) toTitle(); }, 240);
          return;
        }
        const a = document.activeElement;
        if (!a || a === document.body || !cur.el.contains(a) || !a.getClientRects().length) focusHeading(cur.el);
      });
    }
    return;
  }

  const token = ++navSeq;
  const first = !booted; booted = true;   // NOT "!current": current is null mid-burst, which isn't the first load
  // fromPond comes from the landing itself, not from the last route: a second route that lands while the first is
  // still loading its page (landing not yet crossing) must still cross from the pond
  const fromPond = !first && landing.shown, toPond = station === 'pond';
  if (!first && toPond && fromPond) { view = 'pond'; store.actions.setNav(station, sub); markNav(station, sub); return; }       // e.g. '#' → '#pond'
  view = toPond ? 'pond' : 'room';
  store.actions.setNav(station, sub); markNav(station, sub);
  const rise = enterMode === 'rise' && !reducedMotion;
  const destRect = first || fromPond || toPond ? null : world.rectFor(station);   // where the new panel grows from (current view)

  if (current) {                                           // old panel folds back into its station (or just fades)
    const old = current; current = null;
    const kill = () => {
      if (current && current.el === old.el) return;          // came straight back before the fold finished: keep it
      if (KEEP.has(old.station)) { park(old); return; }      // round 8: keep it mounted for an instant return
      try { old.handle?.unmount?.(); } catch (e) { console.error(e); } old.el.remove();
    };
    if (performance.now() < old.settleAt) { closeMenus(old.el); old.el.inert = true; old.el.setAttribute('aria-hidden', 'true'); kill(); }   // still animating in: just drop it, don't fold
    else morphOut(old.el, toPond && !rise ? null : world.rectFor(old.station), kill);
  }

  if (toPond) {
    iceFor('pond');                                         // the pond opens: "hi" is there, a fresh heart starts
    if (first) landing.showInstant();
    else { const ok = await landing.leave({ mode: enterMode }); if (!ok || token !== navSeq) return; }
    if (token !== navSeq) return;
    if (first || !landing.el.contains(document.activeElement)) landing.heading.focus({ preventScroll: true });
    return;
  }

  const pagePromise = loadPage(station);
  if (first) { landing.hideInstant(); world.go(station, { instant: true }); iceFor('room'); }
  else if (!fromPond) world.go(station);

  const page = await pagePromise;
  if (token !== navSeq) return;                            // user navigated again while loading
  const back = parked.get(station);
  if (!fromPond && !back) {
    // defer the mount a frame (or 60 ms if rAF is throttled) so a burst of hash changes only mounts the last page
    await new Promise((res) => { let done = false; const go = () => { if (!done) { done = true; res(); } }; requestAnimationFrame(go); setTimeout(go, 60); });
    if (token !== navSeq) return;
  }
  let el, handle = null;
  if (back) {                                              // round 8: a parked page comes straight back, no rebuild
    parked.delete(station);
    el = back.el; handle = back.handle;
    el.hidden = false; el.inert = false; el.removeAttribute('aria-hidden'); el.classList.remove('is-out', 'is-in'); el.style.transform = '';
    if (back.sub !== sub) { try { handle?.update?.(sub); } catch (e) { console.error(e); } }
    try { handle?.shown?.(); } catch (e) { console.error(e); }   // round 44: fitness catches up with the clock
  } else {
    el = document.createElement('section');
    el.className = 'panel'; el.dataset.station = station;
    el.setAttribute('aria-label', NAV[station].label === 'Hub' ? "val's hub" : NAV[station].label);
    const body = document.createElement('div'); body.className = 'panel-body'; el.appendChild(body);
    if (station === 'planner') addGrip(el, station);
    panelsEl.appendChild(el);
    // from the pond the page mounts NOW, invisible, while the opaque pond still hides the cost; it's revealed later
    try { handle = page.mount(body, ctxFor(station, sub)); } catch (e) { console.error(e); body.innerHTML = '<p class="placeholder glass">something tripped here — see the console.</p>'; }
  }
  current = { station, sub, el, handle, page, settleAt: fromPond ? Infinity : performance.now() + (first || reducedMotion ? 0 : 420) };
  if (fromPond) {
    el.inert = true;
    const ok = await landing.enter(station, { mode: enterMode, origin: landing.takeOrigin() });
    if (!ok || token !== navSeq) return;                   // superseded: the next route drops this panel (settleAt = ∞)
    iceFor('room');                                         // the pond is hidden now: the skater goes back to the day clock
    el.inert = false; current.settleAt = performance.now() + (reducedMotion ? 0 : 420);
    if (rise) morphIn(el, world.rectFor(station)); else requestAnimationFrame(() => el.classList.add('is-in'));
  } else if (first) el.classList.add('is-in');
  else morphIn(el, destRect);
  focusHeading(el);
}

window.addEventListener('hashchange', route);
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  const t = e.target;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) { e.preventDefault(); t.blur(); return; }   // first Esc only leaves the text (also keeps a full-screen dialog open)
  if (document.querySelector('.panel dialog[open]')) return;
  const st = parse(location.hash).station;
  if (st !== 'hub' && st !== 'pond') location.hash = '#hub';   // on the pond, Esc does nothing
});
// ← / → move through tabs; ← on the first tab goes up a level (a class folder's files → the shelf → the hub; the
// planner's first tab → the hub). → stops at the last tab. Round 23: from anywhere on the page, wherever focus is,
// except in text and in things that use ← / → themselves. Those handlers claim the key (preventDefault: notes, tags,
// blocks, the priority pills, drawer cards, the panel corner); native controls and radio groups are skipped here.
const ARROW_SKIP = 'input, textarea, select, video, audio, [role="textbox"], [role="radiogroup"] *, [role="slider"]';
let arrowStep = null;   // 'nav' | 'page': where focus goes after an arrow-key switch (read by route())
window.addEventListener('keydown', (e) => {
  if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const t = e.target;
  if (t?.isContentEditable || t?.matches?.(ARROW_SKIP)) return;
  const dir = e.key === 'ArrowRight' ? 1 : -1;
  const { station, sub } = parse(location.hash), n = NAV[station];
  // the page's own tabs first (a class folder's files, the planner's full-screen tabs); it may claim keys inside its dialog
  if (current?.station === station && current.handle?.arrow?.(dir)) { e.preventDefault(); return; }
  if (document.querySelector('dialog[open]')) return;   // any other full-screen view keeps its own keys
  let to = null;
  if (n?.arrows && sub) {
    const i = n.subs.indexOf(sub), j = i + dir;
    to = j < 0 ? '#hub' : j < n.subs.length ? `#${station}/${n.subs[j]}` : null;
  } else if (dir < 0 && station !== 'hub' && station !== 'pond') to = '#hub';
  if (!to) return;
  e.preventDefault();
  arrowStep = t.closest?.('#nav') && to !== '#hub' ? 'nav' : 'page';
  location.hash = to;
});
// round 18d: on the hub, P opens the planner, N the notes and F fitness (where the desk and the bookcase go). Not while typing,
// with a modifier (so the browser's own shortcuts stay) or with a dialog open. The nav's buttons say so to screen
// readers (aria-keyshortcuts, set on the hub only: markNav).
const HUB_KEYS = { p: '#planner/today', n: '#notes/classes', f: '#fitness' };
window.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  const to = HUB_KEYS[e.key?.toLowerCase()]; if (!to) return;
  const t = e.target;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  if (parse(location.hash).station !== 'hub' || document.querySelector('dialog[open]')) return;
  e.preventDefault();
  location.hash = to;
});
// round 28: on the planner, Space puts a resized window back to its normal size (as double-clicking a corner does), when
// focus is on the page itself. On a button, link, block or field Space keeps its own job; not while typing, with a
// modifier, or with a dialog open; an unresized window leaves Space alone (it scrolls).
const SPACE_SKIP = 'a[href], button, input, textarea, select, summary, label, video, audio, iframe, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="link"], [role="tab"], [role="option"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="slider"], [role="textbox"], [role="gridcell"], [tabindex]:not([tabindex="-1"])';
window.addEventListener('keydown', (e) => {
  if (e.key !== ' ' || e.repeat || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (current?.station !== 'planner' || !current.el?.isConnected || document.querySelector('dialog[open]')) return;
  const t = e.target; if (t?.isContentEditable || t?.closest?.(SPACE_SKIP)) return;
  const p = cur('planner'); if (!p.w && !p.h && !p.x && !p.y) return;
  e.preventDefault();
  smallest(current.el, 'planner');
});
// skip link: focus the current view's heading (its href would otherwise be routed as a hash)
document.querySelector('.skip')?.addEventListener('click', (e) => { e.preventDefault(); if (view === 'pond') landing.heading.focus(); else if (current) focusHeading(current.el); });
route();

// ---------- ice stub (only when src/ice.js is missing) ----------
function createIceStub() {
  const size = 1024, canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const pen = { x: .5, y: .5, angle: 0, speed: .6 };
  let t = 0, fadeAcc = 0, px = null, py = null;
  return {
    canvas, dirty: true, pen, mode: 'stub',
    step(dt) {
      t += dt * .18;
      const x = .5 + .36 * Math.sin(t * 1.3) * Math.cos(t * .37), y = .5 + .34 * Math.sin(t * 2.1 + .6);
      pen.angle = Math.atan2(y - pen.y, x - pen.x); pen.x = x; pen.y = y;
      if (px !== null) {
        g.strokeStyle = 'rgba(245,196,106,.9)'; g.lineWidth = 3; g.lineCap = 'round';
        g.beginPath(); g.moveTo(px * size, py * size); g.lineTo(x * size, y * size); g.stroke();
      }
      px = x; py = y; fadeAcc += dt;
      if (fadeAcc > .5) { fadeAcc = 0; g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,.02)'; g.fillRect(0, 0, size, size); g.globalCompositeOperation = 'source-over'; }
      this.dirty = true;
    },
    setMode() {}, dispose() {},
  };
}
export { world, store, iceReady, pond, landing };
window.__pond = pond;
