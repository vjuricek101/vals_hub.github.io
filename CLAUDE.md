# personal_web

Personal website: an immersive night-themed landing page plus a Notion-like workspace with a more dynamic,
spatial interface. Status: **design phase** — no production code yet. Mockups live in `prototype/`.

## Read first

- `docs/design/brief.md` — palette, type, motifs, effects catalogue, product shape. Every visual decision traces here.
- `docs/office.md` — the agent office: who does what, handoffs, which skills each desk uses.

## The office (subagents in `.claude/agents/`)

| Desk | Agent | Owns |
|---|---|---|
| Studio | `creative-director` | Brief, tokens, mockup direction, design critique against the moodboard |
| Motion lab | `motion-engineer` | Canvas/WebGL/SVG effects, the shared rAF loop, perf + reduced-motion |
| Build floor | `frontend-engineer` | App shell, routing, components, landing implementation |
| Library | `workspace-architect` | Block/page data model, editor, persistence, sync |
| QA booth | `qa-reviewer` | Bugs, a11y, perf budgets — read-only reviewer, reports findings |

Flow: creative-director → (motion-engineer ∥ frontend-engineer ∥ workspace-architect) → qa-reviewer → fix → repeat.
Writers never edit the same files at once; parallel writers use separate git worktrees.

## Conventions

- Prototypes are throwaway: `prototype/**`, never imported by production code; they leave main once a direction is picked.
- Effects: one rAF loop, DPR ≤ 2, pause off-screen/hidden tab, static still under `prefers-reduced-motion`.
- Every interactive effect has a keyboard/no-pointer path.
- Colours only from the tokens in the brief.
- Run the mockups: `npx serve prototype` then open `/mockups/`.
