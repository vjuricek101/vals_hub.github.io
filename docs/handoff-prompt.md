# Handoff prompt: val's hub, from prototype to production

> Historical (2026-12-20): this is the brief that started production. Paths below are the prototype's. The live plan is `docs/production-plan.md`.

Paste everything below the line into `/mattpocock-skills:handoff` (or give it to a fresh session as its first message).

---

Take **val's hub** from a working prototype to a finished production website. Plan the work, ask Val the open decisions first, then carry it out workstream by workstream, checking each one in the browser before moving on.

## What exists today

- **Repo:** `vjuricek101/vals_hub.github.io` (public). Local checkout: `/Users/vjuri/Documents/stanford/claude/website/personal_web`. Work branch `design/office-and-mockups`; `main` is the same commit and is what's live.
- **Live:** GitHub Pages from `main`, root folder: https://vjuricek101.github.io/vals_hub.github.io/. A root `index.html` forwards to `prototype/world/` and keeps the `#route`; `.nojekyll` is set.
- **Run locally:** `cd personal_web/prototype && python3 -m http.server 5191 --bind 127.0.0.1`, then open http://127.0.0.1:5191/world/index.html.
- **Stack:** no-build ES modules in `prototype/world/`, three.js r170 vendored through an import map (`vendor/`), plus three-gpu-pathtracer and three-mesh-bvh. One rAF loop (`world.tick`), DPR ≤ 2, pause when hidden, reduced-motion fallbacks. Hash router in `src/main.js`.
- **Pages (routes):**
  - `#pond`: the landing, a 2D moon pond / city rink with door tags. The top chrome is hidden there.
  - `#hub`: the cozy 3D room. The homepage shows the lamplit "val's hub" name (top-left), a dark-glass nav pill (top-right), and only the **next deadline**, as type, bottom-left.
  - `#planner/scratchpad|today|schedule|calendar`: in that order. ← / → step through the tabs. Landing on a tab leaves focus on its title, and typing a letter on Today or Scratchpad jumps into that view's text.
  - `#notes/classes|notes`: a shelf of six **fluted-glass** class folders (three a row). Each folder holds only the **course page** and the **formula sheet**. Course pages are copied into `prototype/world/content/` (gitignored) by `tools/sync-courses.sh` from `/Users/vjuri/Documents/stanford/claude/classes/`. Formula sheets are private too (round 27): `content/<course>/formula-sheet.json`, uploaded with the course pages.
- **Read first:** `CLAUDE.md`, `docs/design/brief.md` (palette, type, motifs), `docs/design/decisions.md` (every round and why), `docs/office.md` and `.claude/agents/*.md` (creative-director, motion-engineer, frontend-engineer, workspace-architect, qa-reviewer), and `prototype/world/CONTRACT.md`.
- **Design canvas:** https://claude.ai/artifact/AmPeC476ikQwD6mKocuDvC. The "Picked" board is the current homepage.

## Ask Val first (these block the plan)

1. **Build setup:** keep no-build ES modules, or move to Vite (hashed assets, minification, a dev server, an easy Actions deploy)?
2. **Where planner data lives:** browser-only (localStorage, with export/import), or synced across devices (needs auth and a backend, such as Supabase or Firebase)? The site is public, so nothing personal may be committed or served.
3. **Course pages on the live site:** publish them (about 50 MB, mostly PHYS 41 clips; would need Git LFS or external video hosting), or keep them local-only with a friendly placeholder online?
4. **Domain:** keep the github.io URL, or set up a custom domain?
5. **Analytics:** none, or a privacy-friendly option?

## Workstreams (in order; each ends with a browser check at desktop, 1024 px and phone)

### 1. Graduate the prototype
- Move `prototype/world/` to the production location (for example `app/` or the repo root) and drop the root redirect if the app moves to the root. Remove `prototype/mockups/`, `ice-concepts.html`, `dev/` and other throwaway files from `main` (CLAUDE.md says prototypes leave main once a direction is picked). Keep a tag or branch of the prototype.
- Remove "PROTOTYPE" headers, the "SAMPLE CONTENT" / "sample data" chips, and dead code: the note-paper renderer CSS (`.nt-paper*` except the sheet footer, `.nt-b-*`) and any unused tokens.
- Update `CLAUDE.md` (it still says "design phase, no production code") and write a real `README`.

### 2. Data, privacy and empty states
- Replace the sample deadlines, tasks and schedule in `store.js` with a first-run empty state ("add your first deadline"). Version the localStorage keys and add export/import (JSON).
- Hub deadline states: none, under an hour, overdue, very long titles, and a deadline later today. The countdown must keep updating while the tab is open.
- If Val picks sync, add auth and a backend behind the same store API. Never ship secrets in the client.

### 3. Content pipeline
- Turn `sync-courses.sh` into a build step (or keep it manual, per Val). Show a clean online placeholder when a course page isn't published. Lazy-load the course-page iframe.
- Keep the study-page rules: light mode, a concept map, one section at a time, "therefore" on its own indented line.

### 4. UI polish
- **Hub:** spacing and baseline alignment between the name and the pill. Scrim strength over bright parts of the room. Hover and focus states for the deadline link.
- **Nav pill:** active and current states, the sub-page strip on phones, and touch targets of at least 44 px.
- **Planner:** tab-switch transitions, ← / → wrap, and type-to-write. Confirm arrows never fire while typing, in the calendar grid, on blocks, or in lists.
- **Notes:** the fluted-glass folders (Val likes them). Folder hover and open animation, tidy/drag, and the course page ⇄ formula sheet switch.
- **Pond landing:** entry transition into the room.
- **Everywhere:** colours only from tokens; one easing and duration scale; loading, empty and error states; a favicon and app icon (currently a 404); an OG image; a 404 page.

### 5. Lighting and 3D effects (motion-engineer)
- **Lighting rig:** cool moonlight key from the upper left; warm lamp and candle fill from the lower right; fairy lights as the rim. Use physically plausible intensities. Add soft contact shadows / AO under the desk, chair and rug, and check shadow bias. Make the raster view match the path-traced rest frame (a light probe or baked lightmaps) so the switch is invisible.
- **Tone mapping and grade:** try AgX or Neutral instead of ACES. If it changes, update the pond's inverse-ACES compensation in `outside.js` so the 3D pond still equals the 2D canvas. Add a subtle colour-grade LUT.
- **Bloom:** apply it only to emissives (fairy lights, candle flame, lamp bulb, city windows, moon), not the whole frame.
- **Path tracer (`src/world/rt.js`):** Val dislikes grain and orange speckles. Clamp fireflies, denoise, set a sample target, and keep a clean crossfade. It stays off on phones, coarse pointers and reduced motion.
- **Window:** fog-glass condensation, raindrops with refraction, moon and stars, city parallax, and a faint reflection of the lamp-lit room in the glass at night.
- **Fluted glass folders:** real refraction of the files behind the flutes (an SVG displacement map or WebGL), a light chromatic edge, and a specular glint that follows the pointer. Label text stays crisp.
- **Life:** candle flicker drives its light's intensity; fairy-light twinkle; tulle sway; chair idle sway. **No floating dust motes** (Val removed them in round 5).
- **Performance tiers:** detect the GPU tier and pick a quality preset (shadows, bloom resolution, path tracing). Compress textures (KTX2/Basis). Keep the merged static meshes. Budgets: 60 fps on an M1 laptop, 30 fps on a mid-range phone. Show a poster image for first paint while WebGL loads, and handle WebGL context loss.

### 6. Accessibility (qa-reviewer after each workstream)
- Keyboard paths for every 3D hotspot, visible focus rings, a skip link, and landmarks and labels.
- Text contrast over the 3D scene meets WCAG AA. Respect `prefers-reduced-motion` (static stills) and `prefers-contrast`.

### 7. Testing, CI and deploy
- Playwright smoke tests: every route loads; ← / → planner tabs; type-to-write; open a folder and switch course page ⇄ formula sheet; deadline countdown states; no console errors. Add visual-regression screenshots at the three sizes.
- GitHub Actions: lint, test, build, then deploy to Pages through the Actions source (instead of serving the branch root). Add a broken-link check.
- Lighthouse targets: Accessibility 100, Best Practices ≥ 95, Performance ≥ 85 on desktop. Test Safari, Chrome, Firefox and iOS Safari.

### 8. Launch
- Custom domain and HTTPS if chosen, meta tags, favicon, OG image, and a final pass on `docs/design/decisions.md`.

## Rules to keep
- **Val's preferences:** cozy, human, not AI-generic. No sticky-note look on the homepage. No floating motes. No grain. Light-mode study pages.
- **Engineering:** one rAF loop, DPR ≤ 2, pause when hidden, a static still under reduced motion. Every interactive effect has a keyboard path.
- **Git:** commit and push only when Val approves each one. Never commit personal data or secrets. The repo and site are public.
- **Process:** writers never edit the same files at once; parallel writers use separate git worktrees. Flow: creative-director → (motion-engineer ∥ frontend-engineer ∥ workspace-architect) → qa-reviewer → fix → repeat.

## Done means
The site is live from a build of `main`, with no prototype or sample content. It passes the Playwright suite and the Lighthouse targets, looks right at desktop, 1024 px and phone in Safari and Chrome, and Val has signed off on the hub, planner, notes and pond in the browser.
