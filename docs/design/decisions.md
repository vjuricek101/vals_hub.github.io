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
