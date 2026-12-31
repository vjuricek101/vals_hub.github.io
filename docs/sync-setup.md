# Planner sync: Supabase setup

The planner saves to each browser first. Signing in mirrors it to Val's own Supabase account
(project `tsjoczmiooutinettawg`), so the phone and laptop show the same planner. The site's code holds only the
public project URL and publishable key (`src/sync/config.js`). Row-level security in `supabase/schema.sql` keeps each
signed-in person's rows private to them. The secret / service_role key is never used anywhere.

## One-time steps in the Supabase dashboard

1. **Create the table.** SQL Editor → New query → paste all of `supabase/schema.sql` → Run. It is safe to run again.
2. **Put the code in the sign-in email.** Authentication → Emails (Templates). In both **Magic Link** and
   **Confirm signup**, add this line to the message body and save:

   ```html
   <p>Your code: <strong>{{ .Token }}</strong></p>
   ```

   The site asks for that code. The email's own link also works, when you open it in the same browser that asked.
3. **Tell Supabase where the site lives.** Authentication → URL Configuration:
   - Site URL: `https://vjuricek101.github.io/vals_hub.github.io/`
   - Redirect URLs: add `https://vjuricek101.github.io/vals_hub.github.io/` and `http://localhost:5173/`

## First sign-in

Planner → the **sync off** chip (top right) → enter your email → **send code** → type the code → **sign in**.
The first device to sign in uploads its planner. A device that signs in later with its own planner merges it in;
an empty one just takes the account's copy.

## After an update that adds a slice

The links in each class folder are a newer slice. Run all of `supabase/schema.sql` again (SQL Editor →
New query → paste → Run) so the server accepts it. Until then the rest of the planner keeps syncing and the
links stay on the device you added them on.

The calendar sync adds another one (what Val deleted from an imported calendar): same step, and the rest of its setup is in
`docs/calendar-setup.md`.

The fitness page adds another (your workouts): the same step again, best done before the new site goes live. Until then workouts stay
only on the device you logged them on (with no copy in your account), and everything else keeps syncing.

## Course pages (private, for Val only)

The class pages themselves never go in the public repo. Signed-in Val can still open them on the live site,
because the dev server uploads a private copy to a Supabase Storage bucket called `course-pages`. The rules in
`supabase/schema.sql` let a signed-in person read and write only the files under their own user id, and the bucket
is not public, so nobody else can list or fetch them.

1. **Create the bucket (once):** run all of `supabase/schema.sql` again (SQL Editor → New query → paste → Run).
2. **Upload (whenever a page changes):** on the laptop, `npm run sync`, then `npm run dev`, open
   http://localhost:5173/#planner/today, click the **sync** chip, and press **upload course pages**. Only changed
   clips are sent again; the pages are always re-sent, and files that no longer exist locally are removed.
3. **View:** on the live site, sign in from the planner, then open a class folder. The page loads with your session;
   its video clips play through links that expire after 6 hours.

The free tier holds 1 GB of storage, and the six classes with pages take about 50 MB. Workout screenshots (about 0.2–0.5 MB each) live in the same
bucket, under `workouts/`; they need no extra setup. One file can be at most 50 MB.

## Afterwards

- **Turn off new sign-ups:** Authentication → Sign In / Providers → turn off "Allow new users to sign up". Your
  account keeps working, and nobody else can create one.
- **Email limits:** Supabase's built-in email sends only a few messages an hour. That's plenty for one person.
- **Pausing:** free projects pause after about a week with no use. Restore the project in the dashboard with one click;
  your data is kept, and the planner keeps working offline in the meantime.

## How sync decides

Each slice (tasks, deadlines, blocks, pad, scratchpad, links, calendars, workouts) is saved whole. The server gives every saved copy a version
(its own clock, set by a trigger in `supabase/schema.sql`), and a device sends its edit along with the version it
started from. If someone else saved first, the server refuses the write instead of overwriting it.

- Changed only here: it goes up.
- Changed only on the server: this device takes the server's copy.
- Changed on both: the two are merged by what each side changed since they last agreed, line by line. An old copy never
  replaces newer words. If both rewrote the same line or note, both versions are kept.
- A device signs in for the first time with its own planner: the two are put together item by item, nothing is dropped.
- Device clocks are never compared, so a phone with the wrong time can't win or lose by it.
- Several tabs in one browser share one saved planner. Each tab looks at what's saved before it writes, and takes in what
  the others saved, so an old tab can't put its old copy back.
- An open planner shows changes from elsewhere at once, also in the Notes pad and the open scratchpad note. Words being typed
  at that moment stay.
- If a different account signs in on a device, the previous person's planner is cleared from that device first.
