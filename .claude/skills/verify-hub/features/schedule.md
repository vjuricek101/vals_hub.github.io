# Planning the day

A day grid with a tray of open to-dos to place on it.

## Sub-features

- `plan-one` puts a to-do on the day; `plan-all` places them all.
- `block-move`, `block-delete`, `day-next` and `day-previous`.
- `past-look`, `past-to-today`, `past-all-to-today`; `left-from-before` in today's tray.

## How to get to it (user POV)

- "schedule" in the nav, or `→` from today.

## Driving it with hub.mjs

Needs at least one post-it or deadline (today.md, deadlines.md).

- **Plan all.** `$H goto '#planner/schedule'`, `$H controls .pl-tray` lists the to-dos, `$H click --role button --name "Plan all"`. `$H stored blocks` has a
  block for each, and `$H controls .pl-tg-scroll` names them with day and time.
- **Plan one.** `$H click --css .pl-chip-task --nth 0`.
- **Other days.** `$H click --role button --name "Next day"`.

## Gotchas

- Plan all starts from now. Late in the evening only some fit today and the rest go to tomorrow, so check `day` in `stored blocks`.
- "Previous day" goes back up to a year. A past day needs old blocks, and nothing on the page can make them: put them in `hub.v1.planner` with
  `eval` and `reload` as set-up, then press for real.
- A past day refuses planning, dragging and arrow keys by design; "→ today", N, the tray and the card move a to-do.
