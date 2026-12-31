# Scratchpad notes

Longer notes, like Apple Notes: first line is the title.

## Sub-features

- `note-new` starts a note; `note-format` makes bullets and checklists.
- `note-search` finds words and steps through matches.
- `note-pin`, `note-delete`.
- `folder-new`, `folder-nest`, `folder-rename`, `folder-move`, `folder-delete`; `note-move`; `note-mark` (the icons at the foot).

## How to get to it (user POV)

- "planner" in the nav (not its tabs).
- `←` from today.

## Driving it with hub.mjs

- **Write.** `$H goto '#planner/scratchpad'`, `$H click --role button --name "New Note"` (focus goes to the text box `Note`), `$H type "Groceries"`,
  `$H press Enter`, `$H type "- eggs"`. The dash becomes a bullet: `$H stored scratch` has `<div class="sp-li">eggs</div>`.
- **Keep.** `$H reload`, then `$H text .sp-list` shows the title, time and first line.
- **Search.** `$H fill --role searchbox --name Search eggs`. The list narrows and `$H text .sp-find` says `1 of 1`.
- **Folders.** `$H click --role button --name "+ folder"`, `$H type "school"`, `$H press Enter`; inside it: `--name "New folder in school"`. `$H stored scratch`
  has `folder: true` entries, and `in` says what holds what. Rename: F2 on the row, or `click --double`. Delete: Delete on the row; undo is `.sp-undo .sp-link`.
- **Move.** `$H drag --css '.sp-item' --nth 0 --to-css '.sp-fold-b' --to-nth 1`, or `$H click --css .sp-move-btn` and the arrow keys.
- **Marks.** Click into the note, `$H click --role button --name "Add a star"`, keep typing: the star is where the caret was.

## Gotchas

- The phone keyboard can't be shown here, so the foot riding above it was only checked by faking `visualViewport.height`.

- Pin and Delete are `disabled` until a note is open.
- Delete moves a note to the bin first; `stored scratch` then has a `deleted` time, not a missing note.
