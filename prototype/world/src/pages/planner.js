// Planner page module — PROTOTYPE (round 3 "One world"). Owned by the planner desk.
// today = sticky notes for immediate tasks · calendar = month grid + hard deadlines · schedule = day ribbon + week split.
// Reads/writes the shared store only (in memory). No network, no own rAF loop.

const NOTE_COLORS = ['butter', 'rose', 'sage', 'sky', 'lilac'];
const KINDS = { deep: 'deep work', class: 'class', light: 'light', rest: 'rest', review: 'review' };
const KIND_WEIGHT = { exam: 2, lab: 1.5, hw: 1 };
const WEEK_BUDGET = 20; // focus hours per week to split across courses
const DAY_START = 7 * 60, DAY_END = 24 * 60, SNAP = 15;
const TOO_MANY = 7;
const TINT = { lavender: 'lilac', sky: 'sky', mint: 'sage' }; // course tint → palette slot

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
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function fmtClock(min) {
  const hh = Math.floor(min / 60) % 24, mm = min % 60, ap = hh < 12 ? 'am' : 'pm', h12 = hh % 12 || 12;
  return mm ? `${h12}:${String(mm).padStart(2, '0')}${ap}` : `${h12}${ap}`;
}
function fmtDue(d) { return d.getHours() === 23 && d.getMinutes() === 59 ? 'end of day' : fmtClock(d.getHours() * 60 + d.getMinutes()); }
function fmtDur(min) { const hh = Math.floor(min / 60), mm = min % 60; return hh ? (mm ? `${hh}h ${mm}m` : `${hh}h`) : `${mm}m`; }
function fmtHours(x) { const r = Math.round(x * 2) / 2; return (r % 1 ? `${Math.floor(r)}½` : `${r}`).replace(/^0½/, '½') + 'h'; }

function countdown(due, now) {
  if (due < now) return { text: 'past due', level: 'past' };
  const days = Math.round((dayStart(due) - dayStart(now)) / 864e5);
  const t = fmtDue(due);
  if (days === 0) return { text: t === 'end of day' ? 'today, end of day' : `today ${t}`, level: 'now' };
  if (days === 1) return { text: `tomorrow ${t}`, level: 'soon' };
  if (days < 7) return { text: `in ${days} days · ${DOW[due.getDay()]}`, level: 'soon' };
  if (days < 14) return { text: `in ${days} days`, level: 'week' };
  return { text: `in ${Math.round(days / 7)} weeks · ${days} days`, level: 'later' };
}

// ---------- module ----------
export default {
  id: 'planner',
  subs: ['today', 'calendar', 'schedule'],
  label: 'Planner',
  subLabels: { today: 'Today', calendar: 'Calendar', schedule: 'Schedule' },

  mount(el, ctx) {
    const { store } = ctx;
    const S = store.state;
    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reduced = () => !!ctx.reducedMotion || mqReduce.matches;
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
    const course = (cid) => S.courses.find((c) => c.id === cid);
    const tintOf = (cid) => (cid ? TINT[course(cid)?.tint] || 'butter' : 'rose');
    const shortTitle = (dl) => dl.title.includes('·') ? dl.title.split('·').pop().trim() : dl.title;

    const root = h('div', { class: 'pl', 'data-sub': ctx.sub || 'today' });
    root.append(h('p', { class: 'pl-eyebrow' }, h('span', { text: "val's planner" }), h('span', { class: 'pl-sample', text: 'sample data' })));
    el.append(root);

    // =====================================================================
    // TODAY — sticky notes
    // =====================================================================
    const today = (() => {
      const count = h('span', { class: 'pl-count', 'aria-live': 'polite' });
      const addBtn = h('button', { class: 'pl-btn pl-btn-gold', type: 'button', text: '+ note', onclick: () => addDraft(freeSpot()) });
      const nextChip = h('button', { class: 'pl-chip-link', type: 'button', onclick: () => go('planner', 'calendar') });
      const hint = h('p', { class: 'pl-hint', hidden: true },
        h('span', { class: 'pl-hint-star', 'aria-hidden': 'true', text: '✦' }), ' today-sized? that\'s a lot of open notes for one day — ',
        h('button', { class: 'pl-linkish', type: 'button', text: 'park the big ones on the calendar', onclick: () => go('planner', 'calendar') }), '.');
      const help = h('p', { class: 'pl-sr', id: 'pl-note-help', text: 'Enter to edit, Space to check off, Delete to crumple, arrow keys to move.' });
      const jarBalls = h('div', { class: 'pl-jar-balls' });
      const jar = h('div', { class: 'pl-jar', 'aria-hidden': 'true' }, h('div', { class: 'pl-jar-lid' }), h('div', { class: 'pl-jar-glass' }, jarBalls), h('span', { class: 'pl-jar-label', text: 'crumpled' }));
      const empty = h('p', { class: 'pl-board-empty', text: 'all clear ✦ click the board to stick a note' });
      const board = h('div', { class: 'pl-board', role: 'list', 'aria-label': 'Sticky notes for today' }, empty, jar);
      const toast = h('div', { class: 'pl-toast', role: 'status', 'aria-live': 'polite' });

      const sec = h('section', { class: 'pl-view pl-today', 'data-sub': 'today', 'aria-label': 'Today' },
        h('header', { class: 'pl-head' },
          h('div', {}, h('h2', { class: 'pl-title', text: 'today' }),
            h('p', { class: 'pl-lede', text: 'just the right-now stuff. small enough to finish tonight.' })),
          h('div', { class: 'pl-tools' }, nextChip, count, addBtn)),
        hint, help, board, toast);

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
        const list = S.tasks.map((t) => [t, els.get(t.id)]).filter(([t, n]) => n && !(drag && drag.id === t.id) && !(editing && editing.id === t.id));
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

      function freeSpot() {
        let best = { x: .4, y: .4 }, bestD = -1;
        for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 5; gx++) {
          const x = .04 + gx * .23, y = .06 + gy * .29;
          const d = Math.min(9, ...S.tasks.map((t) => Math.hypot((t.x - x) * 1.4, t.y - y)));
          if (d > bestD) { bestD = d; best = { x, y }; }
        }
        return best;
      }

      function noteEl(t) {
        const check = h('button', { class: 'pl-check', type: 'button', tabindex: '-1' }, h('span', { 'aria-hidden': 'true', text: '✓' }));
        const del = h('button', { class: 'pl-del', type: 'button', tabindex: '-1', 'aria-label': 'Crumple note' }, h('span', { 'aria-hidden': 'true', text: '×' }));
        const text = h('p', { class: 'pl-text' });
        const paper = h('div', { class: 'pl-paper' }, h('span', { class: 'pl-tape', 'aria-hidden': 'true' }), check, text, del, h('span', { class: 'pl-curl', 'aria-hidden': 'true' }));
        const n = h('div', { class: 'pl-note', role: 'listitem', tabindex: '0', 'aria-describedby': 'pl-note-help', 'data-id': t.id }, h('span', { class: 'pl-note-shadow', 'aria-hidden': 'true' }), paper);
        ro?.observe(n);
        n.style.setProperty('--tilt', `${tilt(t.id)}deg`);
        check.addEventListener('click', (e) => { e.stopPropagation(); toggle(t.id); });
        del.addEventListener('click', (e) => { e.stopPropagation(); crumple(t.id); });
        n.addEventListener('keydown', (e) => onNoteKey(e, t.id));
        n.addEventListener('pointerdown', (e) => onNoteDown(e, t.id));
        return n;
      }

      function paint(n, t) {
        n.dataset.color = t.color;
        n.classList.toggle('is-done', t.done);
        n.querySelector('.pl-text').textContent = t.text;
        const c = n.querySelector('.pl-check');
        c.setAttribute('aria-pressed', String(t.done));
        c.setAttribute('aria-label', t.done ? 'Mark not done' : 'Check off');
        n.setAttribute('aria-label', `${t.done ? 'done: ' : ''}${t.text}`);
        if (!drag || drag.id !== t.id) place(n, t.x, t.y);
      }

      function render() {
        const ids = new Set();
        for (const t of S.tasks) {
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
        hint.hidden = open <= TOO_MANY;
        empty.hidden = S.tasks.length > 0 || !!editing;
      }

      function renderNext() {
        const t = now();
        const next = S.deadlines.map((d) => ({ ...d, at: new Date(d.due) })).filter((d) => d.at >= t).sort((a, b) => a.at - b.at)[0];
        nextChip.hidden = !next;
        if (next) {
          nextChip.replaceChildren(h('span', { class: 'pl-chip-dot', 'data-tint': tintOf(next.course), 'aria-hidden': 'true' }),
            h('span', { text: `next deadline: ${shortTitle(next)} · ${countdown(next.at, t).text}` }));
          nextChip.setAttribute('aria-label', `Next hard deadline: ${next.title}, ${countdown(next.at, t).text}. Open calendar.`);
        }
      }

      // ---- editing ----
      function editorFor(n, color, text, onDone) {
        const ta = h('textarea', { class: 'pl-edit', rows: '3', maxlength: '120', 'aria-label': 'Note text', placeholder: 'what needs doing?' });
        ta.value = text;
        const sw = h('div', { class: 'pl-swatches', role: 'radiogroup', 'aria-label': 'Note colour' },
          NOTE_COLORS.map((c) => {
            const b = h('button', { class: 'pl-swatch', type: 'button', role: 'radio', 'data-c': c, 'aria-label': c, 'aria-checked': String(c === color) });
            b.addEventListener('pointerdown', (e) => e.preventDefault()); // keep textarea focus
            b.addEventListener('click', () => { n.dataset.color = c; editing.color = c; sw.querySelectorAll('.pl-swatch').forEach((s) => s.setAttribute('aria-checked', String(s.dataset.c === c))); ta.focus(); });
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
        color = color || NOTE_COLORS[S.tasks.length % NOTE_COLORS.length];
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
            const t = store.actions.addTask(text, { x: ed.x, y: ed.y, color: ed.color });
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
        const t = S.tasks.find((k) => k.id === id), n = els.get(id);
        if (!t) return;
        const snapshot = { ...t };
        const nextFocus = () => {
          const list = [...els.values()].filter((e) => e !== n && !e.classList.contains('is-crumpling'));
          (list[0] || addBtn).focus({ preventScroll: true });
        };
        const done = () => { n?.remove(); els.delete(id); dropBall(snapshot.color); showUndo(snapshot); };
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
      function showUndo(t) {
        clearTimeout(toastTimer);
        const short = t.text.length > 28 ? t.text.slice(0, 26) + '…' : t.text;
        toast.replaceChildren(h('span', { text: `crumpled “${short}”` }),
          h('button', { class: 'pl-linkish', type: 'button', text: 'undo', onclick: () => {
            toast.classList.remove('is-on');
            const balls = jarBalls.children; balls[balls.length - 1]?.remove();
            const nt = store.actions.addTask(t.text, { x: t.x, y: t.y, color: t.color });
            if (t.done) { nt.done = true; store.emit('tasks', S.tasks); }
            els.get(nt.id)?.focus({ preventScroll: true });
          } }));
        toast.classList.add('is-on');
        toastTimer = setTimeout(() => toast.classList.remove('is-on'), 5000);
      }

      // ---- keyboard ----
      function onNoteKey(e, id) {
        if (e.target !== e.currentTarget) return;
        const t = S.tasks.find((k) => k.id === id); if (!t) return;
        const step = e.shiftKey ? .06 : .015;
        const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
        if (mv) { e.preventDefault(); store.actions.moveTask(id, clamp(t.x + mv[0], 0, 1), clamp(t.y + mv[1], 0, 1)); return; }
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
      const offTasks = store.on('tasks', render);
      cleanups.push(offTasks);
      return { sec, render, renderNext, finishEdit: () => editing && finishEdit(true) };
    })();

    // =====================================================================
    // CALENDAR — month grid + hard deadlines
    // =====================================================================
    const cal = (() => {
      const base = new Date(S.today);
      let vy = base.getFullYear(), vm = base.getMonth();
      let hl = { id: null, key: null };
      const monthTitle = h('h3', { class: 'pl-cal-month', 'aria-live': 'polite' });
      const prev = h('button', { class: 'pl-btn pl-btn-ghost', type: 'button', 'aria-label': 'Previous month', text: '‹', onclick: () => shift(-1) });
      const next = h('button', { class: 'pl-btn pl-btn-ghost', type: 'button', 'aria-label': 'Next month', text: '›', onclick: () => shift(1) });
      const grid = h('div', { class: 'pl-cal-grid', role: 'grid', 'aria-label': 'Month calendar' });
      const list = h('ol', { class: 'pl-dl-list', 'aria-label': 'Hard deadlines, soonest first' });
      const legend = h('ul', { class: 'pl-legend', 'aria-label': 'Course colours' },
        [...S.courses.map((c) => h('li', {}, h('span', { class: 'pl-chip-dot', 'data-tint': tintOf(c.id), 'aria-hidden': 'true' }), c.code)),
          h('li', {}, h('span', { class: 'pl-chip-dot', 'data-tint': 'rose', 'aria-hidden': 'true' }), 'admin')]);

      const sec = h('section', { class: 'pl-view pl-cal', 'data-sub': 'calendar', 'aria-label': 'Calendar and hard deadlines' },
        h('header', { class: 'pl-head' },
          h('div', {}, h('h2', { class: 'pl-title', text: 'calendar' }), h('p', { class: 'pl-lede', text: 'the hard stuff — dates that don’t move.' }))),
        h('div', { class: 'pl-cork' },
          h('div', { class: 'pl-cal-paper' },
            h('span', { class: 'pl-pin pl-pin-l', 'aria-hidden': 'true' }), h('span', { class: 'pl-pin pl-pin-r', 'aria-hidden': 'true' }),
            h('div', { class: 'pl-cal-top' }, prev, monthTitle, next),
            h('div', { class: 'pl-cal-dow', 'aria-hidden': 'true' }, DOW.map((d) => h('span', { text: d.slice(0, 2) }))),
            grid, legend),
          h('div', { class: 'pl-dl-card' },
            h('span', { class: 'pl-pin pl-pin-c', 'aria-hidden': 'true' }),
            h('h3', { class: 'pl-dl-title', text: 'hard deadlines' }), list)));

      const deadlines = () => S.deadlines.map((d) => ({ ...d, at: new Date(d.due) })).sort((a, b) => a.at - b.at);
      function shift(dm) { vm += dm; if (vm < 0) { vm = 11; vy--; } if (vm > 11) { vm = 0; vy++; } renderGrid(); }

      function renderGrid() {
        monthTitle.textContent = `${MONTH[vm]} ${vy}`;
        const first = new Date(vy, vm, 1), start = new Date(vy, vm, 1 - first.getDay());
        const days = new Date(vy, vm + 1, 0).getDate();
        const weeks = Math.ceil((first.getDay() + days) / 7);
        const byKey = new Map();
        for (const d of deadlines()) { const k = dateKey(d.at); if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(d); }
        const todayKey = dateKey(now());
        const rows = [];
        for (let w = 0; w < weeks; w++) {
          const row = h('div', { class: 'pl-cal-row', role: 'row' });
          for (let i = 0; i < 7; i++) {
            const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + i);
            const k = dateKey(day), items = byKey.get(k) || [], inMonth = day.getMonth() === vm;
            const label = `${DOW[day.getDay()]} ${MON[day.getMonth()]} ${day.getDate()}${items.length ? ': ' + items.map((x) => x.title).join(', ') : ''}`;
            const cell = h(items.length ? 'button' : 'div', {
              class: `pl-day${inMonth ? '' : ' is-out'}${k === todayKey ? ' is-today' : ''}${items.length ? ' has-dl' : ''}${items.some((x) => x.kind === 'exam') ? ' has-exam' : ''}${hl.key === k ? ' is-hl' : ''}`,
              role: 'gridcell', 'data-key': k, 'aria-label': label, type: items.length ? 'button' : null,
              'aria-current': k === todayKey ? 'date' : null,
            }, h('span', { class: 'pl-day-n', text: day.getDate() }),
            h('span', { class: 'pl-stamps' }, items.map((x) => h('span', { class: `pl-stamp is-${x.kind}`, 'data-tint': tintOf(x.course), title: x.title },
              h('span', { class: 'pl-stamp-t', text: x.kind === 'exam' ? `★ ${shortTitle(x)}` : shortTitle(x) })))));
            if (items.length) cell.addEventListener('click', () => select({ key: k, id: null }, 'grid'));
            row.append(cell);
          }
          rows.push(row);
        }
        grid.replaceChildren(...rows);
      }

      function renderList() {
        const t = now();
        list.replaceChildren(...deadlines().map((d) => {
          const cd = countdown(d.at, t), c = course(d.course);
          const li = h('li', {}, h('button', {
            class: `pl-dl is-${d.kind} lvl-${cd.level}${hl.id === d.id || hl.key === dateKey(d.at) ? ' is-hl' : ''}`, type: 'button', 'data-id': d.id, 'data-tint': tintOf(d.course),
            'aria-label': `${d.title}, ${d.kind}, due ${DOW[d.at.getDay()]} ${MON[d.at.getMonth()]} ${d.at.getDate()} ${fmtDue(d.at)}, ${cd.text}`,
            onclick: () => select({ id: d.id, key: dateKey(d.at) }, 'list'),
          },
          h('span', { class: 'pl-dl-bar', 'aria-hidden': 'true' }),
          h('span', { class: 'pl-dl-main' },
            h('span', { class: 'pl-dl-name', text: d.title }),
            h('span', { class: 'pl-dl-when', text: `${DOW[d.at.getDay()]} ${MON[d.at.getMonth()]} ${d.at.getDate()} · ${fmtDue(d.at)}` })),
          h('span', { class: 'pl-dl-side' },
            h('span', { class: `pl-kind is-${d.kind}`, text: d.kind }),
            h('span', { class: 'pl-dl-cd', text: cd.text }))));
          if (c) li.dataset.course = c.code;
          return li;
        }));
      }

      function select(sel, from) {
        const same = hl.key === sel.key && hl.id === sel.id;
        hl = same ? { id: null, key: null } : sel;
        if (!same && sel.key) { const [y, m] = sel.key.split('-').map(Number); if (y !== vy || m !== vm) { vy = y; vm = m; } }
        renderGrid(); renderList();
        if (same) return;
        if (from === 'grid') list.querySelector('.pl-dl.is-hl')?.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
        else grid.querySelector('.pl-day.is-hl')?.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
        const target = from === 'grid' ? grid.querySelector(`.pl-day[data-key="${sel.key}"]`) : list.querySelector(`.pl-dl[data-id="${sel.id}"]`);
        target?.focus({ preventScroll: true });
      }

      renderGrid(); renderList();
      return { sec, tick() { renderList(); renderGrid(); } };
    })();

    // =====================================================================
    // SCHEDULE — day ribbon + week recommendation
    // =====================================================================
    const sched = (() => {
      const ribbon = h('div', { class: 'pl-ribbon', role: 'list', 'aria-label': 'Recommended plan for today, 7am to midnight' });
      const ticks = h('div', { class: 'pl-ticks', 'aria-hidden': 'true' });
      for (let m = DAY_START; m <= DAY_END; m += 60) ticks.append(h('span', { class: `pl-tick${(m / 60) % 3 ? '' : ' is-major'}`, style: `--p:${(m - DAY_START) / (DAY_END - DAY_START)}`, text: fmtClock(m).replace('12am', '12') }));
      const nowLine = h('div', { class: 'pl-now', 'aria-hidden': 'true' }, h('span', { class: 'pl-now-tag', text: 'now' }));
      const status = h('p', { class: 'pl-sched-status', 'aria-live': 'polite' });
      // focus timer on the current/next block → store.startFocus (the ice's "focus spiral" mode carves it)
      const focusBtn = h('button', { class: 'pl-btn pl-btn-gold pl-focus-start', type: 'button', onclick: () => { const b = focusBlock(); store.actions.startFocus(25, b ? b.label : 'focus'); stopBtn.focus(); } });
      const stopBtn = h('button', { class: 'pl-btn pl-focus-stop', type: 'button', text: 'stop focus', onclick: () => { store.actions.stopFocus(); focusBtn.focus(); } });
      const focusState = h('span', { class: 'pl-focus-state', 'aria-live': 'polite' });
      const focusRow = h('div', { class: 'pl-focus' }, focusBtn, stopBtn, focusState);
      const legend = h('ul', { class: 'pl-legend pl-legend-kinds' }, Object.entries(KINDS).map(([k, v]) => h('li', {}, h('span', { class: 'pl-kind-sw', 'data-kind': k, 'aria-hidden': 'true' }), v)));
      const bars = h('ul', { class: 'pl-bars' });
      const totals = h('p', { class: 'pl-week-total' });

      const sec = h('section', { class: 'pl-view pl-sched', 'data-sub': 'schedule', 'aria-label': 'Schedule' },
        h('header', { class: 'pl-head' },
          h('div', {}, h('h2', { class: 'pl-title', text: 'schedule' }), h('p', { class: 'pl-lede', text: 'a rough shape for the day — a suggestion, not a contract.' }))),
        h('div', { class: 'pl-wood' },
          h('div', { class: 'pl-sched-top' }, h('h3', { class: 'pl-h3', text: `${DOW[new Date(S.today).getDay()]} · ${MON[new Date(S.today).getMonth()]} ${new Date(S.today).getDate()}` }), status),
          focusRow,
          h('div', { class: 'pl-ribbon-wrap' }, ticks, h('div', { class: 'pl-ribbon-track' }, ribbon, nowLine)),
          legend,
          h('p', { class: 'pl-tip', text: 'drag the end of a block to stretch it (or focus its handle and use the arrow keys).' })),
        h('div', { class: 'pl-wood pl-week' },
          h('h3', { class: 'pl-h3', text: 'this week, roughly' }),
          h('p', { class: 'pl-rule' }, h('strong', { text: 'rule: ' }), `${WEEK_BUDGET} focus hours, split by how soon things are due (weight = 1 ÷ weeks left); labs ×1.5, exams ×2; admin gets a flat ½h.`),
          bars, totals));

      const pct = (m) => (clamp(m, DAY_START, DAY_END) - DAY_START) / (DAY_END - DAY_START);
      const sorted = () => [...S.schedule].sort((a, b) => a.start - b.start);
      const nowMin = () => { const t = now(); return t.getHours() * 60 + t.getMinutes(); };
      const focusBlock = () => { const m = nowMin(), items = sorted(); return items.find((b) => m >= b.start && m < b.end) || items.find((b) => b.start > m) || null; };
      function renderFocus() {
        const f = S.focus, b = focusBlock();
        focusBtn.hidden = !!f; stopBtn.hidden = !f;
        focusBtn.textContent = `focus 25 min${b ? ` · ${b.label}` : ''}`;
        focusBtn.setAttribute('aria-label', `Start a 25 minute focus session${b ? ` on ${b.label}` : ''}`);
        if (f) { const end = new Date(f.startedAt + f.minutes * 6e4); focusState.textContent = `focusing: ${f.label} · until ${fmtClock(end.getHours() * 60 + end.getMinutes())}`; }
        else focusState.textContent = '';
      }

      function renderRibbon() {
        const items = sorted(), out = [];
        let cursor = DAY_START;
        const gap = (a, b) => { if (b - a >= 30) out.push(h('div', { class: `pl-gap${b - a < 75 ? ' is-narrow' : ''}`, role: 'listitem', style: `--s:${pct(a)};--e:${pct(b)}`, 'aria-label': `free ${fmtClock(a)} to ${fmtClock(b)}` }, h('span', { text: `free · ${fmtDur(b - a)}` }))); };
        for (const b of items) {
          gap(cursor, b.start);
          const grip = h('span', { class: 'pl-grip', tabindex: '0', role: 'slider', 'aria-label': `End time of ${b.label}`, 'aria-valuemin': b.start + SNAP, 'aria-valuemax': DAY_END, 'aria-valuenow': b.end, 'aria-valuetext': fmtClock(b.end) });
          const blk = h('div', { class: `pl-blk${b.end - b.start <= 45 ? ' is-short' : ''}`, role: 'listitem', 'data-kind': b.kind, 'data-id': b.id, style: `--s:${pct(b.start)};--e:${pct(b.end)}`, title: `${b.label} · ${fmtClock(b.start)}–${fmtClock(b.end)}` },
            h('span', { class: 'pl-blk-label', text: b.label }),
            h('span', { class: 'pl-blk-time', text: `${fmtClock(b.start)}–${fmtClock(b.end)}` }),
            grip);
          grip.addEventListener('pointerdown', (e) => startResize(e, b.id));
          grip.addEventListener('keydown', (e) => {
            const d = { ArrowRight: SNAP, ArrowDown: SNAP, ArrowLeft: -SNAP, ArrowUp: -SNAP }[e.key];
            if (!d) return; e.preventDefault(); resize(b.id, b.end + d, true);
            ribbon.querySelector(`.pl-blk[data-id="${b.id}"] .pl-grip`)?.focus();
          });
          out.push(blk);
          cursor = Math.max(cursor, b.end);
        }
        gap(cursor, DAY_END);
        ribbon.replaceChildren(...out);
        renderNow();
      }
      function limitFor(id) { const items = sorted(), i = items.findIndex((b) => b.id === id); return { min: items[i].start + SNAP, max: items[i + 1] ? items[i + 1].start : DAY_END }; }
      function resize(id, end, commit) {
        const b = S.schedule.find((x) => x.id === id); if (!b) return;
        const { min, max } = limitFor(id);
        const v = clamp(Math.round(end / SNAP) * SNAP, min, max);
        if (v === b.end && !commit) return;
        b.end = v; // in memory, shared state
        renderRibbon();
        if (commit) store.emit('schedule', S.schedule);
      }
      function startResize(e, id) {
        e.preventDefault(); e.stopPropagation();
        const vertical = getComputedStyle(ribbon).getPropertyValue('--vertical').trim() === '1';
        const r = ribbon.getBoundingClientRect(), span = DAY_END - DAY_START;
        const toMin = (ev) => DAY_START + span * (vertical ? (ev.clientY - r.top) / r.height : (ev.clientX - r.left) / r.width);
        root.classList.add('is-resizing');
        const mv = (ev) => resize(id, toMin(ev), false);
        const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); root.classList.remove('is-resizing'); store.emit('schedule', S.schedule); };
        window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
      }

      function renderNow() {
        const m = nowMin(), items = sorted();
        const inDay = m >= DAY_START && m < DAY_END;
        nowLine.hidden = !inDay;
        nowLine.style.setProperty('--p', pct(m));
        ribbon.querySelectorAll('.pl-blk').forEach((el) => {
          const b = S.schedule.find((x) => x.id === el.dataset.id);
          el.classList.toggle('is-now', !!b && m >= b.start && m < b.end);
          el.classList.toggle('is-past', !!b && m >= b.end);
        });
        const cur = items.find((b) => m >= b.start && m < b.end), nxt = items.find((b) => b.start > m);
        if (!inDay) status.textContent = m < DAY_START ? `day starts at 7am · first up: ${items[0]?.label || 'nothing'}` : 'past midnight — sleep is the plan ✦';
        else if (cur) status.textContent = `now: ${cur.label} · until ${fmtClock(cur.end)}${nxt ? ` · then ${nxt.label}` : ''}`;
        else status.textContent = nxt ? `free right now · next: ${nxt.label} at ${fmtClock(nxt.start)}` : 'free for the rest of the night';
        renderFocus();
      }

      // heuristic: weight = KIND_WEIGHT / max(1, weeksLeft); split WEEK_BUDGET by course share; admin flat ½h
      function recommend() {
        const t = now(), per = new Map(); let admin = null;
        for (const d of S.deadlines) {
          const at = new Date(d.due); if (at < t) continue;
          const days = (dayStart(at) - dayStart(t)) / 864e5;
          if (!d.course) { if (!admin || at < admin.at) admin = { ...d, at, days }; continue; }
          const w = (KIND_WEIGHT[d.kind] || 1) / Math.max(1, days / 7);
          const p = per.get(d.course) || { w: 0, next: null, items: [] };
          p.w += w; p.items.push(d); if (!p.next || at < p.next.at) p.next = { ...d, at, days };
          per.set(d.course, p);
        }
        const sum = [...per.values()].reduce((a, p) => a + p.w, 0) || 1;
        return { rows: S.courses.filter((c) => per.has(c.id)).map((c) => ({ c, ...per.get(c.id), hours: WEEK_BUDGET * per.get(c.id).w / sum })).sort((a, b) => b.hours - a.hours), admin };
      }
      function renderWeek() {
        const { rows, admin } = recommend(), t = now();
        const max = Math.max(...rows.map((r) => r.hours), 1);
        bars.replaceChildren(...rows.map((r) => h('li', { class: 'pl-barrow', 'data-tint': tintOf(r.c.id) },
          h('span', { class: 'pl-bar-name', text: r.c.code }),
          h('span', { class: 'pl-bar-track' }, h('span', { class: 'pl-bar-fill', style: `--w:${r.hours / max}` })),
          h('span', { class: 'pl-bar-h', text: fmtHours(r.hours) }),
          h('span', { class: 'pl-bar-why', text: `next: ${shortTitle(r.next)} ${countdown(r.next.at, t).text}${r.items.some((d) => d.kind === 'exam') ? ' · exam on the horizon' : ''}` }))),
        admin ? h('li', { class: 'pl-barrow is-admin', 'data-tint': 'rose' },
          h('span', { class: 'pl-bar-name', text: 'admin' }),
          h('span', { class: 'pl-bar-track' }, h('span', { class: 'pl-bar-fill', style: `--w:${0.5 / max}` })),
          h('span', { class: 'pl-bar-h', text: '½h' }),
          h('span', { class: 'pl-bar-why', text: `${admin.title} — ${countdown(admin.at, t).text}. do it first, it’s tiny.` })) : null);
        const planned = S.schedule.filter((b) => b.course).reduce((a, b) => a + b.end - b.start, 0);
        totals.textContent = `today’s ribbon already holds ${fmtDur(planned)} of course time.`;
      }

      renderRibbon(); renderWeek();
      const off = store.on('schedule', () => { renderNow(); renderWeek(); });
      cleanups.push(off, store.on('focus', renderFocus));
      return { sec, tick() { renderNow(); renderWeek(); }, course: () => focusBlock()?.course ?? null };
    })();

    root.append(today.sec, cal.sec, sched.sec);

    // ---------- sub switching ----------
    let current = null;
    function show(sub, animate) {
      if (!['today', 'calendar', 'schedule'].includes(sub)) sub = 'today';
      if (sub === current) return;
      if (current === 'today') today.finishEdit();
      const prevSec = root.querySelector(`.pl-view[data-sub="${current}"]`);
      current = sub;
      root.dataset.sub = sub;
      for (const s of root.querySelectorAll('.pl-view')) {
        const on = s.dataset.sub === sub;
        s.hidden = !on;
        s.classList.remove('is-entering');
      }
      const next = root.querySelector(`.pl-view[data-sub="${sub}"]`);
      if (animate && prevSec && !reduced()) { void next.offsetWidth; next.classList.add('is-entering'); }
      if (sub === 'today') today.render();
      // tell the world which class is in view (the schedule's current/next block), so the ice can write about it
      if (S.nav?.station === 'planner') store.actions.setNav('planner', sub, { course: sub === 'schedule' ? sched.course() : null });
    }
    show(['today', 'calendar', 'schedule'].includes(ctx.sub) ? ctx.sub : 'today', false);

    // live countdowns + now marker (cheap; once every 30s, paused when hidden)
    const tick = () => { if (document.hidden) return; today.renderNext(); cal.tick(); sched.tick(); };
    const iv = setInterval(tick, 30000);
    cleanups.push(() => clearInterval(iv));
    listen(document, 'visibilitychange', tick);
    cleanups.push(store.on('change', ({ evt }) => { if (evt === 'deadlines') { today.renderNext(); cal.tick(); sched.tick(); } }));

    const api = {
      update(sub) { show(sub || 'today', true); },
      unmount() { cleanups.forEach((f) => f()); root.remove(); document.querySelectorAll('.pl-spark, .pl-glint').forEach((s) => s.remove()); },
    };
    return api;
  },
};
