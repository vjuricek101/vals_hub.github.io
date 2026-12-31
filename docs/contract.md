# val's hub — build contract (began as round 3 "One world" + round 4 "the moon pond is the landing pad")

Module interfaces, store shape, events and file ownership for the production app. It began as the round 3 prototype
contract ("does one continuous 3D world with the planner and course notes feel cohesive?"). Spec: `docs/design/decisions.md` (Round 3, Round 4) + `docs/design/brief.md`.

Run: `npm run dev` → open http://localhost:5173/ (Vite; `npm run build` writes `dist/`).
Deps: three 0.170.0, three-mesh-bvh 0.8.3, three-gpu-pathtracer 0.0.23 from npm, pinned exactly in `package.json`.

## File ownership (parallel desks — edit only your files)

| Owner | Files |
|---|---|
| producer | `docs/contract.md`, `src/store.js`, `src/tokens.css` (ask producer for changes; you may add fields locally behind `?.`) |
| world (motion-engineer + frontend-engineer) | `index.html`, `src/main.js`, `src/world.js`, `src/world.css`, `src/pages/hub.js`, `src/pond.js`, `src/landing.js` (+ any `src/world/*`: `outside.js`, `facade.js`) |
| planner (workspace-architect + frontend) | `src/pages/planner.js`, `src/pages/planner.css` |
| notes (workspace-architect + creative-director) | `src/pages/notes.js`, `src/pages/notes.css` |
| fitness (frontend-engineer) | `src/pages/fitness.js`, `src/pages/fitness.css`, `src/pages/fitness-log.js`, `src/fitness.js`, `src/cloth.js`, `src/world/quilt.js` |
| ice (motion-engineer) | `src/ice.js`, `ice-concepts.html` |

## Interfaces

### Store — `src/store.js`
```js
import { store } from './store.js';
store.state            // { today, tasks[], archive[], deadlines[], blocks[], schedule[], courses[], notes[], formulas{}, pad{lines[]}, scratch{notes[],openId}, links{items[]}, workouts[], nav{station,sub,course}, focus }
store.on(evt, fn)      // returns unsubscribe. Events: 'change' (any), 'tasks', 'task:done' (task), 'nav' ({station,sub,course,from}), 'focus' (focus|null), 'schedule' (today's blocks, once per committed block change), 'pad' (pad), 'scratch' (scratch), 'links' (links), 'archive' (round 22: the archive changed), 'workouts' (workouts)
store.emit(evt, payload)
store.now()            // THE shared clock: real time, pinned to the sample day (state.today) if the real date is > 2 days away
store.dayKey(date)     // 'YYYY-MM-DD' (local) — the format of block.day
store.actions.*        // addTask(text,{x,y,color}) toggleTask(id) editTask(id,text) moveTask(id,x,y) removeTask(id)
                       // setTaskColor(id,color) setNav(station, sub, { course }?) startFocus(minutes,label) stopFocus()
                       // moveBlock(id, { day?, start?, end? }) resizeBlock(id, end)   (planner desk, round 5)
                       // addBlock(fields) updateBlock(id, patch) removeBlock(id) applyTaskOps({ add, update, remove })
                       // setPad(lines) scratchSave(note) scratchNew() scratchOpen(id) scratchPurge(id) addLinks(course, links) updateLink(id, patch) removeLink(id) restoreLink(link, i) resetPlanner()
                       // logWorkout({ day, kind, how, lines?, id? }) changeWorkout(id, { how?, lines? }) removeWorkout(id) restoreWorkout(workout)
```
- `toggleTask` emits `'task:done'` only the **first** time a task is completed (`task.doneOnce`); un-check → re-check doesn't.
- `setNav(station, sub, { course })`: `course` = the class in view (notes reports its open course on render/tab switch;
  the planner reports the current/next schedule block's course on `#planner/schedule`, `null` on other subs). Omit
  `course` to keep it within the same station; a station change clears it. No event when nothing changed.
- Hub, planner and ice read time only through `store.now()` (ice re-syncs on `visibilitychange` and every minute).
- **Schedule blocks (round 5).** `state.blocks` is the whole plan: `{ id, day:'YYYY-MM-DD', start, end, label, kind, course? }`
  (minutes from midnight; kind deep|class|light|rest|review); sample data covers the sample day + 6 days.
  `state.schedule` is a **getter** for today's slice (`day === dayKey(now())`), so hub + ice keep reading "today's blocks"
  exactly as before and follow the clock past midnight. Treat it as read-only — write through the actions.
- `moveBlock(id, { day, start, end })`: omitted `end` keeps the duration, omitted `day` keeps the day; clamps to the
  day and ≥ 15 min. `resizeBlock(id, end)` = `moveBlock(id, { end })`. Both emit `'schedule'` once per call; the planner
  calls them only on drop / key press (never per pointer move). Blocks may overlap (shown side by side).
- **Blocks, more kinds (round 5b).** `kind` also `blocked` (time held off: neutral hatch, optional `label`, e.g. "gym")
  and `task` (a scheduled to-do: `taskId` → a post-it, or `deadlineId` → a hard deadline; label/colour/done follow the
  linked item). Optional `repeat: 'weekly'` = that weekday every week from `day` on — `state.schedule` includes those;
  optional `skip: [dayKey…]` = weeks left out of the series (one copy deleted). `moveBlock` with a new `day` shifts `skip` by the same days.
  Optional `done` on non-task blocks. `addBlock(fields)` (keeps `fields.id` if free — undo), `updateBlock(id, patch)`,
  `removeBlock(id)` → the removed block. All emit `'schedule'` once.
  Round 31: optional `series` (string) ties the weekly blocks added together on the calendar's "recurring" tab (one
  per weekday); the tab lists weekly blocks grouped by `series` (else by name + time) and removes a series at once.
  A block with `course` and no taskId/deadlineId wears that class's tint. A `deadlineId` block reads as done once its
  deadline is crossed off (one way: checking the block doesn't cross off the deadline).
- **Tasks, more fields (round 5b).** Optional `line` (the notes-pad line that made it; board-made notes have none),
  `course`, `due` (label: 'today' | 'tomorrow' | 'Fri' | 'Jan 8' …), `dueAt` (ISO), `priority` (bool), `est` (minutes).
  Round 19: optional `board: 'life'` puts a task on the Today pegboard instead of the cork (pad lines under a `life` heading get it).
  Round 20: optional `prio: 'high'|'med'|'low'|null`. When `prio` is absent, the older `priority: true` reads as high. Rank: high, med, unmarked, low.
  Round 23: a pad line's trailing ` - high|med|low|none` tag sets `prio` (pad `sig` slot 3 holds the tag; older sigs hold true/false).
  Round 22: archived tasks live in `state.archive[]` (not `state.tasks`) with `archived` (ms timestamp) and `padText`
  (the pad line's text, restored on unarchive). They persist and sync inside the `tasks` slice; load splits them by
  `archived`. `archiveTask(id, padText)` / `unarchiveTask(id, patch?)` move one task across and emit `'tasks'` then `'archive'`.
  `applyTaskOps({ add, update:[{id,patch}], remove:[ids] })` = one batched change → ONE `'tasks'` event, then
  `'task:done'` for each first completion made by an update (adds never fire it). Returns the added tasks.
- **Notes pad (round 5b).** `state.pad.lines[] = { id, kind:'title'|'text'|'bullet'|'check', text, done, indent, task, sig, off }`
  — the Today pad, one entry per line; `task` links a line to the post-it it made (`sig`/`off` are sync bookkeeping).
  `setPad(lines)` replaces it and emits `'pad'` (the planner calls it debounced while typing).
- **Folders (round 43).** A folder is an entry in `scratch.notes`: `{ id, folder: true, name, html: '', in }`; a note's `in` is its folder's id or
  null. Anything listing notes must skip `folder` entries. `scratchNew(into)`, `scratchFolder(name, into)`, `scratchMove([{ id, in }])` (a move
  keeps the note's date). Tree rules are in `src/folders.js`: a missing or looping parent counts as the top level. Which folders are open:
  `hub.v1.folders`, this device only. Delete a folder with `scratchDropFolder(id)`: the entry stays with a `deleted` stamp. A folder that is
  missing without one was dropped by a copy of the site from before folders, and is put back (`lostFolders`), here and in the account.
- **Screenshots (round 48).** A workout may hold `shots: id[]` (12 at most, absent when none). Pictures: `src/shots.js` (rules, tested) and `src/shots-live.js` (IndexedDB `hub.v1.shots` + bucket `course-pages`, `<uid>/workouts/<id>.jpg`). `flushShots()` sends what's waiting and deletes what was removed 10 s ago; it runs after each sync.
- **Planned or not (round 43).** `src/plan.js`: only blocks today or later (or weekly) count as planned; an earlier undone one is `missed`.
- **Scratchpad (round 5b).** `state.scratch = { notes:[{ id, html, pinned, created, updated, deleted:null|ms }], openId }`.
  Not planner data — nothing reads it but the planner's scratchpad. `scratchSave(note)` upserts, `scratchNew()` → a blank
  note (its bullets are `sp-li` classes on lines: `src/pages/scratch-lists.js`), `scratchOpen(id)`, `scratchPurge(id)` (hard delete; "Recently Deleted" is `deleted` set). All emit `'scratch'`.
  Export: the planner handle's `exportScratch()` → `[{ id, title, text }]` (plain text, `- [ ]`/`- [x]` checklists).
- **Calendar sync (round 32).** Items that came from Canvas or Google carry `src = { key, feed, title, course, kind, series?,
  skip?, linked?, also? }`: where the item came from and what its calendar last said (`also` = the personal Canvas event
  it replaced). A current value that differs from `src` is
  Val's own. `linked` = Val had typed it before the calendar did. The calendar decides when it happens. Weekly blocks may
  have `until: 'YYYY-MM-DD'`, the last day they can appear (`occursOn(block, day)` in `src/occurs.js` is the one rule for
  which days a block falls on). `state.calendars = { hidden: { [key | series]: ms } }` is a
  slice (event `calendars`, merged as a union) of what Val deleted: `removeDeadline` / `removeBlock` add to it, `addBlock`
  / `restoreDeadline(d)` take it back out. `applyCalendar({ deadlines, blocks })`, each `{ add, update: [{ id, patch }],
  remove: [ids] }`, applies a check's changes with at most one `deadlines` and one `schedule` event, and hides nothing.
- **Useful links.** `state.links = { items: [{ id, course, href, title, note, created }] }`, newest first: the "links"
  file in each class folder (`src/pages/notes-links.js`). The + box's pasted text is read by `src/links-format.js` (pure,
  unit-tested). Only http(s) hrefs survive `cleanLink`. An empty title means "name it from the address". A planner slice:
  saved, exported and synced like the others (merged by id). Every action emits `'links'`. The short-lived notepad shape
  `{ text }` migrates on load, each link filed under the class its heading named.
- **Fitness (round 44).** `state.workouts = [{ id, day:'YYYY-MM-DD', kind, how:'easy'|'medium'|'hard', lines, created }]`.
  `kind` is skate, cardio, back, chest, glutes or quads. A lift line is `{ name, lb, sets, reps }`, a cardio line
  `{ name, min }`, a skate line `{ min }` (cardio and skate have at most one). A planner slice: saved, exported and synced like
  the others (merged by id), and never a schedule block. Each action returns the workout, or null when there was nothing usable,
  and emits `'workouts'`. The rules (cleaning, "last time", totals, what each quilt patch shows) are in `src/fitness.js` (pure, unit-tested).
  The log card's steps are `createFitnessLog({ store })` in `src/pages/fitness-log.js` (no page code, unit-tested). `src/cloth.js` paints the cloth:
  `createQuilt({ patch, bump, onPaint })` → `{ canvas, bump, size, show(model), dispose }`, `paintPatch(sewn, px)` for one patch.
- **Course pages online.** `src/sync/course-pages.js`: `uploadCourses(sync, ids, onProgress)` (dev only; reads the
  dev server's `/content/<c>/files.json`) mirrors `content/<c>/` to the private bucket `course-pages` under
  `<uid>/<c>/`. `openCoursePage(sync, id)` → `{ state: 'ok', url }` (a same-origin blob: URL whose clip src/poster
  values are swapped for 6 h signed links) or `'missing' | 'signed-out' | 'error'`. `notes.js` uses it online only;
  dev keeps serving `/content/` directly.
- **Persistence (round 5b).** `tasks`, `blocks`, `pad` and `scratch` save to `localStorage['valhub.planner.v1']`
  (debounced 300 ms after `'tasks'`/`'schedule'`/`'pad'`/`'scratch'`, flushed on `pagehide`) and load on start.
  `?fresh` in the URL, or `actions.resetPlanner()` + reload, starts from the sample again. Everything else stays in memory.

### Page module — `src/pages/<id>.js`
```js
export default {
  id: 'planner',                       // 'hub' | 'planner' | 'notes'
  subs: ['today', 'calendar', 'schedule'],
  label: 'Planner', subLabels: { today: 'To-dos', ... },
  mount(el, ctx) {                     // ctx = { store, sub, go(station, sub), reducedMotion, light }
    // render into el (a full-size, position:relative container the world places over the 3D view)
    return { update(sub) {}, unmount() {} };   // update = switch sub-page without remount
    // optional: arrow(dir) → true claims ← / →; shown() runs when a parked page comes back (round 44)
  }
};
```
- Pages own their content's look; the world owns the 3D scene, the camera, the nav chrome and the transitions.
- Pages are **panels in the room**: leave the 3D scene visible around them (don't paint a full opaque background),
  keep content readable (AA contrast), and use the light convention in `tokens.css` (`--shadow-*`, light from upper-left).
- `#notes/formulas` and note bodies are **light mode paper** (`--paper-*` tokens), table-style formula sheets
  (Formula / Rule | Intuition | Application | Example / Check), "therefore" on its own indented ↳ line.
- (Prototype era: each page had a standalone `dev/<id>.html` harness. Those are gone; Playwright tests arrive in workstream 7.)

### Routes (round 4)
`#pond` is the landing pad and the default: `''`, `#`, unknown hashes and the old `#outside` all resolve to `#pond`
(`replaceState`, no extra history). Room stations: `#hub`, `#planner/<sub>`, `#notes/<sub>`, `#fitness`. Deep links, back/forward
work in both directions. Esc in the room → `#hub`; Esc on the pond does nothing. Nav chrome: Planner · Notes · Fitness
+ the "val's hub" wordmark (→ `#hub`). Transition style: `?enter=reflect` (default since round 4b) | `?enter=rise`, also switchable
from the pond's "little settings" popover (written back with `replaceState`). Under reduced motion both are short crossfades.

### Pond — `src/pond.js` (the R2-A moon pond as a module)
```js
export const DOORS                       // [{ id, label, href, kind, … }], in Tab order; landing.js builds its tags from it
export function createPond({ canvas, store, ice, reducedMotion, mode = 'landing', texLong = 1024 }) -> {
  canvas, dirty, visible, fullRate,      // set by the world: visible = on screen; fullRate = hand-off fills the screen (no 15 Hz cap)
  mode,                                  // 'landing' = full-screen DOM canvas, DPR ≤ 2; 'texture' = fixed size, ≤ 15 Hz, tags drawn on canvas
  step(dt),                              // driven by world.tick — NEVER owns a rAF
  pointer({ x, y, type }),               // CSS px; moves ripple, sprites wake/gather; type 'tap' drops a star (skids on ice), returns 'star'
  resize(w, h), setMode(m, { long }),    // long = texture long-side px (1536 during the hand-off, 1024 otherwise)
  reflectRect,                           // CSS-px rect of the lit room window's reflection in the water (Reflect door)
  doors, rink, tall, size, scale,        // layout read by landing.js / world (tall = W ≤ 700 or portrait)
  setIce(ice), setAvoid(rect), setHot(i, on), wake(i), dropStar(), splash(x, y, s), isIce(x, y),
  stats: { frames, ms }, dispose()
}
```
- No mouse-drawn trails. The frozen shelf is clipped from `ice.canvas` (composited each step it's dirty) and the
  skater is a small top-down sprite at `ice.pen` — the ONLY skater (the 3D figure is gone).
- Reduced motion: one composed still, redrawn only on resize / ice change.

### Landing — `src/landing.js`
```js
export function createLanding({ host, pond, world, store, reducedMotion, getEnter, setEnter, iceCtx }) -> {
  el, heading, shown,
  enter(station, { mode, origin }) -> Promise<boolean>,   // pond → room; false if superseded
  leave({ mode }) -> Promise<boolean>,                    // room → pond
  showInstant(), hideInstant(), takeOrigin()
}
```
DOM over the pond canvas: "heyy val ✧" + one glance line (next deadline countdown · open sticky notes), three
luggage-tag doors (real `<a href>`: come inside → `#hub`, planner → `#planner/today`, notes → `#notes/classes`; Tab
focus wakes the floater), and "little settings" (the rise/reflect toggle; the ice-meaning picker was retired in workstream 1).
`main.js` mounts the destination page invisibly (`inert`, opacity 0) BEFORE `enter()` so its mount cost lands
while the pond still covers the screen; the panel is revealed when `enter()` resolves.

### World — `src/world.js`
```js
export function createWorld(host, { store, ice, pond }) -> {
  go(station, { instant }),            // 'pond' | 'hub' | 'planner' | 'notes'; 'pond' = camera straight above the 3D pond
                                       // (pond plane has the viewport's aspect so the top-down frame IS the landing canvas)
  rectFor(station) -> DOMRect,         // station anchor rect for panel morphs ('pond' = full screen)
  tick: (fn) => unsubscribe,           // the ONE rAF loop; pond.step and ice.step are driven from here
  setPond(pond), setPondSize(w, h),    // pond canvas → 3D pond texture; resize re-aspects the pond + rim + lamps
  syncPond(),                          // force-upload the current pond frame (hand-off)
  setCovered(bool), covered,           // true while the landing DOM is opaque: world skips rendering (but warms shaders)
  hand,                                // 0..1 hand-off factor (1 = top-down over the pond: bloom/vignette/snow/parallax off)
  setIce(),                            // no-op (kept for compatibility; the ice is composited by the pond)
  quality,                             // { tier: 'high' | 'low', pr }: src/world/quality.js (debug, tests)
  lost,                                // true while the GPU context is lost (the still shows: .world.is-lost)
  dispose()
}
```
- Without WebGL (or `?webgl=0`) main.js uses `createStillWorld(host)` from `src/world/still.js`: the same API, the room's
  still picture (`public/room-still*.jpg`) instead of the 3D, its own loop for the pond and ice. `quality.tier` is 'none'.
- Round 14 look: `src/world/glow.js` (fairy-light wash: one instanced, additive mesh of soft pools on the wall/ceiling behind each bulb) and `src/world/contact.js` (contact shadows baked once at start-up into DataTextures on the floor and the desk; `planes` lays one bake on several surfaces, e.g. the floor at 2 mm and the rug above its pile). Both are excluded from the path tracer. The low tier skips the ceiling pools.
- Pacing (round 40, `src/world/pace.js`): `createPace(frame, { linger, hears })` owns the loop's rAF. `next(now, gap)` asks for the
  next frame (`EVERY` in camera moves, `SMOOTH` 60 for the pointer and one-off effects, `IDLE` 30), `soon()` draws once, `wake(ms)`
  keeps it awake, `flow(dt)` eases the speed of time to 0 before it sleeps. `world.invalidate()` draws one frame even when asleep:
  call it after changing a texture. `world.asleep` and `world.stats.frames` are for checks. Ticks get a `dt` that slows with it.
- Quality tiers (round 13): `high` for desktops, `low` for phones, small tablets and software GPUs (`?q=low|high` forces
  one). A frame-time governor steps the pixel ratio down by 0.25 when rendered frames run under ~40 fps.
- Seamless hand-off (Rise): same pond canvas becomes the 3D pond's texture; its material undoes the tone map (Neutral since round 13) so
  the first 3D frame matches the DOM canvas pixel-for-pixel; the landing DOM crossfades out (420 ms) as the camera
  lifts, tilts toward the lit window in the house facade (`src/world/facade.js`) and glides inside (~2.2 s). Reverse descends.
- Reflect: tap the window's reflection (or a door) → splash + rings swallow the screen → the room surfaces. Reverse ripples back.

### Ice — `src/ice.js`
```js
export const MODES = [{ id, name, meaning, ties }]   // ids: 'clock','flourish','constellation','cursive','trail','spiral','hello','daywins'
export function createIce({ size = 1024, store, mode = 'daywins' }) -> {   // app default: day clock + wins (?ice=<id> overrides)
  canvas,                              // square 2D canvas in rink space; world uploads it as a CanvasTexture each frame it's dirty
  dirty,                               // boolean; set true when canvas changed
  pen: { x, y, angle, speed },         // skater position in rink space 0..1 — the pond draws its skater sprite here
  step(dt, now),                       // advance; NEVER owns its own rAF (except on ice-concepts.html)
  setMode(id), mode,
  dispose()
}
```
The skater is always drawing; the drawing persists across pages because there is one ice instance for the
whole session. Ice reacts to store events (`task:done`, `nav`, `focus`, `schedule`) per its mode.
The world echoes `task:done` in the room (window flares gold + fairy-light shimmer) so the planner sees the effect.
The pond composites `ice.canvas` into its ice floe (one faceted chunk floating on the full-screen pond, round 4b); the world re-uploads the pond texture only while the 3D pond is on
screen (≤ ~15 Hz). Round 4b: main.js picks the mode by location. On the pond it is `hello` ("hi" pre-carved in the frozen layer; the
skater draws a heart beside it, and re-entering the mode each time the pond opens draws a fresh one). In the room it is
`daywins`. `?ice=<id>` or a pick in "little settings" pins one mode everywhere.

## Shared rules
- One rAF loop (world.tick). DPR ≤ 2. Pause on `document.hidden`. `prefers-reduced-motion` → instant camera, no loops.
- Network: none needed to run. Google Fonts is optional and non-blocking. Planner sync (`src/sync/`) talks to Supabase only for a
  signed-in browser; everyone else never loads the client.
- Planner data starts empty. Slices `tasks`, `deadlines`, `blocks`, `pad`, `scratch` persist under `hub.v1.planner` with a
  per-slice `updated` time; edits emit `local-change` (sync listens). Deadlines: `addDeadline({ title, due, course, kind })`,
  `updateDeadline(id, patch)`, `setDeadlineDone(id, done = true)` (round 31: stamps `done` = ms the first time, `false`
  removes it), `removeDeadline(id)` (all emit `deadlines`). Crossed-off deadlines drop out of every "next / coming up"
  view (room card, spot text, wall calendar, ice, today chip, schedule tray) but stay on the calendar, struck through. Backup: `exportData()` / `importData(file)`.
  Sync writes through `persistence.applyRemote()`, never through actions, so remote changes don't echo back.
  Sync never compares device clocks: server versions (`updated_at`, checked against `base_at`) decide, and a
  conflict merges by id (`src/sync/merge.js`). Planner HTML (scratch notes) passes `sanitizeHtml()` on the way in and out.
- Keyboard: every page reachable via the nav; Esc → `#hub` (room only); visible focus.
- No sample content ships: the planner starts empty, and the prototype's sample ids are dropped when old data migrates.

## Round 4d–4g additions
- Landing doors (pond.js `DOORS`, same order as landing.js `DOOR_LIST`): calendar → `#planner/calendar`, planner →
  `#planner/today`, notes → `#notes/classes`, office → `#hub` (kind `jar`, `v: 1`). Space on the pond → `#hub`
  (ignored while a control has focus). The window reflection is no longer drawn; `reflectRect` is unused.
- No "little settings" popover. `?enter=rise|reflect` (default reflect) and `?ice=<mode>` remain for testing.
- `.chrome` is hidden while `:root[data-station="pond"]`. index.html sets that attribute before first paint.
- ice: `setBounds(fn)`, where `fn(u, v)` is the signed distance in rink units (> 0 inside). `makePath` keeps every
  point ≥ 0.03 inside. The pond calls it in `setIce`. `hello` idles through figures (lap · spin · cross · eight · spin).
- Debug handles: `window.__pond`, `window.__ice`.


## Round 5–6: the room (world.js + src/world/*)
- Layout: the desk, swivel armchair and rug sit on the window's centre line (x = -.25), which is also the hub camera's
  centre line. A narrow, tall bookcase is just left of the window and the wall calendar (.92 m wide) is just right of
  it, so both stay in the zoomed hub frame. Stations are in `STATIONS` (world.js). `fitW` (metres at the back wall)
  widens the FOV on narrow aspects so the frame keeps that width.
- Live paper (`src/world/paper.js`): the easel cork board and the notepad draw open `store.state.tasks`, and the wall
  calendar draws this month plus `store.state.deadlines`. They redraw on `store.on('tasks')`, on `change` with evt
  `deadlines`, and when the day rolls over. The fog window reads `"N task(s) ✧"`, or `"welcome <3"` when nothing is
  open (`fogLine()` in room.js, `fogGlass.setText()`).
- Room spots (`room.spots`: easel, notepad → `#planner/today`; calendar → `#planner/calendar`; quilt → `#fitness`; bookcase →
  `#notes/classes`; window → `#pond`). The canvas picks them by click. `<nav class="room-spots">` holds one
  `<a class="room-spot">` per spot, placed over the object and focusable only at `#hub`: that is the keyboard path.
  The aria-labels carry the live task count, the days with a workout, the month and the next deadline.
- The fitness quilt (`src/world/quilt.js`, round 44): this month's patches under the calendar. It repaints whole, .9 s after
  `workouts` changes and when the month rolls over, then calls `onPaint` for one frame, so it never keeps the room awake.
- `room.setStill(k)`: 1 = idle motion (tulle breeze, charms, flame flicker, armchair swivel sway), 0 = rest pose.
  Reduced motion → always 0.
- Outside (`src/world/outside.js`): the room is about 20 floors up. Exports `GROUND` (-62), `FACADE_Y0`, `GRID`,
  `PARK_R`, and `POND` (the pond's world position, far below in the park). The `outside` station, the pond rise/descend
  path (`WIN_IN`/`WIN_OUT` at x = -1.0, through the left pane) and `go('pond')` are all relative to `POND`.
- Path tracing (`src/world/rt.js`, three-gpu-pathtracer 0.0.23 + three-mesh-bvh 0.8.3 from npm; the BVH worker is
  bundled by Vite via `?worker`) is OPT-IN: `?rt=1`, and never under reduced motion (`rtWanted()`). After 0.5 s of
  rest it accumulates off-screen. It crossfades in only at ≥ 96 samples, and gives up (keeps the raster frame) if it
  can't get there within 4 s. `?rtdn=1` adds the library's denoiser. Debug: `world.rt.state`, `world.ptBlend`
  (`uDebug` 1 = traced only). Room objects can mark `userData.ptSkip` (left out of the trace) and `userData.ptProxy`
  (a stand-in traced in their place); materials can set `userData.ptNoAlpha`, `ptOpacity` and `ptEmissive`.
