// The fitness log card's steps, as data (round 44): what's showing, and what each tap does. No page code, so
// tests/unit/fitness-log.test.mjs can walk through all of it. src/pages/fitness.js draws `view` and calls these.
//   kind → how → (saved) day ⇄ edit.   `kind` = "what did you do?", `day` = that day's workouts, the new one marked `fresh`.
import { KIND, HOWS, cleanLines, cardioKinds, lastLift, lastTime, onDay, readNum, sayDay, shiftMonth } from '../fitness.js';

const UNDO_MS = 8000;   // how long a removed workout can be brought back (as deadlines)
const SETTLE_MS = 350;  // the second tap of a double tap lands on whatever the first one has just made appear there
const STILL_AT_IT = 30 * 60000;   // a workout logged just before midnight keeps its day this long, so its details can go in
const STEP = 5;         // lb and minutes per tap
const blank = (kind) => (kind === 'skate' ? { min: '' } : kind === 'cardio' ? { name: '', min: '' } : { name: '', lb: '', sets: '3', reps: '10' });
const typed = (line) => Object.fromEntries(Object.entries(line).map(([k, v]) => [k, String(v)]));   // number boxes hold text while Val types

export function createFitnessLog({ store, later = setTimeout, onGone = () => {} }) {   // onGone(ids): screenshots just taken off
  const A = store.actions, all = () => store.state.workouts, now = () => store.now().getTime(), clockDay = () => store.dayKey(store.now());
  let today = clockDay(), month = today.slice(0, 7), day = today, step = 'kind', kind = null, fresh = null, draft = null, undo = null, busyUntil = 0, view;
  let following = true, loggedAt = 0;   // following: the card is on "today", not on a day Val picked
  const subs = new Set();
  const rest = () => { step = onDay(all(), day).length ? 'day' : 'kind'; kind = null; draft = null; };
  const shotsOf = (id) => all().find((w) => w.id === id)?.shots || [];
  const settling = () => now() < busyUntil;

  function show() {
    if (undo?.logged && all().find((w) => w.id === undo.logged && (w.lines.length || w.shots))) undo = null;   // it has details now: only “remove” takes it off, and that can be undone
    const workouts = onDay(all(), day), other = day !== today, w = fresh && workouts.find((x) => x.id === fresh);
    view = {
      month, today, day, step, kind, workouts, fresh, draft, last: w ? lastTime(all(), w) : null, undo: undo && { say: undo.say },
      title: step === 'kind' ? `what did you do ${other ? `on ${sayDay(day)}` : 'today'}?`
        : step === 'how' ? `${KIND[kind].label}${other ? ` on ${sayDay(day)}` : ''}: how hard?`
        : step === 'edit' ? `${KIND[draft.kind].label}${other ? ` on ${sayDay(day)}` : ''}` : other ? sayDay(day) : 'today',
    };
    for (const fn of subs) fn(view);
  }
  /** A new offer to undo replaces the one before it. `ms` = how long it lasts (none: until Val moves on). */
  function offer(o, ms = 0) { undo = o; if (o && ms) later(() => { if (undo === o) { undo = null; show(); } }, ms); }
  function editLines(change) { if (!draft) return; draft = { ...draft, lines: change(draft.lines) }; show(); }
  const patch = (i, p) => editLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));

  const off = store.on('workouts', () => {   // also the phone's changes: they never move the buttons or touch what's being typed
    if (step === 'day') rest();
    if (fresh && !all().some((w) => w.id === fresh)) { fresh = null; if (undo?.logged) undo = null; }
    show();
  });

  const api = {
    get view() { return view; },
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    openDay(d) { if (d > today) return false; day = d; following = d === today; fresh = null; if (undo?.logged) undo = null; rest(); show(); return true; },
    shiftMonth(n) { const to = shiftMonth(month, n); if (to > today.slice(0, 7)) return false; month = to; show(); return true; },
    pickKind(k) { if (step !== 'kind' || !KIND[k]) return; kind = k; step = 'how'; busyUntil = now() + SETTLE_MS; show(); },
    pickHow(how) {
      if (step !== 'how' || !HOWS.includes(how) || settling()) return;
      const w = A.logWorkout({ day, kind, how }); if (!w) return;
      fresh = w.id; loggedAt = now(); busyUntil = loggedAt + SETTLE_MS; offer({ say: `added ${KIND[w.kind].label}`, logged: w.id }); rest(); show();
    },
    back() { if (step === 'how') { rest(); show(); } },
    another() { if (step !== 'day' || settling()) return; step = 'kind'; fresh = null; if (undo?.logged) undo = null; show(); },
    undo() {
      if (!undo || settling()) return;
      const u = undo; undo = null; fresh = null;
      if (u.logged) A.removeWorkout(u.logged); else if (u.shot) { const had = shotsOf(u.shot.id); A.changeWorkout(u.shot.id, { shots: [...had.slice(0, u.shot.at), u.shot.shot, ...had.slice(u.shot.at)] }); } else A.restoreWorkout(u.workout);
      if (step === 'kind') rest();
      show();
    },
    sameAgain() { if (settling() || !view.last) return; A.changeWorkout(fresh, { lines: view.last.lines }); },
    edit(id) {
      const w = step === 'day' && !settling() && all().find((x) => x.id === id); if (!w) return;
      const from = w.lines.length ? w.lines : lastTime(all(), w)?.lines || [];
      const lines = from.length ? from.map(typed) : [blank(w.kind)];
      draft = { id, kind: w.kind, how: w.how, lines, workout: w, opened: JSON.stringify(lines), offered: from !== w.lines && from.length > 0 }; step = 'edit'; show();
    },
    remove(id) {
      if (settling()) return;
      const w = A.removeWorkout(id); if (!w) return;
      if (draft?.id === id) draft = null;
      onGone(w.shots || []);
      rest(); offer({ say: `removed ${KIND[w.kind].label}`, workout: w }, UNDO_MS); show();
    },
    addShot(id, shot) { return !!A.changeWorkout(id, { shots: [...shotsOf(id), shot] }); },
    dropShot(id, shot) {
      const had = shotsOf(id), at = had.indexOf(shot); if (at < 0) return;
      A.changeWorkout(id, { shots: had.filter((s) => s !== shot) }); onGone([shot]);
      offer({ say: 'removed screenshot', shot: { id, shot, at } }, UNDO_MS); show();
    },
    setHow(how) { if (draft && HOWS.includes(how)) { draft = { ...draft, how }; show(); } },
    setLine: patch,
    nudge(i, field, dir) { if (draft?.lines[i]) patch(i, { [field]: String(Math.max(0, readNum(draft.lines[i][field]) + dir * STEP)) }); },
    addLine(name = '') { if (draft) { const known = name && lastLift(all(), draft.kind, name); editLines((ls) => [...ls, known ? { ...typed(known), name } : { ...blank(draft.kind), name }]); } },
    removeLine(i) { editLines((ls) => ls.filter((_, j) => j !== i)); },
    pickCardio(name) { const min = cardioKinds(all()).find((c) => c.name === name)?.min; patch(0, { name, ...(min ? { min: String(min) } : {}) }); },
    save() {
      if (!draft) return;
      const { id, how, lines, workout, opened, offered } = draft; draft = null; step = 'day';
      // only what was changed here goes in: the phone may have changed the rest meanwhile. Last time's numbers, saved as they
      // were offered, count too, unless the phone has put some in
      const change = {}; if (how !== workout.how) change.how = how;
      if (JSON.stringify(lines) !== opened || (offered && !all().find((w) => w.id === id)?.lines.length)) change.lines = lines;
      // removed on the other device meanwhile? What Val just typed wins, as in every planner list
      if (!A.changeWorkout(id, change)) A.restoreWorkout({ ...workout, how, lines: cleanLines(workout.kind, lines) });
      rest(); show();
    },
    cancel() { if (draft) { rest(); show(); } },
    tick() {
      const was = today; today = clockDay();
      if (today !== was && month === was.slice(0, 7)) month = today.slice(0, 7);
      // the card moves on to the new day, unless a workout is half logged, half edited or only just in
      const move = following && day !== today && (step === 'kind' || step === 'day') && !(fresh && now() - loggedAt < STILL_AT_IT);
      if (move) { day = today; fresh = null; if (undo?.logged) undo = null; rest(); }
      if (move || today !== was) show();
    },
    dispose() { off(); subs.clear(); },
  };
  rest(); show();
  return api;
}
