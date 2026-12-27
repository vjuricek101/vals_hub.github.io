# val's hub: production plan

Started 2026-12-20. This file turns `docs/handoff-prompt.md` into an ordered plan. Tick items as they land.
Each workstream ends with a browser check at desktop (1440), 1024 px and phone (375). Val approves each
commit, and nothing is pushed without that approval.

## Decisions (Val, 2026-12-20)

| Question | Answer | What it means for the build |
|---|---|---|
| Build setup | **Vite** | `package.json` at the repo root. three.js, three-mesh-bvh and three-gpu-pathtracer come from npm (pinned to the vendored versions) instead of `vendor/`. `npm run dev` serves the site, `npm run dev -- --host` serves it to a phone on the same Wi-Fi (network mode is opt-in because shared Wi-Fi exposes it), and `npm run build` writes `dist/`. |
| Planner data | **Synced across devices** | Offline-first: localStorage stays the cache, and a sync adapter mirrors it to a backend once Val signs in. Supabase is recommended (Postgres, row-level security, email magic link). The publishable key is public by design; RLS keeps each row private to its owner. Val creates the project (free tier) and turns off new sign-ups once Val's own account exists. No secrets in the client or the repo. |
| Course pages online | **Local-only in the repo, plus a private copy for Val** | `content/` stays gitignored. In dev, Vite serves it at `/content/`. Online, signed-in Val sees each page from a private Supabase Storage bucket (`course-pages`, owner-only RLS; Val uploads from the dev server). Everyone else sees a calm "this page is private" card. The formula sheets follow the same path (`content/<course>/formula-sheet.json`, uploaded with the page) and are hidden from everyone else too. (Updated 2026-12-21, round 27.) |
| Domain | **github.io** | Base path `/vals_hub.github.io/`. |
| Analytics | **None** | |

## Target layout (after workstream 1)

```
index.html            the app entry (was prototype/world/index.html)
src/                  app code (was prototype/world/src/)
public/               favicon, app icons, OG image, 404.html, robots.txt
content/              local course-page copies (gitignored, served only by the dev server)
tools/sync-courses.sh copies course pages into content/
tests/                Playwright
docs/                 brief, decisions, office, this plan
vite.config.js, package.json, .github/workflows/deploy.yml
```

The prototype is kept as the local tag `prototype-final` (pushed only with Val's OK) before anything is deleted.

## Workstreams

### 1. Graduate the prototype
- [x] Tag `prototype-final`. Work on the branch `production`.
- [x] Move `prototype/world/` to the repo root with `git mv`. Delete `prototype/mockups/`, `ice-concepts.html`, `dev/`, `vendor/` and the redirect `index.html`.
- [x] Vite: npm deps pinned to the vendored versions, the BVH worker through `?worker`, `content/` served by the dev server from the project root (no middleware needed), course URLs from `import.meta.env.BASE_URL`, the page-CSS `HEAD` probe replaced by bundled CSS imports, `appType: 'mpa'` so a missing course page is a real 404, and the Pages deploy workflow (it has to land before this branch reaches `main`, since Pages currently serves the raw branch root).
- [x] Remove the PROTOTYPE headers, the `.sample-tag` chips and dead CSS (`.nt-paper*` except the sheet footer, `.nt-b-*`), plus unused tokens.
- [x] Rewrite `CLAUDE.md` (status, run commands, layout) and write a real `README.md`.
- [x] Check: every route renders at the three sizes, no console errors, `npm run build && npm run preview` matches dev.

### 2. Data, privacy, empty states, sync
- [x] Store: drop the sample tasks, deadlines, blocks and pad. The real clock replaces the pinned sample day. First-run empty states ("add your first deadline").
- [x] Versioned keys (`hub.v1.*`), a migration from the round-5 keys, JSON export/import in the planner.
- [x] Hub deadline states: none, under an hour, overdue, later today, very long titles. A one-second tick while the tab is visible, through the shared loop.
- [x] Sync: `src/sync/` adapter behind the same store API (email-code sign-in, pull, push with debounce, server-stamped versions with a stale-write check, merge by id on conflict, realtime, offline handling). SQL schema and RLS policies in `supabase/schema.sql`. The public URL and publishable key live in `src/sync/config.js`, so there's no env setup.
- [x] Supabase set up by Val (2026-12-20). Verified end to end between two browsers: upload, live updates (~4 s), first sign-in merge, same-moment edits on both (both kept), deletes, scratch notes. Anonymous reads and writes are refused.
- [x] Val turned off new sign-ups (Authentication → Sign In / Providers), 2026-12-20.
- [ ] Calendar sync (round 32): Canvas and Google Calendar into the planner. Built, set up by Val, and loading their real calendars on the dev server (2026-12-22). Live since 2026-12-22. Canvas switched off 2026-12-23, back on 2026-12-26. Left: Val checks the classes and times.
- [x] Deadlines are real data: add from the calendar's "hard deadlines" card (the class is picked from the title), remove from a selected deadline.

### 3. Content pipeline
- [x] `sync-courses.sh` writes to `content/` and runs as `npm run sync` (manual, by design: the pages stay local). All six classes copy.
- [x] Online placeholder card with a button to the formula sheet; no request for `content/` online. The course-page iframe is built with its doc and `loading="lazy"`, so it loads only once it is on screen.
- [x] Study-page rules hold: the formula sheets are light, table-style (Formula / Rule · Intuition · Application · Example / Check), one block at a time, with the indented ↳ therefore. The six synced course pages are light (#FBFBFD) with concept maps; they are edited in `classes/`, not here.

### 4. UI polish
- [x] Hub: name and pill line up (2 px apart), scrim behind the deadline, hover and focus on every deadline state (the "nothing due" state got one).
- [x] Nav pill: active and current states, the phone sub-page strip; touch targets are 44 px or taller.
- [x] Planner: ← / → wrap, type-to-write, and no tab switching inside inputs, the week grid or the pad (checked by keyboard).
- [x] Notes: folder hover and open, tidy and drag, the course page ⇄ formula sheet switch (checked; the tidy timer now matches its transition).
- [x] Pond: entry into the room works and lands on the hub. Refining the motion itself moves to workstream 5.
- [x] Everywhere: every stylesheet colour comes from `src/tokens.css` (146 page colours moved there at exact values, checked by a computed-colour diff of nine page states; `npm run lint:colours` keeps it that way). One duration scale (`--dur-fast` … `--dur-scene`) and named easings for every CSS transition and animation. A page that fails to load shows a retry card; a tab open across a deploy reloads once. Favicon, Apple touch icon, share image (`og.jpg`, 1200×630) with Open Graph tags, and a 404 page.

### 5. Lighting and 3D (motion-engineer)
- [x] Lighting (round 14, Val picked C): the lamp throws a pool on the desk, every fairy bulb washes the wall or ceiling behind it (`src/world/glow.js`), contact shadows baked once ground the furniture and desk things (`src/world/contact.js`), less fill so the corners go dark and warm. Candle flicker already drives its light. Sharper angled textures (anisotropic filtering).
- [x] Tone mapping trial: Val picked Neutral over ACES and AgX (round 13). The pond's compensation in `outside.js` is now an exact inverse of Neutral, so the hand-off still matches the canvas (only the hottest lantern cores, under 0.1% of the pond, can't be matched: Neutral desaturates them). A grade LUT waits for the look pass.
- [ ] Selective bloom on emissives only: not needed so far (only bulbs, flames and glints pass the threshold); revisit if a lit surface starts to glow.
- [ ] Path tracer: firefly clamp, denoise, sample target, clean crossfade. Stays off on phones, coarse pointers and reduced motion.
- [x] Window (round 14): raindrops read as water (bigger beads, each with a bright crescent and a glint on an additive layer), the moon is a moon again (dimmer, so bloom and fog don't melt it, and raised clear of the transom). A room reflection was left out: not worth its cost behind the fog.
- [ ] Fluted folders: crisp labels done (anisotropic filtering). Refraction edges and a pointer glint left out for now: the folders are small on screen and sit behind the notes panel.
- [ ] Life: candle flicker drives light intensity, fairy twinkle, tulle sway, chair idle. No motes.
- [x] Phones and safety: two quality tiers (`src/world/quality.js`; phones get pixel ratio 1, flat glass instead of a refraction pass, 512 px hard shadows, quarter-res bloom, 2× MSAA) and a frame-time governor; WebGL context loss and restore; a still picture of the room (landscape and portrait) while the 3D loads on deep links, after a graphics crash, and as the no-WebGL fallback (`src/world/still.js`) that keeps the pond, planner and notes usable.
- [ ] Perf, still to do: KTX2 textures; budgets (60 fps on an M1, 30 fps on a mid-range phone) need a real phone to measure; once the governor has lowered the pixel ratio, the 3D pond is a little softer than the 2D pond at the hand-off; re-shoot the stills (`public/room-still*.jpg`) after the look pass (their calendar shows December 2026).
- [ ] Carried over from workstream 4: canvas and WebAnimations colours and timings in JS (pond, landing, planner flourishes) onto the token and duration scales; the pond → room motion.

### 6. Accessibility (qa-reviewer after every workstream)
- [ ] Keyboard paths for every hotspot, focus rings, skip link, landmarks and labels, AA contrast over the scene, reduced motion and `prefers-contrast`.

### 7. Tests, CI, deploy
- [ ] Playwright smoke and visual tests at three sizes (routes, planner keys, type-to-write, folder switch, deadline states, no console errors).
- [ ] Actions: lint, test, build, deploy to Pages via the Actions source (in `.github/workflows/deploy.yml`; Val switched Pages to "GitHub Actions" on 2026-12-20). Still to add: broken-link check.
- [ ] Lighthouse: Accessibility 100, Best Practices ≥ 95, Performance ≥ 85 on desktop. Safari, Chrome, Firefox, iOS Safari.

### 8. Launch
- [ ] Meta tags, favicon, OG image, final pass on `docs/design/decisions.md`, Val's sign-off on hub, planner, notes and pond.

## Merge gate

`production` merges to `main` only after workstreams 2 and 3 land (no sample data online, the friendly course-page placeholder)
and after Val switches Pages to the "GitHub Actions" source. Merging earlier would publish made-up deadlines, or a blank
site, because Pages still serves the raw branch root.

The gate is met as of 2026-12-20: workstreams 2 and 3 are in, and Pages uses the Actions source. Each push to `main`
now runs the colour check and the store tests, then builds and deploys.

## Needs Val along the way
- Approve each commit and push.
- Workstream 2: ~~create the Supabase project and sign in once~~ (done). ~~Turn off new sign-ups~~ (done). ~~Re-run `supabase/schema.sql` for the class links slice~~ (done). Calendar sync: the steps in `docs/calendar-setup.md`, before it goes live.
- Workstream 7: ~~switch GitHub Pages to the Actions source~~ (done).
- Sign-off on each page in the browser.
