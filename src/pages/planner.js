// Planner page module. Owned by the planner desk.
// today = notes pad → sticky notes · calendar = vertical week (movable blocks, blocked time, fixed deadlines) or the month
// · schedule = today's timeline + the to-do tray · scratchpad = an Apple Notes-style scratchpad (not planner data).
// Reads/writes the shared store only. No network, no own rAF loop. Each sub-view is built once and kept laid out
// (hidden views are invisible + inert, not display:none) so switching is a class flip.
import './planner.css';
import { mountDataPanel } from './planner-data.js';
import { sanitizeHtml } from '../sanitize.js';
import { occursOn } from '../occurs.js';
import { plannedAhead, wasPlanned, leftOpen, blockToShow, missedOn } from '../plan.js';
import { allTodos, dueOf } from '../todos.js';
import { detailsOf } from '../calendars/details.js';
import { safeUrl } from '../links-format.js';
import { fold, hits, snippet } from '../find.js';
import { folderTree, parentOf, around, pathOf, canMove, dissolve, targets } from '../folders.js';
import { createBullets, setBullet, isBullet, depthOf } from './scratch-lists.js';

const NOTE_COLORS = ['sage', 'blush', 'lilac', 'butter', 'sky'];   // rose stays drawable (old notes) but is out of the mix: too close to blush
const NOTE_WEIGHT = { sage: 2, blush: 2, lilac: 2 };   // round 17: the soft trio comes up twice as often in the mix
const DAY_START = 7 * 60, DAY_END = 24 * 60, SNAP = 15;
const AUTO_START = 11 * 60;   // plan all / a to-do clicked into the schedule never lands before 11am (Val's day starts then)
const TINT = { lavender: 'lilac', sky: 'sky', mint: 'sage', sage: 'sage', blush: 'blush', rose: 'rose' }; // course tint → palette slot
// categories by keyword (whole words, any case): each has its own note colour and a small word on the post-it.
// First match wins, so "work on pset" is hw, not work, and "study for class" is study.
const CATS = [
  { id: 'hw', color: 'blush', re: /\b(hw\d*|psets?\d*|homework|problem\s*sets?)\b/i },
  { id: 'study', color: 'lilac', re: /\b(study|studying|review|exams?|midterms?|quiz(zes)?)\b/i },
  { id: 'class', color: 'peach', re: /\b(class(es)?|lectures?)\b/i },   // round 18b: peach, its own colour (out of the mix)
  { id: 'move', color: 'sage', re: /\b(gym|skate|skating|workout|run|running|climb|climbing|swim|swimming|yoga)\b/i },
  { id: 'research', color: 'butter', re: /\b(research|papers?)\b/i },   // before work: "research meeting" is research
  { id: 'work', color: 'sky', re: /\b(work|shift|meeting)\b/i },
];
const catOf = (text) => CATS.find((c) => c.re.test(text || '')) || null;
// round 20: priority HIGH / MED / LOW (red, yellow, green; always shown as a word too). `prio` wins; an older task's
// `priority: true` (a "!" in the pad) reads as high. Order everywhere: high, med, unmarked, low.
const PRIOS = ['high', 'med', 'low'];
const PRIO_WORD = { high: 'HIGH', med: 'MED', low: 'LOW' };
const PRIO_SAY = { high: 'high priority', med: 'medium priority', low: 'low priority' };
// a cork note's rows for each priority: high → top row, med → second, low → the lower two
const PRIO_ROWS = { high: [0], med: [1], low: [2, 3] };
// round 23: a pad line can end in its priority: "pset 3 fri - high" (also med / medium / mid, low / lo, none / neutral)
const PRIO_TAG_RE = /(?:^|\s)[-–—]\s*(high|hi|medium|med|mid|low|lo|none|neutral|no priority)(?:\s+prio(?:rity)?)?\s*$/i;
const PRIO_TAG = { high: 'high', hi: 'high', medium: 'med', med: 'med', mid: 'med', low: 'low', lo: 'low', none: 'none', neutral: 'none', 'no priority': 'none' };
const prioOf = (t) => (t?.prio !== undefined ? t.prio || null : t?.priority ? 'high' : null);
const prioRank = (t) => ({ high: 0, med: 1, low: 3 }[prioOf(t)] ?? 2);
const BACK = 366;   // round 43: how many days the schedule looks back
const AUTO_GAP = 20;   // auto-scheduling leaves a 20-minute break between the blocks it places
// round 20: the pad's life heading — "life", "life:" or "# life" (any case); the pad always has one, large and bold
const LIFE_RE = /^life$/i;
const isLifeHead = (tx) => /^(#+\s*)?life\s*:?$/i.test(String(tx).trim());
const SUBS = ['scratchpad', 'today', 'schedule', 'calendar'];   // tab order (main.js NAV matches; ← → step through)
// round 26: things Enter already presses (Enter-to-expand only fires when focus is on none of these)
const PRESSABLE = 'a[href], button, input, textarea, select, summary, iframe, label, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="link"], [role="tab"], [role="option"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="slider"], [role="textbox"], [role="gridcell"], [tabindex]:not([tabindex="-1"])';
const pressable = (t) => !!t?.closest?.(PRESSABLE) || !!t?.isContentEditable;

// ---------- tiny helpers ----------
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const hash = (s) => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) | 0; return Math.abs(x); };
const tilt = (id) => ((hash(id) % 70) / 10 - 3.5).toFixed(1); // -3.5..3.5 deg, stable per note
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const dateKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const pad2 = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;   // 'YYYY-MM-DD', same as store.dayKey / block.day
const keyDate = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = keyDate(k); d.setDate(d.getDate() + n); return dayKey(d); };
const sundayOf = (k) => addDays(k, -keyDate(k).getDay());   // round 45: the calendar's week runs Sunday to Saturday
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYNAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1200 }) : setTimeout(fn, 200));

function fmtClock(min) {
  const hh = Math.floor(min / 60) % 24, mm = min % 60, ap = hh < 12 ? 'am' : 'pm', h12 = hh % 12 || 12;
  return mm ? `${h12}:${String(mm).padStart(2, '0')}${ap}` : `${h12}${ap}`;
}
// '9–10:30am', '11:30am–1pm'
function fmtRange(s, e) { const ap = (m) => (Math.floor(m / 60) % 24 < 12 ? 'am' : 'pm'); const a = fmtClock(s); return `${ap(s) === ap(e) ? a.replace(/am|pm/, '') : a}–${fmtClock(e)}`; }
const dayShort = (k) => { const d = keyDate(k); return `${DOW[d.getDay()]} ${MON[d.getMonth()]} ${d.getDate()}`; };
const dayLong = (k) => { const d = keyDate(k); return `${DAYNAME[d.getDay()]} ${MON[d.getMonth()]} ${d.getDate()}`; };
function fmtDue(d) { return d.getHours() === 23 && d.getMinutes() === 59 ? 'end of day' : fmtClock(d.getHours() * 60 + d.getMinutes()); }
function fmtDur(min) { const hh = Math.floor(min / 60), mm = min % 60; return hh ? (mm ? `${hh}h ${mm}m` : `${hh}h`) : `${mm}m`; }

function countdown(due, now) {
  if (due < now) return { text: 'past due', level: 'past' };
  const days = Math.round((dayStart(due) - dayStart(now)) / 864e5);
  const t = fmtDue(due);
  if (days === 0) return { text: t === 'end of day' ? 'today' : `today ${t}`, level: 'now' };
  if (days === 1) return { text: t === 'end of day' ? 'tomorrow' : `tomorrow ${t}`, level: 'soon' };
  if (days < 7) return { text: `${DOW[due.getDay()]} · ${days}d`, level: 'soon' };
  if (days < 14) return { text: `${days}d`, level: 'week' };
  return { text: `${Math.round(days / 7)}w`, level: 'later' };
}

// plain text of a scratch note (first line = title) — also the export path (one .txt / .md per note)
function noteText(html) {
  const d = document.createElement('div'); d.innerHTML = sanitizeHtml(html);
  for (const ck of d.querySelectorAll('.sp-ck')) ck.prepend(ck.dataset.done ? '- [x] ' : '- [ ] ');
  for (const li of d.querySelectorAll('.sp-li')) li.prepend(`${'\u00a0\u00a0'.repeat(depthOf(li))}- `);
  return (d.innerText ?? d.textContent).replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
const linesOf = (html) => { const d = document.createElement('div'); d.innerHTML = sanitizeHtml(html); return [...d.childNodes].map((n) => n.textContent.replace(/\u00a0/g, ' ').trim()).filter(Boolean); };

// ---------- module ----------
export default {
  id: 'planner',
  subs: SUBS,
  label: 'Planner',
  subLabels: { today: 'To-dos', calendar: 'Calendar', schedule: 'Schedule', scratchpad: 'Scratchpad' },

  mount(el, ctx) {
    const { store } = ctx;
    const S = store.state;
    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reduced = () => !!ctx.reducedMotion || mqReduce.matches;
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    const cleanups = [];
    const listen = (target, evt, fn, opts) => { target.addEventListener(evt, fn, opts); cleanups.push(() => target.removeEventListener(evt, fn, opts)); };
    const go = (station, sub) => (ctx.go ? ctx.go(station, sub) : api.update(sub));

    // "now": the store's shared clock (real time, pinned to the sample day) — same rule hub + ice use
    const now = () => {
      if (store.now) return store.now();
      const real = new Date(), base = new Date(S.today);
      if (Math.abs(dayStart(real) - dayStart(base)) <= 864e5 * 2) return real;
      base.setHours(real.getHours(), real.getMinutes(), real.getSeconds());
      return base;
    };
    const nowMin = () => { const t = now(); return t.getHours() * 60 + t.getMinutes(); };
    const course = (cid) => S.courses.find((c) => c.id === cid);
    const tintOf = (cid) => (cid ? TINT[course(cid)?.tint] || 'butter' : 'rose');
    const shortTitle = (dl) => dl.title.includes('·') ? dl.title.split('·').pop().trim() : dl.title;
    const taskOf = (tid) => S.tasks.find((t) => t.id === tid);

    const root = h('div', { class: 'pl', 'data-sub': ctx.sub || 'today' });
    const eyebrow = h('div', { class: 'pl-eyebrow' });   // holds the sync chip (no "val's planner" label any more)
    root.append(eyebrow);
    const live = h('p', { class: 'pl-sr', 'aria-live': 'polite' });
    root.append(live);
    el.append(root);
    let liveTimer = 0;
    const announce = (msg) => { clearTimeout(liveTimer); live.textContent = ''; liveTimer = setTimeout(() => { live.textContent = msg; }, 40); };
    cleanups.push(() => clearTimeout(liveTimer));
    cleanups.push(mountDataPanel(eyebrow, { store, announce }));   // sync status, sign-in, export / import

    // the expand control every view carries (full screen: see the dialog at the bottom)
    const fullBtn = () => h('button', { class: 'pl-btn pl-icon pl-full-btn', type: 'button', 'aria-label': 'Full screen', 'aria-keyshortcuts': 'E Enter', title: 'Full screen (e or enter)', onclick: (e) => toggleFull(e.currentTarget) },
      h('span', { class: 'pl-full-ico', 'aria-hidden': 'true' }));
    const viewHead = (title, ...tools) => h('header', { class: 'pl-head' },
      h('h2', { class: 'pl-title', text: title, tabindex: '-1' }), h('div', { class: 'pl-tools' }, ...tools, fullBtn()));


    function buildToday() {
      // round 19: life to-dos (board: 'life') hang on the pegboard beside the cork; school notes stay on the cork
      const isLife = (t) => t.board === 'life';
      const boardOfTask = (t) => (isLife(t) ? 'life' : null);
      const corkTasks = () => S.tasks.filter((t) => !isLife(t));
      const count = h('span', { class: 'pl-count', 'aria-live': 'polite' });
      const addBtn = h('button', { class: 'pl-btn pl-btn-gold', type: 'button', text: '+ note', onclick: () => addDraft(freeSpot()) });
      const nextChip = h('button', { class: 'pl-chip-link', type: 'button', onclick: () => go('planner', 'calendar') });
      const help = h('p', { class: 'pl-sr', id: 'pl-note-help', text: 'Enter to edit, Space to check off, Delete to crumple, arrow keys to move. 1, 2 or 3 for high, medium or low priority, 0 for none, P to pick, A to archive.' });
      const jarBalls = h('div', { class: 'pl-jar-balls' });
      const jar = h('div', { class: 'pl-jar', 'aria-hidden': 'true' }, h('div', { class: 'pl-jar-lid' }), h('div', { class: 'pl-jar-glass' }, jarBalls), h('span', { class: 'pl-jar-label', text: 'crumpled' }));
      const empty = h('p', { class: 'pl-board-empty', text: 'no notes' });
      const board = h('div', { class: 'pl-board', role: 'list', 'aria-label': 'Sticky notes for today' }, empty, jar);
      const toast = h('div', { class: 'pl-toast', role: 'status', 'aria-live': 'polite' });

      // the pegboard: a walnut board of hanging tags (life to-dos that stay until done, whatever the day)
      const pegHelp = h('p', { class: 'pl-sr', id: 'pl-tag-help', text: 'Enter to edit, Space to check off, Delete to take down, up and down arrows to move between tags. 1, 2 or 3 for high, medium or low priority, 0 for none, P to pick, A to archive.' });
      const pegAdd = h('button', { class: 'pl-peg-add', type: 'button', 'aria-label': 'Add a life to-do', title: 'Add a life to-do', onclick: () => addLife() }, h('span', { 'aria-hidden': 'true', text: '+' }));
      const pegList = h('ul', { class: 'pl-peg-list', 'aria-label': 'Life to-dos' });
      const peg = h('section', { class: 'pl-peg', 'aria-labelledby': 'pl-peg-t' },
        h('div', { class: 'pl-peg-head' }, h('h3', { class: 'pl-peg-t', id: 'pl-peg-t', text: 'life' }), pegAdd), pegHelp, pegList);

      // round 22: the desk drawers (archived tasks): school notes and life to-dos, under the desk
      const DRAWER_ICO = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M3.5 7.5h13v8.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1zM2.5 4.5a1 1 0 0 1 1-1h13a1 1 0 0 1 1 1v3h-15zM8 11h4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      const LIFT_ICO = '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M10 15V5M5.5 9.5 10 5l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      const drawers = {};
      for (const kind of ['school', 'life']) {
        const countEl = h('span', { class: 'pl-drawer-n' });
        const list = h('ul', { class: 'pl-drawer-list', 'aria-label': `Archived ${kind === 'life' ? 'life to-dos' : 'school notes'}` });
        const tray = h('div', { class: 'pl-drawer-tray', id: `pl-drawer-${kind}`, hidden: '' }, list);
        const front = h('button', { class: 'pl-drawer-front', type: 'button', 'aria-expanded': 'false', 'aria-controls': `pl-drawer-${kind}` },
          h('span', { class: 'pl-drawer-pull', 'aria-hidden': 'true' }),
          h('span', { class: 'pl-drawer-card' }, h('span', { class: 'pl-drawer-name', text: kind }), countEl));
        const el = h('div', { class: 'pl-drawer', 'data-kind': kind }, tray, front);
        front.addEventListener('click', () => toggleDrawer(kind));
        el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawers[kind].open) { e.preventDefault(); e.stopPropagation(); toggleDrawer(kind, false); front.focus({ preventScroll: true }); } });
        el.addEventListener('focusout', (e) => { if (drawers[kind].open && e.relatedTarget && !el.contains(e.relatedTarget)) toggleDrawer(kind, false); });
        drawers[kind] = { el, front, tray, list, countEl, open: false, cards: new Map() };
      }
      const drawerHelp = h('p', { class: 'pl-sr', id: 'pl-drawer-help', text: 'Enter or U to put it back, arrow keys to move between cards, Escape to close the drawer.' });
      const drawersEl = h('div', { class: 'pl-drawers' }, drawers.school.el, drawers.life.el, drawerHelp);

      const pad = notesPad();
      // round 47: the tab holds two views: today (the desk) and all to-dos (one list of everything)
      const desk = h('div', { class: 'pl-today-cols' }, pad.el, h('div', { class: 'pl-board-wrap' }, help, board), peg, drawersEl);
      const all = allList();
      const segBtns = ['today', 'all to-dos'].map((v) => h('button', { class: 'pl-seg-btn', type: 'button', 'data-v': v, 'aria-pressed': String(v === 'today'), text: v, onclick: () => setAll(v !== 'today') }));
      function setAll(on) {
        if (on === all.on) return;
        if (editing) finishEdit(true);
        all.finish(); closePrio(false);
        all.on = on; desk.hidden = on; all.el.hidden = !on; addBtn.hidden = on;
        segBtns.forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.v !== 'today') === on)));
        if (on) all.fresh();
      }
      const sec = h('section', { class: 'pl-view pl-today', 'data-sub': 'today', 'aria-label': 'To-dos' },
        viewHead('to-dos', nextChip, h('div', { class: 'pl-seg', role: 'group', 'aria-label': 'Show' }, segBtns), count, addBtn),
        desk, all.el, toast);

      // ---------- notes pad: type like Apple Notes; task lines become post-its in the background ----------
      // Lines are <div class="pl-ln" data-lid> in one contenteditable page. The lid is the stable line↔post-it link
      // (meta.task). Sync runs ~1 s after typing pauses, when the caret leaves a line, and on blur — never on the line
      // being typed — and only touches line attributes (dot, check state), so the caret never moves.
      function notesPad() {
        // lid → { task, sig, off, tt }. sig = the line's parse at the last sync (diffed, so only fields the line changes are
        // patched — a colour picked on the board stays); off = text at which a crumpled/undone note stays off the board;
        // tt = the post-it's text at the last sync (a board edit differs from it and is written back into the line).
        const meta = new Map();
        const metaOf = (lid) => { let m = meta.get(lid); if (!m) meta.set(lid, m = { task: null, sig: undefined, off: null, tt: undefined }); return m; };
        let lseq = 0, syncT = 0, saveT = 0, statusT = 0, lastLid = null, pointerFocus = false, lastRec = null;
        const newLid = () => `l${Date.now().toString(36)}${(++lseq).toString(36)}`;
        const page = h('div', { class: 'pl-pad-page', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Notes',
          'aria-describedby': 'pl-pad-help', spellcheck: 'true', tabindex: '0' });
        const statusEl = h('span', { class: 'pl-pad-status-t' });
        const undoBtn = h('button', { class: 'pl-pad-undo', type: 'button', text: 'undo', hidden: true, onclick: undoSync });
        const status = h('p', { class: 'pl-pad-status', hidden: true }, statusEl, undoBtn);
        const el = h('section', { class: 'pl-pad', 'aria-label': 'Notes' },
          h('p', { class: 'pl-sr', id: 'pl-pad-help', text: 'First line is the title. Other lines become sticky notes when you pause. Dash or star and a space starts a bullet, square brackets start a checkbox, Command or Control Shift L turns a line into a checklist item or back, Command or Control Enter ticks it. Tab indents. A line starting with # or ending with a colon is a heading. End a line with dash high, dash medium, dash low or dash none to set its priority. Escape leaves the notes.' }),
          page, status);

        const lineText = (d) => d.textContent.replace(/\u00a0/g, ' ');
        const setText = (d, t) => { d.textContent = t; if (!t) d.append(document.createElement('br')); };
        function mkLine(l = {}) {
          const d = document.createElement('div');
          d.className = 'pl-ln'; d.dataset.lid = l.id || newLid(); d.dataset.kind = l.kind || 'text';
          if (l.done) d.dataset.done = '1';
          if (l.indent) d.dataset.indent = String(l.indent);
          setText(d, l.text || '');
          return d;
        }
        const linkMeta = (l) => Object.assign(metaOf(l.id), { task: l.task || null, sig: l.sig, off: l.off ?? null, tt: l.tt });
        for (const l of S.pad?.lines || []) { page.append(mkLine(l)); linkMeta(l); }
        // round 20: every pad has a life heading (a new pad: title, a blank line for today's list, then life)
        function ensureHeads() {
          if (!page.firstChild) page.append(mkLine({ kind: 'title' }));
          if ([...page.children].slice(1).some((d) => isLifeHead(lineText(d)))) return;
          const add = (l) => { const d = mkLine(l); d.dataset.auto = '1'; page.append(d); };   // not an edit until something is written
          if (page.children.length === 1 || lineText(page.lastElementChild).trim()) add();
          add({ text: 'life' });
        }
        ensureHeads();

        // ---- caret ----
        function caret() {
          const sel = getSelection(); if (!sel.rangeCount) return null;
          const node = sel.focusNode, off = sel.focusOffset;
          if (!node || !page.contains(node)) return null;
          if (node === page) { const n = page.children.length, line = page.children[Math.min(off, n - 1)]; return line ? { line, off: off >= n ? lineText(line).length : 0 } : null; }
          const line = (node.nodeType === 1 ? node : node.parentNode).closest('.pl-ln');
          if (!line || line.parentNode !== page) return null;
          const r = document.createRange(); r.selectNodeContents(line); r.setEnd(node, off);
          return { line, off: r.toString().length };
        }
        function setCaret(line, off) {
          const sel = getSelection(), r = document.createRange();
          const w = document.createTreeWalker(line, NodeFilter.SHOW_TEXT); let n, left = off, placed = false;
          while ((n = w.nextNode())) { if (left <= n.length) { r.setStart(n, left); placed = true; break; } left -= n.length; }
          if (!placed) r.setStart(line, line.firstChild?.nodeType === 3 ? line.childNodes.length : 0);
          r.collapse(true); sel.removeAllRanges(); sel.addRange(r);
        }
        // where typing lands when the pad is opened from code / Tab: the end of today's list, just above the life heading
        function endLine() {
          const ls = [...page.children], i = ls.findIndex((d, k) => k > 0 && isLifeHead(lineText(d)));
          if (i === 1) { const blank = mkLine(); page.insertBefore(blank, ls[1]); return blank; }   // no line above life yet: make one
          return i > 1 ? ls[i - 1] : page.lastElementChild;
        }
        function focusEnd() {
          if (!finePointer || !page.isConnected || !page.getClientRects().length) return;
          page.focus({ preventScroll: true });
          const last = endLine(); if (last) setCaret(last, lineText(last).length);
        }
        page.addEventListener('pointerdown', () => { pointerFocus = true; }, true);
        page.addEventListener('focus', () => {   // focused from code / Tab (not a click): caret at the end, like reopening a note
          if (!pointerFocus) requestAnimationFrame(() => { const c = caret(); if (!c || (c.line === page.firstElementChild && c.off === 0)) { const last = endLine(); setCaret(last, lineText(last).length); } });
          pointerFocus = false;
        });

        // ---- keep the page a flat list of plain-text lines ----
        function normalize() {
          const c = caret(), sel = getSelection();
          const topText = sel.focusNode && sel.focusNode.parentNode === page && sel.focusNode.nodeType === 3 ? { node: sel.focusNode, off: sel.focusOffset } : null;
          let cLine = c?.line || null, cOff = c?.off ?? 0, changed = false;
          for (const n of [...page.childNodes]) {
            if (n.nodeType === 1 && n.tagName === 'DIV' && n.classList.contains('pl-ln')) {
              if (n.querySelector('div, p, li')) {                     // nested blocks (rare: browser split / drop)
                const parts = (n.innerText || n.textContent).split('\n'); setText(n, parts[0] || '');
                let after = n; for (const t of parts.slice(1)) { const d = mkLine({ text: t }); after.after(d); after = d; }
                changed = true;
              } else if ([...n.childNodes].some((k) => k.nodeType === 1 && k.tagName !== 'BR')) { const t = lineText(n); setText(n, t); changed = true; }
              else if (n.textContent && n.querySelector('br')) n.querySelectorAll('br').forEach((b) => b.remove());
              else if (!n.textContent && !n.firstChild) n.append(document.createElement('br'));
              continue;
            }
            if (n.nodeType === 3 && !n.textContent) { n.remove(); continue; }
            const d = mkLine({ text: n.nodeType === 1 && n.tagName === 'BR' ? '' : n.textContent.replace(/\u00a0/g, ' ') });
            n.replaceWith(d); changed = true;
            if (topText && topText.node === n) { cLine = d; cOff = topText.off; }
          }
          if (!page.firstChild) { page.append(mkLine({ kind: 'title' })); changed = true; }
          const seen = new Set();
          [...page.children].forEach((d, i) => {
            if (!d.dataset.lid || seen.has(d.dataset.lid)) { d.dataset.lid = newLid(); delete d.dataset.done; }
            seen.add(d.dataset.lid);
            if (i === 0) { d.dataset.kind = 'title'; delete d.dataset.indent; }
            else if (d.dataset.kind === 'title' || !d.dataset.kind) d.dataset.kind = 'text';
            if (i > 0) {   // typed markers become formatting: "- " "* " "• " bullet, "[ ] " "[x] " checkbox
              const t = lineText(d), mc = /^\s*\[( |x|X)?\]\s/.exec(t), mb = mc ? null : /^\s*[-*•]\s/.exec(t), m = mc || mb;
              if (m) {
                d.dataset.kind = mc ? 'check' : 'bullet';
                if (mc && /x/i.test(mc[1] || '')) d.dataset.done = '1'; else delete d.dataset.done;
                setText(d, t.slice(m[0].length));
                if (d === cLine) cOff = Math.max(0, cOff - m[0].length);
                changed = true;
              }
            }
            decorate(d, i);
          });
          if (changed && cLine?.isConnected) setCaret(cLine, cOff);
        }
        function decorate(d, i = [...page.children].indexOf(d)) {
          const m = meta.get(d.dataset.lid), t = m?.task ? taskOf(m.task) : null, txt = lineText(d).trim();
          d.classList.toggle('is-heading', i > 0 && d.dataset.kind === 'text' && (/^#|:$/.test(txt) || LIFE_RE.test(txt)));
          d.classList.toggle('is-life', i > 0 && d.dataset.kind === 'text' && isLifeHead(txt));   // round 20: large and bold
          d.classList.toggle('is-empty', !txt);
          d.classList.toggle('is-on', !!t);
          if (t) d.style.setProperty('--dot', `var(--note-${t.color})`); else d.style.removeProperty('--dot');
          if (i === 0) d.dataset.ph = 'Title'; else delete d.dataset.ph;
        }
        const decorateAll = () => [...page.children].forEach((d, i) => decorate(d, i));

        // ---- editing ----
        function splitAtCaret() {
          if (!getSelection().isCollapsed) document.execCommand('delete');
          const c = caret(); if (!c) return;
          const { line, off } = c, t = lineText(line), kind = line.dataset.kind, listy = kind === 'bullet' || kind === 'check';
          const indent = line.dataset.indent ? +line.dataset.indent : 0;
          if (listy && !t.trim()) {   // Enter on an empty item ends the list (outdent first, like Notes)
            if (indent) { if (indent > 1) line.dataset.indent = String(indent - 1); else delete line.dataset.indent; }
            else { line.dataset.kind = 'text'; delete line.dataset.done; }
          } else if (kind === 'title' && off === 0 && t) { const d = mkLine({}); line.after(d); setCaret(d, 0); }
          else if (off === 0 && t) { line.before(mkLine({ kind: listy ? kind : 'text', indent })); setCaret(line, 0); }   // the line (and its post-it) moves down intact
          else { setText(line, t.slice(0, off)); const d = mkLine({ kind: listy ? kind : 'text', text: t.slice(off), indent }); line.after(d); setCaret(d, 0); }
          afterEdit();
        }
        // ⌘⇧L: checklist on/off for the line (like Notes); a tick is the circle, or ⌘↩
        function toggleCheck(d, tick = false) {
          const i = [...page.children].indexOf(d); if (i <= 0) return;
          if (tick) { if (d.dataset.kind !== 'check') d.dataset.kind = 'check'; if (d.dataset.done) delete d.dataset.done; else d.dataset.done = '1'; }
          else if (d.dataset.kind !== 'check') { d.dataset.kind = 'check'; delete d.dataset.done; }
          else { d.dataset.kind = 'text'; delete d.dataset.done; }
          decorate(d, i); saveSoon(); sync(false);
        }
        function afterEdit() { normalize(); saveSoon(); scheduleSync(); }
        page.addEventListener('beforeinput', (e) => {
          if (/^format/.test(e.inputType)) e.preventDefault();                      // plain text pad: no bold/italic
          else if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') { e.preventDefault(); splitAtCaret(); }
        });
        page.addEventListener('input', afterEdit);
        page.addEventListener('keydown', (e) => {
          if (e.isComposing) return;
          const mod = e.metaKey || e.ctrlKey;
          if (mod && e.shiftKey && (e.key === 'l' || e.key === 'L')) { e.preventDefault(); const c = caret(); if (c) toggleCheck(c.line); return; }
          if (mod && e.key === 'Enter') { e.preventDefault(); const c = caret(); if (c) toggleCheck(c.line, true); return; }
          if (e.key === 'Enter' && !mod) { e.preventDefault(); splitAtCaret(); return; }
          if (e.key === 'Tab' && !mod && !e.altKey) {
            const c = caret(); if (!c || c.line === page.firstElementChild) return;
            e.preventDefault();
            const lv = clamp((+c.line.dataset.indent || 0) + (e.shiftKey ? -1 : 1), 0, 4);
            if (lv) c.line.dataset.indent = String(lv); else delete c.line.dataset.indent;
            saveSoon(); return;
          }
          if (e.key === 'Backspace' && !mod) {   // at the start of a list item: drop the bullet/box first
            const c = caret();
            if (c && getSelection().isCollapsed && c.off === 0 && (c.line.dataset.kind === 'bullet' || c.line.dataset.kind === 'check')) {
              e.preventDefault(); c.line.dataset.kind = 'text'; delete c.line.dataset.done; afterEdit();
            }
          }
        });
        page.addEventListener('paste', (e) => {
          e.preventDefault();
          const text = (e.clipboardData?.getData('text/plain') || '').replace(/\r/g, '');
          if (!text) return;
          const parts = text.split('\n');
          if (parts.length === 1) { document.execCommand('insertText', false, text); return; }
          if (!getSelection().isCollapsed) document.execCommand('delete');
          const c = caret(); if (!c) return;
          const t = lineText(c.line), after = t.slice(c.off);
          setText(c.line, t.slice(0, c.off) + parts[0]);
          let last = c.line;
          parts.slice(1).forEach((p, i) => { const d = mkLine({ text: i === parts.length - 2 ? p + after : p }); last.after(d); last = d; });
          setCaret(last, lineText(last).length - after.length);
          afterEdit();
        });
        // the round check circle (in the line's left gutter) toggles, like Notes
        page.addEventListener('pointerdown', (e) => {
          const d = e.target.closest?.('.pl-ln'); if (!d || d.dataset.kind !== 'check') return;
          const x = e.clientX - d.getBoundingClientRect().left, ind = (+d.dataset.indent || 0) * 22;
          if (x > ind + 8 && x < ind + 42) { e.preventDefault(); toggleCheck(d, true); }
        });
        listen(document, 'selectionchange', () => {
          if (document.activeElement !== page) return;
          const lid = caret()?.line.dataset.lid || null;
          if (lid !== lastLid) { lastLid = lid; scheduleSync(); }
        });
        page.addEventListener('focusout', () => { lastLid = null; sync(true); });

        // ---- persist (every keystroke, debounced) ----
        const serialize = () => [...page.children].map((d) => {
          const m = metaOf(d.dataset.lid);
          return { id: d.dataset.lid, kind: d.dataset.kind, text: lineText(d), done: !!d.dataset.done, indent: +d.dataset.indent || 0, task: m.task, sig: m.sig, off: m.off, tt: m.tt };
        });
        const asSaved = (l) => JSON.stringify([l.id, l.kind, l.text, !!l.done, +l.indent || 0, l.task || null, l.sig ?? null, l.off ?? null, l.tt ?? null]);
        const written = (l) => JSON.stringify([l.kind, l.text, !!l.done, +l.indent || 0]);   // what Val sees of a line
        let base = new Map((S.pad?.lines || []).map((l) => [l.id, written(l)]));   // each line as this page last read or saved it
        let selfWrite = false, composing = false, redrawDue = false;
        const saveNow = () => {
          clearTimeout(saveT); saveT = 0;
          if (redrawDue) { if (composing) { saveSoon(); return; } redraw(true); clearTimeout(saveT); saveT = 0; }
          const lines = serialize(), was = S.pad?.lines || [];
          const own = lines.filter((l, i) => { const d = page.children[i]; return !(d.dataset.auto && l.kind === 'text' && !l.indent && ['', 'life'].includes(l.text)); });
          if (own.length === was.length && own.every((l, i) => asSaved(l) === asSaved(was[i]))) return;   // nothing new: not an edit
          for (const d of page.children) delete d.dataset.auto;
          base = new Map(lines.map((l) => [l.id, written(l)]));
          selfWrite = true; try { store.actions.setPad?.(lines); } finally { selfWrite = false; }
        };
        const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(saveNow, 150); };
        // The pad changed somewhere else (sync, another tab, an import): show it, or the next save here would put the old page back.
        // Lines edited here in the last moment (not saved yet) stay as they are; every other line is taken from the store.
        function redraw(unsaved = !!saveT) {
          redrawDue = false;
          if (S.pad?.lines.length === 1 && S.pad.lines[0].id === 'p0') { unsaved = false; clearTimeout(saveT); saveT = 0; }   // the planner was emptied: nothing carries over
          const c = document.activeElement === page ? caret() : null, at = c ? [...page.children].indexOf(c.line) : -1;
          const theirs = S.pad?.lines || [], known = new Set(theirs.map((l) => l.id)), life = theirs.some((l) => isLifeHead(l.text));
          const here = new Map([...page.children].map((d) => [d.dataset.lid, d])), now_ = unsaved ? new Map(serialize().map((l) => [l.id, l])) : new Map();
          const edited = (id) => now_.has(id) && base.get(id) !== written(now_.get(id));
          const next = [];
          for (const l of theirs) {
            let d = here.get(l.id);
            if (d && edited(l.id)) { next.push(d); continue; }
            if (unsaved && !d && base.get(l.id) === written(l)) continue;   // deleted here a moment ago
            if (!d) d = mkLine(l);
            else {
              if (lineText(d) !== (l.text || '')) setText(d, l.text || '');
              d.dataset.kind = l.kind || 'text';
              if (l.done) d.dataset.done = '1'; else delete d.dataset.done;
              if (l.indent) d.dataset.indent = String(l.indent); else delete d.dataset.indent;
            }
            linkMeta(l); next.push(d);
          }
          for (const [id, d] of here) {   // lines the store doesn't have
            const tx = lineText(d).trim();
            if (known.has(id) || !edited(id) || (!tx && d !== c?.line) || (life && isLifeHead(tx))) { if (!known.has(id)) { d.remove(); meta.delete(id); } continue; }
            let p = d.previousElementSibling; while (p && !next.includes(p)) p = p.previousElementSibling;   // typed here just now: it keeps its place
            next.splice(p ? next.indexOf(p) + 1 : Math.min(1, next.length), 0, d);
          }
          for (const d of [...page.children]) if (!next.includes(d)) d.remove();
          next.forEach((d, i) => { if (page.children[i] !== d) page.insertBefore(d, page.children[i] || null); });
          ensureHeads();
          base = new Map(theirs.map((l) => [l.id, written(l)]));
          if (c) {
            const line = c.line.isConnected ? c.line : page.children[Math.min(at, page.children.length - 1)], off = c.line.isConnected ? Math.min(c.off, lineText(line).length) : lineText(line).length, k = caret();
            if (k?.line !== line || k.off !== off) setCaret(line, off);
          }
          decorateAll();
          if (unsaved) saveSoon();
        }
        page.addEventListener('compositionstart', () => { composing = true; });
        page.addEventListener('compositionend', () => { composing = false; if (redrawDue) redraw(true); });
        cleanups.push(store.on('pad', () => { if (selfWrite) return; if (composing) redrawDue = true; else redraw(); }));

        // ---- parse a line into a post-it ----
        const COURSE_RES = S.courses.map((c) => [c.id, new RegExp(`\\b${c.code.replace(/\s+/g, '\\s*-?\\s*')}\\b`, 'i')]);
        const WD = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6, sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, weds: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 };
        const LONG = new Set(['today', 'tonight', 'tomorrow', 'tmrw', 'tmr', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']);
        const DUE_RE = new RegExp(`(?:\\b(by|due|on|before)\\s+)?\\b(today|tonight|tomorrow|tmrw|tmr|${Object.keys(WD).sort((a, b) => b.length - a.length).join('|')}|\\d{1,2}/\\d{1,2})\\b`, 'gi');
        function dueOf(w) {
          const base = dayStart(now()), at = (n) => { const d = new Date(base); d.setDate(d.getDate() + n); d.setHours(23, 59, 0, 0); return d.toISOString(); };
          if (w === 'today') return { label: 'today', at: at(0) };
          if (w === 'tonight') return { label: 'tonight', at: at(0) };
          if (w === 'tomorrow' || w === 'tmrw' || w === 'tmr') return { label: 'tomorrow', at: at(1) };
          if (w in WD) { const n = (WD[w] - base.getDay() + 7) % 7; return { label: n === 0 ? 'today' : n === 1 ? 'tomorrow' : DOW[WD[w]], at: at(n) }; }
          const md = /^(\d{1,2})\/(\d{1,2})$/.exec(w);
          if (md) {
            const mo = +md[1] - 1, d = +md[2]; if (mo > 11 || d < 1 || d > 31) return null;
            const x = new Date(base.getFullYear(), mo, d, 23, 59); if (x < base - 60 * 864e5) x.setFullYear(x.getFullYear() + 1);
            return { label: `${MON[mo]} ${d}`, at: x.toISOString() };
          }
          return null;
        }
        // round 19: the lines under a "life" heading (# life, life:) go to the pegboard, until the next heading
        const headText = (tx) => (/^#|:$/.test(tx) ? tx.replace(/^#+\s*/, '').replace(/:\s*$/, '').trim().toLowerCase() : LIFE_RE.test(tx) ? 'life' : null);
        function boardOf(d) {
          for (let x = d.previousElementSibling; x && x !== page.firstElementChild; x = x.previousElementSibling) {
            const hd = headText(lineText(x).replace(/\u00a0/g, ' ').trim());
            if (hd != null) return hd === 'life' ? 'life' : null;
          }
          return null;
        }
        const parseOf = (d) => parseLine(lineText(d), boardOf(d));
        function parseLine(raw, board = null) {
          const orig = raw.replace(/\u00a0/g, ' ').trim();
          if (!orig || /^#/.test(orig) || /:$/.test(orig) || LIFE_RE.test(orig)) return null;
          let t = orig, tag = null, due = null;
          const takeTag = () => { const m = t.match(PRIO_TAG_RE); if (m && m.index > 0) { tag = PRIO_TAG[m[1].toLowerCase().replace(/\s+/g, ' ')]; t = t.slice(0, m.index).trim(); } };
          takeTag();   // "… - high" at the end of the line
          if (/(^|\s)!+(?=\s|$)|^!+|!+$/.test(t)) { tag = tag || 'high'; t = t.replace(/(^|\s)!+(?=\s|$)/g, ' ').replace(/^!+|!+$/g, '').trim(); }
          for (const m of t.matchAll(DUE_RE)) {
            const word = m[2].toLowerCase(), end = m.index + m[0].length === t.length;
            if (!(m[1] || LONG.has(word) || word.includes('/') || end)) continue;
            due = dueOf(word); if (!due) continue;
            if (end) { const cut = t.slice(0, m.index).replace(/[\s,–—-]+$/, '').trim(); if (cut) t = cut; }
            break;
          }
          if (!tag) takeTag();   // "… - high fri": the tag before a due day
          t = t.replace(/\s+/g, ' ').trim();
          if (!t || t.length > 120) return null;
          const cid = COURSE_RES.find(([, re]) => re.test(orig))?.[0] || null;
          const cat = catOf(orig);   // category beats class colour; a class colour beats the mixed default
          return { text: t, course: cid, cat: cat?.id || null, color: cat ? cat.color : cid ? TINT[course(cid)?.tint] || 'butter' : 'butter', priority: tag === 'high', tag, due: due?.label || null, dueAt: due?.at || null, board };
        }
        // slot 3 is the line's priority tag ('high'|'med'|'low'|'none'|null; "!" is 'high'). Older sigs hold true/false there.
        const sigOf = (p) => JSON.stringify([p.text, p.color, p.due, p.tag, p.course, p.cat, p.board]);
        const tagPrio = (tag) => (tag && tag !== 'none' ? tag : null);
        const fields = (p) => ({ text: p.text, color: p.color, course: p.course, due: p.due, dueAt: p.dueAt, priority: p.tag === 'high', prio: tagPrio(p.tag) || undefined, board: p.board || undefined });
        // only what the line's tokens changed since the last sync: [text, color, due, tag, course, cat, board]
        function diffPatch(oldSig, p) {
          let o; try { o = JSON.parse(oldSig); } catch { return fields(p); }
          const patch = {};
          if (p.text !== o[0]) patch.text = p.text;
          if (p.course !== o[4]) { patch.course = p.course; patch.color = p.color; }   // a new course code recolours; else the board's colour stays
          // a new category recolours too (an older sig has no slot 5: notes that already name a category take its colour once)
          const oc = o.length > 5 ? o[5] : undefined;
          if (p.cat !== (oc ?? null) && (p.cat || oc)) patch.color = p.cat || p.course ? p.color : nextColor([], null, p.board || null);
          if (p.due !== o[2]) { patch.due = p.due; patch.dueAt = p.dueAt; }
          const oTag = o[3] === true ? 'high' : o[3] || null;
          if (p.tag !== oTag) { patch.prio = tagPrio(p.tag); patch.priority = patch.prio === 'high'; }   // a "!" or "- high" typed, changed or removed
          if ((p.board || null) !== (o[6] ?? null)) patch.board = p.board || undefined;   // moved under / out of the life heading
          return patch;
        }
        const lineOf = (lid) => [...page.children].find((d) => d.dataset.lid === lid) || null;
        // a task that names a line but isn't linked (a crumple undone on the board, or state saved mid-way): link it back,
        // so the next edit of the line updates it instead of making a second post-it
        function relink() {
          let changed = false;
          for (const t of S.tasks) {
            if (!t.line) continue;
            const d = lineOf(t.line); if (!d || d === page.firstElementChild) continue;
            const m = metaOf(t.line);
            if (m.task === t.id) continue;
            if (m.task && taskOf(m.task)) continue;   // the line already has its own post-it
            const p = parseOf(d); if (!p) continue;   // a heading / blank line now: the post-it stays on the board alone
            Object.assign(m, { task: t.id, off: null, sig: sigOf(p), tt: t.text });
            changed = true;
          }
          return changed;
        }
        // can a restored post-it take its line back? (the line still exists and has no other post-it)
        const lineFree = (lid, tid) => { if (!lid) return false; const d = lineOf(lid); if (!d || d === page.firstElementChild) return false; if (!parseOf(d)) return false; const m = meta.get(lid); return !m?.task || m.task === tid || !taskOf(m.task); };
        // a post-it edited on the board: write its text back into the line, keeping the line's own tokens (due, !, course)
        function writeBack(d, m, t) {
          const cur = lineText(d).replace(/\s+/g, ' '), old = m.tt || '';
          const i = old ? cur.indexOf(old) : -1;
          const next = i >= 0 ? cur.slice(0, i) + t.text + cur.slice(i + old.length) : t.text;
          setText(d, next);
          const p = parseLine(next, boardOf(d));
          m.sig = p ? sigOf(p) : m.sig; m.tt = t.text; m.off = null;
        }

        // ---- sync: lines → post-its ----
        const scheduleSync = () => { clearTimeout(syncT); syncT = setTimeout(() => sync(false), 1000); };
        function sync(all) {
          clearTimeout(syncT);
          if (!page.isConnected) return;
          const caretLid = !all && document.activeElement === page ? caret()?.line.dataset.lid : null;
          relink();
          const lines = [...page.children], liveIds = new Set(lines.map((d) => d.dataset.lid));
          const add = [], update = [], remove = [], rec = { added: [], updated: [], removed: [], done: [] }, spots = [];
          lines.forEach((d, i) => {
            const lid = d.dataset.lid, m = metaOf(lid), kind = d.dataset.kind, done = !!d.dataset.done;
            let t = m.task ? taskOf(m.task) : null;
            if (m.task && !t) { m.task = null; m.off = lineText(d); }   // its post-it is gone but the line isn't (deleted on another device that still ran the old code): it stays, off the board
            if (t && kind === 'check' && done !== t.done) { update.push({ id: t.id, patch: { done } }); rec.done.push({ id: t.id, lid, was: t.done }); }
            if (lid === caretLid) return;                                // still being typed
            const p = i === 0 ? null : parseOf(d);
            if (!p) { if (t) { remove.push(t.id); rec.removed.push({ ...t }); m.task = null; m.sig = undefined; } return; }
            if (m.off != null) { if (m.off === lineText(d)) return; m.off = null; }
            const sig = sigOf(p);
            if (!t) {
              const spot = freeSpot(spots, PRIO_ROWS[tagPrio(p.tag)]); spots.push(spot);   // a "- high" / "!" note starts in its priority's row
              // no category or class colour: picked once the whole batch (and what it removes) is known, below
              add.push({ ...fields(p), color: p.cat || p.course ? p.color : null, ...spot, line: lid, done: kind === 'check' && done }); m.sig = sig; m.tt = p.text; return;
            }
            if (m.sig === undefined) { m.sig = sig; m.tt = t.text; return; }   // a sample/linked note: adopt as is
            if (sig !== m.sig) {
              const patch = diffPatch(m.sig, p);
              if (patch.prio && !isLife({ ...t, ...patch })) {   // a new priority tag: into that priority's row, as the pills do
                const rows = PRIO_ROWS[patch.prio], row = clamp(Math.round((t.y - .06) / .29), 0, 3);
                if (!rows.includes(row)) Object.assign(patch, freeSpot(spots, rows, t.id));
              }
              if (Object.keys(patch).length) {
                const before = {}; for (const k of Object.keys(patch)) before[k] = t[k];
                update.push({ id: t.id, patch }); rec.updated.push({ id: t.id, before });
                if ('text' in patch) m.tt = patch.text;
              }
              m.sig = sig;
            }
          });
          for (const t of S.tasks) if (t.line && !liveIds.has(t.line) && meta.has(t.line)) { remove.push(t.id); rec.removed.push({ ...t }); }   // its line was deleted on this page (one this page never had may still be on its way from another device)
          if (add.some((a) => !a.color)) {
            const gone = new Set(remove), handed = { life: [], school: [] };
            for (const a of add) if (a.color) handed[a.board === 'life' ? 'life' : 'school'].push(a.color);
            for (const a of add) if (!a.color) { const hb = handed[a.board === 'life' ? 'life' : 'school']; a.color = nextColor(hb, gone, a.board || null); hb.push(a.color); }
          }
          if (!add.length && !update.length && !remove.length) { saveNow(); return; }
          const added = store.actions.applyTaskOps({ add, update, remove });
          for (const t of added) { metaOf(t.line).task = t.id; rec.added.push({ id: t.id, lid: t.line }); if (!reduced()) els.get(t.id)?.classList.add('is-new'); }
          decorateAll(); saveNow();
          const n = { a: rec.added.length, u: rec.updated.length + rec.done.length, r: rec.removed.length };
          const msg = [n.a && `${n.a} added`, n.u && `${n.u} updated`, n.r && `${n.r} removed`].filter(Boolean).join(' · ');
          lastRec = rec; showStatus(msg, true); announce(`Sticky notes: ${msg}`);
        }
        function undoSync() {
          const r = lastRec; if (!r) return; lastRec = null;
          const add = [], update = [], remove = [];
          for (const a of r.added) { remove.push(a.id); const m = metaOf(a.lid), d = page.querySelector(`[data-lid="${a.lid}"]`); m.task = null; m.off = d ? lineText(d) : ''; }
          for (const u of r.updated) update.push({ id: u.id, patch: u.before });
          for (const t of r.removed) add.push({ ...t, line: undefined });   // back on the board, unlinked (its line is gone or no longer a task)
          for (const x of r.done) { update.push({ id: x.id, patch: { done: x.was } }); const d = page.querySelector(`[data-lid="${x.lid}"]`); if (d) { if (x.was) d.dataset.done = '1'; else delete d.dataset.done; } }
          store.actions.applyTaskOps({ add, update, remove });
          decorateAll(); saveNow(); showStatus('undone', false); announce('Sticky notes put back');
        }
        function showStatus(msg, canUndo) {
          statusEl.textContent = msg; undoBtn.hidden = !canUndo; status.hidden = false;
          clearTimeout(statusT); statusT = setTimeout(() => { status.hidden = true; }, 10000);
        }
        // board → pad: a post-it checked or edited on the board shows on its line
        cleanups.push(store.on('tasks', () => {
          let changed = false;
          const typing = document.activeElement === page ? caret()?.line : null;
          for (const d of page.children) {
            const m = meta.get(d.dataset.lid); if (!m?.task) continue;
            const t = taskOf(m.task);
            if (!t) { m.task = null; m.off = lineText(d); changed = true; continue; }
            if (t.done !== !!d.dataset.done && (d.dataset.kind === 'check' || t.done)) { d.dataset.kind = 'check'; if (t.done) d.dataset.done = '1'; else delete d.dataset.done; changed = true; }
            if (m.tt === undefined) { m.tt = t.text; changed = true; }
            else if (t.text !== m.tt && parseOf(d)?.text === t.text) { m.tt = t.text; m.sig = sigOf(parseOf(d)); changed = true; }   // the line already says so (typed in another tab or on another device)
            else if (t.text !== m.tt && d !== typing) { writeBack(d, m, t); changed = true; }   // edited on the board
          }
          if (relink()) changed = true;
          decorateAll();
          if (changed) saveSoon();
        }), () => { clearTimeout(syncT); clearTimeout(statusT); if (saveT) saveNow(); });
        for (const m of meta.values()) if (m.task && m.tt === undefined) m.tt = taskOf(m.task)?.text;
        if (relink()) saveSoon();
        decorateAll();
        // round 22: the desk drawer. Archiving takes the task's line out of the list (its text rides along with the task);
        // unarchiving writes it back (school notes at the end of today's list, life to-dos at the end of the life list)
        // under the same line id, so relink() reattaches the same task instead of the pad making a new one.
        function dropLine(lid) {
          const d = lid && lineOf(lid); if (!d || d === page.firstElementChild) return null;
          const txt = lineText(d); d.remove(); meta.delete(lid); decorateAll(); saveSoon(); return txt;
        }
        // round 42: deleting a post-it deletes the line it came from. takeLine() removes it and returns what putLine() needs to
        // undo that exactly: the same line, in the same place. A line that has since become another post-it's stays.
        function takeLine(t) {
          const lid = t.line || [...meta].find(([, m]) => m.task === t.id)?.[0], d = lid && lineOf(lid);
          if (!d || d === page.firstElementChild || meta.get(lid)?.task !== t.id) return null;
          const ls = [...page.children], i = ls.indexOf(d), rec = { line: serialize()[i], above: ls.slice(0, i).map((x) => x.dataset.lid).reverse() };
          dropLine(lid); return rec;
        }
        function putLine(rec) {
          if (!rec || lineOf(rec.line.id)) return;
          const at = rec.above.map(lineOf).find(Boolean) || page.firstElementChild;   // the nearest line above it that's still there
          at.after(mkLine(rec.line)); linkMeta(rec.line); decorateAll(); saveSoon();
        }
        function restoreLine(t, text) {
          if (lineFree(t.line, t.id)) {   // the line survived (another device's pad kept it): take it back, don't write a twin
            const m = metaOf(t.line), p = parseOf(lineOf(t.line));
            Object.assign(m, { task: t.id, off: null, sig: sigOf(p), tt: t.text });
            decorateAll(); saveSoon(); return;
          }
          const lid = t.line && !lineOf(t.line) ? t.line : newLid();
          const d = mkLine({ text: text || t.text, id: lid }), ls = [...page.children];
          const lifeAt = ls.findIndex((x, k) => k > 0 && isLifeHead(lineText(x)));
          let after;
          if (isLife(t) && lifeAt > 0) {   // the last line of the life list (up to the next heading)
            after = ls[lifeAt]; for (let k = lifeAt + 1; k < ls.length && !headText(lineText(ls[k]).trim()); k++) if (lineText(ls[k]).trim()) after = ls[k];
          } else {   // the last written line of today's list, above the life heading
            after = ls[0]; for (let k = 1; k < (lifeAt > 0 ? lifeAt : ls.length); k++) if (lineText(ls[k]).trim()) after = ls[k];
          }
          after.after(d);
          if (lid !== t.line) store.actions.applyTaskOps({ update: [{ id: t.id, patch: { line: lid } }] });
          relink(); decorateAll(); saveSoon();
        }
        return { el, page, focusEnd, sync, lineFree, dropLine, restoreLine, takeLine, putLine };
      }


      const els = new Map(); // task id → note element
      let editing = null;    // { id|null, el, draft:boolean, prevColor }
      let drag = null;
      let toastTimer = 0;

      const metrics = () => { // inner (padding-box) rect — the space notes are positioned in
        const b = board.getBoundingClientRect(), cs = getComputedStyle(board);
        const r = { left: b.left + board.clientLeft, top: b.top + board.clientTop, width: board.clientWidth, height: board.clientHeight };
        const probe = board.querySelector('.pl-note:not(.is-draft)');   // --nw can be a container-relative length
        return { r, nw: probe?.offsetWidth || parseFloat(cs.getPropertyValue('--nw')) || 168, nh: parseFloat(cs.getPropertyValue('--nh')) || 150 };
      };
      const toXY = (clientX, clientY, offX, offY) => {
        const { r, nw, nh } = metrics();
        return { x: clamp((clientX - offX - r.left) / Math.max(1, r.width - nw), 0, 1), y: clamp((clientY - offY - r.top) / Math.max(1, r.height - nh), 0, 1) };
      };
      const place = (n, x, y) => { n.style.setProperty('--x', x); n.style.setProperty('--y', y); };

      // Notes politely make room: if a note would mostly cover one already placed (narrow phone boards, or a
      // drop onto another note), show it at the nearest free spot. Display only — store coords stay as saved.
      function layout() {
        const { r, nw, nh } = metrics();
        const W = r.width - nw, H = r.height - nh;
        if (W <= 0 || H <= 0) return;
        const list = corkTasks().map((t) => [t, els.get(t.id)]).filter(([t, n]) => n && !(drag && drag.id === t.id) && !(editing && editing.id === t.id))
          .sort((a, b) => prioRank(a[0]) - prioRank(b[0]));   // round 20: higher priority keeps its spot / picks first
        const hOf = (n) => Math.max(nh, n.offsetHeight);
        const placed = []; // [x, y, h]
        let hNow = nh, crowded = false;
        const overlap = (x, y) => placed.reduce((sum, [a, b, hb]) => {
          const ox = Math.max(0, nw - Math.abs(a - x)), oy = Math.max(0, Math.min(y + hNow, b + hb) - Math.max(y, b));
          return sum + (ox * oy > nw * Math.min(hNow, hb) * .04 ? ox * oy : 0);
        }, 0);
        const hits = (x, y) => overlap(x, y) > 0;
        let grid = null;
        const out = [];
        for (const [t, n] of list) {
          let x = t.x * W, y = t.y * H;
          hNow = hOf(n);
          if (hits(x, y)) {
            grid ||= (() => { const g = []; for (let gy = 0; gy <= H; gy += 14) for (let gx = 0; gx <= W; gx += 14) g.push([gx, gy]); return g; })();
            const ox = x, oy = y;
            const near = (p, q) => Math.hypot(p[0] - ox, p[1] - oy) - Math.hypot(q[0] - ox, q[1] - oy);
            const ok = grid.filter(([gx, gy]) => gy <= r.height - hNow);
            // a free spot if there is one; otherwise the spot that overlaps least (and remember the board is crowded)
            let spot = ok.filter(([gx, gy]) => !hits(gx, gy)).sort(near)[0];
            if (!spot) { crowded = true; spot = ok.map((p) => [p, overlap(p[0], p[1])]).sort((a, b) => a[1] - b[1] || near(a[0], b[0]))[0]?.[0]; }
            if (spot) [x, y] = spot;
          }
          placed.push([x, y, hNow]);
          out.push([n, x, y]);
        }
        // Greedy placement can strand notes on a tight board (e.g. a ~750px window: two columns × three rows). If it
        // did, snap to a column/row grid of slots — each note takes the free slot nearest its saved spot.
        if (crowded) {
          const hMax = Math.max(nh, ...list.map(([, n]) => hOf(n)));
          const cols = Math.max(1, Math.floor(r.width / nw)), rows = Math.max(1, Math.floor(r.height / hMax));
          if (list.length <= cols * rows) {
            const slots = [];
            for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) slots.push([cols > 1 ? i * W / (cols - 1) : W / 2, rows > 1 ? j * Math.min(H, r.height - hMax) / (rows - 1) : 0]);
            if (list.length < slots.length) slots.pop();   // keep the bottom-right slot clear for the crumple jar
            out.length = 0;
            for (const [t, n] of list) {
              const tx = t.x * W, ty = t.y * H;
              let bi = 0, bd = Infinity;
              slots.forEach((sl, k) => { const d = Math.hypot(sl[0] - tx, sl[1] - ty); if (d < bd) { bd = d; bi = k; } });
              const [sl] = slots.splice(bi, 1); out.push([n, sl[0], sl[1]]);
            }
          }
        }
        for (const [n, x, y] of out) place(n, x / W, y / H);
      }
      // Re-lay out when the board resizes AND when any note's own height changes (web fonts arriving, text edits):
      // measuring only once at mount let notes grow into each other later. Coalesced to one pass per frame.
      let layoutRaf = 0;
      const relayout = () => { if (!layoutRaf) layoutRaf = requestAnimationFrame(() => { layoutRaf = 0; layout(); }); };
      const ro = 'ResizeObserver' in window ? new ResizeObserver(relayout) : null;
      if (ro) { ro.observe(board); cleanups.push(() => { ro.disconnect(); cancelAnimationFrame(layoutRaf); }); }
      document.fonts?.ready?.then(() => relayout());

      // a new post-it with no class colour: whichever note colour the open board uses least (ties go in palette order),
      // so a batch from the today list comes out mixed rather than all butter. extra: colours handed out in this batch;
      // gone: ids leaving in the same batch (a list re-made at once would otherwise count its own old notes)
      function nextColor(extra = [], gone = null, board = null) {   // board: the cork (null) or the pegboard ('life') — each mixes its own
        const n = Object.fromEntries(NOTE_COLORS.map((c) => [c, 0]));
        for (const t of S.tasks) if (boardOfTask(t) === board && !t.done && t.color in n && !gone?.has(t.id)) n[t.color]++;
        for (const c of extra) if (c in n) n[c]++;
        const score = (c) => (n[c] + 1) / (NOTE_WEIGHT[c] || 1);   // weighted share: a weight-2 colour gets two turns per round
        return NOTE_COLORS.reduce((best, c) => (score(c) < score(best) ? c : best), NOTE_COLORS[0]);
      }
      // extra: spots already handed out in the same batch; rows: which of the 4 rows to use (round 20: priority bands);
      // skip: a note looking for a new spot for itself
      function freeSpot(extra = [], rows = [0, 1, 2, 3], skip = null) {
        let best = { x: .4, y: .06 + rows[0] * .29 }, bestD = -1;
        const taken = [...corkTasks().filter((t) => t.id !== skip), ...extra];
        for (const gy of rows) for (let gx = 0; gx < 5; gx++) {
          if (gx === 4 && gy === 3) continue;   // the crumple jar's corner
          const x = .04 + gx * .23, y = .06 + gy * .29;
          const d = Math.min(9, ...taken.map((t) => Math.hypot((t.x - x) * 1.4, t.y - y)));
          if (d > bestD) { bestD = d; best = { x, y }; }
        }
        return best;
      }

      // ---- priority (round 20): one pill on every post-it and tag. Click it → HIGH · MED · LOW; picking the one already
      // set clears it. Keyboard on a focused note or tag: 1 2 3 set, 0 clears, P opens the pills (arrows, Enter, Esc). ----
      const FLAG = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4.5 14V2.5M4.5 3h6.8l-1.7 2.6 1.7 2.6H4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      let prioOpen = null;   // { wrap, pop, id }
      function prioCtl(id) {
        const btn = h('button', { class: 'pl-prio', type: 'button', tabindex: '-1' });
        const wrap = h('div', { class: 'pl-prio-wrap' }, btn);
        btn.addEventListener('click', (e) => { e.stopPropagation(); openPrio(wrap, id); });
        return wrap;
      }
      function paintPrio(wrap, t) {
        if (!wrap) return;
        const p = prioOf(t), btn = wrap.querySelector('.pl-prio');
        btn.dataset.prio = p || 'none';
        if (p) btn.replaceChildren(h('span', { class: 'pl-prio-dot', 'aria-hidden': 'true' }), PRIO_WORD[p]); else btn.innerHTML = FLAG;
        btn.setAttribute('aria-label', p ? `${PRIO_SAY[p]}, change` : 'Set priority');
        btn.title = p ? PRIO_SAY[p] : 'priority';
      }
      const holderOf = (wrap) => wrap.closest('.pl-note, .pl-tag, .pl-all-row');
      function closePrio(focusBack) {
        const o = prioOpen; if (!o) return; prioOpen = null;
        o.pop.remove(); holderOf(o.wrap)?.classList.remove('is-picking');
        if (focusBack) holderOf(o.wrap)?.focus({ preventScroll: true });
      }
      function openPrio(wrap, id) {
        if (!wrap) return;
        if (prioOpen?.wrap === wrap) { closePrio(true); return; }
        closePrio(false);
        const cur = prioOf(taskOf(id));
        // round 23: a fourth, neutral pill (no priority) after the three levels
        const opts = [...PRIOS, 'none'].map((p) => h('button', { class: 'pl-prio-opt', type: 'button', role: 'radio', 'data-prio': p, 'aria-checked': String(p === (cur || 'none')), 'aria-label': PRIO_SAY[p] || 'no priority', tabindex: p === (cur || 'none') ? '0' : '-1' },
          h('span', { class: 'pl-prio-dot', 'aria-hidden': 'true' }), PRIO_WORD[p] || 'NONE'));
        const arch = h('button', { class: 'pl-prio-arch', type: 'button', tabindex: '-1', 'aria-label': 'Archive', title: 'archive' });
        arch.innerHTML = DRAWER_ICO;
        const pop = h('div', { class: 'pl-prio-pop' }, h('div', { class: 'pl-prio-group', role: 'radiogroup', 'aria-label': 'Priority' }, ...opts),
          h('span', { class: 'pl-prio-sep', 'aria-hidden': 'true' }), arch);   // round 22: archive sits apart from the three levels
        const stops = [...opts, arch];
        arch.addEventListener('pointerdown', (e) => e.stopPropagation());
        arch.addEventListener('click', (e) => { e.stopPropagation(); fileAway(id); });
        pop.addEventListener('pointerdown', (e) => e.stopPropagation());   // a gap between pills isn't a drag or an edit
        // a tag's pills hang off the pegboard frame, not inside the scrolling strip, so the strip can't clip them
        const strip = wrap.closest('.pl-peg-list'), host = strip ? strip.closest('.pl-peg') : wrap;
        host.append(pop); holderOf(wrap)?.classList.add('is-picking');
        prioOpen = { wrap, pop, id, strip };
        if (strip) {
          const w = wrap.getBoundingClientRect(), f = host.getBoundingClientRect();
          pop.style.left = `${w.left - f.left - host.clientLeft - 4}px`;
          pop.style.top = `${w.bottom - f.top - host.clientTop + 6}px`;
          strip.addEventListener('scroll', () => { if (prioOpen?.pop === pop) closePrio(false); }, { once: true, passive: true });
        }
        {   // keep the pills on the board and the screen: slide left when the note sits near the right edge
          const edge = Math.min(innerWidth, wrap.closest('.pl-board, .pl-peg, .pl-all')?.getBoundingClientRect().right ?? innerWidth) - 8;
          const over = pop.getBoundingClientRect().right - edge;
          if (over > 0) pop.style.left = `${parseFloat(getComputedStyle(pop).left) - over}px`;
        }
        for (const o of opts) {
          o.addEventListener('pointerdown', (e) => e.stopPropagation());
          o.addEventListener('click', (e) => { e.stopPropagation(); const p = o.dataset.prio; setPrio(id, p === 'none' || p === prioOf(taskOf(id)) ? null : p); closePrio(true); });
        }
        pop.addEventListener('keydown', (e) => {
          e.stopPropagation();
          const i = stops.indexOf(document.activeElement), mv = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (mv) { e.preventDefault(); stops[(i + mv + stops.length) % stops.length].focus(); }
          else if (e.key === 'Escape') { e.preventDefault(); closePrio(true); }
          else if (e.key === 'a' || e.key === 'A') { e.preventDefault(); fileAway(id); }
          else if (/^[0-3]$/.test(e.key)) { e.preventDefault(); setPrio(id, e.key === '0' ? null : PRIOS[+e.key - 1]); closePrio(true); }
          else if (e.key === 'Tab') closePrio(false);
        });
        pop.addEventListener('focusout', () => setTimeout(() => { if (prioOpen?.pop === pop && !wrap.contains(document.activeElement) && !pop.contains(document.activeElement)) closePrio(false); }, 0));
        (opts.find((o) => o.tabIndex === 0) || opts[0]).focus({ preventScroll: true });
      }
      const fileAway = (id) => { closePrio(all.on); if (all.on) all.archive(id); else archive(id); };
      // a cork note moves into its priority's row when it isn't there yet (PRIO_ROWS)
      function setPrio(id, p) {
        const t = taskOf(id); if (!t) return;
        const patch = { prio: p, priority: p === 'high' };
        if (p && !isLife(t)) {
          const rows = PRIO_ROWS[p], row = clamp(Math.round((t.y - .06) / .29), 0, 3);
          if (!rows.includes(row)) Object.assign(patch, freeSpot([], rows, id));
        }
        store.actions.applyTaskOps({ update: [{ id, patch }] });
        announce(`${t.text}: ${p ? PRIO_SAY[p] : 'no priority'}`);
      }
      function prioKey(e, id, holder) {
        if (e.metaKey || e.ctrlKey || e.altKey) return false;
        if (/^[0-3]$/.test(e.key)) { e.preventDefault(); setPrio(id, e.key === '0' ? null : PRIOS[+e.key - 1]); return true; }
        if (e.key === 'p' || e.key === 'P') { e.preventDefault(); openPrio(holder.querySelector('.pl-prio-wrap'), id); return true; }
        if (e.key === 'a' || e.key === 'A') { e.preventDefault(); archive(id); return true; }   // round 22: into the desk drawer
        return false;
      }

      /** Round 38: ✓ and × work while the note or tag is open for editing. Pressing one mustn't blur the text box first
       *  (that would close the editor under the click); the click itself saves what was typed, then acts. */
      function pressable(...btns) { for (const b of btns) b.addEventListener('mousedown', (e) => e.preventDefault()); }
      function noteEl(t) {
        const check = h('button', { class: 'pl-check', type: 'button', tabindex: '-1' }, h('span', { 'aria-hidden': 'true', text: '✓' }));
        const del = h('button', { class: 'pl-del', type: 'button', tabindex: '-1', 'aria-label': 'Delete note', title: 'Delete' }, h('span', { 'aria-hidden': 'true', text: '×' }));
        const text = h('p', { class: 'pl-text' });
        const paper = h('div', { class: 'pl-paper' }, h('span', { class: 'pl-tape', 'aria-hidden': 'true' }), check, text, h('p', { class: 'pl-note-meta', 'aria-hidden': 'true', hidden: true }), prioCtl(t.id), del, h('span', { class: 'pl-curl', 'aria-hidden': 'true' }));
        const n = h('div', { class: 'pl-note', role: 'listitem', tabindex: '0', 'aria-describedby': 'pl-note-help', 'data-id': t.id }, h('span', { class: 'pl-note-shadow', 'aria-hidden': 'true' }), paper);
        ro?.observe(n);
        n.style.setProperty('--tilt', `${tilt(t.id)}deg`);
        check.addEventListener('click', (e) => { e.stopPropagation(); toggle(t.id); });
        del.addEventListener('click', (e) => { e.stopPropagation(); if (editing?.draft && editing.el === n) finishEdit(false); else crumple(t.id); });
        pressable(check, del);
        n.addEventListener('keydown', (e) => onNoteKey(e, t.id));
        n.addEventListener('pointerdown', (e) => onNoteDown(e, t.id));
        return n;
      }

      function whenOf(t) {   // its time on the plan
        const last = blockToShow(blocks(), t.id, todayKey()), b = last && (t.done || plannedAhead([last], { taskId: t.id }, todayKey())) ? last : null;   // round 43: a time that passed undone isn't its time any more
        return b ? (dayOf(b) === todayKey() ? fmtClock(b.start) : `${DOW[keyDate(dayOf(b)).getDay()]} ${fmtClock(b.start)}`) : null;
      }
      function paint(n, t) {
        n.dataset.color = t.color;
        n.classList.toggle('is-done', t.done);
        n.querySelector('.pl-text').textContent = t.text;
        const c = n.querySelector('.pl-check');
        c.setAttribute('aria-pressed', String(t.done));
        c.setAttribute('aria-label', t.done ? 'Mark not done' : 'Check off');
        // quiet facts under the text: category · scheduled time · due hint (priority has its own button below)
        const when = whenOf(t), bits = [];
        const cat = catOf(t.text);
        if (cat) bits.push(h('span', { class: 'pl-cat', text: cat.id }));
        if (when) bits.push(h('span', { class: 'pl-when', text: when }));
        if (t.due) bits.push(h('span', { class: 'pl-due', text: t.due }));
        const meta = n.querySelector('.pl-note-meta'); meta.replaceChildren(...bits); meta.hidden = !bits.length;
        paintPrio(n.querySelector('.pl-prio-wrap'), t);
        const pr = prioOf(t);
        n.setAttribute('aria-label', [t.done ? 'done' : '', t.text, cat ? cat.id : '', pr ? PRIO_SAY[pr] : '', when ? `scheduled ${when}` : '', t.due ? `due ${t.due}` : ''].filter(Boolean).join(', '));
        if (!drag || drag.id !== t.id) place(n, t.x, t.y);
      }

      function render() {
        const ids = new Set();
        for (const t of corkTasks()) {
          ids.add(t.id);
          let n = els.get(t.id);
          if (!n) { n = noteEl(t); els.set(t.id, n); board.insertBefore(n, jar); }
          if (editing && editing.id === t.id) continue;
          paint(n, t);
        }
        for (const [id, n] of els) if (!ids.has(id) && !n.classList.contains('is-crumpling')) { ro?.unobserve(n); n.remove(); els.delete(id); }
        layout();
        const open = S.tasks.filter((t) => !t.done).length;
        count.textContent = `${open} open${S.tasks.length - open ? ` · ${S.tasks.length - open} done` : ''}`;
        empty.hidden = corkTasks().length > 0 || !!editing;
        renderPeg();
        renderDrawers();
        if (all.on) all.render();
      }

      function renderNext() {
        const t = now();
        const next = S.deadlines.filter((d) => !d.done).map((d) => ({ ...d, at: new Date(d.due) })).filter((d) => d.at >= t).sort((a, b) => a.at - b.at)[0];
        nextChip.hidden = !next;
        if (next) {
          nextChip.replaceChildren(h('span', { class: 'pl-chip-dot', 'data-tint': tintOf(next.course), 'aria-hidden': 'true' }),
            h('span', { text: `${shortTitle(next)} · ${countdown(next.at, t).text}` }));
          nextChip.setAttribute('aria-label', `Next hard deadline: ${next.title}, ${countdown(next.at, t).text}. Open calendar.`);
        }
      }

      // ---- editing ----
      function editorFor(n, color, text, onDone) {
        const ta = h('textarea', { class: 'pl-edit', rows: '3', maxlength: '120', 'aria-label': 'Note text', placeholder: 'note' });
        ta.value = text;
        const sw = h('div', { class: 'pl-swatches', role: 'radiogroup', 'aria-label': 'Note colour' },
          NOTE_COLORS.map((c) => {
            const b = h('button', { class: 'pl-swatch', type: 'button', role: 'radio', 'data-c': c, 'aria-label': c, 'aria-checked': String(c === color) });
            b.addEventListener('pointerdown', (e) => e.preventDefault()); // keep textarea focus
            b.addEventListener('click', () => { n.dataset.color = c; editing.color = c; editing.picked = true; sw.querySelectorAll('.pl-swatch').forEach((s) => s.setAttribute('aria-checked', String(s.dataset.c === c))); ta.focus(); });
            return b;
          }));
        const text0 = n.querySelector('.pl-text');
        text0.hidden = true;
        text0.after(ta, sw);
        n.classList.add('is-editing');
        ta.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onDone(true); }
          else if (e.key === 'Escape') { e.preventDefault(); onDone(false); }
        });
        n.addEventListener('focusout', function fo(e) {
          if (n.contains(e.relatedTarget)) return;
          n.removeEventListener('focusout', fo);
          if (editing && editing.el === n) onDone(true);
        });
        requestAnimationFrame(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); });
        return ta;
      }
      function closeEditor(n) {
        n.classList.remove('is-editing');
        n.querySelector('.pl-edit')?.remove();
        n.querySelector('.pl-swatches')?.remove();
        const p = n.querySelector('.pl-text'); if (p) p.hidden = false;
      }

      function addDraft({ x, y }, color) {
        if (editing) finishEdit(true);
        color = color || nextColor();
        const prevFocus = document.activeElement;
        const n = noteEl({ id: `draft${Date.now()}`, color });
        n.classList.add('is-draft');
        n.dataset.color = color;
        place(n, x, y);
        board.insertBefore(n, jar);
        editing = { id: null, el: n, draft: true, color, x, y, prevFocus };
        empty.hidden = true;
        const ta = editorFor(n, color, '', (save) => finishEdit(save));
        editing.ta = ta;
      }
      function startEdit(id) {
        if (editing) finishEdit(true);
        const t = S.tasks.find((k) => k.id === id), n = els.get(id);
        if (!t || !n) return;
        editing = { id, el: n, draft: false, color: t.color, prevColor: t.color };
        editing.ta = editorFor(n, t.color, t.text, (save) => finishEdit(save));
      }
      function finishEdit(save) {
        const ed = editing; if (!ed) return;
        editing = null;
        const text = ed.ta.value.trim().replace(/\s+/g, ' ');
        if (ed.draft) {
          ed.el.remove();
          if (save && text) {
            const t = store.actions.addTask(text, { x: ed.x, y: ed.y, color: (!ed.picked && catOf(text)?.color) || ed.color });
            const n = els.get(t.id);
            if (n) {
              n.classList.add('is-new'); n.focus({ preventScroll: true });
              n.addEventListener('animationend', () => n.classList.remove('is-new'), { once: true });
              if (reduced()) n.classList.remove('is-new');
            }
          } else {
            render();
            // discarded draft: don't strand focus on <body> (a second Esc would then leave for the hub)
            const back = ed.prevFocus;
            (back && back.isConnected && board.closest('.pl')?.contains(back) && back !== document.body ? back : addBtn).focus({ preventScroll: true });
          }
          return;
        }
        closeEditor(ed.el);
        const t = S.tasks.find((k) => k.id === ed.id);
        if (save && t) {
          const recolor = ed.color !== t.color;
          if (recolor) store.actions.setTaskColor(t.id, ed.color);          // emits 'tasks'
          if (text && text !== t.text) store.actions.editTask(t.id, text);
          else if (!recolor) render();
        } else render();
        if (document.activeElement === document.body || !document.activeElement) ed.el.focus({ preventScroll: true });
      }

      // ---- check off ----
      function toggle(id) {
        if (editing?.id === id) finishEdit(true);
        const t = S.tasks.find((k) => k.id === id), n = els.get(id);
        if (!t) return;
        const willBeDone = !t.done;
        store.actions.toggleTask(id); // emits task:done → the ice reacts
        if (n && !reduced()) {
          n.classList.remove('is-pressing'); void n.offsetWidth; n.classList.add(willBeDone ? 'is-pressing' : 'is-unpeel');
          setTimeout(() => n.classList.remove('is-pressing', 'is-unpeel'), 700);
        }
        if (willBeDone && n) spark(n.querySelector('.pl-check'));
      }
      function spark(from) {
        if (reduced()) return;
        const r = from.getBoundingClientRect();
        const x0 = r.left + r.width / 2, y0 = r.top + r.height / 2;
        const tx = window.innerWidth * 0.16 - x0, ty = -y0 - 30; // up toward the window (key light is upper-left)
        const s = h('span', { class: 'pl-spark', 'aria-hidden': 'true', style: `left:${x0}px;top:${y0}px` });
        document.body.append(s);
        s.animate([
          { transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 },
          { transform: `translate(calc(-50% + ${tx * .15}px), calc(-50% + ${-60}px)) scale(1.3)`, opacity: 1, offset: .18 },
          { transform: `translate(calc(-50% + ${tx * .6}px), calc(-50% + ${ty * .55}px)) scale(.9)`, opacity: 1, offset: .6 },
          { transform: `translate(calc(-50% + ${tx}px), calc(-50% + ${ty}px)) scale(.3)`, opacity: 0 },
        ], { duration: 1100, easing: 'cubic-bezier(.3,.1,.3,1)' }).finished.then(() => s.remove(), () => s.remove());
        for (let i = 0; i < 6; i++) {
          const g = h('span', { class: 'pl-glint', 'aria-hidden': 'true', style: `left:${x0}px;top:${y0}px` });
          document.body.append(g);
          const a = (i / 6) * Math.PI * 2, d = 18 + (i % 3) * 8;
          g.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d - 10}px)) scale(0)`, opacity: 0 }],
            { duration: 520 + i * 30, easing: 'ease-out' }).finished.then(() => g.remove(), () => g.remove());
        }
      }

      // ---- crumple into the jar ----
      function crumple(id) {
        if (editing?.id === id) finishEdit(true);   // undo brings back what was typed, too
        const t = S.tasks.find((k) => k.id === id), n = els.get(id);
        if (!t) return;
        const snapshot = { ...t }, line = pad.takeLine(t);
        const nextFocus = () => {
          const list = [...els.values()].filter((e) => e !== n && !e.classList.contains('is-crumpling'));
          (list[0] || addBtn).focus({ preventScroll: true });
        };
        const done = () => { n?.remove(); els.delete(id); dropBall(snapshot.color); showUndo(snapshot, 'crumpled', line); };
        if (!n || reduced()) { store.actions.removeTask(id); done(); nextFocus(); return; }
        n.classList.add('is-crumpling');
        const hadFocus = n.contains(document.activeElement);
        const a = n.getBoundingClientRect(), b = jar.querySelector('.pl-jar-glass').getBoundingClientRect();
        const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height * .6 - (a.top + a.height / 2);
        store.actions.removeTask(id); // element kept alive (is-crumpling) for the animation
        if (hadFocus) nextFocus();
        n.animate([
          { transform: `rotate(var(--tilt)) scale(1)`, borderRadius: '2px' },
          { transform: `translate(${dx * .1}px, ${dy * .1 - 30}px) rotate(40deg) scale(.55, .45)`, offset: .35 },
          { transform: `translate(${dx * .7}px, ${dy * .4 - 50}px) rotate(160deg) scale(.22)`, offset: .7 },
          { transform: `translate(${dx}px, ${dy}px) rotate(260deg) scale(.12)` },
        ], { duration: 650, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' }).finished.then(done, done);
      }
      function dropBall(color) {
        const balls = jarBalls.children;
        if (balls.length >= 9) balls[0].remove();
        jarBalls.append(h('span', { class: 'pl-ball', 'data-color': color, style: `--r:${hash(Date.now()) % 360}deg` }));
        if (!reduced()) jar.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-5deg)' }, { transform: 'rotate(3deg)' }, { transform: 'rotate(0)' }], { duration: 420, easing: 'ease-out' });
      }
      function showUndo(t, verb, line = null) {   // line: its pad line, if it had one (pad.takeLine)
        clearTimeout(toastTimer);
        const short = t.text.length > 28 ? t.text.slice(0, 26) + '…' : t.text;
        toast.replaceChildren(h('span', { text: `${verb} “${short}”` }),
          h('button', { class: 'pl-linkish', type: 'button', text: 'undo', onclick: () => {
            toast.classList.remove('is-on');
            if (verb === 'archived') { unarchive(t.id); if (all.on) all.focus(t.id); return; }
            if (verb === 'crumpled') { const balls = jarBalls.children; balls[balls.length - 1]?.remove(); }
            pad.putLine(line);
            const back = { ...t }; if (!pad.lineFree(t.line, t.id)) delete back.line;   // its line is gone, or was re-typed into a new post-it
            const [nt] = store.actions.applyTaskOps({ add: [back] });   // same id, line link (re-linked by the pad), due…
            if (all.on) all.focus(nt.id); else (els.get(nt.id) || tagEls.get(nt.id))?.focus({ preventScroll: true });
          } }));
        toast.classList.add('is-on');
        toastTimer = setTimeout(() => toast.classList.remove('is-on'), 5000);
      }

      // ---- round 22: the desk drawers. Archive (the drawer button in the priority pills, or A) files a note or tag away;
      // its pad line leaves the list and rides along. Unarchive (the lift button on its card, Enter or U) puts the note
      // back on the cork in its priority's row (a tag back on the pegboard) and writes its line back into the pad. ----
      const kindOf = (t) => (isLife(t) ? 'life' : 'school');
      function archive(id) {
        const t = taskOf(id); if (!t) return;
        const kind = kindOf(t), n = els.get(id) || tagEls.get(id), hadFocus = n?.contains(document.activeElement);
        if (editing?.id === id) finishEdit(false);
        const padText = pad.dropLine(t.line);
        const fly = n && !reduced() && n.getClientRects().length > 0;
        let ghost = null;
        if (fly) {   // the note itself flies to its drawer (the crumple flight, without the crumple)
          const a = n.getBoundingClientRect(), b = drawers[kind].front.getBoundingClientRect();
          ghost = n.cloneNode(true); ghost.classList.add('pl-arch-ghost'); ghost.removeAttribute('tabindex'); ghost.setAttribute('aria-hidden', 'true');
          Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
          document.body.append(ghost);
          const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
          ghost.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(.18)`, opacity: .2 }],
            { duration: 520, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' }).finished.then(() => { ghost.remove(); bumpDrawer(kind); }, () => ghost.remove());
        }
        store.actions.archiveTask(id, padText);
        if (!fly) bumpDrawer(kind);
        if (hadFocus) ([...els.values(), ...tagEls.values()][0] || drawers[kind].front).focus({ preventScroll: true });
        showUndo(t, 'archived');
        announce(`${t.text}: archived in the ${kind} drawer`);
      }
      function bumpDrawer(kind) {
        if (reduced()) return;
        drawers[kind].front.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(2px)' }, { transform: 'translateY(0)' }], { duration: 240, easing: 'ease-out' });
      }
      function unarchive(id) {
        const a = S.archive.find((k) => k.id === id); if (!a) return;
        const kind = kindOf(a), patch = {};
        if (kind === 'school') { const p = prioOf(a); Object.assign(patch, freeSpot([], p ? PRIO_ROWS[p] : undefined)); }   // a fresh spot in its priority's row
        const card = drawers[kind].cards.get(id), next = card && (card.nextElementSibling || card.previousElementSibling);
        const t = store.actions.unarchiveTask(id, patch); if (!t) return;
        pad.restoreLine(t, a.padText);
        const back = els.get(id) || tagEls.get(id);
        if (back && !reduced()) { back.classList.add('is-new'); back.addEventListener('animationend', () => back.classList.remove('is-new'), { once: true }); }
        (next?.isConnected ? next : drawers[kind].front).focus({ preventScroll: true });
        if (!drawers[kind].list.children.length) toggleDrawer(kind, false);
        announce(`${t.text}: back on the ${kind === 'life' ? 'pegboard' : 'cork'}`);
      }
      function toggleDrawer(kind, want) {
        const d = drawers[kind], open = want ?? !d.open;
        if (open === d.open) return;
        if (open) for (const k of Object.keys(drawers)) if (k !== kind) toggleDrawer(k, false);
        d.open = open; d.front.setAttribute('aria-expanded', String(open)); d.el.classList.toggle('is-open', open);
        if (open) { d.tray.hidden = false; renderDrawer(kind); }
        else if (reduced() || !d.tray.isConnected) d.tray.hidden = true;
        else {
          let fin = false; const end = () => { if (fin) return; fin = true; if (!d.open) d.tray.hidden = true; d.tray.classList.remove('is-closing'); };
          d.tray.classList.add('is-closing'); d.tray.addEventListener('animationend', end, { once: true }); setTimeout(end, 600);
        }
      }
      function drawerCard(a, kind) {
        const lift = h('button', { class: 'pl-drawer-lift', type: 'button', tabindex: '-1', 'aria-label': 'Unarchive', title: 'put back' });
        lift.innerHTML = LIFT_ICO;
        const text = h('p', { class: 'pl-drawer-text' });
        const prio = h('span', { class: 'pl-drawer-prio' });
        const li = h('li', { class: 'pl-drawer-item', tabindex: '-1', 'data-id': a.id, 'aria-describedby': 'pl-drawer-help' }, text, prio, lift);
        li.style.setProperty('--tilt', `${(tilt(a.id) * .4).toFixed(2)}deg`);
        lift.addEventListener('click', (e) => { e.stopPropagation(); unarchive(a.id); });
        li.addEventListener('keydown', (e) => {
          const items = [...drawers[kind].list.children], i = items.indexOf(li), mv = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (mv) { e.preventDefault(); const to = items[(i + mv + items.length) % items.length]; rove(kind, to); to.focus({ preventScroll: false }); }
          else if (e.key === 'Enter' || e.key === 'u' || e.key === 'U') { e.preventDefault(); unarchive(a.id); }
          else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); const to = e.key === 'Home' ? items[0] : items[items.length - 1]; rove(kind, to); to.focus(); }
        });
        li.addEventListener('focus', () => rove(kind, li));
        return li;
      }
      const rove = (kind, li) => { for (const c of drawers[kind].list.children) c.tabIndex = c === li ? 0 : -1; };
      function renderDrawer(kind) {
        const d = drawers[kind], items = S.archive.filter((a) => kindOf(a) === kind);
        d.countEl.textContent = items.length ? String(items.length) : '';
        d.front.setAttribute('aria-label', `${kind} drawer, ${items.length ? `${items.length} archived` : 'empty'}`);
        d.el.classList.toggle('is-empty', !items.length);
        const ids = new Set(items.map((a) => a.id));
        for (const [id, li] of d.cards) if (!ids.has(id)) { li.remove(); d.cards.delete(id); }
        items.forEach((a, i) => {
          let li = d.cards.get(a.id);
          if (!li) { li = drawerCard(a, kind); d.cards.set(a.id, li); }
          li.dataset.color = a.color || 'butter'; li.classList.toggle('is-done', !!a.done); li.style.setProperty('--i', String(Math.min(i, 12)));
          li.querySelector('.pl-drawer-text').textContent = a.text;
          const p = prioOf(a), pt = li.querySelector('.pl-drawer-prio');
          pt.hidden = !p; if (p) { pt.dataset.prio = p; pt.className = 'pl-drawer-prio pl-prio-tag'; pt.replaceChildren(h('span', { class: 'pl-prio-dot', 'aria-hidden': 'true' }), PRIO_WORD[p]); }
          li.setAttribute('aria-label', [a.done ? 'done' : '', a.text, p ? PRIO_SAY[p] : ''].filter(Boolean).join(', '));
          if (d.list.children[i] !== li) d.list.insertBefore(li, d.list.children[i] || null);
        });
        if (![...d.list.children].some((c) => c.tabIndex === 0) && d.list.firstElementChild) d.list.firstElementChild.tabIndex = 0;
      }
      const renderDrawers = () => { renderDrawer('school'); renderDrawer('life'); };
      const offDrawerClick = (e) => { for (const k of Object.keys(drawers)) if (drawers[k].open && !drawers[k].el.contains(e.target)) toggleDrawer(k, false); };
      document.addEventListener('pointerdown', offDrawerClick, true);
      cleanups.push(store.on('archive', renderDrawers), () => document.removeEventListener('pointerdown', offDrawerClick, true));

      // ---- the pegboard: life tags (check off, edit, take down; + adds one; Enter keeps adding) ----
      const tagEls = new Map();   // task id → tag element
      let tagEdit = null;         // { id|null, li, input, draft }
      function tagEl(t) {
        const check = h('button', { class: 'pl-check', type: 'button', tabindex: '-1' }, h('span', { 'aria-hidden': 'true', text: '✓' }));
        const del = h('button', { class: 'pl-del', type: 'button', tabindex: '-1', 'aria-label': 'Delete to-do', title: 'Delete' }, h('span', { 'aria-hidden': 'true', text: '×' }));
        const text = h('p', { class: 'pl-tag-text' });
        const li = h('li', { class: 'pl-tag', tabindex: '0', 'aria-describedby': 'pl-tag-help', 'data-id': t.id },
          h('span', { class: 'pl-tag-knob', 'aria-hidden': 'true' }), h('span', { class: 'pl-tag-cord', 'aria-hidden': 'true' }),
          h('div', { class: 'pl-tag-card' }, check, text, prioCtl(t.id), del));
        li.style.setProperty('--tilt', `${(tilt(t.id) * .35).toFixed(2)}deg`);
        check.addEventListener('click', (e) => { e.stopPropagation(); toggleLife(t.id); });
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          if (tagEdit?.draft && tagEdit.li === li) { tagEdit.input.value = ''; tagEdit.input.blur(); pegAdd.focus({ preventScroll: true }); } else takeDown(t.id);
        });
        pressable(check, del);
        text.addEventListener('click', () => editLife(t.id));
        li.addEventListener('keydown', (e) => onTagKey(e, t.id));
        return li;
      }
      function paintTag(li, t) {
        li.dataset.color = t.color;
        li.classList.toggle('is-done', !!t.done);
        li.querySelector('.pl-tag-text').textContent = t.text;
        const c = li.querySelector('.pl-check');
        c.setAttribute('aria-pressed', String(!!t.done));
        c.setAttribute('aria-label', t.done ? 'Mark not done' : 'Check off');
        paintPrio(li.querySelector('.pl-prio-wrap'), t);
        const pr = prioOf(t);
        li.setAttribute('aria-label', [t.done ? 'done' : '', t.text, pr ? PRIO_SAY[pr] : ''].filter(Boolean).join(', '));
      }
      function renderPeg() {
        const list = S.tasks.filter(isLife).sort((a, b) => a.done - b.done || prioRank(a) - prioRank(b));   // done tags drop to the bottom; then high, med, unmarked, low
        const ids = new Set(list.map((t) => t.id));
        for (const [id, li] of tagEls) if (!ids.has(id)) { li.remove(); tagEls.delete(id); }
        const active = document.activeElement;
        list.forEach((t, i) => {
          let li = tagEls.get(t.id);
          if (!li) { li = tagEl(t); tagEls.set(t.id, li); }
          if (!(tagEdit && tagEdit.id === t.id)) paintTag(li, t);
          if (pegList.children[i] !== li) pegList.insertBefore(li, pegList.children[i] || null);
        });
        if (tagEdit?.draft && pegList.lastElementChild !== tagEdit.li) pegList.append(tagEdit.li);
        if (active && active !== document.activeElement && active.isConnected && pegList.contains(active)) active.focus({ preventScroll: true });   // a move drops focus
        peg.classList.toggle('is-empty', !list.length && !tagEdit);
      }
      function tagEditor(li, value, onDone) {
        const input = h('input', { class: 'pl-tag-edit', type: 'text', maxlength: '120', 'aria-label': 'Life to-do', autocomplete: 'off', spellcheck: 'true' });
        input.value = value;
        const text = li.querySelector('.pl-tag-text'); text.hidden = true; text.after(input);
        li.classList.add('is-editing');
        let closed = false;
        const finish = (save, how) => { if (closed) return; closed = true; onDone(save, input.value.trim().replace(/\s+/g, ' '), how); };
        input.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.key === 'Enter') { e.preventDefault(); finish(true, 'key'); }
          else if (e.key === 'Escape') { e.preventDefault(); finish(false, 'key'); }
        });
        input.addEventListener('blur', () => finish(true, 'blur'));
        input.focus({ preventScroll: true }); input.setSelectionRange(input.value.length, input.value.length);   // at once: keys typed right after Enter land here, not on the tag
        return input;
      }
      function editLife(id) {
        if (tagEdit) return;
        const t = taskOf(id), li = tagEls.get(id); if (!t || !li) return;
        tagEdit = { id, li };
        tagEdit.input = tagEditor(li, t.text, (save, text, how) => {
          tagEdit = null;
          li.classList.remove('is-editing'); li.querySelector('.pl-tag-edit')?.remove(); li.querySelector('.pl-tag-text').hidden = false;
          const cur = taskOf(id);
          if (save && text && cur && text !== cur.text) store.actions.editTask(id, text); else renderPeg();
          if (how === 'key' && li.isConnected) li.focus({ preventScroll: true });
        });
      }
      function addLife() {
        if (tagEdit?.draft) { tagEdit.input.focus({ preventScroll: true }); return; }
        if (tagEdit) tagEdit.input.blur();
        const li = tagEl({ id: `draft${Date.now()}` });
        li.classList.add('is-draft'); li.removeAttribute('tabindex'); li.removeAttribute('aria-describedby');
        li.dataset.color = nextColor([], null, 'life');
        pegList.append(li); peg.classList.remove('is-empty');
        li.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        tagEdit = { id: null, li, draft: true };
        tagEdit.input = tagEditor(li, '', (save, text, how) => {
          tagEdit = null; li.remove();
          if (save && text) {
            const [nt] = store.actions.applyTaskOps({ add: [{ text, color: catOf(text)?.color || li.dataset.color, board: 'life', x: .4, y: .4 }] });
            const el = tagEls.get(nt.id);
            if (el && !reduced()) { el.classList.add('is-new'); el.addEventListener('animationend', () => el.classList.remove('is-new'), { once: true }); }
            if (how === 'key') addLife();   // Enter: the next tag, like typing a list
          } else { renderPeg(); if (how === 'key') pegAdd.focus({ preventScroll: true }); }
        });
      }
      const closeTag = (id) => { if (tagEdit?.id === id) { const { li, input } = tagEdit; input.blur(); li.focus({ preventScroll: true }); } };   // saves what was typed
      function toggleLife(id) {
        closeTag(id);
        const t = taskOf(id), li = tagEls.get(id); if (!t) return;
        if (!t.done && li) spark(li.querySelector('.pl-check'));
        store.actions.toggleTask(id);   // emits task:done → the room reacts, same as a post-it
      }
      function takeDown(id) {
        closeTag(id);
        const t = taskOf(id); if (!t) return;
        const li = tagEls.get(id), tags = () => [...pegList.querySelectorAll('.pl-tag:not(.is-draft)')], i = tags().indexOf(li);
        const had = !!li?.contains(document.activeElement), snapshot = { ...t }, line = pad.takeLine(t);
        store.actions.removeTask(id);
        if (had) { const rest = tags(); (rest[Math.min(i, rest.length - 1)] || pegAdd).focus({ preventScroll: true }); }
        showUndo(snapshot, 'took down', line);
      }
      function onTagKey(e, id) {
        if (e.target !== e.currentTarget) return;
        const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
        if (step) {
          e.preventDefault();
          const tags = [...pegList.querySelectorAll('.pl-tag:not(.is-draft)')], i = tags.indexOf(e.currentTarget);
          tags[clamp(i + step, 0, tags.length - 1)]?.focus();
          return;
        }
        if (prioKey(e, id, e.currentTarget)) return;
        if (e.key === 'Enter') { e.preventDefault(); editLife(id); }
        else if (e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); toggleLife(id); }
        else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); takeDown(id); }
      }

      // ---- round 47: all to-dos. Every to-do once, on two sheets (school, life), then the checked-off ones and the ones in
      // the drawers. It shows the same to-dos as the desk, so everything done here goes through the same actions. One tab
      // stop per list, arrows move between rows, and a row takes the same keys as a note. ----
      function allList() {
        const rows = new Map(), keep = new Set(), sections = {};   // keep: checked off since the list was opened; they stay in place, crossed out
        let edit = null;   // { id, input }
        const listOf = (key, label) => h('ul', { class: 'pl-all-list', 'data-list': key, 'aria-label': label });
        const sheet = (key, label, hint) => {
          const list = listOf(key, label), none = h('p', { class: 'pl-all-none', text: 'all clear' }), n = h('span', { class: 'pl-all-n' });
          const input = h('input', { class: 'pl-all-in', type: 'text', maxlength: '120', placeholder: hint, 'aria-label': hint, autocomplete: 'off', enterkeyhint: 'done' });
          input.addEventListener('keydown', (e) => {
            if (e.isComposing) return;
            if (e.key === 'Enter') { e.preventDefault(); add(key, input); }
            else if (e.key === 'Escape' && input.value) { e.preventDefault(); e.stopPropagation(); input.value = ''; }
          });
          const plus = h('button', { class: 'pl-all-plus', type: 'button', tabindex: '-1', 'aria-hidden': 'true', onclick: () => { if (!add(key, input)) input.focus(); } }, '+');
          sections[key] = { list, none, n, input };
          return h('section', { class: 'pl-all-sheet', 'aria-label': label }, h('h3', { class: 'pl-all-t' }, key, n), list, none, h('div', { class: 'pl-all-add' }, plus, input));
        };
        const fold = (key, label) => {
          const list = listOf(key, label), n = h('span', { class: 'pl-all-n' });
          const box = h('div', { id: `pl-all-${key}`, class: 'pl-all-box' }, list);   // shown by the button's aria-expanded (planner.css)
          const btn = h('button', { class: 'pl-all-fold', type: 'button', 'data-stays': '', 'aria-expanded': 'false', 'aria-controls': box.id, onclick: () => btn.setAttribute('aria-expanded', String(btn.getAttribute('aria-expanded') !== 'true')) }, h('span', { class: 'pl-all-caret', 'aria-hidden': 'true' }), label, n);
          const el = h('section', { class: 'pl-all-sheet is-folded' }, btn, box);
          sections[key] = { list, n, el };
          return el;
        };
        const el = h('div', { class: 'pl-all', hidden: '' },
          h('p', { class: 'pl-sr', id: 'pl-all-help', text: 'Enter to edit, Space to check off, Delete to delete, up and down arrows to move. 1, 2 or 3 for high, medium or low priority, 0 for none, P to pick, A to archive.' }),
          h('p', { class: 'pl-sr', id: 'pl-all-help-away', text: 'Enter or U to put it back, up and down arrows to move.' }),
          sheet('school', 'School to-dos', 'add a school to-do'), sheet('life', 'Life to-dos', 'add a life to-do'), fold('done', 'done'), fold('away', 'archived'));

        function add(key, input) {
          const text = input.value.trim().replace(/\s+/g, ' '); if (!text) return false;
          const life = key === 'life';
          store.actions.applyTaskOps({ add: [{ text, color: catOf(text)?.color || nextColor([], null, life ? 'life' : null), ...(life ? { board: 'life', x: .4, y: .4 } : freeSpot()) }] });
          input.value = ''; input.focus({ preventScroll: true });
          announce(`${text}: added`);
          return true;
        }
        const all = () => allTodos({ tasks: S.tasks, archive: S.archive }, { rank: prioRank, now: +now(), keep });
        const seen = (li) => !!li?.getClientRects().length;
        const rove = (li) => { for (const c of li.parentNode.children) c.tabIndex = c === li ? 0 : -1; };
        function focus(id) { const li = rows.get(id); if (seen(li)) { rove(li); li.focus({ preventScroll: true }); li.scrollIntoView({ block: 'nearest' }); } }
        // do something that takes a row away, then hand focus to the one that took its place
        function leaving(id, fn) {
          const li = rows.get(id), had = !!li?.contains(document.activeElement), list = li?.parentNode, i = list ? [...list.children].indexOf(li) : 0;
          fn();
          if (!had || (seen(li) && li.parentNode === list)) return;
          const next = list.children[Math.min(i, list.children.length - 1)];
          if (seen(next)) { rove(next); next.focus({ preventScroll: true }); } else (list.closest('.pl-all-sheet').querySelector('.pl-all-in, .pl-all-fold:not([hidden])') || segBtns[1]).focus({ preventScroll: true });
        }
        function check(id) {
          const t = taskOf(id); if (!t) return;
          if (edit?.id === id) edit.finish(true);
          if (t.done) keep.delete(id); else { keep.add(id); spark(rows.get(id).querySelector('.pl-check')); }
          leaving(id, () => store.actions.toggleTask(id));
        }
        function remove(id) {
          if (edit?.id === id) edit.finish(true);   // undo brings back what was typed, too
          const t = taskOf(id); if (!t) return;
          const snapshot = { ...t }, line = pad.takeLine(t);
          leaving(id, () => store.actions.removeTask(id));
          showUndo(snapshot, 'deleted', line);
        }
        function startRow(id) {
          const t = taskOf(id), li = rows.get(id); if (!t || !li || edit?.id === id) return;
          edit?.finish(true);
          const text = li.querySelector('.pl-all-text');
          const input = h('input', { class: 'pl-all-edit', type: 'text', maxlength: '120', 'aria-label': 'To-do', autocomplete: 'off', enterkeyhint: 'done' });
          input.value = t.text; text.hidden = true; text.after(input); li.classList.add('is-editing');
          const finish = (save, key) => {
            if (edit?.input !== input) return; edit = null;
            const val = input.value.trim().replace(/\s+/g, ' '), cur = taskOf(id);
            input.remove(); text.hidden = false; li.classList.remove('is-editing');
            if (save && val && cur && val !== cur.text) store.actions.editTask(id, val); else render();
            if (key) focus(id);
          };
          edit = { id, input, finish };
          input.addEventListener('keydown', (e) => {
            e.stopPropagation(); if (e.isComposing) return;
            if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); finish(e.key === 'Enter', true); }
          });
          input.addEventListener('blur', () => finish(true));
          input.focus({ preventScroll: true }); input.setSelectionRange(input.value.length, input.value.length);
        }
        function onKey(e, id) {
          if (e.target !== e.currentTarget) return;
          const li = e.currentTarget, list = [...li.parentNode.children], i = list.indexOf(li);
          const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: list.length - 1 }[e.key];
          if (to !== undefined) { e.preventDefault(); const next = list[clamp(to, 0, list.length - 1)]; rove(next); next.focus(); return; }
          if (e.metaKey || e.ctrlKey || e.altKey) return;
          if (li.classList.contains('is-away')) { if (e.key === 'Enter' || e.key.toLowerCase() === 'u') { e.preventDefault(); putBack(id); } return; }
          if (e.key === 'a' || e.key === 'A') { e.preventDefault(); file(id); return; }
          if (!taskOf(id)?.done && prioKey(e, id, li)) return;
          if (e.key === 'Enter') { e.preventDefault(); startRow(id); }
          else if (e.key === ' ') { e.preventDefault(); check(id); }
          else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(id); }
        }
        const file = (id) => { if (edit?.id === id) edit.finish(true); leaving(id, () => archive(id)); };
        const putBack = (id) => leaving(id, () => unarchive(id));
        function row(id) {
          const tick = h('button', { class: 'pl-check', type: 'button', tabindex: '-1', onclick: () => check(id) }, h('span', { 'aria-hidden': 'true', text: '✓' }));
          const del = h('button', { class: 'pl-del', type: 'button', tabindex: '-1', 'aria-label': 'Delete to-do', title: 'Delete', onclick: () => remove(id) }, h('span', { 'aria-hidden': 'true', text: '×' }));
          const lift = h('button', { class: 'pl-drawer-lift', type: 'button', tabindex: '-1', 'aria-label': 'Unarchive', title: 'put back', onclick: () => putBack(id) });
          lift.innerHTML = LIFT_ICO;
          pressable(tick, del);
          const li = h('li', { class: 'pl-all-row', tabindex: '-1' }, tick,
            h('div', { class: 'pl-all-body' }, h('p', { class: 'pl-all-text', onclick: () => { if (!li.classList.contains('is-away')) startRow(id); } }), h('p', { class: 'pl-all-facts', 'aria-hidden': 'true' })), prioCtl(id), del, lift);
          li.addEventListener('keydown', (e) => onKey(e, id));
          li.addEventListener('focus', () => rove(li));
          return li;
        }
        function paintRow(li, t, away) {
          li.dataset.color = t.color || 'butter';
          li.classList.toggle('is-done', !!t.done); li.classList.toggle('is-away', away);
          li.setAttribute('aria-describedby', away ? 'pl-all-help-away' : 'pl-all-help');
          li.querySelector('.pl-all-text').textContent = t.text;
          const tick = li.querySelector('.pl-check'); tick.hidden = away;
          tick.setAttribute('aria-pressed', String(!!t.done)); tick.setAttribute('aria-label', t.done ? 'Mark not done' : 'Check off');
          li.querySelector('.pl-del').hidden = away; li.querySelector('.pl-drawer-lift').hidden = !away;
          const prio = li.querySelector('.pl-prio-wrap'); prio.hidden = away || t.done; paintPrio(prio, t);
          const cat = catOf(t.text), when = away ? null : whenOf(t), at = dueOf(t), left = Number.isFinite(at) ? countdown(new Date(at), now()) : null;
          const due = t.done || away ? null : left ? (left.level === 'past' ? 'past due' : `due ${left.text}`) : t.due ? `due ${t.due}` : null;
          const facts = li.querySelector('.pl-all-facts');
          facts.replaceChildren(...[cat && h('span', { text: cat.id }), when && h('span', { text: `planned ${when}` }), due && h('span', { class: left?.level === 'past' ? 'is-late' : '', text: due })].filter(Boolean));
          facts.hidden = !facts.children.length;
          const p = prioOf(t);
          li.setAttribute('aria-label', [t.done ? 'done' : '', t.text, cat?.id, p && !t.done ? PRIO_SAY[p] : '', when ? `planned ${when}` : '', due].filter(Boolean).join(', '));
        }
        function render() {
          const lists = all(), active = document.activeElement, ids = new Set(Object.values(lists).flat().map((t) => t.id));
          for (const [id, li] of rows) if (!ids.has(id)) { if (edit?.id === id) edit = null; li.remove(); rows.delete(id); }
          for (const [key, list] of Object.entries(lists)) {
            const s = sections[key];
            list.forEach((t, i) => {
              let li = rows.get(t.id);
              if (!li) { li = row(t.id); rows.set(t.id, li); }
              if (edit?.id !== t.id) paintRow(li, t, key === 'away');
              if (s.list.children[i] !== li) s.list.insertBefore(li, s.list.children[i] || null);
            });
            const left = key === 'away' || key === 'done' ? list.length : list.filter((t) => !t.done).length;
            s.n.textContent = left ? String(left) : '';
            if (s.none) s.none.hidden = list.length > 0; else s.el.hidden = !list.length;
          }
          for (const s of Object.values(sections)) {   // one tab stop per list, wherever rows moved from
            const stops = [...s.list.children].filter((c) => c.tabIndex === 0);
            if (stops.length !== 1 && s.list.firstElementChild) rove(stops.find((c) => c === active) || stops[0] || s.list.firstElementChild);
          }
          if (active && active !== document.activeElement && active.isConnected && el.contains(active)) active.focus({ preventScroll: true });   // a move drops focus
        }
        return { el, on: false, render, focus, archive: file, fresh() { keep.clear(); render(); }, finish: () => edit?.finish(true), type: () => sections.school.input.focus({ preventScroll: true }) };
      }

      // ---- keyboard ----
      function onNoteKey(e, id) {
        if (e.target !== e.currentTarget) return;
        const t = S.tasks.find((k) => k.id === id); if (!t) return;
        const step = e.shiftKey ? .06 : .015;
        const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
        if (mv) { e.preventDefault(); store.actions.moveTask(id, clamp(t.x + mv[0], 0, 1), clamp(t.y + mv[1], 0, 1)); return; }
        if (prioKey(e, id, e.currentTarget)) return;
        if (e.key === 'Enter') { e.preventDefault(); startEdit(id); }
        else if (e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); toggle(id); }
        else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); crumple(id); }
      }

      // ---- drag (pointer + touch) ----
      function onNoteDown(e, id) {
        if (e.button > 0 || editing?.id === id || e.target.closest('button, textarea')) return;
        if (e.currentTarget.classList.contains('is-draft')) return;
        const n = e.currentTarget, r = n.getBoundingClientRect();
        drag = { id, n, sx: e.clientX, sy: e.clientY, offX: e.clientX - r.left, offY: e.clientY - r.top, moved: false, pid: e.pointerId };
        n.setPointerCapture(e.pointerId);
      }
      function overJar(x, y) { const b = jar.getBoundingClientRect(); return x > b.left - 8 && x < b.right + 8 && y > b.top - 8 && y < b.bottom + 8; }
      listen(board, 'pointermove', (e) => {
        if (!drag || e.pointerId !== drag.pid) return;
        if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
        if (!drag.moved) { drag.moved = true; drag.n.classList.add('is-dragging'); board.classList.add('is-dragging'); }
        const p = toXY(e.clientX, e.clientY, drag.offX, drag.offY);
        drag.x = p.x; drag.y = p.y;
        place(drag.n, p.x, p.y);
        jar.classList.toggle('is-target', overJar(e.clientX, e.clientY));
      });
      const endDrag = (e) => {
        if (!drag || e.pointerId !== drag.pid) return;
        const d = drag; drag = null;
        d.n.classList.remove('is-dragging'); board.classList.remove('is-dragging');
        jar.classList.remove('is-target');
        if (!d.moved) { if (e.type === 'pointerup') startEdit(d.id); return; }
        if (e.type === 'pointerup' && overJar(e.clientX, e.clientY)) { crumple(d.id); return; }
        store.actions.moveTask(d.id, d.x, d.y);
      };
      listen(board, 'pointerup', endDrag);
      listen(board, 'pointercancel', endDrag);

      // click on empty board → new note there
      listen(board, 'click', (e) => {
        if (e.target !== board && e.target !== empty) return;
        if (editing) { finishEdit(true); return; }
        const { nw, nh } = metrics();
        addDraft(toXY(e.clientX, e.clientY, nw / 2, nh / 3));
      });

      render(); renderNext();
      cleanups.push(store.on('tasks', render), store.on('schedule', render));
      return { sec, render, renderNext: () => { renderNext(); if (all.on) all.render(); }, pad, finishEdit: () => { all.finish(); if (editing) finishEdit(true); }, shown() { if (all.on) all.fresh(); }, type: () => (all.on ? all.type() : pad.focusEnd()) };   // round 11: landing on Today leaves focus on the title (← → keep working); typing jumps into the pad
    }

    // =====================================================================
    // shared block helpers (blocks live in store.state.blocks; a `repeat: 'weekly'` block shows on its weekday every
    // week from `day` on; kind 'task' blocks carry taskId (a post-it) or deadlineId; kind 'blocked' = time held off)
    // =====================================================================
    const SPAN = DAY_END - DAY_START;
    const todayKey = () => dayKey(now());
    const blocks = () => S.blocks || S.schedule;
    const dayOf = (b) => b.day || todayKey();
    const blockById = (bid) => blocks().find((b) => b.id === bid);
    /** Round 32: the calendar that sets this block's time (so it can't be moved here), or null. Val can still rename or delete it. */
    const fixedBy = (b) => (b?.src?.key.startsWith('google:') ? 'google calendar' : b?.src?.key.startsWith('canvas:') ? 'canvas' : null);
    const blocksOn = (day) => blocks().filter((b) => occursOn(b, day));
    const daysBetween = (a, b) => Math.round((keyDate(b) - keyDate(a)) / 864e5);
    const deadlineOf = (did) => S.deadlines.find((d) => d.id === did);
    const anyTask = (tid) => taskOf(tid) || S.archive.find((t) => t.id === tid);   // round 43: a past day still names what's in the drawer
    const blockLabel = (b) => (b.taskId ? anyTask(b.taskId)?.text : b.deadlineId ? deadlineOf(b.deadlineId)?.title : null) || b.label || (b.kind === 'blocked' ? 'busy' : 'block');
    const blockDone = (b) => (b.taskId ? !!anyTask(b.taskId)?.done : !!b.done || !!(b.deadlineId && deadlineOf(b.deadlineId)?.done));   // round 31: a crossed-off deadline's blocks read as done
    const blockTint = (b) => (b.taskId ? anyTask(b.taskId)?.color || 'butter' : b.deadlineId ? tintOf(deadlineOf(b.deadlineId)?.course) : b.course ? tintOf(b.course) : null);   // round 31: a weekly class event wears its class colour
    const isFree = (day, s, e, skip) => !blocksOn(day).some((b) => b.id !== skip && b.start < e && s < b.end);
    // the first free stretch of `dur` minutes from now (today) or the start of the day — blocked time counts as taken
    // gap: minutes kept free before and after (round 20: auto-scheduling leaves AUTO_GAP breaks between blocks)
    function nextFree(dur, from = todayKey(), earliest = DAY_START, gap = 0) {
      for (let i = 0; i < 7; i++) {
        const day = addDays(from, i);
        const s0 = day === todayKey() ? Math.ceil(Math.max(earliest, nowMin()) / SNAP) * SNAP : earliest;
        const cands = new Set();
        for (let s = s0; s + dur <= DAY_END; s += SNAP) cands.add(s);
        if (gap) for (const b of blocksOn(day)) {   // exactly one break after a block, or ending exactly one break before it
          if (b.end + gap >= s0) cands.add(b.end + gap);
          if (b.start - gap - dur >= s0) cands.add(b.start - gap - dur);
        }
        for (const s of [...cands].sort((x, y) => x - y)) if (s + dur <= DAY_END && isFree(day, s - gap, s + dur + gap)) return { day, start: s, end: s + dur };
      }
      return null;
    }
    const EST = { hw: 60, lab: 90, exam: 60, admin: 30 };
    // what the tray offers: open post-its + deadlines due within a week that aren't on the plan yet
    function trayItems() {
      const all = blocks(), t = now(), wk = +t + 7 * 864e5, tk = todayKey();
      // round 43: only today and later count as planned, so what an earlier day left undone comes back (`before`)
      const tasks = S.tasks.filter((x) => !x.done && !plannedAhead(all, { taskId: x.id }, tk))
        .map((x) => ({ x, old: wasPlanned(all, { taskId: x.id }, tk) ? blockToShow(all, x.id, tk) : null }))
        .map(({ x, old }) => ({ key: `t:${x.id}`, taskId: x.id, before: !!old, label: x.text, tint: x.color || 'butter', est: old ? old.end - old.start : x.est || 30, meta: x.due || '', prio: prioOf(x), dueAt: x.dueAt ? +new Date(x.dueAt) : null }));
      const dls = S.deadlines.filter((d) => !d.done).map((d) => ({ d, at: new Date(d.due) })).filter(({ d, at }) => at >= t && at <= wk && !plannedAhead(all, { deadlineId: d.id }, tk))
        .sort((a, b) => a.at - b.at)
        .map(({ d, at }) => ({ key: `d:${d.id}`, deadlineId: d.id, before: leftOpen(all, d.id, tk), label: d.title, tint: tintOf(d.course), est: EST[d.kind] || 60, meta: countdown(at, t).text, course: d.course, dueAt: +at }));
      return [...tasks.sort((a, b) => prioRank(a) - prioRank(b)), ...dls];
    }
    // "plan all": anything due within a day first, then high, med, unmarked, low priority, then soonest due (tray order for ties)
    function recommendedOrder(items) {
      const t = +now(), due = (it) => (Number.isFinite(it.dueAt) ? it.dueAt : Infinity);
      const rank = (it) => (due(it) - t <= 864e5 ? 0 : 1 + prioRank(it));
      return [...items].sort((a, b) => rank(a) - rank(b) || due(a) - due(b));
    }
    const blockFromItem = (it, day, start) => ({ kind: 'task', label: it.label, day, start, end: Math.min(DAY_END, start + it.est),
      taskId: it.taskId, deadlineId: it.deadlineId, course: it.course || (it.taskId ? taskOf(it.taskId)?.course : null) || undefined });

    // =====================================================================
    // TIME GRID — vertical day columns. Drag a block to move it (15-min snap, across days; in the one-day schedule, hold it
    // at the left / right edge to turn the day), its bottom edge to resize,
    // drag on empty space to block time off, click an empty slot for the picker. Keyboard: Tab to a block → arrows
    // move, Shift+↑↓ length, Delete removes, Enter keeps, Esc puts back; on the grid itself arrows pick a slot and
    // Enter opens the picker. Every committed change is ONE store action → 'schedule'.
    // =====================================================================
    // Two-finger sideways swipe on a trackpad (a sideways wheel), like a calendar app: one step per swipe, whatever its
    // momentum. Swiping left (content moving left) is "next". preventDefault keeps the browser's own swipe-back away.
    // Round 26 spotted a new swipe inside the old one's momentum; round 29 (Val: "one finger swipe = one switch to the
    // next page", like Google Calendar) found that too eager: momentum's jittery events read as fresh swipes and one
    // swipe flipped two or three pages. Now, once a swipe flips, the rest of that gesture is ignored until it goes quiet,
    // with two exceptions that momentum can't fake: a real push the other way (40px against it), or the same way once the
    // momentum has faded and the (smoothed) speed climbs well past its low point. Momentum only ever slows down.
    function onSwipe(target, step) {
      let acc = 0, locked = false, idle = 0, dir = 0, since = 0, back = 0, ema = 0, low = 0, peak = 0;
      const reset = () => { acc = 0; locked = false; back = 0; };
      const onWheel = (e) => {
        if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
        e.preventDefault();
        clearTimeout(idle); idle = setTimeout(reset, 200);   // the gesture (and its momentum) has ended
        const dx = e.deltaX * (e.deltaMode === 1 ? 16 : 1), a = Math.abs(dx), sg = Math.sign(dx);
        if (locked) {
          back = sg === -dir ? back + a : Math.max(0, back - a);
          ema = ema * .7 + (sg === dir ? a : 0) * .3; peak = Math.max(peak, ema);
          low = ema < peak * .4 ? Math.min(low, ema) : low;   // only counts once the swipe has clearly slowed
          const reversed = back >= 40, again = e.timeStamp - since > 250 && low < peak * .4 && ema > Math.max(14, low * 2.5);
          if (!reversed && !again) return;
          reset();   // a new swipe inside the old one's momentum
        }
        acc += dx;
        if (Math.abs(acc) >= 50) { locked = true; dir = Math.sign(acc); since = e.timeStamp; back = 0; ema = peak = a; low = Infinity; step(dir); acc = 0; }
      };
      target.addEventListener('wheel', onWheel, { passive: false });
      cleanups.push(() => { target.removeEventListener('wheel', onWheel); clearTimeout(idle); });
    }

    let gridSeq = 0;
    function timeGrid({ fixedDay = false, theme = 'paper', label = 'Plan', dropZone = null, onDay = null } = {}) {
      const uid = ++gridSeq;
      let focusDay = todayKey(), anchor = sundayOf(focusDay);   // the week on show starts at anchor; a narrow screen shows the days around focusDay
      let cols = fixedDay ? 1 : 7;
      let dayOff = 0;   // the schedule's day: today + dayOff (round 43: days before today are for looking back)
      let base = todayKey();
      const roll = () => { const t = todayKey(); if (t !== base) { if (dayOff < 0) dayOff -= daysBetween(base, t); base = t; } return dayOff; };   // past midnight, a day you're looking back at stays that day
      const shownDay = () => addDays(todayKey(), roll());
      const past = () => fixedDay && roll() < 0;
      const missed = () => (past() ? missedOn(shownDay(), { blocks: blocks(), tasks: S.tasks, deadlines: S.deadlines, today: todayKey() }) : []);
      let drag = null, kb = null, undo = null, picker = null, labelEdit = null, cursor = null;
      let rendering = false, pending = false, scrolledOnce = false, statusTimer = 0, scrollRaf = 0;
      const els = new Map();   // `${id}@${day}` → element (reused so focus + transitions survive re-renders)
      const ek = (bid, day) => `${bid}@${day}`;

      const helpId = `pl-tg-help-${uid}`, gridHelpId = `pl-tg-ghelp-${uid}`;
      const help = h('p', { class: 'pl-sr', id: helpId, text: `Arrow keys move the block by 15 minutes, left and right by a day. Shift with up or down changes its length. Delete removes it. N moves it to the next day, or from a past day to today. Space checks off a to-do. R repeats it weekly. F2 renames. Enter shows its details, or keeps a move; Escape puts it back.` });
      const helpFixed = h('p', { class: 'pl-sr', id: `${helpId}-fixed`, text: 'Its time comes from a calendar. Enter shows its details. Delete removes it. F2 renames.' });
      const gridHelp = h('p', { class: 'pl-sr', id: gridHelpId, text: `Arrow keys pick a time${fixedDay ? '' : ' and day'}. Enter adds a block there.` });
      const range = h('h3', { class: 'pl-tg-range' });
      const prevBtn = h('button', { class: 'pl-btn pl-btn-ghost', type: 'button', 'aria-label': 'Previous week', title: 'Previous week', text: '‹', onclick: () => shiftWeek(-1) });
      const nextBtn = h('button', { class: 'pl-btn pl-btn-ghost', type: 'button', 'aria-label': 'Next week', title: 'Next week', text: '›', onclick: () => shiftWeek(1) });
      // "today" keeps its place while hidden (.is-here: visibility), so › never moves; pressing it leaves focus on ›
      const todayBtn = h('button', { class: 'pl-btn pl-btn-ink pl-to-today', type: 'button', text: 'today', onclick: () => { focusDay = todayKey(); anchor = sundayOf(focusDay); render(); scrollToNow(); nextBtn.focus({ preventScroll: true }); } });
      const top = fixedDay ? null : h('div', { class: 'pl-tg-top' }, prevBtn, range, nextBtn, todayBtn);
      const pills = h('div', { class: 'pl-tg-pills', role: 'group', 'aria-label': 'Show day' });
      const head = h('div', { class: 'pl-tg-head' });
      const rail = h('div', { class: 'pl-tg-rail', 'aria-hidden': 'true' });
      // the schedule also marks midnight at its foot
      for (let m = DAY_START; m < DAY_END + (fixedDay ? 1 : 0); m += 60) rail.append(h('span', { class: 'pl-tg-hr', style: `--p:${(m - DAY_START) / SPAN}`, text: fmtClock(m) }));
      const body = h('div', { class: 'pl-tg-body' });
      const scroller = h('div', { class: 'pl-tg-scroll', role: 'region', tabindex: '0', 'aria-label': label, 'aria-describedby': gridHelpId }, head, body);
      const statusText = h('span', { class: 'pl-tg-status-t' });
      const undoBtn = h('button', { class: 'pl-btn pl-btn-ink pl-tg-undo', type: 'button', text: 'undo', onclick: doUndo });
      const status = h('div', { class: 'pl-tg-status', role: 'status', hidden: true }, statusText, undoBtn);
      // round 18b: the schedule's edges, shown while a block or chip is carried: held there, the day turns (turnDay)
      const flipL = h('span', { class: 'pl-tg-flip is-l', 'aria-hidden': 'true', text: '‹' }), flipR = h('span', { class: 'pl-tg-flip is-r', 'aria-hidden': 'true', text: '›' });
      const el = h('div', { class: `pl-tg is-${theme}${fixedDay ? ' is-fixed' : ''}` }, help, helpFixed, gridHelp, top, pills, scroller, status, fixedDay ? [flipL, flipR] : null);

      // ---------- days ----------
      const windowDays = () => Array.from({ length: 7 }, (_, i) => addDays(anchor, i));
      const visibleDays = () => {
        if (fixedDay) return [shownDay()];
        const all = windowDays();
        if (cols === 7) return all;
        const i = Math.max(0, all.indexOf(focusDay)), a = clamp(i - 1, 0, 7 - cols);
        return cols === 1 ? [all[i]] : all.slice(a, a + cols);
      };
      function ensureVisible(day) {
        if (fixedDay) return;
        while (day < anchor) anchor = addDays(anchor, -7);
        while (day > addDays(anchor, 6)) anchor = addDays(anchor, 7);
        focusDay = day;
      }
      // the schedule (one day) follows a block moved to another day by keys, put back or undone; drags turn it themselves.
      // No render here: every caller moves the block next, and that render keeps it focused on its new day.
      function showDay(day) {
        if (!fixedDay) return;
        const off = daysBetween(todayKey(), day);
        if (off < 0 || off === dayOff) return;
        dayOff = off; cursor = null; closePicker(false); onDay?.(dayOff);
      }
      function shiftWeek(dw) {
        anchor = addDays(anchor, 7 * dw);
        const off = Math.round((keyDate(focusDay) - keyDate(addDays(anchor, -7 * dw))) / 864e5);
        focusDay = addDays(anchor, clamp(off, 0, 6));
        render();
      }

      // ---------- layout helpers ----------
      function lanes(list) {   // overlapping blocks share a column side by side
        const out = new Map(); let cluster = [], laneEnds = [], end = -1;
        const flush = () => { for (const b of cluster) out.get(b.id).n = laneEnds.length; cluster = []; laneEnds = []; end = -1; };
        for (const b of list) {
          if (cluster.length && b.start >= end) flush();
          let li = laneEnds.findIndex((e) => e <= b.start);
          if (li < 0) { li = laneEnds.length; laneEnds.push(b.end); } else laneEnds[li] = b.end;
          out.set(b.id, { lane: li, n: 1 }); cluster.push(b); end = Math.max(end, b.end);
        }
        flush();
        return out;
      }
      const frac = (m) => (clamp(m, DAY_START, DAY_END) - DAY_START) / SPAN;
      const minuteAt = (y, r) => DAY_START + (y - r.top) / r.height * SPAN;
      const snap = (m) => Math.round(m / SNAP) * SNAP;
      const place = (n, s, e) => { n.style.setProperty('--s', frac(s)); n.style.setProperty('--e', frac(e)); };
      const where = (p) => `${fixedDay ? '' : DOW[keyDate(p.day).getDay()] + ' '}${fmtRange(p.start, p.end)}`;
      const sameP = (a, b) => a.day === b.day && a.start === b.start && a.end === b.end;
      const placement = (b) => ({ day: dayOf(b), start: b.start, end: b.end });
      // round 30: a block's layout follows its height on screen, not its minutes. The schedule shrinks its hours to fit
      // 7am–midnight, so an 80-minute class there is as tall as a 45-minute one on the calendar; sized by minutes it
      // clipped its own name. tiny: one small line · short: name and time on one row · mid: name over time · else 3 lines.
      let hourPx = 0;
      const sizeCls = (n, dur) => {
        const px = dur / 60 * (hourPx || 52), short = fixedDay ? 42 : 38;   // the schedule's names are a size up (13px)
        n.classList.toggle('is-tiny', px < 18); n.classList.toggle('is-short', px < short); n.classList.toggle('is-mid', px >= short && px < 66);
      };
      const colOf = (day) => body.querySelector(`.pl-tg-col[data-day="${day}"]`);
      const elFor = (bid) => { const b = blockById(bid); if (!b) return null; return els.get(ek(bid, dayOf(b))) || [...els.entries()].find(([k]) => k.startsWith(bid + '@'))?.[1] || null; };

      function makeBlock(b) {
        const check = h('button', { class: 'pl-tb-check pl-tb-tool', type: 'button', tabindex: '-1', 'aria-hidden': 'true', title: 'Done' });
        const rep = h('button', { class: 'pl-tb-rep pl-tb-tool', type: 'button', tabindex: '-1', 'aria-hidden': 'true', title: 'Repeat weekly', text: '↻' });
        const del = h('button', { class: 'pl-tb-del pl-tb-tool', type: 'button', tabindex: '-1', 'aria-hidden': 'true', title: 'Delete', text: '×' });
        const nxt = h('button', { class: 'pl-tb-next pl-tb-tool', type: 'button', tabindex: '-1', 'aria-hidden': 'true', title: 'Move to the next day', text: '→' });
        const n = h('div', { class: 'pl-tb', tabindex: '0', role: 'button', 'aria-roledescription': 'movable block', 'aria-haspopup': 'dialog', 'aria-describedby': helpId, 'data-id': b.id },
          check, h('span', { class: 'pl-tb-label' }),
          h('span', { class: 'pl-tb-meta' }, h('span', { class: 'pl-prio-tag pl-tb-prio', hidden: '', 'aria-hidden': 'true' }), h('span', { class: 'pl-tb-time' })),   // round 23: a to-do's priority beside its time
          h('span', { class: 'pl-tb-tools' }, nxt, rep, del),
          h('span', { class: 'pl-tb-grip', 'aria-hidden': 'true' }));
        check.addEventListener('click', () => toggleDone(b.id));
        rep.addEventListener('click', () => toggleRepeat(b.id));
        del.addEventListener('click', () => deleteAt(b.id, n.dataset.day || dayOf(b)));
        nxt.addEventListener('click', () => nextDay(b.id, n.dataset.day || dayOf(b)));
        n.addEventListener('pointerdown', (e) => { if (e.target.closest('.pl-tb-tool, .pl-tb-input, .pl-tb-ask')) return; onDown(e, b.id, e.target.closest('.pl-tb-grip') ? 'resize' : 'move'); });
        n.addEventListener('dblclick', (e) => { const x = blockById(b.id); if (x && !x.taskId && !x.deadlineId && !e.target.closest('.pl-tb-tool, .pl-tb-ask')) startLabel(b.id, false); });
        n.addEventListener('keydown', (e) => onKey(e, b.id));
        n.addEventListener('focus', () => { n.classList.add('is-sel'); if (!rendering && kb?.id !== b.id) { const x = blockById(b.id); kb = x ? { id: b.id, base: placement(x) } : null; } });
        n.addEventListener('blur', () => { if (rendering) return; n.classList.remove('is-sel'); if (kb?.id === b.id) kb = null; });
        n.addEventListener('contextmenu', (e) => { if (drag) e.preventDefault(); });
        return n;
      }
      function paint(n, b, lane, day) {
        const m = nowMin(), tk = todayKey(), dur = b.end - b.start, lbl = blockLabel(b), done = blockDone(b), tint = blockTint(b);
        n.dataset.kind = b.kind; n.dataset.day = day;
        if (tint) n.dataset.tint = tint; else delete n.dataset.tint;
        place(n, b.start, b.end);
        n.style.setProperty('--lane', lane.lane); n.style.setProperty('--lanes', lane.n);
        sizeCls(n, dur);
        n.classList.toggle('is-now', day === tk && m >= b.start && m < b.end);
        n.classList.toggle('is-past', day < tk || (day === tk && m >= b.end));
        n.classList.toggle('is-done', done);
        n.classList.toggle('is-rep', b.repeat === 'weekly');
        const miss = missed().some((x) => x.id === b.id);   // round 43: planned on this past day, still to do
        n.classList.toggle('is-missed', miss);
        if (labelEdit?.bid !== b.id) n.querySelector('.pl-tb-label').textContent = lbl;
        n.querySelector('.pl-tb-time').textContent = fmtRange(b.start, b.end);
        const pr = b.taskId && !done ? prioOf(taskOf(b.taskId)) : null, pt = n.querySelector('.pl-tb-prio');
        if (pt.hidden !== !pr || pt.dataset.prio !== (pr || '')) {
          pt.hidden = !pr; pt.dataset.prio = pr || '';
          pt.replaceChildren(...(pr ? [h('span', { class: 'pl-prio-dot' }), PRIO_WORD[pr]] : []));
        }
        const fixed = !!fixedBy(b);   // round 32: a calendar's block stays where the calendar puts it
        n.classList.toggle('is-cal', fixed);
        n.setAttribute('aria-roledescription', fixed ? 'block' : 'movable block'); n.setAttribute('aria-describedby', fixed ? helpFixed.id : helpId);
        n.querySelector('.pl-tb-rep').setAttribute('aria-pressed', String(b.repeat === 'weekly'));
        n.querySelector('.pl-tb-rep').hidden = past();
        const nxt = n.querySelector('.pl-tb-next');
        nxt.hidden = past() ? !miss : b.repeat === 'weekly'; nxt.textContent = past() ? '→ today' : '→'; nxt.title = past() ? 'Move to today' : 'Move to the next day';   // a weekly block moves as a series (drag / arrows)
        n.setAttribute('aria-label', [lbl, pr ? PRIO_SAY[pr] : '', b.kind === 'blocked' ? 'blocked' : '', done ? 'done' : miss ? 'not done' : '', b.repeat === 'weekly' ? 'every week' : '', dayLong(day), fmtRange(b.start, b.end)].filter(Boolean).join(', '));
        n.title = `${lbl} · ${fmtRange(b.start, b.end)}`;
      }

      function dayHead(day) {
        const d = keyDate(day), tk = todayKey();
        const due = S.deadlines.filter((x) => { const at = new Date(x.due), mm = at.getHours() * 60 + at.getMinutes(); return dayKey(at) === day && (fmtDue(at) === 'end of day' || mm < DAY_START || mm >= DAY_END); });
        return h('div', { class: `pl-tg-dh${day === tk ? ' is-today' : ''}${day < tk ? ' is-before' : ''}` },
          h('span', { class: 'pl-tg-dow', text: day === tk ? 'today' : DOW[d.getDay()] }),
          h('span', { class: 'pl-tg-date', text: d.getDate() }),
          due.length ? h('span', { class: 'pl-tg-due' }, due.map((x) => h('button', { class: `pl-tg-chip${x.done ? ' is-done' : ''}`, type: 'button', 'data-dl': x.id, 'aria-haspopup': 'dialog', onclick: (e) => openCard({ dl: x.id, day }, e.detail === 0), 'data-tint': tintOf(x.course), title: `${x.done ? 'done · ' : ''}${x.title} · due ${fmtDue(new Date(x.due))}` }, `${x.done ? '✓' : '⚑'} ${shortTitle(x)}`))) : null);
      }
      function column(day) {
        const tk = todayKey();
        const col = h('div', { class: `pl-tg-col${day === tk ? ' is-today' : ''}`, role: 'group', 'aria-label': dayLong(day), 'data-day': day });
        for (const x of S.deadlines) {   // timed hard deadlines: a fixed flag line — blocks move around it
          const at = new Date(x.due), mm = at.getHours() * 60 + at.getMinutes();
          if (dayKey(at) !== day || fmtDue(at) === 'end of day' || mm < DAY_START || mm >= DAY_END) continue;
          col.append(h('div', { class: `pl-tg-dl${x.done ? ' is-done' : ''}`, 'data-tint': tintOf(x.course), style: `--p:${frac(mm)}`, },
            h('button', { type: 'button', 'data-dl': x.id, 'aria-haspopup': 'dialog', 'aria-label': `Hard deadline${x.done ? ', done' : ''}: ${x.title}, ${fmtClock(mm)}`, onclick: (e) => openCard({ dl: x.id, day }, e.detail === 0), text: `${x.done ? '✓' : '⚑'} ${shortTitle(x)} · ${fmtClock(mm)}` })));
        }
        const list = blocksOn(day).sort((a, b) => a.start - b.start || b.end - a.end);
        const ln = lanes(list);
        for (const b of list) {
          const k = ek(b.id, day);
          let n = els.get(k);
          if (!n) { n = makeBlock(b); els.set(k, n); }
          paint(n, b, ln.get(b.id), day);
          col.append(n);
        }
        if (day === tk) {
          const m = nowMin();
          if (m >= DAY_START && m < DAY_END) col.append(h('div', { class: 'pl-tg-now', style: `--p:${frac(m)}`, 'aria-hidden': 'true' }));
        }
        return col;
      }

      let slotEl = null;
      function render(force = false) {
        if (drag && !force) { pending = true; return; }   // force: the day turned mid-drag (turnDay)
        pending = false;
        const days = visibleDays(), tk = todayKey();
        el.style.setProperty('--n', days.length);
        el.dataset.cols = String(days.length);
        el.classList.toggle('is-over', past());
        if (top) {
          const a = keyDate(days[0]), z = keyDate(days[days.length - 1]);
          range.textContent = days.length > 1
            ? `${MON[a.getMonth()]} ${a.getDate()} – ${a.getMonth() === z.getMonth() ? '' : MON[z.getMonth()] + ' '}${z.getDate()}`
            : `${DOW[a.getDay()]}, ${MON[a.getMonth()]} ${a.getDate()}`;
          todayBtn.classList.toggle('is-here', anchor === sundayOf(tk) && (cols === 7 || focusDay === tk));
        }
        if (!fixedDay && cols < 7) pills.replaceChildren(...windowDays().map((day) => {
          const d = keyDate(day), n = blocksOn(day).length;
          return h('button', { class: `pl-tg-pill${day === tk ? ' is-today' : ''}`, type: 'button', 'data-day': day, 'aria-pressed': String(days.includes(day)),
            'aria-label': `${dayLong(day)}, ${n} block${n === 1 ? '' : 's'}`, onclick: () => { focusDay = day; render(); } },
          h('span', { class: 'pl-tg-pill-dow', text: DOW[d.getDay()] }), h('span', { class: 'pl-tg-pill-n', text: d.getDate() }));
        }));
        else pills.replaceChildren();
        const act = document.activeElement, focusKey = el.contains(act) && act.classList.contains('pl-tb') ? act.dataset.id : null;
        rendering = true;
        head.replaceChildren(h('div', { class: 'pl-tg-corner', 'aria-hidden': 'true' }), ...days.map(dayHead));
        head.hidden = fixedDay && !head.querySelector('.pl-tg-chip');
        { const hp = body.offsetHeight / (SPAN / 60); if (hp) hourPx = hp; }   // round 30: sizeCls needs the hour's height now, not after a frame
        body.replaceChildren(rail, ...days.map(column));
        const live = new Set(); for (const day of days) for (const b of blocksOn(day)) live.add(ek(b.id, day));
        for (const k of els.keys()) if (!live.has(k)) els.delete(k);
        if (picker) { const c = colOf(picker.day); if (c) c.append(picker.box); else closePicker(false); }
        if (card) paintCard();
        if (cursor) paintCursor();
        if (focusKey) {
          const n = elFor(focusKey);
          if (n?.isConnected) { if (document.activeElement !== n && !labelEdit) n.focus({ preventScroll: true }); keepInView(n); }
        } else if (act && act !== document.activeElement && act.isConnected && el.contains(act)) {   // re-parenting blurs: the picker / a label input
          const sel = act.selectionStart != null ? [act.selectionStart, act.selectionEnd] : null;
          act.focus({ preventScroll: true }); if (sel) act.setSelectionRange(...sel);
        }
        rendering = false;
      }
      function keepInView(n) {
        const r = n.getBoundingClientRect(), s = scroller.getBoundingClientRect(), hh = head.offsetHeight;
        if (r.top < s.top + hh + 4) scroller.scrollTop -= s.top + hh + 4 - r.top;
        else if (r.bottom > s.bottom - 4) scroller.scrollTop += r.bottom - s.bottom + 4;
      }
      function scrollToNow() {
        const m = clamp(nowMin() - 75, DAY_START, DAY_END);
        if (!body.offsetHeight) return false;
        scroller.scrollTop = frac(m) * body.offsetHeight;
        return true;
      }

      // ---------- status + undo (terse) ----------
      function setStatus(text, rec) {
        undo = rec || null;
        statusText.textContent = text;
        status.hidden = false; undoBtn.hidden = !undo;
        clearTimeout(statusTimer); statusTimer = setTimeout(hideStatus, 8000);
      }
      // the status (and its undo) stays up while focus is in it, so focus never drops to the page; 8 s once it leaves
      const hideStatus = () => { if (!status.contains(document.activeElement)) status.hidden = true; };
      status.addEventListener('focusout', (e) => { if (!status.hidden && !status.contains(e.relatedTarget)) { clearTimeout(statusTimer); statusTimer = setTimeout(hideStatus, 8000); } });
      function doUndo() {
        const u = undo; if (!u) return; undo = null;
        if (document.activeElement === undoBtn) queueMicrotask(() => scroller.focus({ preventScroll: true }));   // undo hides itself below
        if (u.type === 'move') { const b = blockById(u.id); if (!b) return; ensureVisible(u.view || u.from.day); showDay(u.view || u.from.day); store.actions.moveBlock(u.id, u.from); if (kb?.id === u.id) kb.base = u.from; announce(`${blockLabel(b)} back to ${where(u.from)}`); }
        else if (u.type === 'add') { const b = store.actions.removeBlock(u.id); if (b) announce(`${blockLabel(b)} removed`); }
        else if (u.type === 'skip') { const b = blockById(u.id); if (!b) return; store.actions.updateBlock(u.id, { skip: (b.skip || []).filter((k) => k !== u.day) }); ensureVisible(u.day); announce(`${blockLabel(b)} restored on ${dayLong(u.day)}`); }
        else if (u.type === 'many') {
          u.ids.forEach((id) => store.actions.removeBlock(id)); (u.moved || []).forEach((m) => store.actions.moveBlock(m.id, m.from));
          const n = u.ids.length + (u.moved?.length || 0); announce(`${n} to-do${n === 1 ? '' : 's'} back where they were`);
        }
        else if (u.type === 'del') { store.actions.addBlock({ ...u.block }); ensureVisible(dayOf(u.block)); announce(`${blockLabel(u.block)} restored`); }
        else if (u.type === 'unplan') { u.blocks.forEach((b) => store.actions.addBlock({ ...b })); const n = u.blocks.length; announce(`${n} to-do${n === 1 ? '' : 's'} back on the day`); }
        setStatus('undone', null);
      }
      /** Round 32: a calendar sets this block's time: say so instead of moving it. Returns true when it did. */
      function refuse(b) {
        if (past()) { setStatus('that day is over, so its plan stays put', null); announce('That day is over, so its plan stays put.'); return true; }
        const by = fixedBy(b); if (!by) return false;
        setStatus(`set in ${by}`, null); announce(`${blockLabel(b)} is set in ${by}.`);
        return true;
      }
      function commit(id, from, to, how, viewDay = to.day) {
        if (sameP(from, to)) return;
        ensureVisible(viewDay); showDay(viewDay);
        store.actions.moveBlock(id, to);
        const b = blockById(id), resized = from.start === to.start && from.day === to.day;
        const verb = !resized ? 'moved' : to.end > from.end ? 'longer' : 'shorter';
        const back = how === 'key' && kb?.id === id ? kb.base : from;
        setStatus(`${verb} · ${where(to)}`, { type: 'move', id, from: back, view: addDays(viewDay, -daysBetween(back.day, to.day)) });
        if (b) announce(resized ? `${blockLabel(b)} now ${fmtRange(to.start, to.end)}, ${fmtDur(to.end - to.start)}.` : `${blockLabel(b)} moved to ${dayLong(to.day)}, ${fmtRange(to.start, to.end)}.`);
      }
      function addBlock(fields, verb = 'added') {
        const b = store.actions.addBlock(fields);
        ensureVisible(b.day);
        setStatus(`${verb} · ${blockLabel(b)} · ${where(placement(b))}`, { type: 'add', id: b.id });
        announce(`${blockLabel(b)} added, ${dayLong(b.day)}, ${fmtRange(b.start, b.end)}.`);
        return b;
      }
      function removeBlock(bid, verb = 'removed') {
        const had = elFor(bid)?.contains(document.activeElement);
        const b = store.actions.removeBlock(bid); if (!b) return;
        setStatus(`${verb} · ${blockLabel(b)}`, { type: 'del', block: { ...b } });
        announce(`${blockLabel(b)} ${verb}.`);
        if (had) { cursor = { day: dayOf(b), start: b.start }; scroller.focus({ preventScroll: true }); paintCursor(); }
      }
      // a weekly block: delete this week's copy (a skipped date on the series) or the whole series
      let ask = null;
      function closeAsk(refocus) {
        const a = ask; if (!a) return; ask = null;
        a.box.remove(); a.n.classList.remove('is-asking');
        if (refocus && a.n.isConnected) a.n.focus({ preventScroll: true });
      }
      // → / N: same time on the next day; the view stays where it is (undo in the status line)
      function nextDay(bid, view) {
        const b = blockById(bid); if (!b) return;
        if (past() && missed().some((x) => x.id === bid)) { moveToToday([b]); elFor(bid)?.focus({ preventScroll: true }); return; }
        if (refuse(b) || b.repeat === 'weekly') return;
        const from = placement(b);
        if (kb?.id === bid) kb.base = from;
        commit(bid, from, { ...from, day: addDays(from.day, 1) }, 'next', view);
        const n = elFor(bid);   // still on screen (the week view): keep it focused; else undo, so the keyboard isn't stranded
        (n?.isConnected ? n : undoBtn).focus({ preventScroll: true });
      }
      /** Round 43: plan a past day's to-dos again, in today's next free times. The old blocks stay, so that day keeps its plan. */
      function moveToToday(list) {
        const tk = todayKey(), ids = []; let left = 0;
        const items = list.map((b) => { const t = b.taskId ? taskOf(b.taskId) : null, d = b.deadlineId ? deadlineOf(b.deadlineId) : null;
          return { taskId: b.taskId, deadlineId: b.deadlineId, course: b.course, label: blockLabel(b), est: b.end - b.start, prio: prioOf(t), dueAt: t?.dueAt ? +new Date(t.dueAt) : d ? +new Date(d.due) : null }; });
        for (const it of recommendedOrder(items)) {
          if (plannedAhead(blocks(), it, tk)) continue;   // it was on that day twice
          const slot = nextFree(it.est, tk, AUTO_START, AUTO_GAP);
          if (slot) ids.push(store.actions.addBlock(blockFromItem(it, slot.day, slot.start)).id); else left++;
        }
        if (!ids.length) { if (left) { setStatus('no free time this week', null); announce('No free time in the next seven days.'); } return 0; }
        const at = ids.map((id) => blockById(id)), when = (b) => `${dayOf(b) === tk ? 'today' : DOW[keyDate(dayOf(b)).getDay()]} ${fmtRange(b.start, b.end)}`;
        const later = at.filter((b) => dayOf(b) !== tk).length, n = ids.length;
        const msg = n === 1 ? `${blockLabel(at[0])} · ${when(at[0])}` : `${n} to-dos moved to today${later ? ` · ${later} on later days` : ''}${left ? ` · ${left} didn’t fit` : ''}`;
        setStatus(msg, { type: 'many', ids, moved: [] });
        announce(`${n === 1 ? `${blockLabel(at[0])} planned ${when(at[0])}` : msg}. Undo takes ${n === 1 ? 'it' : 'them'} back off.`);
        return n;
      }
      function deleteAt(bid, day) {
        const b = blockById(bid); if (!b) return;
        if (b.repeat !== 'weekly') { removeBlock(bid); return; }
        const n = els.get(ek(bid, day)); if (!n) { removeBlock(bid); return; }
        closeAsk(false);
        const one = h('button', { class: 'pl-tb-ask-b', type: 'button', text: 'this week' });
        const all = h('button', { class: 'pl-tb-ask-b', type: 'button', text: 'all weeks' });
        const box = h('div', { class: 'pl-tb-ask', role: 'group', 'aria-label': `Delete ${blockLabel(b)}` }, one, all);
        box.addEventListener('pointerdown', (e) => e.stopPropagation());
        box.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.key === 'Escape') { e.preventDefault(); closeAsk(true); }
          else if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); (document.activeElement === one ? all : one).focus(); }
        });
        box.addEventListener('focusout', (e) => { if (!rendering && !box.contains(e.relatedTarget)) closeAsk(false); });
        one.addEventListener('click', () => {
          const x = blockById(bid); closeAsk(false); if (!x) return;
          store.actions.updateBlock(bid, { skip: [...new Set([...(x.skip || []), day])] });
          setStatus(`removed · ${blockLabel(x)} · ${DOW[keyDate(day).getDay()]} ${keyDate(day).getDate()}`, { type: 'skip', id: bid, day });
          announce(`${blockLabel(x)} removed on ${dayLong(day)}. Other weeks stay.`);
          cursor = { day, start: x.start }; scroller.focus({ preventScroll: true }); paintCursor();
        });
        all.addEventListener('click', () => { closeAsk(false); n.focus({ preventScroll: true }); removeBlock(bid); });
        n.classList.add('is-asking'); n.append(box);
        ask = { n, box, bid };
        one.focus({ preventScroll: true });
        announce('Delete this week only, or all weeks?');
      }
      function toggleDone(bid) {
        const b = blockById(bid); if (!b) return;
        if (b.taskId && !taskOf(b.taskId)) { const gone = !anyTask(b.taskId); setStatus(gone ? 'that to-do was deleted' : 'it’s in the desk drawer', null); announce(gone ? 'That to-do was deleted.' : `${blockLabel(b)} is archived in the desk drawer.`); return; }
        if (b.taskId) store.actions.toggleTask(b.taskId);   // the post-it + its pad line follow ('tasks'); task:done for the ice
        else store.actions.updateBlock(bid, { done: !b.done });
        announce(`${blockLabel(b)} ${blockDone(blockById(bid) || b) ? 'done' : 'not done'}.`);
      }
      function toggleRepeat(bid) {
        const b = blockById(bid); if (!b || refuse(b)) return;
        store.actions.updateBlock(bid, { repeat: b.repeat === 'weekly' ? undefined : 'weekly' });
        const on = blockById(bid)?.repeat === 'weekly';
        setStatus(on ? `every ${DAYNAME[keyDate(dayOf(b)).getDay()]}` : 'one-off', null);
        announce(on ? `${blockLabel(b)} repeats every ${DAYNAME[keyDate(dayOf(b)).getDay()]}.` : `${blockLabel(b)} no longer repeats.`);
      }

      // ---------- inline label (new blocked time, F2 / double-click to rename) ----------
      function startLabel(bid, isNew) {
        if (labelEdit) finishLabel(true);
        closeCard();
        const n = elFor(bid), b = blockById(bid); if (!n || !b) return;
        const inp = h('input', { class: 'pl-tb-input', type: 'text', maxlength: '40', placeholder: 'busy', 'aria-label': 'Label', value: b.label || '' });
        n.classList.add('is-editing'); n.append(inp);
        labelEdit = { bid, inp, isNew };
        inp.addEventListener('pointerdown', (e) => e.stopPropagation());
        inp.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.key === 'Enter') { e.preventDefault(); finishLabel(true); }
          else if (e.key === 'Escape') { e.preventDefault(); finishLabel(false); }
        });
        inp.addEventListener('blur', () => { if (!rendering) finishLabel(true); });
        inp.focus({ preventScroll: true }); inp.select();
      }
      function finishLabel(save) {
        const L = labelEdit; if (!L) return; labelEdit = null;
        const n = elFor(L.bid), b = blockById(L.bid), v = L.inp.value.trim();
        L.inp.remove(); n?.classList.remove('is-editing');
        if (!b) return;
        if (!save && L.isNew) {   // Esc on fresh blocked time: never mind
          store.actions.removeBlock(L.bid); undo = null; status.hidden = true; announce('Cancelled.');
          scroller.focus({ preventScroll: true }); return;
        }
        if (save && v !== (b.label || '')) { store.actions.updateBlock(L.bid, { label: v }); if (L.isNew) statusText.textContent = `added · ${v || 'busy'} · ${where(placement(b))}`; }
        else render();
        const m = elFor(L.bid); if (m && document.activeElement !== m && (!document.activeElement || document.activeElement === document.body || el.contains(document.activeElement))) m.focus({ preventScroll: true });
      }

      // ---------- picker: an empty slot → a to-do from the tray, or free text (blocked time) ----------
      function openPicker(day, start) {
        closePicker(false);
        if (past()) { refuse(null); return; }
        const col = colOf(day); if (!col) return;
        start = clamp(start, DAY_START, DAY_END - SNAP);
        const back = document.activeElement;
        const items = trayItems().slice(0, 6);
        const inp = h('input', { class: 'pl-pick-in', type: 'text', maxlength: '40', placeholder: 'busy', 'aria-label': `Block off ${fmtClock(start)}` });
        const box = h('div', { class: 'pl-pick', role: 'dialog', 'aria-label': `Add at ${dayLong(day)} ${fmtClock(start)}`, style: `--p:${frac(start)}` },
          h('p', { class: 'pl-pick-t', 'aria-hidden': 'true', text: `${fixedDay ? '' : DOW[keyDate(day).getDay()] + ' '}${fmtClock(start)}` }),
          items.map((it) => h('button', { class: 'pl-pick-it', type: 'button', 'data-tint': it.tint, onclick: () => { closePicker(false); addBlock(blockFromItem(it, day, start), 'scheduled'); focusBlockSoon(); } },
            h('span', { class: 'pl-chip-dot', 'aria-hidden': 'true' }), h('span', { class: 'pl-pick-l', text: it.label }))),
          inp);
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); const v = inp.value.trim(); closePicker(false); addBlock({ kind: 'blocked', label: v, day, start, end: Math.min(DAY_END, start + 60) }); focusBlockSoon(); }
        });
        box.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.key === 'Escape') { e.preventDefault(); closePicker(true); }
          else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            const f = [...box.querySelectorAll('button, input')], i = f.indexOf(document.activeElement);
            if (i < 0 || (e.target === inp && e.key === 'ArrowDown')) return;
            e.preventDefault(); f[clamp(i + (e.key === 'ArrowDown' ? 1 : -1), 0, f.length - 1)].focus();
          }
        });
        box.addEventListener('pointerdown', (e) => e.stopPropagation());
        box.classList.toggle('is-up', start > DAY_END - 240);
        col.append(box);
        picker = { box, day, start, back };
        (box.querySelector('.pl-pick-it') || inp).focus({ preventScroll: true });
        requestAnimationFrame(() => { const r = box.getBoundingClientRect(), s = scroller.getBoundingClientRect(); if (r.bottom > s.bottom) scroller.scrollTop += r.bottom - s.bottom + 8; else if (r.top < s.top + head.offsetHeight) scroller.scrollTop -= s.top + head.offsetHeight - r.top + 8; });
      }
      function closePicker(refocus) {
        const p = picker; if (!p) return; picker = null;
        p.box.remove();
        if (refocus) (p.back?.isConnected ? p.back : scroller).focus({ preventScroll: true });
      }
      // ---------- round 38: an event's card (click, tap or Enter): beside it on a big screen, a sheet at the foot of a phone.
      // A popover, so it sits over the grid's clipping and inside the full-screen dialog too. ----------
      let card = null;   // { id | dl, day, box, sig }
      const row = (k, ...v) => h('div', { class: 'pl-ev-row' }, h('dt', { text: k }), h('dd', {}, ...v));
      const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer', text });
      /** Plain words with their web links made clickable. */
      const linked = (s) => s.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]'])/).map((t, i) => { const u = i % 2 ? safeUrl(t) : null; return u ? link(u.href, t) : t; });
      const anchorOf = (c) => (c.dl ? el.querySelector(`[data-dl="${c.dl}"]`) : els.get(ek(c.id, c.day)) || elFor(c.id));
      function openCard(at, focus = false) {
        closePicker(false); closeAsk(false); closeCard();
        const box = h('div', { class: 'pl-ev', popover: 'manual', role: 'dialog', tabindex: '-1' });
        for (const ev of ['pointerdown', 'wheel']) box.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });   // a sideways scroll here isn't a swipe to another week
        box.addEventListener('focusout', (e) => { if (card?.box === box && !card.painting && e.relatedTarget && !box.contains(e.relatedTarget)) closeCard(); });
        el.append(box); card = { ...at, box };
        box.showPopover?.();
        paintCard();
        if (focus) card?.box.focus({ preventScroll: true });
      }
      function closeCard(refocus) {
        const c = card; if (!c) return; card = null;
        c.box.remove();
        if (refocus) (anchorOf(c) || scroller).focus({ preventScroll: true });
      }
      function paintCard() {
        const c = card, b = c.id && blockById(c.id), d = c.dl ? deadlineOf(c.dl) : b?.deadlineId ? deadlineOf(b.deadlineId) : null, n = anchorOf(c);
        if (!(b || (c.dl && d)) || !n) { closeCard(); return; }
        if (b && n.dataset.day) c.day = n.dataset.day;
        const t = b?.taskId ? taskOf(b.taskId) : null, title = b ? blockLabel(b) : d.title, done = b ? blockDone(b) : !!d.done;
        const cls = S.courses.find((x) => x.id === (b?.course || d?.course)), src = (c.dl ? d : b.src ? b : d)?.src;
        const more = detailsOf(src?.key) || {}, from = src?.key.startsWith('google:') ? 'google calendar' : src?.key.startsWith('canvas:') ? 'canvas' : null;
        const at = d && new Date(d.due), p = t && prioOf(t);
        const sig = JSON.stringify([b, d, t, more, c.day, missed().length]);
        if (sig !== c.sig) {
          c.sig = sig;
          const had = c.box.contains(document.activeElement) && document.activeElement !== c.box ? document.activeElement.dataset.act : null;
          const act = (name, text, onclick, more2 = {}) => h('button', { class: 'pl-btn pl-btn-ink', type: 'button', 'data-act': name, text, onclick, ...more2 });
          const toggle = b ? () => toggleDone(b.id) : () => store.actions.setDeadlineDone(d.id, !d.done);
          c.box.setAttribute('aria-label', title); c.box.dataset.tint = (b ? blockTint(b) : tintOf(d.course)) || '';
          c.painting = true;
          c.box.replaceChildren(...[
            h('button', { class: 'pl-ev-x', type: 'button', 'data-act': 'close', 'aria-label': 'Close', onclick: () => closeCard(true) }, h('span', { 'aria-hidden': 'true', text: '×' })),
            h('h4', { class: `pl-ev-t${done ? ' is-done' : ''}`, text: title }),
            b ? h('p', { class: 'pl-ev-when' }, `${dayLong(c.day)} · ${fmtRange(b.start, b.end)}`, h('span', { text: ` · ${fmtDur(b.end - b.start)}` })) : h('p', { class: 'pl-ev-when', text: `due ${dayLong(dayKey(at))} · ${fmtDue(at)}` }),
            h('dl', { class: 'pl-ev-rows' },
              b?.repeat === 'weekly' ? row('repeats', `every ${DAYNAME[keyDate(c.day).getDay()]}${b.until ? ` until ${dayLong(b.until)}` : ''}`) : null,
              cls ? row('class', cls.title && cls.title !== cls.code ? `${cls.code} · ${cls.title}` : cls.code) : null,
              b && at ? row('due', `${dayLong(dayKey(at))} · ${fmtDue(at)}`) : null,
              t?.due ? row('due', t.due) : null,
              p ? row('priority', PRIO_WORD[p].toLowerCase()) : null,
              more.where ? row('where', ...linked(more.where)) : null,
              from ? row('from', from) : null),
            more.words ? h('p', { class: 'pl-ev-words' }, ...linked(more.words)) : null,
            h('div', { class: 'pl-ev-acts' },
              more.url ? h('a', { class: 'pl-btn pl-btn-gold', href: more.url, target: '_blank', rel: 'noopener noreferrer', 'data-act': 'open', text: from === 'canvas' ? 'open in canvas' : 'open link' }) : null,
              b && missed().some((x) => x.id === b.id) ? act('today', 'move to today', () => { closeCard(true); nextDay(b.id, c.day); }, { class: 'pl-btn pl-btn-gold' }) : null,
              act('done', done ? 'not done' : 'done', toggle),
              b && !b.taskId && !b.deadlineId ? act('rename', 'rename', () => startLabel(b.id, false)) : null,
              b ? act('delete', 'delete', () => { const day = c.day; closeCard(true); deleteAt(b.id, day); }) : null)].filter(Boolean));
          if (had) (c.box.querySelector(`[data-act="${had}"]`) || c.box).focus({ preventScroll: true });
          c.painting = false;
        }
        placeCard();
      }
      function placeCard() {
        if (!card) return;
        const n = anchorOf(card), { box } = card, phone = innerWidth <= 640;
        box.classList.toggle('is-sheet', phone);
        if (phone) { box.style.left = box.style.top = ''; return; }
        if (!n?.getClientRects().length) { closeCard(); return; }
        const r = n.getBoundingClientRect(), w = box.offsetWidth, hh = box.offsetHeight, gap = 10, edge = 12;
        const x = r.right + gap + w <= innerWidth - edge ? r.right + gap : r.left - gap - w >= edge ? r.left - gap - w : clamp(r.left, edge, innerWidth - edge - w);
        const beside = x >= r.right || x + w <= r.left;
        const y = beside ? r.top : r.bottom + gap + hh <= innerHeight - edge ? r.bottom + gap : r.top - gap - hh;
        box.style.left = `${x}px`; box.style.top = `${clamp(y, edge, Math.max(edge, innerHeight - edge - hh))}px`;
      }
      listen(document, 'scroll', (e) => { if (card && !card.box.contains(e.target)) placeCard(); }, { capture: true, passive: true });
      listen(window, 'resize', placeCard);
      listen(window, 'hashchange', () => closeCard());   // another page: don't wait there unseen
      listen(document, 'pointerdown', (e) => { if (card && !card.box.contains(e.target) && !e.target.closest?.(`[data-id="${card.id}"], [data-dl="${card.dl}"]`)) closeCard(); });
      listen(document, 'keydown', (e) => { if (card && e.key === 'Escape' && !drag) { e.preventDefault(); e.stopPropagation(); closeCard(card.box.contains(document.activeElement)); } }, true);

      let lastAdded = null;
      const focusBlockSoon = () => { lastAdded = S.blocks[S.blocks.length - 1]?.id; const n = lastAdded && elFor(lastAdded); if (n) { n.focus({ preventScroll: true }); keepInView(n); } };   // rendered synchronously by 'schedule'
      listen(document, 'pointerdown', (e) => { if (picker && !picker.box.contains(e.target)) closePicker(false); });

      // ---------- keyboard slot cursor on the grid ----------
      function paintCursor() {
        if (!cursor) { slotEl?.remove(); return; }
        const col = colOf(cursor.day); if (!col) { slotEl?.remove(); return; }
        slotEl ||= h('div', { class: 'pl-tg-slot', 'aria-hidden': 'true' });
        slotEl.style.setProperty('--s', frac(cursor.start)); slotEl.style.setProperty('--e', frac(cursor.start + 30));
        slotEl.dataset.t = fmtClock(cursor.start);
        if (slotEl.parentElement !== col) col.append(slotEl);
      }
      scroller.addEventListener('focus', (e) => {
        if (e.target !== scroller) return;
        if (!cursor) { const d = visibleDays(), day = d.includes(todayKey()) ? todayKey() : d[0]; cursor = { day, start: clamp(Math.ceil(nowMin() / 30) * 30, DAY_START, DAY_END - 30) }; }
        paintCursor();
      });
      scroller.addEventListener('blur', () => { slotEl?.remove(); cursor = null; });
      scroller.addEventListener('keydown', (e) => {
        if (e.target !== scroller || !cursor || e.metaKey || e.ctrlKey || e.altKey) return;
        let { day, start } = cursor;
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') start = clamp(start + (e.key === 'ArrowUp' ? -SNAP : SNAP), DAY_START, DAY_END - SNAP);
        else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !fixedDay) { day = addDays(day, e.key === 'ArrowLeft' ? -1 : 1); ensureVisible(day); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPicker(day, start); return; }
        else return;
        e.preventDefault();
        cursor = { day, start };
        if (!colOf(day)) render(); else paintCursor();
        if (slotEl) keepInView(slotEl);
        announce(`${fixedDay ? '' : dayLong(day) + ', '}${fmtClock(start)}${isFree(day, start, start + SNAP) ? '' : ', taken'}`);
      });

      // ---------- pointer: blocks (move / resize), empty space (block off / picker), tray chips (schedule) ----------
      let ghost = null;
      const winOn = () => { window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp); window.addEventListener('keydown', onDragKey, true); };
      function onDown(e, id, mode) {
        if (e.button > 0 || drag) return;
        const b = blockById(id), n = e.currentTarget; if (!b || !n) return;
        if (mode === 'resize' || e.pointerType === 'mouse') e.preventDefault();
        if (mode === 'resize') e.stopPropagation();
        const r = n.parentElement.getBoundingClientRect(), at = minuteAt(e.clientY, r);
        const day = n.dataset.day || dayOf(b);
        drag = { id, mode, n, pid: e.pointerId, touch: e.pointerType === 'touch', sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY,
          lifted: false, grab: mode === 'move' ? at - b.start : at - b.end, origin: { day, start: b.start, end: b.end }, base: placement(b), target: null, timer: 0, off0: dayOff };
        if (drag.touch && mode === 'move') drag.timer = setTimeout(lift, 280);
        winOn();
      }
      function onColDown(e) {
        if (e.button > 0 || drag || labelEdit) return;
        const col = e.target.closest('.pl-tg-col');
        if (!col || e.target.closest('.pl-tb, .pl-pick, .pl-tg-dl')) return;
        if (picker) { closePicker(false); return; }
        if (card || past()) return;   // the press only closes the card; a past day takes nothing new
        if (e.pointerType === 'mouse') e.preventDefault();
        const r = col.getBoundingClientRect(), at = clamp(Math.floor(minuteAt(e.clientY, r) / SNAP) * SNAP, DAY_START, DAY_END - SNAP);
        drag = { mode: 'create', col, day: col.dataset.day, anchor: at, pid: e.pointerId, touch: e.pointerType === 'touch', sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, lifted: false, target: null, timer: 0 };
        if (drag.touch) drag.timer = setTimeout(lift, 320);
        winOn();
      }
      body.addEventListener('pointerdown', onColDown);
      // a chip from the tray (schedule view) → dragged onto the grid
      function dragIn(e, item, chip, onClick) {
        if (e.button > 0 || drag) return;
        if (e.pointerType === 'mouse') e.preventDefault();
        drag = { mode: 'new', item, chip, onClick, pid: e.pointerId, touch: e.pointerType === 'touch', sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, lifted: false, target: null, timer: 0, off0: dayOff };
        if (drag.touch) drag.timer = setTimeout(lift, 280);
        winOn();
      }
      function mkGhost(kind, lbl, tint) {
        ghost = h('div', { class: 'pl-tb is-ghost', 'data-kind': kind, 'aria-hidden': 'true' }, h('span', { class: 'pl-tb-label', text: lbl }), h('span', { class: 'pl-tb-time' }), h('span', { class: 'pl-tb-tag' }));
        if (tint) ghost.dataset.tint = tint;
        ghost.style.setProperty('--lane', 0); ghost.style.setProperty('--lanes', 1);
      }
      function lift() {
        if (!drag || drag.lifted) return;
        if ((drag.mode === 'move' || drag.mode === 'resize') && refuse(blockById(drag.id))) { endDrag().n.focus({ preventScroll: true }); if (pending) render(); return; }
        drag.lifted = true; closeCard();
        el.classList.add('is-dragging', drag.mode === 'resize' ? 'is-dragging-resize' : 'is-dragging-move');
        if (drag.mode === 'move') { drag.n.classList.add('is-from'); const b = blockById(drag.id); mkGhost(b.kind, blockLabel(b), blockTint(b)); }
        else if (drag.mode === 'create') mkGhost('blocked', 'busy');
        else if (drag.mode === 'new') { drag.chip.classList.add('is-lifted'); mkGhost('task', drag.item.label, drag.item.tint); document.documentElement.classList.add('pl-carrying'); }
        else { drag.n.classList.add('is-resizing'); drag.n.append(h('span', { class: 'pl-tb-tag is-below', 'aria-hidden': 'true' })); }
        if (fixedDay && (drag.mode === 'move' || drag.mode === 'new')) { el.classList.add('is-turning'); paintFlips(); }
        if (drag.touch && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(8);
        update();
        if (!scrollRaf) scrollRaf = requestAnimationFrame(autoscroll);
      }
      function onMove(e) {
        if (!drag || e.pointerId !== drag.pid) return;
        drag.x = e.clientX; drag.y = e.clientY;
        if (!drag.lifted) {
          const dist = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy);
          if (drag.touch && drag.mode !== 'resize') { if (dist > 8) endDrag(); return; }   // a swipe: let the page scroll
          if (dist < (drag.mode === 'resize' ? 2 : 5)) return;
          lift(); return;
        }
        update();
      }
      function colAt(x) {
        let best = null, bd = Infinity;
        for (const c of body.querySelectorAll('.pl-tg-col')) { const r = c.getBoundingClientRect(); const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0; if (d < bd) { bd = d; best = c; } }
        return best;
      }
      function pillAt(x, y) {
        if (el.dataset.cols === '7' || fixedDay) return null;
        for (const p of pills.children) { const r = p.getBoundingClientRect(); if (x >= r.left && x <= r.right && y >= r.top - 6 && y <= r.bottom + 6) return p; }
        return null;
      }
      const inside = (r, x, y, pad = 0) => x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
      const overZone = (x, y) => { const z = dropZone?.(); return z && z.getClientRects().length && inside(z.getBoundingClientRect(), x, y, 6) ? z : null; };
      function showGhost(col, day, start, end, elsewhere, tagPrefix = '') {
        if (ghost.parentElement !== col) col.append(ghost);
        place(ghost, start, end); sizeCls(ghost, end - start);
        ghost.classList.toggle('is-elsewhere', !!elsewhere);
        ghost.querySelector('.pl-tb-time').textContent = fmtRange(start, end);
        const tag = ghost.querySelector('.pl-tb-tag');
        tag.classList.toggle('is-below', start < DAY_START + 45);
        tag.textContent = `${tagPrefix}${fmtRange(start, end)}`;
      }
      function update() {
        const d = drag; if (!d?.lifted) return;
        if (d.mode === 'move' || d.mode === 'new') {
          const zone = d.mode === 'move' && blockById(d.id)?.kind === 'task' ? overZone(d.x, d.y) : null;
          dropZone?.()?.classList.toggle('is-drop', !!zone);
          const pill = pillAt(d.x, d.y);
          for (const p of pills.children) p.classList.toggle('is-drop', p === pill);
          const sr = scroller.getBoundingClientRect();
          if (inside(sr, d.x, d.y) && d.x > sr.left + FLIP_EDGE && d.x < sr.right - FLIP_EDGE) d.entered = true;   // been over the day itself
          armFlip(d, zone ? 0 : flipSideAt(d, sr));
          if (zone || (d.mode === 'new' && !pill && !inside(sr, d.x, d.y))) { d.target = zone ? 'zone' : null; ghost.remove(); return; }
          const col = colAt(d.x); if (!col) return;
          const r = col.getBoundingClientRect();
          const dur = d.mode === 'new' ? d.item.est : d.origin.end - d.origin.start;
          const grab = d.mode === 'new' ? Math.min(15, dur / 2) : d.grab;
          const keep = d.mode === 'move' && pill;   // a pill = same time, other day
          const start = keep ? d.origin.start : clamp(snap(minuteAt(d.y, r) - grab), DAY_START, DAY_END - Math.min(dur, SPAN));
          const end = Math.min(DAY_END, start + dur);
          const day = pill ? pill.dataset.day : col.dataset.day;
          d.target = { day, start, end };
          const from = d.mode === 'move' ? d.origin.day : null;
          showGhost(col, day, start, end, !!pill && day !== col.dataset.day, day !== (from || col.dataset.day) || (pill && day !== col.dataset.day) ? DOW[keyDate(day).getDay()] + ' · ' : '');
        } else if (d.mode === 'create') {
          const r = d.col.getBoundingClientRect(), m = clamp(snap(minuteAt(d.y, r)), DAY_START, DAY_END);
          const start = Math.min(d.anchor, m), end = Math.max(d.anchor + SNAP, m);
          d.target = { day: d.day, start, end };
          showGhost(d.col, d.day, start, end, false);
          ghost.querySelector('.pl-tb-tag').textContent = `${fmtRange(start, end)} · ${fmtDur(end - start)}`;
        } else {
          const r = d.n.parentElement.getBoundingClientRect(), o = d.origin;
          const end = clamp(snap(minuteAt(d.y, r) - d.grab), o.start + SNAP, DAY_END);
          d.target = { day: d.base.day, start: o.start, end };
          place(d.n, o.start, end); sizeCls(d.n, end - o.start);
          d.n.querySelector('.pl-tb-time').textContent = fmtRange(o.start, end);
          const tag = d.n.querySelector('.pl-tb-tag'); if (tag) tag.textContent = `ends ${fmtClock(end)} · ${fmtDur(end - o.start)}`;
        }
      }
      // round 18b: carry a block (or a chip) to the schedule's left or right edge and hold it there: the day turns back or
      // forward, and again every FLIP_AGAIN while it stays, so it can go to any day. Never before today. A chip from the
      // tray only once it has been over the day (crossing the edge on its way in doesn't count). Esc turns back too.
      const FLIP_EDGE = 44, FLIP_OUT = 80, FLIP_WAIT = 600, FLIP_AGAIN = 1000;   // the first turn is quick, then one a second
      function flipSideAt(d, s) {
        if (!fixedDay || d.y < s.top || d.y > s.bottom || (d.mode === 'new' && !d.entered)) return 0;
        if (d.x <= s.left + FLIP_EDGE && d.x >= s.left - FLIP_OUT) return dayOff > 0 ? -1 : 0;
        if (d.x >= s.right - FLIP_EDGE && d.x <= s.right + FLIP_OUT) return 1;
        return 0;
      }
      function armFlip(d, side) {
        if (!fixedDay || side === (d.flipSide || 0)) return;
        d.flipSide = side; clearTimeout(d.flipTimer); d.flipTimer = 0;
        flipL.classList.toggle('is-armed', side < 0); flipR.classList.toggle('is-armed', side > 0);
        if (side) d.flipTimer = setTimeout(() => turnDay(d), d.turned ? FLIP_AGAIN : FLIP_WAIT);
      }
      function paintFlips() {
        flipL.classList.toggle('is-off', dayOff === 0);
        flipL.style.top = flipR.style.top = `${scroller.offsetTop}px`;
        flipL.style.height = flipR.style.height = `${scroller.offsetHeight}px`;
      }
      function turnDay(d) {
        if (drag !== d || !d.flipSide || dayOff + d.flipSide < 0) return;
        const dir = d.flipSide;
        dayOff += dir; d.turned = true; cursor = null; closePicker(false);
        render(true); onDay?.(dayOff); paintFlips();
        body.classList.remove('is-turn-next', 'is-turn-prev'); void body.offsetWidth;
        body.classList.add(dir > 0 ? 'is-turn-next' : 'is-turn-prev');
        announce(dayLong(shownDay()));
        d.flipSide = 0; update();   // still at the edge: arms the next turn
      }
      function autoscroll() {
        scrollRaf = 0;
        if (!drag?.lifted) return;
        const s = scroller.getBoundingClientRect(), topY = s.top + head.offsetHeight, edge = 40;
        let v = 0;
        const inX = drag.x >= s.left && drag.x <= s.right;
        if (!inX || ((drag.mode === 'move' || drag.mode === 'new') && pillAt(drag.x, drag.y))) v = 0;
        else if (drag.y < topY + edge && drag.y > s.top - 60) v = -Math.ceil((topY + edge - drag.y) / 4);
        else if (drag.y > s.bottom - edge && drag.y < s.bottom + 60) v = Math.ceil((drag.y - (s.bottom - edge)) / 4);
        if (v) { const before = scroller.scrollTop; scroller.scrollTop += clamp(v, -18, 18); if (scroller.scrollTop !== before) update(); }
        else {   // near the panel's own edges (a chip carried from the tray on a phone): scroll the panel, not just the grid
          const p = drag.outer ||= outerScroller();
          const pr = p === document.scrollingElement ? { top: 0, bottom: innerHeight } : p.getBoundingClientRect(), pe = 48;
          let pv = 0;
          // only once the pointer has travelled that way (a chip held in the sticky tray sits at the top edge already)
          if (drag.y < pr.top + pe && drag.y < drag.sy - 24) pv = -Math.ceil((pr.top + pe - drag.y) / 4);
          else if (drag.y > pr.bottom - pe && drag.y > drag.sy + 24) pv = Math.ceil((drag.y - (pr.bottom - pe)) / 4);
          if (pv) { const before = p.scrollTop; p.scrollTop += clamp(pv, -18, 18); if (p.scrollTop !== before) update(); }
        }
        scrollRaf = requestAnimationFrame(autoscroll);
      }
      function outerScroller() {
        for (let x = el.parentElement; x && x !== document.body; x = x.parentElement) {
          const oy = getComputedStyle(x).overflowY;
          if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && x.scrollHeight > x.clientHeight + 1) return x;
        }
        return document.scrollingElement || document.documentElement;
      }
      function endDrag() {
        const d = drag; if (!d) return null;
        clearTimeout(d.timer); clearTimeout(d.flipTimer);
        drag = null;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        window.removeEventListener('keydown', onDragKey, true);
        cancelAnimationFrame(scrollRaf); scrollRaf = 0;
        ghost?.remove(); ghost = null;
        d.n?.classList.remove('is-from', 'is-resizing');
        d.n?.querySelector('.pl-tb-tag')?.remove();
        d.chip?.classList.remove('is-lifted');
        document.documentElement.classList.remove('pl-carrying');
        dropZone?.()?.classList.remove('is-drop');
        el.classList.remove('is-dragging', 'is-dragging-move', 'is-dragging-resize', 'is-turning');
        flipL.classList.remove('is-armed'); flipR.classList.remove('is-armed');
        for (const p of pills.children) p.classList.remove('is-drop');
        return d;
      }
      function onUp(e) {
        if (!drag || e.pointerId !== drag.pid) return;
        const d = endDrag(), up = e.type === 'pointerup';
        if (!d.lifted) {   // a plain click / tap
          if (up) {
            if (d.mode === 'move' || d.mode === 'resize') { d.n.focus({ preventScroll: true }); if (card?.id === d.id && card.day === d.origin.day) closeCard(); else openCard({ id: d.id, day: d.origin.day }); }
            else if (d.mode === 'create') openPicker(d.day, d.anchor);
            else if (d.mode === 'new') d.onClick?.();
          }
          if (pending) render();
          return;
        }
        if (!up || !d.target) { render(); return; }
        if (d.mode === 'create') { const b = addBlock({ kind: 'blocked', label: '', ...d.target }); startLabel(b.id, true); }
        else if (d.mode === 'new') { addBlock(blockFromItem(d.item, d.target.day, d.target.start), 'scheduled'); focusBlockSoon(); }
        else if (d.target === 'zone') removeBlock(d.id, 'unscheduled');
        else if (d.mode === 'move') {
          const to = { ...d.target };
          if (!sameP(d.origin, to)) {   // a weekly block keeps its series: shift `day` by the same number of days
            const shift = Math.round((keyDate(to.day) - keyDate(d.origin.day)) / 864e5);
            commit(d.id, d.base, { ...to, day: addDays(d.base.day, shift) }, 'drag', to.day);
          } else render();
        } else if (!sameP(d.base, d.target)) commit(d.id, d.base, d.target, 'drag');
        else render();
        if (pending) render();
      }
      function onDragKey(e) {
        if (e.key !== 'Escape' || !drag) return;
        e.preventDefault(); e.stopPropagation();
        const d = endDrag();
        if (d?.turned && dayOff !== d.off0) { dayOff = d.off0; onDay?.(dayOff); }   // back to the day it started on
        render();
        if (d?.lifted) announce('Cancelled.');
      }
      // after the hold on touch, stop the page from scrolling under the finger
      listen(document, 'touchmove', (e) => { if (drag?.lifted) e.preventDefault(); }, { passive: false });

      // ---------- keyboard on a block ----------
      function onKey(e, id) {
        if (e.target !== e.currentTarget || e.altKey || e.metaKey || e.ctrlKey) return;
        const b = blockById(id); if (!b) return;
        const cur = placement(b), dur = b.end - b.start, occ = e.currentTarget.dataset.day || cur.day;
        if (!kb || kb.id !== id) kb = { id, base: cur };
        if (e.key.startsWith('Arrow') && (fixedBy(b) || past())) { e.preventDefault(); refuse(b); return; }
        let to = null, view = occ;   // a weekly copy in a later week: the series shifts, the view stays on this week
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          const dm = e.key === 'ArrowUp' ? -SNAP : SNAP;
          if (e.shiftKey) to = { ...cur, end: clamp(b.end + dm, b.start + SNAP, DAY_END) };
          else { const s = clamp(b.start + dm, DAY_START, DAY_END - dur); to = { ...cur, start: s, end: s + dur }; }
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          const dd = e.key === 'ArrowLeft' ? -1 : 1;
          if (fixedDay && dayOff + dd < 0) { e.preventDefault(); announce('It can’t go before today.'); return; }   // the schedule follows it (showDay)
          to = { ...cur, day: addDays(cur.day, dd) }; view = addDays(occ, dd);
        } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteAt(id, occ); return; }
        else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); nextDay(id, occ); return; }
        else if (e.key === 'F2') { if (!b.taskId && !b.deadlineId) { e.preventDefault(); startLabel(id, false); } return; }
        else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); toggleRepeat(id); return; }
        else if (e.key === ' ' && b.kind === 'task') { e.preventDefault(); toggleDone(id); return; }
        else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (sameP(kb.base, cur)) { openCard({ id, day: occ }, true); return; }   // nothing to keep: show its details
          kb.base = cur;
          announce(`Kept ${blockLabel(b)}: ${dayLong(cur.day)}, ${fmtRange(cur.start, cur.end)}.`);
          return;
        } else if (e.key === 'Escape') {
          if (sameP(kb.base, cur)) return;   // nothing to put back: Escape keeps its usual meaning
          e.preventDefault();
          const base = kb.base;
          ensureVisible(addDays(occ, -daysBetween(base.day, cur.day))); showDay(addDays(occ, -daysBetween(base.day, cur.day)));
          store.actions.moveBlock(id, base);
          undo = null; status.hidden = true;
          announce(`Put ${blockLabel(b)} back: ${dayLong(base.day)}, ${fmtRange(base.start, base.end)}.`);
          return;
        } else return;
        e.preventDefault();
        if (sameP(to, cur)) {
          const up = e.key === 'ArrowUp';
          announce(e.shiftKey ? (up ? 'Shortest: 15 minutes.' : 'Ends at midnight.') : (up ? 'Start of the day.' : 'End of the day.'));
          return;
        }
        commit(id, cur, to, 'key', view);
      }

      // ---------- columns follow the width: 7 days when there is room, 3, or one day + day pills ----------
      const ro = 'ResizeObserver' in window ? new ResizeObserver(() => {
        const w = el.clientWidth; if (!w) return;
        const want = fixedDay ? 1 : w >= 640 ? 7 : w >= 400 ? 3 : 1;
        if (want !== cols) { cols = want; render(); }
        if (!scrolledOnce) scrolledOnce = scrollToNow();
      }) : null;
      if (ro) { ro.observe(el); cleanups.push(() => ro.disconnect()); }
      // round 28: the day's header height (it grows with deadline chips), so the schedule's CSS can size the hours to fit
      // 7am–midnight in the space it has (planner.css: .pl-sched .pl-tg --hour)
      const hro = 'ResizeObserver' in window ? new ResizeObserver(() => { if (el.getClientRects().length) el.style.setProperty('--tg-head', `${head.offsetHeight}px`); }) : null;
      if (hro) { hro.observe(head); cleanups.push(() => hro.disconnect()); }
      // round 30: the hour's height on screen, for sizeCls (the schedule's hours change with the window)
      const bro = 'ResizeObserver' in window ? new ResizeObserver(() => {
        const hp = body.offsetHeight / (SPAN / 60);
        if (hp && Math.abs(hp - hourPx) > .5) { hourPx = hp; render(); }
      }) : null;
      if (bro) { bro.observe(body); cleanups.push(() => bro.disconnect()); }
      onSwipe(el, (d) => {
        if (drag) return;
        if (fixedDay) { api.setDay(dayOff + d); return; }
        if (cols === 7) { shiftWeek(d); return; }
        ensureVisible(addDays(focusDay, d * cols)); render();
      });
      cleanups.push(store.on('schedule', render), store.on('tasks', render), () => { endDrag(); clearTimeout(statusTimer); });
      render();
      const api = {
        el, render, dragIn,
        placeNext(item) {   // tray chip click / Enter: the next free stretch from now (or from the shown day)
          const slot = nextFree(item.est, fixedDay ? shownDay() : todayKey(), AUTO_START, AUTO_GAP);
          if (!slot) { setStatus('no free time this week', null); announce('No free time in the next seven days.'); return null; }
          const b = addBlock(blockFromItem(item, slot.day, slot.start), 'scheduled');
          const n = elFor(b.id); if (n) keepInView(n);
          return b;
        },
        shown() {
          if (!scrolledOnce) scrolledOnce = scrollToNow();
          const hp = body.offsetHeight / (SPAN / 60); if (hp && Math.abs(hp - hourPx) > .5) render();   // round 30: built while hidden
        },
        // every item, in order, into the next free stretches from the shown day; one undo takes them all back off.
        // round 18b: today's to-dos whose time passed unchecked come along too (Val: "always in the present and on"),
        // in the same order as the new ones; nothing lands before now (nextFree), busy time and checked ones stay put.
        leftovers: () => blocksOn(todayKey()).filter((b) => b.kind === 'task' && b.repeat !== 'weekly' && dayOf(b) === todayKey() && !blockDone(b) && b.end <= nowMin()),
        placeAll(items) {
          const from = fixedDay ? shownDay() : todayKey(), ids = [], moved = [];
          const old = api.leftovers().map((b) => { const t = b.taskId ? taskOf(b.taskId) : null;
            return { blockId: b.id, est: b.end - b.start, prio: prioOf(t), dueAt: t?.dueAt ? +new Date(t.dueAt) : b.deadlineId ? +new Date(deadlineOf(b.deadlineId)?.due) : null }; });
          let left = 0;
          for (const it of recommendedOrder([...old, ...items])) {
            const slot = nextFree(it.est, from, AUTO_START, AUTO_GAP);
            if (!slot) { left++; continue; }
            if (it.blockId) { const b = blockById(it.blockId); moved.push({ id: it.blockId, from: placement(b) }); store.actions.moveBlock(it.blockId, slot); }
            else ids.push(store.actions.addBlock(blockFromItem(it, slot.day, slot.start)).id);
          }
          const all = [...ids, ...moved.map((m) => m.id)];
          if (!all.length) { setStatus('no free time this week', null); announce('No free time in the next seven days.'); return 0; }
          const later = all.filter((id) => dayOf(blockById(id) || {}) !== from).length;
          const n = all.length, msg = `planned ${n} to-do${n === 1 ? '' : 's'}${moved.length ? ` · ${moved.length} from earlier` : ''}${later ? ` · ${later} on later days` : ''}${left ? ` · ${left} didn’t fit` : ''}`;
          setStatus(msg, { type: 'many', ids, moved });
          announce(`${msg}. Undo takes them back off.`);
          const first = elFor(all[0]); if (first) keepInView(first);
          return n;
        },
        // round 23: "undo all", the inverse of plan all: every planned to-do on the shown day goes back to the tray.
        // Blocked time, events, checked-off to-dos and weekly repeats stay; one undo puts them all back.
        planned: () => blocksOn(fixedDay ? shownDay() : todayKey()).filter((b) => b.kind === 'task' && b.repeat !== 'weekly' && dayOf(b) === (fixedDay ? shownDay() : todayKey()) && !blockDone(b)),
        unplanAll() {
          const gone = api.planned().map((b) => store.actions.removeBlock(b.id)).filter(Boolean);
          if (!gone.length) return 0;
          const n = gone.length, msg = `took ${n} to-do${n === 1 ? '' : 's'} off the day`;
          setStatus(msg, { type: 'unplan', blocks: gone.map((b) => ({ ...b })) });
          announce(`${msg}. Undo puts them back.`);
          return n;
        },
        day: shownDay, past, missed,
        moveAll: () => moveToToday(missed()),
        moveOne: (bid) => { const b = blockById(bid); return b ? moveToToday([b]) : 0; },
        dayOffset: roll,
        setDay(off) {   // schedule only: 0 = today, 1 = tomorrow, -1 = yesterday…
          off = Math.max(-BACK, Math.round(off));
          if (off === dayOff) return false;
          dayOff = off; cursor = null; closePicker(false); closeCard(); render();
          if (dayOff) scroller.scrollTop = 0; else scrollToNow();
          onDay?.(dayOff);
          return true;
        },
      };
      return api;
    }

    // =====================================================================
    // CALENDAR — the week (vertical, movable blocks, blocked time, fixed deadlines) or the month at a glance
    // =====================================================================
    function buildCal() {
      const base = now();
      let vy = base.getFullYear(), vm = base.getMonth();
      let hl = { id: null, key: null };
      let view = 'week', monthReady = false;
      const monthTitle = h('h3', { class: 'pl-cal-month', 'aria-live': 'polite' });
      const prev = h('button', { class: 'pl-btn pl-btn-ghost', type: 'button', 'aria-label': 'Previous month', title: 'Previous month', text: '‹', onclick: () => shift(-1) });
      const next = h('button', { class: 'pl-btn pl-btn-ghost', type: 'button', 'aria-label': 'Next month', title: 'Next month', text: '›', onclick: () => shift(1) });
      const toMonth = h('button', { class: 'pl-btn pl-btn-ink pl-to-today', type: 'button', text: 'today' });   // back to this month (wired in buildCal)
      const grid = h('div', { class: 'pl-cal-grid', role: 'grid', 'aria-label': 'Month' });
      const list = h('ol', { class: 'pl-dl-list', 'aria-label': 'Hard deadlines, soonest first' });
      const legend = h('ul', { class: 'pl-legend', 'aria-label': 'Course colours' },
        [...S.courses.map((c) => h('li', {}, h('span', { class: 'pl-chip-dot', 'data-tint': tintOf(c.id), 'aria-hidden': 'true' }), c.code)),
          h('li', {}, h('span', { class: 'pl-chip-dot', 'data-tint': 'rose', 'aria-hidden': 'true' }), 'admin')]);
      const week = timeGrid({ theme: 'paper', label: 'Week' });
      const viewBtns = ['week', 'month'].map((v) => h('button', { class: 'pl-seg-btn', type: 'button', 'data-v': v, 'aria-pressed': String(v === view), text: v, onclick: () => setView(v) }));
      const pins = () => [h('span', { class: 'pl-pin pl-pin-l', 'aria-hidden': 'true' }), h('span', { class: 'pl-pin pl-pin-r', 'aria-hidden': 'true' })];
      const weekPaper = h('div', { class: 'pl-cal-paper pl-week-paper' }, pins(), week.el);
      const monthPaper = h('div', { class: 'pl-cal-paper pl-month-paper', hidden: true }, pins(),
        h('div', { class: 'pl-cal-top' }, prev, monthTitle, next, toMonth),
        h('div', { class: 'pl-cal-dow', 'aria-hidden': 'true' }, DOW.map((d) => h('span', { text: d.slice(0, 2) }))),
        grid, legend);
      // add a deadline: a small form on the card (open by itself while the list is empty)
      const KINDS = ['hw', 'lab', 'exam', 'admin', 'other'];
      const fTitle = h('input', { class: 'pl-f-in', type: 'text', name: 'title', required: true, maxlength: '120', autocomplete: 'off', placeholder: 'what’s due', 'aria-label': 'What’s due' });
      const fDate = h('input', { class: 'pl-f-in', type: 'date', name: 'date', required: true, 'aria-label': 'Due date' });
      const fTime = h('input', { class: 'pl-f-in', type: 'time', name: 'time', 'aria-label': 'Due time (empty = end of day)' });
      const fCourse = h('select', { class: 'pl-f-in', name: 'course', 'aria-label': 'Class' },
        h('option', { value: '', text: 'no class' }), S.courses.map((c) => h('option', { value: c.id, text: c.code })));
      const fKind = h('select', { class: 'pl-f-in', name: 'kind', 'aria-label': 'Kind' }, KINDS.map((k) => h('option', { value: k, text: k })));
      const fMsg = h('p', { class: 'pl-f-msg', id: 'pl-f-msg', role: 'status', 'aria-live': 'polite' });
      const fCancel = h('button', { class: 'pl-btn pl-btn-ink', type: 'button', text: 'cancel', onclick: () => openForm(false) });
      const form = h('form', { class: 'pl-dl-form', hidden: true, 'aria-label': 'Add a deadline', novalidate: true },
        fTitle, h('div', { class: 'pl-f-row' }, fDate, fTime), h('div', { class: 'pl-f-row' }, fCourse, fKind),
        h('div', { class: 'pl-f-row pl-f-acts' }, fMsg, fCancel, h('button', { class: 'pl-btn pl-btn-gold', type: 'submit', text: 'add' })));
      const addBtn = h('button', { class: 'pl-btn pl-btn-ink pl-dl-add', type: 'button', 'aria-expanded': 'false', text: '+ add', onclick: () => openForm(form.hidden, true) });
      // "EE 180 · HW 2" picks EE 180 by itself (only while no class has been chosen by hand)
      let courseTouched = false;
      const norm = (x) => x.toLowerCase().replace(/\s+/g, '');
      fTitle.addEventListener('input', () => {
        if (courseTouched) return;
        const t = norm(fTitle.value), c = S.courses.find((x) => t.startsWith(norm(x.code)));
        if ((c?.id || '') !== fCourse.value) { fCourse.value = c?.id || ''; fCourse.dispatchEvent(new Event('change')); }
      });
      fCourse.addEventListener('input', () => { courseTouched = true; });
      fCourse.addEventListener('change', () => { if (!fCourse.value && fKind.value !== 'exam') fKind.value = 'admin'; else if (fCourse.value && fKind.value === 'admin') fKind.value = 'hw'; });
      function openForm(open, focus = false) {
        form.hidden = !open; addBtn.setAttribute('aria-expanded', String(open)); addBtn.hidden = open;
        if (open) {
          if (!fDate.value) fDate.value = dayKey(now());
          if (!fCourse.value && fKind.value === 'hw') fKind.value = 'admin';
          flag(null, '');
          if (focus) fTitle.focus();
        } else if (focus !== false) addBtn.focus({ preventScroll: true });
      }
      /** Mark one field as the problem (or none) and say why, tied to the field for screen readers. */
      function flag(field, text) {
        for (const f of [fTitle, fDate]) {
          if (f === field) { f.setAttribute('aria-invalid', 'true'); f.setAttribute('aria-describedby', 'pl-f-msg'); }
          else { f.removeAttribute('aria-invalid'); f.removeAttribute('aria-describedby'); }
        }
        fMsg.textContent = text;
      }
      fTitle.addEventListener('input', () => { if (fTitle.value.trim() && fTitle.hasAttribute('aria-invalid')) flag(null, ''); });
      fDate.addEventListener('input', () => { if (fDate.value && fDate.hasAttribute('aria-invalid')) flag(null, ''); });
      form.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.deadlines.length) { e.preventDefault(); e.stopPropagation(); openForm(false); addBtn.focus(); } });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const title = fTitle.value.trim();
        if (!title) { flag(fTitle, 'name it first'); fTitle.focus(); return; }
        if (!fDate.value) { flag(fDate, 'pick a date'); fDate.focus(); return; }
        const [y, m, d] = fDate.value.split('-').map(Number);
        const [hh, mm] = fTime.value ? fTime.value.split(':').map(Number) : [23, 59];
        const dl = store.actions.addDeadline({ title, due: new Date(y, m - 1, d, hh, mm), course: fCourse.value || null, kind: fKind.value });
        if (!dl) { flag(fDate, 'that date doesn’t work'); fDate.focus(); return; }
        announce(`Added ${dl.title}.`);
        fTitle.value = ''; fTime.value = ''; flag(null, ''); courseTouched = false;
        fTitle.focus();   // ready for the next one; Esc or cancel closes the form
      });
      // round 31: a second tab on the card: recurring events (a lecture, a section, practice). Each weekday picked becomes a
      // weekly block (repeat: 'weekly') on the schedule and the week; one series = the blocks added together (block.series).
      const REP_KINDS = [['light', 'event'], ['class', 'class'], ['deep', 'study'], ['rest', 'rest']];
      const rTitle = h('input', { class: 'pl-f-in', type: 'text', name: 'rtitle', maxlength: '120', autocomplete: 'off', placeholder: 'what repeats', 'aria-label': 'What repeats' });
      const rDays = [1, 2, 3, 4, 5, 6, 0].map((w) => h('button', { class: 'pl-rep-day', type: 'button', 'data-w': w, 'aria-pressed': 'false', 'aria-label': DAYNAME[w], text: DOW[w].slice(0, 2),
        onclick: (e) => { const b = e.currentTarget; b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); if (rDayBox.hasAttribute('aria-invalid')) rFlag(null, ''); } }));
      const rDayBox = h('div', { class: 'pl-rep-days', role: 'group', 'aria-label': 'Every' }, rDays);
      const rStart = h('input', { class: 'pl-f-in', type: 'time', name: 'rstart', step: '300', 'aria-label': 'Starts' });
      const rEnd = h('input', { class: 'pl-f-in', type: 'time', name: 'rend', step: '300', 'aria-label': 'Ends' });
      const rCourse = h('select', { class: 'pl-f-in', name: 'rcourse', 'aria-label': 'Class' },
        h('option', { value: '', text: 'no class' }), S.courses.map((c) => h('option', { value: c.id, text: c.code })));
      const rKind = h('select', { class: 'pl-f-in', name: 'rkind', 'aria-label': 'Kind' }, REP_KINDS.map(([v, t]) => h('option', { value: v, text: t })));
      const rMsg = h('p', { class: 'pl-f-msg', id: 'pl-r-msg', role: 'status', 'aria-live': 'polite' });
      const rForm = h('form', { class: 'pl-dl-form', hidden: true, 'aria-label': 'Add a recurring event', novalidate: true },
        rTitle, rDayBox, h('div', { class: 'pl-f-row' }, rStart, rEnd), h('div', { class: 'pl-f-row' }, rCourse, rKind),
        h('div', { class: 'pl-f-row pl-f-acts' }, rMsg, h('button', { class: 'pl-btn pl-btn-ink', type: 'button', text: 'cancel', onclick: () => openRep(false) }),
          h('button', { class: 'pl-btn pl-btn-gold', type: 'submit', text: 'add' })));
      const rAdd = h('button', { class: 'pl-btn pl-btn-ink pl-dl-add pl-rep-add', type: 'button', 'aria-expanded': 'false', text: '+ add', onclick: () => openRep(rForm.hidden, true) });
      const repList = h('ol', { class: 'pl-dl-list pl-rep-list', 'aria-label': 'Recurring events' });
      let rCourseTouched = false, gone = null, goneT = 0;
      rTitle.addEventListener('input', () => {
        if (rTitle.value.trim() && rTitle.hasAttribute('aria-invalid')) rFlag(null, '');
        if (rCourseTouched) return;
        const t = norm(rTitle.value), c = S.courses.find((x) => t.startsWith(norm(x.code)));
        if ((c?.id || '') !== rCourse.value) { rCourse.value = c?.id || ''; rKind.value = c ? 'class' : 'light'; }
      });
      rCourse.addEventListener('input', () => { rCourseTouched = true; if (rCourse.value && rKind.value === 'light') rKind.value = 'class'; });
      const toMin = (v) => { const [hh, mm] = v.split(':').map(Number); return hh * 60 + mm; };
      const toVal = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      let rLen = 60;   // an hour by default; moving the start carries the end along, keeping the length last set
      rStart.addEventListener('change', () => {
        if (rStart.value) rEnd.value = toVal(Math.min(24 * 60 - 5, toMin(rStart.value) + rLen));
        if (rStart.hasAttribute('aria-invalid')) rFlag(null, '');
      });
      rEnd.addEventListener('change', () => { if (rStart.value && rEnd.value && toMin(rEnd.value) > toMin(rStart.value)) rLen = toMin(rEnd.value) - toMin(rStart.value); });
      rEnd.addEventListener('input', () => { if (rEnd.hasAttribute('aria-invalid')) rFlag(null, ''); });
      function rFlag(field, text) {
        for (const f of [rTitle, rDayBox, rStart, rEnd]) {
          if (f === field) { f.setAttribute('aria-invalid', 'true'); f.setAttribute('aria-describedby', 'pl-r-msg'); }
          else { f.removeAttribute('aria-invalid'); f.removeAttribute('aria-describedby'); }
        }
        rMsg.textContent = text;
      }
      function openRep(open, focus = false) {
        rForm.hidden = !open; rAdd.setAttribute('aria-expanded', String(open)); rAdd.hidden = open;
        if (open) {
          if (!rDays.some((b) => b.getAttribute('aria-pressed') === 'true')) rDays.find((b) => +b.dataset.w === now().getDay()).setAttribute('aria-pressed', 'true');
          rFlag(null, '');
          if (focus) rTitle.focus();
        } else if (focus !== false) rAdd.focus({ preventScroll: true });
      }
      rForm.addEventListener('keydown', (e) => { if (e.key === 'Escape' && series().length) { e.preventDefault(); e.stopPropagation(); openRep(false); rAdd.focus(); } });
      rForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const label = rTitle.value.trim(), ws = rDays.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => +b.dataset.w);
        if (!label) { rFlag(rTitle, 'name it first'); rTitle.focus(); return; }
        if (!ws.length) { rFlag(rDayBox, 'pick a day'); rDays[0].focus(); return; }
        if (!rStart.value) { rFlag(rStart, 'pick a start time'); rStart.focus(); return; }
        const start = toMin(rStart.value), end = rEnd.value ? toMin(rEnd.value) : start + 60;
        if (end <= start) { rFlag(rEnd, 'it ends before it starts'); rEnd.focus(); return; }
        const sid = `s${Date.now().toString(36)}`, today = todayKey();
        for (const w of ws) {   // the first one is this week's (today counts), then every week after
          const day = addDays(today, (w - keyDate(today).getDay() + 7) % 7);
          store.actions.addBlock({ kind: rKind.value, label, day, start, end, repeat: 'weekly', series: sid, ...(rCourse.value ? { course: rCourse.value } : {}) });
        }
        announce(`Added ${label}, every ${daysSay(ws)}.`);
        rTitle.value = ''; rFlag(null, ''); rCourseTouched = false;
        rTitle.focus();
      });
      const WEEKDAYS = [1, 2, 3, 4, 5];
      const daysSay = (ws, short = false) => {
        const s = [...new Set(ws)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
        if (s.length === 7) return short ? 'every day' : 'day';
        if (s.length === 5 && WEEKDAYS.every((w) => s.includes(w))) return short ? 'weekdays' : 'weekday';
        return s.map((w) => (short ? DOW[w] : DAYNAME[w])).join(short ? ', ' : ' and ');
      };
      /** Every weekly block, gathered into series: added together, or (made weekly on the schedule) the same name and time. */
      function series() {
        const by = new Map();
        for (const b of blocks()) {
          if (b.repeat !== 'weekly' || (b.until && b.until < todayKey())) continue;   // round 32: a finished class leaves the list
          const k = b.series || `${blockLabel(b)}|${b.start}|${b.end}|${b.course || ''}`;
          if (!by.has(k)) by.set(k, { key: k, label: blockLabel(b), start: b.start, end: b.end, course: b.course, kind: b.kind, tint: blockTint(b), ids: [], ws: [] });
          const g = by.get(k); g.ids.push(b.id); g.ws.push(keyDate(dayOf(b)).getDay());
        }
        return [...by.values()].sort((a, b) => ((Math.min(...a.ws.map((w) => (w + 6) % 7)) - Math.min(...b.ws.map((w) => (w + 6) % 7))) || a.start - b.start));
      }
      function renderRep() {
        const all = series(), out = [];
        if (gone) out.push(h('li', { class: 'pl-rep-gone' }, h('span', {}, h('s', { text: gone.label }), ' removed'),
          h('button', { class: 'pl-rep-undo', type: 'button', text: 'undo', 'aria-label': `Undo removing ${gone.label}`, onclick: undoGone })));
        if (!all.length && !gone) {
          out.push(h('li', { class: 'pl-dl-empty' }, 'nothing repeats yet'));
          if (tab === 'rep' && rForm.hidden) openRep(true);
        }
        for (const g of all) {
          const c = course(g.course), kindWord = REP_KINDS.find(([v]) => v === g.kind)?.[1] || (g.kind === 'task' ? 'to-do' : g.kind === 'blocked' ? 'busy' : g.kind);
          const li = h('li', { 'data-key': g.key },
            h('span', { class: 'pl-rep-row', 'data-kind': g.kind, ...(g.tint ? { 'data-tint': g.tint } : {}) },
              h('span', { class: 'pl-dl-bar', 'aria-hidden': 'true' }),
              h('span', { class: 'pl-dl-main' },
                h('span', { class: 'pl-dl-name', text: g.label }),
                h('span', { class: 'pl-dl-when', text: `${daysSay(g.ws, true)} · ${fmtRange(g.start, g.end)}` })),
              h('span', { class: 'pl-dl-side' }, h('span', { class: 'pl-kind pl-rep-kind', text: c ? c.code : kindWord }))),
            h('button', { class: 'pl-rep-x', type: 'button', title: 'Remove', 'aria-label': `Remove ${g.label}, every ${daysSay(g.ws)} ${fmtRange(g.start, g.end)}`,
              onclick: () => removeSeries(g) }, h('span', { 'aria-hidden': 'true', text: '×' })));
          out.push(li);
        }
        repList.replaceChildren(...out);
      }
      function removeSeries(g) {
        const list0 = series(), i = list0.findIndex((x) => x.key === g.key);
        const saved = g.ids.map((bid) => ({ ...blockById(bid) })).filter((b) => b.id);
        clearTimeout(goneT);
        gone = { label: g.label, blocks: saved };
        goneT = setTimeout(() => { gone = null; const had = repList.contains(document.activeElement); renderRep(); if (had) (repList.querySelector('.pl-rep-x') || rAdd).focus({ preventScroll: true }); }, 8000);
        saved.forEach((b) => store.actions.removeBlock(b.id));   // 'schedule' → renderRep
        announce(`Removed ${g.label}.`);
        const nxt = repList.querySelectorAll('.pl-rep-x')[Math.min(i, list0.length - 2)];
        (nxt || repList.querySelector('.pl-rep-undo') || rAdd).focus({ preventScroll: true });
      }
      function undoGone() {
        if (!gone) return;
        const g = gone; gone = null; clearTimeout(goneT);
        g.blocks.forEach((b) => store.actions.addBlock(b));
        announce(`${g.label} is back.`);
        repList.querySelector('.pl-rep-x')?.focus({ preventScroll: true });
      }
      cleanups.push(store.on('schedule', renderRep), () => clearTimeout(goneT));

      // the two tabs: arrow keys move between them (and show the one they land on), Home / End jump
      let tab = 'dl';
      const tabs = [['dl', 'hard deadlines'], ['rep', 'recurring']].map(([k, t]) => h('button', {
        class: 'pl-dl-tab', type: 'button', role: 'tab', id: `pl-tab-${k}`, 'aria-controls': `pl-pane-${k}`, 'aria-selected': String(k === tab),
        tabindex: k === tab ? '0' : '-1', 'data-tab': k, text: t, onclick: () => setTab(k) }));
      const tablist = h('div', { class: 'pl-dl-tabs', role: 'tablist', 'aria-label': 'Due dates and weekly events' }, tabs);
      tablist.addEventListener('keydown', (e) => {
        const i = tabs.findIndex((b) => b.dataset.tab === tab);
        const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]; if (j == null) return;
        e.preventDefault(); e.stopPropagation();
        const k = tabs[(j + tabs.length) % tabs.length].dataset.tab; setTab(k); tabs.find((b) => b.dataset.tab === k).focus();
      });
      const paneDl = h('div', { class: 'pl-dl-pane', role: 'tabpanel', id: 'pl-pane-dl', 'aria-labelledby': 'pl-tab-dl' }, form, list);
      const paneRep = h('div', { class: 'pl-dl-pane', role: 'tabpanel', id: 'pl-pane-rep', 'aria-labelledby': 'pl-tab-rep', hidden: true }, rForm, repList);
      const adds = h('span', { class: 'pl-dl-adds', 'data-tab': tab }, addBtn, rAdd);
      function setTab(k) {
        tab = k; adds.dataset.tab = k;
        tabs.forEach((b) => { const on = b.dataset.tab === k; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
        paneDl.hidden = k !== 'dl'; paneRep.hidden = k !== 'rep';
        if (k === 'rep') renderRep();
      }
      const cork = h('div', { class: 'pl-cork', 'data-view': view }, weekPaper, monthPaper,
        h('div', { class: 'pl-dl-card' },
          h('span', { class: 'pl-pin pl-pin-c', 'aria-hidden': 'true' }),
          h('div', { class: 'pl-dl-headrow' }, tablist, adds), paneDl, paneRep));
      const sec = h('section', { class: 'pl-view pl-cal', 'data-sub': 'calendar', 'aria-label': 'Calendar' },
        viewHead('calendar', h('div', { class: 'pl-seg', role: 'group', 'aria-label': 'View' }, viewBtns)), cork);

      function setView(v) {
        view = v; cork.dataset.view = v;
        viewBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
        if (v === 'month' && !monthReady) { monthReady = true; renderGrid(); }   // the month grid is built on first look
        monthPaper.hidden = v !== 'month'; weekPaper.hidden = v !== 'week';
        if (v === 'week') week.shown();
      }
      // round 25: M shows the month, W the week, wherever focus is on the calendar (not while typing, not with a modifier)
      viewBtns.forEach((b) => b.setAttribute('aria-keyshortcuts', b.dataset.v === 'month' ? 'M' : 'W'));
      listen(document, 'keydown', (e) => {
        if (current !== 'calendar' || e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const t = e.target; if (t?.isContentEditable || t?.closest?.('input, textarea, select')) return;
        const v = { m: 'month', w: 'week' }[e.key?.toLowerCase()]; if (!v) return;
        e.preventDefault();
        if (v !== view) { setView(v); announce(`${v} view`); }
      });
      const deadlines = () => S.deadlines.map((d) => ({ ...d, at: new Date(d.due) })).sort((a, b) => a.at - b.at);
      onSwipe(monthPaper, (d) => shift(d));
      function shift(dm) { vm += dm; if (vm < 0) { vm = 11; vy--; } if (vm > 11) { vm = 0; vy++; } renderGrid(); }
      toMonth.addEventListener('click', () => { const t = now(); vy = t.getFullYear(); vm = t.getMonth(); renderGrid(); next.focus({ preventScroll: true }); });

      function renderGrid() {
        monthTitle.textContent = `${MONTH[vm]} ${vy}`;
        { const t = now(); toMonth.classList.toggle('is-here', vy === t.getFullYear() && vm === t.getMonth()); }
        const first = new Date(vy, vm, 1), start = new Date(vy, vm, 1 - first.getDay());
        const days = new Date(vy, vm + 1, 0).getDate();
        const weeks = Math.ceil((first.getDay() + days) / 7);
        const byKey = new Map();
        for (const d of deadlines()) { const k = dateKey(d.at); if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(d); }
        const todayK = dateKey(now());
        const rows = [];
        for (let w = 0; w < weeks; w++) {
          const row = h('div', { class: 'pl-cal-row', role: 'row' });
          for (let i = 0; i < 7; i++) {
            const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + i);
            const k = dateKey(day), items = byKey.get(k) || [], inMonth = day.getMonth() === vm;
            const label = `${DOW[day.getDay()]} ${MON[day.getMonth()]} ${day.getDate()}${items.length ? ': ' + items.map((x) => (x.done ? `${x.title} (done)` : x.title)).join(', ') : ''}`;
            const cell = h(items.length ? 'button' : 'div', {
              class: `pl-day${inMonth ? '' : ' is-out'}${k === todayK ? ' is-today' : ''}${items.length ? ' has-dl' : ''}${items.some((x) => x.kind === 'exam' && !x.done) ? ' has-exam' : ''}${hl.key === k ? ' is-hl' : ''}`,
              role: 'gridcell', 'data-key': k, 'aria-label': label, type: items.length ? 'button' : null,
              'aria-current': k === todayK ? 'date' : null,
            }, h('span', { class: 'pl-day-n', text: day.getDate() }),
            h('span', { class: 'pl-stamps' }, items.map((x) => h('span', { class: `pl-stamp is-${x.kind}${x.done ? ' is-done' : ''}`, 'data-tint': tintOf(x.course), title: x.done ? `done · ${x.title}` : x.title },
              h('span', { class: 'pl-stamp-t', text: x.kind === 'exam' ? `★ ${shortTitle(x)}` : shortTitle(x) })))));
            if (items.length) cell.addEventListener('click', () => select({ key: k, id: null }, 'grid'));
            row.append(cell);
          }
          rows.push(row);
        }
        grid.replaceChildren(...rows);
      }
      // round 32: a removed deadline can be put back for 8 seconds (an imported one would otherwise be gone for good)
      let goneDl = null, goneDlT = 0;
      cleanups.push(() => clearTimeout(goneDlT));
      function removeDl(d) {
        const at = [...list.querySelectorAll('.pl-dl')].findIndex((x) => x.dataset.id === d.id);
        clearTimeout(goneDlT); hl = { id: null, key: null };
        const gone = store.actions.removeDeadline(d.id); if (!gone) return;
        goneDl = { d: gone, at: Math.max(0, at) };
        goneDlT = setTimeout(() => { goneDl = null; const had = list.contains(document.activeElement); renderList(); if (had) (addBtn.hidden ? fTitle : addBtn).focus({ preventScroll: true }); }, 8000);
        renderList(); announce(`Removed ${d.title}.`);
        list.querySelector('.pl-rep-undo')?.focus({ preventScroll: true });
      }
      function undoDl() {
        if (!goneDl) return;
        const { d } = goneDl; goneDl = null; clearTimeout(goneDlT);
        store.actions.restoreDeadline(d); renderList(); announce(`${d.title} is back.`);
        list.querySelector(`.pl-dl[data-id="${d.id}"]`)?.focus({ preventScroll: true });
      }
      function renderList() {
        const t = now(), all = deadlines();
        const goneRow = goneDl && h('li', { class: 'pl-rep-gone' }, h('span', {}, h('s', { text: goneDl.d.title }), ' removed'),
          h('button', { class: 'pl-rep-undo', type: 'button', text: 'undo', 'aria-label': `Undo removing ${goneDl.d.title}`, onclick: undoDl }));
        if (!all.length && goneRow) { list.replaceChildren(goneRow); return; }
        if (!all.length) {
          list.replaceChildren(h('li', { class: 'pl-dl-empty' }, 'nothing due yet'));
          if (form.hidden) openForm(true);
          return;
        }
        // round 31: open deadlines soonest first, then the crossed-off ones (still in date order) under a quiet "done"
        const open = all.filter((d) => !d.done), done = all.filter((d) => d.done);
        const row = (d) => {
          const cd = countdown(d.at, t), c = course(d.course), when = `${DOW[d.at.getDay()]} ${MON[d.at.getMonth()]} ${d.at.getDate()}`;
          const check = h('button', { class: 'pl-dl-check', type: 'button', 'data-id': d.id, 'aria-pressed': String(!!d.done),
            'aria-label': d.done ? `${d.title}: done. Mark not done` : `Cross off ${d.title}`, title: d.done ? 'Not done' : 'Done',
            onclick: (e) => crossOff(d, e.detail === 0) }, h('span', { 'aria-hidden': 'true', text: '✓' }));
          const li = h('li', { class: d.done ? 'is-done' : null }, check, h('button', {
            class: `pl-dl is-${d.kind} lvl-${cd.level}${d.done ? ' is-done' : ''}${hl.id === d.id || hl.key === dateKey(d.at) ? ' is-hl' : ''}`, type: 'button', 'data-id': d.id, 'data-tint': tintOf(d.course),
            'aria-label': `${d.done ? 'Done: ' : ''}${d.title}, ${d.kind}, due ${when} ${fmtDue(d.at)}${d.done ? '' : `, ${cd.text}`}`,
            onclick: () => select({ id: d.id, key: dateKey(d.at) }, 'list'),
          },
          h('span', { class: 'pl-dl-bar', 'aria-hidden': 'true' }),
          h('span', { class: 'pl-dl-main' },
            h('span', { class: 'pl-dl-name', text: d.title }),
            h('span', { class: 'pl-dl-when', text: `${when} · ${fmtDue(d.at)}` })),
          h('span', { class: 'pl-dl-side' },
            h('span', { class: `pl-kind is-${d.kind}`, text: d.kind }),
            h('span', { class: 'pl-dl-cd', text: d.done ? 'done' : cd.text }))));
          if (c) li.dataset.course = c.code;
          if (hl.id === d.id) li.append(h('button', { class: 'pl-dl-x', type: 'button', text: 'remove', 'aria-label': `Remove ${d.title}`,
            onclick: () => removeDl(d) }));
          return li;
        };
        const rows = [...open, ...done].map(row);
        if (goneRow) rows.splice(Math.min(goneDl.at, rows.length), 0, goneRow);
        list.replaceChildren(...rows);
        if (done.length) list.querySelector('li.is-done').before(h('li', { class: 'pl-dl-sep', 'aria-hidden': 'true', text: 'done' }));
      }
      /** Round 31: cross a deadline off (or put it back). It moves to the done group; focus follows its check. */
      function crossOff(d, byKey) {
        const was = !!d.done;
        store.actions.setDeadlineDone(d.id, !was);   // 'deadlines' → tick() redraws the list, grid and week
        announce(was ? `${d.title} is back on the list.` : `Crossed off ${d.title}.`);
        const chk = list.querySelector(`.pl-dl-check[data-id="${d.id}"]`);
        if (chk) { chk.focus({ preventScroll: !byKey }); if (byKey) chk.scrollIntoView({ block: 'nearest' }); }
      }
      function select(sel, from) {
        const same = hl.key === sel.key && hl.id === sel.id;
        hl = same ? { id: null, key: null } : sel;
        if (!same && sel.key) { const [y, m] = sel.key.split('-').map(Number); if (y !== vy || m !== vm) { vy = y; vm = m; } }
        if (!same && from === 'list' && view === 'week') setView('month');   // a deadline weeks away lives on the month page
        if (monthReady) renderGrid();
        renderList();
        if (same) return;
        if (from === 'grid') list.querySelector('.pl-dl.is-hl')?.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
        else grid.querySelector('.pl-day.is-hl')?.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
        const target = from === 'grid' ? grid.querySelector(`.pl-day[data-key="${sel.key}"]`) : list.querySelector(`.pl-dl[data-id="${sel.id}"]`);
        target?.focus({ preventScroll: true });
      }
      renderList();
      return { sec, shown: () => { if (view === 'week') week.shown(); }, tick() { renderList(); if (monthReady) renderGrid(); week.render(); } };
    }

    // =====================================================================
    // SCHEDULE — today's timeline + the "to do" tray (drag a chip onto the day, or Enter for the next free slot)
    // =====================================================================
    function buildSched() {
      const status = h('p', { class: 'pl-sched-status' });
      const trayList = h('ul', { class: 'pl-tray-list', 'aria-labelledby': 'pl-tray-h' });
      const trayEmpty = h('p', { class: 'pl-tray-empty', text: 'nothing left to plan' });
      const planAll = h('button', { class: 'pl-btn pl-btn-gold pl-plan-all', type: 'button', text: 'plan all',
        title: 'Put every to-do on the day: due soonest and ! first',
        onclick: () => { const n = day.past() ? day.moveAll() : day.placeAll(recommendedOrder(trayItems())); if (n) day.el.querySelector('.pl-tg-undo')?.focus({ preventScroll: true }); } });
      const unplanAll = h('button', { class: 'pl-btn pl-plan-all pl-unplan-all', type: 'button', text: 'undo all',
        title: 'Take every planned to-do off this day',
        onclick: () => { const n = day.unplanAll(); if (n) day.el.querySelector('.pl-tg-undo')?.focus({ preventScroll: true }); } });
      const trayH = h('h3', { class: 'pl-tray-h', id: 'pl-tray-h', text: 'to do' });
      const tray = h('aside', { class: 'pl-tray', 'aria-labelledby': 'pl-tray-h' },
        h('div', { class: 'pl-tray-top' }, trayH, h('div', { class: 'pl-tray-acts' }, unplanAll, planAll)),
        h('p', { class: 'pl-sr', id: 'pl-tray-help', text: 'Enter puts it in the next free slot. Drag it onto the day to choose a time. Drag a scheduled to-do back here to unschedule it.' }),
        trayList, trayEmpty);
      const day = timeGrid({ fixedDay: true, theme: 'wood', label: 'Day', dropZone: () => tray, onDay: () => { renderStatus(); renderTray(); } });
      const dateLabel = () => { const off = day.dayOffset(), t = keyDate(day.day()); return `${off === 0 ? 'today' : off === 1 ? 'tomorrow' : off === -1 ? 'yesterday' : DOW[t.getDay()]} · ${MON[t.getMonth()]} ${t.getDate()}`; };
      const dateH = h('span', { 'aria-live': 'polite', text: dateLabel() });
      const prevDay = h('button', { class: 'pl-btn pl-btn-ghost pl-day-nav', type: 'button', 'aria-label': 'Previous day', title: 'Previous day', text: '‹', onclick: () => day.setDay(day.dayOffset() - 1) });
      const nextDay = h('button', { class: 'pl-btn pl-btn-ghost pl-day-nav', type: 'button', 'aria-label': 'Next day', title: 'Next day', text: '›', onclick: () => day.setDay(day.dayOffset() + 1) });
      const backToday = h('button', { class: 'pl-btn pl-day-nav pl-day-back', type: 'button', text: 'today', onclick: () => { nextDay.focus({ preventScroll: true }); day.setDay(0); } });   // it hides itself: keep focus on ›
      // round 30: the day is the schedule's title. ‹ › and the date live in the header bar (the nav already says
      // "schedule"), so the day panel is all hours and 7am–midnight gets ~50px more height.
      const head = viewHead('schedule');
      head.classList.add('pl-head-sched');
      const title = head.querySelector('.pl-title');
      title.replaceChildren(h('span', { class: 'pl-sr', text: 'Schedule, ' }), dateH);
      head.prepend(h('div', { class: 'pl-sched-date' }, prevDay, nextDay, title, backToday));   // (takes the title out of head first)
      head.querySelector('.pl-tools').before(status);
      const sec = h('section', { class: 'pl-view pl-sched', 'data-sub': 'schedule', 'aria-label': 'Schedule' },
        head,
        h('div', { class: 'pl-sched-cols' },
          h('div', { class: 'pl-wood pl-day-panel' }, day.el),
          tray));

      const sorted = () => [...S.schedule].sort((a, b) => a.start - b.start);
      const focusBlock = () => { const m = nowMin(), items = sorted().filter((b) => b.kind !== 'blocked'); return items.find((b) => m >= b.start && m < b.end) || items.find((b) => b.start > m) || null; };
      function renderStatus() {
        const m = nowMin(), items = sorted(), off = day.dayOffset();
        const cur = items.find((b) => m >= b.start && m < b.end), nxt = items.find((b) => b.start > m);
        const label = dateLabel(); if (dateH.textContent !== label) dateH.textContent = label;
        prevDay.disabled = off <= -BACK; backToday.hidden = off === 0;
        // a focused ‹ (now disabled) or "today" (now hidden) would drop focus to the page: keep it on ›
        const a = document.activeElement; if ((a === prevDay && prevDay.disabled) || (a === backToday && backToday.hidden)) nextDay.focus({ preventScroll: true });
        if (off !== 0) {   // another day: how full it is (and what a past one left undone), not "now"
          const on = blocksOn(day.day()).filter((b) => b.kind !== 'blocked'), n = on.length;
          const un = off < 0 ? on.filter((b) => b.kind === 'task' && b.repeat !== 'weekly' && !blockDone(b)).length : 0;
          const txt = n ? `${n} planned${un ? ` · ${un} not done` : ''}` : off < 0 ? 'nothing was planned' : 'nothing planned yet';
          if (status.textContent !== txt) status.textContent = txt;
          return;
        }
        const txt = cur ? `now · ${blockLabel(cur)} · until ${fmtClock(cur.end)}` : nxt ? `free until ${fmtClock(nxt.start)}` : 'free';
        if (status.textContent !== txt) status.textContent = txt;
      }
      function placeItem(it, i) {
        const b = day.placeNext(it);
        if (!b) return;
        const chips = trayList.querySelectorAll('.pl-chip-task');   // the tray re-rendered synchronously ('schedule')
        const next = chips[Math.min(i, chips.length - 1)];
        if (next) next.focus({ preventScroll: true }); else { const n = trayList.closest('.pl-sched')?.querySelector(`.pl-tb[data-id="${b.id}"]`); n?.focus({ preventScroll: true }); }
      }
      // round 23: the tray groups its to-dos by colour (a class, a category, life). Groups keep the tray's priority order:
      // the group with the most urgent to-do comes first, and each group lists its own in priority order.
      const CAT_NAME = { hw: 'homework', study: 'study', class: 'class', move: 'move', research: 'research', work: 'work' };
      // round 29: a colour can hold to-dos of different kinds (a study note and an EE 102A one are both lavender); the
      // group then names them both instead of showing a bare dot
      function itemName(it) {
        const cid = it.course || (it.taskId ? taskOf(it.taskId)?.course : null);
        if (cid) return course(cid)?.code || cid;
        if (it.taskId && taskOf(it.taskId)?.board === 'life') return 'life';
        const cat = catOf(it.label)?.id;
        return cat ? CAT_NAME[cat] : '';
      }
      function groupName(its) {
        const names = [...new Set(its.map(itemName).filter(Boolean))];
        if (!names.length) return 'other';
        return names.length > 2 ? `${names.slice(0, 2).join(', ')} …` : names.join(', ');
      }
      function grouped(items) {
        const groups = new Map();
        for (const it of items) { const k = it.tint || 'butter'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
        return [...groups].map(([tint, its]) => ({ tint, its, name: groupName(its) }));
      }
      // round 43: a past day's tray lists what that day left undone; a tap moves it to today
      function renderPastTray() {
        const list = day.missed().filter((b, i, all) => all.findIndex((x) => x.taskId === b.taskId && x.deadlineId === b.deadlineId) === i), n = list.length;
        trayList.replaceChildren(...list.map((b, i) => h('li', {}, h('button', { class: 'pl-chip-task is-back', type: 'button', 'data-tint': blockTint(b), 'aria-label': `Move ${blockLabel(b)} to today`,
          onclick: () => { if (!day.moveOne(b.id)) return; const c = trayList.querySelectorAll('.pl-chip-task'); (c[Math.min(i, c.length - 1)] || day.el.querySelector('.pl-tg-undo'))?.focus({ preventScroll: true }); } },
        h('span', { class: 'pl-chip-l', text: blockLabel(b) }), h('span', { class: 'pl-chip-m', 'aria-hidden': 'true', text: '→ today' })))));
        trayH.textContent = 'not done'; trayEmpty.textContent = 'nothing left to move'; trayEmpty.hidden = n > 0;
        unplanAll.hidden = true; planAll.hidden = n < 2; planAll.textContent = `move ${n} to today`; planAll.title = 'Plan them again in today’s free times'; planAll.setAttribute('aria-label', `Move ${n} to-dos to today`);
      }
      function renderTray() {
        if (day.past()) { renderPastTray(); return; }
        trayH.textContent = 'to do'; trayEmpty.textContent = 'nothing left to plan'; planAll.textContent = 'plan all'; planAll.title = 'Put every to-do on the day: due soonest and ! first';
        const all = trayItems(), before = all.filter((it) => it.before), groups = grouped(all.filter((it) => !it.before));
        if (before.length) groups.unshift({ its: before, name: 'left from before', before: true });   // round 43
        const items = groups.flatMap((g) => g.its);
        const chipFor = (it, i) => {
          const chip = h('button', { class: 'pl-chip-task', type: 'button', 'data-tint': it.tint, 'aria-describedby': 'pl-tray-help', title: `${it.label} · ${fmtDur(it.est)}` },
            h('span', { class: 'pl-chip-dot', 'aria-hidden': 'true' }),
            h('span', { class: 'pl-chip-l', text: it.label }),
            it.prio ? h('span', { class: 'pl-prio-tag', 'data-prio': it.prio, 'aria-hidden': 'true' }, h('span', { class: 'pl-prio-dot' }), PRIO_WORD[it.prio]) : null,
            it.meta ? h('span', { class: 'pl-chip-m', text: it.meta }) : null);
          chip.setAttribute('aria-label', [it.label, it.prio ? PRIO_SAY[it.prio] : '', it.meta ? `due ${it.meta}` : '', fmtDur(it.est)].filter(Boolean).join(', '));
          chip.addEventListener('pointerdown', (e) => day.dragIn(e, it, chip, () => placeItem(it, i)));
          chip.addEventListener('click', (e) => { if (e.detail === 0) placeItem(it, i); });   // keyboard (Enter / Space)
          chip.addEventListener('contextmenu', (e) => e.preventDefault());
          return h('li', {}, chip);
        };
        let i = 0;
        trayList.replaceChildren(...groups.map((g) => {
          const head = h('span', { class: 'pl-tray-grp-h', 'data-tint': g.tint, 'aria-hidden': 'true' }, g.before ? null : h('span', { class: 'pl-chip-dot' }), g.name ? h('span', { text: g.name }) : null);
          return h('li', { class: `pl-tray-grp${g.before ? ' is-before' : ''}`, 'data-tint': g.tint },
            head, h('ul', { class: 'pl-tray-sub', 'aria-label': g.name || `${g.tint} to-dos` }, ...g.its.map((it) => chipFor(it, i++))));
        }));
        trayEmpty.hidden = items.length > 0;
        const nPlan = items.length + day.leftovers().length;   // round 18b: missed to-dos from earlier today count too
        planAll.hidden = nPlan === 0;
        const nOn = day.planned().length, onDay = day.dayOffset() ? dateLabel().split(' · ')[0] : 'today';
        unplanAll.hidden = nOn === 0;
        unplanAll.setAttribute('aria-label', `Undo all: take ${nOn} planned to-do${nOn === 1 ? '' : 's'} off ${onDay}`);
        planAll.setAttribute('aria-label', `Plan all ${nPlan} to-do${nPlan === 1 ? '' : 's'} on ${day.dayOffset() ? dateLabel().split(' · ')[0] : 'today'}, due soonest and priority first`);
      }
      renderStatus(); renderTray();
      cleanups.push(store.on('schedule', () => { renderStatus(); renderTray(); }), store.on('tasks', renderTray));
      return { sec, shown: day.shown, tick() { renderStatus(); renderTray(); day.render(); }, course: () => focusBlock()?.course ?? null };
    }

    // =====================================================================
    // SCRATCHPAD — an Apple Notes mimic. Not planner data: it never feeds post-its, the schedule or the calendar.
    // =====================================================================
    const ICON = {
      compose: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M14.5 7.5l3 3"/></svg>',
      bullets: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6.5h10M10 12h10M10 17.5h10"/><path d="M5 6.5h.01M5 12h.01M5 17.5h.01" stroke-width="3.4"/></svg>',
      outdent: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M12 12h8M4 18h16M8 9.5L5 12l3 2.5"/></svg>',
      indent: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M12 12h8M4 18h16M5 9.5L8 12l-3 2.5"/></svg>',
      check: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M8.2 12.3l2.6 2.6 5-5.4"/></svg>',
      pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 6 3 3v1H7v-1l3-3-1-6z"/><path d="M12 14v6"/></svg>',
      trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/></svg>',
      folder: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 18.5v-12h6l2 2.5h9v9.5z"/></svg>',
      dots: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3"/></svg>',
      move: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 18.5v-12h6l2 2.5h9v9.5z"/><path d="M8.5 13.8h6M12.3 11.3l2.5 2.5-2.5 2.5"/></svg>',
      back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    };
    const iconBtn = (cls, name, label, onclick) => { const b = h('button', { class: `sp-ib ${cls}`, type: 'button', 'aria-label': label, title: label, onclick }); b.innerHTML = ICON[name]; return b; };

    function buildScratch() {
      const sc = () => S.scratch;
      const noteById = (nid) => sc().notes.find((n) => n.id === nid);
      let folder = 'notes', query = '', openId = null, selfWrite = false, saveT = 0, listT = 0;
      const cache = new Map();
      const info = (n) => {
        let c = cache.get(n.id);
        if (!c || c.html !== n.html) { const ls = linesOf(n.html); c = { html: n.html, title: ls[0] || 'New Note', preview: ls[1] || 'No additional text', lines: ls, text: fold(ls.join('\n')) }; cache.set(n.id, c); }
        return c;
      };
      const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
      const K = isMac ? '⌘' : 'Ctrl+';
      // round 43: folders. `where` = the folder you're in (new notes go there); which ones are open is this device's business
      const OPEN_KEY = 'hub.v1.folders';
      const openFolders = new Set((() => { try { const v = JSON.parse(localStorage.getItem(OPEN_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } })());
      const keepOpenFolders = () => { try { localStorage.setItem(OPEN_KEY, JSON.stringify([...openFolders].filter((x) => noteById(x)))); } catch { /* private mode */ } };
      let where = null, naming = null;   // naming = { id | null, into, row, input }: the name being typed
      const here = () => (where && noteById(where)?.folder ? where : null);
      // trash keeps 30 days, like Notes
      for (const n of [...sc().notes]) if (n.deleted && Date.now() - n.deleted > 30 * 864e5) store.actions.scratchPurge(n.id);

      const sideTitle = h('h3', { class: 'sp-folder-t', text: 'Notes' });
      const folderBack = h('button', { class: 'sp-link sp-folder-back', type: 'button', hidden: true, onclick: () => setFolder('notes') }, h('span', { 'aria-hidden': 'true', text: '‹ ' }), 'Notes');
      const search = h('input', { class: 'sp-search', type: 'search', placeholder: 'Search', 'aria-label': 'Search', autocomplete: 'off', spellcheck: 'false' });
      const addFolder = h('button', { class: 'sp-link sp-add-folder', type: 'button', text: '+ folder', onclick: () => nameFolder(null, null) });
      const list = h('div', { class: 'sp-list', role: 'list', 'aria-label': 'Notes' });
      const undoT = h('span', { class: 'sp-undo-t' }), undoB = h('button', { class: 'sp-link', type: 'button', text: 'undo' });
      const undoRow = h('div', { class: 'sp-undo', role: 'status', hidden: true }, undoT, undoB);
      const none = h('p', { class: 'sp-none', text: 'No Notes', hidden: true });
      const trashRow = h('button', { class: 'sp-trash-row', type: 'button', onclick: () => setFolder('trash') });
      const countEl = h('p', { class: 'sp-count' });
      const newBtn = iconBtn('sp-new', 'compose', `New Note (${K}N)`, () => newNote());
      const side = h('div', { class: 'sp-side' },
        h('div', { class: 'sp-side-top' }, folderBack, sideTitle, newBtn), search, addFolder, list, none, undoRow, trashRow, countEl);

      const backBtn = h('button', { class: 'sp-link sp-back', type: 'button', onclick: () => showPane('list') }, h('span', { 'aria-hidden': 'true', text: '‹ ' }), 'Notes');
      const dateEl = h('p', { class: 'sp-date' });
      const inNote = (fn) => () => { ensureOpen(); if (!lineAtCaret()) { ed.focus({ preventScroll: true }); caretEnd(); } fn(); paintLists(); };
      const liBtn = iconBtn('sp-li-btn', 'bullets', `Bullets (${K}⇧8)`, inNote(() => bullets.toggle()));
      const outBtn = iconBtn('sp-depth', 'outdent', 'Bullet out a level (Shift+Tab)', inNote(() => bullets.shift(-1)));
      const inBtn = iconBtn('sp-depth', 'indent', 'Bullet in a level (Tab)', inNote(() => bullets.shift(1)));
      const ckBtn = iconBtn('sp-ck-btn', 'check', `Checklist (${K}⇧L)`, inNote(() => toggleChecklist()));
      // round 43: small pictures for the text. Plain characters (\uFE0E keeps a phone from turning them into emoji), so they save, sync and search like words
      // (! and ? carry it too, so the ones from the bar get their colour and the ones typed in a sentence don't)
      const MARKS = [['★', 'star', 'star'], ['♥\uFE0E', 'heart', 'heart'], ['✓', 'tick', 'tick'], ['!\uFE0E', 'exclamation mark', 'bang'], ['?\uFE0E', 'question mark', 'ask'], ['☀\uFE0E', 'sun', 'sun'], ['☾', 'moon', 'moon'], ['❄\uFE0E', 'snowflake', 'snow'], ['✿', 'flower', 'flower'], ['→', 'arrow', 'arrow']];
      const marks = MARKS.map(([ch, name, key]) => h('button', { class: 'sp-ib sp-mark', type: 'button', 'data-mark': key, 'aria-label': `Add a ${name}`.replace('a exc', 'an exc').replace('a arr', 'an arr'), title: name, onclick: inNote(() => { ed.focus({ preventScroll: true }); document.execCommand('insertText', false, ch); }) }, h('span', { 'aria-hidden': 'true', text: ch })));
      for (const b of [liBtn, outBtn, inBtn, ckBtn, ...marks]) b.addEventListener('mousedown', (e) => e.preventDefault());   // the caret stays in the note: press, then keep typing
      const moveBtn = iconBtn('sp-move-btn', 'move', 'Move to a folder', () => { if (openId) moveMenu(openId, moveBtn); });
      const pinBtn = iconBtn('sp-pin-btn', 'pin', 'Pin', () => togglePin());
      const delBtn = iconBtn('sp-del-btn', 'trash', 'Delete', () => trashOpen());
      const recoverBtn = h('button', { class: 'sp-link sp-recover', type: 'button', text: 'Recover', hidden: true, onclick: () => recover() });
      const purgeBtn = h('button', { class: 'sp-link sp-purge', type: 'button', text: 'Delete', hidden: true, onclick: () => purgeOpen() });
      const ed = h('div', { class: 'sp-ed', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Note', spellcheck: 'true' });
      // round 39: while a search is on, the open note shows every match, and this bar flips through them
      const findN = h('span', { class: 'sp-find-n', role: 'status', 'aria-atomic': 'true' });
      const findPrev = h('button', { class: 'sp-ib sp-find-b', type: 'button', 'aria-label': 'Previous match', title: `Previous match (${K}⇧G)`, onclick: () => flip(-1) }, h('span', { 'aria-hidden': 'true', text: '‹' }));
      const findNext = h('button', { class: 'sp-ib sp-find-b', type: 'button', 'aria-label': 'Next match', title: `Next match (${K}G)`, onclick: () => flip(1) }, h('span', { 'aria-hidden': 'true', text: '›' }));
      const findX = h('button', { class: 'sp-ib sp-find-b', type: 'button', 'aria-label': 'End search', title: 'End search', onclick: () => endFind() }, h('span', { 'aria-hidden': 'true', text: '×' }));
      const findQ = h('span', { class: 'sp-find-q' });
      const findBar = h('div', { class: 'sp-find', role: 'group', 'aria-label': 'Matches in this note', hidden: true }, findQ, findN, findPrev, findNext, findX);
      const paper = h('div', { class: 'sp-paper' }, dateEl, ed);
      const foot = h('div', { class: 'sp-foot', role: 'toolbar', 'aria-label': 'Add to the note' }, h('div', { class: 'sp-foot-l' }, liBtn, ckBtn, outBtn, inBtn), h('div', { class: 'sp-foot-m' }, marks));
      const main = h('div', { class: 'sp-main' },
        h('div', { class: 'sp-bar' }, backBtn, h('span', { class: 'sp-bar-gap' }), recoverBtn, purgeBtn, moveBtn, pinBtn, delBtn, iconBtn('sp-new sp-new-2', 'compose', `New Note (${K}N)`, () => newNote())),
        findBar, paper, foot);
      const shell = h('div', { class: 'sp', 'data-pane': 'list' }, side, main);
      const sec = h('section', { class: 'pl-view pl-scratch', 'data-sub': 'scratchpad', 'aria-label': 'Scratchpad' }, viewHead('scratchpad'), shell);

      // ---- dates like Notes ----
      const clock = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      const ago = (ms) => Math.round((dayStart(now()) - dayStart(new Date(ms))) / 864e5);
      function when(ms) {
        const d = new Date(ms), n = ago(ms);
        if (n <= 0) return clock(d);
        if (n === 1) return 'Yesterday';
        if (n < 7) return DAYNAME[d.getDay()];
        return `${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear()).slice(2)}`;
      }
      function group(ms) {
        const n = ago(ms), d = new Date(ms);
        if (n <= 0) return 'Today';
        if (n === 1) return 'Yesterday';
        if (n < 7) return 'Previous 7 Days';
        if (n < 30) return 'Previous 30 Days';
        return d.getFullYear() === now().getFullYear() ? MONTH[d.getMonth()] : String(d.getFullYear());
      }

      // ---- list ----
      const visible = () => sc().notes.filter((n) => !n.folder && (folder === 'trash' ? n.deleted : !n.deleted) && (!query || info(n).text.includes(query)));
      const itemEls = new Map();
      const shown = () => [...itemEls.keys()].map(noteById).filter(Boolean);   // in the order they're listed
      function itemEl(n, depth = 0, tag = false) {
        const c = info(n), sn = query && snippet(c.lines, query), inF = tag && pathOf(sc().notes, n.id).at(-1);
        const b = h('button', { class: 'sp-item', type: 'button', 'data-id': n.id, 'aria-current': n.id === openId ? 'true' : null, style: depth ? `--d:${Math.min(depth, 6)}` : null },
          h('span', { class: 'sp-item-t', text: c.title }),
          h('span', { class: 'sp-item-s' }, inF ? h('span', { class: 'sp-item-f', text: inF }) : null, h('span', { class: 'sp-item-d', text: when(n.updated) }), sn ? h('span', { class: 'sp-item-p' }, sn[0], h('mark', { text: sn[1] }), sn[2]) : h('span', { class: 'sp-item-p', text: c.preview })));
        b.addEventListener('click', () => pick(n.id));
        if (folder === 'notes') { b.addEventListener('contextmenu', (e) => { e.preventDefault(); moveMenu(n.id, b); }); b.addEventListener('pointerdown', (e) => dragRow(e, n.id, b)); }
        return b;
      }
      function renderList() {
        clearTimeout(listT); listT = 0;
        const notes = visible().sort((a, b) => b.updated - a.updated), tree = folder === 'notes' && !query;
        const pinned = folder === 'notes' ? notes.filter((n) => n.pinned) : [], out = [];
        itemEls.clear();
        const push = (n, depth, tag) => { const e = itemEl(n, depth, tag); itemEls.set(n.id, e); out.push(e); };
        if (pinned.length) { out.push(h('h4', { class: 'sp-group', text: 'Pinned' })); pinned.forEach((n) => push(n, 0, true)); }
        let g = null;
        const dated = (n) => { const gg = query ? (pinned.length ? 'Notes' : null) : group(n.updated); if (gg && gg !== g) { g = gg; out.push(h('h4', { class: 'sp-group', text: g })); } };
        if (!tree) for (const n of folder === 'notes' ? notes.filter((x) => !x.pinned) : notes) { dated(n); push(n, 0, folder === 'notes'); }
        else {
          const rows = folderTree(sc().notes, openFolders, (n) => n.pinned);
          if (naming && !naming.id && !naming.into) out.push(naming.row);
          rows.forEach(({ n, depth, count }, i) => {
            if (!n.folder) { if (!depth) dated(n); push(n, depth); return; }
            out.push(naming?.id === n.id ? naming.row : folderEl(n, depth, count));
            if (naming && !naming.id && naming.into === n.id) out.push(naming.row);
            else if (openFolders.has(n.id) && !(rows[i + 1]?.depth > depth)) out.push(h('button', { class: 'sp-empty', type: 'button', style: `--d:${Math.min(depth + 1, 6)}`, text: '+ note', 'aria-label': `New note in ${n.name}`, onclick: () => { where = n.id; newNote(); } }));
          });
        }
        if (naming && tree && !out.includes(naming.row)) {   // its folder went away on another device: a new name goes to the top
          if (naming.id) naming = null; else { naming.into = null; naming.row.style.setProperty('--d', 0); out.unshift(naming.row); }
        }
        // the list is rebuilt under whatever has focus: a name being typed, or a folder's own button
        const act = document.activeElement, had = list.contains(act) ? (act === naming?.input ? act : act.closest('.sp-fold')?.dataset.id) : null, cls = had && had !== act && [...act.classList].find((c) => c.startsWith('sp-fold-')), sel = had === act && had ? [act.selectionStart, act.selectionEnd] : null;
        painting = true;
        list.replaceChildren(...out);
        if (sel) { act.focus({ preventScroll: true }); act.setSelectionRange(...sel); } else if (cls) list.querySelector(`.sp-fold[data-id="${had}"] .${cls}`)?.focus({ preventScroll: true });
        painting = false;
        addFolder.hidden = !tree;
        none.hidden = out.length > 0;
        const deleted = sc().notes.filter((n) => n.deleted).length;
        trashRow.hidden = folder === 'trash' || !deleted;
        trashRow.textContent = `Recently Deleted · ${deleted}`;
        const total = sc().notes.filter((n) => !n.folder && (folder === 'trash' ? n.deleted : !n.deleted)).length;
        countEl.textContent = `${total} ${total === 1 ? 'Note' : 'Notes'}`;
        sideTitle.textContent = folder === 'trash' ? 'Recently Deleted' : 'Notes';
        folderBack.hidden = folder !== 'trash';
      }
      const listSoon = () => { if (!listT) listT = setTimeout(renderList, 400); };
      function setFolder(f) {
        folder = f; clearQuery();
        renderList();
        const first = shown()[0];
        open(first?.id || null, false);
        (list.querySelector('.sp-item, .sp-fold-b') || search).focus({ preventScroll: true });
      }

      // ---- round 43: folders ----
      let painting = false, undoTimer = 0, pressing = false;
      listen(document, 'pointerdown', () => { pressing = true; }, true);
      for (const ev of ['pointerup', 'pointercancel']) listen(document, ev, () => { pressing = false; }, true);
      const row = (fid, part = 'b') => list.querySelector(`.sp-fold[data-id="${fid}"] .sp-fold-${part}`);
      const own = (fn) => { selfWrite = true; try { return fn(); } finally { selfWrite = false; } };
      function folderEl(n, depth, count) {
        const isOpen = openFolders.has(n.id), say = `${n.name}, folder, ${count} ${count === 1 ? 'note' : 'notes'}`;
        const b = h('button', { class: 'sp-fold-b', type: 'button', 'data-stays': '', 'aria-expanded': String(isOpen), 'aria-label': say }, h('span', { class: 'sp-fold-v', 'aria-hidden': 'true', text: '›' }), h('span', { class: 'sp-fold-n', text: n.name }), h('span', { class: 'sp-fold-c', text: count || '' }));
        b.firstChild.insertAdjacentHTML('afterend', ICON.folder);
        b.addEventListener('click', () => toggleFolder(n.id));
        b.addEventListener('dblclick', () => nameFolder(n.id));
        const dots = iconBtn('sp-fold-m', 'dots', `More for ${n.name}`, () => folderMenu(n.id, dots));
        const el = h('div', { class: `sp-fold${here() === n.id ? ' is-here' : ''}`, 'data-id': n.id, style: `--d:${Math.min(depth, 6)}` }, b,
          h('button', { class: 'sp-ib sp-fold-a', type: 'button', 'aria-label': `New folder in ${n.name}`, title: 'New folder inside', onclick: () => nameFolder(null, n.id) }, h('span', { 'aria-hidden': 'true', text: '+' })), dots);
        el.addEventListener('contextmenu', (e) => { e.preventDefault(); folderMenu(n.id, dots); });
        b.addEventListener('pointerdown', (e) => dragRow(e, n.id, el));
        return el;
      }
      function toggleFolder(fid, on = !openFolders.has(fid)) {
        if (on) { openFolders.add(fid); where = fid; } else { openFolders.delete(fid); where = parentOf(sc().notes, fid); }
        keepOpenFolders(); renderList();
      }
      /** Type a folder's name in place: a new one inside `into` (null = no folder), or `fid`'s new name. */
      function nameFolder(fid, into = null) {
        if (naming) endNaming(true);
        if (query) clearQuery();   // the folders aren't in the list while searching
        const at = fid || into, depth = at ? around(sc().notes, at).length + (fid ? 0 : 1) : 0;
        if (!fid && into) { openFolders.add(into); keepOpenFolders(); }
        const input = h('input', { class: 'sp-fold-in', type: 'text', maxlength: '80', placeholder: 'folder name', 'aria-label': fid ? 'Folder name' : into ? `Name the new folder in ${noteById(into).name}` : 'Name the new folder', autocomplete: 'off', value: fid ? noteById(fid).name : '' });
        naming = { id: fid, into, input, row: h('div', { class: 'sp-fold is-naming', style: `--d:${Math.min(depth, 6)}` }, input) };
        input.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.isComposing) return;
          if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); const back = endNaming(e.key === 'Enter'); (back && row(back) || addFolder).focus({ preventScroll: true }); }
        });
        input.addEventListener('blur', () => {   // clicking away keeps a typed name, once what was clicked has had its click
          const n = naming, w = where; if (painting || n?.input !== input) return;
          const fin = () => setTimeout(() => { if (naming !== n) return; const now = where; endNaming(true); if (now !== w) { where = now; renderList(); } }, 0);
          if (pressing) addEventListener('pointerup', fin, { once: true }); else fin();
        });
        renderList();
        input.focus({ preventScroll: true }); input.select(); naming.row.scrollIntoView({ block: 'nearest' });
      }
      /** Returns the folder to put focus on. */
      function endNaming(keep) {
        const n = naming; if (!n) return null; naming = null;
        const name = keep ? n.input.value.trim() : '', f = n.id && noteById(n.id);
        let at = n.id || n.into;
        if (f && name && name !== f.name) { own(() => store.actions.scratchSave({ ...f, name, updated: Date.now() })); announce(`Renamed ${name}`); }
        else if (!n.id && name) {
          const into = n.into && noteById(n.into) ? n.into : null;
          at = own(() => store.actions.scratchFolder(name, into)).id; where = at; openFolders.add(at); keepOpenFolders();
          if (n.take) { moveTo(n.take, at); return at; }
          announce(into ? `Added ${name} in ${noteById(into).name}` : `Added ${name}`);
        }
        renderList(); if (at) row(at)?.scrollIntoView({ block: 'nearest' });
        return at;
      }
      function showUndo(text, back) {
        if (single() && shell.dataset.pane === 'editor') foot.before(undoRow); else trashRow.before(undoRow);   // a phone shows one side at a time
        undoT.textContent = text; undoRow.hidden = false;
        undoB.onclick = () => { const f = document.activeElement === undoB; undoRow.hidden = true; back(); if (f) (list.querySelector('.sp-fold-b, .sp-item') || search).focus({ preventScroll: true }); announce('Undone'); };
        const hide = () => { if (undoRow.contains(document.activeElement)) undoTimer = setTimeout(hide, 2000); else undoRow.hidden = true; };
        clearTimeout(undoTimer); undoTimer = setTimeout(hide, 8000);
      }
      /** The folder goes; what's in it moves up a level. */
      function deleteFolder(fid) {
        flush();
        const f = noteById(fid); if (!f) return;
        const moves = dissolve(sc().notes, fid), up = parentOf(sc().notes, fid), wasOpen = openFolders.has(fid);
        own(() => { store.actions.scratchMove(moves); store.actions.scratchPurge(fid); });
        if (where === fid) where = up;
        openFolders.delete(fid); keepOpenFolders(); renderList();
        showUndo(`deleted ${f.name}`, () => {
          flush(); own(() => { store.actions.scratchSave(f); store.actions.scratchMove(moves.filter((m) => parentOf(sc().notes, m.id) === m.in).map((m) => ({ id: m.id, in: fid }))); });   // (not what was moved elsewhere since)
          if (wasOpen) openFolders.add(fid); keepOpenFolders(); renderList();
        });
        announce(`Deleted ${f.name}.${moves.length ? ' What was in it moved up a level.' : ''} Undo is under the list.`);
        (up && row(up) || list.querySelector('.sp-fold-b') || list.querySelector('.sp-item') || addFolder).focus({ preventScroll: true });
      }
      function moveTo(nid, to) {
        flush();
        if (!noteById(nid) || !canMove(sc().notes, nid, to)) return;
        const from = parentOf(sc().notes, nid), n = noteById(nid), what = n.folder ? n.name : info(n).title, dest = to ? noteById(to).name : 'no folder';
        const put = (x) => { own(() => store.actions.scratchMove([{ id: nid, in: x }])); if (x) for (const p of [...around(sc().notes, x), x]) openFolders.add(p); if (nid === openId) where = x; keepOpenFolders(); renderList(); paintBar(); };
        put(to);
        showUndo(`moved to ${dest}`, () => { flush(); if (noteById(nid) && canMove(sc().notes, nid, from)) put(from); });
        announce(`Moved ${what} to ${dest}`);
        (n.folder ? row(nid) : itemEls.get(nid))?.scrollIntoView({ block: 'nearest' });
      }

      // a small menu beside its button: arrows, Enter, Escape
      let menuEl = null;
      function closeMenu(refocus) { const m = menuEl; if (!m) return; menuEl = null; m.box.remove(); if (refocus && m.at.isConnected) m.at.focus({ preventScroll: true }); }
      function menu(at, label, items) {   // items: [text, action, depth, on]
        closeMenu();
        const box = h('div', { class: 'sp-menu', role: 'menu', popover: 'manual', 'aria-label': label }, h('p', { class: 'sp-menu-h', 'aria-hidden': 'true', text: label }),
          ...items.map(([text, fn, depth = 0, on = false]) => h('button', { type: 'button', role: 'menuitem', tabindex: '-1', disabled: on, style: `--d:${Math.min(depth, 6)}`, onclick: () => { closeMenu(true); fn(); } }, h('span', { text }), on ? h('span', { class: 'sp-menu-on', text: 'here now' }) : null)));
        const btns = () => [...box.querySelectorAll('button:not(:disabled)')];
        box.addEventListener('keydown', (e) => {
          e.stopPropagation();
          const b = btns(), i = b.indexOf(document.activeElement), to = { ArrowDown: (i + 1) % b.length, ArrowUp: (i - 1 + b.length) % b.length, Home: 0, End: b.length - 1 }[e.key];
          if (to != null) { e.preventDefault(); b[to].focus(); }
          else if (e.key === 'Escape' || e.key === 'Tab' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); closeMenu(true); }
        });
        box.addEventListener('focusout', (e) => { if (menuEl?.box === box && e.relatedTarget && !box.contains(e.relatedTarget)) closeMenu(); });
        shell.append(box); menuEl = { box, at }; box.showPopover?.();
        const r = at.getBoundingClientRect(), w = box.offsetWidth, hh = box.offsetHeight;
        box.style.left = `${clamp(r.left, 12, Math.max(12, innerWidth - w - 12))}px`;
        box.style.top = `${r.bottom + 4 + hh <= innerHeight - 12 ? r.bottom + 4 : Math.max(12, r.top - 4 - hh)}px`;
        btns()[0]?.focus({ preventScroll: true });
      }
      listen(document, 'pointerdown', (e) => { if (menuEl && !menuEl.box.contains(e.target)) closeMenu(); });
      listen(window, 'hashchange', () => closeMenu());
      function moveMenu(nid, at) {
        const all = sc().notes, now = parentOf(all, nid), to = targets(all, nid);
        menu(at, 'move to', [...(now || to.length ? [['no folder', () => moveTo(nid, null), 0, !now]] : []), ...to.map((t) => [t.name, () => moveTo(nid, t.id), t.depth, t.id === now]),
          ...(noteById(nid)?.folder ? [] : [['+ new folder', () => { if (single()) shell.dataset.pane = 'list'; nameFolder(null, null); naming.take = nid; }]])]);
      }
      const folderMenu = (fid, at) => menu(at, noteById(fid).name, [['new note', () => { where = fid; openFolders.add(fid); keepOpenFolders(); newNote(); }], ['new folder inside', () => nameFolder(null, fid)], ['rename', () => nameFolder(fid)], ['move to…', () => moveMenu(fid, row(fid, 'm') || at)], ['delete folder', () => deleteFolder(fid)]]);

      // drag a note or folder onto a folder (mouse and trackpad; a phone has "move to")
      let carry = null;
      function dragRow(e, nid, el) {
        if (e.button || e.pointerType !== 'mouse' || carry || naming) return;
        const c = carry = { nid, el, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, ghost: null, to: undefined, over: null, timer: 0, raf: 0 };
        const mark = (over) => { if (c.over === over) return; c.over?.classList.remove('is-drop'); over?.classList.add('is-drop'); c.over = over; clearTimeout(c.timer); const fid = over?.dataset.id; if (fid && noteById(fid)?.folder && !openFolders.has(fid)) c.timer = setTimeout(() => { openFolders.add(fid); keepOpenFolders(); c.over = null; renderList(); aim(); }, 700); };   // held over a closed folder: it opens
        const aim = () => {
          const hit = document.elementFromPoint(c.x, c.y), inList = hit && side.contains(hit), it = inList && hit.closest('.sp-fold, .sp-item');
          const to = !inList ? undefined : it ? (noteById(it.dataset.id)?.folder ? it.dataset.id : parentOf(sc().notes, it.dataset.id)) : null;
          c.to = to !== undefined && canMove(sc().notes, nid, to) ? to : undefined;
          mark(c.to === undefined ? null : c.to ? row(c.to)?.parentNode : list);
        };
        const step = () => { const r = list.getBoundingClientRect(), v = c.y < r.top + 30 ? -8 : c.y > r.bottom - 30 ? 8 : 0; if (v && c.x >= r.left && c.x <= r.right) { const was = list.scrollTop; list.scrollTop += v; if (was !== list.scrollTop) aim(); } c.raf = requestAnimationFrame(step); };
        const move = (ev) => {
          c.x = ev.clientX; c.y = ev.clientY;
          if (!c.ghost) {
            if (Math.hypot(c.x - c.sx, c.y - c.sy) < 5) return;
            const n = noteById(nid); if (!n) { end(); return; }
            c.ghost = h('div', { class: 'sp-ghost', popover: 'manual', 'aria-hidden': 'true', text: n.folder ? n.name : info(n).title }); shell.append(c.ghost); c.ghost.showPopover?.();
            el.classList.add('is-carried'); shell.classList.add('is-carrying'); c.raf = requestAnimationFrame(step);
          }
          ev.preventDefault(); c.ghost.style.left = `${c.x + 12}px`; c.ghost.style.top = `${c.y + 8}px`; aim();
        };
        const end = (ev) => {
          carry = null; clearTimeout(c.timer); cancelAnimationFrame(c.raf); mark(null); clearTimeout(c.timer); c.ghost?.remove(); el.classList.remove('is-carried'); shell.classList.remove('is-carrying');
          removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', end); removeEventListener('blur', end); removeEventListener('keydown', key, true);
          if (c.ghost) { const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); }; addEventListener('click', eat, { capture: true, once: true }); const off = () => setTimeout(() => removeEventListener('click', eat, true), 0); if (ev?.type === 'pointerup') off(); else addEventListener('pointerup', off, { once: true }); }   // letting go isn't a click
        };
        const up = (ev) => { const go = c.ghost && c.to !== undefined; end(ev); if (go) moveTo(nid, c.to); };
        const key = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(); } };
        addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', end); addEventListener('blur', end); addEventListener('keydown', key, true);
        c.end = end;
      }
      cleanups.push(() => { carry?.end(); clearTimeout(undoTimer); });

      // ---- editor ----
      function paintBar() {
        const n = openId && noteById(openId), del = !!n?.deleted;
        const d = n && new Date(n.updated);
        dateEl.textContent = d ? `${MONTH[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} at ${clock(d)}` : '';
        pinBtn.setAttribute('aria-pressed', String(!!n?.pinned));
        pinBtn.setAttribute('aria-label', n?.pinned ? 'Unpin' : 'Pin'); pinBtn.title = n?.pinned ? 'Unpin' : 'Pin';
        for (const b of [moveBtn, pinBtn, delBtn, foot]) b.hidden = del;
        paintLists();
        recoverBtn.hidden = purgeBtn.hidden = !del;
        pinBtn.disabled = delBtn.disabled = moveBtn.disabled = !n;
        ed.contentEditable = del ? 'false' : 'true';
        ed.classList.toggle('is-trash', del);
      }
      function open(nid, focusEd) {
        flush();
        const prev = openId && noteById(openId);
        if (prev && prev.id !== nid && !prev.deleted && !info(prev).text.trim()) { cache.delete(prev.id); selfWrite = true; store.actions.scratchPurge(prev.id); selfWrite = false; listSoon(); }   // empty notes vanish
        openId = nid && noteById(nid) ? nid : null;
        const n = openId && noteById(openId);
        if (n && !n.deleted) {   // round 43: you're in its folder now, and the list shows it there
          const up = around(sc().notes, nid), was = here(), shut = up.filter((p) => !openFolders.has(p)); where = up.at(-1) || null;
          if (shut.length && !n.pinned && !query) { shut.forEach((p) => openFolders.add(p)); keepOpenFolders(); renderList(); }
          else if (was !== where) for (const e of list.querySelectorAll('.sp-fold')) e.classList.toggle('is-here', e.dataset.id === where);
        }
        ed.innerHTML = (n?.html && sanitizeHtml(n.html)) || '<div><br></div>';
        for (const [id, e] of itemEls) { if (id === openId) e.setAttribute('aria-current', 'true'); else e.removeAttribute('aria-current'); }
        paintBar();
        at = 0; found = [];
        selfWrite = true; store.actions.scratchOpen(openId); selfWrite = false;
        if (openId) showPane('editor');
        find(true);
        if (focusEd && n && !n.deleted) { ed.focus({ preventScroll: true }); caretEnd(); }
      }
      // ---- round 39: find in the open note. The CSS highlight API paints the matches, so the note's own HTML (what's saved
      // and synced) is never touched. ----
      let found = [], at = 0;   // found = [node, offset, node, offset] of each match; at = the one you're on
      const canPaint = typeof Highlight !== 'undefined' && !!CSS.highlights;
      function clearQuery() { query = ''; search.value = ''; find(); }
      // round 46: the marks keep their colour in the note. Painted like the search matches, so what's saved stays plain characters.
      function paintMarks() {
        if (!canPaint) return;
        const at = new Map(MARKS.map(([, , key]) => [key, []])), w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
        for (let t; (t = w.nextNode());) for (const [ch, , key] of MARKS) for (let i = t.data.indexOf(ch); i >= 0; i = t.data.indexOf(ch, i + ch.length)) at.get(key).push(new StaticRange({ startContainer: t, startOffset: i, endContainer: t, endOffset: i + ch.length }));
        for (const [key, spots] of at) CSS.highlights.set(`sp-mark-${key}`, new Highlight(...spots));
      }
      if (canPaint) { const mo = new MutationObserver(paintMarks); mo.observe(ed, { childList: true, characterData: true, subtree: true }); cleanups.push(() => { mo.disconnect(); for (const [, , key] of MARKS) CSS.highlights.delete(`sp-mark-${key}`); }); }
      /** Look for the search words in the open note. jump: go to the match you're on. */
      function find(jump = false) {
        found = [];
        if (query && openId) for (const line of ed.childNodes) {
          const parts = []; let text = '';
          const w = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
          for (let t = line.nodeType === 3 ? line : w.nextNode(); t; t = w.nextNode()) { parts.push([text.length, t]); text += t.data; }
          const from = (i) => { const p = parts.findLast(([o]) => o <= i); return [p[1], i - p[0]]; };   // a match can start and end in different bold / plain pieces
          const to = (i) => { const p = parts.findLast(([o]) => o < i); return [p[1], i - p[0]]; };
          for (const [a, b] of hits(text, query)) found.push([...from(a), ...to(b)]);
        }
        at = clamp(at, 0, Math.max(0, found.length - 1));
        paintFind(jump);
      }
      function paintFind(jump, smooth = false) {
        findBar.hidden = !query || !openId;
        findQ.textContent = search.value.trim();
        const say = found.length ? `${at + 1} of ${found.length}` : 'no matches';
        if (findN.textContent !== say) findN.textContent = say;
        findPrev.disabled = findNext.disabled = !found.length;
        if (canPaint) {
          const spot = ([a, i, b, j]) => new StaticRange({ startContainer: a, startOffset: i, endContainer: b, endOffset: j });   // static: they survive the page moving into full screen
          CSS.highlights.set('sp-find', new Highlight(...found.filter((_, i) => i !== at).map(spot)));
          CSS.highlights.set('sp-find-on', new Highlight(...found.slice(at, at + 1).map(spot)));
        }
        if (!jump || !found[at] || !paper.clientHeight) return;
        const [a, i, b, j] = found[at], rg = document.createRange(); rg.setStart(a, i); rg.setEnd(b, j);
        const m = rg.getBoundingClientRect(), p = paper.getBoundingClientRect();
        if (m.top < p.top + 24 || m.bottom > Math.min(p.bottom, innerHeight) - 24) paper.scrollTo({ top: paper.scrollTop + m.top - p.top - p.height * .3, behavior: smooth && !reduced() ? 'smooth' : 'auto' });
      }
      function flip(d) {
        if (!found.length) return;
        at = (at + d + found.length) % found.length;
        paintFind(true, true);
      }
      /** A note chosen from the list: at its first match while searching (Enter flips on), else ready to type in. */
      function pick(nid) {
        open(nid, !query);
        if (query) (found.length ? findNext : findX).focus({ preventScroll: true });
      }
      function endFind() {
        clearQuery(); renderList();
        if (single()) { (noteById(openId)?.deleted ? backBtn : ed).focus({ preventScroll: true }); if (document.activeElement === ed) caretEnd(); }
        else (itemEls.get(openId) || search).focus({ preventScroll: true });
      }
      findBar.addEventListener('keydown', (e) => {
        const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key] || (e.key === 'Enter' && e.shiftKey ? -1 : 0);
        if (step) { e.preventDefault(); e.stopPropagation(); flip(step); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endFind(); }
      });
      function caretEnd() { const r = document.createRange(); r.selectNodeContents(ed.lastElementChild || ed); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
      function newNote() {
        if (naming) endNaming(true);   // named a folder, then pressed New Note: it goes in there
        folder = 'notes'; clearQuery();   // a new note wouldn't be among the matches
        selfWrite = true; const n = store.actions.scratchNew(here()); selfWrite = false;
        open(n.id, false);
        renderList();
        ed.focus({ preventScroll: true });
        const s = getSelection(), r = document.createRange(); r.setStart(ed.firstElementChild, 0); r.collapse(true); s.removeAllRanges(); s.addRange(r);
      }
      /** The open note may have changed somewhere else (sync, another tab): show it, or the next key typed here would put the old
       *  words back. Typing that isn't saved yet wins over it. */
      function showLatest() {
        const n = noteById(openId);
        if (saveT) { n.html = ed.innerHTML; n.updated = Date.now(); return; }
        const html = sanitizeHtml(n.html) || '<div><br></div>';
        if (html !== sanitizeHtml(ed.innerHTML)) {
          const s = getSelection(), had = document.activeElement === ed && s.rangeCount && ed.contains(s.focusNode);
          let i = 0, off = 0;
          if (had) {   // the caret stays on its line, as far along as it was
            let x = s.focusNode; while (x !== ed && x.parentNode !== ed) x = x.parentNode;
            if (x !== ed) { i = [...ed.childNodes].indexOf(x); const r = document.createRange(); r.selectNodeContents(x); r.setEnd(s.focusNode, s.focusOffset); off = r.toString().length; }
          }
          ed.innerHTML = html;
          if (had) {
            const x = ed.childNodes[Math.min(i, ed.childNodes.length - 1)], w = document.createTreeWalker(x, NodeFilter.SHOW_TEXT), r = document.createRange();
            r.selectNodeContents(x); r.collapse(false);
            for (let t; (t = w.nextNode()); off -= t.length) if (off <= t.length) { r.setStart(t, off); r.collapse(true); break; }
            s.removeAllRanges(); s.addRange(r);
          }
        }
        paintBar(); find();
      }
      function ensureOpen() { if (!openId) newNote(); }
      function flush() {
        if (!saveT) return; clearTimeout(saveT); saveT = 0;
        const n = openId && noteById(openId); if (!n) return;
        selfWrite = true; store.actions.scratchSave(n); selfWrite = false;
      }
      function saved() {   // every keystroke: the note object now, the store (and localStorage) a beat later
        const n = openId && noteById(openId); if (!n) return;
        n.html = ed.innerHTML; n.updated = Date.now();
        if (query) find();
        const e = itemEls.get(n.id);
        if (e) {
          const c = info(n);
          e.querySelector('.sp-item-t').textContent = c.title; if (!query) e.querySelector('.sp-item-p').textContent = c.preview; e.querySelector('.sp-item-d').textContent = when(n.updated);
          const firstOfGroup = e.previousElementSibling?.matches('.sp-group, .sp-fold');
          if (!firstOfGroup) listSoon();   // floats to the top, like Notes
        } else listSoon();
        clearTimeout(saveT); saveT = setTimeout(flush, 250);
        if (dateEl.textContent === '') paintBar();
      }
      ed.addEventListener('focus', () => { if (!openId && folder === 'notes') { selfWrite = true; const n = store.actions.scratchNew(here()); selfWrite = false; openId = n.id; selfWrite = true; store.actions.scratchOpen(n.id); selfWrite = false; paintBar(); renderList(); } });
      const lineAtCaret = () => { const s = getSelection(); if (!s.rangeCount || !ed.contains(s.anchorNode)) return null; let x = s.anchorNode; while (x && x.parentNode !== ed) x = x.parentNode; return x?.nodeType === 1 ? x : null; };
      const selectedLines = () => {
        const s = getSelection(); if (!s.rangeCount) return [];
        const r = s.getRangeAt(0), out = [];
        for (const d of ed.children) if (r.intersectsNode(d)) out.push(d);
        return out.length ? out : [lineAtCaret()].filter(Boolean);
      };
      function wrapTopText() {   // keep every line a <div> (Chrome leaves bare text when a note starts empty)
        let fixed = false;
        for (const x of [...ed.childNodes]) {
          if (x.nodeType === 3 || (x.nodeType === 1 && !/^(DIV|UL|OL)$/.test(x.tagName))) {
            const d = document.createElement('div'); x.replaceWith(d); d.append(x); fixed = true;
            const s = getSelection(); if (s.anchorNode === x || x.contains?.(s.anchorNode)) { /* caret stays inside the moved node */ }
          }
        }
        if (!ed.firstChild) { ed.innerHTML = '<div><br></div>'; fixed = true; }
        return fixed;
      }
      function toggleChecklist() {
        const ls = selectedLines(); if (!ls.length) return;
        const on = !ls.every((d) => d.classList.contains('sp-ck'));
        for (const d of ls) { setBullet(d, null); d.classList.toggle('sp-ck', on); d.classList.remove('sp-title', 'sp-h'); if (!on) delete d.dataset.done; }
        saved();
      }
      function setStyle(cls) {
        for (const d of selectedLines()) { setBullet(d, null); d.classList.remove('sp-title', 'sp-h', 'sp-body', 'sp-ck'); delete d.dataset.done; if (cls) d.classList.add(cls); }
        saved();
      }
      const bullets = createBullets({ ed, line: lineAtCaret, lines: selectedLines, saved });
      /** the bar follows the caret: is this line a bullet, a checklist line? The level buttons show on a bullet (touch has no Tab key) */
      function paintLists() {
        const d = lineAtCaret(), li = isBullet(d) && ed.isContentEditable;
        liBtn.setAttribute('aria-pressed', String(li)); ckBtn.setAttribute('aria-pressed', String(!!d?.classList.contains('sp-ck')));
        outBtn.hidden = inBtn.hidden = !li; outBtn.disabled = li && !depthOf(d);
      }
      listen(document, 'selectionchange', () => { if (document.activeElement === ed) paintLists(); });
      ed.addEventListener('input', (e) => {
        if (wrapTopText()) caretEnd();
        bullets.input(e);
        if (e.inputType === 'insertParagraph') {   // the new line is body text, unticked — not a copy of the title / ticked item
          const d = lineAtCaret();
          if (d) { d.classList.remove('sp-title', 'sp-h'); delete d.dataset.done; }
        }
        saved();
      });
      ed.addEventListener('paste', (e) => {   // plain text in, so notes stay clean
        e.preventDefault();
        const t = e.clipboardData?.getData('text/plain'); if (t) document.execCommand('insertText', false, t);
      });
      ed.addEventListener('pointerdown', (e) => {   // the round checkbox at the start of a checklist line
        const d = e.target.closest?.('.sp-ck'); if (!d || d.parentNode !== ed || ed.isContentEditable === false) return;
        const x = e.clientX - d.getBoundingClientRect().left;
        if (x < 26) { e.preventDefault(); if (d.dataset.done) delete d.dataset.done; else d.dataset.done = '1'; saved(); }
      });
      ed.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        if (bullets.key(e)) { e.preventDefault(); paintLists(); return; }
        const mod = e.metaKey || e.ctrlKey;
        if (e.key === 'Enter' && !mod && !e.shiftKey) {
          const d = lineAtCaret();
          if (d?.classList.contains('sp-ck') && !d.textContent.trim()) { e.preventDefault(); d.classList.remove('sp-ck'); delete d.dataset.done; saved(); }   // empty item ends the list
          return;
        }
        if (e.key === 'Backspace' && !mod && openId && !ed.textContent.trim() && ed.querySelectorAll('div').length <= 1) {   // empty note: gone
          e.preventDefault();
          const nid = openId; cache.delete(nid); clearTimeout(saveT); saveT = 0;
          selfWrite = true; store.actions.scratchPurge(nid); selfWrite = false;
          openId = null; renderList();
          const nxt = shown()[0];
          open(nxt?.id || null, !single());
          if (single()) backToList();   // one pane: back to the list, focus on the next note (not <body>)
          announce('Note deleted');
          return;
        }
        if (!mod) return;
        const k = e.key.toLowerCase();
        if (e.shiftKey && (k === 'l' || e.code === 'Digit9')) { e.preventDefault(); toggleChecklist(); paintLists(); }   // ⌘⇧9 as in Google Docs, ⌘⇧L as in Notes
        else if ((e.shiftKey && k === 't') || (e.altKey && e.code === 'Digit1')) { e.preventDefault(); setStyle('sp-title'); }
        else if ((e.shiftKey && k === 'h') || (e.altKey && e.code === 'Digit2')) { e.preventDefault(); setStyle('sp-h'); }
        else if ((e.shiftKey && k === 'j') || (e.altKey && e.code === 'Digit3')) { e.preventDefault(); setStyle(''); }
        // ⌘B / ⌘I / ⌘U: the browser's own contenteditable formatting
      });

      // ---- pin / delete / recover ----
      function togglePin() {
        const n = openId && noteById(openId); if (!n) return;
        n.pinned = !n.pinned; flush(); selfWrite = true; store.actions.scratchSave(n); selfWrite = false;
        renderList(); paintBar(); announce(n.pinned ? 'Pinned' : 'Unpinned');
      }
      function trashOpen() {
        const n = openId && noteById(openId); if (!n) return;
        flush();
        const nxtList = shown(), i = nxtList.findIndex((x) => x.id === n.id);
        if (!info(n).text.trim()) { selfWrite = true; store.actions.scratchPurge(n.id); selfWrite = false; }
        else { n.deleted = Date.now(); n.pinned = false; selfWrite = true; store.actions.scratchSave(n); selfWrite = false; }
        openId = null; renderList();
        const nxt = nxtList[i + 1] || nxtList[i - 1];
        open(nxt && nxt.id !== n.id ? nxt.id : null, false);
        if (single()) backToList();
        else (itemEls.get(openId) || list.querySelector('.sp-item, .sp-fold-b') || newBtn).focus({ preventScroll: true });
        announce('Moved to Recently Deleted');
      }
      function recover() {
        const n = openId && noteById(openId); if (!n) return;
        n.deleted = null; n.updated = Date.now(); selfWrite = true; store.actions.scratchSave(n); selfWrite = false;
        folder = 'notes'; renderList(); open(n.id, true); announce('Recovered');
      }
      function purgeOpen() {   // permanent, only from Recently Deleted
        const n = openId && noteById(openId); if (!n?.deleted) return;
        selfWrite = true; store.actions.scratchPurge(n.id); selfWrite = false; cache.delete(n.id);
        openId = null; renderList();
        const nxt = shown()[0];
        open(nxt?.id || null, false);
        if (single()) shell.dataset.pane = 'list';
        (list.querySelector('.sp-item') || folderBack).focus({ preventScroll: true });
      }

      // ---- search + list keys ----
      search.addEventListener('input', () => { query = fold(search.value.trim()); renderList(); at = 0; find(true); });
      search.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && search.value) { e.preventDefault(); clearQuery(); renderList(); }
        else if (e.key === 'ArrowDown' || e.key === 'Enter') { const f = list.querySelector('.sp-item'); if (f) { e.preventDefault(); f.focus(); if (e.key === 'Enter') f.click(); } }
      });
      list.addEventListener('keydown', (e) => {
        const it = e.target.closest('.sp-item, .sp-fold-b'); if (!it || e.metaKey || e.ctrlKey || e.altKey) return;
        const all = [...list.querySelectorAll('.sp-item, .sp-fold-b')], i = all.indexOf(it), fid = it.classList.contains('sp-fold-b') ? it.parentNode.dataset.id : null;
        const up = folder === 'notes' && parentOf(sc().notes, fid || it.dataset.id);
        const stop = () => { e.preventDefault(); e.stopPropagation(); };
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = all[clamp(i + (e.key === 'ArrowDown' ? 1 : -1), 0, all.length - 1)]; n.focus(); if (n.dataset.id) { const t = n.dataset.id; open(t, false); itemEls.get(t)?.focus(); } }
        else if (e.key === 'ArrowLeft' && fid && openFolders.has(fid)) { stop(); toggleFolder(fid, false); }
        else if (e.key === 'ArrowLeft' && (fid || (up && row(up)))) { stop(); if (up) row(up)?.focus(); }
        else if (fid) {
          if (e.key === 'ArrowRight') { stop(); if (openFolders.has(fid)) all[i + 1]?.focus(); else toggleFolder(fid, true); }
          else if (e.key === 'F2') { stop(); nameFolder(fid); }
          else if (e.key === 'Backspace' || e.key === 'Delete') { stop(); deleteFolder(fid); }
        }
        else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); pick(it.dataset.id); }
        else if ((e.key === 'Backspace' || e.key === 'Delete') && folder === 'notes') { e.preventDefault(); open(it.dataset.id, false); trashOpen(); }
      });
      // global shortcuts while the scratchpad is the open page
      listen(document, 'keydown', (e) => {
        if (current !== 'scratchpad' || !(e.metaKey || e.ctrlKey) || e.defaultPrevented) return;
        const k = e.key.toLowerCase();
        if ((k === 'n' && !e.shiftKey) || (e.altKey && e.code === 'KeyN')) { e.preventDefault(); newNote(); }
        else if (k === 'f' && !e.shiftKey && !e.altKey) { e.preventDefault(); showPane('list'); search.focus(); search.select(); }
        else if (k === 'g' && !e.altKey && query && openId) { e.preventDefault(); flip(e.shiftKey ? -1 : 1); }
      });

      // a phone's keyboard covers the foot of the page: the icons ride just above it
      const vv = window.visualViewport;
      function rideKeyboard() {
        const on = !finePointer && document.activeElement === ed && vv, b = main.getBoundingClientRect();
        const over = on ? clamp(b.bottom - (vv.offsetTop + vv.height), 0, Math.max(0, b.height - foot.offsetHeight - 60)) : 0;
        foot.style.transform = over > 1 ? `translateY(${-over}px)` : ''; paper.style.scrollPaddingBottom = paper.style.paddingBottom = over > 1 ? `${over + 48}px` : '';
      }
      if (vv) { listen(vv, 'resize', rideKeyboard); listen(vv, 'scroll', rideKeyboard); listen(document, 'scroll', rideKeyboard, { capture: true, passive: true }); listen(ed, 'focus', rideKeyboard); listen(ed, 'blur', rideKeyboard); }

      // narrow: one pane at a time
      function showPane(p) { shell.dataset.pane = p; if (p === 'list') (itemEls.get(openId) || list.querySelector('.sp-item'))?.focus({ preventScroll: true }); }
      const single = () => shell.clientWidth > 0 && shell.clientWidth <= 620;   // matches the @container query in planner.css
      function backToList() { shell.dataset.pane = 'list'; (itemEls.get(openId) || list.querySelector('.sp-item, .sp-fold-b') || newBtn).focus({ preventScroll: true }); }

      // first paint: the last open note
      const start = sc().openId && noteById(sc().openId) && !noteById(sc().openId).deleted ? sc().openId : null;
      renderList();
      open(start, false);
      if (!start) shell.dataset.pane = 'list';
      cleanups.push(store.on('scratch', () => { if (selfWrite) return; renderList(); if (openId && !noteById(openId)) open(null, false); else if (openId) showLatest(); }),
        () => { clearTimeout(listT); flush(); if (canPaint) { CSS.highlights.delete('sp-find'); CSS.highlights.delete('sp-find-on'); } });
      return {
        sec,
        shown() {},   // round 11: landing here leaves focus on the title so ← → keep working; typing jumps into the note (type below)
        type() { if (finePointer && openId && !noteById(openId)?.deleted && shell.dataset.pane === 'editor' && ed.getClientRects().length) { ed.focus({ preventScroll: true }); caretEnd(); } },
        leave: flush,
        export: () => sc().notes.filter((n) => !n.deleted && !n.folder).map((n) => ({ id: n.id, title: info(n).title, text: noteText(n.html) })),
      };
    }

    // =====================================================================
    // sub switching — each view is built once (the opening one now, the rest in idle time) and kept laid out;
    // a switch flips classes: no rebuild, no animation, no synchronous measuring.
    // =====================================================================
    const builders = { today: buildToday, calendar: buildCal, schedule: buildSched, scratchpad: buildScratch };
    const views = {};
    let current = null;
    const setOff = (sec, off) => {
      sec.classList.toggle('is-off', off);
      sec.inert = off;
      if (off) sec.setAttribute('aria-hidden', 'true'); else sec.removeAttribute('aria-hidden');
    };
    function view(sub) {
      if (views[sub]) return views[sub];
      const v = views[sub] = builders[sub]();
      setOff(v.sec, sub !== current);
      root.insertBefore(v.sec, dlg);
      return v;
    }

    // ---------- full screen: a modal <dialog> (top layer, above the room panel's transform) + the Fullscreen API ----------
    const fullTabs = SUBS.map((s) => h('button', { class: 'pl-full-tab', type: 'button', 'data-sub': s, text: s === 'today' ? 'to-dos' : s, onclick: () => go('planner', s) }));
    const fullClose = h('button', { class: 'pl-btn pl-icon pl-full-x', type: 'button', 'aria-label': 'Exit full screen', title: 'Exit full screen', onclick: () => closeFull() },
      h('span', { 'aria-hidden': 'true', text: '×' }));
    const fullBody = h('div', { class: 'pl-full-body' });
    const fullIn = h('div', { class: 'pl-full-in' }, h('nav', { class: 'pl-full-bar', 'aria-label': 'Planner' }, h('div', { class: 'pl-full-tabs' }, fullTabs), fullClose), fullBody);
    const dlg = h('dialog', { class: 'pl-full', 'aria-label': 'Planner, full screen' }, fullIn);
    root.append(dlg);
    let full = null;   // { btn } while open
    const paintFullTabs = () => fullTabs.forEach((b) => { if (b.dataset.sub === current) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    const paintFullBtns = () => root.querySelectorAll('.pl-full-btn').forEach((b) => { const on = !!full; b.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen'); b.title = on ? 'Exit full screen (e or enter)' : 'Full screen (e or enter)'; b.setAttribute('aria-pressed', String(on)); });
    function toggleFull(btn) { if (full) closeFull(); else openFull(btn); }
    function openFull(btn) {
      if (full || !current) return;
      full = { btn };
      fullBody.append(views[current].sec);
      paintFullTabs(); paintFullBtns();
      try { dlg.showModal(); } catch { dlg.setAttribute('open', ''); }
      if (fullIn.requestFullscreen && document.fullscreenEnabled) fullIn.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
      views[current].shown?.();
      (views[current].sec.querySelector('.pl-full-btn') || fullClose).focus({ preventScroll: true });
      announce('Full screen');
    }
    function closeFull() {
      if (!full) return;
      full = null;
      if (document.fullscreenElement === fullIn) document.exitFullscreen().catch(() => {});
      if (dlg.open) dlg.close();
      for (const s of SUBS) if (views[s] && views[s].sec.parentNode === fullBody) root.insertBefore(views[s].sec, dlg);
      paintFullBtns();
      const back = views[current]?.sec.querySelector('.pl-full-btn');
      back?.focus({ preventScroll: true });
    }
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); closeFull(); });   // Escape
    dlg.addEventListener('close', () => { if (full) closeFull(); });
    listen(document, 'fullscreenchange', () => { if (full && !document.fullscreenElement) closeFull(); });
    // round 26: E expands the open planner page to full screen (E again, or Esc, brings it back), like E on a class's
    // course page. Not while typing, with a modifier, or with another dialog open; only while the planner is on screen.
    // Enter does the same when focus sits on the page itself; on a button, link, block or field it keeps its own job.
    listen(document, 'keydown', (e) => {
      const ex = e.key?.toLowerCase() === 'e', en = e.key === 'Enter' && !e.isComposing && !pressable(e.target);
      if ((!ex && !en) || e.repeat || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !current) return;
      const t = e.target; if (t?.isContentEditable || t?.closest?.('input, textarea, select')) return;
      if (!root.getClientRects().length || document.querySelector('dialog[open]:not(.pl-full)')) return;
      e.preventDefault();
      toggleFull(views[current]?.sec.querySelector('.pl-full-btn'));
    });

    // round 20: the sync chip sits in the open view's header row (on its own row above, it pushed the desk off the bottom)
    const dataWrap = eyebrow.querySelector('.pl-data-wrap');
    function dockChip(sec) {
      const tools = sec.querySelector('.pl-head .pl-tools'); if (!dataWrap || !tools || dataWrap.parentNode === tools) return;
      tools.insertBefore(dataWrap, tools.querySelector('.pl-full-btn'));
    }
    function show(sub, opts) {
      if (!SUBS.includes(sub)) sub = 'today';
      if (sub === current) return;
      if (current === 'today') views.today?.finishEdit();
      if (current === 'scratchpad') views.scratchpad?.leave();
      const prev = current && views[current];
      current = sub;
      const v = view(sub);
      root.dataset.sub = sub;
      if (prev) setOff(prev.sec, true);
      if (full) {   // switching inside full screen swaps the section in the dialog
        if (prev) root.insertBefore(prev.sec, dlg);
        fullBody.append(v.sec);
        paintFullTabs();
      }
      setOff(v.sec, false);
      dockChip(v.sec);
      v.shown?.(opts);
      if (S.nav?.station === 'planner') store.actions.setNav('planner', sub, { course: sub === 'schedule' ? views.schedule.course() : null });
    }
    show(SUBS.includes(ctx.sub) ? ctx.sub : 'today');
    // type-to-write (round 11): on Today or Scratchpad, a letter typed while focus sits on the page itself (its title,
    // the panel, the nav) moves focus into that view's text first, so the key lands there. Arrows stay free for ← →.
    const TYPE_FROM = 'body, html, .pl-title, .panel, .panel-body, #nav a';
    listen(document, 'keydown', (e) => {
      if (e.defaultPrevented || e.key.length !== 1 || e.key === ' ' || e.ctrlKey || e.metaKey || e.altKey || full) return;
      if (S.nav?.station !== 'planner' || (current !== 'today' && current !== 'scratchpad')) return;
      if (!e.target?.matches?.(TYPE_FROM) || e.target.isContentEditable) return;
      if (e.key === 'e') return;   // round 26: plain E is full screen (Shift+E still types a capital E into the text)
      views[current]?.type?.();   // focus moves before the key's default action, so the character is typed into the text
    }, true);
    // build the other views while the browser is idle, one per callback, so the first switch is a class flip
    const prebuild = () => { if (!root.isConnected) return; const next = SUBS.find((s) => !views[s]); if (!next) return; view(next); idle(prebuild); };
    idle(prebuild);

    // live countdowns + now line (cheap; every 30s, paused when hidden) — only for built views
    const tick = () => { if (document.hidden) return; views.today?.renderNext(); views.calendar?.tick(); views.schedule?.tick(); };
    const iv = setInterval(tick, 30000);
    cleanups.push(() => clearInterval(iv));
    listen(document, 'visibilitychange', tick);
    cleanups.push(store.on('change', ({ evt }) => { if (evt === 'deadlines') tick(); }));

    const api = {
      update(sub, opts) { show(sub || 'today', opts); },
      // ← / → from main.js, full screen only: step through its tabs and stop at both ends (no leaving to the hub from
      // inside full screen). Focus stays on the full-screen tab, or moves to the new view's title.
      arrow(dir) {
        if (!full) return false;
        const j = SUBS.indexOf(current) + dir;
        if (j < 0 || j >= SUBS.length) return true;
        const onTab = document.activeElement?.classList.contains('pl-full-tab');
        show(SUBS[j]); go('planner', SUBS[j]);
        (onTab ? fullTabs[j] : views[SUBS[j]].sec.querySelector('.pl-title'))?.focus({ preventScroll: true });
        return true;
      },
      exportScratch: () => view('scratchpad').export(),   // [{ id, title, text }] — plain text / markdown per note
      unmount() { closeFull(); cleanups.forEach((f) => f()); root.remove(); document.querySelectorAll('.pl-spark, .pl-glint').forEach((s) => s.remove()); },
    };
    return api;
  },
};
