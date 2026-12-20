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

Installed skills that pull their weight here. The `skill-router` only indexes `~/.claude/skills`
(document skills), so these plugin skills are listed by hand.

| When | Skill | Desk |
|---|---|---|
| Before building the real site: turn ideas into a spec | `superpowers:brainstorming` | producer, studio |
| Comparing several visual directions quickly | `mattpocock-skills:prototype` (UI branch) | studio, build |
| Critiquing mockups and screens | `design:design-critique` | studio |
| Locking tokens and components | `design:design-system` | studio |
| Specs a dev can build from | `design:design-handoff` | studio → build |
| Microcopy, empty states, the intro line | `design:ux-copy`, `humanizer:humanizer` | studio |
| Block/page vocabulary, ADRs (editor engine choice) | `mattpocock-skills:domain-modeling` | library |
| Turning the spec into tasks | `superpowers:writing-plans` | producer |
| Running those tasks with fresh agents per task | `superpowers:subagent-driven-development` | producer |
| Editor operations, routing logic | `superpowers:test-driven-development` / `mattpocock-skills:tdd` | library, build |
| Jank, effect glitches | `superpowers:systematic-debugging` | motion lab |
| Seeing the real app running | `run` | build, QA |
| Bug hunting on a diff | `code-review` (`/code-review`), `superpowers:requesting-code-review` | QA |
| Accessibility audit | `design:accessibility-review` | QA |
| Before deploy | `security-review`, `superpowers:verification-before-completion` | QA |
| Merging a finished branch | `superpowers:finishing-a-development-branch` | producer |
