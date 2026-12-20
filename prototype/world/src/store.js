// Shared in-memory store — owned by producer. PROTOTYPE: sample data only, nothing persisted.
const today = new Date(2026, 11, 19); // Sat Dec 19 2026 (local date)
const d = (m, day, h = 23, min = 59) => new Date(2026 + (m < 11 ? 1 : 0), m, day, h, min).toISOString();
let seq = 100;
const id = (p) => `${p}${++seq}`;

const state = {
  today: today.toISOString(),
  user: { name: 'val', hubName: "val's hub" },
  // immediate tasks only — sticky notes (x,y in 0..1 of the board)
  tasks: [
    { id: 't1', text: 'print EE 180 formula sheet', done: false, color: 'butter', x: .08, y: .12 },
    { id: 't2', text: 'email TA re: lab checkoff time', done: false, color: 'rose', x: .38, y: .08 },
    { id: 't3', text: 'oat milk + batteries', done: false, color: 'sage', x: .66, y: .16 },
    { id: 't4', text: 'sanity-check CS 217 roofline numbers', done: false, color: 'sky', x: .18, y: .5 },
    { id: 't5', text: 'water the pothos', done: true, doneOnce: true, color: 'lilac', x: .55, y: .52 },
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
  // recommended rough allocation for today (minutes from midnight). kind: deep | class | light | rest | review
  schedule: [
    { id: 's1', start: 9 * 60, end: 10 * 60 + 30, label: 'Deep work · EE 180 HW 1', kind: 'deep', course: 'ee180' },
    { id: 's2', start: 10 * 60 + 30, end: 11 * 60, label: 'Walk + tea', kind: 'rest' },
    { id: 's3', start: 11 * 60, end: 12 * 60 + 30, label: 'CS 217 reading', kind: 'class', course: 'cs217' },
    { id: 's4', start: 12 * 60 + 30, end: 13 * 60 + 30, label: 'Lunch', kind: 'rest' },
    { id: 's5', start: 14 * 60, end: 15 * 60 + 30, label: 'EE 292A synthesis lab', kind: 'deep', course: 'ee292a' },
    { id: 's6', start: 16 * 60, end: 16 * 60 + 45, label: 'Sticky-note sweep', kind: 'light' },
    { id: 's7', start: 19 * 60, end: 20 * 60, label: 'Formula sheet review', kind: 'review', course: 'ee180' },
    { id: 's8', start: 22 * 60 + 30, end: 23 * 60, label: 'Wind down', kind: 'rest' },
  ],
  courses: [
    { id: 'cs217', code: 'CS 217', title: 'Hardware Accelerators for Machine Learning', glass: 'frosted', tint: 'lavender', page: 'classes/cs217/html/cs217_coursepage.html' },
    { id: 'ee180', code: 'EE 180', title: 'Digital Systems Architecture', glass: 'smoked', tint: 'sky', page: 'classes/ee180/html/ee180_coursepage.html' },
    { id: 'ee292a', code: 'EE 292A', title: 'Digital Design Flow (Stratus → Genus → Innovus)', glass: 'fluted', tint: 'mint', page: 'classes/ee292a/html/ee292a_coursepage.html' },
  ],
  notes: [],      // notes desk fills: { id, course, title, updated, blocks:[{type,text}] }
  formulas: {},   // notes desk fills: { [courseId]: [{ tag, title, chips, rows:[{name, formula, intuition, application, example, warn}] }] }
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

export const store = { state, on, emit, actions, now };
export default store;
