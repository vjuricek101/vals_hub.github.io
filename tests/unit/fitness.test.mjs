// The fitness rules (src/fitness.js) and the workouts list in the store: node tests/unit/fitness.test.mjs (npm run test:unit).
// Every workout here is invented.
import { checker } from './calendar-fixtures.mjs';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.location = { search: '' };
globalThis.addEventListener = () => {};
const { KINDS, readNum, cleanLines, cleanWorkout, lastTime, totals, daysWith, cardioKinds, liftNames, lastLift, onDay, sayLine, shiftMonth, quiltModel, changedCells } = await import('../../src/fitness.js');
const { store, persistence } = await import('../../src/store.js');
const { is, done } = checker();

const W = (id, day, kind, how = 'medium', lines = [], created = 1) => ({ id, day, kind, how, lines, created });
is(KINDS.map((k) => k.id), ['skate', 'cardio', 'back', 'chest', 'glutes', 'quads'], 'six kinds, in order');
is(['12.5', '12,5', '', 'abc', '-5', ' 70 '].map(readNum), [12.5, 12.5, 0, 0, 0, 70], 'odd numbers in the weight box');
is(['135lb', '135 lb', '8-10', '12,5kg', '.5', '- 5', 'x5'].map(readNum), [135, 135, 8, 12.5, .5, 0, 0], 'a number with something after it still counts');
is(cleanLines('back', [{ name: ' lat pulldown ', lb: '70', sets: 3, reps: 10, junk: 1 }, { name: '', lb: 5 }, { name: 'row', lb: 99999, sets: 0, reps: 'x' }]),
  [{ name: 'lat pulldown', lb: 70, sets: 3, reps: 10 }, { name: 'row', lb: 2000, sets: 1, reps: 1 }], 'lift lines are cleaned');
is([cleanLines('cardio', [{ name: 'run', min: 20 }, { name: 'row', min: 5 }]), cleanLines('cardio', [{ name: ' ', min: 20 }]), cleanLines('skate', [{ min: 60, name: 'x' }]), cleanLines('skate', [{ min: 0 }])],
  [[{ name: 'run', min: 20 }], [{ name: 'cardio', min: 20 }], [{ min: 60 }], []], 'cardio and skate keep one line');
is([cleanWorkout(W('a', '2027-02-30', 'back')), cleanWorkout(W('a', '2027-01-04', 'yoga')), cleanWorkout(W('a', '2027-01-04', 'back', 'brutal')), cleanWorkout(W('', '2027-01-04', 'back')), cleanWorkout(W('"><img src=x onerror=alert(1)>', '2027-01-04', 'back'))], [null, null, null, null, null], 'bad workouts are dropped');
const ws = [W('1', '2027-01-04', 'back', 'hard', [{ name: 'lat pulldown', lb: 70, sets: 3, reps: 10 }]), W('2', '2027-01-06', 'back', 'easy'), W('3', '2027-01-08', 'cardio', 'easy', [{ name: 'Run', min: 25 }]),
  W('4', '2027-01-09', 'cardio', 'easy', [{ name: 'swim', min: 30 }]), W('5', '2027-01-09', 'quads', 'hard', [], 2), W('6', '2026-12-30', 'skate')];
is([lastTime(ws, { day: '2027-01-10', kind: 'back' })?.id, lastTime(ws, { day: '2027-01-03', kind: 'back' }), lastTime(ws, { id: '1', day: '2027-01-04', kind: 'back', created: 1 })], ['1', null, null], 'last time: the newest earlier one with details, never itself or a later one');
is([totals(ws, '2027-01'), daysWith(ws, '2027-01')], [{ skate: 0, cardio: 2, back: 2, chest: 0, glutes: 0, quads: 1 }, 4], 'month totals count workouts, the header counts days');
is(cardioKinds(ws), [{ name: 'swim', min: 30 }, { name: 'Run', min: 25 }, { name: '12-3-30', min: null }, { name: 'stairmaster', min: null }, { name: 'HIIT bike', min: null }], 'cardio shortcuts: used first, then the usual ones, five in all');
is([sayLine('back', { name: 'row', lb: 12.5, sets: 3, reps: 10 }), sayLine('back', { name: 'pull-up', lb: 0, sets: 3, reps: 8 }), sayLine('cardio', { name: 'run', min: 0 }), sayLine('skate', { min: 60 })],
  ['row · 12.5 lb · 3 × 10', 'pull-up · bodyweight · 3 × 8', 'run', '60 min'], 'how a line reads');
is([shiftMonth('2027-01', -1), shiftMonth('2026-12', 1)], ['2026-12', '2027-01'], 'months cross the year');
const q = quiltModel(ws, '2027-01', '2027-01-09');
is([q.first, q.count, q.rows, q.cells.length, q.cells[4].day, q.cells[5].day], [5, 31, 6, 42, null, '2027-01-01'], 'January 2027 starts on a Friday, six rows');
is([q.cells[8].word, q.cells[12].word, q.cells[13].initials, q.cells[13].later, q.cells[14].later], ['back', 'Run', 'Ca+Q', false, true], 'words on the patches, and which days are still to come');
is(q.cells[13].say, 'Sat, Jan 9, today: cardio, easy; quads, hard', 'what a screen reader hears');
is([q.cells[8].key === q.cells[10].key, changedCells(q, quiltModel(ws.slice(1), '2027-01', '2027-01-09')), changedCells(q, q)], [false, [8], []], 'only the changed patch is repainted');
is(quiltModel(Array.from({ length: 6 }, (_, i) => W(`x${i}`, '2027-01-02', 'back', 'easy', [], i)), '2027-01', '2027-01-09').cells[6].sewn.length, 4, 'a patch shows the first four');
const lifts = [W('a', '2027-01-04', 'back', 'easy', [{ name: 'Row', lb: 50, sets: 3, reps: 10 }]), W('b', '2027-01-06', 'back', 'easy', [{ name: 'row', lb: 55, sets: 3, reps: 8 }, { name: 'curl', lb: 15, sets: 3, reps: 12 }]), W('c', '2027-01-06', 'quads', 'easy', [{ name: 'squat', lb: 95, sets: 3, reps: 5 }], 0)];
is([liftNames(lifts, 'back'), lastLift(lifts, 'back', 'ROW').lb, lastLift(lifts, 'back', 'squat')], [['row', 'curl'], 55, null], 'exercise names for that split only, newest first, no repeats');
is(onDay(lifts, '2027-01-06').map((x) => x.id), ['c', 'b'], 'a day lists its workouts oldest first');

// ---------- the store ----------
const A = store.actions, S = store.state;
const w = A.logWorkout({ day: '2027-01-04', kind: 'back', how: 'hard' });
is([S.workouts.length, w.lines, persistence.isEmpty('workouts')], [1, [], false], 'a workout counts without details');
is([A.logWorkout({ day: '2027-01-04', kind: 'yoga', how: 'hard' }), S.workouts.length], [null, 1], 'an unknown kind is refused');
A.changeWorkout(w.id, { how: 'easy', lines: [{ name: 'row', lb: '12,5', sets: 3, reps: 10 }] });
is([S.workouts[0].how, S.workouts[0].lines[0].lb], ['easy', 12.5], 'changing cleans what was typed');
const gone = A.removeWorkout(w.id); is([S.workouts.length, A.changeWorkout(w.id, { how: 'hard' })], [0, null], 'removed');
A.restoreWorkout(gone); is([S.workouts[0].id, S.workouts[0].created, A.restoreWorkout(gone)], [w.id, w.created, null], 'undo puts the same one back, once');
const file = JSON.parse(JSON.stringify(A.exportData())); A.removeWorkout(w.id); is([A.importData(file).ok, S.workouts.length], [true, 1], 'export and import carry workouts');
const { workouts: _, ...older } = file.data; is([A.importData({ ...file, data: older }).ok, S.workouts.length], [true, 1], 'an export from before fitness leaves them alone');
persistence.applyRemote('workouts', [{ id: 'r1', day: '2027-01-05', kind: 'skate', how: 'easy', lines: [{ min: 60 }], created: 1, junk: 1 }, { id: 'r2', day: 'soon', kind: 'skate', how: 'easy' }]);
is(S.workouts, [{ id: 'r1', day: '2027-01-05', kind: 'skate', how: 'easy', lines: [{ min: 60 }], created: 1 }], 'what the server sends is checked');
done();
