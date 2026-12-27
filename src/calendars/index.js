// Calendar sync: when to look, and applying what's found. Canvas and Google → the planner, one way (round 32).
// The private links live in a Supabase function (supabase/functions/calendars); src/sync/sync.js asks it for the feeds and
// starts a check after each planner sync. Loaded only for a signed-in browser. Rules: read.js and reconcile.js.
import { readFeeds } from './read.js';
import { reconcile } from './reconcile.js';
import { homeParts } from './time.js';
import { saveDetails, clearDetails } from './details.js';

const KEY = 'hub.v1.calendars';   // this device's own notes: when it last looked and how that went
const EVERY = 3600e3;             // look once an hour
const RETRY = 60e3;               // sooner when the last look failed: a fixed link or setting should show on the next visit
const FUSS = 24 * 3600e3;         // failing this long is worth saying on the chip
const SOURCES = ['canvas', 'google'];   // leave one out to switch it off
const WHY = { http: 'didn’t open', timeout: 'took too long', 'too-big': 'is too big', 'not-a-calendar': 'isn’t a calendar' };   // the function's fixed words

export function createCalendars({ store, fetchFeeds, storage = localStorage, sources = SOURCES, nowMs = Date.now, onChange = () => {} }) {
  const fresh = () => ({ v: 1, tried: 0, at: 0, failing: 0, status: {}, why: {} });   // tried / at = last look / last answer; failing = since when; why = what went wrong, never a link; about = event details were kept too (round 38)
  let saved = fresh(), pending = null, turn = 0;
  try { const s = JSON.parse(storage.getItem(KEY) || 'null'); if (s?.v === 1) saved = { ...saved, ...s }; } catch { /* private mode */ }
  const save = () => { try { storage.setItem(KEY, JSON.stringify(saved)); } catch { /* private mode */ } };

  const all = (v) => Object.fromEntries(sources.map((s) => [s, v]));
  function note(status, answered, why = {}) {
    const t = nowMs(), bad = Object.values(status).includes('error');
    saved = { v: 1, about: 1, tried: t, at: answered ? t : saved.at, failing: bad ? saved.failing || t : 0, status, why };
    save();
  }
  async function look(mine) {
    let feeds = null, why;
    try { feeds = await fetchFeeds(); } catch (e) { why = e?.why; console.warn('[calendars] couldn’t load them:', why || e?.name || 'error'); }
    if (mine !== turn) return;   // signed out (or someone else signed in) while it loaded
    if (!Array.isArray(feeds)) { note(all('error'), false, all(why)); return; }
    feeds = feeds.filter((f) => sources.includes(f?.source));   // the function still sends Canvas while its link is saved
    // from here on nothing waits, so the planner can't change between reading it and writing to it
    const { deadlines, blocks, calendars, courses } = store.state, now = nowMs();
    saved.tried = now; saved.about = 1; save();   // first, so nothing in a calendar can stop the page again on every load
    const { results, items, about } = readFeeds(feeds, { courses, nowMs: now });
    store.actions.applyCalendar(reconcile({ deadlines, blocks, hidden: calendars.hidden, results, items, courses, nowMs: now }));
    saveDetails(about, results, storage);
    const of = (s) => results.filter((r) => r.source === s), each = (fn) => Object.fromEntries(sources.map((s) => [s, fn(of(s))]));
    note(each((rs) => (!rs.length ? 'unset' : rs.every((r) => r.ok) ? 'ok' : 'error')), true,
      each((rs) => { const i = rs.findIndex((r) => !r.ok); return i < 0 ? undefined : `link ${rs.length > 1 ? `${i + 1} ` : ''}${WHY[rs[i].error] || WHY.http}`; }));   // links are in the order Val saved them
  }
  /** Look now (a look that's already under way counts). */
  function check() {
    if (pending) return pending;
    const mine = turn;
    const p = look(mine).catch((e) => { console.error(e); if (mine === turn) note(all('error'), false); }).finally(() => { if (pending === p) { pending = null; onChange(); } });
    pending = p; onChange();
    return p;
  }
  /** What's still ahead from one source: open deadlines and events, a weekly event once. */
  function count(source) {
    const now = nowMs(), { day, min } = homeParts(now), { deadlines, blocks } = store.state;
    const from = (x) => x.src?.key.startsWith(`${source}:`);
    const dl = deadlines.filter((d) => from(d) && !d.done && Date.parse(d.due) > now).length;
    const ahead = blocks.filter((b) => from(b) && (b.repeat === 'weekly' ? !b.until || b.until >= day : b.day > day || (b.day === day && b.end > min)));
    return dl + new Set(ahead.map((b) => (b.repeat === 'weekly' && b.src.series) || b.src.key)).size;
  }
  return {
    check,
    maybeCheck() { return pending || (!saved.about || nowMs() - saved.tried >= (saved.failing ? RETRY : EVERY) ? check() : Promise.resolve()); },
    state() {
      const line = (s) => (sources.includes(s) && saved.status[s] ? { status: saved.status[s], count: count(s), ...(saved.status[s] === 'error' && saved.why?.[s] ? { why: saved.why[s] } : {}) } : null);
      return { at: saved.at, busy: !!pending, problem: saved.failing > 0 && nowMs() - saved.failing > FUSS, canvas: line('canvas'), google: line('google') };
    },
    /** Signed out or another account: forget this device's notes, and drop a look that's still under way. */
    reset() { turn++; pending = null; saved = fresh(); try { storage.removeItem(KEY); } catch { /* private mode */ } clearDetails(storage); },
  };
}
