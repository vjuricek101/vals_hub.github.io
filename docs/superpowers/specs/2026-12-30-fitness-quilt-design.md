# Fitness: a quilt that fills in with workouts

Status: approved by Val on 2026-12-30. Not built yet.
Marks: **[Val]** = Val asked for it or picked it. **[shown]** = Val saw it in the mockup or conversation and didn't object.
**[call]** = the designer's proposal, new or not yet confirmed. Val can change any of them.

Mockup (this computer only, gitignored, throwaway): `.superpowers/brainstorm/42325-1798577623/content/`. `quilt.html` is the
page, `quilt.js` paints the cloth, `spots.js` hangs it in the 3D room, `spot-wall.jpg` is the chosen spot. Use them as the
picture of what was agreed; don't copy the code into `src/` as it is.

## Why

Val wants to stay consistent with exercise and see the month fill up. **[Val]** The schedule tab already covers blocking out
time. What's missing is a record of what they did: which split, how hard, which exercises, what weights.

## Goals

- Log a workout in two taps once the page is open, and three from the pond on a phone. **[Val: "a couple of taps"]**
- See the month's splits and intensity in one grid. **[Val]**
- Record exercises and weights without typing when nothing changed. **[Val]**
- Cozy and creative, like the rest of the hub. **[Val]**

## Not in this version

- Planning workouts. The schedule tab does that, and a planned gym block never counts as a workout. **[Val]**
- Different weights within one exercise. One line per exercise. **[Val]**
- Progress charts, personal bests, streak counts, reminders, rest timers, kilograms, Apple Health. **[call]**
- Adding or renaming the six workout types inside the site. They're a fixed list in the code. **[call]**

## What would make this a failure

- Logging feels like filling in a form.
- A missed day looks like a scolding. Empty days are plain linen, with no broken-streak message. **[shown]**
- The cloth looks like plastic or crumpled paper instead of cotton.
- Workouts are lost, or come back after being removed, when the phone and laptop both change. (Two exceptions are listed under saved data and
  the first step.)

## Approaches

| | Trade-off |
|---|---|
| 1. A fourth planner tab | Least to build, but four taps from opening the site on a phone |
| 2. A planner tab plus a door on the pond | Three taps. Fitness stays part of the planner |
| **3. Its own place: pond door, top bar, object in the room** | Three taps, the most work, the most charming |

**Val picked 3.** For the look, Val chose the quilt over lit windows and star stickers, and the wall under the calendar over a rug or
a lap quilt on the chair. The purple throw stays on the chair. **[Val]**

## What Val sees

### Getting there

- **Pond:** a fifth door, "fitness", straight to the page. A small floating doodle in the same glowing line style, with the usual
  tag. Order everywhere: calendar, planner, notes, fitness, office. **[call: the order and the doodle]** It must stay clear of the moon,
  the ice, the "step inside" hint and the other tags, on desktop and phone.
- **Top bar:** planner, notes, fitness. **[shown]** All three have to fit beside "val's hub" at 360 px wide.
- **Room:** the quilt on the wall. Click it, or Tab to it and press Enter. `F` opens it from the room, like `P` and `N`. **[call]**
- **Address:** `#fitness`. Escape goes back to the room, as on every page.

### The page

Laptop: the quilt on the left, the log card and month totals on the right. Phone: quilt, log card, totals, top to bottom. At
375 × 812 the quilt and the whole "what did you do" card fit without scrolling. **[shown]**

- **Header:** the month's name, ‹ › to change month, and how many days have a workout ("21 days"). › is hidden on the current month.
- **Quilt:** Sunday first, one patch per day, a sewn purple binding around it.
- **Totals:** each of the six types with its fabric and how many times it was done that month. **[shown]**

### The six types and their fabric

| Type | Colour | Print |
|---|---|---|
| skate | sky | snowflakes |
| cardio | butter | gingham |
| back/bi | lilac | stripes |
| chest/shoulder/tri | blush | small flowers |
| glutes/hamstrings | peach | dots |
| quads | sage | leaves |

The print is a second cue, because several of these pastels look alike to colour-blind eyes. Each patch also has a short word: "back",
"chest", "glutes", "quads", "skate", or the kind of cardio. **[shown]**

### How hard

| | Block | Colour |
|---|---|---|
| easy | a plain square with crossed quilting lines | light |
| medium | a diamond in a square | middle |
| hard | a sawtooth star | light ground, deep points |

**[shown]**

### Several workouts in one day

- Two: two triangles sewn along the diagonal, one per workout. **[shown]** Three or four: four triangles meeting in the middle, with
  plain linen in the fourth if there are three. More than four: the patch shows the first four and the card lists them all. **[call]**
- In a triangle there's no room for the block pattern, so depth of colour shows how hard it was, plus one, two or three small thread
  crosses. **[call: the crosses are new since the mockup]**
- On a phone the word becomes initials ("S+Q"). Tapping the day gives the full list.

### Logging

1. **"what did you do today?"** Six buttons, each with its fabric.
2. **"back/bi: how hard?"** Easy, medium or hard, each showing the patch it will sew.

The second tap saves it, and the patch sews itself in. There is no save button. The card then shows **undo** and last time's details:

- **same again** copies last time's lines to this workout.
- **change** opens the editor, filled with last time's lines. **save** keeps them.
- **+ another** logs a second workout the same day.
- Doing nothing is fine. The workout counts without details. **[shown]**

"Last time" is the most recent earlier workout of the same type that has details. With none yet, the card offers **add details** in place of
"same again" and "change". **[call]**

**The editor**

- **Lifts:** one line per exercise: name, weight with − and + (5 lb a tap), sets × reps. The weight can also be typed, for
  numbers like 12.5. × removes a line. **+ exercise** adds one, suggesting names used before for that split. Weight 0 shows as
  "bodyweight". **[call: typing, ×, suggestions, bodyweight]**
- **Cardio:** a text box for the kind, and minutes with − and + (5 a tap). **[Val: written in, like the weights]** Shortcuts under
  the box: kinds used before, most recent first, up to five. Until there are five, the list is filled from run, 12-3-30, stairmaster, HIIT bike, row.
  Picking a kind done before brings back its last minutes. **[call]**
- **Skate:** minutes only. **[shown]**

### Other days

- Tap a past day to log one that was missed: "what did you do on Wed, Dec 9?" Later days can't be tapped. **[shown]**
- Tap a day that has workouts to see them. Each can be changed (how hard, and its details) or removed. A removed one can be undone for
  8 seconds, like deadlines. **[call]**
- Earlier months work the same way.
- "Today" follows the clock past midnight, using the hub's shared clock.

### The quilt in the room

- Hangs from a walnut rod under the wall calendar, about .8 m wide, softly rippled. **[Val: the wall]**
- Always the current month. On the 1st it starts as plain linen. **[call]**
- It redraws when a workout changes, including one that syncs in from the phone.
- A small warm pool of light on that corner, so the patches read from the desk. No new shadow-casting light. **[shown]**
- On a phone the room's view is narrower and stops before the calendar wall, so the quilt isn't in view there. The door and top bar are
  the way in. **[call: leave the phone view alone]**
- Opening the page moves the camera to a view of that wall, as the planner and notes do for theirs. **[call]**

## Constraints

- Plain JS and CSS, the existing tokens, and every rule in `CLAUDE.md`.
- One animation loop. The quilt is a still texture and must not keep the room awake.
- **Speed:** the mockup repaints the whole quilt in about 0.45 s on Val's laptop, too slow for a tap. Keep finished patches and
  repaint only what changed, so a tap answers within 100 ms on a phone.
- **Privacy:** the repo and site are public. No real workouts in code, tests, screenshots or docs.
- Touch targets of 44 px, text contrast of 4.5:1, a keyboard path for everything, and no sewing animation under reduced motion.
- Arrow keys on the quilt move between days. Elsewhere on the page ← and → change month, except in a text box. **[call]**

## Saved data and sync

- Workouts are their own list, separate from schedule blocks. It saves, exports, imports and syncs like the other planner lists.
- One entry per workout: `{ id, day: 'YYYY-MM-DD', kind, how: 'easy' | 'medium' | 'hard', lines: [], created }`.
  `kind` is `skate`, `cardio`, `back`, `chest`, `glutes` or `quads`.
- A lift line is `{ name, lb, sets, reps }`. A cardio line is `{ name, min }`. A skate line is `{ min }`. Cardio and skate have at most one.
- Entries merge by id. If both devices change the same workout, each changed field is kept; if both changed its lines, the device
  that syncs last wins for the lines. (On a first sign-in there's no shared copy to compare with, so this device's version wins.)
- If one device removes a workout while the other changes it, the changed one stays. That's how the other planner lists work, and it's
  safer than losing an edit. **[call]**
- Anything loaded from a file or the server is type-checked like the other lists: unknown kinds and bad dates are dropped,
  text and numbers are limited.
- **Val's one step:** re-run `supabase/schema.sql` in Supabase so the server accepts the new list. Until then workouts stay on
  the device they were logged on and everything else keeps syncing. Update `docs/sync-setup.md` to say so.

## First step: two sync fixes

Val chose to fix these before fitness is built. **[Val]** They're in the shared sync code, so they affect every planner list. They land and get
checked on their own, before any fitness work. Details: "Known breaks" in `.claude/skills/verify-sync/SKILL.md`.

1. **A late answer overwrites newer work** (known break 1). An answer older than the version already agreed must not be taken or merged.
2. **The only item comes back after it's deleted** (known break 3). `takeRow` in `src/sync/sync.js` treats an emptied list as if it had
   never been used. A list emptied on purpose must count as a change; one never used must still take the server's copy.

- Reproduce each with a failing test first. Run `verify-sync` before and after, and take what's fixed off its known list.
- Add workout entries (add, change, remove) to `verify-sync` when the list exists. Today it covers only notes and the notes pad.
- **Not included:** known break 2, a deleted item returning after a save whose answer was lost. It stays on the known list, and
  workouts share that small risk. **[Val: told, and left for later]**

## Where it touches the code

- New page module and stylesheet for `#fitness`, a new cloth painter shared by the page and the room, and the new list in the store.
- Existing: the router and top bar (`src/main.js`), pond doors (`src/pond.js` and `src/landing.js`, whose two lists must stay in the same
  order), the room and its clickable spots (`src/world/room.js`, `src/world.js`), sync's list of newer slices
  (`src/sync/sync.js`), and `supabase/schema.sql`.
- Easy to miss: the reload-after-deploy check and the `P`/`N` key hints name only planner and notes (`src/main.js`); a resting room redraws only
  for to-dos and deadlines (`offPaper` in `src/world.js`); panel positions are written per page (`src/world.css`).
- The still pictures of the room, used without WebGL, need re-shooting with a plain linen quilt: no made-up workouts.
- Docs: a new round in `docs/design/decisions.md`, plus `docs/design/system.md`, `docs/contract.md` and a `verify-hub` feature page.

## Done when

- Store tests cover adding, changing, removing with undo, "last time", month totals and cleaning bad data. Both sync fixes are in, and `verify-sync` shows no new
  breaks with the new list, including a server that hasn't been updated yet.
- In the browser at desktop, 1024 px and phone: log a lift, cardio and a skate; "same again"; change a weight; two workouts
  in one day; fill in a missed day; remove and undo; change month; reload and find it all still there.
- From the pond on a phone, a workout is logged in three taps.
- The room's quilt matches the page, by mouse and by keyboard.
- `npm run lint`, `npm run test:unit` and `npm run build` pass.

## Left to the builder

File names, how the cloth is painted and cached, exact sizes and positions, the doodle's drawing, light strength, and small wording,
as long as the result matches the mockup and the rules above.
