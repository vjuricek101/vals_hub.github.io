// What the fitness log card does at each tap (src/pages/fitness-log.js): node tests/unit/fitness-log.test.mjs (npm run test:unit).
// Every workout here is invented.
import { checker } from './calendar-fixtures.mjs';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.location = { search: '' };
globalThis.addEventListener = () => {};
const { store, persistence } = await import('../../src/store.js');
const { createFitnessLog } = await import('../../src/pages/fitness-log.js');
const { is, done } = checker(), S = store.state, A = store.actions;

// a clock that only moves when told to
let t, timers, log = null;
store.now = () => new Date(t);
const later = (fn, ms) => { timers.push({ at: t.getTime() + ms, fn }); return timers.length; };
const pass = (ms) => { t = new Date(t.getTime() + ms); const due = timers.filter((x) => x.at <= t.getTime()); timers = timers.filter((x) => !due.includes(x)); for (const x of due) x.fn(); };
const begin = (...workouts) => { log?.dispose(); t = new Date(2027, 0, 9, 12); timers = []; persistence.applyRemote('workouts', workouts); log = createFitnessLog({ store, later }); };
const W = (id, day, kind, lines = [], how = 'medium') => ({ id, day, kind, how, lines, created: 1 });
const PULL = { name: 'lat pulldown', lb: 70, sets: 3, reps: 10 }, last = () => S.workouts.at(-1);

{ begin();
  is([log.view.step, log.view.title, log.view.today], ['kind', 'what did you do today?', '2027-01-09'], 'it opens on today');
  log.pickKind('back'); is([log.view.step, log.view.title, S.workouts.length], ['how', 'back/bi: how hard?', 0], 'the first tap only asks how hard');
  log.pickHow('hard'); is(S.workouts.length, 0, 'a double tap on it doesn’t answer how hard'); pass(400);
  log.pickHow('hard'); is([S.workouts.length, last().day, last().how, log.view.step, log.view.fresh, log.view.last], [1, '2027-01-09', 'hard', 'day', last().id, null], 'two taps save a workout');
  log.pickHow('hard'); log.undo(); is(S.workouts.length, 1, 'a double tap logs one, and doesn’t undo it');
  pass(400); is(log.view.undo.say, 'added back/bi', 'undo is offered'); log.undo(); is([S.workouts.length, log.view.step], [0, 'kind'], 'undo takes it back');
  log.pickKind('back'); log.back(); is([log.view.step, S.workouts.length], ['kind', 0], 'back: a wrong first tap costs nothing'); }

{ begin(W('old', '2027-01-04', 'back', [PULL])); log.pickKind('back'); pass(400); log.pickHow('hard'); pass(400); const id = log.view.fresh;
  is(log.view.last.day, '2027-01-04', 'last time is offered'); log.sameAgain(); is(last().lines, [PULL], 'same again copies it');
  log.edit(id); is(log.view.draft.lines, [{ name: 'lat pulldown', lb: '70', sets: '3', reps: '10' }], 'the editor opens on the workout’s own lines');
  log.nudge(0, 'lb', 1); log.addLine('row'); log.setLine(1, { lb: '12.5' }); is(last().lines[0].lb, 70, 'nothing is saved before save'); log.save();
  is([last().lines.map((l) => l.lb), log.view.step], [[75, 12.5], 'day'], 'save keeps the changes'); is(S.workouts[0].lines[0].lb, 70, 'last time itself is untouched');
  log.edit(id); log.removeLine(0); log.setHow('easy'); log.cancel(); is([last().lines.length, last().how], [2, 'hard'], 'cancel changes nothing');
  log.edit(id); log.removeLine(0); log.setHow('easy'); log.save(); is([last().lines.map((l) => l.name), last().how], [['row'], 'easy'], 'a line can be removed, and how hard changed');
  log.edit(id); for (let i = 0; i < 9; i++) log.nudge(0, 'lb', -1); is(log.view.draft.lines[0].lb, '0', 'a weight stops at 0'); log.addLine('LAT PULLDOWN'); is(log.view.draft.lines[1].lb, '70', 'an exercise done before brings its numbers'); }

{ begin(W('old', '2027-01-04', 'back', [PULL])); log.pickKind('back'); pass(400); log.pickHow('hard'); pass(400); log.edit(log.view.fresh);
  is(log.view.draft.lines[0].lb, '70', '“change” starts from last time'); log.cancel(); log.another(); is(log.view.step, 'kind', '+ another');
  log.pickKind('quads'); pass(400); log.pickHow('easy'); pass(400); is([log.view.workouts.length, log.view.last], [2, null], 'two workouts in one day');
  log.edit(log.view.fresh); is(log.view.draft.lines, [{ name: '', lb: '', sets: '3', reps: '10' }], 'with no last time, one empty line'); log.save(); is(last().lines, [], 'left empty, it saves none'); }

{ begin(W('r', '2027-01-04', 'cardio', [{ name: 'Run', min: 25 }])); log.pickKind('cardio'); pass(400); log.pickHow('easy'); pass(400); log.edit(log.view.fresh);
  log.setLine(0, { min: '40' }); log.pickCardio('12-3-30'); is(log.view.draft.lines, [{ name: '12-3-30', min: '40' }], 'a new kind of cardio leaves the minutes alone');
  log.pickCardio('Run'); is(log.view.draft.lines[0].min, '25', 'one done before brings its minutes back'); log.nudge(0, 'min', 1); log.save(); is(last().lines, [{ name: 'Run', min: 30 }], 'saved');
  log.another(); log.pickKind('skate'); pass(400); log.pickHow('easy'); pass(400); log.edit(log.view.fresh); is(log.view.draft.lines, [{ min: '' }], 'skate is minutes only'); }

{ begin(W('a', '2027-01-06', 'back'));
  is([log.openDay('2027-01-10'), log.openDay('2027-01-05'), log.view.title], [false, true, 'what did you do on Tue, Jan 5?'], 'past days open, later ones don’t');
  is([log.shiftMonth(1), log.shiftMonth(-1), log.view.month, log.view.day], [false, true, '2026-12', '2027-01-05'], 'changing month leaves the card alone');
  log.pickKind('back'); is(log.view.title, 'back/bi on Tue, Jan 5: how hard?', 'the question says which day'); pass(400); log.pickHow('easy'); is(last().day, '2027-01-05', 'a missed day is filled in'); pass(400);
  log.openDay('2027-01-06'); is([log.view.step, log.view.title, log.view.workouts.length, log.view.fresh], ['day', 'Wed, Jan 6', 1, null], 'a day with a workout shows it');
  log.remove('a'); is([S.workouts.length, log.view.step, log.view.undo.say], [1, 'kind', 'removed back/bi'], 'removing offers undo'); pass(7000); log.undo(); is([S.workouts.length, log.view.step], [2, 'day'], 'for 8 seconds');
  log.remove('a'); pass(8100); is(log.view.undo, null, 'then it’s gone'); log.undo(); is(S.workouts.length, 1, 'for good'); }

{ begin(); let heard = 0; const off = log.on(() => heard++);
  t = new Date(2027, 0, 10, 0, 1); log.tick(); is([log.view.today, log.view.day, heard], ['2027-01-10', '2027-01-10', 1], 'today moves on at midnight');
  log.tick(); is(heard, 1, 'and nothing happens when the day is the same'); off();
  log.pickKind('quads'); t = new Date(2027, 0, 11, 0, 1); log.tick(); is(log.view.title, 'quads on Sun, Jan 10: how hard?', 'half logged at midnight: the question names the day'); log.pickHow('easy'); is(last().day, '2027-01-10', 'and keeps it');
  log.openDay('2027-01-10'); t = new Date(2027, 1, 1, 0, 1); log.tick(); is([log.view.month, log.view.day], ['2027-02', '2027-01-10'], 'a new month starts a new quilt, but a day Val opened stays open'); }

{ begin(); t = new Date(2027, 0, 9, 23, 58); log.pickKind('back'); pass(400); log.pickHow('easy'); pass(4 * 60000); log.tick();
  is([log.view.day, log.view.step], ['2027-01-09', 'day'], 'logged just before midnight: there’s still time to add details'); log.edit(log.view.fresh); log.cancel();
  pass(8 * 3600000); log.tick(); is([log.view.day, log.view.step, log.view.title], ['2027-01-10', 'kind', 'what did you do today?'], 'by morning it asks about the new day'); }

{ begin(W('a', '2027-01-09', 'back', [PULL])); log.edit('a'); log.setLine(0, { lb: '80' }); persistence.applyRemote('workouts', []);
  is([log.view.step, log.view.draft.lines[0].lb], ['edit', '80'], 'a change from the phone leaves the typing alone'); log.save();
  is([S.workouts.length, S.workouts[0].id, S.workouts[0].lines[0].lb], [1, 'a', 80], 'and save keeps it, even if it was removed there');
  log.openDay('2027-01-09'); persistence.applyRemote('workouts', []); is([log.view.step, log.view.workouts], ['kind', []], 'a day emptied by the phone goes back to the question');
  log.pickKind('back'); persistence.applyRemote('workouts', [W('z', '2027-01-09', 'skate')]); is(log.view.step, 'how', 'buttons never move under a finger'); }

// the editor sends only what was changed in it: the phone may have changed the rest meanwhile
{ const ROW = { name: 'row', lb: 50, sets: 3, reps: 10 }; begin(W('a', '2027-01-09', 'back', [PULL])); log.edit('a'); persistence.applyRemote('workouts', [W('a', '2027-01-09', 'back', [PULL, ROW])]);
  log.setHow('hard'); log.save(); is([last().how, last().lines.length], ['hard', 2], 'how hard changed here, exercises added on the phone: both kept');
  log.edit('a'); persistence.applyRemote('workouts', [W('a', '2027-01-09', 'back', [PULL, ROW], 'easy')]); log.setLine(0, { lb: '75' }); log.save();
  is([last().how, last().lines[0].lb], ['easy', 75], 'and the other way round');
  begin(W('old', '2027-01-04', 'back', [PULL]), W('b', '2027-01-09', 'back')); log.edit('b'); persistence.applyRemote('workouts', [W('old', '2027-01-04', 'back', [PULL]), W('b', '2027-01-09', 'back', [ROW])]);
  log.setHow('hard'); log.save(); is(last().lines, [ROW], 'numbers offered from last time don’t replace the phone’s');
  begin(W('old', '2027-01-04', 'back', [PULL]), W('b', '2027-01-09', 'back')); log.edit('b'); log.save(); is(last().lines, [PULL], 'but saved as they are, they count'); }

{ begin(); log.pickKind('back'); pass(400); log.pickHow('hard'); pass(400); const id = log.view.fresh; log.edit(id); log.setLine(0, { name: 'row', lb: '50' }); log.save();
  is(log.view.undo, null, 'once it has details, “added” stops offering to undo it'); log.undo(); is(S.workouts.length, 1, 'so one tap can’t lose them');
  log.remove(id); log.undo(); is(last().lines.length, 1, 'removing it can be undone, details and all'); }
{ begin(W('a', '2027-01-09', 'back')); log.dispose(); const gone = []; log = createFitnessLog({ store, later, onGone: (ids) => gone.push(...ids) });
  log.addShot('a', 's1'); log.addShot('a', 's2'); is(last().shots, ['s1', 's2'], 'screenshots go on a workout');
  log.edit('a'); log.setHow('easy'); log.save(); is(last().shots, ['s1', 's2'], 'and stay when it’s changed');
  log.dropShot('a', 's1'); is([last().shots, log.view.undo.say, gone], [['s2'], 'removed screenshot', ['s1']], 'one can be removed'); log.undo(); is(last().shots, ['s1', 's2'], 'and brought back in its place');
  gone.length = 0; log.remove('a'); is(gone, ['s1', 's2'], 'removing a workout lets its screenshots go'); pass(400); log.undo(); is(last().shots, ['s1', 's2'], 'and undo brings them back too');
  begin(); log.pickKind('back'); pass(400); log.pickHow('easy'); pass(400); log.addShot(last().id, 's9'); is(log.view.undo, null, 'once it has a screenshot, only “remove” takes a new workout off'); }
done();
