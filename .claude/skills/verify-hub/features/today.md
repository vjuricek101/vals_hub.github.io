# To-dos: notes pad, post-its, life to-dos

Val jots lines on the pad and they become post-its on the board; life to-dos go on the pegboard.

## Sub-features

- `note-add` adds a post-it from the button.
- `pad-line` turns a pad line into a post-it.
- `note-check` checks one off; `note-edit` changes its words or colour.
- `life-add` adds a life to-do.

## How to get to it (user POV)

- "to-dos" in the nav (the route is still `#planner/today`), the "planner" door on the pond, or the cork board or notepad in the room.
- `P` in the room.

## Driving it with hub.mjs

- **Add a post-it.** `$H click --role button --name "+ note"`, `$H type "finish problem set"`, `$H press Enter`. Focus lands on the new note,
  named `finish problem set, hw`. `$H stored tasks` has it with `done: false`.
- **Check it off.** `$H click --css ".pl-note .pl-check" --nth 0` or `$H click --role button --name "Check off" --nth 0`. `stored tasks` says `done: true`.
- **Edit.** `$H click --css ".pl-note" --nth 0` opens a text box with five colours.
- **Pad line.** Focus the pad by keyboard (see Gotchas), type a line, `$H press Enter`. About a second later a post-it with those words
  is in `$H controls .pl-board`, and `stored pad` links the line to it (`task`).
- **Life to-do.** `$H click --role button --name "Add a life to-do"`, type, `Enter`. It hangs on the board and a new empty tag opens.
- **Proof.** `$H reload`, then `$H controls .pl-board` still lists them.


## Gotchas

- **Clicking the empty part of the pad puts the caret at the end of the "life" heading**, so typing gives `life[] buy oat milk` and that
  becomes a school post-it. Seen 2026-12-27 on an empty planner; reported to Val, not fixed. Tab into the pad instead: the caret lands above "life".
- Post-its appear when typing pauses or the caret leaves the line, never for the line being typed.
- On phone, notes below the fold are `off screen` until scrolled to; `click` scrolls by itself.
