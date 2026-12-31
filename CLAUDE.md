# personal_web: val's hub

Val's personal site: a lamplit 3D room at night (three.js), entered from a 2D moon pond, holding a planner,
a shelf of class folders and a fitness quilt. Live at https://vjuricek101.github.io/vals_hub.github.io/ (public repo, public site).
Status: **in production work**. The plan and its progress live in `docs/production-plan.md`.

## Read first

- `docs/production-plan.md`: decisions (Vite, synced planner, course pages local plus a private copy, github.io, no analytics) and the workstreams.
- `docs/design/brief.md`: the feeling and motifs. Every visual decision traces here.
- `docs/design/system.md`: tokens, components, patterns, z-index layers, checklists (adding a note colour, verifying a change).
- `docs/design/decisions.md`: every design round and why. Add to it when Val decides something.
- `docs/contract.md`: module interfaces, store shape, events, file ownership.
- `docs/office.md`: the agent office (desks, handoffs, skills).

## Run

- `npm install`, then `npm run dev` → http://localhost:5173/ (`#pond`, `#hub`, `#planner/today`, `#notes/classes`, `#fitness`).
- Phone on the same Wi-Fi: `npm run dev -- --host`. Opt-in only: on shared Wi-Fi anyone on the network can open it.
- `npm run build` → `dist/` (base `/vals_hub.github.io/`), `npm run preview` → http://localhost:4173/vals_hub.github.io/.
- `npm run sync` copies Val's course pages from `../../classes/` into `content/` (gitignored, dev server only). Then
  Planner → sync chip → **upload course pages** (dev only) puts a private copy in Supabase Storage for the live site.
- Debug switches: `?rt=1` path tracing, `?reduced` reduced-motion path, `?fresh` resets planner data, `?q=low|high` quality tier, `?webgl=0` the no-WebGL still.
- Store tests: `npm run test:unit`. Colour and token checks: `npm run lint` (`lint:colours` + `lint:tokens`). Planner sync setup (Supabase): `docs/sync-setup.md`.
  Canvas and Google Calendar into the planner: `docs/calendar-setup.md`. The feed links live only in Supabase's secrets.

## Layout

`index.html` entry · `src/main.js` hash router + nav · `src/world.js` renderer, camera, post, the one rAF loop ·
`src/world/*` room, outside, fog glass, fairy lights, path tracer · `src/pond.js`, `src/landing.js`, `src/ice.js` the pond ·
`src/pages/*` hub, planner, notes, fitness (each page imports its own CSS) · `src/fitness.js` + `src/cloth.js` workout rules and the quilt's cloth · `src/store.js` shared state + persistence · `src/calendars/` Canvas and Google feeds → planner ·
`src/tokens.css` design tokens · `public/` static files (`prototype/world/` there redirects old bookmarks) · `tools/` scripts.

## The office (subagents in `.claude/agents/`)

| Desk | Agent | Owns |
|---|---|---|
| Studio | `creative-director` | Brief, tokens, direction, design critique against the moodboard |
| Motion lab | `motion-engineer` | WebGL/canvas effects, the shared rAF loop, perf + reduced motion |
| Build floor | `frontend-engineer` | App shell, routing, components, pages |
| Library | `workspace-architect` | Data model, persistence, sync |
| QA booth | `qa-reviewer` | Bugs, a11y, perf budgets (read-only, reports findings) |

Flow: creative-director → (motion-engineer ∥ frontend-engineer ∥ workspace-architect) → qa-reviewer → fix → repeat.
Writers never edit the same files at once; parallel writers use separate git worktrees.
Each desk's file says which skill to call when. Skills advise: `docs/design/brief.md`, `src/tokens.css` and the rules below
outrank them. The site is plain JS and CSS, so take a skill's reasoning and write it that way (no React, Tailwind or shadcn).

## Rules

- Public repo and site: never commit personal data, planner contents or secrets. `content/` and `.env*` stay ignored.
- Commit and push only when Val approves each one.
- Val's taste: cozy, human, not AI-generic. No sticky-note look on the homepage, no floating motes, no grain. Study pages are light mode.
- Effects: one rAF loop (`world.tick`), DPR ≤ 2, pause when hidden, a static still under `prefers-reduced-motion`. The loop
  is paced to spare the battery (`src/world/pace.js`): 30 fps at rest, nothing at all behind a page.
- Every interactive effect has a keyboard path. Colours only from `src/tokens.css` (`color-mix()` for transparency), timings from its `--dur-*` and easing tokens (`npm run lint` checks both).
- Check every change in the browser at desktop, 1024 px and phone before calling it done.
- Throwaway mockups live on their own branch, never in `src/`. The round 1–11 prototype is the git tag `prototype-final`.
