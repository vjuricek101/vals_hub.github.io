---
name: verify-hub
description: Drives val's hub (the pond, the 3D room, the planner, the class notes) in a real throwaway Chrome, the way Val does, and captures proof. Use to check any UI change to this site, when a button or key "doesn't work", to see what can be pressed on a page and what covers it, or for the desktop, 1024 px and phone check CLAUDE.md asks for.
---

# Verify val's hub

One script does everything. It needs Node 22+, Google Chrome and `npm install`, and adds no dependency. Run it from the repo root:

```sh
H=.claude/skills/verify-hub/scripts/hub.mjs     # `$H help` lists every command
```

## Launch

```sh
$H start                          # or: start --size phone · start --query "q=low&reduced" · --query "webgl=0"
```

Ready when it prints `✓ ready at http://127.0.0.1:…` (about 3 s). It opens `#planner/today` with an **empty planner, signed out**.
It starts its own Vite on a free port and its own headless Chrome with an empty profile, so it never touches a dev server or
browser that's already open. One instance per checkout; a second `start` is refused. Parallel work: use another git worktree.

`*.supabase.co` is unreachable from this browser on purpose: a run can't read or change Val's account. So signing in and syncing can't
be checked here. Use the `verify-sync` skill for sync, and ask Val to check the live site.

## Doctor

`$H doctor` is read-only. Run it first when anything looks off: is the site served from this checkout, is the browser on it, is it
signed out, is a page showing, has anything thrown. `$H errors` has the details. The 404s for `content/<course>/formula-sheet.json` are normal: only
some classes have a sheet, and none exist without `npm run sync`.

## Drive

```sh
$H goto '#planner/calendar'                             # #pond #hub #planner/scratchpad|today|schedule|calendar #notes/classes|notes
$H controls '#panels'                                   # what can be pressed: role, name, size, "COVERED by …", "off screen"
$H click --role button --name "+ note"                  # a real press in the middle; waits until it stops moving
$H type "finish problem set"; $H press Enter            # goes to whatever has focus; `$H focus` says what that is
$H fill --role textbox --name "What’s due" "PS 4"       # curly ’ in this site's labels
$H size phone                                           # desktop 1440×900 · tablet 1024×768 · phone 390×844 with touch
```

- Prefer `--role` and `--name` (names match by part; `--exact` for the whole). `--css` for things without one. Several matches → it lists
  them, pick with `--nth`.
- **A click that fails is a finding.** "can't be pressed: `<…>` is on top of it" and "is disabled" are what Val would hit too. Don't get
  round it with `eval`.
- `eval` is for looking only. Never use it, `store.actions` or `localStorage` to *do* the thing you're proving.
- In the room (`#hub`), the desk, calendar and bookcase show as `COVERED by .world-canvas`. That's by design: the canvas picks them by
  mouse and the links are the keyboard path (Tab to one, then Enter).

## Evidence

```sh
$H shot calendar-after-add        # → test-results/verify-hub/calendar-after-add.png (gitignored, stays after `stop`)
$H text .pl-dl-list               # what it says
$H stored deadlines               # what was saved: tasks deadlines blocks pad scratch links calendars
```

A proof has: the real press or key, what the page showed after it, what was saved (`stored`), and that it's still there after
`$H reload`. For a visual change, `shot` at all three sizes and look at them. For an effect, also check `--query "q=low&reduced"`.
Screenshots of class pages show Val's course material: keep them in `test-results/`, never commit them.

## Cleanup

`$H stop` closes the browser and server it started, and deletes the empty profile. Evidence stays in `test-results/verify-hub/`. It
only stops its own processes. Always stop, also after a failed run.

## Features

[`features/README.md`](features/README.md) lists what Val can do and every way to do it. A proof that uses one way in is incomplete when
the map lists others. Keep it honest with `/pstack:maintain-verification-skill`.
