// Merging two copies of a planner slice when both changed since they last agreed (or a device signs in for the
// first time with its own edits). Items are matched by id: nothing either side added is lost. On the same id this
// device's version wins, except scratch notes, which keep whichever was edited last (they carry `updated`).
// When the copy both sides last agreed on is known (`base`), only what each side changed since then counts: an old copy of a
// line never beats newer words, a deletion stays deleted, and words changed on both sides are both kept (merge3).
// Without it (a first sign-in) an item deleted on one side comes back.
const byId = (mine = [], theirs = []) => {
  const seen = new Set(mine.map((x) => x.id));
  return [...mine, ...theirs.filter((x) => !seen.has(x.id))];
};
const byIdNewest = (mine = [], theirs = [], field = 'updated') => {
  const theirsById = new Map(theirs.map((x) => [x.id, x]));
  const out = mine.map((x) => { const t = theirsById.get(x.id); return t && (t[field] || 0) > (x[field] || 0) ? t : x; });
  const seen = new Set(mine.map((x) => x.id));
  return [...out, ...theirs.filter((x) => !seen.has(x.id))];
};

/** The same data? Postgres hands keys back in its own order, and null, undefined and missing mean the same here. */
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] != null).map((k) => [k, canon(v[k])])) : v ?? null);
export const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

const LINK = ['sig', 'off', 'tt', 'task'];   // a pad line's post-it bookkeeping: it goes with the line's words
const words = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const mark = (t) => { let n = 5381; for (const c of String(t)) n = (n * 33 + c.codePointAt(0)) >>> 0; return n.toString(36); };   // the same words get the same id on every device

/** One item changed on both sides: field by field, whoever changed it. Returns the item, plus a second one when both rewrote its words. */
function mergeItem(k, b, m, t) {
  if (same(m, t) || same(t, b)) return [m];
  if (same(m, b)) return [t];
  if (k === 'scratch') {
    const [win, old] = (t.updated || 0) > (m.updated || 0) ? [t, m] : [m, t];
    const out = { ...win }, keep = old.html !== b.html && win.html !== b.html && !words(win.html).includes(words(old.html));
    for (const f of ['in', 'name', 'pinned', 'deleted']) if (same(win[f], b[f])) out[f] = old[f];   // round 43: moved or renamed on one side, changed on the other
    if (win.html === b.html) out.html = old.html;   // the later change was only a pin or a delete
    const kept = m.deleted && !t.deleted ? t : t.deleted && !m.deleted ? m : null;
    if (out.deleted && kept && kept.html !== b.html) out.deleted = null;   // deleted on one side, still being written on the other
    return keep ? [out, { ...old, id: `${old.id}-${mark(old.html)}`, pinned: false, deleted: null }] : [out];
  }
  const out = {};
  for (const f of new Set([...Object.keys(t), ...Object.keys(m)])) out[f] = same(m[f], b[f]) ? t[f] : m[f];
  if (k === 'workouts' && (m.shots || t.shots)) {   // round 48: screenshots added on both sides stay; one either side removed goes
    const had = b.shots || [], mine = m.shots || [], theirs = t.shots || [];
    out.shots = [...new Set([...mine, ...theirs])].filter((s) => !had.includes(s) || (mine.includes(s) && theirs.includes(s)));
  }
  if (k !== 'pad') return [out];
  const [mt, tt, bt] = [m.text || '', t.text || '', b.text || ''], from = mt === bt ? (tt === bt ? null : t) : tt === bt || mt.includes(tt) ? m : tt.includes(mt) ? t : m;
  if (from) for (const f of ['text', 'kind', ...LINK]) out[f] = from[f];
  const both = mt !== bt && tt !== bt && !mt.includes(tt) && !tt.includes(mt);
  return both ? [out, { ...t, id: `${t.id}-${mark(tt)}`, sig: undefined, off: null, tt: undefined, task: null }] : [out];
}
/** Lists by id, against the copy both sides had. Order: this side's, with the other side's new items after the same neighbour. */
function merge3(k, base, mine, theirs) {
  const B = new Map(base.map((x) => [x.id, x])), M = new Map(mine.map((x) => [x.id, x])), T = new Map(theirs.map((x) => [x.id, x]));
  const out = [], has = new Set(), put = (x, at = out.length) => { if (!has.has(x.id)) { has.add(x.id); out.splice(at, 0, x); } };
  for (const m of mine) {
    const b = B.get(m.id), t = T.get(m.id);
    if (t && !b) put(k === 'scratch' && (t.updated || 0) > (m.updated || 0) ? t : m);
    else if (t) for (const x of mergeItem(k, b, m, t)) put(x);
    else if (!b || !same(m, b)) put(m);   // new here, or changed here while the other side deleted it
  }
  theirs.forEach((t, i) => {
    if (M.has(t.id) || (B.has(t.id) && same(t, B.get(t.id)))) return;   // the second: deleted here
    let p = i - 1; while (p >= 0 && !has.has(theirs[p].id)) p--;
    put(t, p < 0 ? 0 : out.findIndex((x) => x.id === theirs[p].id) + 1);
  });
  return out;
}

const LIST = { pad: 'lines', scratch: 'notes', links: 'items' };
/** `base` (optional) = this slice as both copies last had it. */
export function mergeSlice(k, mine, theirs, base = null) {
  if (base && k !== 'calendars') {
    const f = LIST[k], list = (v) => (f ? v?.[f] : v) || [], items = merge3(k, list(base), list(mine), list(theirs));
    return f ? { ...mine, [f]: items } : items;
  }
  if (k === 'pad') return { ...mine, lines: byId(mine?.lines, theirs?.lines) };
  if (k === 'scratch') return { ...mine, notes: byIdNewest(mine?.notes, theirs?.notes) };
  if (k === 'links') return { ...mine, items: byId(mine?.items, theirs?.items) };
  if (k === 'calendars') return { hidden: { ...mine?.hidden, ...theirs?.hidden } };   // what either device hid stays hidden
  return byId(mine, theirs);
}

/** The server refused these slices because schema.sql hasn't been re-run: which one to hold back first. `newer` lists the
 *  slices added since the table was set up, oldest first, so an older one that already works keeps syncing. */
export const newestUnsupported = (ks, newer, unsupported) => newer.findLast((k) => ks.includes(k) && !unsupported.has(k)) ?? null;
