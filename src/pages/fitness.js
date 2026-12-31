// Fitness (round 44): the month as a patchwork quilt, and a card that logs a workout in two taps (what, how hard).
// The card's steps live in fitness-log.js, the rules in ../fitness.js and the cloth in ../cloth.js. This file only draws
// them: the canvas is a picture, and every day over it is a real button. Patches are painted after the tap has been
// answered, so a tap never waits for cloth.
import './fitness.css';
import { KINDS, KIND, HOWS, MAX_SHOTS, cardioKinds, daysWith, lastLift, liftNames, quiltModel, readNum, sayDay, sayLine, totals } from '../fitness.js';
import { createQuilt, paintPatch } from '../cloth.js';
import { createFitnessLog } from './fitness-log.js';
import { shots, flushShots, readPicture } from '../shots-live.js';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const FABRIC = 80, BLOCK = 120;   // canvas px of a fabric swatch and of a "how hard" block
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const breakable = (label) => label.replaceAll('/', '/<wbr>');
const sharp = () => Math.min(devicePixelRatio || 1, 2);

/* ------------------------------------------------------------------ the card, one function per step */
const btn = (k, cls, text, more = '') => `<button type="button" class="${cls}" data-k="${k}" ${more}>${text}</button>`;
const head = (v, right = '') => `<div class="ft-head"><h3 tabindex="-1">${esc(v.title)}</h3>${right}</div>`;
const undoRow = (v) => (v.undo ? `<p class="ft-undo"><span>${esc(v.undo.say)}</span>${btn('undo', 'ft-link', 'undo')}</p>` : '');
const swatch = (kind, how, P, cls) => `<canvas class="${cls}" width="${P}" height="${P}" data-cloth="${kind}-${how}" aria-hidden="true"></canvas>`;
const toToday = (v) => (v.day === v.today ? '' : btn('today', 'ft-link', 'today'));
const lineList = (w) => `<ul class="ft-lines">${w.lines.map((l) => {
  const [name, ...rest] = w.kind === 'skate' ? ['on the ice', sayLine(w.kind, l)] : [l.name, sayLine(w.kind, l).slice(l.name.length + 3)];
  return `<li><span>${esc(name)}</span><span>${esc(rest.join(''))}</span></li>`;
}).join('')}</ul>`;

const shotRow = (w, name) => (w.shots ? `<div class="ft-shots">${w.shots.map((s, i) => btn(`see:${esc(w.id)}:${s}`, 'ft-shot', `<img data-shot="${s}" alt="">`, `aria-label="open screenshot${w.shots.length > 1 ? ` ${i + 1} of ${w.shots.length}` : ''}: ${name}"`)).join('')}</div>` : '');

const STEPS = {
  kind: (v) => `${head(v, toToday(v))}${undoRow(v)}<div class="ft-kinds">${KINDS.map((k) => btn(`kind:${k.id}`, 'ft-kind', `${swatch(k.id, 'easy', FABRIC, 'ft-fabric')}<span>${breakable(k.label)}</span>`, `aria-label="${k.label}"`)).join('')}</div>`,

  how: (v) => `${head(v, btn('back', 'ft-link', 'all workouts'))}<div class="ft-hows">${HOWS.map((how) => btn(`how:${how}`, 'ft-how', `${swatch(v.kind, how, BLOCK, 'ft-block')}${how}`)).join('')}</div>`,

  day: (v) => `${head(v, toToday(v))}${undoRow(v)}${v.workouts.map((w) => {
    const isNew = w.id === v.fresh, last = isNew && !w.lines.length && v.last, name = `${KIND[w.kind].label}, ${w.how}`, about = `aria-label="`;
    return `<section class="ft-one">
      <h4>${swatch(w.kind, 'easy', FABRIC, 'ft-dot')}${esc(name)}</h4>
      ${last ? `<p class="ft-last">last time</p>${lineList(last)}` : w.lines.length ? lineList(w) : ''}${shotRow(w, name)}
      ${v.note?.id === w.id ? `<p class="ft-note" role="alert">${esc(v.note.say)}</p>` : ''}
      <div class="ft-acts">${last ? btn('same', 'ft-gold', 'same again') : ''}${btn(`edit:${esc(w.id)}`, 'ft-soft', w.lines.length || last ? 'change' : 'add details', `${about}${w.lines.length || last ? 'change' : 'add details'}: ${name}"`)}${
        (w.shots?.length || 0) < MAX_SHOTS ? btn(`shot:${esc(w.id)}`, 'ft-soft', '+ screenshot', `${about}add a screenshot: ${name}"`) : ''}${
        isNew && v.undo ? '' : btn(`remove:${esc(w.id)}`, 'ft-link', 'remove', `${about}remove: ${name}"`)}</div>
    </section>`;
  }).join('')}<div class="ft-acts ft-more">${btn('another', 'ft-soft', '+ another')}</div>`,

  edit(v, workouts) {
    const { kind, lines } = v.draft, lift = kind !== 'cardio' && kind !== 'skate', names = lift ? liftNames(workouts, kind) : [];
    const number = (i, field, label, mode, unit) => `<label class="ft-num"><input data-i="${i}" data-f="${field}" inputmode="${mode}" autocomplete="off" maxlength="7" aria-label="${label}"><span data-unit="${field}">${unit}</span></label>`;
    const stepper = (i, field, what, unit) => `<div class="ft-step">${btn(`less:${i}:${field}`, 'ft-round', '−', `aria-label="5 ${unit === 'lb' ? 'lb' : 'minutes'} less"`)}${
      number(i, field, what, 'decimal', unit)}${btn(`plus:${i}:${field}`, 'ft-round', '+', `aria-label="5 ${unit === 'lb' ? 'lb' : 'minutes'} more"`)}</div>`;
    return `<form>${head(v, btn('cancel', 'ft-link', 'cancel'))}
      <div class="ft-seg" role="group" aria-label="how hard">${HOWS.map((how) => btn(`set:${how}`, '', how)).join('')}</div>
      <ul class="ft-edit">${lines.map((_, i) => `<li>${
        kind === 'skate' ? '' : `<div class="ft-name"><input data-i="${i}" data-f="name" maxlength="60" autocomplete="off" autocapitalize="off" placeholder="${lift ? 'exercise' : 'what kind?'}" aria-label="${lift ? `exercise ${i + 1}` : 'what kind of cardio'}" ${names.length ? 'list="ft-names"' : ''}>${
          lift ? btn(`drop:${i}`, 'ft-round ft-drop', '×', `aria-label="remove exercise ${i + 1}"`) : ''}</div>`}${
        kind === 'cardio' ? `<div class="ft-picks">${cardioKinds(workouts).map((c) => btn(`pick:${esc(c.name)}`, 'ft-soft', esc(c.name))).join('')}</div>` : ''}
        <div class="ft-nums">${lift ? `${stepper(i, 'lb', `weight for exercise ${i + 1}, in lb`, 'lb')}<div class="ft-sets">${number(i, 'sets', `sets of exercise ${i + 1}`, 'numeric', 'sets')}<i aria-hidden="true">×</i>${number(i, 'reps', `reps of exercise ${i + 1}`, 'numeric', 'reps')}</div>` : stepper(i, 'min', 'minutes', 'min')}</div></li>`).join('')}</ul>
      ${names.length ? `<datalist id="ft-names">${names.map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>` : ''}
      <div class="ft-acts">${lift ? btn('add', 'ft-soft', '+ exercise') : ''}<button class="ft-gold ft-save" data-k="save">save</button></div></form>`;
  },
};

/* ------------------------------------------------------------------ the page */
function mount(el, { store, reducedMotion }) {
  const log = createFitnessLog({ store, onGone: (ids) => { if (ids.length) shots.drop(ids).then(() => setTimeout(flushShots, 11000)); } });   // shots.js waits out the undo
  el.innerHTML = `<div class="ft"><div class="ft-in">
    <section class="ft-month" aria-label="this month’s quilt">
      <header><h2 data-heading tabindex="-1"></h2><span class="ft-days"></span>
        <button type="button" class="ft-turn" data-turn="-1" aria-label="earlier month">‹</button><button type="button" class="ft-turn" data-turn="1" aria-label="later month">›</button></header>
      <div class="ft-dow" aria-hidden="true">${[...'SMTWTFS'].map((d) => `<span>${d}</span>`).join('')}</div>
      <div class="ft-quilt"><div class="ft-cloth" aria-hidden="true"></div><div class="ft-grid" role="group" aria-label="days"></div></div>
    </section>
    <div class="ft-side"><section class="ft-card ft-log" aria-label="log"></section>
      <section class="ft-card" aria-label="this month"><ul class="ft-tally">${KINDS.map((k) => `<li>${swatch(k.id, 'easy', FABRIC, 'ft-dot')}<span>${k.label}</span><b data-kind="${k.id}"></b></li>`).join('')}</ul></section></div>
    <p class="sr-only" role="status"></p></div>
    <input class="ft-file" type="file" accept="image/*" multiple hidden>
    <dialog class="ft-view" aria-label="screenshot"><div class="ft-view-pic"><img alt="screenshot"></div>
      <div class="ft-view-bar"><p></p>${btn('prev', 'ft-round', '‹', 'aria-label="previous screenshot"')}${btn('next', 'ft-round', '›', 'aria-label="next screenshot"')}${btn('drop', 'ft-link', 'remove')}${btn('close', 'ft-soft', 'close')}</div></dialog></div>`;
  const $ = (s) => el.querySelector(s);
  const title = $('h2'), days = $('.ft-days'), later = $('[data-turn="1"]'), clothEl = $('.ft-cloth'), grid = $('.ft-grid'), card = $('.ft-log'), status = $('[role="status"]');
  const all = () => store.state.workouts;
  let gone = false;

  // ---- fabric swatches: painted once each, a few ms at a time, the ones on screen first ----
  const painted = new Set(), queue = []; let queued = 0;
  const jobOf = (c) => `${c.dataset.cloth}@${c.width}`;
  const fill = (c) => { const [kind, how] = c.dataset.cloth.split('-'); c.getContext('2d').drawImage(paintPatch([{ kind, how }], c.width), 0, 0); };
  function work() {
    queued = 0; const job = queue.shift(); if (!job || gone) return;
    if (!painted.has(job)) {
      const [name, P] = job.split('@'), [kind, how] = name.split('-'); paintPatch([{ kind, how }], +P); painted.add(job);
      for (const c of el.querySelectorAll(`canvas[data-cloth="${name}"]`)) if (jobOf(c) === job) fill(c);
    }
    if (queue.length) queued = setTimeout(work, 8);
  }
  function dress(root) {
    const wait = [];
    for (const c of root.querySelectorAll('canvas[data-cloth]')) if (painted.has(jobOf(c))) fill(c); else wait.push(jobOf(c));
    queue.unshift(...new Set(wait)); if (queue.length && !queued) queued = setTimeout(work, 8);
  }

  // ---- the quilt ----
  let quilt = null, size = 0, model = null, built = '', sew = null, due = false;
  const cellAt = (day) => grid.querySelector(`[data-day="${day}"]`);
  function drawDays(v) {
    model = quiltModel(all(), v.month, v.today);
    if (built !== `${v.month} ${v.today}`) {   // the buttons stay put while workouts change, so focus does too
      const had = grid.contains(document.activeElement); built = `${v.month} ${v.today}`;
      grid.innerHTML = model.cells.map((c) => (!c.day ? '<span></span>' : c.later ? `<span class="ft-day"><b>${+c.day.slice(8)}</b></span>`
        : `<button type="button" class="ft-day" data-day="${c.day}"><b>${+c.day.slice(8)}</b><i></i></button>`)).join('');
      if (had) queueMicrotask(() => grid.querySelector('[tabindex="0"]')?.focus({ preventScroll: true }));
    }
    const open = model.cells.filter((c) => c.day && !c.later), stop = (open.find((c) => c.day === v.day) || open.at(-1))?.day;
    for (const c of open) {
      const b = cellAt(c.day), n = c.sewn.length;   // two workouts: both words where there's room, otherwise (and for more) initials
      const words = n === 2 ? `<span class="ft-long">${c.word.split(' + ').map((w) => `<em>${esc(w)}</em>`).join('')}</span><span class="ft-short">${c.initials}</span>` : n > 2 ? c.initials : esc(c.word);
      b.setAttribute('aria-label', c.say); b.tabIndex = c.day === stop ? 0 : -1;
      b.setAttribute('aria-pressed', c.day === v.day); b.classList.toggle('is-today', c.day === v.today); b.classList.toggle('has', !!c.word);
      if (b.dataset.word !== c.word) { b.dataset.word = c.word; b.lastElementChild.innerHTML = words; }
    }
    paintSoon();
  }
  function paintSoon() { if (due) return; due = true; requestAnimationFrame(() => setTimeout(() => { due = false; if (!gone) paint(); })); }
  function paint() {
    const wide = clothEl.clientWidth; if (!wide) return;   // hidden: shown() comes back for it
    const P = Math.min(150, Math.round((wide / 7.26) * sharp()));
    if (!quilt || Math.abs(P - size) > size * .08) {
      const old = quilt; size = P; quilt = createQuilt({ patch: P });
      const next = quilt.canvas, show = () => { if (quilt?.canvas === next) clothEl.replaceChildren(next); old?.dispose(); };
      const done = quilt.show(model); if (old) done.then(show); else show();   // a resize keeps the old cloth up until the new one is ready
      sew = null; return;
    }
    const at = sew && model.cells.findIndex((c) => c.day === sew); sew = null;
    const before = at >= 0 && at !== null && !reducedMotion && !document.hidden ? patchNow(at) : null;
    quilt.show(model);
    if (before) stitch(at, before);
  }
  /** What the quilt shows at cell `i` right now, on its own canvas. */
  function patchNow(i) {
    const { binding: B, patch: P } = quilt.size, c = document.createElement('canvas'); c.width = c.height = P;
    c.getContext('2d').drawImage(quilt.canvas, B + (i % 7) * P, B + Math.floor(i / 7) * P, P, P, 0, 0, P, P); return c;
  }
  /** The old cloth is taken off along the seam while the thread goes round (fitness.css). */
  function stitch(i, before) {
    const day = grid.children[i]; if (!day) return;
    before.className = 'ft-off'; before.setAttribute('aria-hidden', 'true');
    const thread = document.createElement('span'); thread.className = 'ft-thread'; thread.setAttribute('aria-hidden', 'true');
    day.prepend(before, thread); thread.addEventListener('animationend', () => { before.remove(); thread.remove(); }, { once: true });
  }

  // ---- the card ----
  const urls = new Map();   // screenshot id → { url, up }
  let note = null;   // { id, say }: a picture that couldn't be read
  let shown = '', acted = false, want = null;
  function drawCard(v) {
    const d = v.draft;
    const key = JSON.stringify(d ? [v.title, d.id, d.lines.length] : [v.step, v.title, v.kind, v.day === v.today, v.workouts, v.fresh, v.last, v.undo, note]);
    if (key !== shown) {
      const active = document.activeElement, inside = card.contains(active), k = inside && active.dataset.k;
      shown = key; card.innerHTML = STEPS[v.step]({ ...v, note }, all()); dress(card); fillShots();
      if (d) syncDraft(d);
      if (acted || inside) {
        const to = (want && card.querySelector(want)) || (!acted && k && [...card.querySelectorAll('[data-k]')].find((b) => b.dataset.k === k)) || card.querySelector('h3');
        to.focus({ preventScroll: true }); if (acted) (want ? to : card).scrollIntoView({ block: 'nearest' });
      }
    } else if (d) syncDraft(d);
    acted = false; want = null;
  }
  function syncDraft(d) {   // the boxes follow the draft; a box being typed in already matches it, so its caret stays
    for (const x of card.querySelectorAll('input')) { const now = d.lines[x.dataset.i]?.[x.dataset.f] ?? ''; if (x.value !== now) x.value = now; }
    d.lines.forEach((l, i) => { if ('lb' in l) card.querySelectorAll('[data-unit="lb"]')[i].textContent = readNum(l.lb) ? 'lb' : 'bodyweight'; });
    for (const b of card.querySelectorAll('.ft-seg button')) b.setAttribute('aria-pressed', b.dataset.k === `set:${d.how}`);
  }
  const say = (text) => { status.textContent = text; };

  let fresh = null, month = '';
  function draw(v) {
    if (v.fresh && v.fresh !== fresh) { const w = v.workouts.find((x) => x.id === v.fresh); if (w) { sew = w.day; say(`${KIND[w.kind].label}, ${w.how}, added to ${sayDay(w.day)}`); } }
    fresh = v.fresh;
    const [y, m] = v.month.split('-').map(Number), n = daysWith(all(), v.month), sum = totals(all(), v.month);
    title.textContent = `${MONTHS[m - 1]}${v.today.startsWith(`${y}-`) ? '' : ` ${y}`}`;
    days.textContent = n ? `${n} day${n > 1 ? 's' : ''}` : '';
    if (month && month !== v.month) say(`${title.textContent}${n ? `, ${days.textContent}` : ''}`);
    month = v.month;
    if (v.month === v.today.slice(0, 7) && document.activeElement === later) title.focus({ preventScroll: true });   // it's about to go
    later.classList.toggle('is-off', v.month === v.today.slice(0, 7));
    for (const b of el.querySelectorAll('.ft-tally b')) b.textContent = sum[b.dataset.kind];
    drawCard(v); drawDays(v);
  }
  const off = log.on(draw); draw(log.view); dress(el);
  for (const k of KINDS) for (const how of HOWS) queue.push(`${k.id}-${how}@${BLOCK}`);   // ready before the first tap asks for them

  // ---- taps and keys ----
  const ACTS = {
    shot: (id) => { to = id; file.click(); }, see: (id, shot) => see(id, shot),
    kind: (k) => log.pickKind(k), how: (h) => log.pickHow(h), back: () => log.back(), another: () => log.another(), same: () => log.sameAgain(),
    undo: () => { const said = log.view.undo?.say; log.undo(); if (said && !log.view.undo) say(`undone: ${said}`); },
    today: () => { log.openDay(log.view.today); while (log.shiftMonth(1)); },
    edit: (id) => log.edit(id), cancel: () => log.cancel(), set: (h) => log.setHow(h),
    remove: (id) => { log.remove(id); if (log.view.undo) say(log.view.undo.say); },
    less: (i, f) => log.nudge(+i, f, -1), plus: (i, f) => log.nudge(+i, f, 1),
    pick: (...name) => log.pickCardio(name.join(':')),
    add: () => { want = '.ft-edit li:last-child input'; log.addLine(); },
    drop: (i) => { const n = log.view.draft.lines.length - 1; want = n ? `[data-k="drop:${Math.min(+i, n - 1)}"]` : '[data-k="add"]'; log.removeLine(+i); },
  };
  const save = () => {
    const i = log.view.draft?.lines.findIndex((l) => 'lb' in l && l.lb.trim() && !l.name.trim()) ?? -1;   // a weight without a name would be dropped
    if (i >= 0) { const box = card.querySelector(`input[data-i="${i}"][data-f="name"]`); box.setCustomValidity('which exercise is this?'); box.reportValidity(); return; }
    acted = true; log.save(); say('saved');
  };
  card.addEventListener('click', (e) => {
    const b = e.target.closest('button[type="button"]'); if (!b) return;
    const [name, ...args] = b.dataset.k.split(':'); acted = true; note = null; ACTS[name](...args); acted = false; want = null;
  });
  card.addEventListener('submit', (e) => { e.preventDefault(); save(); });
  card.addEventListener('input', (e) => { const { i, f } = e.target.dataset; e.target.setCustomValidity(''); if (f) log.setLine(+i, { [f]: e.target.value }); });
  card.addEventListener('change', (e) => {   // an exercise done before brings its last weight, sets and reps, if none is typed yet
    const { i, f } = e.target.dataset, d = log.view.draft, l = d?.lines[i]; if (f !== 'name' || !l || l.lb !== '') return;
    const known = lastLift(all(), d.kind, l.name); if (known) log.setLine(+i, { lb: String(known.lb), sets: String(known.sets), reps: String(known.reps) });
  });
  el.querySelector('header').addEventListener('click', (e) => { const n = +e.target.closest('[data-turn]')?.dataset.turn; if (n) log.shiftMonth(n); });
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    log.openDay(b.dataset.day); card.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
  });
  grid.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]; if (!by || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();   // main.js's ← / → would change month
    const bs = [...grid.querySelectorAll('button')], to = bs[bs.indexOf(e.target) + by]; if (!to) return;
    for (const b of bs) b.tabIndex = b === to ? 0 : -1; to.focus();
  });

  // ---- screenshots (round 48): small under the workout, a tap opens one full size ----
  async function picture(id) {
    const hit = urls.get(id); if (hit?.up) return hit;
    const r = await shots.get(id).catch(() => null); if (!r || gone) return hit || null;
    const now = urls.get(id) || { url: URL.createObjectURL(r.blob) }; now.up = r.up; urls.set(id, now); return now;
  }
  function fillShots() {
    for (const img of card.querySelectorAll('img[data-shot]')) {
      const hit = urls.get(img.dataset.shot); if (hit) { img.src = hit.url; continue; }
      picture(img.dataset.shot).then((p) => { if (p) img.src = p.url; else img.replaceWith('not here yet'); });
    }
  }
  const file = $('.ft-file'), view = $('.ft-view'), big = view.querySelector('img'), about = view.querySelector('p');
  let to = null, at = null;   // to: the workout the file box was opened for · at: { id, shot } on show
  async function attach(id, files) {
    note = null; let n = 0;
    for (const f of files) {
      try { const shot = await shots.add(await readPicture(f)); if (gone) return; if (!log.addShot(id, shot)) return; n++; }
      catch { note = { id, say: 'that file couldn’t be read as a picture' }; }
    }
    if (n) say(n > 1 ? `${n} screenshots added` : 'screenshot added');
    if (note) drawCard(log.view);
    flushShots();
  }
  file.addEventListener('change', () => { const files = [...file.files].filter(Boolean), id = to; file.value = ''; if (id && files.length) attach(id, files); });
  /** Paste goes on the workout just logged, else the last one showing. */
  const paste = (e) => {
    const v = log.view, w = v.workouts.find((x) => x.id === v.fresh) || v.workouts.at(-1), files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
    if (!files.length || !w || v.step !== 'day' || view.open || !card.getClientRects().length) return;
    e.preventDefault(); attach(w.id, files);
  };
  document.addEventListener('paste', paste);
  const beside = () => all().find((w) => w.id === at?.id)?.shots || [];
  async function see(id, shot) {
    at = { id, shot }; const list = beside(), i = list.indexOf(shot);
    for (const b of view.querySelectorAll('.ft-round')) b.hidden = list.length < 2;
    big.removeAttribute('src'); big.alt = `screenshot ${i + 1} of ${list.length}`; about.textContent = '';
    if (!view.open) view.showModal();
    view.firstElementChild.scrollTop = 0;
    const p = await picture(shot); if (at?.shot !== shot) return;
    if (p) big.src = p.url;
    about.textContent = !p ? 'not here yet: open the site on the device you added it from' : p.up ? '' : 'only on this device so far';
  }
  const turn = (n) => { const list = beside(); if (list.length > 1) see(at.id, list[(list.indexOf(at.shot) + n + list.length) % list.length]); };
  view.addEventListener('click', (e) => {
    const k = e.target.closest('button')?.dataset.k; if (k === 'prev' || k === 'next') { turn(k === 'next' ? 1 : -1); return; }
    if (k === 'drop') { const { id, shot } = at; view.close(); log.dropShot(id, shot); say('removed screenshot'); card.querySelector('[data-k="undo"]')?.focus({ preventScroll: true }); return; }
    if (k === 'close' || e.target === view || e.target === view.firstElementChild) view.close();
  });
  view.addEventListener('keydown', (e) => { const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (n) { e.preventDefault(); turn(n); } });
  view.addEventListener('close', () => { at = null; });
  big.addEventListener('load', () => view.classList.toggle('is-wide', big.naturalWidth > big.naturalHeight));
  flushShots();

  // ---- the clock, and the size of the page ----
  let midnight = 0;
  function tick() {
    clearTimeout(midnight); const now = store.now(), next = new Date(now); next.setHours(24, 0, 1, 0);
    midnight = setTimeout(tick, next - now); log.tick();
  }
  const back = () => { if (!document.hidden) tick(); };
  document.addEventListener('visibilitychange', back); tick();
  const watch = new ResizeObserver(paintSoon); watch.observe(clothEl);

  return {
    update() {},
    shown: tick,
    arrow(dir) { log.shiftMonth(dir); return true; },   // always claimed: ← never leaves the page
    unmount() {
      gone = true; off(); log.dispose(); quilt?.dispose(); watch.disconnect(); clearTimeout(midnight); clearTimeout(queued);
      document.removeEventListener('visibilitychange', back); document.removeEventListener('paste', paste);
      for (const { url } of urls.values()) URL.revokeObjectURL(url); el.innerHTML = '';
    },
  };
}

export default { id: 'fitness', subs: [], label: 'Fitness', mount };
