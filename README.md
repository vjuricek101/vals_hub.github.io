# val's hub

A small night-time corner of the internet: a lamplit room with fairy lights and a fogged window over the city,
reached from a moon pond outside. Inside are a planner (scratchpad, today, schedule, calendar) and a shelf of
fluted-glass class folders, each holding a course page and a formula sheet.

**Live:** https://vjuricek101.github.io/vals_hub.github.io/

## Run it

```bash
npm install
npm run dev            # http://localhost:5173/
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run dev -- --host` | Same, reachable from a phone on the same Wi-Fi (only on a network you trust) |
| `npm run build` | Production build in `dist/` |
| `npm run preview` | Serve the build at http://localhost:4173/vals_hub.github.io/ |
| `npm run sync` | Copy course pages from `../../classes/` into `content/` (local only, never published) |

Routes: `#pond` (landing), `#hub`, `#planner/scratchpad|today|schedule|calendar`, `#notes/classes`, `#fitness`.

## Built with

- [three.js](https://threejs.org/) r170 for the room, the city and the pond.
- [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer) and [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) for the optional path-traced view (`?rt=1`).
- [Vite](https://vite.dev/) to build, deployed to GitHub Pages by GitHub Actions.
- Fraunces, Manrope and Caveat from Google Fonts.

Every texture is drawn in code at start-up. There are no image files.

## Privacy

The site is public and has no analytics. Course pages stay on Val's laptop; online, a folder shows a placeholder.
Planner data is stored in your own browser. If you sign in, it's mirrored to your own account, and the
database rules keep it readable only by you.

## Docs

`docs/production-plan.md` (the plan), `docs/design/brief.md` (look and feel), `docs/design/decisions.md`
(every design round), `docs/contract.md` (module interfaces).
