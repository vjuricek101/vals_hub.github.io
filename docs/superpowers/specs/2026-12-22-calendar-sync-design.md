# Calendar sync: Canvas and Google Calendar into the planner

Status: approved by Val on 2026-12-22, with four changes approved with the build plan (marked **[plan]**) and fixes from
the final review (**[review]**). Built, not live yet.
Marks: **[Val]** = Val chose it, or was shown it in the conversation and raised no objection. **[call]** = the designer's
proposal, new in this document. Val can change either.

## Why

Val's due dates live in Canvas and Gradescope, and their classes and events live in a personal Google Calendar. The hub's
planner only knows what Val types into it. After this, opening the planner shows everything due and everywhere to be,
without entering anything twice.

## Goals

- Canvas due dates become hard deadlines, filed under the right class.
- Google Calendar's weekly classes become weekly blocks, and its one-off events become single blocks.
- When a date or time changes at the source, the planner follows. What Val did in the planner survives.
- It works on the phone and the laptop with nothing to run.

## Not in this version

- Writing anything back to Canvas or Google. **[Val: into the hub only]**
- Knowing whether something was submitted. Canvas's feed doesn't say, and its API needs a token that expires every 30 days.
- Reading Gradescope. It has no feed or public API, and its terms ban scraping. Some of its assignments already show up in
  Canvas; Val types the others into their personal Canvas calendar. **[Val]**
- New controls for editing a deadline's name, class or kind. Today the planner can rename a block but can't edit a deadline.
- A "what changed" list or notifications.

## What would make this a failure

- A calendar link, or anything from Val's calendar, in the repo, the site's code, a URL, a log or an error message.
- Losing or overwriting something Val typed, crossed off, renamed or deleted.
- A failed or partial fetch wiping the planner.
- Two copies of the same thing after every sync, or two devices endlessly rewriting each other's changes.

## Approaches considered

1. **A small Supabase function, called by the site** (picked **[Val]**). Works on every device. Val's links stay in
   Supabase's secret store. Costs a one-time setup in the Supabase dashboard.
2. **A script on Val's laptop.** The links never leave the laptop, but the planner is only as fresh as the last run.
3. Ruled out: a scheduled server job (needs standing write access to the planner, and nothing is visible until the hub is
   opened anyway), GitHub Actions (public repo), and fetching from the browser (Canvas sends no CORS headers).

## How it works

```
Canvas feed ─┐
             ├─> Supabase function "calendars" ──> Val's signed-in browser ──> planner ──> existing planner sync
Google feed ─┘   (holds the links, only fetches)   (reads feeds, compares)                  (other devices)
```

### 1. The function: `supabase/functions/calendars/index.ts`

- Fetches the feeds and returns their raw text. It never reads or writes planner data, stores nothing, and never uses the
  secret / service-role key that Supabase puts in its environment.
- Secrets, which Val enters in the dashboard: `CANVAS_ICS_URL`; `GOOGLE_ICS_URLS` (one or more links, separated by commas);
  `CALENDAR_OWNER_ID` (Val's Supabase user id).
- "Verify JWT" stays on. That check alone doesn't prove who is calling, so the function also validates the signed-in user and
  refuses everyone whose id isn't `CALENDAR_OWNER_ID`. Supabase documents `withSupabase({ auth: 'user' })` for this, but it
  rejects older HS256 user tokens and needs an import. So the function asks the auth server (`/auth/v1/user`) instead,
  which works with either kind and keeps it one file to paste. **[plan]**
- Reply: `{ feeds: [{ id, source: 'canvas' | 'google', ok, text?, error? }] }`. `id` is a short hash of the link, so a feed
  can be told apart without revealing it. `error` is a fixed word (`timeout`, `http`, `too-big`, `not-a-calendar`), never
  the link or the upstream message. The function logs no links and no calendar contents.
- Each feed: https only, 20 s timeout, 5 MB limit. One feed failing doesn't affect the others.
- CORS answers only the live site's origin and localhost ports 5173, 4173, 5182 and 4183.

### 2. Reading feeds: `src/calendars/read.js` (pure, no DOM or network)

Turns feed text into plain items. It uses `ical.js` 2.2.1 (no dependencies, MPL-2.0), pinned exactly, because repeats and
time zones are easy to get wrong by hand. It loads only for a signed-in browser, like the Supabase client. **[call]**

All clock times are worked out in **America/Los_Angeles**, not the device's own zone. Otherwise a phone and a laptop in
different zones would keep rewriting each other, and a 10:30 lecture would move when Val travels. **[call]**

**Canvas**

| Feed item | Becomes |
|---|---|
| Assignment | hard deadline |
| Event on Val's personal Canvas calendar (its URL has `include_contexts=user_`) | hard deadline, due at its start time **[Val]** |
| Course or group event with midterm, exam or "final" in its name, but not "final project", "review" or "practice" **[plan]** | hard deadline, kind `exam`, due at its start **[call]** |
| Other timed course or group event (a review session) | single block **[call]** |
| All-day course or group event (a holiday) | left out |

- An assignment or personal event with a date but no time is due at 11:59 pm. Canvas sends 11:59 pm assignments that way.
- **Key:** the `#assignment_<id>` or `#calendar_event_<id>` at the end of the item's URL, not its UID. An extension
  changes the UID but leaves the URL alone, so a crossed-off item stays crossed off. Sub-assignments share their
  parent's URL, so they use their UID.
- **Name:** the feed's title without the final `[COURSE_CODE]`, and without the final `(…)` when the UID is an override.
- **Class:** `courseIn()` from `src/links-format.js`, on the bracketed code first, then on the title. No match means no class.
  Today `courseIn()` knows only the short code, so it matches "PHYS 41" but not "PHYSICS 41". Courses get an optional
  `aliases` list that `courseIn()` also checks, starting with "PHYSICS 41". Class folder links use the same function and
  gain the same match. **[call]** The first live check confirms how Canvas writes each of Val's class codes.
- **Kind:** `exam` as above, `lab` when the name has the word "lab", else `hw`. A quiz is `hw`. **[call]**

**Google**

| Feed event | Becomes |
|---|---|
| Repeats every week | one weekly block per weekday, tied together with `series` **[Val]** |
| Repeats every day | the same, on all seven days **[plan]** |
| Repeats weekly in a time zone whose clocks change on other dates, or never (India, London) | a single block for each time, so the hour is right all year **[review]** |
| Can't be read, or its repeat rule never matches | left out; the rest of the calendar still loads, and nothing of that event's is removed **[review]** |
| Happens once | single block **[Val]** |
| Repeats some other way (every two weeks, monthly) | a single block for each time **[call]** |
| One week of a weekly event moved | that week is skipped, plus a single block at the new time **[Val]** |
| One week cancelled | that week is skipped **[Val]** |
| All day, or 24 hours or longer | left out **[Val]** |
| Cancelled, or declined where the feed shows it | left out **[call]** |

- An event that runs past midnight ends at midnight on its first day.
- **Class:** `courseIn()` on the name, else a course's full title found in the name. With a class the block's kind is
  `class`; without one it's `light` ("event" in the recurring tab).
- **Key:** the event's UID, plus the weekday for a weekly block or the original date for a single occurrence. Each item also
  keeps its `series` id: the UID without the `_R<date>` part Google adds when Val edits "this and following events". The first
  live check confirms Google still writes split events that way.

**What gets added:** only things that haven't happened yet, as far ahead as Canvas's feed goes (about a year) and 120 days
ahead for Google's single blocks. The first sync therefore won't fill the planner with old overdue work. **[call]**

**Within one sync**, a personal Canvas event that matches a real assignment (same class, day and name) gives way to the
assignment and passes on its planner item, including whether it's crossed off. If two personal events
fit one assignment, all of them stay. **[review]** A Canvas course event is left out when a
block for the same class already overlaps it that day.

### 3. Comparing: `src/calendars/reconcile.js` (pure)

Takes the planner's deadlines, blocks and hidden list, plus the items read and each feed's result. Returns the changes to
make. The same input always gives the same result, and a second run makes no changes.

Each imported item carries `src: { key, series?, feed, title, course, kind, skip?, linked? }`: where it came from and what the
source last said. Comparing that with the item's current values shows what Val changed.

| What happens | What the planner does **[Val, unless marked]** |
|---|---|
| Date or time changes at the source | It follows, even if the item is crossed off (it stays crossed off) |
| Val renamed it, or its class or kind differs from what the source said | Val's version stays. Fields Val hasn't changed keep following the source |
| Val deleted it | It stays gone, even if it changes at the source |
| Val renamed a weekly event, then it changes weekday or is split in Google | The new block takes Val's name, class and kind from the old one in the same series (same weekday if there is one) **[call]** |
| Val deleted every weekday of a weekly event | The whole series is hidden, including later splits, new weekdays and moved weeks. Deleting only Monday hides only Monday **[call]** |
| Val removed one week of a weekly block | That week stays gone, along with any weeks the source skips. It isn't added back if Google later moves it **[call]** |
| An upcoming item vanishes from a feed that loaded properly | Removed, unless crossed off |
| An item whose date has passed vanishes | Kept. Canvas drops things after about 30 days |
| A weekly event vanishes after it has started | It ends yesterday, so past weeks still show **[call]** |
| A feed fails, isn't a complete calendar, or is empty when it had items before | Nothing from that feed is removed |
| Canvas returns 1,000 or more assignments, or 1,000 or more events (its limits) | Nothing from Canvas is removed **[call]** |
| A Google calendar is taken out of the secret, or its link is reset | Its items are treated as vanished, once every Google calendar has loaded **[call, review]** |
| Val already typed the same thing | The typed item is linked and keeps its name, class and kind; the source now sets its time |
| A linked item vanishes at the source | It goes back to being an ordinary typed item, never deleted. A weekly one keeps repeating, with any end date from the source dropped (unless it's already over) and skipped weeks kept. This row wins over the two "vanishes" rows above **[call]** |
| Anything else Val typed | Never touched |

**"The same thing"** means exactly one typed item fits; with two or more, none is linked.
- Deadline: same class (or neither has one), same day, and same name once the class code, punctuation, capitals and leading
  zeros are gone and "homework", "problem set" and "pset" are read as "hw". What Val typed as just a word and a number also matches
  a longer name that starts with it ("hw 4" and "Homework 4: Caches"), for hw, assignment, lab, quiz, exam, midterm and
  project **[plan]**. Not the other way round, and not when the longer name is one part of the work ("Lab 3 prelab", "HW 4
  code"): a double is visible, a missing due date isn't. **[review]**
- Block: same day (or same weekday, for weekly), starts within 15 minutes, and has the same class or the same name.

New items get an id made from a hash of their key (letters and digits only, since ids are used in selectors). Two devices
that import the same thing at once therefore make one item. If two items ever share a key, keep the linked one, else the
crossed-off one.

### 4. Changes to the store (`src/store.js`, `src/pages/planner.js`)

- `until?: 'YYYY-MM-DD'` on weekly blocks: the last day the block can appear. Needed because a quarter's lectures end. Both
  places that decide which days a block falls on must honour it: `occursOn` in the store and `occurs` in the planner.
  The recurring tab hides series that have ended.
- `cleanSlice()` checks `src` and `until`.
- A new synced slice, `calendars: { hidden: { [key]: ms } }`, records what Val deleted. `removeDeadline` and `removeBlock`
  add an imported item's key, plus its `series` id when no other block of that series is left. `addBlock` and the new
  `restoreDeadline` take both off (undo). Conflicts merge as the union of both lists. A hidden key
  or series always wins over an item that has it.
- Removing a deadline gets an 8-second "undo" row, like the recurring tab's. Without it, one wrong tap would hide a real due
  date on every device for good. After that, Val would type it in again by hand. **[call]**
- The new slice goes in `SLICES`, `mergeSlice`, `NEWER` in `sync.js`, and the check in `supabase/schema.sql`, which Val re-runs.
- One new action, `applyCalendar(changes)`, applies everything together: at most one `deadlines` and one `schedule` event,
  and none when nothing changed. Its removals don't count as Val deleting something. Removing a deadline unlinks its
  scheduled blocks, as `removeDeadline` does.

**Imported times are fixed in the planner.** **[call]** Because the source decides when, a dragged lecture would jump back at
the next sync. So an imported block can't be dragged, resized, moved with the keyboard, sent to the next day or switched
between weekly and once. Trying shows "set in google calendar" (or "set in canvas") in the existing status line. Renaming
and deleting work as usual.

### 5. When it runs: `src/calendars/index.js`

- After a planner sync finishes, if this device last checked an hour or more ago (a minute, if that check failed). This covers opening the hub on any page
  while signed in, because the room's card and wall calendar show deadlines too, and coming back to its tab. **[call]**
- The existing **sync now** button also checks the calendars, whatever the time.
- Never two checks at once, and never signed out or before the planner has synced. The last check time stays on the device.

### 6. What Val sees

The sync chip's popover gets a "calendars" section, shown only when signed in:

```
calendars
canvas   12 deadlines
google   9 events
checked 4:10 pm
```

- A failing feed's line reads "couldn't read it" and why (never the link), or "not set up" when its link is missing.
- If a feed has been failing for more than a day, the chip reads "calendar problem", so it can't break silently. **[call]**
- Imported items look like everything else in the planner. No instructions on screen.

## Setup (Val does this once; steps go in `docs/calendar-setup.md`)

1. Export a planner backup from the sync chip.
2. Supabase → SQL Editor: re-run `supabase/schema.sql`.
3. Supabase → Edge Functions: create `calendars` in the dashboard editor and paste in the file.
4. Copy the feed links from Canvas (Calendar → Calendar Feed) and Google (Settings → the calendar → Integrate calendar →
   Secret address in iCal format), and save them with the user id as function secrets.
5. Open the hub signed in and press **sync now**.

Only Val handles the links. A leaked Google link can be reset in Google's settings. No way to reset the Canvas link was found
in its docs, so treat it like a password.

## Testing

- Unit tests with invented feeds for every row of the tables above, plus: clock changes in March and November, folded lines,
  extensions, split and moved weekly events, a cut-off feed, running twice, and two devices importing at once.
- Browser checks on ports 5182 and 4183 with invented feeds in place of the function, at desktop, 1024 px and phone, with the
  keyboard. Val's signed-in ports are never used.
- `npm run test:unit`, `npm run lint` and `npm run build` pass. A security review runs before anything is committed.
- Val does the first live check with their own sign-in.

## Left to the builder

File-internal structure, the hash, exact name-matching code, how invented feeds are injected for browser tests, and the
styling of the calendars section within the existing popover styles and tokens.

## Sources

Feed behaviour: Canvas's open-source code (`IcalEvent#to_ics` in `app/models/calendar_event.rb`) and Instructure's guides.
Gradescope: its help center and terms of use. Google: Calendar Help. Supabase: the Edge Functions docs. Hosted Canvas may
differ slightly from the open-source code, so the first live check should confirm titles, URLs and personal events.
