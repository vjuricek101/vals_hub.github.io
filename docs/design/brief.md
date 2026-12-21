# Design brief — "Lantern Night"

Source of truth for every agent in the office. Moodboard: `docs/design/moodboard/pinterest-board.jpg`.

> The feeling and motifs below still hold. For current token values, components, patterns and checklists, use
> `docs/design/system.md` (the palette here predates the pastels, the 3D room and the planner).

## The feeling

A cold, clear night seen from somewhere warm. Snow on a lantern path, gold light caught in frosted glass,
stars you could pick up off the sand. Quiet, a little magical, cozy rather than grand. The site should feel
*discovered* — things respond when you touch them, then settle back to stillness.

Read from the board:

| Motif | Board image | How it shows up on the site |
|---|---|---|
| Lantern-lit snowy path | ice tunnel, violet forest path | Landing depth layers; nav as hanging lanterns |
| Gold arcs on dark ice | skate-scratched ice, constellation swirl | Cursor leaves glittering gold trails that fade |
| Stars drawn on a fogged window | finger-drawn stars on glass | Fog-glass surfaces you wipe to read / reveal |
| Jars of light on a tree | heart-jar tree | Pages/collections as glowing jars |
| Fallen stars on a beach | gold stars in shallow water | Interactive "pick up a star" accents, pond |
| Rainy window, candle, desk | cozy rain window, "good things take time" | Workspace mood: warm desk inside, night outside |
| Moon over ink-wave sea | moon + stars + waves | Section dividers, hand-drawn star glyphs |
| Vintage NYC poster | Art-deco poster | Optional accent: deco type for headings/marquee |
| Dreamy moon doodles | kawaii sketch + `moodboard/dreamy-moon-doodles.png` | **Promoted in round 2:** glowing outlined line art — sleepy-faced stars, bubble planets, light jars, crescent moon, hanging mobiles — for the pond and interior details |

## Palette (tokens)

```css
--night-0:  #060a18;  /* deepest sky, page ground */
--night-1:  #0c1430;  /* navy */
--night-2:  #18214a;  /* indigo, raised surfaces */
--dusk:     #3b2b5e;  /* violet forest haze */
--dusk-glow:#c79ac4;  /* pink-violet horizon */
--frost:    #cdd8ec;  /* snow, primary text on dark */
--frost-dim:#8e9bb8;  /* secondary text */
--glass:    rgba(205,216,236,.10); /* fogged glass fill */
--lantern:  #f5c46a;  /* gold — the one accent */
--ember:    #e88f4a;  /* warm candle core, sparing */
--starlight:#fff3d2;  /* highlights, glints */
--sepia:    #8a7d72;  /* warm dusk taupe (round 2, interior/doodle light) */
--sepia-deep:#3a332f; /* warm shadow */
--cream:    #fbe7b5;  /* doodle glow */
```

Rules: night ground everywhere (the site is dark in both OS themes — it is a night subject). Gold is the only
accent; it means *light* and *interactive*. Violet is atmosphere, never UI chrome. No pure white, no pure black.

## Type

- Display: **Fraunces** (soft optical serif, storybook warmth) — 300–600, large, tight leading.
- Hand: **Caveat** — only for things "written in the fog" or margin notes.
- UI / body: **Manrope** — 15–17px body, 13px minimum.
- Optional deco accent: **Limelight** or **Poiret One** for one marquee moment (poster homage), never body.

## Motion & effects catalogue

All effects share **one rAF loop**, cap DPR at 2, pause on `visibilitychange` and when off-screen
(IntersectionObserver), and render a composed still frame under `prefers-reduced-motion: reduce`.
Never run per-frame canvas `filter` passes or animate CSS-filtered/blended elements (stalls phones).

1. **Fog glass** — a canvas over a sharp scene. Fill with frosted gradient + noise. Pointer strokes erase with
   `globalCompositeOperation='destination-out'` using a soft radial brush. Fog re-forms by repainting fog at
   very low alpha each frame. Heavy wipes spawn droplets that run down, clearing thin trails. Text/stars can be
   pre-"drawn" in the fog with a finger-stroke path.
   Cheaper alternative: blurred copy of the scene behind, sharp copy masked by the canvas.
2. **Pond / ripples** — low-res height-field wave sim (two buffers, damping ≈ 0.985) displacing a reflection
   texture; or expanding ring sprites when cheap is fine. Gold star-koi: boids (separation/alignment/cohesion)
   plus cursor avoidance; each fish is a spine of points so the body bends.
3. **Skate trails** — pointer path → Catmull-Rom spline drawn with `lighter` blending, glitter particles shed
   along it, fades over ~3s. Trails on links bend toward them (gravity well).
4. **Fireflies / starfield** — 2–3 parallax layers, twinkle by per-star phase, drift with pointer.
5. **Lanterns** — spring-damped sway on hover/scroll velocity; light bloom via pre-rendered radial sprite.
6. **Gravity void** (from motionin.design "Moments") — elements pushed radially from cursor with quadratic
   falloff; void lerps toward cursor.
7. **Glass loupe** (from motionin "Loupe") — SVG `feDisplacementMap` lens for previews; no backdrop-filter
   dependency.

References: koipond.hxlfed.com (calm pond, ripples, fish), motionin.design (ambient fields, physics, lenses),
abouthalf.github.io/foggy-mirror (wipe-to-clear fog).

## Product shape

1. **Landing** — one immersive first screen with a single primary interaction (wipe / ripple / carve), name,
   one line of intro, and a way into the workspace. Must be fully usable without the effect.
2. **Workspace** — Notion-like: pages made of blocks (text, heading, todo, image, embed, toggle, callout),
   slash menu, drag to reorder, nested pages. "More dynamic" than Notion: spatial/canvas view of pages,
   ambient motion, blocks as frosted-glass objects with physical hover response, page transitions that
   feel like moving through the night scene.

## Don'ts

- No neon, no purple-gradient SaaS look, no glassmorphism-by-default on every card (glass is earned: it should fog).
- No motion that loops attention-seekingly; ambient motion must be slow (> 6s cycles).
- No effect without a keyboard path and a reduced-motion still.
