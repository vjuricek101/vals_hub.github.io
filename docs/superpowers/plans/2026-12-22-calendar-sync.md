# Calendar Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Canvas due dates and Google Calendar events appear in val's hub planner and follow their source, without losing anything Val did in the planner.

**Architecture:** A Supabase Edge Function holds the private feed links and returns raw feed text to Val's signed-in browser. Pure modules in `src/calendars/` read the feeds and compare them with the planner; one store action applies the changes, and the existing planner sync carries them to other devices.

**Tech Stack:** Vite, vanilla JS modules, Supabase (Edge Functions, supabase-js 2.120.1), ical.js 2.2.1, plain Node test scripts.

**Spec:** `docs/superpowers/specs/2026-12-22-calendar-sync-design.md` (approved 2026-12-22). Read it alongside this plan: its tables are the rules, and this plan doesn't repeat them.

## Global Constraints

- Public repo and site: no feed links, user ids, tokens or real calendar contents in code, tests, docs, logs or errors. All test feeds are invented.
- Never use the Supabase secret / service-role key. Never handle Val's links or sign-in.
- **Commit and push only when Val approves.** No task commits by itself. Each ends with a checkpoint: `npm run test:unit` and `npm run lint` pass, and `git diff --stat` lists only that task's files. Task 8 asks Val about committing. Switch no branch.
- Test only on ports 5182 (dev) and 4183 (preview). Never touch 5173 or 4173.
- `ical.js` pinned exactly at `2.2.1`. No other new dependency.
- Clock times are worked out in `America/Los_Angeles`, whatever the device's zone.
- Colours only from `src/tokens.css`, timings only from `--dur-*`. No instructions on screen. Every control has a keyboard path.
- Refer to Val by name or they/them.

## Changes from the approved design (Val to confirm with this plan)

1. **Events that repeat every day** become weekly blocks on all seven days, not one block per date. Otherwise a daily event would add about 120 blocks that can only be deleted one at a time. The recurring tab already shows this as "every day". Every-two-weeks and monthly events stay as single blocks.
2. **Name matching** also accepts names that start with the same word and number, so "hw 4" matches "Homework 4: Caches" when the class and day are the same.
3. **The function checks who's calling by asking Supabase's auth server** (`/auth/v1/user`) rather than using `withSupabase`. It works with either token type and needs no imports, so the function is one file to paste.

4. **Review and practice sessions aren't exams.** "Midterm review" or "practice final" would match the design's exam rule,
   so names with "review" or "practice" in them are left out of it.

## Review Focus

1. Val signs out or switches account while feeds are loading: nothing from that check is applied. (Task 6)
2. Val edits the planner while feeds are loading: the edit survives. (Task 6)
3. `schema.sql` hasn't been re-run yet: class links keep syncing, and only the new slice waits. (Task 1)
4. Very long names, or names with commas and emoji: a second check makes no changes. (Task 4)
5. Google sends a one-off evening event in UTC: it lands on the right California day. (Task 3)

## Files

| File | Responsibility |
|---|---|
| `src/calendars/time.js` (new) | California wall-clock conversions |
| `src/calendars/read.js` (new) | feed text → items |
| `src/calendars/names.js` (new) | exam/lab rules, name matching |
| `src/calendars/reconcile.js` (new) | planner + items → changes |
| `src/calendars/index.js` (new) | when to check, status, applying |
| `supabase/functions/calendars/index.ts` (new) | fetches the feeds for Val only |
| `src/store.js`, `src/sync/merge.js`, `src/sync/sync.js`, `supabase/schema.sql` | new fields, slice, actions, hook |
| `src/links-format.js` | course aliases |
| `src/pages/planner.js`, `planner-data.js`, `planner.css` | fixed times, undo, end dates, calendars section |
| `tests/unit/calendar-fixtures.mjs`, `calendars-{read,reconcile,run,function}.test.mjs` (new), `store.test.mjs` | tests |
| `docs/calendar-setup.md` (new), `docs/contract.md`, `docs/sync-setup.md`, `docs/design/decisions.md`, `CLAUDE.md` | docs |

New test files use the style of `tests/unit/store.test.mjs` (`ok(cond, message)`, exit code 1 on failure). Each task adds its file to `test:unit` in `package.json`, chained with `&&`.

---

### Task 1: Store, merge and schema

**Files:** Modify `src/store.js`, `src/sync/merge.js`, `src/sync/sync.js`, `supabase/schema.sql`, `docs/contract.md`. Test `tests/unit/store.test.mjs`.

**Interfaces (produces):**
- `Src = { key: string, feed: string, title: string, course: string|null, kind: string, series?: string, skip?: string[], linked?: true }` on deadlines and blocks as `src`.
- `block.until?: 'YYYY-MM-DD'`, the last day a weekly block can appear.
- `state.calendars = { hidden: { [key]: ms } }`: a slice and event named `'calendars'`.
- `actions.applyCalendar({ deadlines?: Ops, blocks?: Ops }) → boolean` (changed or not), where `Ops = { add?: item[], update?: { id, patch }[], remove?: id[] }`. An `undefined` value in a patch deletes the field.
- `actions.restoreDeadline(deadline) → deadline | null`.
- `newestUnsupported(ks, NEWER, unsupported) → slice | null`, exported from `src/sync/merge.js`.

- [ ] **Step 1: Write the failing tests** in `store.test.mjs`, before the final reset checks:

```js
persistence.reset();
const src = { key: 'canvas:assignment_1', feed: 'f1', title: 'HW 1', course: 'ee180', kind: 'hw' };
let evts = []; const offA = store.on('change', ({ evt }) => evts.push(evt));
ok(store.actions.applyCalendar({ deadlines: { add: [{ id: 'dx1', title: 'HW 1', due: '2027-01-15T07:59:00.000Z', course: 'ee180', kind: 'hw', src }] } }) && S.deadlines[0].src.key === src.key, 'applyCalendar adds with src');
ok(evts.filter((e) => e === 'deadlines').length === 1 && !evts.includes('schedule'), 'applyCalendar: one event, only for what changed');
evts = []; ok(store.actions.applyCalendar({ deadlines: { add: [], update: [], remove: [] } }) === false && !evts.length, 'applyCalendar: no changes, no event');
const bx = store.actions.addBlock({ deadlineId: 'dx1' });
store.actions.applyCalendar({ deadlines: { remove: ['dx1'] } });
ok(!S.calendars.hidden[src.key] && !S.blocks.find((b) => b.id === bx.id).deadlineId, 'a calendar removal is not a deletion by Val, and unlinks its block');
store.actions.applyCalendar({ deadlines: { add: [{ id: 'dx1', title: 'HW 1', due: '2027-01-15T07:59:00.000Z', course: 'ee180', kind: 'hw', src }] } });
const rm = store.actions.removeDeadline('dx1');
ok(S.calendars.hidden[src.key] > 0, 'Val removing an imported deadline hides it');
store.actions.restoreDeadline(rm);
ok(S.deadlines.some((d) => d.id === 'dx1' && d.src) && !(src.key in S.calendars.hidden), 'restoreDeadline undoes both');
const wk = (id, wd, day) => ({ id, label: 'CS 217', kind: 'class', day, start: 630, end: 710, repeat: 'weekly', until: '2027-03-12', src: { ...src, key: `google:u1:${wd}`, series: 'google:u1' } });
store.actions.applyCalendar({ blocks: { add: [wk('bm', 'MO', '2027-01-04'), wk('bw', 'WE', '2027-01-06')] } });
store.actions.removeBlock('bm'); ok(S.calendars.hidden['google:u1:MO'] && !S.calendars.hidden['google:u1'], 'one weekday deleted: only it is hidden');
const last = store.actions.removeBlock('bw'); ok(S.calendars.hidden['google:u1'] > 0, 'last weekday deleted: the series is hidden');
store.actions.addBlock(last); ok(!S.calendars.hidden['google:u1'] && !S.calendars.hidden['google:u1:WE'], 'undo un-hides the weekday and the series');
persistence.applyRemote('blocks', [{ id: 'j', day: '2027-01-04', until: 'soon', src: { key: 5 } }]);
ok(S.blocks[0].until === undefined && S.blocks[0].src === undefined, 'bad until / src are dropped');
persistence.applyRemote('calendars', { hidden: { a: 5, b: 'x' } }); ok(S.calendars.hidden.a === 5 && !('b' in S.calendars.hidden), 'calendars slice is cleaned');
ok(Object.keys(mergeSlice('calendars', { hidden: { a: 1 } }, { hidden: { b: 2 } }).hidden).join() === 'a,b', 'merge: hidden lists union');
ok(newestUnsupported(['links', 'calendars'], ['links', 'calendars'], new Set()) === 'calendars' && newestUnsupported(['links'], ['links', 'calendars'], new Set(['calendars'])) === 'links', 'an old schema drops the newest slice first');
offA();
```

Also test the end date through the `schedule` getter: with `store.now()`'s weekday, a weekly block whose `until` is yesterday isn't in `S.schedule`, and one whose `until` is today is.

- [ ] **Step 2:** Run `npm run test:unit`. Expected: fails on `applyCalendar` missing.
- [ ] **Step 3: Implement.**
  - `occursOn` returns false when `b.until && k > b.until`.
  - `cleanSlice`: keep `src` only when `key` and `feed` are non-empty strings; cut its `title` to 200; filter `skip` with `DAY_RE`. Keep `until` only when it matches `DAY_RE`.
  - Add `'calendars'` to `SLICES`, `EVENT_OF`, `SLICE_OF`, `emptySlice`, `cleanSlice`, `isEmptySlice` and `mergeSlice`.
  - `removeDeadline` / `removeBlock` hide `src.key`. `removeBlock` also hides `src.series` when the removed block is weekly and no other weekly block of that series is left. `addBlock` and `restoreDeadline` un-hide both. Emit `'calendars'` only when the hidden list changed.
- [ ] **Step 4: Sync.** Set `NEWER = ['links', 'calendars']` (oldest first). On error `23514`, mark only `newestUnsupported(...)` as unsupported and retry; when it returns null, throw. Make the console warning name the slice. In `schema.sql`, add `'calendars'` to the slice check and its comment.
- [ ] **Step 5:** Run `npm run test:unit`. Expected: `all passed`.
- [ ] **Step 6:** Document the new fields, slice and actions in `docs/contract.md`. Checkpoint.

---

### Task 2: Read Canvas feeds

**Files:** Create `src/calendars/time.js`, `names.js`, `read.js`, `tests/unit/calendar-fixtures.mjs`, `tests/unit/calendars-read.test.mjs`. Modify `package.json`, `src/links-format.js`, `src/store.js` (one alias).

**Interfaces (produces):**
- `time.js`: `HOME_TZ = 'America/Los_Angeles'`; `homeParts(ms) → { day: 'YYYY-MM-DD', min: number }`; `zonedMs(day, min, tz = HOME_TZ) → ms` (uses `Intl`, correct across clock changes); `addDays(day, n) → day`; `weekday(day) → 0..6`.
- `names.js`: `deadlineKind(name) → 'exam'|'lab'|'hw'`; `isExam(name) → boolean`; `sameName(a, b, course) → boolean`.
- `read.js`: `readFeeds(feeds, { courses, nowMs }) → { results, items }`
  - `feeds`: the function's reply, `[{ id, source, ok, text?, error? }]`.
  - `results: [{ id, source, ok, error?, count, capped }]`. `count` = events in the feed. `capped` = 1,000 or more assignments, or 1,000 or more events.
  - Deadline item: `{ type: 'deadline', source, key, feed, title, course, kind, due: ISO, personal?: true }`
  - Block item: `{ type: 'block', source, key, feed, title, course, kind, day, start, end, series?, repeat?: 'weekly', until?, skip?, originalDay? }`
- `courseIn()` also checks each course's optional `aliases: string[]`.
- Fixtures: `ics(vevents: string[][]) → string` (CRLF lines, calendar wrapper) and `canvasEvent({ uid, url, title, start | date, end? }) → string[]`.

- [ ] **Step 1: Write the failing tests**, with `nowMs = Date.parse('2027-01-10T20:00:00Z')` and the store's courses. One assertion per row:

| Input | Expected |
|---|---|
| assignment `event-assignment-11`, `#assignment_11`, "HW 1 [W27-EE-180-01]", `DTSTART:20270116T010000Z` | deadline, key `canvas:assignment_11`, title "HW 1", course `ee180`, kind `hw`, due `2027-01-16T01:00:00.000Z` |
| assignment, `DTSTART;VALUE=DATE:20270115` | due `2027-01-16T07:59:00.000Z` |
| assignment, `DTSTART;VALUE=DATE:20270315` (after the clock change) | due `2027-03-16T06:59:00.000Z` |
| UID `event-assignment-override-77`, "HW 1 (Val) [EE-180]", `#assignment_11` | key `canvas:assignment_11`, title "HW 1" |
| UID `event-sub-assignment-5`, `#assignment_11` | key `canvas:event-sub-assignment-5` |
| "PS 2 [PHYSICS-41-01]" | course `physics41` |
| "Essay [HIST-1]" | course `null` |
| URL with `include_contexts=user_9`, "EE 180 hw 4", timed | deadline, `personal: true`, course `ee180` |
| the same, all day | due 11:59 pm that day |
| course event "Midterm [CS-217]" | deadline, kind `exam` |
| course event "Midterm review [CS-217]" | block, kind `class` |
| course event "Final project demo [CS-217]", 60 min | block, kind `class`, `end - start === 60` |
| course event "Holiday", all day | no item |
| assignments "Lab 3", "Final project", "Quiz 2", "Practice midterm", "Final exam" | kinds `lab`, `hw`, `hw`, `hw`, `exam` |
| a title folded over two lines with `\,` in it | whole title, real comma |
| a 250-character title | cut to 200 |
| text `<html>…` or a feed without `END:VCALENDAR` | `ok: false, error: 'not-a-calendar'`, no items |
| `{ ok: false, error: 'timeout' }` | passed through, no items |

Also: `zonedMs('2027-03-14', 180)` is `Date.parse('2027-03-14T10:00:00Z')`. `sameName` is true for ("EE 180 · HW 04", "Homework 4", ee180) and ("hw 4", "Homework 4: Caches", ee180), false for ("hw 4", "hw 5") and ("hw 1", "hw 11").

- [ ] **Step 2:** Run `node tests/unit/calendars-read.test.mjs`. Expected: fails, module not found.
- [ ] **Step 3:** Run `npm install --save-exact ical.js@2.2.1`. Implement the modules. Exam rule: `/\b(midterm|exam)\b/i`, or `/\bfinal\b/i` without `/\bfinal project\b/i`; never when `/\b(review|practice)\b/i` matches. Blocks get a class's `kind: 'class'`, otherwise `'light'`. Clamp minutes exactly as `cleanSlice('blocks')` does and cut titles to 200, so saving never changes an item. Give `physics41` `aliases: ['PHYSICS 41']`.
- [ ] **Step 4:** Run `npm run test:unit`. Expected: all pass, including the existing links tests. Checkpoint.

---

### Task 3: Read Google feeds

**Files:** Modify `src/calendars/read.js`, `tests/unit/calendar-fixtures.mjs`, `calendars-read.test.mjs`.

**Interfaces:** Consumes Task 2. Produces Google items in the same shape, with these keys:
- one-off: `google:<uid>`
- weekly: `google:<uid>:MO` (one item per weekday), `originalDay` unset
- one occurrence (moved, or from another kind of repeat): `google:<uid>:<YYYY-MM-DD original day>`, with `originalDay`
- `series: 'google:<uid without _R<date>>'` on everything that repeats

- [ ] **Step 1: Write the failing tests** (same `nowMs`):

| Input | Expected |
|---|---|
| weekly MO,WE 10:30–11:50 from 2027-01-04, `TZID=America/Los_Angeles`, `UNTIL=20270313T075959Z` | two items, days `2027-01-04` / `2027-01-06`, 630–710, `until: '2027-03-10'` on both |
| the same with `COUNT=4` | `until: '2027-01-13'` |
| the same with no end | no `until` |
| `EXDATE` on 2027-01-18 | MO `skip: ['2027-01-18']`, WE no `skip` |
| 2027-01-20 moved to 2027-01-21 (`RECURRENCE-ID`) | WE skips the 20th; single block key `google:<uid>:2027-01-20`, day `2027-01-21` |
| the same, `RECURRENCE-ID` in UTC (`20270120T183000Z`) | same result |
| `RECURRENCE-ID` with `STATUS:CANCELLED` | skip only |
| `RECURRENCE-ID` at the unchanged time (only the title edited) | no skip, no single block |
| `FREQ=DAILY` | seven weekly items |
| `FREQ=WEEKLY;INTERVAL=2` from 2027-01-11 | singles on 2027-01-11, 01-25…, none on 01-18, each with `series` |
| one-off `DTSTART:20270121T040000Z` | day `2027-01-20`, start 1200 |
| one-off 23:00–01:00 | end 1440 |
| all-day, or 24 h or longer | no item |
| attendee with `PARTSTAT=DECLINED` whose email equals `X-WR-CALNAME` | no item |
| UID `abc_R20270201T183000@google.com` | series `google:abc@google.com`, key keeps the full UID |
| "ML Accelerators lecture" | course `cs217`, kind `class` |
| "gym" | course `null`, kind `light` |
| a one-off from 2026-06-01 | no item (older than 35 days) |

- [ ] **Step 2:** Run it. Expected: the new assertions fail.
- [ ] **Step 3: Implement.** Convert every time with `zonedMs` / `homeParts` and the property's `TZID` (or UTC). Don't rely on ical.js's zones: it treats a `TZID` with no `VTIMEZONE` as floating. A repeat counts as weekly when it's `FREQ=WEEKLY` or `FREQ=DAILY` with interval 1 and no `BY…` part other than `BYDAY`. `until` is the day of the last occurrence. Expand other repeats from 35 days back to 400 days ahead.
- [ ] **Step 4:** Run `npm run test:unit`. Expected: all pass. Checkpoint.

---

### Task 4: Compare feeds with the planner

**Files:** Create `src/calendars/reconcile.js`, `tests/unit/calendars-reconcile.test.mjs`. Modify `package.json`.

**Interfaces:**
- Consumes: `readFeeds` items and results, `Src`, `Ops`, `sameName`, `homeParts`.
- Produces: `reconcile({ deadlines, blocks, hidden, results, items, courses, nowMs }) → { deadlines: Ops, blocks: Ops }`, always with all three arrays. It never changes its input. `itemId(key, type) → 'dc…' | 'bc…'`, letters and digits only.

Order of work, which the tests alone don't fix:
1. Collapse items that share a `src.key`.
2. Match a personal event to an assignment. The assignment takes over the personal event's planner item (its `src.key` becomes the assignment's).
3. Match items to planner items by key.
4. Drop hidden ones (`key` or `series`), and occurrences whose `originalDay` Val skipped on that series.
5. Update matches.
6. For new upcoming items: link to a typed item, else take a name, class and kind from the same series, else add. Google goes before Canvas, so an overlapping Canvas course event can be left out.
7. Handle vanished items.

- [ ] **Step 1: Write the failing tests.** Build items directly, and use a helper `apply(state, changes)` that mimics `applyCalendar` on plain arrays.

One test per row of the spec's section 3 table, plus these:

| Case | Expected |
|---|---|
| any scenario run twice (`apply`, then `reconcile` again) | second result has only empty arrays. **Assert this in every test** through the helper |
| run again the next day after a started weekly event vanished | no change to `until` |
| titles with emoji and commas, and one cut to 200 | second run has no changes |
| two devices from the same state | identical ids |
| two items sharing a key: linked + plain; crossed off + plain | linked kept; crossed off kept |
| two typed deadlines that both fit one item, or two items that fit one typed deadline | nothing linked; items added |
| typed weekly block, 10:35, same class, item at 10:30 | linked, start 630, label kept |
| typed study block for the same class on another day | untouched |
| past assignment not in the planner | not added |
| Google one-off 121 days ahead / 119 days ahead | not added / added |
| personal event crossed off, then the assignment appears | one item, assignment key, still done |
| personal event's key hidden, then the assignment appears | assignment added (never hide a real due date by association) |
| Canvas review session overlapping a same-class Google block | not added |
| event moves TU → WE after Val renamed it | WE block has Val's name |
| series split (`_R…`) after Val hid the series | not added |
| feed `ok` with `count: 0` while items exist; `ok: false`; `capped` | nothing removed |
| a feed id missing from `results`, another Google feed present and ok | its upcoming items removed |
| no Google feed in `results` at all | nothing removed |
| a scheduled to-do (`taskId` or `deadlineId`) that fits an event | never linked |

- [ ] **Step 2:** Run it. Expected: module not found.
- [ ] **Step 3: Implement.** `skip` becomes Val's own skips (current minus `src.skip`) plus the item's, sorted. Compare `undefined`, `null` and an empty `skip` as equal. Block `series` (the recurring tab's grouping) is `'sc' + hash(uid)` from the full UID, so split series with different times stay apart.
- [ ] **Step 4:** Run `npm run test:unit`. Expected: all pass. Checkpoint.

---

### Task 5: The Supabase function

**Files:** Create `supabase/functions/calendars/index.ts`, `tests/unit/calendars-function.test.mjs`. Modify `package.json`.

**Interfaces (produces):** `POST /functions/v1/calendars` → `200 { feeds: [...] }`, the shape Task 2 consumes. The file exports `createHandler({ env: (name) => string|undefined, fetch }) → (Request) => Promise<Response>`, and starts itself only when `globalThis.Deno?.serve` exists. It has no imports and no type annotations, so it pastes into the dashboard as one file and runs in Node's tests.

- [ ] **Step 1: Write the failing tests** with a fake `fetch`:
  - `OPTIONS` from `https://vjuricek101.github.io` → 204 with that origin allowed, and headers `authorization, x-client-info, apikey, content-type`. From `https://evil.example` → no allow-origin header.
  - No `Authorization` → 401. The auth server refuses the token → 401. A valid user who isn't `CALENDAR_OWNER_ID` → 403. `CALENDAR_OWNER_ID` unset → 403. In all four, no feed is fetched.
  - The auth check calls `${SUPABASE_URL}/auth/v1/user` with the caller's `Authorization` and `apikey`.
  - Two Google links and one Canvas link → three feeds, `source` set, `id` 8 hex characters and the same on every call.
  - A 500 → `error: 'http'`; a timeout → `'timeout'`; over 5 MB → `'too-big'`; HTML → `'not-a-calendar'`; an `http://` link → `'http'` without fetching. The other feeds still come back.
  - Secrets unset → `feeds: []`.
  - With every kind of failure, the response text and anything passed to `console.*` contain no part of a link.
  - Every response has `Cache-Control: no-store`.
- [ ] **Step 2:** Run it. Expected: module not found.
- [ ] **Step 3: Implement.** Feed `id` = first 8 hex characters of SHA-256 of the link. Fetch feeds in parallel with `AbortSignal.timeout(20000)`. Count bytes while reading, and stop at the limit. The file's header comment lists the three secret names and says the service-role key is never used.
- [ ] **Step 4:** Run `npm run test:unit`. Expected: all pass. Checkpoint.

---

### Task 6: Run the check

**Files:** Create `src/calendars/index.js`, `tests/unit/calendars-run.test.mjs`. Modify `src/sync/sync.js`, `package.json`.

**Interfaces (produces):**
- `createCalendars({ store, fetchFeeds, storage = localStorage, nowMs = Date.now, onChange }) → { maybeCheck(), check(), state(), reset() }`
- `state() → { at: ms|0, busy, problem: boolean, canvas: Line, google: Line }`, where `Line = { status: 'ok'|'error'|'unset', count }`. `count` = upcoming, not crossed-off planner items from that source; a weekly event counts once per series.
- `sync.state()` gains `calendars` (that object, or null). Saved under `hub.v1.calendars`.

- [ ] **Step 1: Write the failing tests** with a fake `fetchFeeds` and storage:
  - `maybeCheck()` fetches when never checked, not at 59 minutes, again at 60. `check()` always fetches.
  - Two calls at once → one fetch.
  - A deadline added and one crossed off while `fetchFeeds` is pending both survive.
  - `reset()` while `fetchFeeds` is pending → nothing applied, nothing saved.
  - `fetchFeeds` rejects → planner unchanged, both lines `'error'`, and the next `maybeCheck()` waits the hour.
  - One of two Google feeds failing → the google line is `'error'`.
  - No feed for a source → `'unset'`.
  - `problem` is false at 23 h of failing, true at 25 h, and false after a success. `'unset'` never sets it.
  - A second identical check emits no `deadlines`, `schedule` or `local-change` event.
- [ ] **Step 2:** Run it. Expected: module not found.
- [ ] **Step 3: Implement `index.js`.** Read the planner only after the feeds arrive, then run `readFeeds`, `reconcile` and `applyCalendar` with no `await` in between.
- [ ] **Step 4: Hook it into `sync.js`.** Load `../calendars/index.js` with a dynamic import once someone is signed in, so visitors never download ical.js. `fetchFeeds` calls `client.functions.invoke('calendars', { method: 'POST' })` and rejects if the user changed meanwhile. After a pass that ends `synced`, call `maybeCheck()`. `syncNow()` awaits `run()`, then `check()` if it synced. Call `reset()` on sign-out and account change. `onChange` notifies the sync listeners.
- [ ] **Step 5:** Run `npm run test:unit` and `npm run build`. Expected: both pass, and ical.js is in its own chunk that `dist/index.html` doesn't preload. Checkpoint.

---

### Task 7: What Val sees

**Files:** Modify `src/pages/planner.js`, `src/pages/planner-data.js`, `src/pages/planner.css`.

**Interfaces:** Consumes `block.src`, `block.until`, `restoreDeadline`, `sync.state().calendars`.

- [ ] **Step 1: End dates.** `occurs()` in `planner.js` honours `until` like `occursOn`. `series()` leaves out blocks whose `until` is before today.
- [ ] **Step 2: Fixed times.** Add `fixedBy(b) → 'google calendar' | 'canvas' | null` from the start of `b.src.key`, and `refuse(b)`, which shows and announces `set in ${fixedBy(b)}`. Refuse in `lift()` (end the drag, keep focus on the block), the arrow keys in `onKey`, `nextDay` and `toggleRepeat`. For these blocks hide the grip, → and ↻ tools, and set `aria-roledescription="block"`. Renaming, deleting and "this week / all weeks" stay as they are.
- [ ] **Step 3: Deadline undo.** Removing any deadline shows an 8-second "~~name~~ removed · undo" row at its place in the list, reusing `.pl-rep-gone` / `.pl-rep-undo` and the timing and focus behaviour of `removeSeries` / `undoGone`. Undo calls `restoreDeadline`.
- [ ] **Step 4: The calendars section** in the sync popover, between sync and course pages, when signed in and `st.calendars` exists:

```
calendars
canvas   12 deadlines
google   9 events
checked 4:10 pm
```

  Use "1 deadline" / "1 event" for one, "couldn't read it" for `error`, "not set up" for `unset`, "checking…" while busy, and no last line before the first check. When `problem` is true and sync itself is fine, the chip reads "calendar problem" with the `error` dot.

- [ ] **Step 5: Check in the browser** at port 5182, at 1440×900, 1024×768 and 375 wide. Nothing here signs in for real:
  1. Write an invented session to `localStorage['hub.v1.auth']` (invented id and email, expiry far ahead) and reload.
  2. Replace `window.fetch` in the page so calls to the Supabase host return an empty planner, echo writes back, and return invented feeds for `/functions/v1/calendars`.
  3. Press **sync now**.

  Confirm: deadlines and weekly blocks appear under the right classes; a refused drag and a refused arrow key both show the status line; rename, delete and undo work by mouse and keyboard; a second **sync now** changes nothing; a failing feed reads "couldn't read it"; no sideways scroll; no console errors.
- [ ] **Step 6:** Clear localStorage and sessionStorage on that origin and stop the server. Run `npm run lint`, `npm run test:unit` and `npm run build`. Checkpoint.

---

### Task 8: Docs, review and going live

**Files:** Create `docs/calendar-setup.md`. Modify `docs/sync-setup.md`, `docs/design/decisions.md` (round 32), `docs/production-plan.md`, `CLAUDE.md`, and the spec for the four changes listed above.

- [ ] **Step 1:** Write `docs/calendar-setup.md`: the spec's five setup steps with exact menu names from Supabase's, Canvas's and Google's docs, where to find the user id (Authentication → Users), leaving "Verify JWT" on, how to add or remove a Google calendar, and how to reset a leaked Google link. Link it from `sync-setup.md` and `CLAUDE.md`.
- [ ] **Step 2:** Run the `security-review` skill on the diff. Search the whole diff, untracked files included, for `feeds/calendars/user_`, `calendar.google.com/calendar/ical`, `sb_secret`, `service_role`, and any email address. Expected: only placeholders, or the comment saying the key is unused.
- [ ] **Step 3:** Preview the build on 4183 signed out: the planner works, and neither supabase-js nor ical.js is downloaded.
- [ ] **Step 4:** Show Val the result, and ask to commit. Never push without a separate yes.
- [ ] **Step 5: Val's setup,** in this order: backup, `schema.sql`, function, secrets. Only then ask about pushing to `production` and `main`.
- [ ] **Step 6: First live check, with Val.** Val presses **sync now** and confirms: each class matched (Physics 41 above all), a typed personal Canvas event arrived, weekly classes are at the right times, and one Google event edited with "this and following" kept its name. Record what the real feeds look like in general terms only, never their contents.
