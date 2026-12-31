# Design decisions

## 2026-12-19 — Round 1 feedback → two merged directions

**Feedback:** liked the close-up, zoomed-in feel of *Starlit pond* and the trails of *Skate trails*, but fish
don't fit. Wants other things that ripple or move — they don't need to be real — in the spirit of
`moodboard/dreamy-moon-doodles.png`. Wants *Foggy window* and *Lantern desk* combined so the whole site moves
around a cozy desk: the city, stars and skating are seen outside, with a cozy interior lit by fairy lights.

**Dropped:** fish. *Constellation map* is on hold, neither chosen nor rejected.

### Direction R2-A — "Moon pond" (merges L2 + L3)
A close-up surface of a magical pond that is part ice and part open water, at night. Nothing living swims in
it. Instead there are dreamy, unreal objects, drawn in the style of the doodle reference: soft outlined line
art that glows warm cream and gold, with little sleepy faces on stars, bubble planets with rings, jars of
light, a crescent moon, and hanging star-and-moon mobiles. The cursor carves gold skate trails on the ice and
leaves ripples in the open water. Floating star-sprites bob on the ripples and drift toward a dropped light.

### Direction R2-B — "Cozy room" (merges L1 + W1)
The site is a room. The camera rests at a desk under a window, with fairy lights strung along the frame and
shelves. Navigation moves the camera: look up and out the foggy window (wipe it to see the city, the stars
and the moon pond with skaters), lean in to the desk to open the workspace (the lantern-desk editor), or turn
to the shelf for projects and writing. The interior is warm and the exterior is the cold night.

### Palette note
The doodle reference adds a warm **sepia/taupe dusk** (`#8a7d72` → `#3a332f`) with cream-gold glow
(`#fbe7b5`). R2-A may use it as the pond's light; R2-B uses it for the warm interior against the navy outside.

## 2026-12-19 — Round 2 feedback → Round 3 "One world"

**Feedback:**
- The site is *for Val, by Val*. The landing is a cute greeting ("heyy val", "val's hub"), not an introduction.
- The effects should be spread across pages so they form one cohesive scene, with every page bleeding into the next.
- The ice should not be drawn by the mouse. Something should always be drawing, and the drawing carries across pages. Develop several ways the drawings could be meaningful.
- The desk should feel cozy and grounding, and also magical and a little unrealistic. References: `moodboard/cozy-desk-rooms.jpg` and uberdesigner "glass folders".
- The final design is fully **3D**, with correct shading and lighting.

**Information architecture:**

| Area | Pages | What it is |
|---|---|---|
| Hub | `#hub` | "heyy val" greeting plus a glance at today: next deadline, open sticky notes, current schedule block |
| Planner | `#planner/today` | Sticky notes for *immediate* tasks only. Type, check off, drag around. |
| | `#planner/calendar` | Calendar plus hard deadlines |
| | `#planner/schedule` | Recommended rough time allocation for the day or week |
| Course notes | `#notes/classes` | One glass folder per class (CS 217, EE 180, EE 292A) |
| | `#notes/notes` | Notes inside a class |
| | `#notes/formulas` | Formula sheets. Always light mode and table-style, per the `study-guide-style` skill. |
| Outside | `#outside` | Close-up of the ice and its drawing |

**The world:** one three.js scene, a fairy-lit room at night.
- The window looks out on the moon, the city and a frozen pond where the drawing happens.
- The Planner lives at the desk.
- Course notes live on the shelf as glass folders.
- The camera moves between stations, so navigating *is* the transition. The fairy lights, the window and the ice stay in view or in reflection everywhere.

**Ice meanings (to choose from — see `prototype/world/ice-concepts.html`):**
1. **Day clock.** The skater traces today's schedule around a clock-face rink, with one figure per block type. The skater's position is "now".
2. **Done flourishes.** Each completed sticky note makes the skater carve a flourish. The ice fills with today's wins and gets resurfaced at midnight.
3. **Deadline constellation.** Deadlines are stars frozen in the ice, placed by date. The skater skates the route in due-date order, and close deadlines glow brighter.
4. **Formula cursive.** The skater writes the key formula or term of the class you're in, in one continuous cursive line.
5. **Where you've been.** Each site area is a region of the rink, and the skater follows your navigation, leaving a memory of the session.
6. **Focus spiral.** During a focus session the skater carves a spiral that closes when the timer ends.

**Light & shading convention (3D and DOM agree):**
- Key: cool moonlight from the window, upper-left.
- Fill: warm desk lamp and candle, lower-right.
- Rim: fairy lights.
- DOM shadows fall down-right and are warm-tinted. ACES tone mapping, bloom only on emissive bulbs, moon and candle.

## 2026-12-19 — Round 4: the moon pond is the landing pad

**Feedback:** Val loves the *Moon pond* graphic (R2-A) and wants it as the landing, bleeding into the cozy room.

**Direction:** the moon pond IS the pond outside the room's window, rendered once and seen in two ways.
- **One renderer.** `src/pond.js` ports R2-A into a module that draws the top-down pond into a canvas. The landing
  shows that canvas full-screen. The 3D world uses the *same* canvas as the pond's texture outside the window, so the
  floating star-sprites, bubble planets, jars and moon mobiles are what you see from the room too.
- **No mouse-drawn lines** (from round 3). The ice zone shows the always-drawing skater from `ice.js` (default
  `daywins`), which writes "heyy val" in cursive on first visit. The pointer still ripples the water and drops stars.
  Stars are not lines, and the sprites wake and gather.
- **Landing content:** "heyy val ✧" and a tiny glance. The floaters' tags are the doors: *come inside* (hub), *planner*,
  *notes*.
- **Two ways to cross into the room (choose one):**
  - **A. Rise.** The full-screen pond hands off seamlessly to the 3D camera looking straight down at the same texture.
    The camera lifts off the ice, turns toward the lit window and glides in through the glass.
  - **B. Through the reflection.** The room's warm window is reflected in the water. Tapping the reflection sends a ripple
    that swallows the screen, and you surface inside the room. More magical, less literal.
- **Route:** `#pond` becomes the default landing. `#hub` stays the room's establishing view. Leaving the room via
  "outside" lands back on the pond.

## 2026-12-19 — Round 4b: reflect, a floe, and "hi ♡"

**Feedback:** Val picked **Reflect** for crossing from the pond into the room. The pond should cover the whole
background, with the ice as a chunk on top of it. The skater should have "hi" already written, then draw a heart when
the page opens.

**Decisions:**
- `?enter=reflect` is the default. Rise stays as an option in "little settings".
- The edge shelf is replaced by one **ice floe**: 11 seeded facets stretched into an ellipse (it lies flat, seen from a
  little above), a side wall for thickness and a shadow pool thrown lower-right (moon key upper-left, lamp fill
  lower-right). Wide layout: lower-left under the greeting. Tall layout: low and centred, clear of the window's
  reflection. Ripples bounce off its edge, and floaters drift around it.
- New ice mode **`hello`**: "hi" is in the frozen layer (there at once, never heals). The skater starts where the "i"
  leaves off and draws a heart, finishes with sparkles, then idles in small loops under the word. Every time the pond
  opens, the mode is re-entered and a fresh heart is drawn. Inside the room the skater returns to `daywins`.
- The first-visit "heyy val" cursive greeting is retired (the DOM heading already says it).

## 2026-12-19 — Round 4c: the floe is the centre, the scene is the whole screen

**Feedback:** remove the "heyy val ✧" + glance block. The ice should be central and better integrated. Stars and
floaters should cover the full screen, not just the right.

**Synthesis (Val's feedback, rounds 1–4c):** (1) from me, for me: no intro copy; (2) scene over UI: effects
everywhere, not in a column; (3) the ice is the heart of it; (4) keep the moon pond's character.

**Decisions:**
- The greeting block and glance line are gone from the landing. The floe's "hi ♡" is the greeting. A visually hidden
  `<h1>` stays as the screen-reader name and the focus target.
- The floe is centred and a little larger (wide: centre (.5, .56), r = min(.185W, .29H); tall: (.5, .52)).
- The doors sit around it: *come inside* above, *planner* right, *notes* left (tall: planner top-right, notes low-left).
- The slow current circles the floe across the whole pond (orbit .43W × .41H). Free floaters are spaced evenly around
  it, all in one direction, so no corner starts empty. There are 3 more of them (11 in all).
- The hanging mobiles are spread across the top. The vignette is recentred.
- Tall: the window's reflection moved lower, clear of the floe. "Little settings" moved bottom-right so the top
  stays open for the doors.

## 2026-12-19 — Round 4d–4g: a frozen stretch of river, four tags, no chrome

**Feedback (in order):** make the ice angular, not a circle. It should look like part of a river froze. Replace
"come inside" with "calendar", and let Space take me inside. Make the ice larger, because it's the centrepiece, and
don't create slop. Remove the top bar on the landing. The skater should do something more interesting than circles,
with a little snow from the blade. Remove "little settings". Remove the door (the window's reflection) and add an
"office" tag instead. Re-check the moon-panda moodboard. Keep the skater inside the ice.

**Decisions:**
- **Ice = river ice, not a slab.** It is one polygon: 10 seeded vertices on an ellipse, two bays, one jutting point,
  and three rounds of midpoint jags for a broken edge. It is thin and translucent: smoky sepia, so the stars show
  through, warmed to the moodboard's palette. Cream frost glows softly toward the edge, a few trapped bubbles have
  moon-side glints, and three fractures run in from the edge (dark and lit hairlines over a soft fracture plane).
  There is a lit hairline lip and a faint shadow pool. Two small chips have broken off and float to the left and
  below. It is big: wide ≈ 68% of the width, tall nearly edge to edge.
- **Slop pass:** removed the stepped frost bands (now a blurred inner glow), the paper-fold cracks that ran edge to
  edge, the bead-string bubbles, the crumpled-paper zigzag, and the chip sitting on the window.
- **Doors:** calendar (#planner/calendar), planner, notes, and **office** (#hub) on a glowing jar. They float in the
  open water around the ice. The window's reflection is gone. **Space** steps inside, with the ripple starting at the
  office jar. A small `space · step inside` hint shows (hidden on touch).
- **No chrome on the landing:** the top bar is hidden while `data-station="pond"` (set before first paint) and fades
  in once you're inside. "Little settings" is removed; `?enter=` and `?ice=` still work for testing.
- **Skater:** between hearts it skates figures in this order: a lap around "hi ♡", a spin (a tight spiral and a
  straight exit), crossovers across the top, a figure-eight below, then another spin. These leave faint frost and
  no gold. Blade snow sprays from the outside of each curve, harder on tight turns. One flake in four settles and
  melts over about 4 s. The particles are pond-side, capped at 220, and clipped to the ice.
- **Bounds:** the pond gives ice.js a signed-distance test in rink units (`ice.setBounds`). Every path point is
  pulled toward the rink centre until it is ≥ 0.03 inside the main floe. Verified: 0 of 395 samples off the ice
  (desktop), 0 of 247 (phone).


## Round 5–7 — the office build: room, planner, notes, the city rink

**Val asked:**
- **Room:** a cozier, zoomed-in room with a bigger window, a white fuzzy rug, tulle tied back with soft ties, and a spinning plush armchair with a blanket. "Everything 3D, ray traced." Then: "why does it go weird and grainy when I leave it alone?"
- **Planner:** clean and minimal, with no instructions and no AI slop. Remove "this week, roughly". An easy way to map tasks onto the day and to block time. Make today as fast as Apple Notes, and add a separate Apple Notes scratchpad. Full screen, and fast switching.
- **Notes:** a back button.
- **Going out:** the original flying effect, landing in a real city ice rink.

**Decisions:**
- **Ray tracing is opt-in (`?rt=1`); raster is the default.**
  - On Val's Mac the path tracer reached about 9–12 samples a second, so it can't converge in a 4 s budget. Showing it early is what made the grain.
  - When it is on, the traced scene uses solid stand-ins (a plush slab rug, a sheen blanket, plain sheer tulle, frosted glass, non-emissive bulbs with soft area lights) and a luminance clamp, and it only crossfades once converged.
  - The film-grain pass was removed too; it made the room shimmer.
- **Room:**
  - The desk is centred under a bigger window, with the city about 20 floors down.
  - White sheepskin rug; ivory satin tie-backs; a swivel tub armchair with a lilac blanket.
  - A tall bookcase on the left and a smaller calendar on the right.
  - The fog window writes "N tasks ✧", or "welcome <3" when nothing's open.
- **Planner:**
  - Every lede, tip and quip is gone; status text is terse facts.
  - Subs: today, calendar, schedule and scratchpad. They are kept mounted, so switching is a class flip (≈ 3–8 ms).
  - **today:** a typing-first pad that becomes post-its after 1 s idle (course, due words and `!` are parsed).
  - **schedule:** a "to do" tray. Drag a chip onto the day grid, or press Enter for the next free slot.
  - **Blocked time:** drag on an empty grid to create it; name it; it can repeat weekly.
  - **scratchpad:** an Apple Notes mimic with no planner coupling.
  - Full screen is a modal dialog plus the Fullscreen API where allowed.
- **Notes:** "← classes" on every course page and sheet steps back through history to the shelf.
- **Leaving the room:** a 3.2 s flight out of the left pane, over the city toward the moon, then pitching down into a courtyard rink. It hands off to the 2D landing with a 280 ms fade. Esc or a click skips it; reduced motion crossfades. Going in stays reflect.
- **Landing = city ice rink (top-down):**
  - Rounded boards and rail, lamp pools, festoon lights, bare trees with fairy lights, benches, a skate hut, and a ring of lit facades from the same atlas as the 3D city.
  - The floe stays the centrepiece, re-lit as clear, luminous ice with a smooth distance-field frost.
  - The "space · step inside" hint sits on the ice in a pill.
- **Switching between sections:**
  - The panel morph went from 1.15 s (with its fade delayed .4 s) to .42 s (fade .2 s); the fold-out went to .3 s.
  - In-room camera moves went from 1.4 s to .7 s.
- **Copy:** dropped the decorative ✦ ☾ ✎ from the hub and the room labels. "heyy val ✧", the "val's hub ✧" wordmark and the fog line stay; they were Val's picks.
- **Rink surface (Val, round 7):** keep the floe on dark water inside the rink boards. Not solid rink ice.

## Round 9 — scrapbook hub (2026-12-20)
- **No date on the hub (Val):** the wall calendar already shows it.
- **No text in the window fog (Val):** "N tasks ✧" was hard to read without ray tracing. The glass keeps only the moon doodle.
- **Scrapbook chrome (Val picked it from three directions):** the name is cut-out paper letters (option "a"), the sections are pastel file tabs hanging from the top edge (the open one carries its sub-pages, current one underlined in wavy pen), and the glance is a ticket stub, a sticky-note stack and a notebook page. Design canvas: https://claude.ai/artifact/AmPeC476ikQwD6mKocuDvC
- **No formulas tab (Val):** a formula sheet belongs to its class. Opening a class lands on its notes; a "notes | formulas" switch at the top of the desk flips to that class's sheet (shown only when the class has one). Old `#notes/formulas` links land on the sheet.
- **New classes:** EE 272, PHYS 41 and EE 102A join CS 217, EE 180 and EE 292A. `tools/sync-courses.sh` now copies every class by default (PHYS 41's page file is `ph41_coursepage.html`). EE 102A had no course page, so one was built at `classes/ee102a/html/ee102a_coursepage.html` from the PH41 template (concept map, schedule, four topic groups, a time ↔ frequency table, explain it back; no clips yet).

## Round 10 — calmer hub (2026-12-20)

- Val felt the sticky-note look had taken over the homepage. Round 3 on the design canvas tried three calmer directions (A one scrap, B lamplight type, C moon countdown), each with only the next deadline.
- **Picked:** B's deadline, A's nav, B's name. Canvas board "Picked" records it: https://claude.ai/artifact/AmPeC476ikQwD6mKocuDvC
- **Name:** "val's hub" set in Fraunces (italic light + medium) in starlight with a soft lamp glow and a small lantern star. The cut-out paper letters are gone.
- **Nav:** one small dark-glass pill with italic "planner" and "notes". The open section shows its sub-pages inside the pill, and the current one gets a short lantern underline. On phones the name and pill share one row, and the sub-pages hang below in their own glass strip.
- **Hub:** only the next deadline, set as type on the scene bottom-left (no card): a small label, a big countdown with lantern units (1d 1h), the title, then the date. A lantern rule on the left groups it, and a dark falloff in that corner keeps it readable. Sticky notes and "right now" are no longer on the homepage (they're in the planner).

## Round 11 — folders and tab keys (2026-12-20)

- **Folders:** every class folder is fluted glass (Val's favourite); the label paper keeps the class colour. A folder holds only the course page and the formula sheet. The sample notes are gone, and the open-folder switch reads "course page | formula sheet".
- **Planner keys:** landing on a planner tab (by click or arrow) leaves focus on the tab's title, so ← / → keep stepping. Typing a letter on Today or Scratchpad moves focus into its text first, so you can still start writing straight away.
- **Production plan:** `docs/handoff-prompt.md`.

## Round 12 — production decisions (2026-12-20)

- **Build:** Vite (free, open source). three.js and the path-tracer libraries come from npm, pinned to the versions the prototype vendored. The main bundle is about 213 kB gzipped. A phone on the same Wi-Fi can open the dev server with `npm run dev -- --host`; that's opt-in, because on shared Wi-Fi anyone on the network could open it.
- **Planner data:** synced across devices. Offline-first: the browser copy stays the source while editing, and a backend (Supabase recommended) mirrors it once Val signs in. Nothing personal is committed or baked into the site.
- **Course pages:** local-only. Online, an opened folder shows a placeholder; the formula sheet still works.
- **Domain:** keep github.io. **Analytics:** none.
- **Prototype retired:** the app now lives at the repo root. The round 1–11 prototype is the git tag `prototype-final`, and old `/prototype/world/#…` links redirect to the same route. Plan: `docs/production-plan.md`.

## Round 13 — room look and workstream 5 order (2026-12-20)

- **Tone mapping:** Neutral, picked over ACES (the prototype's) and AgX from a side-by-side of the hub. Richer colour and a stronger lamp glow; the sky reads a little pinker. The pond's hand-off compensation (`outside.js`) moves from inverse-ACES to inverse-Neutral so the 3D frame still equals the pond canvas at the top-down pose.
- **Order:** phones and safety first (quality tiers, graphics-crash recovery, a still picture while loading and without WebGL), then the look (lighting, contact shadows, window, folders).

## Round 14 — light pools (2026-12-20)

- **Lighting:** Val picked C from a three-way comparison (A today, B light pools, C light pools with deeper shadows). The room is now lit by its pools like the moodboard rooms: the desk lamp aims forward onto the desk (and spills onto the floor beside it), every fairy-light bulb throws a soft warm wash on the wall or ceiling behind it (`src/world/glow.js`, ceiling at a third so the top swags don't read as a light strip), and contact shadows baked once at start-up ground the furniture on the floor and the things on the desk (`src/world/contact.js`). Fill light is cut (hemisphere .32 → .18, environment .1 → .05) so the corners go dark and warm. After QA: tall furniture (desk legs, drawer pedestal, bookcase) now grounds too, the shadow sits on the floor rather than floating at rug height, phones skip the ceiling pools, and the city keeps its old moonlight angle so the roofs still match the pond's rise.
- **Window:** the raindrops were sub-pixel clear holes that read as dark specks; they are now bigger beads with their own light (a bright crescent where they bend the room and city light, a warm glint from the lamp). The moon was a blurry sun: dimmer now so its craters read through the fog, and raised a little so it clears the transom from the hub.
- The room stills (`public/room-still*.jpg`) were re-shot with the new look.


## Round 15 — after go-live (2026-12-21)

- **Course pages online:** signed-in Val reads them from a private Supabase Storage copy (`src/sync/course-pages.js`); everyone else sees "this page is private".
- **Inside a class folder:** the folder card and class tabs on the left are gone; the page takes the whole width, and the course page · formula sheet · links switch at the top is the way between files. Back to other classes is "← classes".
- **Tidy button removed.** Dragged folders now keep their places for the tab only (session storage), so a reload puts them back in a row.
- **Arrow keys:** ← / → step through tabs (a folder's files, the planner's tabs). ← on the first tab goes up a level: folder → classes → hub, planner → hub. → stops at the last tab; nothing wraps any more.
- **Schedule:** ‹ › step through days (today onwards) with a "today" button back. "plan all" puts every open to-do on the shown day in a recommended order: anything due within a day first, then ! priority, then soonest due, then the rest; whatever doesn't fit spills to the next days, and one undo takes them all off.
- **Calendar:** a two-finger sideways swipe on a trackpad moves a week (or a month in month view), one step per swipe. The schedule's day swipes the same way.
- **No how-to text:** the site is Val's alone, so the explanatory lines are gone ("saved on this device…", the paste hints, the sync blurb, the placeholder instructions). Screen-reader hints stay. The "val's planner" label above the planner is gone too.
- **Classes and notes, final clean-up:** inside a class, one bar on the dark room holds everything: ← classes · the class code and name · the course page / formula sheet / links switch · new tab and expand (course page only). The pages no longer repeat the back button or the class name, and the course page has no bar of its own until it's full screen. The nav's second notes tab reads the open class's code (EE 180) instead of "notes". Folder titles get two lines on the shelf. On phones the bar is two rows (back, code and an icon-only expand; then the switch); between phone and desktop, new tab and expand are icons.
- **Folder labels:** just the code and a short title (ML Accelerators, Digital Systems, Digital Design Flow, Accelerator Design, Mechanics, Signals & Systems); the "course page · formula sheet · 1 link" line and its dots are gone (the papers peeking out already say it).
- **Page tools:** new tab and expand sit left of the file switch, so the switch never moves between files, and they're lantern gold (expand filled) to stand apart from it. Space expands the course page whenever it is the open file, wherever focus is (inside the page too), except while typing; Enter still presses buttons.
- **Nav:** the italic "planner" button opens the scratchpad; the tabs beside it are today · schedule · calendar. "notes" has no tabs: it opens the shelf, and a folder opens its class (← classes goes back).
- **Folders:** the glass is the class colour (new `--folder-*` tokens, deeper than the paper pastels so it holds over the white files); the label is a pane of smoked glass with light type.
- **Post-its from the today list:** a line without a class code takes the note colour the open board uses least (butter, rose, sage, sky, lilac), so a batch comes out mixed; a class code still sets the class colour, and a colour you change by hand stays. Old notes being replaced in the same batch don't count, so butter comes back when a list is re-made.
- **Post-it categories:** a keyword sets a category with its own colour and a small italic word on the note: **hw** (hw, hw3, pset, homework, problem set) blush (rose until round 16, berry in round 16) · **study** (study, review, exam, midterm, quiz) lilac · **move** (gym, skate, workout, run, climb, swim, yoga) sage · **work** (work, shift, meeting) sky. Whole words; the first match wins, so "work on pset 5" is hw. A category beats the class colour; lines with neither keep the mixed colours. It works for notes typed on the board too, unless you picked a swatch. "final" is left out on purpose ("final project"); "run" counts as move, Val's call.
- **Autofill starts at 11am:** plan all, and a to-do clicked into the schedule, never land before 11am (Val's day starts then). Dragging and typing a time are unchanged.
- **Move to the next day:** each scheduled block has a → beside × (hover or select it), and N does the same from the keyboard: same time, next day, undo in the status line. Weekly blocks don't get it (they move as a series).
- **No focus timer:** the "focus 25 min" button, its stop button and the focusing line are gone from the schedule.

## Round 16: more sage and berry

- **New colours:** berry, a deeper raspberry than rose (`--note-berry`, `--tint-berry`, `--paper-berry`, `--folder-berry`), and a sage for the folders and study bands (`--folder-sage`, `--paper-sage`).
- **Post-its:** six colours now (sage, berry, butter, sky, lilac, rose). In the automatic mix, sage and berry each get two turns per round, so they make up about half the board; the swatches list them first. The hw category is berry.
- **Folders:** CS 217 lavender, EE 180 sky, then sage and berry alternating: EE 292A sage, EE 272 berry, PHYS 41 sage, EE 102A berry. Peach and rose are off the shelf.
- **Formula-sheet bands** cycle lavender, sky, sage, peach, berry.

## Round 17: pastel blush, soft lavender and sage

Val: "I like a more pastel/blush/soft lavender and sage." This replaces round 16's deep berry.
- **Folders:** pastel glass (`--folder-lavender` #b3a6e0, `--folder-sage` #a3bf9b, `--folder-blush` #e3adc0), cycling lavender · sage · blush and shifting one step per row: CS 217 lavender, EE 180 sage, EE 292A blush, EE 272 sage, PHYS 41 blush, EE 102A lavender. Sky is off the shelf. The label's smoked pane is a little darker (40%) so the light type still reads on paler glass.
- **Post-its:** berry becomes blush (`--note-blush`, a cooler pink than rose). Rose is out of the automatic mix and the swatches (too close to blush); old rose and berry notes still draw. The mix is sage, blush, lilac, butter, sky, and the soft trio gets two turns per round. hw is blush.
- **Study pages:** chips and formula bands cycle lavender, sage, blush, sky.

## Round 18: nav audit and polish (2026-12-21)

A careful pass over every button that moves between pages, at 1280, 1024 and 375 px, by mouse and keyboard. Nothing
was redesigned; the round 15 nav stays as it is. Each fix was reviewed by creative-director, qa-reviewer and
frontend-engineer before it went in.
- **Arrows in planner full screen:** ← / → step through the full-screen tabs and stop at both ends (they don't leave
  full screen for the hub). Focus stays on the full-screen tab, or on the new view's title.
- **Arrows right after opening a folder:** focus lands on the folder's hidden heading, and ← / → now work from there
  without tabbing in. They also work from new tab and expand (so after closing a full-screen course page); stepping off
  the course page from those lands on the file switch.
- **Schedule ‹ › stay put:** they sit together before the date (‹ › tomorrow · Dec 22 · today), so › no longer jumps as
  the date's width changes. The date is a little smaller on phones so the row fits.
- **"today" holds its place:** week and month keep the space of a "today" they don't need, so › never moves on the first
  step away. Month view gets the same "today" as week and schedule (shown once you've left this month).
- **Focus never drops to the page:** a ‹ that turns off at today, a "today" that hides itself, and the undo after
  "plan all" or an undo press all hand focus on (to › or the day) instead of losing it; the undo stays up while focused.
- **Phones:** the full-screen button sits at the right end of the header on every planner tab (week · month shares its
  row). Invisible touch pads bring the file switch, "today", undo, week · month and "plan all" to 44 px hit areas;
  nothing looks different.
- **Class bar:** the class-name pill is 44 px tall at every width, like the buttons beside it.
- **Not done (reviewed and turned down):** padding short scheduled blocks so → × don't cover the time while hovered
  (creative-director: only on hover, trades "11–11" for "11–11:3…", not worth the layout shift); moving the schedule to
  the day "plan all" filled late at night (a behaviour change Val hasn't asked for; the real gap was the undo losing
  focus, fixed above).

## Round 18b: corners to grow the planner, research and class notes (2026-12-21)

Val: "I meant the corners draggable to make it larger. This should be the smallest it can get." Then: "All corners
should work diagonally, not just in the x or y."
- **Corners:** four small cream brackets where the plates' edges meet the grip line and the window's bottom (lantern on
  hover). Dragging one grows the window from that corner. Its starting size is the smallest it gets, and edges stay
  8 px inside the screen. The size is remembered with its position.
- **Diagonal against the screen:** the window already fills the height, so Val chose to let it **grow over the name and
  nav** (about 64 px). While it's up there it sits above them. A corner that meets a screen edge keeps growing the other
  way (a bottom corner at the bottom pulls the top up), and shrinking from the bottom gives the nav's space back first.
  The plates grow with the window instead of leaving a gap. Double-click any corner, or press Home on the bottom-right
  one, for the smallest size, centred below the nav again. Keyboard: arrows on the bottom-right corner (Shift = bigger
  steps).
- **Smaller screens:** a grown window shrinks to fit and stays fully on screen; the saved size comes back on a bigger
  screen. Phones have no corners (the planner is a sheet there).
- **Post-it categories:** "research" (research, paper) is butter, the one mix colour no category had. "class" (class,
  lecture) gets a new soft peach (`--note-peach` #f8d6bd, ink `--tint-peach` #8f4d22), out of the mix like rose, so
  it can't be mistaken for hw's blush. "study for class" stays study, and "research meeting" is research, not work.

## Round 18c: carry a block to another day, plan all from now (2026-12-21)

Val: "I want to be able to drag the tasks across days … it should bring me forward or back." And: "When I click
auto schedule it should never schedule tasks at a previous time of the day. Always in the present and on."
- **Turning the day while dragging (schedule):** carry a block, or a to-do chip from the tray, to the left or right edge of
  the day and hold it there. A faint ‹ › shows at the edges while you carry; the edge lights lantern, and after a moment
  the day turns back or forward (then about once a second while you keep holding). Let go anywhere on the new day to
  drop it there, at the time you're pointing at. Never before today (no ‹ on today). Esc cancels the drag and goes
  back to the day you started on. A chip only turns the day after it has been over the day itself, so pausing on the
  way in from the tray does nothing.
- **Keyboard:** ← / → on a block in the schedule move it a day, and the schedule follows it, focus staying on the block.
  ← stops at today. Esc puts it back (the view follows), Enter keeps it, undo brings the view back as well.
- **Plan all from now:** new to-dos already landed at now or later (11 am at the earliest). Now plan all also picks up
  today's unchecked to-dos whose time has passed and plans them again from now on, in the same order as the new ones.
  Busy time, checked-off to-dos and one still running stay where they are. The status says how many came "from
  earlier", and one undo puts everything back. The button also shows when only missed to-dos are left.
- **Not changed:** the week view (it already moves blocks across its days); the → on a block still moves it to the next
  day without turning the schedule.

## Round 18d: P and N on the hub (2026-12-21)

Val: "Have the letter p take me to planner when I'm on the hub screen and n take me to notes."
- On the hub, **P** opens the planner (today, where the desk goes) and **N** the notes (the shelf, where the bookcase
  goes). Either case works. Nothing happens with Cmd, Ctrl or Alt held (the browser keeps its own shortcuts), while
  typing, or with a dialog open, and the letters do nothing on other pages.
- No hint on screen (no instructional text); the nav's planner and notes buttons carry `aria-keyshortcuts` on the hub
  only, so screen readers announce them.

## Round 18e: tulle that reads as tulle (2026-12-21)

Val: "Make the tulle more realistically textured." Before, the net was coarse enough to see as a grid, so the panels
looked like a window screen.
- **Net:** a fine bobbinet (hexagonal, a touch tall, threads about a third of the cloth, small knots where they cross,
  each thread's width wandering a little). From across the room it's finer than a pixel and reads as a soft haze, as
  real tulle does.
- **Folds:** the net thickens where a pleat turns edge-on (you look through more of it there) and the backlit threads
  glow a little more, so the drape shows as soft denser bands with clear cloth between.
- **Drape:** a map over each whole panel (not tiled) adds long soft streaks down the length and faint crushed creases,
  plus a doubled hem at the bottom and sides and a heading tape at the rod.
- **Pleats:** they bunch unevenly, vary in depth and lean a little down the drop instead of fanning out evenly.
- Path tracing keeps its plain sheer stand-in. Building the two textures costs about 70 ms at start-up.
- **Still to do:** the room stills (`public/room-still*.jpg`, shown while the 3D loads) still show the old tulle;
  re-shoot them with the rest of that to-do.

## Round 18f: design system audit (no visual change)

- New living reference `docs/design/system.md`: token families and when to use each, component catalog, patterns (keyboard, focus, stable layout, touch pads, reduced motion), the z-index layer table, breakpoints, and checklists for adding a note colour, adding or removing a token, and verifying a change. `brief.md` and CLAUDE.md point to it.
- New check `npm run lint:tokens` (and `npm run lint` for both checks, which CI now runs): literal durations and easings in transitions and animations, `var()` names nothing defines, the 3D scene's `TOK`/`NOTE` colour copies drifting from tokens.css, and a note colour missing from any of its six places. Unused tokens are listed as a note.
- The last literal timings became tokens at the same values: `--dur-beat` (.05s, panel fade head start) and `--dur-stagger` (40ms, per item in a fan).
- Removed 11 tokens nothing used (`--light-key`, `--light-fill`, `--night-tab`, three `--paper-filecard*`, five `--glass-*-open*`).
- Known debt, in order: type scale (~33 sizes), shadows (15 of 108 use tokens), radius (~30 values), `!important` (66), planner/notes naming split. Listed in system.md with the next step for each.

## Round 19: the life pegboard and a dressed-up Today desk (2026-12-21)

Val wanted non-academic to-dos (laundry, transfer AP credit, insta post, edit music) on their own board, apart from
the cork of school notes. From five mockups Val picked **B, a pegboard beside the cork**, and asked for a richer look:
"Make a white corkboard … make the table and corkboard boujeer. Use more white and expensive woods."
- **Look (Today only):** the pad, cork and pegboard sit on a walnut desk. The cork is now white cork in a white-oak frame
  with a thin brass edge; the pad is whiter paper; the jar has a brass lid and an ink label. The room and the other
  planner tabs are unchanged. New material tokens: `--walnut-*`, `--oak-*`, `--wcork-*`, `--brass*`, `--tag-paper`.
- **The pegboard:** walnut with brass-rimmed holes, in the same oak frame. Each life to-do hangs from a brass knob as a
  white tag with its colour down the left edge. Beside the cork on wide windows (its tags scroll); a strip above the cork
  on mid widths, where the cork gives up that height so the desk still fits; between the pad and the cork on phones.
- **Getting there:** lines typed under a `life` heading in the notes pad (`life:` or `# life`) hang on the pegboard, up to
  the next heading; renaming the heading moves them back to the cork. The brass **+** adds one straight to the pegboard,
  and Enter keeps adding. Life to-dos stay until checked off or taken down, whatever the day.
- **On a tag:** click the ring or Space to check off (the room's spark fires, done tags drop to the bottom), click the
  words or Enter to edit (the pad line follows), × or Delete to take down with undo, arrow keys move between tags.
- Data: a task carries `board: 'life'`; anything else is the cork. Life to-dos still show in the schedule's to-do tray
  and on the room's easel.

## Round 20: priority tags, 20-minute breaks, a fitted Today header (2026-12-21)

Val: "after the bullet generates let me tag it as HIGH, MED, LOW in red, yellow, green with a button … very easy to
navigate. The higher priority tasks should appear as the sticky notes near the top. When default adding tasks to
calendar, give 20 minute breaks between them."
- **The button:** every sticky note and life tag carries a small pill. Unset it is a hollow flag; set it is a filled
  pill with a dot and the word (HIGH red, MED yellow, LOW green), so colour is never the only cue. Click it (or press P)
  for three pills: click one to set it, click the set one again to clear it. Keys on a focused note or tag: 1, 2, 3 for
  high, medium, low and 0 for none. In the picker, arrows move, Enter picks, Escape closes. New tokens `--prio-high`,
  `--prio-med`, `--prio-med-ink`, `--prio-low`. A `!` in a pad line still means high.
- **Near the top:** setting a priority moves a cork note into its band (high the top row, medium the second, low the
  lower two), and layout places higher priorities first. Pegboard tags sort by priority under the not-done ones. The
  schedule tray and "plan all" also go high, medium, unmarked, low (anything due within a day still comes first).
- **Breaks:** "plan next" and "plan all" leave exactly 20 minutes between an auto-placed block and its neighbours.
  Dragging a block by hand is unchanged.
- **Header:** the sync chip moved into the page header beside the full-screen button, so the whole desk fits the window.
- **Life heading by default:** the pad always ends with a large bold `life` heading (a bare `life` line counts), so
  life to-dos have a place to go without typing the heading first. The caret lands above it.

## Round 20b: pond tags back on their floaters (2026-12-21)

Val: "the tags at the pond i fly out to are misaligned." The landing measured itself with `getBoundingClientRect`, which
includes the crossing's scale (the pond layer grows to 1.16× as it ripples away). A resize that landed mid-crossing
laid the pond out about 17% too big, so the canvas drew everything small toward the top-left while the tags hung
where the floaters should have been. It now measures the layer's own size (`clientWidth` / `clientHeight`) and
re-checks the size each time the pond comes back, so a window resized while in the room is picked up too.

## Round 20c: formula sheets only where Val has one (2026-12-21)

Val: "remove the formula sheet tabs you added. I only want it for pages that actually have the formula sheets (eg ee102a)."
Only EE 102A and PHYS 41 have formula sheets in the classes folder, so only those two folders show the sheet (the
"formula sheet" switch, the folder's second file, the label). The drafted sheets for CS 217, EE 180, EE 292A and
EE 272 are gone. Sheets are never saved to the browser, so nothing old can bring them back.

## Round 21: no grip or top corners on the planner (2026-12-21)

Val: "remove the arrows and draggy button at the top of all the planner tab/subtabs." The grip (the bar at the top
centre that moved the window) and the two top corner brackets are gone on every planner tab. The two bottom corners
stay, so the window still grows diagonally (the bottom-right one is the keyboard path: arrows grow or shrink, Home
makes it the smallest). A window moved off-centre by the old grip comes back centred; the smallest size is centred.

## Round 22: audit verdicts and the desk drawers (2026-12-21)

Val: "Use the office and my previous decisions to make informed decisions and implement or ignore." The Studio desk
went through the final audit against past rounds:

- **Done:** (1) schedule and scratchpad heights come from one `--pl-room` (the window less the header and padding), so
  neither scrolls the page on a laptop; (2) the scratchpad's dim text uses `--scratch-muted`, and `--scratch-dim` is gone;
  (3) text is 13 px or more everywhere (eyebrows, the sync chip, legends, counts, pills, the folder table), with the dense
  calendar grid labels at 11 px; (4) the phone room camera aims a little lower so the desk is in frame (the portrait
  still `room-still-portrait.jpg` should be re-shot to match); (5) on phone, a header that only has the expand button
  keeps it at the right, not stretched; (8) on phone the pond's planner tag sits higher, off the moon.
- **Left alone:** (6) the › in the nav stays put: Val kept it still in round 18. (7) the gold expand button and its
  new tab stay: chosen on purpose in round 15.

Val: "can we also have an archive button added to the low-medium-high priority tracking. Add archived tasks to the
drawers underneath the desk and then I am able to unarchive them and it adds them back to the list and sticky notes."

- **Archive** is a fourth button in the priority pills (a small drawer icon after a divider), or A on a focused note
  or tag. The note flies into its drawer, and its pad line leaves the list (its text is kept with it). Undo in the toast.
- **Drawers:** two walnut drawers under the desk, "school" (cork notes) and "life" (pegboard tags), each with a brass
  pull and a paper label with the count. Opening one slides a sage-felt tray up over the desk; Escape or a click
  outside closes it. Cards keep their colour and priority.
- **Unarchive:** the lift button on a card, or Enter / U. The note goes back on the cork in its priority's row (a
  tag back on the pegboard) and its line goes back into the pad, school lines above the `life` heading, life lines at
  the end of the life list.
- **Not added:** deleting from a drawer (the jar already does that) and naming drawers by course.
- Today's cork now sizes itself from `--pl-room` less the drawer row, so the desk and drawers fit at 1280×800 and 1024×768.

## Round 23: arrows switch tabs from anywhere (2026-12-21)

Val: "the arrows should move me from planner to today and along that bar even if im not tabbed onto that directly."
← / → used to work only with focus on the page, a title, the nav or a tab button. Now they work wherever focus is,
since nothing else on those pages uses them. They still stay out of the way in text (the pad, the scratchpad, inputs),
in the priority pills and colour swatches, and wherever ← / → already does something: moving a sticky note or a
block, stepping between pegboard tags or drawer cards, the calendar cursor, the window corner.

Val: "i also don't want to have the arrows move the folders around. it should be used for backtabbing to the hub only."
Folders on the notes shelf no longer move with the arrow keys (dragging still moves them; where a folder sits is
decoration, so it has no key path). On the shelf ← goes to the hub from anywhere. Inside an open class, ← / → still
step through its files, and ← from the first file goes back to the shelf, then the hub. This works inside the course page
too (the frame passes ← / → up unless its own text, video or script uses them).

Val: "can we also have that if the line ends in ' - high' or another priority tag that it uses this for flagging
priority. I also want to be able to have a neutral / no priority."

- **Line tags:** a pad line ending in ` - high`, ` - med` (`medium`, `mid`), ` - low` (`lo`) or ` - none` (`neutral`)
  sets that priority, like `!` sets high. The tag leaves the note's text; it may also sit just before a due day
  (`lab - high fri`). A hyphen inside a word (`follow-up`) isn't a tag. The note lands in its priority's row. Only typing,
  changing or removing the tag changes the priority, so a priority picked with the pills sticks until then.
- **No priority:** the pills gain a fourth, outlined `NONE` pill after HIGH, MED and LOW (0 still clears it too).

Val: "also add an undo all which is the inverse of plan all and removes all planned tasks on the current page."

- **Undo all** sits beside plan all in the schedule's to-do tray (a quiet outline next to the gold button). It takes
  every planned to-do on the day being viewed back off the grid into the tray. Blocked time, events, checked-off
  to-dos and weekly repeats stay. The status bar's undo puts them all back.

## Round 24: the schedule's to-dos show priority and group by colour (2026-12-21)

Val: "when showing the to-dos on the schedule tab, show the priority and also group them by color."

- **Tray:** the to-do tray groups its chips by colour, each group under its colour dot and a name when the group has
  one (the class code, `life`, or the category: homework, study, class, move, research, work). The group with the most
  urgent to-do comes first and each group keeps priority order. On a phone the tray stays one scrolling row, with
  just the colour dot between groups.
- **Day:** a scheduled to-do shows its HIGH / MED / LOW tag beside its time (a checked-off one drops it). Where blocks
  are tiny or the week columns are narrow, only the coloured dot shows.

## Round 25: letter keys for a class folder and the calendar (2026-12-21)

Val: "if im in a class folder, can e automatically expand the page and n automatically go to new tab?" and "on
calendar, have m go to month and w go to week."

- **Class folder:** E expands the course page (E again, or Esc, brings it back); from the formula sheet or links it
  switches to the course page first. N opens the course page in a new tab, the same as the "new tab" button; from the
  formula sheet or links it switches to the course page, and N again opens it once it has loaded (a browser only opens
  a tab right on the key press). Both work from inside the course page too. Space still expands as before.
- **Calendar:** M shows the month, W the week.
- None of these fire while typing or with Cmd / Ctrl / Alt held, so the browser's own shortcuts stay. The buttons say
  so to screen readers (`aria-keyshortcuts`) and in their tooltips.

## Round 26: two-finger swipes flip every time, both ways; E and Enter expand (2026-12-21)

Val: "the two finger scroll seems to only go from today>tomorrow. it should work to always flip to the next page and the
opposite direction should work to take me back. this should also be applied to the calendar. like google calendar."

A swipe flips one page, but the old code then waited for the trackpad to go quiet, and a Mac swipe keeps sending
fading momentum for up to a second. A quick second swipe, or a swipe back, landed inside that and was dropped. Now a
new swipe is spotted inside the momentum (the direction flips, or the movement speeds up again after fading), so every
swipe flips: the schedule a day at a time (back as far as today), the calendar a week (week view) or a month (month
view), each way. One long swipe with a long glide still moves only one page.

Val: "let's have "e" expand on the planner, schedule etc pages too", then "let's also have enter act as expand on both
the planner and notes pages".

E toggles the planner's full screen on every tab (today, schedule, calendar, scratchpad), as it already did for a class's
course page; Esc or E again brings it back, and switching tabs stays in full screen. Enter does the same on both pages,
but only when focus sits on the page itself (its title, the panel, nothing focused): on a button, link, folder, schedule
block or field Enter keeps its own job, so nothing that already used it changes. On Today and Scratchpad a plain E typed
from the title no longer jumps into the text (it's the full-screen key now); Shift+E still does. Not while typing, with
a modifier, or with another dialog open.

## Round 27: formula sheets are private, like the course pages (2026-12-21)

Val: "remove the formula sheets from the website these should be hidden like the course pages"

The PHYS 41 and EE 102A sheets moved out of the code (`src/pages/notes-sheets.js`, deleted) into
`content/<course>/formula-sheet.json`, which is gitignored like the course pages. The dev server serves them; the live
site downloads them from Val's private bucket only when Val is signed in, and Planner → sync chip → **upload course
pages** now uploads each sheet along with its page. Visitors see no formula sheet file in the folders and no switch
button. The sheet's cells only keep bold, sub and superscript tags when they load. The old sheets are still in the git
history of the public repo.

## Round 28: faster start, a page right under the header on phones, a schedule that fits the day (2026-12-21)

Val: "this site is slow to load. make it faster", then "optimize the website further. take your time. implement key
techniques." Also: "on mobile, there shouldn't be empty space between the header and what's populated", and "have the
space bar bring the sizing of the planner tab back to normal. also have the to-do bar be the same height as the today
bar for schedule. make the "today / schedule / planner" etc bar shorter so the full schedule fits on the screen by
default. I want to be able to see 7am to midnight".

Load (measured on the production build, desktop): nothing could paint for ~0.7 s while the 3D room was built; first
paint was ~0.99 s. Of that, ~0.6 s was the room's procedural textures (wood, plaster, rug, bouclé, tulle, moon) and the
window's fog haze, painted pixel by pixel on the main thread.
- The per-pixel recipes moved to `src/world/texpaint.js` and are painted by a small pool of module workers
  (`texworker.js`, up to 6), big ones split into bands across workers. The pictures are identical (checked pixel for
  pixel against the old code). Textures are returned at once and filled in when their pixels land; the world shows no
  frame and does no warm-up until `texturesReady()`, the pond's way in waits for it if clicked in the first instant, and
  the path tracer starts after it. A texture asked twice (bouclé) is painted once.
- The fog's droplets and runs are still placed at start-up in the same `rand()` order, so the fairy lights and everything
  after keep their look; they're cut into the haze when it lands.
- Result: building the room ~0.7 s → ~0.09 s, first paint ~0.99 s → ~0.22 s, room fully ready ~0.33 s.
- A service worker (`public/sw.js`, live site only, registered after load) keeps the hashed scripts for repeat visits
  (GitHub Pages only allows 10 minutes of browser caching); the page itself is always fetched fresh, so deploys show
  at once; it also works offline. `?nosw` removes it. Never touches planner sync or other origins.
- The pond's skater chunk (`ice`) is preloaded from the HTML (vite.config.js) instead of after the main script runs.

Phones: the planner and notes pages start right under the header (the planner under its sub-page strip) instead of 42%
down the screen.

Planner: the header bar is slimmer (smaller title, 36px full-screen button on mouse/trackpad, less padding above it). On
the schedule the to-do tray runs the full height of the day (a long list scrolls inside it), and the hours size
themselves so 7am–midnight fits with no scrolling (mouse and trackpad; touch keeps its taller, scrolling hours). Space,
with focus on the page itself, puts a resized planner window back to its normal size (like double-clicking a corner).


## Round 29: one swipe, one page; final audit (2026-12-21)

Val: "the two finger scroll is wayyyy too far for schedule and calendar. i want it to match google calendar where one
finger swipe = one switch to the next page", and "perform one final audit and optimize where possible".

Swipes: round 26 looked for a new swipe inside the old one's momentum, but momentum's events jitter, so one swipe often
read as two or three. Now a swipe flips one page and the rest of that gesture is ignored until it goes quiet. Two things
still count as a new swipe because momentum can't fake them: 40px pushed the other way, or, once the momentum has clearly
slowed, the (smoothed) speed climbing back to well over its low point. Checked with simulated trackpad gestures (four
styles, including jittery and long-momentum ones): every single swipe flipped exactly one day, week or month; a swipe back
mid-momentum flips back; five quick swipes 0.7s apart flip five. Not yet tried on a real trackpad.

Audit (desktop 1440, 1024 and phone 375; mouse, keyboard, an automated sweep for small text, unnamed controls, small
targets and sideways scroll):
- **Fixed:** the schedule's to-do tray showed a colour dot with no name when one colour held to-dos of different kinds
  (a study note and an EE 102A one are both lavender); it now names them ("study, EE 102A"), or "other".
- **Fixed:** on a phone the calendar's week title ("Mon, Dec 21") wrapped onto two lines; it's one line now.
- **Fixed:** touch hit areas reach 44px for the sync chip, + note, the scratchpad's new-note button and the planner /
  notes links (invisible pads, nothing looks different).
- **Clean:** no text under 13px outside the dense calendar grid, every control has a name, no sideways scroll.

Speed (production build, headless Chrome):
- The room's still picture (deep links, reduced motion, no WebGL) is WebP: 245 → 90 kB, portrait 127 → 47 kB, the JPEG
  kept for older browsers. The pictures look the same.
- Shaders: they're handed to the GPU while the textures paint and compiled in parallel (`precompile` in world.js), and
  every warm-up compile now targets the frames' render target. Before, the warm-up built a second set of programs made
  for the screen (tone-mapped) that were never used, and the courtyard rebuild compiled without the scene's lights.
  The first room frame's stall went ~0.3 s → ~0.1 s, and the pond's start-up stutter ~0.4 s → ~0.06 s.
- Left alone: the 3D bundle (760 kB, three.js plus the room, all needed for the first frame) and the phone's first pond
  paint (~1.4 s with a 4× slower CPU, mostly building the room before the pond draws). Drawing the pond first would mean
  restructuring main.js's start-up; worth it only if phones feel slow.


## Round 30: the schedule reads at a glance (2026-12-21)

Val: "review the schedule tab. improve the general feel, sizing, and macros" (taken as the page's overall layout).

Biggest problem: once round 28 shrank the hours to fit 7am–midnight (~27px an hour), most blocks lost their names. A
block's layout was picked by its minutes (≤30 short, ≤75 mid), which assumed 52px hours, so an 80-minute class showed
its time with the name clipped off the top, and lunch, gym or blocked time showed only a time.
- Blocks now pick their layout by their height on screen (planner.js `sizeCls`, measured at render and on resize):
  under 18px one small line, under 42px name and time on one row ("lunch  12:30–1:15pm"), under 66px name over time,
  else up to 3 lines. The week view keeps its old cutoffs (38px for its smaller names). On the schedule, names are 13px
  and a block is never under 16px, so a 15-minute one still reads (it may overlap the next quarter hour, like a
  calendar app).
- The layout: the date and ‹ › moved up into the header bar in place of the word "schedule" (the nav already says it;
  screen readers still hear "Schedule, today · Dec 21"), with now / free beside sync. The day panel is all hours now:
  hours go ~27px → ~30px at a 768px-tall window and ~37px at 900px, still 7am–midnight with no scrolling. Full screen
  uses its spare height too. The rail gets a gutter so 7am no longer collides with 8am, and marks 12am at the foot.
- Phone: the header is two rows (‹ › date · today, then now / free beside sync and full screen).
- Empty tray: "none" → "nothing left to plan".
- Fixed in passing (it was already there): pressing "today" dropped keyboard focus to the page; it stays on › now.
- Also fixed (already there): in the calendar's week view a 45-minute block squeezed its name by a pixel or two
  (mid blocks get 2px padding, times a 1.25 line height), and a scheduled to-do's check sat on the first letters of
  its name (the week column's narrow padding overrode the room left for it).

Checked at 1440×900, 1400×880, 1024×768, phone 375 and full screen, keyboard ‹ › today, with sample data in the
browser pane only. Lint and store tests pass.


## Round 31: cross off hard deadlines, and weekly events (2026-12-22)

Val: "add an easy feature for crossing off hard deadlines before they pass", then "there should additionally be a
second tab similar to hard deadlines for adding recurring events".

- **Crossing off.** Each row in the calendar's hard deadlines list has a round check in front (like a sticky note's).
  One click or Space crosses it off: the row moves under a quiet handwritten "done", faded and struck through, and focus
  follows its check. Clicking it again puts it back, so no separate undo is needed there. The room's "next deadline"
  card has the same check beside the countdown; it moves on to the next deadline and shows "✓ ~~name~~ crossed off ·
  undo" for 8 seconds. A done deadline stays on the month (faded stamp, struck) and the week (faded chip or flag line)
  so the record is still there, but it leaves everything that counts down: room card, spot text, wall calendar, ice
  constellation, today chip, schedule tray. Store: `done` = when (ms), `setDeadlineDone`.
- **Recurring.** The card now has two tabs, "hard deadlines" and "recurring"; the chosen one reads as the card's title.
  The recurring form: name, weekday toggles (today's is picked to start), start and end (the end follows the start and
  keeps the length last set, an hour at first), class, kind (event, class, study, rest). Typing a class code picks the
  class, like the deadline form. Adding makes one weekly block per weekday, starting this week, so it shows on the
  schedule and both calendars at once. The list groups each series ("Tue, Thu · 10:30–11:50am") with a × to remove the
  whole series and an 8-second undo. Blocks made weekly on the schedule with R show up there too.
- A weekly class event wears its class's colour on the schedule and week (`.pl-tb[data-kind=class][data-tint]`).

Checked at 1440×900, 1024×768 and phone 375 (no sideways scroll), the tab keys (← → Home End), add, remove + undo,
and the room card check + undo, with sample data in the browser pane only.


## Round 32: Canvas and Google Calendar in the planner (2026-12-22)

Val asked for their Canvas, Gradescope and Google calendars in the planner. Design and rules:
`docs/superpowers/specs/2026-12-22-calendar-sync-design.md`. Setup: `docs/calendar-setup.md`.

- **One way.** Into the hub only; nothing is written back. Gradescope has no feed, so Val types what Canvas is missing into
  their own Canvas calendar.
- **They look like everything else.** Canvas due dates join the hard deadlines and Google events join the schedule in their
  class's colour. No badge, no source label, no instructions.
- **The calendar decides when; Val decides the rest.** An imported block has no handle, → or ↻, and trying to move it says
  "set in google calendar". Renaming, deleting and crossing off work as usual and survive every sync.
- **Undo on hard deadlines.** Removing one leaves "~~name~~ removed · undo" in its place for 8 seconds, like the recurring
  tab. An imported deadline would otherwise be gone for good after one wrong tap.
- **The sync panel** gets a "calendars" section: a count for each, when they were last read, and "couldn't read it" in the
  error colour with the reason after it ("wrong user id", "link 2 didn't open"). The chip says "calendar problem" only after a day of failing.
- **Recurring tab:** a class that has ended leaves the list; its past weeks stay on the calendar.
- Fixed in passing (already there): the calendar week's date header covered part of the sync panel, and on a phone the panel
  ran 49px off the left edge.

Checked at 1440×900, 1024×768 and phone 375 with invented calendars and a pretend sign-in in the browser pane only: import,
a second sync that changes nothing, refused arrows and drags, rename, remove + undo, a failing calendar. Val then set up
Supabase and their real calendars loaded on the dev server the same night. Whether every class matched is still Val's to confirm.


## Round 33: Signing in to sync on a phone (2026-12-23)

Val: "on the phone, it won't let me sync … it tabs off to 'notes'". The page behind the sync panel was still active, and the
next field after the email was Today's Notes pad, so the keyboard's "next" went there. On phones that shrink the page for
the keyboard, the hub also fell into its desktop layout (it goes by the window's shape) and cut the panel off.

- **On a touch screen or a narrow window the sync panel is a sheet** at the top of the screen. The page behind is dimmed and
  off, and ×, a tap outside, Esc or going back closes it. On a computer it is still the small panel under the chip.
- **A press inside the panel no longer closes it.** Since round 20 moved the chip into each tab's header, the panel took any
  press on its own buttons for a press outside and shut before the button worked, on every screen size. On a phone the
  tap went to nothing, or to the page behind. Only the keyboard still worked. Found when Val said it "immediately close[s]".
- Its fields are 16px, so an iPhone doesn't zoom in, and the code box is ready to type in once the code is sent.


## Round 34: Canvas sync switched off (2026-12-23)

Val: "let's remove canvas sync now and ill sync it directly with my google calendar instead". The hub now looks at Google
only, and the panel lists Google only. Deadlines Canvas already brought in stay. The Canvas reader and its tests stay in
the code, unused, so it can come back (`SOURCES` in `src/calendars/index.js`).


## Round 35: Notes that disappeared (2026-12-24)

Val: "i had left a lot of notes on the github version that have now disappeared". Three ways the planner could put an old copy
over a newer one, each reproduced with invented notes. The first most likely took Val's: only the post-its that never had a
line on the pad were left.

- **The Notes pad never redrew.** When newer notes arrived from another device, an open page kept showing the old pad, and
  clicking out of it saved the old pad over the new one, with the sticky notes made from the missing lines. It redraws now,
  and only removes a sticky note when its line was deleted on that same page. Leaving the pad unchanged is no longer an edit.
- **The scratchpad** had the same gap for a note left open with the cursor in it.
- **Two tabs** each kept their own copy and saved all of it, so any change in an older tab dropped what the newer one had
  added. Tabs now read what's saved before writing, and follow each other (`refresh` in `src/store.js`, `catchUp` in
  `src/sync/sync.js`, tests in `tests/unit/tabs.test.mjs`).

A tab opened before this round still runs the old code until it's reloaded.


## Round 36: Newer words win when two devices edit at once (2026-12-24)

Val, after round 35: "this isn't even the most updated text … i just want this corrected for future". When two devices both had
unsent changes, the device that synced second kept its own copy of every line, so its old copy of a line replaced newer words
from the other, and lines deleted on one came back.

- Each browser now keeps the copy both sides last agreed on (`hub.v1.base`), so only what someone changed counts (`merge3` in
  `src/sync/merge.js`). A deletion stays deleted.
- If the same line or scratchpad note was rewritten on both, both versions stay: the other device's becomes a line or note of
  its own. On the same sticky note, the device that syncs second wins.


## Round 37: Canvas sync back on (2026-12-26)

Val added Canvas to Google Calendar, then: "i see it on the google cal but not on val's hub". Google doesn't pass on a calendar
that was added from a link, and the hub leaves out Google's all-day items, which is how assignments show there. So the hub
reads Canvas directly again, and its assignments arrive as hard deadlines, due at 11:59 pm when Canvas gives only a day.


## Round 38: X a note while it's open, and see an event's details (2026-12-27)

Val: "I should be able to X a post-it note when clicked on it. Make it easier to complete and delete a task", then "on the week
calendar, if I click on an event either have it expand or make a side bar where I can see details about the event."

- **Sticky notes and life tags.** The × showed only on hover and vanished once a note was open. Now × and ✓ are always there,
  larger, and work while the note is open: what was typed is saved first, and undo brings it back. × on a new note drops it.
- **Event card.** A click, tap or Enter on an event or hard deadline (week and schedule) opens a card beside it, or a sheet at
  the foot of a phone: time, repeat, class, place, description and link, with done, rename and delete. A second click, Esc or a
  press elsewhere closes it. Dragging, arrow keys and double-click to rename work as before.
- **Place, description and link** come from Google and Canvas and stay on that device (`src/calendars/details.js`,
  `hub.v1.calendar-details`), not in the synced planner. Signing out clears them. Descriptions are shown as plain words.


## Round 39: Search goes to the words, not only the note (2026-12-27)

Val: "when i search something in the notes app, i want it to not just print me to that note but also bring me to where the
word/phrase is used and highlight all instances for me to flip through."

- **In the list**, a found note shows the line with the words in it instead of its second line.
- **Opening it** scrolls to the first match, highlights every one and shows a bar with "1 of 5", ‹ › and ×. Enter, the arrow
  keys and ⌘G go forward, Shift+Enter and ⇧⌘G go back, and it wraps round. Esc or × ends the search and leaves the page there.
- **The highlights are painted over the note** (`src/find.js`, CSS Custom Highlight API), so nothing is added to what's saved
  or synced. A browser without that still scrolls and counts, with no colour.


## Round 40: Easier on the battery (2026-12-27)

Val: "Improve this website so it doesn't kill my battery." Measured first: the room drew 120 full frames a second on a MacBook
Pro, for as long as the tab was in view, also behind an open planner or notes page. One frame is cheap (about 4 ms of GPU
time), so the look is untouched; only how often it's drawn changed (`src/world/pace.js`).

- **Behind a page** the room settles about 4 seconds after you arrive and stops drawing. The pointer over the room itself wakes
  it, finishing a to-do wakes the window glow and the skater, and a changed to-do or deadline still shows on the easel and calendar.
- **The hub and the pond** idle at 30 frames a second, answer the pointer at 60, and stop after a minute without input, or
  within seconds of switching to another app. Motion slows to a stop and carries on from there, so nothing jumps.
- **Camera moves** still run at the screen's full rate.
- The browser now picks the graphics chip (the site used to ask for the fast one, which kept a second GPU on in older laptops).


## Round 41: Bullets like Google Docs (2026-12-27)

Val: "Incorporate an easy way of bullet pointing in the notes app like in google docs instead of apple notes."

- `- ` or `* ` starts a bullet, on any line. Backspace or ⌘Z straight after gives the dash back.
- Enter makes the next one. On an empty bullet it steps out a level, then ends the list. Tab and Shift+Tab move in and out, six
  levels deep: ● ○ ■.
- ⌘⇧8 and a new bar button turn bullets on or off for every selected line; ⌘⇧9 does the same for checklists (⌘⇧L still works).
  On a bullet, the bar also shows level buttons, since a phone has no Tab key.
- A bullet is a class on its line (`src/pages/scratch-lists.js`), so older notes and sync are unaffected.


## Round 42: Deleting a post-it deletes its line (2026-12-27)

Val: "when i delete a post-it, it should also remove the line associated with the post-it." The line used to stay on the pad, off
the board. Now sticky notes and life tags take their line with them, and undo puts it back where it was, still a bullet or ticked.
A line that has since become another note's stays.


## Round 43: Note folders, marks, and looking back (2026-12-30)

Val: the notes should work "like Onenote", with nested folders that are "VERY EASY" to add; a few icons for the text that "always live
at the bottom"; and "i want to be able to go back on the today tab for scheduling. if i didn't complete something, I should be able to
see what was planned yesterday".

- **Folders** sit in the notes list itself, any depth, not in OneNote's separate columns: fewer clicks, and it fits a phone. + folder →
  name → Enter; the + on a folder makes one inside it, and it's always in view. Drag to move, or "move to a folder" on a phone. Deleting
  a folder never deletes notes: they move up a level, with undo.
- **Marks** ★ ♥ ✓ ! ? ☀ ☾ ❄ ✿ → live in a bar at the foot of the note, with bullets and checklist. Plain characters, so they save and
  search like words. On a phone the bar rides above the keyboard.
- **Past days** on the schedule: ‹ goes back as far as a year. What wasn't done has a lantern edge and "→ today"; "move N to today" takes them all.
  Moving plans it again and leaves the old block, so yesterday still shows what yesterday was. Nothing else can be planned or dragged there.
- **Left from before.** A to-do planned on an earlier day and not done used to vanish from the tray for good. It now comes back at the top.

## Round 44: Fitness, a quilt that fills in (2026-12-30)

Val: "i want to stay consistent and see my month fill up", with the splits, how hard, and the weights in one place, apart from the
schedule. The top priority was easy: a couple of taps, also on a phone.

- **The quilt.** Of three looks (lit windows, a quilt, star stickers) Val picked the quilt: one patch a day. The fabric says what it
  was, the block says how hard: easy a plain square, medium a diamond in a square, hard a sawtooth star. Each fabric has its own
  print and a short word, so nothing rests on colour alone. Two workouts in a day are two triangles; small thread crosses count how hard.
- **Two taps.** "what did you do today?", then "how hard?". The second tap saves. Details are optional: "same again" copies last
  time's lines, "change" edits them. Cardio is one kind, and Val writes in which ("in the same way I write in the weights").
- **Empty days are plain linen.** No streaks, and nothing about missed days.
- **Its own place.** Val chose a pond door, a name in the top bar and an object in the room over a fourth planner tab: three taps from
  opening the site on a phone.
- **On the wall.** The first idea covered the chair ("I also want it smaller and not covering the full chair"), so it hangs under the
  calendar from a walnut rod, always this month. The purple throw stays on the chair.
- **On phones** the pond's fitness door floats at lower left and "notes" moved right to make room; the top bar's text is a little
  smaller so three names fit at 360 px.

## Round 45: The calendar's week is Sunday to Saturday (2026-12-30)

Val: "i want the calendar week page to always shown Sunday-Sat, not orient it to the current day." The week used to start at today. Now
it's the week today is in, like the month page, with the days already gone a little faded. A phone still opens on today, with the
seven days above it running Sunday to Saturday; "today" shows once you leave this week (or, on a phone, this day).

## Round 46: The marks get their colours (2026-12-30)

Val: "make the logos at the bottom colored like in onenote". Each mark at the foot of a note has its own colour (`--mark-*`), and keeps it in
the note. The note still saves plain characters: the colour is painted over them, so older notes get it too. A "!" or "?" typed in a
sentence stays ink; only the ones from the bar are coloured.

## Round 47: "to-dos", with today and all to-dos (2026-12-30)

Val: "change the "today" tab to "to-dos" and have a "today" and "all to-dos" subtabs like we have for the others switching between
subtabs of it". The switch is the calendar's week/month pill. The address stays `#planner/today`, so old links work.

- **today** is the desk as it was.
- **all to-dos** is the same desk with the notes put away: a school sheet and a life sheet, each with a line to add one, then "done" and
  "archived", folded. Order is the one "plan all" uses: late or due within a day, then priority, then soonest due.
- It's the same to-dos, so ticking, editing, deleting, priority and archiving show on the desk and in the pad too. One checked off here
  stays in place, crossed out, until the list is opened again.
- Deadlines stay in the calendar; they aren't in this list.

Also fixed: leaving the planner and coming back marked open note folders as closed while still showing what was in them.

## Round 48: Screenshots on a workout, and a Chinese folder (2026-12-30)

Val, on attaching screenshots to the fitness tracker: "i just want them to appear here where i can expand it" (under the workout, in the day's card).

- **"+ screenshot"** sits beside "change". Pick from photos (several at once), or paste on a laptop. Small under the workout; a tap opens
  one full size, with ‹ › between them, remove, and undo. Logging is still two taps.
- **Private.** They're kept on the device and copied to the private storage the course pages use, so there was nothing new to set up in
  Supabase. Never in the repo or the public site. Offline or signed out they wait on the device, and the open picture says so.
- The export file holds the workouts but not the pictures.
- **Chinese** is the seventh folder. It has no course page yet; links and deadlines work without one.

## Round 49: "all to-dos" comes out (2026-12-30)

Val: "remove the all to-dos. Let's keep just today but the to-do label is good."

- The tab is still called **to-dos** and shows the desk only; the today / all to-dos switch and its list are gone.
- The fix from round 47 for note folders stays.

## Round 50: note folders stay put (2026-12-31)

Val: "make sure the folders are being stored overnight it seems like they arent being saved" (the scratchpad's folders).

- Folders were saved. A tab or device still showing the site from before folders sees one as an empty "New Note" and throws it away when
  you click past it; signed in, that reached every device.
- Now only deleting a folder removes it. One that goes missing any other way is put back, with its notes still in it.
