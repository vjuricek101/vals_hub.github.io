// PROTOTYPE — app shell: hash router, nav chrome, panel host + morph transitions, page/ice loading.
// Routes: #hub · #planner/today|calendar|schedule · #notes/classes|notes|formulas · #outside
// Navigation IS the transition: world.go() eases the camera while the new panel morphs out of its station's
// anchor (world.rectFor) and the old one folds back into its own. Sub-page switches call update(sub) in place.
import { store } from './store.js';
import { createWorld, prefersReducedMotion } from './world.js';
import hubPage from './pages/hub.js';
import outsidePage from './world/outside-panel.js';

const reducedMotion = prefersReducedMotion();
if (reducedMotion) document.documentElement.classList.add('reduced-motion');
const NAV = {
  hub: { label: 'Hub', subs: [] },
  planner: { label: 'Planner', subs: ['today', 'calendar', 'schedule'], subLabels: { today: 'Today', calendar: 'Calendar', schedule: 'Schedule' } },
  notes: { label: 'Notes', subs: ['classes', 'notes', 'formulas'], subLabels: { classes: 'Classes', notes: 'Notes', formulas: 'Formulas' } },
  outside: { label: 'Outside', subs: [] },
};
const LIGHT = { key: 'moonlight, upper-left (cool)', fill: 'lamp + candle, lower-right (warm)', rim: 'fairy lights' };

// ---------- world + ice ----------
const worldHost = document.getElementById('world');
const world = createWorld(worldHost, { store, ice: null });
let ice = null, iceModes = [];
const iceReady = (async () => {
  const mode = new URLSearchParams(location.search).get('ice') || 'daywins';   // default: day clock + wins, so checking a sticky note carves into the shared ice
  try {
    const mod = await import('./ice.js');
    ice = mod.createIce({ size: 1024, store, mode });
    iceModes = mod.MODES || [];
  } catch (e) {
    console.warn('[world] ice.js not available yet — using a local stub.', e?.message || e);
    ice = createIceStub();
    iceModes = [{ id: 'stub', name: 'placeholder line', meaning: 'the ice desk is still carving the real meanings ✧' }];
  }
  world.setIce(ice);
  world.tick((dt, now) => ice.step(dt, now));
  return ice;
})();

// ---------- pages ----------
const pageCache = new Map([['hub', Promise.resolve(hubPage)], ['outside', Promise.resolve(outsidePage)]]);
function loadPage(id) {
  if (!pageCache.has(id)) {
    pageCache.set(id, (async () => {
      try {
        const mod = await import(`./pages/${id}.js`);
        await ensureCss(`src/pages/${id}.css`);
        return mod.default;
      } catch (e) {
        console.warn(`[world] pages/${id}.js not ready — showing a placeholder.`, e?.message || e);
        return placeholderPage(id);
      }
    })());
  }
  return pageCache.get(id);
}
async function ensureCss(href) {
  if (document.querySelector(`link[data-page-css="${href}"]`)) return;
  try {
    const r = await fetch(href, { method: 'HEAD' }); if (!r.ok) return;
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href }); link.dataset.pageCss = href;
    await new Promise((res) => { link.onload = link.onerror = res; document.head.appendChild(link); setTimeout(res, 1500); });
  } catch { /* offline / missing: page renders unstyled */ }
}
function placeholderPage(id) {
  const n = NAV[id];
  return {
    id, subs: n.subs, label: n.label, subLabels: n.subLabels || {},
    mount(el, ctx) {
      el.innerHTML = `<div class="placeholder glass"><p class="eyebrow">${n.label.toLowerCase()}</p><h2 data-heading tabindex="-1"></h2><p>this corner of the room is still being built ✧<br>the ${n.label.toLowerCase()} desk is working on it right now.</p></div>`;
      const h = el.querySelector('h2');
      const set = (sub) => { h.textContent = (n.subLabels?.[sub] || n.label).toLowerCase(); };
      set(ctx.sub);
      return { update: set, unmount() { el.innerHTML = ''; } };
    },
  };
}
// warm the cache so later navigations are instant
setTimeout(() => { loadPage('planner'); loadPage('notes'); }, 400);

// ---------- nav chrome ----------
const navEl = document.getElementById('nav');
function buildNav() {
  const groups = ['planner', 'notes', 'outside'].map((id) => {
    const n = NAV[id], first = n.subs[0];
    const subs = n.subs.length ? `<ul class="nav-subs">${n.subs.map((s) => `<li><a href="#${id}/${s}" data-station="${id}" data-sub="${s}">${n.subLabels[s]}</a></li>`).join('')}</ul>` : '';
    return `<li class="nav-group" data-group="${id}"><a class="nav-main" href="#${id}${first ? '/' + first : ''}" data-station="${id}">${n.label}</a>${subs}</li>`;
  }).join('');
  navEl.innerHTML = `<ul class="nav-top">${groups}</ul>`;
}
buildNav();
function markNav(station, sub) {
  for (const g of navEl.querySelectorAll('.nav-group')) g.classList.toggle('is-active', g.dataset.group === station);
  for (const a of document.querySelectorAll('.chrome a')) {
    const hit = a.dataset.sub ? (a.dataset.station === station && a.dataset.sub === sub)
      : a.classList.contains('nav-main') ? (a.dataset.station === station && !NAV[station].subs.length)
      : a.classList.contains('wordmark') && station === 'hub';
    if (hit) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.documentElement.dataset.station = station;
  document.documentElement.dataset.sub = sub || '';
}

// ---------- router ----------
function parse(hash) {
  const [rawSt, rawSub] = (hash || '').replace(/^#\/?/, '').split('/');
  const station = NAV[rawSt] ? rawSt : 'hub';
  const subs = NAV[station].subs;
  const sub = subs.length ? (subs.includes(rawSub) ? rawSub : subs[0]) : null;
  return { station, sub };
}

const panelsEl = document.getElementById('panels');
let current = null;   // { station, sub, el, handle, page }
let navSeq = 0, booted = false;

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

function closeMenus(el) {
  el.querySelectorAll('details[open]').forEach((d) => { d.open = false; });
  el.querySelectorAll('[aria-expanded="true"]').forEach((b) => { b.setAttribute('aria-expanded', 'false'); });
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
  setTimeout(done, reducedMotion ? 220 : 900);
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
      try { current.handle?.update?.(sub); } catch (e) { console.error(e); }
      // if focus came from the nav, or the page just hid the focused element, land on the new heading
      const cur = current;
      requestAnimationFrame(() => {
        const a = document.activeElement;
        if (cur === current && (!a || a === document.body || !cur.el.contains(a) || !a.getClientRects().length)) focusHeading(cur.el);
      });
    }
    return;
  }

  const token = ++navSeq;
  const first = !booted; booted = true;   // NOT "!current": current is null mid-burst, which isn't the first load
  store.actions.setNav(station, sub); markNav(station, sub);
  const destRect = first ? null : world.rectFor(station);     // where the new panel grows from (current view)

  if (current) {                                           // old panel folds back into its station
    const old = current; current = null;
    const kill = () => { try { old.handle?.unmount?.(); } catch (e) { console.error(e); } old.el.remove(); };
    if (performance.now() < old.settleAt) { closeMenus(old.el); kill(); }   // still animating in: just drop it, don't fold
    else morphOut(old.el, world.rectFor(old.station), kill);
  }
  world.go(station, { instant: first });

  const page = await loadPage(station);
  if (token !== navSeq) return;                            // user navigated again while loading
  // defer the mount a frame (or 60 ms if rAF is throttled) so a burst of hash changes only mounts the last page
  await new Promise((res) => { let done = false; const go = () => { if (!done) { done = true; res(); } }; requestAnimationFrame(go); setTimeout(go, 60); });
  if (token !== navSeq) return;
  const el = document.createElement('section');
  el.className = 'panel'; el.dataset.station = station;
  el.setAttribute('aria-label', NAV[station].label === 'Hub' ? "val's hub" : NAV[station].label);
  const body = document.createElement('div'); body.className = 'panel-body'; el.appendChild(body);
  panelsEl.appendChild(el);
  let handle = null;
  try { handle = page.mount(body, ctxFor(station, sub)); } catch (e) { console.error(e); body.innerHTML = '<p class="placeholder glass">something tripped here — see the console.</p>'; }
  current = { station, sub, el, handle, page, settleAt: performance.now() + (first || reducedMotion ? 0 : 700) };
  if (first) { el.classList.add('is-in'); } else { morphIn(el, destRect); }
  focusHeading(el);
}

window.addEventListener('hashchange', route);
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  const t = e.target;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) { t.blur(); return; }
  if (document.querySelector('.panel dialog[open]')) return;
  if (parse(location.hash).station !== 'hub') location.hash = '#hub';
});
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
export { world, store, iceReady };
