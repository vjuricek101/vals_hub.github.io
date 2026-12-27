// What an event's card shows besides its time (round 38): place, description, link. Kept on this device only, by the event's
// key: every device reads the calendars itself, so nothing here needs to go through sync. No dependencies: the planner
// imports it for visitors who aren't signed in too.
const KEY = 'hub.v1.calendar-details';
const BUDGET = 300e3;   // characters in all; the planner's own notes share this browser's storage

/** The saved details of one event ({ where?, words?, url? }), or null. */
export function detailsOf(key, storage = localStorage) {
  if (!key) return null;
  for (const feed of Object.values(load(storage))) if (Object.hasOwn(feed, key)) return feed[key];
  return null;
}
function load(storage) {
  try { const s = JSON.parse(storage.getItem(KEY) || 'null'); return s?.v === 1 && s.feeds ? s.feeds : {}; } catch { return {}; }
}
/** about = readFeeds' details, results = how each feed went. One that couldn't be read keeps what it had. */
export function saveDetails(about, results, storage = localStorage) {
  const had = load(storage), feeds = {}; let left = BUDGET;
  for (const { id, ok } of results) {
    feeds[id] = {};
    for (const [key, d] of Object.entries((ok ? about[id] : had[id]) || {})) {
      left -= key.length + JSON.stringify(d).length; if (left < 0) break;
      feeds[id][key] = d;
    }
  }
  try { storage.setItem(KEY, JSON.stringify({ v: 1, feeds })); } catch { /* full or private mode: the card shows less */ }
}
export function clearDetails(storage = localStorage) { try { storage.removeItem(KEY); } catch { /* private mode */ } }
