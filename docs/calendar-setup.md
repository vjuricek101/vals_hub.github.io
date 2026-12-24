# Calendar sync: one-time setup

**Canvas is switched off (2026-12-23), so skip its steps.** To bring it back, add `'canvas'` to `SOURCES` in
`src/calendars/index.js` and save `CANVAS_ICS_URL` again.

Google Calendar events flow into the planner, never back. A small Supabase function
(`supabase/functions/calendars/index.ts`) fetches the calendars. Their links are private: anyone who has one can read
that calendar. They go in Supabase's secrets and nowhere else, not in this repo, a chat or an email.

Do these in order, before the version of the site that uses them goes live.

1. **Back up the planner.** Planner → the **synced** chip → **export**.
2. **Update the table.** Supabase → SQL Editor → New query → paste all of `supabase/schema.sql` → Run. It's safe to run
   again. Until it's done, everything else keeps syncing, but something you delete from a calendar can come back from your
   other device.
3. **Create the function.** Supabase → Edge Functions → **Deploy a new function** → **Via Editor**. Replace the example code
   with all of `supabase/functions/calendars/index.ts`, then **Deploy function**. If you see a "Verify JWT" setting, leave
   it on (that's the default). The end of the function's URL has to match `CALENDARS_FUNCTION` in `src/sync/config.js`.
   Supabase makes that part up, and renaming the function doesn't change it. Val's is `bright-service` (shown as "calendars").
4. **Copy the calendar links.**
   - Canvas: Calendar → **Calendar Feed** (in the right sidebar) → copy the link.
   - Google, on a computer: gear → **Settings** → under "Settings for my calendars", the calendar's name → **Integrate
     calendar** → copy **Secret address in iCal format**. Not the public address. Do this for each calendar you want.
5. **Find your user id.** Supabase → Authentication → Users → your row → copy the User UID.
6. **Save the secrets.** Supabase → Edge Functions → Secrets → add these three → **Save**:

   | Key | Value |
   |---|---|
   | `CANVAS_ICS_URL` | the Canvas link |
   | `GOOGLE_ICS_URLS` | the Google link, or several separated by commas |
   | `CALENDAR_OWNER_ID` | your User UID |

   They work straight away; the function doesn't need deploying again.
7. **Sync.** Open the planner signed in → the chip → **sync now**. "calendars" in the same panel should list how many
   deadlines and events came in.

## Later

- **Add or remove a Google calendar:** save `GOOGLE_ICS_URLS` again with the full new list. When a calendar is taken out,
  its upcoming events leave the planner at the next sync.
- **A Gradescope assignment that isn't in Canvas:** add it as an event on your own calendar in Canvas (not a course's).
  It arrives as a hard deadline. Put the class code in the name so it's filed under the class. If the real assignment
  shows up in Canvas later under the same name, class and day, the two become one.
- **A Google link leaked:** same settings page → **Reset** next to the secret address, then save the new link in the secret.
- **The Canvas link leaked:** Canvas's docs give no way to reset it. Ask Canvas support.
- **After `index.ts` changes:** Edge Functions → **calendars** → Code → paste the new code → **Deploy updates**.

## When something's off

| The panel says | Check |
|---|---|
| not set up | that link's secret is missing or its name is misspelled |
| link didn't open, isn't a calendar | copy that link again and save the secret again. "link 2" is the second one in `GOOGLE_ICS_URLS` |
| wrong user id | `CALENDAR_OWNER_ID` has to be the User UID of the account the hub is signed in with |
| no function there | the function's URL has to end in the name in `src/sync/config.js` |
| blocked by Verify JWT | Edge Functions → **calendars** → Settings → turn off "Verify JWT". The function checks who's asking by itself |
| sign-in refused | sign out of the hub and in again |
| the chip says "calendar problem" | a calendar has been failing for over a day; open the chip to see which |

Nothing is removed from the planner while a calendar can't be read.

## How fresh it is

While you're signed in, the planner looks when you open it, come back to its tab or change something, at most once an hour
(after a minute if the last try failed), and whenever you press **sync now**. A tab left open and untouched doesn't look by itself. Google and Canvas may
take a while to put a change in the feed.

What becomes what, and what happens when something changes: `docs/superpowers/specs/2026-12-22-calendar-sync-design.md`.
