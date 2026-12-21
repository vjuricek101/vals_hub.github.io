// Shared store — owned by producer. Still holds sample data until workstream 2. The planner's slices (tasks, blocks, pad, scratch) persist to
// localStorage (round 5); `?fresh` in the URL or store.actions.resetPlanner() starts from the sample again.
const today = new Date(2026, 11, 19); // Sat Dec 19 2026 (local date)
const d = (m, day, h = 23, min = 59) => new Date(2026 + (m < 11 ? 1 : 0), m, day, h, min).toISOString();
let seq = 100;
const dayKey = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
const dk = (offset) => dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset)); // sample day + n
const id = (p) => `${p}${++seq}`;
const keyMs = (k) => { const [y, m, dd] = k.split('-').map(Number); return new Date(y, m - 1, dd).getTime(); };
const wday = (k) => { const [y, m, dd] = k.split('-').map(Number); return new Date(y, m - 1, dd).getDay(); };
const occursOn = (b, k) => { const bd = b.day || k; if (b.skip?.includes(k)) return false; return bd === k || (b.repeat === 'weekly' && bd < k && wday(bd) === wday(k)); };

const state = {
  today: today.toISOString(),
  user: { name: 'val', hubName: "val's hub" },
  // immediate tasks only — sticky notes (x,y in 0..1 of the board)
  tasks: [
    // `line` = the notes-pad line that made it (pad-made notes follow their line; board-made notes have none)
    { id: 't1', text: 'print EE 180 formula sheet', done: false, color: 'butter', x: .08, y: .12, line: 'p1' },
    { id: 't2', text: 'email TA re: lab checkoff time', done: false, color: 'rose', x: .38, y: .08, line: 'p2' },
    { id: 't3', text: 'oat milk + batteries', done: false, color: 'sage', x: .66, y: .16, line: 'p3' },
    { id: 't4', text: 'sanity-check CS 217 roofline numbers', done: false, color: 'sky', x: .18, y: .5, line: 'p4' },
    { id: 't5', text: 'water the pothos', done: true, doneOnce: true, color: 'lilac', x: .55, y: .52, line: 'p5' },
  ],
  // hard deadlines
  deadlines: [
    { id: 'd1', title: 'Winter housing form', course: null, due: d(11, 21, 17, 0), kind: 'admin' },
    { id: 'd2', title: 'EE 180 · HW 1', course: 'ee180', due: d(0, 8), kind: 'hw' },
    { id: 'd3', title: 'CS 217 · Lab 1', course: 'cs217', due: d(0, 12, 17, 0), kind: 'lab' },
    { id: 'd4', title: 'EE 292A · Synthesis lab', course: 'ee292a', due: d(0, 15), kind: 'lab' },
    { id: 'd5', title: 'CS 217 · Paper review 1', course: 'cs217', due: d(0, 20), kind: 'hw' },
    { id: 'd6', title: 'EE 180 · Midterm', course: 'ee180', due: d(0, 29, 18, 0), kind: 'exam' },
  ],
  // recommended rough allocation (minutes from midnight), one array for the whole plan. kind: deep | class | light | rest | review
  // Every block has a `day` ('YYYY-MM-DD', local). `schedule` (below) is TODAY's slice of it, so hub + ice keep reading
  // today's blocks exactly as before; the planner's calendar shows the week and moves blocks across days.
  blocks: [
    { id: 's1', day: dk(0), start: 9 * 60, end: 10 * 60 + 30, label: 'Deep work · EE 180 HW 1', kind: 'deep', course: 'ee180' },
    { id: 's2', day: dk(0), start: 10 * 60 + 30, end: 11 * 60, label: 'Walk + tea', kind: 'rest' },
    { id: 's3', day: dk(0), start: 11 * 60, end: 12 * 60 + 30, label: 'CS 217 reading', kind: 'class', course: 'cs217' },
    { id: 's4', day: dk(0), start: 12 * 60 + 30, end: 13 * 60 + 30, label: 'Lunch', kind: 'rest' },
    { id: 's5', day: dk(0), start: 14 * 60, end: 15 * 60 + 30, label: 'EE 292A synthesis lab', kind: 'deep', course: 'ee292a' },
    { id: 's6', day: dk(0), start: 16 * 60, end: 16 * 60 + 45, label: 'Sticky-note sweep', kind: 'light' },
    { id: 's7', day: dk(0), start: 19 * 60, end: 20 * 60, label: 'Formula sheet review', kind: 'review', course: 'ee180' },
    { id: 's8', day: dk(0), start: 22 * 60 + 30, end: 23 * 60, label: 'Wind down', kind: 'rest' },
    // the rest of the week (sample)
    { id: 's9', day: dk(1), start: 10 * 60, end: 11 * 60 + 30, label: 'EE 180 HW 1 · problems 1–3', kind: 'deep', course: 'ee180' },
    { id: 's10', day: dk(1), start: 13 * 60 + 30, end: 14 * 60 + 30, label: 'Laundry + room reset', kind: 'light' },
    { id: 's11', day: dk(1), start: 16 * 60, end: 17 * 60, label: 'CS 217 paper skim', kind: 'class', course: 'cs217' },
    { id: 's12', day: dk(1), start: 21 * 60, end: 21 * 60 + 45, label: 'Plan the week', kind: 'review' },
    { id: 's13', day: dk(2), start: 9 * 60 + 30, end: 10 * 60, label: 'Winter housing form', kind: 'light' },
    { id: 's14', day: dk(2), start: 10 * 60, end: 12 * 60, label: 'CS 217 Lab 1 · setup', kind: 'deep', course: 'cs217' },
    { id: 's15', day: dk(2), start: 14 * 60, end: 15 * 60 + 30, label: 'EE 292A Stratus tutorial', kind: 'class', course: 'ee292a' },
    { id: 's16', day: dk(2), start: 18 * 60, end: 19 * 60, label: 'Run + dinner', kind: 'rest' },
    { id: 's17', day: dk(3), start: 9 * 60, end: 11 * 60, label: 'EE 180 HW 1 · problems 4–6', kind: 'deep', course: 'ee180' },
    { id: 's18', day: dk(3), start: 13 * 60, end: 14 * 60, label: 'Formula sheet · pipelining', kind: 'review', course: 'ee180' },
    { id: 's19', day: dk(3), start: 15 * 60, end: 16 * 60, label: 'Gift shopping', kind: 'light' },
    { id: 's20', day: dk(4), start: 10 * 60, end: 12 * 60, label: 'CS 217 Lab 1 · roofline', kind: 'deep', course: 'cs217' },
    { id: 's21', day: dk(4), start: 15 * 60, end: 16 * 60 + 30, label: 'Pack', kind: 'light' },
    { id: 's22', day: dk(5), start: 11 * 60, end: 12 * 60, label: 'Light review · EE 292A', kind: 'review', course: 'ee292a' },
    { id: 's23', day: dk(5), start: 18 * 60, end: 21 * 60, label: 'Christmas Eve', kind: 'rest' },
    { id: 's24', day: dk(6), start: 9 * 60 + 30, end: 11 * 60, label: 'Slow morning', kind: 'rest' },
  ],
  // today's blocks, incl. weekly-repeating ones (repeat: 'weekly' → same weekday, every week from `day` on)
  get schedule() { const k = dayKey(now()); return this.blocks.filter((b) => occursOn(b, k)); },
  courses: [
    { id: 'cs217', code: 'CS 217', title: 'Hardware Accelerators for Machine Learning', glass: 'fluted', tint: 'lavender', page: 'classes/cs217/html/cs217_coursepage.html' },
    { id: 'ee180', code: 'EE 180', title: 'Digital Systems Architecture', glass: 'fluted', tint: 'sky', page: 'classes/ee180/html/ee180_coursepage.html' },
    { id: 'ee292a', code: 'EE 292A', title: 'Digital Design Flow (Stratus → Genus → Innovus)', glass: 'fluted', tint: 'mint', page: 'classes/ee292a/html/ee292a_coursepage.html' },
    { id: 'ee272', code: 'EE 272', title: 'Design of Accelerators for Deep Learning', glass: 'fluted', tint: 'peach', page: 'classes/ee272/html/ee272_coursepage.html' },
    { id: 'physics41', code: 'PHYS 41', title: 'Mechanics', glass: 'fluted', tint: 'rose', page: 'classes/physics41/html/ph41_coursepage.html' },
    { id: 'ee102a', code: 'EE 102A', title: 'Signals and Systems I', glass: 'fluted', tint: 'lavender', page: 'classes/ee102a/html/ee102a_coursepage.html' },
  ],
  notes: [],      // notes desk fills: { id, course, title, updated, blocks:[{type,text}] }
  formulas: {},   // notes desk fills: { [courseId]: [{ tag, title, chips, rows:[{name, formula, intuition, application, example, warn}] }] }
  // Today's notes pad: one line per entry. kind title|text|bullet|check; `task` = the post-it it made; sig/off = sync bookkeeping
  pad: { lines: [
    { id: 'p0', kind: 'title', text: 'today' },
    { id: 'p1', kind: 'check', text: 'print EE 180 formula sheet', task: 't1' },
    { id: 'p2', kind: 'check', text: 'email TA re: lab checkoff time', task: 't2' },
    { id: 'p3', kind: 'check', text: 'oat milk + batteries', task: 't3' },
    { id: 'p4', kind: 'check', text: 'sanity-check CS 217 roofline numbers', task: 't4' },
    { id: 'p5', kind: 'check', text: 'water the pothos', done: true, task: 't5' },
  ] },
  // Scratchpad (Apple Notes mimic) — NOT planner data: never feeds tasks/blocks. html = the note body (first line = title)
  scratch: { notes: [], openId: null },   // note: { id, html, pinned, created, updated, deleted: null | ms }
  nav: { station: 'hub', sub: null, course: null },
  focus: null,    // { label, minutes, startedAt }
};

const subs = new Map();
const on = (evt, fn) => { if (!subs.has(evt)) subs.set(evt, new Set()); subs.get(evt).add(fn); return () => subs.get(evt).delete(fn); };
const emit = (evt, payload) => {
  for (const fn of subs.get(evt) || []) { try { fn(payload); } catch (e) { console.error(e); } }
  if (evt !== 'change') for (const fn of subs.get('change') || []) { try { fn({ evt, payload }); } catch (e) { console.error(e); } }
};
const task = (tid) => state.tasks.find((t) => t.id === tid);

const actions = {
  addTask(text, { x = .4, y = .4, color = 'butter' } = {}) { const t = { id: id('t'), text, done: false, color, x, y }; state.tasks.push(t); emit('tasks', state.tasks); return t; },
  // 'task:done' fires only the FIRST time a task is completed (doneOnce), so un-check → re-check doesn't carve another win
  toggleTask(tid) { const t = task(tid); if (!t) return; t.done = !t.done; const first = t.done && !t.doneOnce; if (t.done) t.doneOnce = true; emit('tasks', state.tasks); if (first) emit('task:done', t); },
  editTask(tid, text) { const t = task(tid); if (t) { t.text = text; emit('tasks', state.tasks); } },
  setTaskColor(tid, color) { const t = task(tid); if (t) { t.color = color; emit('tasks', state.tasks); } },
  moveTask(tid, x, y) { const t = task(tid); if (t) { t.x = x; t.y = y; emit('tasks', state.tasks); } },
  removeTask(tid) { state.tasks = state.tasks.filter((t) => t.id !== tid); emit('tasks', state.tasks); },
  // opts.course (optional): the class in view (notes tab, a planner schedule block). Omitted → kept while the station
  // stays the same, cleared on a station change. No-op (no event) when nothing changed.
  setNav(station, sub = null, opts = {}) {
    const from = state.nav;
    const course = 'course' in opts ? (opts.course ?? null) : (from.station === station ? from.course ?? null : null);
    if (from.station === station && from.sub === sub && (from.course ?? null) === course) return;
    state.nav = { station, sub, course };
    emit('nav', { station, sub, course, from });
  },
  // Schedule blocks. Both emit 'schedule' (today's blocks) once per committed change — never per pointer move.
  // moveBlock(id, { day?, start?, end? }): omitted `end` keeps the duration; omitted `day` keeps the day. Returns the block.
  moveBlock(bid, { day, start, end } = {}) {
    const b = state.blocks.find((x) => x.id === bid); if (!b) return null;
    const dur = b.end - b.start;
    if (day && b.day && day !== b.day && b.skip?.length) {   // a weekly series moved by n days: its skipped weeks move with it
      const n = Math.round((keyMs(day) - keyMs(b.day)) / 864e5);
      b.skip = b.skip.map((k) => { const d = new Date(keyMs(k)); d.setDate(d.getDate() + n); return dayKey(d); });
    }
    if (day) b.day = day;
    if (start != null) { b.start = Math.max(0, Math.min(24 * 60 - 15, start)); b.end = end != null ? end : b.start + dur; }
    else if (end != null) b.end = end;
    b.end = Math.max(b.start + 15, Math.min(24 * 60, b.end));
    emit('schedule', state.schedule);
    return b;
  },
  resizeBlock(bid, end) { return actions.moveBlock(bid, { end }); },
  // addBlock(fields): kind deep|class|light|rest|review|blocked|task; optional taskId / deadlineId (a scheduled to-do),
  // repeat: 'weekly' (shows on that weekday every week from `day` on). fields.id is kept if unused (undo).
  addBlock(fields = {}) {
    const b = { kind: 'light', label: '', day: dayKey(now()), start: 9 * 60, end: 10 * 60, ...fields };
    if (!b.id || state.blocks.some((x) => x.id === b.id)) b.id = id('b');
    b.start = Math.max(0, Math.min(24 * 60 - 15, b.start)); b.end = Math.max(b.start + 15, Math.min(24 * 60, b.end));
    state.blocks.push(b); emit('schedule', state.schedule); return b;
  },
  updateBlock(bid, patch = {}) { const b = state.blocks.find((x) => x.id === bid); if (!b) return null; const { id: _i, ...rest } = patch; Object.assign(b, rest); emit('schedule', state.schedule); return b; },
  removeBlock(bid) { const b = state.blocks.find((x) => x.id === bid); if (!b) return null; state.blocks = state.blocks.filter((x) => x !== b); emit('schedule', state.schedule); return b; },
  // Batched post-it changes (the notes pad): ONE 'tasks' event, then 'task:done' for each first-time completion made by an
  // update (adds never fire it — a line that was already ticked isn't a new win). add[].id is kept if unused (undo).
  applyTaskOps({ add = [], update = [], remove = [] } = {}) {
    const added = [], firsts = [];
    if (remove.length) { const gone = new Set(remove); state.tasks = state.tasks.filter((t) => !gone.has(t.id)); }
    for (const u of update) {
      const t = task(u.id); if (!t) continue;
      const was = t.done; Object.assign(t, u.patch);
      if (t.done && !was && !t.doneOnce) { t.doneOnce = true; firsts.push(t); }
    }
    for (const a of add) {
      const t = { done: false, color: 'butter', x: .4, y: .4, ...a };
      if (!t.id || task(t.id)) t.id = id('t');
      if (t.done) t.doneOnce = true;
      state.tasks.push(t); added.push(t);
    }
    if (add.length || update.length || remove.length) emit('tasks', state.tasks);
    for (const t of firsts) emit('task:done', t);
    return added;
  },
  setPad(lines) { state.pad = { lines }; emit('pad', state.pad); },
  // scratchpad notes
  scratchSave(note) {
    const i = state.scratch.notes.findIndex((n) => n.id === note.id);
    if (i < 0) state.scratch.notes.push(note); else state.scratch.notes[i] = note;
    emit('scratch', state.scratch); return note;
  },
  scratchNew() { const t = Date.now(); return actions.scratchSave({ id: id('n'), html: '', pinned: false, created: t, updated: t, deleted: null }); },
  scratchOpen(nid) { state.scratch.openId = nid; emit('scratch', state.scratch); },
  scratchPurge(nid) { state.scratch.notes = state.scratch.notes.filter((n) => n.id !== nid); emit('scratch', state.scratch); },
  resetPlanner() { try { localStorage.removeItem(SAVE_KEY); } catch { /* private mode */ } },
  startFocus(minutes = 25, label = 'focus') { state.focus = { label, minutes, startedAt: Date.now() }; emit('focus', state.focus); },
  stopFocus() { state.focus = null; emit('focus', null); },
};

/** The ONE shared "now": the real clock, pinned to the sample day if the real date is > 2 days from it
 *  (sample date + real time of day). Planner, hub and ice all read this so they never drift apart. */
const dayStart = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
function now() {
  const real = new Date(), base = new Date(state.today);
  if (Math.abs(dayStart(real) - dayStart(base)) <= 864e5 * 2) return real;
  base.setHours(real.getHours(), real.getMinutes(), real.getSeconds(), real.getMilliseconds());
  return base;
}

// ---------- persistence (planner slices only; everything else stays sample/in-memory) ----------
const SAVE_KEY = 'valhub.planner.v1';
try {
  if (/[?&]fresh\b/.test(location.search)) localStorage.removeItem(SAVE_KEY);
  const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
  if (saved && saved.v === 1) {
    if (Array.isArray(saved.tasks)) state.tasks = saved.tasks;
    if (Array.isArray(saved.blocks)) state.blocks = saved.blocks;
    if (saved.pad?.lines) state.pad = saved.pad;
    if (saved.scratch?.notes) state.scratch = saved.scratch;
    if (saved.seq > seq) seq = saved.seq;
  }
} catch { /* no storage: in-memory only */ }
let saveTimer = 0;
const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, seq, tasks: state.tasks, blocks: state.blocks, pad: state.pad, scratch: state.scratch })); } catch { /* full / private */ }
}, 300); };
for (const evt of ['tasks', 'schedule', 'pad', 'scratch']) on(evt, save);
addEventListener('pagehide', () => { if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; try { localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, seq, tasks: state.tasks, blocks: state.blocks, pad: state.pad, scratch: state.scratch })); } catch { /* */ } } });

export const store = { state, on, emit, actions, now, dayKey };
export default store;
