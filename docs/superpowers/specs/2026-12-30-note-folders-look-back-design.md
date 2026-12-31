# Note folders, note icons, and looking back on the schedule

Status: approved by Val on 2026-12-30 ("Build it"). **[Val]** = asked for. **[shown]** = in the design Val approved. **[call]** = builder's choice.

## Why

Val wants the scratchpad to work like OneNote, with nested folders that are VERY EASY to add **[Val]**; a few icons to put in
text, always at the bottom **[Val]**; and to see what was planned yesterday when something didn't get done **[Val]**.

## Folders (planner → scratchpad)

- One list on the left: folders and notes together, folders open and close, any depth. **[shown]** Not OneNote's separate columns:
  fewer clicks, and it fits a phone.
- "+ folder" → type a name → Enter. The + on a folder makes one inside it the same way. Always visible, never hover-only. **[shown]**
  Escape or an empty name adds nothing. Clicking away keeps a typed name. **[call]**
- A new note goes into the folder you're in (the last one opened or the open note's). **[shown]**
- Move by dragging (laptop) or "move to…" (phone and keyboard). A folder can't go inside itself. **[shown]**
- Rename a folder: F2, double-click, or its menu. **[call]**
- Deleting a folder moves what's in it up a level, with undo for 8 seconds. Notes are never deleted with it. **[shown]**
- Existing notes stay outside any folder. Search covers every note and shows the folder's name. **[shown]** Pinned notes stay on top.
- Order: folders by name, then notes newest first. **[call]** Which folders are open is remembered on each device.
- Saved inside the scratchpad's own synced list, so Supabase needs no change: a folder is an entry
  `{ id, folder: true, name, html: '', in, created, updated, deleted, pinned }`, a note gains `in: folderId | null`. A missing or
  looping parent counts as the top level, so nothing can disappear from the list.

## Icons

- A bar at the bottom of the note that stays put while the note scrolls, above the keyboard on a phone. **[shown]** Bullets, indent and
  checklist move there. Icons: ★ ♥ ✓ ! ? ☀ ☾ ❄ ✿ →. **[shown]**
- They're plain characters, so they save, sync, search and export like any text. One tap puts one at the caret, and the caret stays. **[call]**

## Schedule: looking back

- ‹ goes back past today, any number of days. "yesterday · Dec 29". Done is crossed off; undone stands out. **[shown]**
- An undone to-do on a past day has "→ today"; "move N to today" moves them all, into today's next free times, with undo. **[shown]**
- The past day keeps its plan: moving adds a block today and leaves the old one. **[shown]**
- Past days are for looking: nothing new can be planned on them, and blocks there can't be dragged. Checking off still works. **[call]**
- A to-do planned on an earlier day and not done comes back in the tray, in a "left from before" group at the top. **[shown]**

## Done when

Store and rule tests pass; `verify-sync` shows nothing new; every journey above works by mouse, keyboard and touch at desktop, 1024 px and phone;
it's all there after a reload; lint, unit tests and build pass; Round 43 is in `docs/design/decisions.md`.
