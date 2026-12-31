# Deadlines and the room's countdown

Hard deadlines live on the calendar page; the next one counts down in the room.

## Sub-features

- `deadline-add`, `deadline-cross-off` (with undo), `deadline-remove`.
- `room-countdown` shows the next one and can cross it off.

## How to get to it (user POV)

- "calendar" in the nav, the "calendar" door on the pond, the wall calendar in the room.
- The countdown at the bottom left of the room, and the "next hard deadline" chip on today.

## Driving it with hub.mjs

- **Add.** `$H goto '#planner/calendar'`, `$H fill --role textbox --name "What’s due" "PS 4"`, `$H click --css '.pl-dl-form input[name=date]'`,
  `$H type 12292027` (month, day, year), `$H click --role button --name add --exact`. `$H text .pl-dl-list` shows it; `stored deadlines` has the date
  (no time given = end of that day).
- **In the room.** `$H goto '#hub'`, `$H text .hub-due` gives the countdown, title and date.
- **Cross off and undo.** `$H click --role button --name "Cross off PS 4"`, `.hub-due` says `all done` with an undo for 8 seconds.
  `$H click --role button --name "Undo"` brings it back.

## Gotchas

- With no deadlines the form is already open; otherwise the add button opens it.
- The list and form are below the week view: `off screen` in `controls` is normal, `click` scrolls.
- Typing a date depends on the browser's language; check it with `$H eval "document.querySelector('.pl-dl-form input[name=date]').value"`.
