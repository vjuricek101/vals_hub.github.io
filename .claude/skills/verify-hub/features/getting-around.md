# Getting around: pond, room, keys

## Sub-features

- `pond-doors` lead from the pond into the site; `room-objects` lead on from the room.
- `keys` do the same without a mouse.

## How to get to it (user POV)

- The site opens on the pond. Its doors: calendar, planner, notes, office (the room).
- In the room: cork board, notepad, wall calendar, bookcase, and the window back out to the pond.

## Driving it with hub.mjs

- **From the pond.** `$H goto '#pond'`, `$H click --css '[data-door="planner"]'`. `$H eval location.hash` says `#planner/today`.
- **Room keys.** `$H goto '#hub'`, `$H press p` → `#planner/today`, `$H press Escape` → `#hub`, `$H press n` → `#notes/classes`. Each answer shows where focus
  landed: it should be the page's heading and `visible: true`.
- **Room objects by keyboard.** On `#hub`, `$H press Tab` until `$H focus` names one, then `$H press Enter`.

## Gotchas

- The doors drift, so `$H controls` can miss them while they move. `click` waits for them to stop; if it can't, start with `--query "q=low&reduced"`.
- `Escape` goes to the room only when nothing is open: it closes a dialog or edit first.
