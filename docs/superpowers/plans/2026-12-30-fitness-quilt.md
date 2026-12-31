# Fitness quilt Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `#fitness` page where Val logs a workout in two taps and watches a patchwork quilt of the month fill in, with the same quilt on the wall of the 3D room.

**Architecture:** Workouts are a new synced list in the store. The rules (last time, totals, cleaning) and the log card's steps are plain modules with no page code, so Node can test them. One cloth painter draws the quilt patch by patch for both the page and the room. Two existing sync bugs are fixed first, on their own.

**Tech Stack:** Vite 6, plain JS and CSS, canvas 2D, three.js 0.170.0, Supabase. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-30-fitness-quilt-design.md`. Read it before any task. Mockup (this computer only, throwaway): `.superpowers/brainstorm/42325-1798577623/content/` (`quilt.html` the page, `quilt.js` the cloth with `soft: 1`, `spots.js` the wall).

## Global Constraints

- **Commit and push only when Val approves each one.** Every "commit" step means: show what's in it, ask Val, then commit. Work on branch `production`; `main` deploys the live site.
- Public repo: no real workouts in code, tests, screenshots or docs. Test data is invented. `.claude/skills/` is untracked: edit it where told, don't add it to a commit unless Val says so.
- Plain JS and CSS. CSS colours only from `src/tokens.css`, timings from its `--dur-*` and easing tokens. `npm run lint` checks both.
- One animation loop. The quilt is a still texture and never keeps the room awake. No new shadow-casting light.
- A tap answers within 100 ms on a phone. Touch targets 44 px. Text contrast 4.5:1. A keyboard path for everything. No sewing animation under reduced motion.
- Empty days are plain linen: no streak counts and no message about missed days.
- Don't copy mockup code into `src/` as it is.
- Check in the browser at desktop, 1024 px and phone with the `verify-hub` skill (empty planner, signed out). Never use ports 5173 or 4173: Val is signed in there.
- Words on screen are lower case and plain, as in the spec.

## Review Focus

1. **A copy of the site from before fitness saves over the planner, without workouts.** They come back from the account, and the next workout doesn't wipe the rest. (Task 2)
2. **Midnight passes with the page open.** "Today" moves on, but a workout half logged or half edited stays on the day it was started for. (Task 4)
3. **A quick double tap on "hard".** One workout, and the second tap doesn't hit the undo button that appears under the finger. (Task 4)
4. **The phone changes or removes a workout while its editor is open on the laptop.** Typed numbers stay, and save keeps them. (Task 4)
5. **Odd numbers in the weight box:** `12.5`, `12,5`, empty, letters, a minus sign, far too big. Never `NaN`, never a lost line. (Task 2)

## Files

| File | Job |
|---|---|
| `src/sync/sync.js` | Two fixes (Task 1), the new list's name (Task 3) |
| `src/fitness.js` (new) | The six kinds and every rule about workouts. No page, no store |
| `src/store.js` | The `workouts` list and its actions |
| `src/pages/fitness-log.js` (new) | The log card's steps as data: what's showing, what a tap does. No page code |
| `src/cloth.js` (new) | Paints the quilt, keeps finished patches |
| `src/pages/fitness.js`, `fitness.css` (new) | The page |
| `src/world/quilt.js` (new) | The quilt, rod and light in the room |
| `src/main.js`, `src/world.js`, `src/world.css`, `src/world/room.js`, `src/pond.js`, `src/landing.js`, `src/tokens.css` | Join it to the site |
| `supabase/schema.sql`, `docs/sync-setup.md` | The server accepts the new list |

---

### Task 1: The two sync fixes

Lands alone, before any fitness code. Both fixes and every result below were tried in a scratch copy on 2026-12-30.

**Files:**
- Modify: `src/sync/sync.js` (`takeRow`), `.claude/skills/verify-sync/scripts/check.mjs`, `.claude/skills/verify-sync/SKILL.md`
- Test: `tests/unit/tabs.test.mjs`

**Interfaces:** Produces nothing new. Every planner list now follows: an answer older than the agreed version is ignored; an emptied list counts as a change once it has ever been synced.

- [ ] **Step 1: Run the checker before touching anything.** `node .claude/skills/verify-sync/scripts/check.mjs` → exit 0, `103/124 scenarios keep the promise`.
- [ ] **Step 2: Write the failing tests.** In `tests/unit/tabs.test.mjs`, just before `} finally { rmSync(dir…`:

```js
  // an answer from before the version already agreed on (two tabs share what was agreed)
  { newBrowser(); newServer(); const a = await signedTab('a'), b = await signedTab('b'); note(a, 'one'); await wait(SENT); live = [];
    slow = 500; const late = b.sync.syncNow(); await wait(20); slow = 5;   // b has asked; the answer (just 'one') is on its way
    note(a, 'two'); await a.sync.syncNow(); is(server(), ['one', 'two'], 'the other tab saves something newer meanwhile');
    await late; is([notes(b), disk().scratch.notes.length], [['one', 'two'], 2], 'an old answer that lands late doesn’t replace it');
    await wait(SENT); is([server(), notes(a)], [['one', 'two'], ['one', 'two']], 'on the server and in the first tab too'); }
  // the last item, deleted here while another device added one
  { newBrowser(); newServer(); const a = await signedTab('a'); live = []; const t = a.A.addTask('only one'); await wait(SENT);
    far('tasks', (d) => { d.push({ id: 'far1', text: 'from the phone', done: false, x: .4, y: .4, color: 'butter' }); }); a.A.removeTask(t.id); await wait(SENT);
    is([a.S.tasks.map((x) => x.text), rows.get('tasks').data.map((x) => x.text)], [['from the phone'], ['from the phone']], 'the only item, deleted here, stays deleted when another device added one'); }
  // a list that was used and emptied before ever signing in still takes the account's copy
  { newBrowser(); newServer(); rows.set('tasks', { slice: 'tasks', data: [{ id: 'acc', text: 'in the account', done: false, x: .4, y: .4, color: 'butter' }], updated_at: new Date(clock += 1000).toISOString() });
    const s = await openTab('s'), t = s.A.addTask('scrap'); s.A.removeTask(t.id); await wait(SAVED); const a = await signedTab('a'); await wait(SENT);
    is([a.S.tasks.map((x) => x.text), rows.get('tasks').data.map((x) => x.text)], [['in the account'], ['in the account']], 'a list emptied before signing in takes the account’s copy'); }
```

- [ ] **Step 3: Watch them fail.** `node tests/unit/tabs.test.mjs` → `3 FAILED`: "an old answer that lands late…", "on the server and in the first tab too", "the only item, deleted here…". The last test passes already; it guards the second fix.
- [ ] **Step 4: Fix `takeRow`.** Right after its first `if` (the `meta.base[k] === v` line) add the first line below, with a comment saying why. Then replace the condition of the "nothing new here: take theirs" branch with the second:

```js
    if (meta.base[k] > v) return isDirty(k);
    if (!isDirty(k) || (persistence.isEmpty(k) && !meta.base[k])) {
```

- [ ] **Step 5: Watch them pass.** `node tests/unit/tabs.test.mjs` → `all passed`.
- [ ] **Step 6: Update the checker.** In `check.mjs`:
  - `known` keeps only `ACK`, for both notes and pad: `two devices, one failure, append + delete` and `two tabs, append + delete` (these two are what's left of break 1; their cause is break 2). Remove `LATE` and `ONLY`.
  - The variant "a server copy replaces unsent edits" patches the new condition's text.
  - Two new variants, so the checker notices if a fix is ever undone: `an answer older than what was agreed is taken` (rule `AllAgree`, on `notes: two tabs, append + append`, patch removes the new line) and `a list emptied on purpose counts as never used` (rule `StaysDeleted`, on `pad: two devices, deleting the only line + add`, patch puts the old condition back).
- [ ] **Step 7: Run it.** `node .claude/skills/verify-sync/scripts/check.mjs` → exit 0, `120/124`, 8 variants caught, one known break with 4 scenarios.
- [ ] **Step 8: Update `SKILL.md`.** Take breaks 1 and 3 out of "Known breaks", note the four scenarios left under break 2, and move "last confirmed" to this commit once it exists.
- [ ] **Step 9: Run `npm run test:unit` and `npm run build`.** Both pass.
- [ ] **Step 10: Ask Val, then commit** `src/sync/sync.js tests/unit/tabs.test.mjs`: "Sync: ignore late answers, keep an emptied list empty".

---

### Task 2: The workouts list and its rules

**Files:**
- Create: `src/fitness.js`
- Modify: `src/store.js`, `package.json` (add the new test to `test:unit`), `docs/contract.md`
- Test: `tests/unit/fitness.test.mjs` (new; use `checker()` from `calendar-fixtures.mjs` and the browser stand-ins at the top of `store.test.mjs`)

**Interfaces (Produces):**

```js
// src/fitness.js — pure. Months are 'YYYY-MM', days 'YYYY-MM-DD'.
// Workout = { id, day, kind, how: 'easy'|'medium'|'hard', lines: Line[], created: ms }
// Line = lift { name, lb, sets, reps } | cardio { name, min } | skate { min }
export const KINDS      // [{ id, label, word, initial, note, print }] in the spec's table order
export const KIND       // { [id]: that entry }
export const HOWS       // ['easy', 'medium', 'hard']
export const CARDIO     // ['run', '12-3-30', 'stairmaster', 'HIIT bike', 'row']
export function readNum(text): number                    // what a number box holds; 0 when it isn't a number
export function cleanLines(kind, lines): Line[]
export function cleanWorkout(x): Workout | null          // null: no id, unknown kind or how, impossible date
export function onDay(workouts, day): Workout[]          // oldest first
export function lastTime(workouts, w): Workout | null    // w = { id?, day, kind, created? }
export function totals(workouts, month): { [kindId]: number }
export function daysWith(workouts, month): number
export function liftNames(workouts, kind): string[]      // most recent first, no repeats
export function lastLift(workouts, kind, name): Line | null
export function cardioKinds(workouts): { name, min: number | null }[]   // up to five; null = never done
export function sayLine(kind, line): string
export function shiftMonth(month, n): string
export function quiltModel(workouts, month, today): { month, first, count, rows, cells: Cell[] }
// Cell = { day: string | null, later: boolean, sewn: [{ kind, how }] (first four), word, initials, say, key }
export function changedCells(before, after): number[]    // indexes to repaint; all of them if the month's shape differs
```

```js
// src/store.js — store.state.workouts (array), event 'workouts', slice 'workouts' (last in SLICES)
actions.logWorkout({ day, kind, how, lines = [], id? }): Workout | null   // an unused id is kept (undo, tests)
actions.changeWorkout(id, { how?, lines? }): Workout | null
actions.removeWorkout(id): Workout | null
actions.restoreWorkout(workout): Workout | null           // same id and created; null if it's still there
```

- `KINDS`: skate `S` sky snowflakes · cardio `Ca` butter gingham · back `B` lilac stripes · chest `Ch` blush flowers · glutes `G` peach dots · quads `Q` sage leaves. Labels are the spec's type names; words are "skate", "cardio", "back", "chest", "glutes", "quads". Two letters for cardio and chest, so "C" is never a guess.
- Limits: names trimmed, 60 characters; lb 0–2000 to two decimals; sets 1–99; reps 1–999; min 0–999; 40 lines; cardio and skate keep one line. A lift with no name is dropped. Cardio with no name but some minutes becomes "cardio". Skate with 0 minutes is dropped.
- "Earlier" in `lastTime` compares `day`, then `created`. `cardioKinds` and `liftNames` ignore capital letters when spotting repeats and keep the newest spelling.
- `key` holds everything that changes how the patch looks (kinds, hows, which linen), so equal keys mean an identical patch.

- [ ] **Step 1: Write the failing tests** for `src/fitness.js`:

```js
const W = (id, day, kind, how = 'medium', lines = [], created = 1) => ({ id, day, kind, how, lines, created });
is(KINDS.map((k) => k.id), ['skate', 'cardio', 'back', 'chest', 'glutes', 'quads'], 'six kinds, in order');
is(['12.5', '12,5', '', 'abc', '-5', ' 70 '].map(readNum), [12.5, 12.5, 0, 0, 0, 70], 'odd numbers in the weight box');
is(cleanLines('back', [{ name: ' lat pulldown ', lb: '70', sets: 3, reps: 10, junk: 1 }, { name: '', lb: 5 }, { name: 'row', lb: 99999, sets: 0, reps: 'x' }]),
  [{ name: 'lat pulldown', lb: 70, sets: 3, reps: 10 }, { name: 'row', lb: 2000, sets: 1, reps: 1 }], 'lift lines are cleaned');
is([cleanLines('cardio', [{ name: 'run', min: 20 }, { name: 'row', min: 5 }]), cleanLines('cardio', [{ name: ' ', min: 20 }]), cleanLines('skate', [{ min: 60, name: 'x' }]), cleanLines('skate', [{ min: 0 }])],
  [[{ name: 'run', min: 20 }], [{ name: 'cardio', min: 20 }], [{ min: 60 }], []], 'cardio and skate keep one line');
is([cleanWorkout(W('a', '2027-02-30', 'back')), cleanWorkout(W('a', '2027-01-04', 'yoga')), cleanWorkout(W('a', '2027-01-04', 'back', 'brutal')), cleanWorkout(W('', '2027-01-04', 'back'))], [null, null, null, null], 'bad workouts are dropped');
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
```

- [ ] **Step 2: Write the failing store tests** in the same file:

```js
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
```

And in `tests/unit/tabs.test.mjs`, beside Task 1's tests (Review Focus 1):

```js
  // an old copy of the site, loaded after this one, keeps the stamp but saves no workouts
  { newBrowser(); newServer(); const a = await signedTab('a'); a.A.logWorkout({ day: '2027-01-04', kind: 'back', how: 'hard' }); await wait(SENT);
    const old = disk(); delete old.workouts; handlers = []; live = []; mem.set(KEY, JSON.stringify(old));
    const c = await signedTab('c'); await wait(SENT); c.A.logWorkout({ day: '2027-01-05', kind: 'quads', how: 'easy' }); await wait(SENT);
    is([c.S.workouts.length, rows.get('workouts').data.length], [2, 2], 'workouts an old copy of the site dropped come back, and aren’t wiped by the next one'); }
```

- [ ] **Step 3: Run both files.** They fail: `src/fitness.js` doesn't exist and `logWorkout` isn't a function.
- [ ] **Step 4: Write `src/fitness.js`** to the signatures above.
- [ ] **Step 5: Add the list to `src/store.js`:** `SLICES`, `EVENT_OF`, `SLICE_OF`, `emptySlice`, `state`, `cleanSlice` (through `cleanWorkout`, dropping nulls; `null` when it isn't an array) and the four actions. In `load()`, a slice missing from what's saved gets `updated[k] = 0` after the stamps are read, so sync fetches it again.
- [ ] **Step 6: Run** `node tests/unit/fitness.test.mjs`, `store.test.mjs` and `tabs.test.mjs` → `all passed` each. Add the new file to `test:unit`.
- [ ] **Step 7: Document** the list, its event and its actions in `docs/contract.md`.
- [ ] **Step 8: Ask Val, then commit:** "Fitness: the workouts list and its rules".

---

### Task 3: Workouts sync

**Files:**
- Modify: `src/sync/sync.js` (`NEWER`), `supabase/schema.sql` (the slice check and its comment), `docs/sync-setup.md`, `.claude/skills/verify-sync/scripts/{check,world}.mjs`, its `SKILL.md`
- Test: `tests/unit/tabs.test.mjs`

**Interfaces:** Consumes Task 2's actions. Produces the synced slice `workouts`.

- [ ] **Step 1: Write the failing test.** Give the invented server in `tabs.test.mjs` a `refuses = new Set()`, reset in `newServer()`. An `upsert` whose batch holds a refused slice stores nothing and answers `{ data: null, error: { code: '23514' } }`. Then:

```js
  { newBrowser(); newServer(); refuses.add('workouts'); const a = await signedTab('a');
    a.A.logWorkout({ day: '2027-01-04', kind: 'back', how: 'hard' }); a.A.addTask('t'); await wait(SENT);
    is([rows.has('workouts'), rows.get('tasks')?.data.length, a.S.workouts.length, a.sync.state().status], [false, 1, 1, 'synced'], 'a server without the new list: workouts wait here, the rest still syncs');
    refuses.clear(); handlers = []; live = []; const c = await signedTab('c'); await wait(SENT);
    is([c.S.workouts.length, rows.get('workouts')?.data.length], [1, 1], 'once schema.sql is re-run they go up at the next visit'); }
  { newBrowser(); newServer(); const a = await signedTab('a'); live = []; const w = a.A.logWorkout({ day: '2027-01-04', kind: 'back', how: 'hard' }); await wait(SENT);
    far('workouts', (d) => { d[0].how = 'easy'; }); a.A.changeWorkout(w.id, { lines: [{ name: 'row', lb: 50, sets: 3, reps: 10 }] }); await wait(SENT);
    is([a.S.workouts[0].how, a.S.workouts[0].lines.length], ['easy', 1], 'how hard from one device, details from the other: both kept');
    far('workouts', (d) => { d[0].how = 'hard'; }); a.A.removeWorkout(w.id); await wait(SENT);
    is(a.S.workouts.map((x) => x.how), ['hard'], 'removed here, changed there: the changed one stays'); }
```

- [ ] **Step 2: Run it.** The first test fails: nothing is held back, so tasks don't sync either.
- [ ] **Step 3: Add** `'workouts'` to the end of `NEWER`, and to the check constraint in `schema.sql`.
- [ ] **Step 4: Run it again** → `all passed`.
- [ ] **Step 5: Teach the checker.** `textOf` reads a workout's first line name; `listOf` handles a plain array. `edit()` uses the real actions: a new line is `logWorkout` with that id, append and replace are `changeWorkout`, delete is `removeWorkout`. Scenarios: the same set as notes, but only the pairs where at most one side is `append` or `replace`. When both sides rewrite one workout's lines, the spec says the last to sync wins, so the "nothing lost" rule doesn't apply; say so in `SKILL.md` and move `workouts` to its "Covered" list.
- [ ] **Step 6: Run the checker** → exit 0. The only breaks are "its own save, unconfirmed" (`append + delete`, with one failure or with two tabs), added to `known` for workouts. Any other break is real: stop and report it.
- [ ] **Step 7: `docs/sync-setup.md`:** add workouts to "After an update that adds a slice" and to the list of slices. Tell Val their one step: Supabase → SQL Editor → paste all of `supabase/schema.sql` → Run, before or after the site is updated.
- [ ] **Step 8: Ask Val, then commit:** "Fitness: workouts sync between devices".

---

### Task 4: What the log card does

**Files:**
- Create: `src/pages/fitness-log.js`
- Modify: `package.json`
- Test: `tests/unit/fitness-log.test.mjs`

**Interfaces:**
- Consumes: Task 2's `fitness.js` and store actions; `store.now()`, `store.dayKey()`.
- Produces:

```js
export function createFitnessLog({ store, later = setTimeout }): {
  view: View,                          // a fresh object after every change
  on(fn): () => void,
  openDay(day): boolean,               // false for a day still to come
  shiftMonth(n): boolean,              // false past the current month; never touches the card
  pickKind(kind), pickHow(how), back(), another(),
  undo(), sameAgain(), edit(id), remove(id),
  setHow(how), setLine(i, { name?, lb?, sets?, reps?, min? }), nudge(i, 'lb' | 'min', 1 | -1), addLine(name = ''), removeLine(i), pickCardio(name),
  save(), cancel(),
  tick(),                              // the clock may have passed midnight
  dispose(),
}
// View = { month, today, day, step: 'kind' | 'how' | 'day' | 'edit', title, kind,
//   workouts: Workout[] (that day's), fresh: id | null, last: Workout | null (for the fresh one),
//   draft: { id, kind, how, lines } | null (numbers as typed text), undo: { say } | null }
```

- Titles: "what did you do today?", "what did you do on Wed, Dec 9?", "back/bi: how hard?", and on another day "back/bi on Wed, Dec 9: how hard?".
- `openDay` shows `day` if it has workouts, otherwise `kind`. `pickHow` saves, moves to `day` and sets `fresh`. `undo` takes back the last log (while it's `fresh`) or the last removal (for 8 s).
- `edit` starts from the workout's own lines, else last time's, else one empty line (3 × 10 for a lift). `addLine(name)` brings that exercise's last numbers. `pickCardio` brings back its last minutes, or leaves the minutes alone if it was never done. `nudge` moves by 5, never below 0.
- For 350 ms after a save, `undo`, `sameAgain`, `edit`, `remove` and `another` do nothing.
- A change from sync redraws the day's list. It never changes `step` or `draft`.

- [ ] **Step 1: Write the failing tests.** A fake clock: `let t = new Date(2027, 0, 9, 12); store.now = () => t;` and `pass(ms)` moves `t` and runs due `later` timers. Before each test, empty the list with `persistence.applyRemote('workouts', [])`. The assertions:

```js
// two taps
log.pickKind('back'); log.pickHow('hard');
is([S.workouts.length, S.workouts[0].day, log.view.step, log.view.fresh, log.view.last], [1, '2027-01-09', 'day', S.workouts[0].id, null], 'two taps save a workout');
log.pickHow('hard'); log.undo(); is(S.workouts.length, 1, 'a double tap logs one, and doesn’t undo it');
pass(400); log.undo(); is([S.workouts.length, log.view.step], [0, 'kind'], 'undo takes it back');
// last time (with a back/bi on Jan 4: lat pulldown 70 lb 3 × 10)
is(log.view.last.day, '2027-01-04', 'last time is offered'); log.sameAgain(); is(S.workouts.at(-1).lines, [{ name: 'lat pulldown', lb: 70, sets: 3, reps: 10 }], 'same again copies it');
log.edit(id); log.nudge(0, 'lb', 1); log.addLine('row'); log.setLine(1, { lb: '12.5' }); log.save();
is(S.workouts.at(-1).lines.map((l) => l.lb), [75, 12.5], 'change edits a copy'); is(S.workouts[0].lines[0].lb, 70, 'last time itself is untouched');
// cardio: pickCardio('12-3-30') keeps the minutes; pickCardio('Run') after a 25 min run brings back '25'
// other days
is([log.openDay('2027-01-10'), log.openDay('2027-01-05'), log.view.title], [false, true, 'what did you do on Tue, Jan 5?'], 'past days open, later ones don’t');
is([log.shiftMonth(1), log.shiftMonth(-1), log.view.month, log.view.day], [false, true, '2026-12', '2027-01-05'], 'changing month leaves the card alone');
log.remove(id); is(log.view.undo.say, 'removed back/bi', 'removing offers undo'); pass(7000); log.undo(); is(S.workouts.length, n, 'for 8 seconds'); // again with pass(8100): undo is null, still removed
// midnight
log.openDay('2027-01-09'); t = new Date(2027, 0, 10, 0, 1); log.tick(); is([log.view.today, log.view.day], ['2027-01-10', '2027-01-10'], 'today moves on at midnight');
log.pickKind('quads'); t = new Date(2027, 0, 11, 0, 1); log.tick(); log.pickHow('easy'); is(S.workouts.at(-1).day, '2027-01-10', 'a workout half logged at midnight keeps its day');
// the other device, while the editor is open
log.edit(id); log.setLine(0, { lb: '80' }); persistence.applyRemote('workouts', []); is([log.view.step, log.view.draft.lines[0].lb], ['edit', '80'], 'a change from the phone leaves the typing alone');
log.save(); is([S.workouts.length, S.workouts[0].id, S.workouts[0].lines[0].lb], [1, id, 80], 'and save keeps it, even if it was removed there');
```

- [ ] **Step 2: Run** `node tests/unit/fitness-log.test.mjs` → fails, no such module.
- [ ] **Step 3: Write the module** to the interface.
- [ ] **Step 4: Run it** → `all passed`. Add it to `test:unit`.
- [ ] **Step 5: Ask Val, then commit:** "Fitness: the log card's steps".

---

### Task 5: The cloth

**Files:**
- Create: `src/cloth.js`
- Modify: `src/tokens.css` (`--quilt-linen: #efe7d8`, `--quilt-linen-2: #e3d8c5` for days outside the month, `--quilt-bind: #75608f`, `--quilt-thread: #fffaeb`)

**Interfaces:**
- Consumes: `quiltModel`, `changedCells`, `KIND` from Task 2.
- Produces:

```js
export function createQuilt({ patch, bump = false, onPaint }): {
  canvas, bump,                        // bump: a second canvas, or null
  size: { w, h, binding, patch, rows },
  show(model): Promise<void>,          // resolves when every patch is painted
  dispose(),
}
export function paintPatch(sewn, patch): HTMLCanvasElement     // one patch, for the buttons and the totals
```

- Colours come from the tokens, read with `getComputedStyle` (each kind's `--note-*` and `--tint-*`), so there's no second list of colours.
- Each patch is painted whole and alone: prints, seams, quilting, shading, in its own coordinates, with height 0 at its edges so neighbours meet at a seam. Finished patches are kept by `key`, patch size and one of four fabric offsets. The binding is painted once per size.
- `show()` lays flat linen first. Up to two changed patches are painted at once; more are done in slices of at most 12 ms with `setTimeout`, never `requestAnimationFrame`. A newer `show()` replaces one still going. `onPaint` runs after each slice.
- Shading follows the mockup's `soft: 1` look. One workout: plain square, diamond or sawtooth star in the spec's tones. Two: triangles on the diagonal. Three or four: quarters meeting in the middle, linen in the fourth if there are three. Triangles get one, two or three thread crosses.

- [ ] **Step 1: Write the painter** and a throwaway page in `.superpowers/` (gitignored, and `npx vite --port 5181 --strictPort` can serve it) that shows it at patch 47, 94 and 150 px with invented workouts: every kind × how, and days with two, three, four and five workouts.
- [ ] **Step 2: Look at it beside `quilt.html`.** It passes when it reads as sewn cotton at all three sizes, the six prints can be told apart in grey (`filter: grayscale(1)`), and no line shows where two patches meet.
- [ ] **Step 3: Time it.** At patch 94, twenty changes of one patch each: the slowest `show()` takes 25 ms or less on Val's laptop (this assumes a phone about four times slower, so 100 ms there; Task 9 checks a real one). A whole new month never blocks for more than 16 ms at a stretch.
- [ ] **Step 4: Run** `npm run lint` and `npm run build`. Both pass; the four new tokens are used.
- [ ] **Step 5: Show Val a picture of the cloth.** It's the part they cared about most, so get a yes before the page is built on it.
- [ ] **Step 6: Ask Val, then commit:** "Fitness: quilt cloth painter".

---

### Task 6: The page

**Files:**
- Create: `src/pages/fitness.js`, `src/pages/fitness.css`
- Modify: `src/main.js`, `src/world.js`, `src/world.css`

**Interfaces:**
- Consumes: `createFitnessLog` (Task 4), `createQuilt` and `paintPatch` (Task 5), `quiltModel`, `totals`, `daysWith`, `cardioKinds`, `liftNames`, `sayLine` (Task 2).
- Produces: route `#fitness` (`export default { id: 'fitness', subs: [], label: 'Fitness', mount(el, ctx) }` → `{ update, unmount, arrow(dir) }`), and `STATIONS.fitness`.

**Joining it to the site**
- `src/main.js`: `NAV.fitness = { label: 'Fitness', subs: [] }`; `PAGE_MODULES`; the warm-up at 400 ms; the nav groups (planner, notes, fitness); `aria-keyshortcuts` `f`; `KEEP`; `HUB_KEYS.f = '#fitness'`; and `fitness` in the reload-after-deploy pattern, which must also match the page's file name in `dist/assets`.
- `src/world.js`: `STATIONS.fitness`, starting at `d: { p: [1.05, 1.45, -.55], t: [2.03, 1.1, -3], fov: 46, s: [-.42, 0] }`, `m: { p: [1.4, 1.6, .3], t: [2.03, 1.1, -3], fov: 60, s: [0, .52] }`; `onPage` includes it. The wall is bare until Task 8.
- `src/world.css`: panel position and backdrop beside the planner's and notes' rules. On a phone it starts 53 px under the top edge, as notes does.

**The page itself**
- Laptop: quilt left, log card and totals right. Phone: quilt, card, totals. `h2` with `data-heading` and `tabindex="-1"` holds the month. ‹ › are labelled "earlier month" and "later month"; › is hidden on the current month.
- The canvas is `aria-hidden`. Over it, one real button per day up to today, labelled with the cell's `say`; later days have none. One tab stop for the quilt; arrows move between days and call `preventDefault`. Words are real text over the patches, on a small linen label so contrast holds. On a phone, a day with several workouts shows `initials` instead; one workout keeps its word, cut with … if it's too long.
- `arrow(dir)` changes month and always returns `true`, so ← never leaves the page. Text boxes are already skipped in `main.js`.
- When a workout is saved, its patch sews in: revealed along its seams over `--dur-gentle`. Under reduced motion it's just there. Focus moves to the card's heading, and a polite live region says "back/bi, hard, added to Sat, Jan 9".
- The card follows the spec's wording: **undo**, **same again**, **change**, **+ another**, **add details**, **+ exercise**, **save**. Number boxes use `inputmode="decimal"` or `"numeric"` and 16 px text or larger, so iOS doesn't zoom in. Exercise names use a `datalist`.
- `tick()` runs at the next midnight (one timer) and whenever the page is shown again.

- [ ] **Step 1: Join it to the site** with a page that shows only the month's name. `$H goto '#fitness'` shows it; Escape returns to the room; `F` opens it from the room.
- [ ] **Step 2: Build the quilt, header and totals.**
- [ ] **Step 3: Build the card and the editor.**
- [ ] **Step 4: Check the main journeys** with `verify-hub`, by real presses, at desktop, 1024 px and phone. After each: what the page says, `$H stored workouts`, and again after `$H reload`.
  - A lift, a cardio and a skate. "Same again". A weight by − + and by typing 12.5. A cardio kind from a shortcut and one written in.
  - Two workouts in one day. A missed day. Change how hard. Remove, then undo. An earlier month and back.
- [ ] **Step 5: Check the edges.**
  - Keyboard only, from the top bar to a saved and edited workout, with focus always visible.
  - A fast double tap on "hard" stores one workout. ← in the exercise box moves the caret, not the month.
  - A 60-letter exercise name and "stairmaster" on a phone patch: nothing overflows or gets covered.
  - At 375 × 812 the quilt and the whole "what did you do" card fit without scrolling, in a six-row month (January 2027). At 360 px the top bar fits beside "val's hub". No sideways scroll.
  - `$H controls '#panels'` lists nothing under 44 px or covered. `--query "q=low&reduced"` shows no sewing.
- [ ] **Step 6: Time a tap.** With a `PerformanceObserver` for `event` entries at phone size, the "hard" tap takes 25 ms or less of work on the laptop.
- [ ] **Step 7: Run** `npm run lint`, `npm run test:unit`, `npm run build` → all pass.
- [ ] **Step 8: Ask Val, then commit:** "Fitness: the page".

---

### Task 7: The pond door

**Files:**
- Modify: `src/pond.js` (`DOORS`, `INNER`, `SP.planet`), `src/landing.js` (`DOOR_LIST`)

**Interfaces:** Consumes route `#fitness`. Produces door `fitness`, fourth of five: calendar, planner, notes, fitness, office.

- [ ] **Step 1: Make one list.** `landing.js` imports `DOORS` from `pond.js` and builds its tags from it, so the two can't fall out of order. The four doors still open what they did before.
- [ ] **Step 2: Add the door:** `{ id: 'fitness', label: 'fitness', href: '#fitness', kind: 'planet', inner: 'dumbbell', wide: [.86, .4], tall: [.78, .5] }`, and an `INNER.dumbbell` drawn with the same glowing line as `star` and `flower`. The positions are a first guess.
- [ ] **Step 3: Look at it** at 1440 × 900, 1024 × 768, 390 × 844 and 360 × 640. The doodle and tag stay clear of the moon, the ice, the skater, the "step inside" hint, the other tags and the screen's edge. Move the numbers until they do.
- [ ] **Step 4: Count the taps.** Phone, from `#pond`: fitness, a kind, how hard. `$H stored workouts` shows one workout after three presses. Tab reaches the five doors in order.
- [ ] **Step 5: Run** `npm run lint` and `npm run build`. **Ask Val, then commit:** "Fitness: a door on the pond".

---

### Task 8: The quilt in the room

**Files:**
- Create: `src/world/quilt.js`
- Modify: `src/world/room.js`, `src/world.js`

**Interfaces:**
- Consumes: `createQuilt` (Task 5), `quiltModel`, `daysWith` (Task 2), `STATIONS.fitness` (Task 6).
- Produces:

```js
export function createRoomQuilt({ store, walnut, onPaint }): { group, cloth, light, draw(), stale: boolean, dispose() }
// buildRoom({ reduced, store, onPaint }) adds room.spots.quilt = { obj: cloth, hash: '#fitness', label: 'fitness quilt' } and room.anchors.quilt = group
```

- From the approved mockup: .8 m wide, group at y .94 under the calendar (same x, z + .004), walnut rod of radius .013, soft ripples that grow toward the hem, colours taken down to 68% saturation, `bumpScale` 3, patch 150 px. `merge: false` on the cloth.
- Light: one warm `PointLight` with `castShadow = false`, reaching only that corner.
- Always the current month with `store.now()`, so it's plain linen on the 1st. `stale` is true when the day has changed; `room.js` checks it beside the calendar's 30 s check.
- `world.js`: `anchorBoxes.fitness`; `SPOT_ORDER` gets `quilt` after `calendar`; `spotText().quilt` is `['fitness quilt', 'fitness quilt: 3 days this month (opens fitness)']`, refreshed on `workouts`. `onPaint` marks the textures and calls `invalidate()` for that frame only. The path tracer's `texturesChanged()` also hears `workouts`.

- [ ] **Step 1: Hang it** and light it.
- [ ] **Step 2: Look at it** from the desk at 1440 × 900 and 1024 × 768, at `q=high` and `q=low`, beside `spot-wall.jpg`. The calendar and wall look as they did, and patches can be told apart from the desk.
- [ ] **Step 3: Check it answers.** Hover shows its label; a click opens `#fitness`; Tab then Enter does too. A workout logged on the page is on the wall on return, and the camera ends on that wall when the page opens. Tune `STATIONS.fitness` so the quilt shows beside the panel on a laptop. The phone's room view is unchanged.
- [ ] **Step 4: Check it sleeps.** On the hub, untouched for 70 s after a redraw, `window.__world.stats.frames` stops rising. A workout logged while the room is asleep still shows on the wall.
- [ ] **Step 5: Check the first load.** The room's first frame shows a finished quilt or plain linen, never a blank or half-painted sheet, and the console is clean.
- [ ] **Step 6: Run** `npm run lint` and `npm run build`. **Ask Val, then commit:** "Fitness: the quilt on the wall".

---

### Task 9: Stills, docs and the whole check

**Files:**
- Modify: `public/room-still.jpg`, `public/room-still.webp`, `public/og.jpg` if the wall shows in it, `docs/design/decisions.md` (Round 43), `docs/design/system.md`, `docs/contract.md`, `CLAUDE.md` (route and layout lines), `.claude/skills/verify-hub/features/fitness.md` (new) and its `README.md`

- [ ] **Step 1: Re-shoot the still** at its present size (1600 × 1000, `q=high`, empty planner) in JPEG and WebP. The portrait still stays: the quilt isn't in that view. Look at each picture before saving: plain linen, no workouts.
- [ ] **Step 2: Check `?webgl=0`:** the still shows, `#fitness` works, and the door works.
- [ ] **Step 3: Write the docs.** Round 43 records what Val chose and why, taken from the spec. `system.md` gets the quilt tokens, the six fabrics and what each block means. `fitness.md` lists every way in and every action.
- [ ] **Step 4: Run every check, side by side:** `npm run lint`, `npm run test:unit`, `npm run build`, and the `verify-sync` checker. All pass, with only the known break listed.
- [ ] **Step 5: Go through the spec's "Done when" list** once more on `npm run build` output served on a spare port, at desktop, 1024 px and phone. Tick each line with what proved it.
- [ ] **Step 6: Ask Val, then commit:** "Fitness: stills and docs". Pushing and putting it on the live site are separate questions.
- [ ] **Step 7: Tell Val what only they can do:** re-run `schema.sql`, then log a workout on their phone and see it on the laptop. That's the one part no test here can reach, and it also confirms the tap feels instant on a real phone.
