# The office

A five-desk studio of Claude subagents (definitions in `.claude/agents/`). The main Claude session is the
**producer**: it takes your request, hands work to desks, merges results, and asks you for decisions.

```
                 ┌──────────────────────── window: the night outside (moodboard) ───────────────────────┐
                 │                                                                                       │
   you ──► PRODUCER (main session)                                                                       │
                 │                                                                                       │
        ┌────────▼─────────┐        direction + tokens         ┌───────────────────┐                     │
        │  STUDIO          │ ─────────────────────────────────►│  MOTION LAB       │ effects modules     │
        │  creative-       │                                   │  motion-engineer  │──────┐              │
        │  director        │──────────┐                        └───────────────────┘      │              │
        └──────▲───────────┘          │                        ┌───────────────────┐      ▼              │
               │ critique             ├───────────────────────►│  BUILD FLOOR      │◄── mounts effects   │
               │                      │                        │  frontend-eng.    │                     │
        ┌──────┴───────────┐          │                        └─────────┬─────────┘                     │
        │  QA BOOTH        │◄─────────┼──────── code to review ──────────┤                               │
        │  qa-reviewer     │          │                        ┌─────────┴─────────┐                     │
        │  (read-only)     │          └───────────────────────►│  LIBRARY          │                     │
        └──────────────────┘                                   │  workspace-arch.  │                     │
                                                               └───────────────────┘                     │
                 └───────────────────────────────────────────────────────────────────────────────────────┘
```

## Loop

1. **Brief**: producer + `creative-director` turn your request into a direction (variants are structurally different).
2. **Build**: `motion-engineer`, `frontend-engineer`, and `workspace-architect` work in parallel on separate
   files. For real code, each writer works in its own git worktree (`superpowers:using-git-worktrees`).
3. **Review**: `qa-reviewer` finds bugs, a11y and perf problems; `creative-director` critiques the look.
4. **Fix**: findings go back to the desk that owns the file. Repeat 3–4 until QA comes back clean.
5. **Decide**: you pick; the decision goes in `docs/design/decisions.md`; losing prototypes leave main.

## Contract-first parallel builds (used in round 3)

When several desks build one connected thing, the producer first writes a `CONTRACT.md` with the interfaces,
the events and who owns which file, plus the shared `store.js` and `tokens.css`. Then each desk builds only its
own files and tests them on its own `dev/` harness. QA then hunts the **seams**: missing events, unused
fields, leaks across mount and unmount. One integration fixer, not the separate desks, applies the cross-file fixes.
See `prototype/world/CONTRACT.md`.

## Calling a desk

In a new Claude Code session in this repo the agents load automatically — ask for them by name:
"have the motion-engineer build the fog glass", "send this to qa-reviewer".

## Skills per desk

Each desk's own file says which skill to call and when; that is the list to edit. A desk can only call skills if its
`tools:` line includes `Skill` (until 2026-12-27 none did, so the names in their instructions did nothing).

| Desk | Skills |
|---|---|
| Studio | `design-taste-frontend`, `ui-ux-pro-max:ui-ux-pro-max`, `ui-ux-pro-max:design-system`, `design:design-critique`, `design:design-handoff`, `taste-copywriting`, `humanizer:humanizer` |
| Build floor | `ui-ux-pro-max:ui-styling`, `ui-ux-pro-max:ui-ux-pro-max`, `taste-copywriting`, `superpowers:test-driven-development`, `superpowers:systematic-debugging`, `run` |
| Motion lab | `mattpocock-skills:diagnosing-bugs`, `ui-ux-pro-max:ui-ux-pro-max`, `superpowers:test-driven-development`, `superpowers:verification-before-completion` |
| Library | `mattpocock-skills:domain-modeling`, `mattpocock-skills:codebase-design`, `mattpocock-skills:tdd`, `superpowers:systematic-debugging`, `ui-ux-pro-max:ui-ux-pro-max` |
| QA booth | `design:accessibility-review`, `ui-ux-pro-max:ui-ux-pro-max`, `security-review`, `superpowers:verification-before-completion` |

The producer (main session) keeps the ones that plan, start other agents or finish a branch: `superpowers:brainstorming`,
`mattpocock-skills:prototype`, `superpowers:writing-plans`, `superpowers:subagent-driven-development`, `code-review`,
`superpowers:finishing-a-development-branch`.

No desk makes logos, banners, slides or brand kits, so `ui-ux-pro-max:brand`, `:design`, `:banner-design` and `:slides`
have no desk.
