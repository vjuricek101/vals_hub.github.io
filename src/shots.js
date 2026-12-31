// Workout screenshots (round 48). A workout holds only their ids; the pictures are kept on this device and copied to Val's
// private storage, next to the course pages (supabase/schema.sql): "<user id>/workouts/<id>.jpg". Works offline: a picture
// not sent yet, or a delete, waits for the next flush(). Pure: the database and the storage are passed in (shots-live.js).
//   row = { id, blob?, up: is it in the storage?, at: ms saved, gone?: ms it was removed }
const GRACE = 10000;        // how long a removed one can still be undone (fitness-log.js offers 8 s)
const KEEP = 864e5;         // a copy no workout uses is cleared after a day
const path = (uid, id) => `${uid}/workouts/${id}.jpg`;

/** Pixels to save it at: a phone screenshot as it is, a photo smaller, a long scrolling one still wide enough to read. */
export function fitSize(w, h) { const s = Math.min(1, 1400 / w, Math.sqrt(12e6 / (w * h))); return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))]; }

/** db: { get, put, del, all, clear } · remote(): { uid, bucket } or null when signed out · used(id): does a workout hold it? */
export function createShots({ db, remote, used, now = Date.now }) {
  let running = null, again = false, seq = 0;
  async function send() {
    const rows = await db.all(); if (!rows.length) return;
    const waiting = rows.some((r) => r.gone || !r.up), to = waiting ? await remote() : null;
    for (const r of rows) {
      if (r.gone && used(r.id)) { delete r.gone; await db.put(r); }   // undone
      if (r.gone) {
        if (now() - r.gone < GRACE) continue;
        if (to) { const { error } = await to.bucket.remove([path(to.uid, r.id)]); if (error) continue; } else if (r.up) continue;
        await db.del(r.id);
      } else if (!used(r.id)) { if (r.up && now() - r.at > KEEP) await db.del(r.id); }
      else if (!r.up && to) {
        const { error } = await to.bucket.upload(path(to.uid, r.id), r.blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '31536000' });
        if (error) continue;
        const cur = await db.get(r.id); if (cur) await db.put({ ...cur, up: true });   // it may have been removed meanwhile
      }
    }
  }
  const api = {
    async add(blob) { const id = `s${now().toString(36)}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 8)}`; await db.put({ id, blob, up: false, at: now() }); return id; },
    /** { blob, up }, from this device or else from the storage. null = not here yet (the other device hasn't sent it), or offline. */
    async get(id) {
      const r = await db.get(id); if (r?.blob) return { blob: r.blob, up: r.up };
      const to = await remote(); if (!to) return null;
      const { data, error } = await to.bucket.download(path(to.uid, id)); if (error || !data) return null;
      await db.put({ id, up: true, at: now(), ...(r?.gone ? { gone: r.gone } : {}), blob: data }); return { blob: data, up: true };
    },
    async drop(ids) { for (const id of ids) await db.put({ up: true, at: now(), ...(await db.get(id)), id, gone: now() }); },
    /** Send what's waiting, delete what was removed. One at a time; a call during one runs again after it. */
    flush() {
      if (running) { again = true; return running; }
      running = (async () => { do { again = false; await send(); } while (again); })().finally(() => { running = null; });
      return running;
    },
    clear: () => db.clear(),
  };
  return api;
}
