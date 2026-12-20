# prototype/world — build contract (round 3, "One world")

PROTOTYPE — throwaway. Question: *Does one continuous 3D world with Val's planner + course notes feel cohesive,
cozy and magical, and which ice meaning is best?* Spec: `docs/design/decisions.md` (Round 3) + `docs/design/brief.md`.

Run: `npx serve prototype` → open `/world/` (ES modules + import map; file:// will NOT work).
Vendor: three r170 at `vendor/three` (import map: `three`, `three/addons/`). No CDN needed — works offline.

## File ownership (parallel desks — edit only your files)

| Owner | Files |
|---|---|
| producer | `CONTRACT.md`, `src/store.js`, `src/tokens.css` (ask producer for changes; you may add fields locally behind `?.`) |
| world (motion-engineer + frontend-engineer) | `index.html`, `src/main.js`, `src/world.js`, `src/world.css`, `src/pages/hub.js` (+ any `src/world/*`) |
| planner (workspace-architect + frontend) | `src/pages/planner.js`, `src/pages/planner.css`, `dev/planner.html` |
| notes (workspace-architect + creative-director) | `src/pages/notes.js`, `src/pages/notes.css`, `dev/notes.html` |
| ice (motion-engineer) | `src/ice.js`, `ice-concepts.html` |

## Interfaces

### Store — `src/store.js`
```js
import { store } from './store.js';
store.state            // { today, tasks[], deadlines[], schedule[], courses[], notes[], formulas{}, nav{station,sub,course}, focus }
store.on(evt, fn)      // returns unsubscribe. Events: 'change' (any), 'tasks', 'task:done' (task), 'nav' ({station,sub,course,from}), 'focus' (focus|null), 'schedule' (blocks, after a resize)
store.emit(evt, payload)
store.now()            // THE shared clock: real time, pinned to the sample day (state.today) if the real date is > 2 days away
store.actions.*        // addTask(text,{x,y,color}) toggleTask(id) editTask(id,text) moveTask(id,x,y) removeTask(id)
                       // setTaskColor(id,color) setNav(station, sub, { course }?) startFocus(minutes,label) stopFocus()
```
- `toggleTask` emits `'task:done'` only the **first** time a task is completed (`task.doneOnce`); un-check → re-check doesn't.
- `setNav(station, sub, { course })`: `course` = the class in view (notes reports its open course on render/tab switch;
  the planner reports the current/next schedule block's course on `#planner/schedule`, `null` on other subs). Omit
  `course` to keep it within the same station; a station change clears it. No event when nothing changed.
- Hub, planner and ice read time only through `store.now()` (ice re-syncs on `visibilitychange` and every minute).
In-memory only (no persistence in the prototype).

### Page module — `src/pages/<id>.js`
```js
export default {
  id: 'planner',                       // 'hub' | 'planner' | 'notes'
  subs: ['today', 'calendar', 'schedule'],
  label: 'Planner', subLabels: { today: 'Today', ... },
  mount(el, ctx) {                     // ctx = { store, sub, go(station, sub), reducedMotion, light }
    // render into el (a full-size, position:relative container the world places over the 3D view)
    return { update(sub) {}, unmount() {} };   // update = switch sub-page without remount
  }
};
```
- Pages own their content's look; the world owns the 3D scene, the camera, the nav chrome and the transitions.
- Pages are **panels in the room**: leave the 3D scene visible around them (don't paint a full opaque background),
  keep content readable (AA contrast), and use the light convention in `tokens.css` (`--shadow-*`, light from upper-left).
- `#notes/formulas` and note bodies are **light mode paper** (`--paper-*` tokens), table-style formula sheets
  (Formula / Rule | Intuition | Application | Example / Check), "therefore" on its own indented ↳ line.
- Each page builder makes `dev/<id>.html` that mounts the module standalone on a still backdrop for testing.

### World — `src/world.js`
```js
export function createWorld(host, { store, ice }) -> {
  go(station, { instant }),            // 'hub' | 'planner' | 'notes' | 'outside'; eases camera
  rectFor(station) -> DOMRect,         // screen rect of the station's anchor object (desk top, shelf, window) for panel morphs
  tick: (fn) => unsubscribe,           // the ONE rAF loop; others register (ice.step is driven from here)
  dispose()
}
```

### Ice — `src/ice.js`
```js
export const MODES = [{ id, name, meaning, ties }]   // ids: 'clock','flourish','constellation','cursive','trail','spiral'
export function createIce({ size = 1024, store, mode = 'daywins' }) -> {   // app default: day clock + wins (?ice=<id> overrides)
  canvas,                              // square 2D canvas in rink space; world uploads it as a CanvasTexture each frame it's dirty
  dirty,                               // boolean; set true when canvas changed
  pen: { x, y, angle, speed },         // skater position in rink space 0..1 — world places a 3D skater figure here
  step(dt, now),                       // advance; NEVER owns its own rAF (except on ice-concepts.html)
  setMode(id), mode,
  dispose()
}
```
The skater is always drawing; the drawing persists across pages because there is one ice instance for the
whole session. Ice reacts to store events (`task:done`, `nav`, `focus`, `schedule`) per its mode.
The world echoes `task:done` in the room (window flares gold + fairy-light shimmer) so the planner sees the effect,
and only re-uploads the ice texture while the pond is actually on screen (≤ ~15 Hz).

## Shared rules
- One rAF loop (world.tick). DPR ≤ 2. Pause on `document.hidden`. `prefers-reduced-motion` → instant camera, no loops.
- No network: no CDN, no Google Fonts fetch required (fonts: use `local()` fallbacks in tokens; Google Fonts link optional and non-blocking).
- Keyboard: every page reachable via the nav; Esc → `#hub`; visible focus.
- All sample content is marked "sample" once per page.
