// The planner vs. what the calendars say → what to change (pure). The rules are the table in section 3 of
// docs/superpowers/specs/2026-12-22-calendar-sync-design.md. In short: the calendar decides when something happens, and
// everything Val did to it stays. The same input always gives the same changes, and a second run gives none: every
// device runs this by itself, so anything else would have them rewriting each other.
import { occursOn } from '../occurs.js';
import { zonedMs, homeParts, addDays, weekday } from './time.js';
import { sameName } from './names.js';

const AHEAD = 120;   // single Google events are added this many days ahead
const LINK_MIN = 15; // a typed block this close to an event's start can be the same thing

/** A short stable hash (cyrb53), so every device gives an item the same id. */
function hash(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
export const itemId = (key, type) => (type === 'deadline' ? 'dc' : 'bc') + hash(key);

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const sourceOf = (key) => key.slice(0, key.indexOf(':'));
const uidKey = (key) => key.slice(0, key.lastIndexOf(':'));                      // a repeating item's key without its weekday or date
const unsplit = (key) => key.replace(/_R\d{8}(T\d{6}Z?)?(?=@|:|$)/, '');         // …and without Google's "this and following" mark

export function reconcile({ deadlines, blocks, hidden, results, items, courses, nowMs }) {
  const today = homeParts(nowMs).day, yesterday = addDays(today, -1);
  const over = (b) => b.repeat === 'weekly' && !!b.until && b.until < today;
  const courseOf = (id) => courses.find((c) => c.id === id) || null;
  const dueDay = (x) => homeParts(Date.parse(x.due)).day;

  // The two lists differ only in these: what a name is called, and how "no class" is written.
  const lists = {
    deadline: { all: deadlines, name: 'title', noCourse: null, add: [], patch: new Map(), gone: new Set() },
    block: { all: blocks, name: 'label', noCourse: undefined, add: [], patch: new Map(), gone: new Set() },
  };
  /** The list as it stands with the changes so far */
  const live = (l) => l.all.filter((x) => !l.gone.has(x.id)).map((x) => ({ ...x, ...l.patch.get(x.id) }));
  const change = (l, x, fields) => {
    const diff = Object.entries(fields).filter(([f, v]) => !same(x[f], v));
    if (diff.length) l.patch.set(x.id, { ...l.patch.get(x.id), ...Object.fromEntries(diff) });
  };
  const titleOf = (it) => it.title || (it.type === 'deadline' ? 'untitled' : '');   // as the store saves it

  // ---------- a personal Canvas event Val typed for something that is also a real assignment: the assignment wins ----------
  const takes = new Map();   // the assignment's key → the personal event's key
  const isMine = new Set(deadlines.map((d) => d.src?.also).filter(Boolean));
  const matches = new Map(items.filter((it) => it.personal).map((it) => [it, items.filter((x) => x.type === 'deadline' && !x.personal && x.course === it.course && dueDay(x) === dueDay(it) && sameName(it.title, x.title, courseOf(it.course)))]));
  const incoming = items.filter((it) => {
    if (!it.personal) return true;
    const real = matches.get(it), key = real[0]?.key;
    if (real.length === 1 && [...matches.values()].filter((xs) => xs.some((x) => x.key === key)).length === 1) { takes.set(key, it.key); return false; }   // one to one, or neither gives way
    return !isMine.has(it.key);   // they matched before, and the assignment has moved since
  });
  const taken = new Map([...takes].map(([real, personal]) => [personal, real]));
  const keyOf = (x) => taken.get(x.src.key) || x.src.key;

  // ---------- one planner item per key, and nothing Val deleted ----------
  for (const l of Object.values(lists)) {
    const best = new Map(), rank = (x) => (x.src.linked ? 2 : 0) + (x.done ? 1 : 0);
    for (const x of l.all) {
      if (!x.src) continue;
      if (hidden[x.src.key] || (hidden[x.src.series] && !over(x))) { l.gone.add(x.id); continue; }   // the half of a split class that already ended is history
      const k = keyOf(x), other = best.get(k);
      const keep = !other || rank(x) > rank(other) || (rank(x) === rank(other) && x.id < other.id);
      if (other) l.gone.add(keep ? other.id : x.id);
      if (keep) best.set(k, x);
    }
    l.byKey = best;
  }
  const hiddenUnsplit = new Set(Object.keys(hidden).map(unsplit));

  // ---------- things already in the planner ----------
  /** the source's side of an item, as saved in src */
  const srcOf = (it, x, skip) => {
    const also = takes.get(it.key) || x?.src?.also;
    return { key: it.key, feed: it.feed, title: titleOf(it), course: it.course, kind: it.kind, ...(it.series ? { series: it.series } : {}), ...(skip?.length ? { skip } : {}), ...(x?.src?.linked ? { linked: true } : {}), ...(also ? { also } : {}) };
  };
  /** when it happens: always the source's */
  const timeOf = (it, mySkip = []) => (it.type === 'deadline' ? { due: it.due } : { day: it.day, start: it.start, end: it.end, repeat: it.repeat, until: it.until,
    skip: [...new Set([...mySkip, ...(it.skip || [])])].sort() });
  const tidy = (t) => ('skip' in t && !t.skip.length ? { ...t, skip: undefined } : t);
  function follow(l, x, it) {
    const src = x.src || {}, was = src.skip || [], mySkip = (x.skip || []).filter((d) => !was.includes(d));
    const fields = tidy(timeOf(it, mySkip));
    if (same(x.skip?.length ? x.skip : undefined, fields.skip)) delete fields.skip;
    if (src.key) {   // Val's own name, class and kind stay; the ones still as the source had them follow it
      if (same(x[l.name] ?? '', src.title)) fields[l.name] = titleOf(it);
      if (same(x.course, src.course)) fields.course = it.course ?? l.noCourse;
      if (same(x.kind, src.kind)) fields.kind = it.kind;
    }
    const next = srcOf(it, x, (it.skip || []).filter((d) => !mySkip.includes(d)));
    change(l, x, { ...fields, src: canon(next) });
  }
  const canon = (s) => Object.fromEntries(['key', 'feed', 'title', 'course', 'kind', 'series', 'skip', 'linked', 'also'].filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));

  // an event in two calendars comes twice: keep to the one its planner item already follows
  const once = new Map();
  for (const it of incoming) if (!once.has(it.key) || lists[it.type].byKey.get(it.key)?.src.feed === it.feed) once.set(it.key, it);
  const fresh = [];
  for (const it of once.values()) {
    const l = lists[it.type], x = l.byKey.get(it.key);
    if (x) follow(l, x, it); else fresh.push(it);
  }

  const donors = blocks.filter((b) => b.src?.series && b.repeat === 'weekly' && !lists.block.gone.has(b.id));   // for inherited(), before anything vanishes

  // ---------- things the calendar no longer has ----------
  const loaded = (r) => r.ok && r.count > 0;
  /** Only when that feed really loaded, whole: a failed, empty or cut-short one says nothing about what's gone. */
  const canTell = (src) => {
    const r = results.find((x) => x.id === src.feed), others = results.filter((x) => x.source === sourceOf(src.key));
    if (others.some((x) => x.unread?.some((k) => src.key === k || src.key.startsWith(`${k}:`)))) return false;   // it's there, but couldn't be read
    // no such feed any more: that calendar was taken out, or its link was reset. Only sure once every calendar has loaded
    return r ? loaded(r) && !r.capped : others.every((x) => x.ok && !x.capped) && others.some(loaded);
  };
  const listed = { deadline: new Set(), block: new Set() };
  for (const it of incoming) listed[it.type].add(it.key);
  for (const [type, l] of Object.entries(lists)) for (const [key, x] of l.byKey) {
    if (l.gone.has(x.id) || listed[type].has(key) || !canTell(x.src)) continue;
    if (x.src.linked) { change(l, x, { src: undefined, ...(type === 'block' && !over(x) ? { until: undefined } : {}) }); continue; }   // Val typed it first: it's Val's again (a class that's over stays over)
    if (x.done) continue;
    if (type === 'deadline') { if (Date.parse(x.due) > nowMs) l.gone.add(x.id); }
    else if (x.repeat !== 'weekly') { if (zonedMs(x.day, x.end) > nowMs) l.gone.add(x.id); }
    else if (!x.until || x.until >= today) { if (x.day >= today) l.gone.add(x.id); else change(l, x, { until: yesterday }); }   // the weeks that happened stay
  }

  // ---------- new things ----------
  const upcoming = (it) => (it.type === 'deadline' ? Date.parse(it.due) > nowMs
    : it.repeat ? !it.until || it.until >= today
      : zonedMs(it.day, it.end) > nowMs && (it.source !== 'google' || it.day <= addDays(today, AHEAD)));
  /** A week Val took out of a series, which the calendar has since moved elsewhere */
  const skippedByVal = (it) => it.originalDay && blocks.some((b) => b.repeat === 'weekly' && b.src?.series === it.series && b.skip?.includes(it.originalDay) && !b.src.skip?.includes(it.originalDay));
  const wanted = fresh.filter((it) => upcoming(it) && !hidden[it.key] && !hidden[it.series] && !(it.repeat && hiddenUnsplit.has(unsplit(it.key))) && !skippedByVal(it));

  /** Did Val type this already? */
  const fits = (it, x) => {
    if (x.src) return false;
    const c = x.course ?? null;
    if (it.type === 'deadline') return c === it.course && dueDay(x) === dueDay(it) && sameName(x.title, it.title, courseOf(it.course));
    if (x.taskId || x.deadlineId || x.kind === 'task' || (x.repeat || null) !== (it.repeat || null)) return false;
    if (it.repeat ? weekday(x.day) !== weekday(it.day) || (x.until && x.until < today) : x.day !== it.day) return false;
    return Math.abs(x.start - it.start) <= LINK_MIN && ((!!c && c === it.course) || sameName(x.label, it.title, courseOf(it.course)));
  };
  const now = { deadline: live(lists.deadline), block: live(lists.block) };
  const typed = new Map(wanted.map((it) => [it, now[it.type].filter((x) => fits(it, x))]));
  const suitors = new Map();
  for (const xs of typed.values()) for (const x of xs) suitors.set(x, (suitors.get(x) || 0) + 1);

  /** The weeks Val took out of this weekday before Google split the series */
  const removedWeeks = (it) => (it.repeat && it.series ? [...new Set(donors.filter((b) => b.src.series === it.series && weekday(b.day) === weekday(it.day))
    .flatMap((b) => (b.skip || []).filter((d) => !b.src.skip?.includes(d) && d >= it.day && (!it.until || d <= it.until))))] : []);
  /** Val renamed another block of this series: a new weekday, a split or a moved week carries that on. */
  function inherited(it) {
    if (!it.series) return {};
    const mine = donors.filter((b) => b.src.series === it.series)
      .map((b) => ({ wd: weekday(b.day), own: { ...(same(b.label ?? '', b.src.title) ? {} : { label: b.label }), ...(same(b.course, b.src.course) ? {} : { course: b.course }), ...(same(b.kind, b.src.kind) ? {} : { kind: b.kind }) } }));
    const wd = weekday(it.originalDay || it.day), changed = (m) => Object.keys(m.own).length > 0, sameDay = mine.filter((m) => m.wd === wd);
    return (sameDay.length ? sameDay : mine).find(changed)?.own || {};
  }
  const minutesOverlap = (a, b) => a.start < b.end && b.start < a.end;
  const inClass = (it) => it.source === 'canvas' && it.type === 'block' && it.course && [...live(lists.block), ...lists.block.add]
    .some((b) => b.course === it.course && b.kind === 'class' && occursOn({ ...b, skip: b.src?.skip }, it.day) && minutesOverlap(b, it));   // even in a week Val took out: that's no reason for Canvas's copy to appear

  for (const it of [...wanted.filter((x) => x.source === 'google'), ...wanted.filter((x) => x.source !== 'google')]) {
    const l = lists[it.type], [mine, more] = typed.get(it);
    if (mine && !more && suitors.get(mine) === 1) {
      follow(l, mine, it);
      const p = l.patch.get(mine.id); p.src = canon({ ...p.src, linked: true });
      continue;
    }
    if (inClass(it)) continue;
    const id = itemId(it.key, it.type); if (l.all.some((x) => x.id === id && !l.gone.has(id))) continue;
    const removed = removedWeeks(it);
    const item = { id, [l.name]: titleOf(it), ...tidy(timeOf(it, removed)), course: it.course ?? l.noCourse, kind: it.kind, ...(it.type === 'block' ? inherited(it) : {}),
      ...(it.series ? { series: `sc${hash(uidKey(it.key))}` } : {}), src: canon(srcOf(it, null, it.skip?.filter((d) => !removed.includes(d)))) };
    l.add.push(Object.fromEntries(Object.entries(item).filter(([, v]) => v !== undefined)));
  }

  const ops = (l) => ({ add: l.add, update: [...l.patch].filter(([id]) => !l.gone.has(id)).map(([id, patch]) => ({ id, patch })), remove: [...l.gone] });
  return { deadlines: ops(lists.deadline), blocks: ops(lists.block) };
}
