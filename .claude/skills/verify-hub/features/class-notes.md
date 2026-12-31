# Class folders and useful links

A shelf of class folders. Each has the course page, sometimes a formula sheet, and Val's links.

## Sub-features

- `folder-open`, `page-expand`, `sheet-open`.
- `link-add`, `link-edit`, `link-remove` with undo.

## How to get to it (user POV)

- "notes" in the nav, the "notes" door on the pond, the bookcase in the room, or `N` in the room.

## Driving it with hub.mjs

- **Open a folder.** `$H goto '#notes/classes'`, `$H click --role button --name "CS 217"`. The desk shows "back to classes" and a switch: course page, links.
- **Add a link.** `$H click --role button --name links --exact`, `$H click --css .nt-links__add` (focus goes to the paste box),
  `$H type "https://example.com"`, `$H click --role button --name add --exact`. `$H text .nt-links__list` shows it, `stored links` has its `course`.
- **Proof.** `$H reload`, open the folder again, links: still there.

## Gotchas

- Course pages come from `content/` (`npm run sync`, gitignored). Without it a folder opens to an empty desk: that's expected.
- `--name add` alone also matches "add links": use `--exact`.
