---
name: verify-sync
description: Checks that planner sync never loses or resurrects what Val wrote, by trying every order of edits, timers, saves, answers, live updates and lost connections on the real sync code (two devices, two tabs). Use before and after any change to src/sync/sync.js, src/sync/merge.js, the persistence half of src/store.js, or the planner_slices rules in supabase/schema.sql, and when notes or pad lines vanish, come back or differ between devices.
---

# Verify planner sync

**The promise:** whatever Val writes stays until Val deletes it, what Val deletes stays deleted, and every device and tab ends
up showing the same thing. **The harm:** class notes silently gone, on every device at once.

```sh
node .claude/skills/verify-sync/scripts/check.mjs                # everything, about 15 s
node .claude/skills/verify-sync/scripts/check.mjs --only "pad: two devices, delete"   # matching scenarios, with the steps told
node .claude/skills/verify-sync/scripts/check.mjs --list
```

Needs Node 22+ and `npm install` (it uses the esbuild that comes with the pinned Vite). No network, no account, no browser.

## Does my change touch this?

| Code | What the check relies on |
|---|---|
| `src/sync/sync.js` | `catchUp` `claim` `takeRow` `pull` `push` `run` `schedule` `subscribe` `agree` `baseCopy` |
| `src/sync/merge.js` | `mergeSlice` `merge3` `mergeItem` `same` |
| `src/store.js` | `refresh` `writeNow` `save` `settle` `replaceSlice` `stamp` `cleanSlice` `persistence`, `scratchSave` `scratchPurge` `setPad` |
| `supabase/schema.sql` | `planner_slices_versioned()`: imitated by `serve()` in `scripts/world.mjs` |

Last confirmed to describe the code at **`4c4fd4e`**. See what changed since:
`git diff 4c4fd4e -- src/sync src/store.js supabase/schema.sql`. The JavaScript is the real code, bundled fresh each run, so it
can't go stale. `serve()`, the scenarios and the broken variants can. Move this commit forward only after reading that diff and
confirming they still describe the code.

## Reading the result

- **Exit 0**: no new break. Known breaks are listed as `(known)`, and every broken variant was caught.
- **Exit 1**, `✗ NEW`: a scenario breaks the promise. The numbered steps are a shortest path to it, in order.
- **Exit 2**: the check itself needs attention. A variant wasn't caught, a scenario grew too big, a known break is gone (take it
  off `known`), or code it hooks into moved (the message names the text to update).

| Rule | Means |
|---|---|
| `NothingLost` | A word was written, never deleted, and is in no copy of the account |
| `StaysDeleted` | A deleted or rewritten word came back, though nobody was changing that same line unseen. (If they were, `merge.js` keeps both on purpose.) |
| `AllAgree` | With nothing left to happen, a tab differs from the account, or still says it's syncing |
| `Settles` | It can go round in circles and never finish |

**Real bug or modelling mistake?** Assume the check is wrong until the break happens outside it. Walk the steps through the
code, then reproduce them with real timers: `tests/unit/tabs.test.mjs` has a two-tab harness and an invented server, and its
delays can be scripted. If it can't be reproduced, look at `serve()`, `react()` and `edit()` in `world.mjs`. If it can, report it with
the steps. Never loosen a rule or drop a scenario to make it pass.

**You changed sync on purpose:** run it before and after. For a new guard, add a variant that removes it (`variants` in
`check.mjs`), so the check is known to notice. For a new kind of edit, add it to `OPS` and `edit()`, the way `planner.js` makes it.

## Known break (found 2026-12-27, not fixed)

**Its own save, unconfirmed** (deleted line comes back; 4 scenarios). A save lands but its answer is lost, or is still on its way
when the line is deleted elsewhere. The line is deleted on the other device or tab; this one doesn't know its save landed, sees
"changed here, deleted there", and keeps it. Val knows and left it for later (2026-12-30).

Fixed 2026-12-30, each with a test in `tests/unit/tabs.test.mjs` and a broken variant here: an old answer landing late replaced newer
words, and the only line in a list came back after it was deleted.

## What a pass does and doesn't cover

Covered: notes (scratchpad) and the notes pad; one or two edits on one side and one on the other (add to a line, rewrite, delete,
new line); one lost request, answer or missed live update; the phone's clock an hour slow or fast; a new device signing in with
its own words; two tabs signed out. Those are **every** order. Two *signed-in* tabs have too many orders, so there it's every order with at
most 2 steps out of the usual sequence (`DETOURS=3` looks further, slower).

Not covered: three or more devices or edits beyond these; tasks, deadlines, blocks, links and calendars (same code path; tasks
and deadlines keep only this device's version of a field both changed); switching accounts and "sign out and clear"; tabs on
an older version of the site; closing a tab mid-save; Supabase itself, row-level security, and how `planner.js` puts synced text on
screen (use the `verify-hub` skill for that).

`npm run test:unit` still matters: it covers several of these. After big changes, `/pstack:maintain-formal-verification-skill`
brings this skill back in line.
