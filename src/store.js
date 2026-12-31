// Shared store — owned by producer. One in-memory state, one tiny event bus, and the planner's persistence.
// Planner data (tasks, deadlines, blocks, pad, scratch, links, workouts) starts EMPTY and lives in this browser (localStorage, versioned
// keys). src/sync/ mirrors it to Val's own account when signed in. Nothing personal is ever bundled with the site.
import { sanitizeHtml } from './sanitize.js';
import { parseLinks, safeUrl } from './links-format.js';
import { occursOn } from './occurs.js';
import { cut } from './text.js';
import { mergeSlice } from './sync/merge.js';
import { lostFolders } from './folders.js';
import { cleanLines, cleanShots, cleanWorkout, HOWS } from './fitness.js';

let seq = 100;
const dayKey = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
const TAB = Math.random().toString(36).slice(2, 6);
const id = (p) => `${p}${Date.now().toString(36)}${(++seq).toString(36)}${TAB}`;   // unique across devices and tabs (saves and sync merge by id)
const keyMs = (k) => { const [y, m, dd] = k.split('-').map(Number); return new Date(y, m - 1, dd).getTime(); };

/** The planner slices: what persists, exports and syncs. Each one is replaced whole (last write wins per slice). */
export const SLICES = ['tasks', 'deadlines', 'blocks', 'pad', 'scratch', 'links', 'calendars', 'workouts'];
/** The order to take several slices in from outside: a post-it's line has to be there before the post-it looks for it. */
export const PAD_FIRST = ['pad', ...SLICES.filter((k) => k !== 'pad')];
const EVENT_OF = { tasks: 'tasks', deadlines: 'deadlines', blocks: 'schedule', pad: 'pad', scratch: 'scratch', links: 'links', calendars: 'calendars', workouts: 'workouts' };
const SLICE_OF = { tasks: 'tasks', deadlines: 'deadlines', schedule: 'blocks', pad: 'pad', scratch: 'scratch', links: 'links', calendars: 'calendars', workouts: 'workouts' };
const emptySlice = {
  tasks: () => [],
  deadlines: () => [],
  blocks: () => [],
  pad: () => ({ lines: [{ id: 'p0', kind: 'title', text: 'today' }] }),
  scratch: () => ({ notes: [], openId: null }),
  links: () => ({ items: [] }),
  calendars: () => ({ hidden: {} }),
  workouts: () => [],
};

const state = {
  user: { name: 'val', hubName: "val's hub" },
  // immediate tasks — sticky notes (x,y in 0..1 of the board); `line` = the notes-pad line that made it
  tasks: emptySlice.tasks(),
  // round 22: archived tasks (the desk drawer). Kept out of `tasks` so nothing else sees them, but saved and synced
  // inside the tasks slice with an `archived` stamp (sliceOut / setTasks below), so the server needs no new slice.
  archive: [],
  // hard deadlines: { id, title, due (ISO), course (course id | null), kind: hw | lab | exam | admin | other, done? (ms, crossed off), src? }
  // src (round 32, also on blocks) = where a calendar item came from and what its calendar last said (docs/contract.md)
  deadlines: emptySlice.deadlines(),
  // time blocks (minutes from midnight) on a local 'YYYY-MM-DD' day. kind deep|class|light|rest|review|blocked|task;
  // repeat: 'weekly' → same weekday every week from `day` on. `schedule` (below) is TODAY's slice of it.
  blocks: emptySlice.blocks(),
  get schedule() { const k = dayKey(now()); return this.blocks.filter((b) => occursOn(b, k)); },
  courses: [
    { id: 'cs217', code: 'CS 217', title: 'ML Accelerators', glass: 'fluted', tint: 'lavender', page: 'classes/cs217/html/cs217_coursepage.html' },
    { id: 'ee180', code: 'EE 180', title: 'Digital Systems', glass: 'fluted', tint: 'sage', page: 'classes/ee180/html/ee180_coursepage.html' },
    { id: 'ee292a', code: 'EE 292A', title: 'Digital Design Flow', glass: 'fluted', tint: 'blush', page: 'classes/ee292a/html/ee292a_coursepage.html' },
    { id: 'ee272', code: 'EE 272', title: 'Accelerator Design', glass: 'fluted', tint: 'sage', page: 'classes/ee272/html/ee272_coursepage.html' },
    { id: 'physics41', code: 'PHYS 41', aliases: ['PHYSICS 41'], title: 'Mechanics', glass: 'fluted', tint: 'blush', page: 'classes/physics41/html/ph41_coursepage.html' },
    { id: 'ee102a', code: 'EE 102A', title: 'Signals & Systems', glass: 'fluted', tint: 'lavender', page: 'classes/ee102a/html/ee102a_coursepage.html' },
    { id: 'chinese', code: 'CHINESE', title: 'Modern Chinese', glass: 'fluted', tint: 'blush', page: 'classes/chinese/html/chinese_coursepage.html' },
  ],
  notes: [],      // notes desk fills: { id, course, title, updated, blocks:[{type,text}] }
  formulas: {},   // notes desk fills: { [courseId]: [{ tag, title, chips, rows:[{name, formula, intuition, application, example, warn}] }] }
  // Today's notes pad: one line per entry. kind title|text|bullet|check; `task` = the post-it it made; sig/off = pad bookkeeping
  pad: emptySlice.pad(),
  // Scratchpad (Apple Notes mimic) — NOT planner data: never feeds tasks/blocks. html = the note body (first line = title)
  scratch: emptySlice.scratch(),   // note: { id, html, in: folder id | null, pinned, created, updated, deleted: null | ms } · folder: the same with folder: true, name, html ''
  // Useful links, filed in each class folder: { items: [{ id, course, href, title, note, created }] } (newest first)
  links: emptySlice.links(),
  // Calendar sync (round 32): the imported items Val deleted, so they never come back. hidden: { [src.key or src.series]: ms }
  calendars: emptySlice.calendars(),
  // Fitness (round 44): { id, day, kind, how, lines, created } per workout (src/fitness.js). Never a schedule block.
  workouts: emptySlice.workouts(),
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

/** Val deleted an imported item: remember it. Deleting the last weekday of a weekly event hides the whole series (a half that
 *  already ended, from before Google split it, doesn't count). `also` = Val's own copy that a real assignment replaced. */
function hideImported(x) {
  const s = x.src; if (!s) return;
  const hidden = { ...state.calendars.hidden, [s.key]: Date.now(), ...(s.also ? { [s.also]: Date.now() } : {}) }, today = dayKey(now());
  if (s.series && x.repeat === 'weekly' && !state.blocks.some((b) => b !== x && b.repeat === 'weekly' && b.src?.series === s.series && !(b.until && b.until < today))) hidden[s.series] = Date.now();
  state.calendars = { hidden }; emit('calendars', state.calendars);
}
/** ...and it's back (undo). */
function unhideImported(x) {
  const s = x.src, h = state.calendars.hidden; if (!s || !(s.key in h || s.series in h || s.also in h)) return;
  const { [s.key]: _k, [s.series]: _s, [s.also]: _a, ...hidden } = h;
  state.calendars = { hidden }; emit('calendars', state.calendars);
}
/** a scheduled block for a removed deadline falls back to its own label instead of pointing at nothing. Returns true if any did. */
function unlinkDeadline(d) {
  let any = false;
  for (const b of state.blocks) if (b.deadlineId === d.id) { b.label = b.label || d.title; delete b.deadlineId; any = true; }
  return any;
}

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
    state.blocks.push(b); unhideImported(b); emit('schedule', state.schedule); return b;
  },
  updateBlock(bid, patch = {}) { const b = state.blocks.find((x) => x.id === bid); if (!b) return null; const { id: _i, ...rest } = patch; Object.assign(b, rest); emit('schedule', state.schedule); return b; },
  removeBlock(bid) { const b = state.blocks.find((x) => x.id === bid); if (!b) return null; state.blocks = state.blocks.filter((x) => x !== b); hideImported(b); emit('schedule', state.schedule); return b; },
  // Batched post-it changes (the notes pad): ONE 'tasks' event, then 'task:done' for each first-time completion made by an
  // update (adds never fire it — a line that was already ticked isn't a new win). add[].id is kept if unused (undo).
  /** round 22: put a task in the desk drawer (padText: its notes-pad line, so unarchiving can write it back) */
  archiveTask(id, padText) {
    const t = state.tasks.find((k) => k.id === id); if (!t) return null;
    const a = { ...t, archived: Date.now(), padText: typeof padText === 'string' ? padText.slice(0, 500) : undefined };
    state.tasks = state.tasks.filter((k) => k.id !== id); state.archive = [a, ...state.archive.filter((k) => k.id !== id)];
    emit('tasks', state.tasks); emit('archive', state.archive); return a;
  },
  /** round 22: take a task back out of the drawer (patch: fields to change on the way, e.g. a fresh cork spot) */
  unarchiveTask(id, patch = {}) {
    const a = state.archive.find((k) => k.id === id); if (!a) return null;
    const { archived, padText, ...t } = { ...a, ...patch };
    state.archive = state.archive.filter((k) => k.id !== id); state.tasks = [...state.tasks.filter((k) => k.id !== id), t];
    emit('tasks', state.tasks); emit('archive', state.archive); return t;
  },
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
  /** `into`: the folder it goes in (round 43), or null. */
  scratchNew(into = null) { const t = Date.now(); return actions.scratchSave({ id: id('n'), html: '', in: into, pinned: false, created: t, updated: t, deleted: null }); },
  scratchFolder(name, into = null) { const t = Date.now(); return actions.scratchSave({ id: id('f'), folder: true, name: String(name).trim().slice(0, 80), html: '', in: into, pinned: false, created: t, updated: t, deleted: null }); },
  /** Put notes and folders somewhere: [{ id, in }]. A note keeps its date. */
  scratchMove(moves) {
    const to = new Map(moves.map((m) => [m.id, m.in]));
    state.scratch.notes = state.scratch.notes.map((n) => (to.has(n.id) ? { ...n, in: to.get(n.id) } : n)); emit('scratch', state.scratch);
  },
  // which note is open is this device's own business: saved here, never counted as an edit, never synced
  scratchOpen(nid) { if (state.scratch.openId === nid) return; state.scratch.openId = nid; save(); },
  // useful links in a class folder. addLinks takes parsed links ({ href, title, note }) and files them at the top.
  addLinks(course, links = []) {
    const t = Date.now();
    const add = links.map((l) => cleanLink({ ...l, id: id('l'), course, created: t })).filter(Boolean);
    if (!add.length) return [];
    state.links = { items: [...add, ...state.links.items] }; emit('links', state.links); return add;
  },
  updateLink(lid, patch = {}) {
    const i = state.links.items.findIndex((l) => l.id === lid); if (i < 0) return null;
    const next = cleanLink({ ...state.links.items[i], ...patch, id: lid }); if (!next) return null;
    const items = [...state.links.items]; items[i] = next; state.links = { items }; emit('links', state.links); return next;
  },
  /** Returns { link, index } so the page can offer undo (restoreLink). */
  removeLink(lid) {
    const index = state.links.items.findIndex((l) => l.id === lid); if (index < 0) return null;
    const link = state.links.items[index];
    state.links = { items: state.links.items.filter((l) => l.id !== lid) }; emit('links', state.links); return { link, index };
  },
  restoreLink(link, index = 0) {
    if (!link || state.links.items.some((l) => l.id === link.id)) return;
    const items = [...state.links.items]; items.splice(Math.min(index, items.length), 0, link); state.links = { items }; emit('links', state.links);
  },
  // Fitness (round 44). Each returns the workout it touched, or null when there was nothing (usable) to do.
  logWorkout({ day, kind, how, lines = [], id: wid } = {}) {
    const w = cleanWorkout({ id: wid && !state.workouts.some((x) => x.id === wid) ? wid : id('w'), day, kind, how, lines, created: Date.now() });
    if (!w) return null;
    state.workouts = [...state.workouts, w]; emit('workouts', state.workouts); return w;
  },
  changeWorkout(wid, { how, lines, shots } = {}) {
    const old = state.workouts.find((x) => x.id === wid); if (!old) return null;
    const w = { ...old, how: HOWS.includes(how) ? how : old.how, lines: lines ? cleanLines(old.kind, lines) : old.lines };
    if (shots) { w.shots = cleanShots(shots); if (!w.shots.length) delete w.shots; }
    state.workouts = state.workouts.map((x) => (x === old ? w : x)); emit('workouts', state.workouts); return w;
  },
  removeWorkout(wid) {
    const w = state.workouts.find((x) => x.id === wid); if (!w) return null;
    state.workouts = state.workouts.filter((x) => x !== w); emit('workouts', state.workouts); return w;
  },
  restoreWorkout(workout) {
    const w = cleanWorkout(workout); if (!w || state.workouts.some((x) => x.id === w.id)) return null;
    state.workouts = [...state.workouts, w]; emit('workouts', state.workouts); return w;
  },
  /** Gone for good. Not for a folder in use: that has to leave its `deleted` stamp (scratchDropFolder). */
  scratchPurge(nid) { state.scratch.notes = state.scratch.notes.filter((n) => n.id !== nid || (n.folder && !n.deleted)); emit('scratch', state.scratch); },
  /** Delete a folder. The entry stays, stamped, so other devices can tell this from a folder that got lost (src/folders.js lostFolders). */
  scratchDropFolder(fid) { state.scratch.notes = state.scratch.notes.map((n) => (n.id === fid ? dropped(n) : n)); emit('scratch', state.scratch); },
  // hard deadlines. due = a Date or ISO string; course = a course id or null (admin); kind hw|lab|exam|admin|other
  addDeadline({ title, due, course = null, kind = 'hw' } = {}) {
    const text = String(title || '').trim(); const at = new Date(due);
    if (!text || Number.isNaN(at.getTime())) return null;
    const d = { id: id('d'), title: text, due: at.toISOString(), course: course || null, kind };
    state.deadlines.push(d); emit('deadlines', state.deadlines); return d;
  },
  updateDeadline(did, patch = {}) {
    const d = state.deadlines.find((x) => x.id === did); if (!d) return null;
    const { id: _i, ...rest } = patch; if (rest.due) rest.due = new Date(rest.due).toISOString();
    Object.assign(d, rest); emit('deadlines', state.deadlines); return d;
  },
  /** Round 31: cross a hard deadline off (done = when, a timestamp) or put it back. Emits 'deadlines'. */
  setDeadlineDone(did, done = true) {
    const d = state.deadlines.find((x) => x.id === did); if (!d) return null;
    if (done) d.done = d.done || Date.now(); else delete d.done;
    emit('deadlines', state.deadlines); return d;
  },
  removeDeadline(did) {
    const d = state.deadlines.find((x) => x.id === did); if (!d) return null;
    state.deadlines = state.deadlines.filter((x) => x !== d);
    unlinkDeadline(d); hideImported(d);
    emit('deadlines', state.deadlines); emit('schedule', state.schedule); return d;
  },
  /** Undo removeDeadline: the same deadline goes back, and an imported one isn't hidden any more. */
  restoreDeadline(d) {
    if (!d || state.deadlines.some((x) => x.id === d.id)) return null;
    state.deadlines.push(d); unhideImported(d); emit('deadlines', state.deadlines); return d;
  },
  /** Round 32: what a calendar check changes (src/calendars/reconcile.js), all at once: at most one 'deadlines' and one
   *  'schedule' event, none when nothing changed. A removal here is the calendar's doing, so it isn't added to `hidden`.
   *  Ops = { add: item[], update: { id, patch }[], remove: id[] }; an undefined value in a patch deletes that field. */
  applyCalendar({ deadlines = {}, blocks = {} } = {}) {
    let schedule = false;
    const run = (k, { add = [], update = [], remove = [] }) => {
      const out = new Set(remove), gone = state[k].filter((x) => out.has(x.id));
      state[k] = state[k].filter((x) => !out.has(x.id));
      let n = gone.length;
      if (k === 'deadlines') for (const d of gone) if (unlinkDeadline(d)) schedule = true;
      for (const u of update) {
        const x = state[k].find((y) => y.id === u.id); if (!x) continue;
        for (const [f, v] of Object.entries(u.patch)) if (v === undefined) delete x[f]; else x[f] = v;
        n++;
      }
      for (const a of add) if (!state[k].some((x) => x.id === a.id)) { state[k].push(a); n++; }
      return n > 0;
    };
    const dl = run('deadlines', deadlines); if (run('blocks', blocks)) schedule = true;
    if (dl) emit('deadlines', state.deadlines);
    if (schedule) emit('schedule', state.schedule);
    return dl || schedule;
  },
  /** Everything the planner holds, as one JSON-safe object (the export file, minus its wrapper). */
  snapshot() { return JSON.parse(JSON.stringify(Object.fromEntries(SLICES.map((k) => [k, sliceOut(k)])))); },
  /** The export file: { app, v, exportedAt, data }. importData() reads the same shape back. */
  exportData() { return { app: EXPORT_APP, v: 1, exportedAt: new Date().toISOString(), data: actions.snapshot() }; },
  /** Replace planner data from an export file. Returns { ok, error?, counts }. Unknown or missing slices are left alone. */
  importData(file) {
    const data = file?.app === EXPORT_APP ? file.data : null;
    if (!data || typeof data !== 'object') return { ok: false, error: "That file isn't a val's hub export." };
    const next = {};
    for (const k of SLICES) {
      if (!(k in data)) continue;
      const c = cleanSlice(k, data[k]);
      if (!c) return { ok: false, error: `The ${k} in that file look damaged, so nothing was changed.` };
      next[k] = c;
    }
    if (!Object.keys(next).length) return { ok: false, error: 'That file has no planner data in it.' };
    const counts = Object.fromEntries(Object.entries(next).map(([k, v]) => [k, Array.isArray(v) ? v.length : k === 'links' ? v.items.length : (v.lines || v.notes || []).length]));
    if (next.scratch) next.scratch.notes.push(...lostFolders(state.scratch.notes, next.scratch.notes).map(dropped));   // replaced on purpose, so not lost
    for (const [k, v] of Object.entries(next)) replaceSlice(k, v);
    return { ok: true, counts };
  },
  resetPlanner() { try { localStorage.removeItem(SAVE_KEY); } catch { /* private mode */ } },
  startFocus(minutes = 25, label = 'focus') { state.focus = { label, minutes, startedAt: Date.now() }; emit('focus', state.focus); },
  stopFocus() { state.focus = null; emit('focus', null); },
};

/** The ONE shared "now" (the real clock). Planner, hub and ice all read this so they never drift apart. */
function now() { return new Date(); }

// ---------- persistence (planner slices only) ----------
// hub.v1.planner = { v: 1, seq, cleared, updated: { [slice]: ms of the last local change }, ...slices }
// Every open tab keeps its own copy in memory, so a tab looks at what's saved before it writes, and whenever another tab has
// written (refresh, below): a slice only another tab changed is taken as it is, one changed in both is merged item by item.
// `cleared` = when the planner was last emptied on purpose (another account, "sign out and clear"): every tab follows that.
// `updated` only ever moves forward. Sync compares it with its own `synced` stamp (src/sync/sync.js) to know which
// slices changed here; it is never compared with another device's clock. Untouched slices stay at 0.
const SAVE_KEY = 'hub.v1.planner';
const LEGACY_KEY = 'valhub.planner.v1';   // the prototype (rounds 5–11): mixed sample + real edits
const EXPORT_APP = 'vals-hub';
// ids of the prototype's sample data: dropped when migrating, so only what Val actually typed survives
const SAMPLE_IDS = new Set([...'12345'].map((n) => `t${n}`).concat([...'012345'].map((n) => `p${n}`), Array.from({ length: 24 }, (_, i) => `s${i + 1}`)));
const updated = Object.fromEntries(SLICES.map((k) => [k, 0]));
const seen = { ...updated };   // each slice's stamp in localStorage when this tab last read or wrote it: a different one there = another tab
let seenRaw = null, cleared = 0;
/** Whose planner is saved here (src/sync/sync.js notes it down), and whose this tab holds in memory. */
const ownerNow = () => { try { return JSON.parse(localStorage.getItem('hub.v1.sync') || 'null')?.owner || null; } catch { return null; } };
let holder = ownerNow();
/** These lists aren't here any more, so nothing is agreed with the server about them: sync fetches its copy and adds to it, even if
 *  something is logged first (an edit on top of the agreed version would replace the whole list there). */
function forget(ks) {
  try {
    const m = JSON.parse(localStorage.getItem('hub.v1.sync') || 'null'); if (m?.v !== 1 || !ks.some((k) => m.base?.[k] || m.synced?.[k])) return;
    for (const k of ks) { delete m.base?.[k]; delete m.synced?.[k]; }
    localStorage.setItem('hub.v1.sync', JSON.stringify(m));
  } catch { /* private mode */ }
}
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 2000) => cut(typeof v === 'string' ? v : v == null ? '' : String(v), max);
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const KINDS = new Set(['hw', 'lab', 'exam', 'admin', 'other']);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** One useful link, type-checked. Only http(s) addresses survive (it becomes an href). */
function cleanLink(l) {
  const u = isObj(l) && typeof l.href === 'string' ? safeUrl(l.href) : null;
  if (!u || typeof l.id !== 'string' || !l.id) return null;
  return { id: l.id, course: typeof l.course === 'string' ? l.course : null, href: u.href.slice(0, 2000), title: str(l.title, 300).trim(), note: str(l.note, 1000).trim(), created: num(l.created, Date.now()) };
}
const days = (v) => (Array.isArray(v) ? v.filter((x) => DAY_RE.test(x)) : undefined);
/** Where an imported item came from (round 32), type-checked; undefined when it isn't usable. */
function cleanSrc(s) {
  if (!isObj(s) || typeof s.key !== 'string' || !s.key || typeof s.feed !== 'string' || !s.feed) return undefined;
  return { key: s.key, feed: s.feed, title: str(s.title, 200), course: typeof s.course === 'string' ? s.course : null, kind: str(s.kind, 20),
    ...(typeof s.series === 'string' && s.series ? { series: s.series } : {}), ...(days(s.skip)?.length ? { skip: days(s.skip) } : {}), ...(s.linked === true ? { linked: true } : {}), ...(typeof s.also === 'string' && s.also ? { also: s.also } : {}) };
}
const withId = (arr) => (Array.isArray(arr) ? arr.filter((x) => isObj(x) && typeof x.id === 'string' && x.id) : null);
/** Type-check and clean a slice that came from outside this browser (an import file, the sync server).
 *  Returns the cleaned copy, or null when it isn't the right shape at all. Scratch HTML goes through the sanitizer. */
function cleanSlice(k, v) {
  if (k === 'tasks') return withId(v)?.map((t) => ({ ...t, text: str(t.text, 500), done: !!t.done, board: t.board === 'life' ? 'life' : undefined, prio: ['high', 'med', 'low'].includes(t.prio) ? t.prio : t.prio === null ? null : undefined, archived: num(t.archived) > 0 ? num(t.archived) : undefined, padText: t.archived && typeof t.padText === 'string' ? str(t.padText, 500) : undefined, x: Math.min(1, Math.max(0, num(t.x, .4))), y: Math.min(1, Math.max(0, num(t.y, .4))) })) ?? null;
  if (k === 'deadlines') return withId(v)?.filter((d) => !Number.isNaN(Date.parse(d.due))).map((d) => ({ ...d, title: str(d.title, 200) || 'untitled', due: new Date(d.due).toISOString(), course: typeof d.course === 'string' ? d.course : null, kind: KINDS.has(d.kind) ? d.kind : 'other', done: num(d.done) > 0 ? num(d.done) : undefined, src: cleanSrc(d.src) })) ?? null;
  if (k === 'blocks') return withId(v)?.filter((b) => DAY_RE.test(b.day)).map((b) => { const start = Math.min(1425, Math.max(0, num(b.start, 540))); return { ...b, label: str(b.label, 200), start, end: Math.min(1440, Math.max(start + 15, num(b.end, start + 60))), skip: days(b.skip), until: DAY_RE.test(b.until) ? b.until : undefined, src: cleanSrc(b.src) }; }) ?? null;
  if (k === 'pad') { const lines = isObj(v) ? withId(v.lines) : null; return lines && { lines: lines.map((l) => ({ ...l, kind: str(l.kind, 20) || 'text', text: str(l.text, 2000) })) }; }
  if (k === 'scratch') { const notes = isObj(v) ? withId(v.notes) : null; return notes && { notes: notes.map((n) => ({ ...n, folder: n.folder === true || undefined, name: n.folder === true ? str(n.name, 80) || 'folder' : undefined, in: typeof n.in === 'string' ? n.in : null, html: sanitizeHtml(n.html), pinned: !!n.pinned, created: num(n.created, Date.now()), updated: num(n.updated, Date.now()), deleted: n.deleted == null ? null : num(n.deleted, null) })), openId: typeof v.openId === 'string' ? v.openId : null }; }
  if (k === 'calendars') return isObj(v) && isObj(v.hidden) ? { hidden: Object.fromEntries(Object.entries(v.hidden).filter(([, t]) => num(t) > 0).map(([key, t]) => [key, num(t)])) } : null;
  if (k === 'workouts') return Array.isArray(v) ? v.map(cleanWorkout).filter(Boolean) : null;
  if (k === 'links') {
    if (isObj(v) && Array.isArray(v.items)) return { items: v.items.map(cleanLink).filter(Boolean) };
    if (isObj(v) && typeof v.text === 'string') {   // the short-lived notepad version (one text for every class): file each link under the class its heading named
      let n = 0;
      return { items: parseLinks(v.text, state.courses).groups.flatMap((g) => g.items.filter((i) => i.type === 'link').map((i) => cleanLink({ ...i, id: `lm${++n}`, course: g.course?.id ?? null, created: 0 }))).filter(Boolean) };
    }
    return null;
  }
  return null;
}
const dropped = (n) => { const t = Date.now(); return { ...n, pinned: false, deleted: t, updated: t }; };
const isEmptySlice = (k) => (k === 'pad' ? !state.pad.lines.some((l) => l.id !== 'p0') : k === 'scratch' ? !state.scratch.notes.length : k === 'links' ? !state.links.items.length : k === 'calendars' ? !Object.keys(state.calendars.hidden).length : k === 'tasks' ? !state.tasks.length && !state.archive.length : !state[k].length);
/** round 22: the tasks slice as saved / synced = live tasks + archived ones (each with its `archived` stamp) */
const sliceOut = (k) => (k === 'tasks' ? [...state.tasks, ...state.archive] : state[k]);
function setTasks(all) { state.tasks = all.filter((t) => !t.archived); state.archive = all.filter((t) => t.archived); }
const stamp = (k) => { updated[k] = Math.max(Date.now(), (updated[k] || 0) + 1); return updated[k]; };   // never goes backwards
/** Swap a whole slice (import, sync). opts.remote = it came from sync, so its change event must not be counted as a
 *  local edit (no echo back to the server). opts.at = the stamp it already has (another tab's). */
function replaceSlice(k, v, { remote = false, at = null } = {}) {
  if (k === 'tasks') setTasks(v); else state[k] = k === 'pad' && !v.lines.length ? emptySlice.pad() : v;
  if (at == null) stamp(k); else updated[k] = at;
  applying = remote ? k : null;
  try { emit(EVENT_OF[k], k === 'blocks' ? state.schedule : state[k]); if (k === 'tasks') emit('archive', state.archive); } finally { applying = null; }
}
let applying = null;   // the slice a remote update is writing right now (its own change event must not count as local)
let adopting = false;  // ...and it came from localStorage, so there's nothing to save back

function load() {
  if (/[?&]fresh\b/.test(location.search)) { localStorage.removeItem(SAVE_KEY); return; }
  const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
  if (saved?.v === 1) {
    for (const k of SLICES) if (k in saved) { const c = cleanSlice(k, saved[k]); if (c) { if (k === 'tasks') setTasks(c); else state[k] = c; } }
    Object.assign(updated, saved.updated || {});
    const lost = SLICES.filter((k) => !(k in saved)); for (const k of lost) updated[k] = 0;   // an older copy of the site saved over this without the list
    if (lost.length) forget(lost);
    Object.assign(seen, updated); cleared = num(saved.cleared);
    if (saved.seq > seq) seq = saved.seq;
    return;
  }
  const old = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
  if (old?.v !== 1) return;
  const keep = (arr) => (Array.isArray(arr) ? arr.filter((x) => x && !SAMPLE_IDS.has(x.id)) : []);
  const t = Date.now();
  state.tasks = keep(old.tasks).map((x) => (SAMPLE_IDS.has(x.line) ? { ...x, line: undefined } : x));
  state.blocks = keep(old.blocks);
  const lines = keep(old.pad?.lines);
  state.pad = { lines: [emptySlice.pad().lines[0], ...lines.filter((l) => l.kind !== 'title' || l.id !== 'p0')] };
  if (old.scratch?.notes) state.scratch = old.scratch;
  for (const k of ['tasks', 'blocks', 'pad', 'scratch']) if (!isEmptySlice(k)) updated[k] = t;   // only slices that kept real data
  if (old.seq > seq) seq = old.seq;
  writeNow();   // the legacy key stays put (harmless) so a rollback to the prototype still finds it
}
const payload = () => JSON.stringify({ v: 1, seq, cleared, updated, ...Object.fromEntries(SLICES.map((k) => [k, sliceOut(k)])) });
/** Bring in what other tabs saved since this one last looked. Never an edit of this tab's own, so nothing here counts as local. */
function refresh() {
  let disk = null;
  const owner = ownerNow(), handedOver = !!holder && !!owner && owner !== holder;
  if (owner) holder = owner;
  const lastRaw = seenRaw;
  try { const raw = localStorage.getItem(SAVE_KEY); if (!raw || raw === seenRaw) return; disk = JSON.parse(raw); seenRaw = raw; } catch { return; }
  if (disk?.v !== 1) return;
  if (disk.seq > seq) seq = disk.seq;
  // a tab still open on the version before this one saves no `cleared`: all its stamps at 0 is how it empties the planner
  const oldTab = !('cleared' in disk), oldClear = oldTab && SLICES.every((k) => !num(disk.updated?.[k])) && SLICES.some((k) => seen[k]);
  const emptied = num(disk.cleared) > cleared || oldClear || handedOver;   // what this tab holds is someone else's now, or gone
  if (emptied) { cleared = oldClear ? Math.max(Date.now(), cleared + 1) : Math.max(cleared, num(disk.cleared)); holder = owner; clearTimeout(saveTimer); saveTimer = 0; if (oldTab) save(); }
  let last; const lastSaved = (k) => { try { last ??= JSON.parse(lastRaw); return last ? cleanSlice(k, last[k]) : null; } catch { return null; } };   // what both tabs had
  for (const k of PAD_FIRST) {
    if (!(k in disk) && !emptied && !isEmptySlice(k)) { save(); continue; }   // an older copy of the site saved without this list: put it back
    const at = num(disk.updated?.[k]), unsaved = updated[k] !== seen[k];
    if (at === seen[k] && !emptied) continue;
    const older = at < seen[k]; seen[k] = at;
    if (older && !emptied) { save(); continue; }   // a tab still on the version before this one wrote its old copy: put this one back
    const theirs = cleanSlice(k, disk[k]); if (!theirs) continue;
    const lost = k === 'scratch' && !emptied ? lostFolders(state.scratch.notes, theirs.notes) : [];
    if (lost.length) theirs.notes.push(...lost);
    if (unsaved && !emptied) { updated[k] = Math.max(updated[k], at); replaceSlice(k, keepOpen(k, mergeSlice(k, sliceOut(k), theirs, oldTab ? null : lastSaved(k))), { remote: true }); continue; }
    if (oldTab && !emptied) {   // it saved a real edit, but on top of its own old copy: keep what it never knew about
      updated[k] = at; replaceSlice(k, keepOpen(k, mergeSlice(k, theirs, sliceOut(k))), { remote: true }); continue;
    }
    if (k === 'scratch' && !emptied) {   // words being typed are in memory a moment before they count as an edit
      const here = new Map(state.scratch.notes.map((n) => [n.id, n]));
      theirs.notes = theirs.notes.map((n) => (here.get(n.id)?.updated > n.updated ? { ...here.get(n.id), in: n.in, name: n.name } : n));   // (moved over there meanwhile: it stays moved)
    }
    if (lost.length) { replaceSlice(k, keepOpen(k, theirs), { remote: true }); emit('local-change', k); continue; }   // putting folders back is this tab's own edit
    adopting = true;
    try { replaceSlice(k, keepOpen(k, theirs), { remote: true, at }); } finally { adopting = false; }
  }
}
/** Which note is open is each tab's own business. */
const keepOpen = (k, v) => (k === 'scratch' ? { ...v, openId: v.notes.some((n) => n.id === state.scratch.openId) ? state.scratch.openId : null } : v);
function writeNow({ over = false } = {}) {
  clearTimeout(saveTimer); saveTimer = 0;
  if (!over) { refresh(); clearTimeout(saveTimer); saveTimer = 0; }
  try { const raw = payload(); localStorage.setItem(SAVE_KEY, raw); seenRaw = raw; Object.assign(seen, updated); } catch { /* full / private mode: in-memory only */ }
}
let saveTimer = 0;
const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(writeNow, 300); };
try { load(); } catch { /* no storage / bad JSON: start empty */ }

for (const [evt, k] of Object.entries(SLICE_OF)) on(evt, () => {
  if (applying !== k) { stamp(k); emit('local-change', k); }   // a real edit here (sync listens)
  else if (adopting) return;
  save();
});
const settle = () => { if (saveTimer) writeNow(); else refresh(); };
addEventListener('pagehide', () => { if (saveTimer) writeNow(); });
addEventListener('storage', (e) => { if (e.key === SAVE_KEY) refresh(); });   // another tab saved
for (const evt of ['pageshow', 'focus']) addEventListener(evt, refresh);       // back from sleep, where storage events don't arrive

/** For src/sync/: read and write slices with their timestamps, without echoing remote writes back as local edits. */
export const persistence = {
  updated: () => ({ ...updated }),
  read: (k) => { const c = JSON.parse(JSON.stringify(sliceOut(k))); if (k === 'scratch') delete c.openId; return c; },
  isEmpty: isEmptySlice,
  /** Write a slice from the sync server. Returns this browser's new stamp for it, or null if the data was unusable. */
  applyRemote(k, v) {
    const c = cleanSlice(k, v); if (!c) return null;
    if (k === 'scratch') c.notes.push(...lostFolders(state.scratch.notes, c.notes));
    replaceSlice(k, keepOpen(k, c), { remote: true });
    const at = updated[k]; writeNow(); return at;   // saved before sync notes it down, so the two never disagree
  },
  /** Empty every planner slice on this device (another account signed in, or "sign out and clear"). */
  reset(owner = null) { try { localStorage.removeItem('hub.v1.base'); } catch { /* private mode */ } holder = owner; for (const k of PAD_FIRST) { replaceSlice(k, emptySlice[k](), { remote: true }); updated[k] = 0; } cleared = Math.max(Date.now(), cleared + 1); writeNow({ over: true }); },
  /** Save what's waiting and bring in what other tabs saved, so this tab and localStorage agree. */
  settle,
  EXPORT_APP,
};

export const store = { state, on, emit, actions, now, dayKey };
export default store;
