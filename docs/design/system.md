# Design system: how val's hub is built

The working reference for changing the site. `brief.md` says what it should feel like; `decisions.md` says why
each round went the way it did; this file says **which value, component and pattern to reach for**, and how to
check a change. Keep it current: when a round adds a token, component or pattern, add a line here too.

`npm run lint` checks most of what this file asks for (see [Checks](#checks)).

---

## 1. Tokens (`src/tokens.css`)

Every colour, duration and easing lives here. Stylesheets reference them with `var()`; transparency is
`color-mix(in srgb, var(--x) N%, transparent)`, never a new rgba.

| Family | Tokens | Use for |
|---|---|---|
| Night | `--night-0` … `--night-2`, `--night-glass/-veil/-head`, `--dusk`, `--dusk-glow` | The room, nav chrome, dark panels |
| Light | `--lantern` (focus, gold), `--ember`, `--starlight` (light text on dark), `--cream`, `--frost`, `--frost-dim`, `--moon` | Accents and glow. Gold is the house accent |
| Paper | `--paper`, `--paper-*`, `--sepia`, `--sepia-deep`, `--umber` (the planner's `--ink`) | Light study surfaces (planner pages, notes). Study pages are light mode |
| Note pastels | `--note-{butter,rose,sage,sky,lilac,blush,peach}` + `--tint-{same}` | Sticky notes and category colour. `--note-*` is the fill, `--tint-*` the readable ink on it |
| Desk | `--walnut-*`, `--brass*`, `--felt`, `--felt-dark` (round 22: the drawer trays' sage lining) | The Today desk, pegboard frame and the archive drawers |
| Quilt | `--quilt-linen`, `--quilt-linen-2`, `--quilt-bind`, `--quilt-thread` (round 44) | The fitness quilt: empty days, days outside the month, the binding, the stitches. Its fabrics are cut from the note pastels |
| Folders | `--folder-*`, `--glass-{lilac,smoke,mint}-*` | Class folders on the notes shelf |
| Shadow | `--shadow-1/2/3`, `--edge-light` | Lift: 1 = resting chip, 2 = card/panel, 3 = lifted/dragged. `--edge-light` is the lit top-left rim |
| Type | `--font-display` (Fraunces), `--font-ui` (Manrope), `--font-hand` (Caveat), `--font-mono` | Display for titles, UI for everything else, hand for notes and the jar |
| Easing | `--ease` (colour, opacity), `--ease-out` (moving into place), `--ease-camera` (big moves), `--spring` (playful arrivals; plain ease under reduced motion) | Every transition/animation |
| Duration | `--dur-fast` .15s (hover, focus) · `--dur-base` .25s (state change) · `--dur-slow` .45s (panels) · `--dur-gentle` .65s (springy fans) · `--dur-scene` 1s (scene fades) · `--dur-beat` .05s (head start before a fade) · `--dur-stagger` 40ms (per item in a fan) | Every transition/animation. `0s` and `linear` are allowed as-is |

**Page-local custom properties** are fine and common: a component sets a short property and its children read it.
The main ones: `--t`/`--ti` (tint fill/ink, set by `[data-tint]`), `--c` (note colour), `--i` (item index for
staggers), `--p` (position 0–1 on the day grid), `--grow-h`/`--gw`/`--gh` (panel growth), `--sp-*` (scratchpad),
`--nt-*` (notes). Define them on the component, not on `:root`.

### The 3D scene's copies

Canvas and WebGL can't read CSS variables, so the scene keeps copies. `lint:tokens` keeps the first two in step:

- `src/world/paper.js`: `TOK` (13 colours) and `NOTE` (note fills) must equal tokens.css.
- `src/ice.js`: `SHAPE_FOR` gives each note colour a shape carved in the ice.
- Material colours in `room.js`, `pond.js`, `facade.js`, `outside.js`, `textures.js` are lighting, not UI, and are
  tuned by eye. They are out of scope for the checks.

### Scales that aren't tokens yet

These are written as literals today. Until they become tokens, pick from the values already in use so the
spread doesn't grow:

| Scale | Use these | Avoid adding |
|---|---|---|
| Font size | 11px (tiny meta) · 12.5px (labels) · 13px (body small) · 14px (body) · 15px (emphasis) · 17px · 20px · 22px · 28px · `clamp()` for titles | New half-pixel sizes |
| Weight | 400 body · 600 labels · 700 buttons/titles · 800 counts | 300, 500, 650 (a few exist) |
| Radius | 999px pills and segmented controls · 50% dots and round buttons · 6px small fields · 10px cards · 14px panels | Other in-between values |
| Space | Multiples of 2px; controls are at least 36px tall (44px touch target via `::before` pad) | |

---

## 2. Components

Planner classes are `pl-*` with single-dash modifiers (`.pl-btn-gold`) and `is-*` state classes. Notes classes
are BEM (`.nt-cp__btn--go`). Keep each page's own convention when adding to it.

| Component | Where | Variants | States | Notes |
|---|---|---|---|---|
| Button `.pl-btn` | planner.css ~97 | `-gold` (main action), `-ghost` (square icon), `-ink` (on paper, ~437) | hover, active nudge, focus ring, `[disabled]` only in the data dialog | One gold button per view |
| Segmented `.pl-seg` / `.nt-switch` | planner.css ~433, notes.css ~208 | — | `aria-pressed="true"` fills with paper/gold | Pill, 3px inner pad, buttons ≥36px |
| Chips `.pl-chip-link`, `.pl-chip-task`, `.nt-chip` | planner.css ~113, ~871 | tinted by `[data-tint]` | hover lift, `.is-lifted` while dragged | `.pl-chip-dot` shows the tint |
| Sticky note `.pl-note` | planner.css ~154 | `[data-color]` from the note pastels | dragging (z 50), editing (z 40), crumpling (z 60) | Butter is the default fill. ✓ and × always show, and work while editing |
| Event card `.pl-ev` | planner.css, above `.pl-pick` | `is-sheet` on phones | `[data-tint]` colours its top edge | A `popover`, placed beside the event by `placeCard` |
| Find bar `.sp-find` | planner.css, above `.sp-paper` | scratchpad only | `hidden` when nothing is searched; count is `role=status` | Matches are `::highlight(sp-find)`, the current one `::highlight(sp-find-on)` (ember, underlined); 44px buttons on touch |
| Bullet line `.sp-li` | planner.css, after `.sp-ed.is-trash` | scratchpad only | depth `.sp-li-b` … `.sp-li-f` (`--depth` 1–5) | The mark hangs in the indent, so wrapped lines stay under the words; ● ○ ■ repeat |
| Swatch `.pl-swatch` | planner.css ~268 | one per note colour | `aria-pressed` | |
| Day grid `.pl-tg-*` | planner.css | — | `.pl-tg-flip.is-armed/.is-turning` day-turn edges | Blocks placed by `--p` |
| Toast / status / undo `.pl-toast`, `.pl-tb` | planner.css | — | | Status text replaces instructions (no instructional copy) |
| Panel `.panel`, bottom corners `.panel-size` | world.css | per station | `.is-in`, `.is-out`, `panel-over` on `<html>` | Corners hidden on phone |
| Folder `.nt-folder` | notes.css | glass colour per class | open/closed, back button | |
| Desk button `.nt-deskbtn`, pager `.nt-pager__btn` | notes.css ~251 | — | `[hidden]` | |
| Folder row `.sp-fold` | planner.css, before `.sp-none` | scratchpad only | `.is-here` (new notes go here), `.is-naming`, `.is-drop`; button has `aria-expanded`; `--d` = depth, drawn up to 6 | + and ⋯ always in view, 44px on touch |
| Note foot `.sp-foot` | planner.css, before `.sp-none` | one row; a phone gets 7 columns | hidden in Recently Deleted | Lists, then `.sp-mark` characters. Never scrolls away |
| Small menu `.sp-menu` | planner.css | scratchpad only | popover, `role=menu`, arrow keys | “move to”, a folder's ⋯ |
| Past day `.pl-tg.is-over` | planner.css, after `.pl-tb-rep` | schedule only | blocks `.is-missed` (lantern edge, “→ today”) | No handles; tray says “not done” |
| Desk drawer `.pl-drawer` | planner.css (round 22) | `[data-kind]` school or life | `.is-open`, `.is-empty`, tray `.is-closing`; front has `aria-expanded` | Tray `.pl-drawer-tray` (z 9) rises over the desk; cards `.pl-drawer-item` rove with arrows, Enter/U unarchives |
| Full-screen dialog `dialog.pl-full` | planner.css | — | sets `--grow-h: 0px` | Native `<dialog>`, Escape closes |
| Cross-off check `.pl-dl-check`, `.due-done` | planner.css, world.css (round 31) | calendar list, room card | `aria-pressed="true"` = done (ink fill, cream ✓); done rows `.is-done` faded + struck under "done" | Same check on the room card, with an 8 s "crossed off · undo" line. Done marks elsewhere: `.pl-stamp.is-done`, `.pl-tg-chip.is-done`, `.pl-tg-dl.is-done` |
| Card tabs `.pl-dl-tabs` / `.pl-dl-tab` | planner.css (round 31) | hard deadlines, recurring | `aria-selected` tab reads as the card title (21px, amber underline) | `role=tablist`; ← → Home End move and show; one Tab stop |
| Recurring row `.pl-rep-row` + `.pl-rep-x` | planner.css (round 31) | bar from the block kind or class tint | removed → `.pl-rep-gone` line with undo (8 s) | Weekday toggles `.pl-rep-day` (`aria-pressed`) in the form |
| All to-dos `.pl-all` | planner.css, last section; order in `src/todos.js` | to-dos tab only | rows `.is-done`, `.is-away` (archived), `.is-picking`; folds follow `aria-expanded` | Same actions as the desk; one tab stop per list |
| Quilt `.ft-quilt` | fitness.css, `src/cloth.js` (round 44) | page and room share the painter | today ring `--lantern`, open day ring `--ember`; a new patch is sewn in over `--dur-gentle` | A canvas picture under one real button a day; one tab stop, arrows move by day |
| Log card `.ft-card` | fitness.css (round 44) | steps: kind, how, day, edit (`fitness-log.js`) | `.ft-seg` as `.pl-seg`; undo line `.ft-undo` | One `.ft-gold` a view; the heading takes focus at each step |

**The quilt's fabrics and blocks** (`KINDS` in `src/fitness.js`): skate = sky snowflakes, cardio = butter gingham, back/bi = lilac
stripes, chest/shoulder/tri = blush flowers, glutes/hamstrings = peach dots, quads = sage leaves. Easy = plain square with crossed
quilting, medium = diamond in a square, hard = sawtooth star.

Disabled states are rare on purpose: the site hides an unavailable control with `visibility: hidden` so the
layout doesn't move, rather than greying it out.

---

## 3. Patterns

- **Keyboard first.** Every effect has a key path. Global keys live in `src/main.js`: Escape → `#hub` unless a
  handler called `preventDefault()`; ← / → move between tabs from anywhere (round 23), except in text, native controls, radio groups and anything whose handler claimed the key with `preventDefault()` (`ARROW_SKIP`); on the hub, P → planner
  N → notes and F → fitness (also announced with `aria-keyshortcuts`); in a class folder E expands the course page and N opens it in a
  new tab; on the calendar M → month, W → week (round 25); E expands any planner page to full screen, and Enter expands
  on the planner and in a class folder when focus is on the page itself, not a control (round 26). Page keys stop at editable targets and open dialogs.
- **Trackpad swipes.** A two-finger sideways swipe on the schedule (a day) and the calendar (a week or a month) flips
  exactly one page, like Google Calendar (round 29, `onSwipe` in planner.js). The rest of that gesture's momentum is
  ignored; a push the other way, or a fresh push once the momentum has faded, counts as a new swipe.
- **Focus.** `:focus-visible` is a 2px `--lantern` ring, offset 3px (world.css top). On light paper use
  `--amber-focus` (planner) or `--nt-accent-ink` (notes). When a component removes the outline it must show a
  box-shadow ring instead. Moving between views hands focus to the new view's title.
- **Stable layout.** State changes never shift layout: reserve the space and toggle `visibility`, not `display`
  (`.is-here` and friends).
- **Touch targets.** Small visible controls get an invisible 44px pad with a positioned `::before`.
- **Container queries** size the planner (`plpanel`, `plsched`) and notes (`nt`) to their panel, not the window.
- **Reduced motion.** Animations sit inside `@media (prefers-reduced-motion: no-preference)` or are swapped out;
  `--spring` falls back to `ease`; the 3D room shows a still. `?reduced` forces this path.
- **No instructional text.** Labels name things; behaviour is learned by doing, with status lines for feedback.

### Layers (z-index)

| Layer | Value | What |
|---|---|---|
| Inside a component | 1–10 | Day grid layers, note stacking 2–4 |
| Pond | 5 · ripple rings 12 | |
| Panels | 10 (21 when a resized planner covers the nav) | `.panels` |
| Chrome | 20 | Nav, corners, full-screen bar |
| Data dialog | 30 | `.pl-data` |
| Note editing / dragging / crumpling | 40 / 50 / 60 | Only while active |
| Toast | 70 | |
| Skip link | 50 (fixed, top of tab order) | |
| Sparks and glints | 9999 | Decorative, `pointer-events: none` |

A new layer picks a slot from this table rather than a new number.

### Breakpoints

Phone: `(max-aspect-ratio: 17/20)` and `(max-width: 640px)`. Small desktop: `980px`. Touch: `(pointer: coarse)`.
Check every change at desktop (1280), 1024 and phone (375).

---

## 4. Checklists

**Add a note colour** (e.g. `mint`). `lint:tokens` fails until every line is done:
1. `src/tokens.css`: `--note-mint` (fill) and `--tint-mint` (ink with 4.5:1 contrast on the fill).
2. `src/pages/planner.css`: `[data-tint="mint"]`, `.pl-note[data-color="mint"]`, `.pl-swatch[data-c="mint"]`, `.pl-ball[data-color="mint"]`.
3. `src/world/paper.js`: `NOTE.mint` (same hex).
4. `src/ice.js`: `SHAPE_FOR.mint` (star, heart, curl or moon).
5. If it belongs to a category, add it to `CATS` in `src/pages/planner.js`.

**Add a token.** Put it in the right family in `tokens.css` with a short comment saying when to use it. If the 3D
scene needs it, mirror it in `TOK` (camelCase of the token name: `--sepia-deep` → `sepiaDeep`).

**Remove a token.** `npm run lint:tokens` lists unused ones and fails on any `var()` left pointing at a removed one.

**Verify a change.**
1. `npx vite --port 5181 --strictPort` (not 5173/4173: those are signed in to sync). Add `?fresh` to reset planner data.
2. Check desktop, 1024 and phone, with the keyboard, and with `?reduced`.
3. `npm run lint && npm run test:unit && npm run build`.
4. Clear localStorage and sessionStorage on 5181 and stop the server.

---

## Checks

| Command | Fails on |
|---|---|
| `npm run lint:colours` | A literal colour in any stylesheet except tokens.css |
| `npm run lint:tokens` | A literal duration/easing in a transition or animation · a `var()` nothing defines · `TOK`/`NOTE` drifting from tokens.css · a note colour missing from one of its places. Lists unused tokens as a note |
| `npm run lint` | Both. CI runs it before every deploy |

---

## Known debt (in priority order)

1. **Type scale:** ~33 font sizes, many half-pixel. Next step: `--text-xs … --text-xl` tokens, migrated one page at a time with a computed-style diff.
2. **Shadows:** 108 box-shadows, 15 use `--shadow-*`. Many are tinted lifts that could become `--shadow-*` plus `--edge-light`.
3. **Radius:** ~30 values. Collapse to pill / round / 6 / 10 / 14 as above.
4. **`!important`:** 66 (planner 39, notes 24). Mostly fighting specificity between page and world styles; fix with `:where()` when touching those rules.
5. **Naming:** planner single-dash vs notes BEM. Not worth a rename; keep each page consistent.
6. **`brief.md`** predates the pastels, the 3D room and the planner; this file is the current reference for values.
