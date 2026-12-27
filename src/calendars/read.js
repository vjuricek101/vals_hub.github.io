// Calendar feeds → plain items (pure: no network, no DOM, no store). The rules for what becomes what are in
// docs/superpowers/specs/2026-12-22-calendar-sync-design.md; src/calendars/reconcile.js compares the items with the planner.
import ICAL from 'ical.js';
import { courseIn, safeUrl } from '../links-format.js';
import { zonedMs, homeParts, addDays, weekday, HOME_TZ } from './time.js';
import { deadlineKind, isExam } from './names.js';
import { cut } from '../text.js';

const DAY_END = 24 * 60;
const CANVAS_LIMIT = 1000;   // Canvas sends at most this many assignments, and this many events
const WORDS_MAX = 1000;      // of a description
const NAME_MAX = 200;        // the store cuts names here too (cleanSlice), so a saved item still equals its source

const text = (v, name) => String(v.getFirstPropertyValue(name) ?? '').trim();
const pad = (n) => String(n).padStart(2, '0');
const dayOf = (t) => `${t.year}-${pad(t.month)}-${pad(t.day)}`;
/** ical.js needs a VTIMEZONE for each zone; Intl already knows them all. A zone it doesn't know reads as California. */
const zones = new Map();
function known(tz = HOME_TZ) {
  if (!zones.has(tz)) { let z = tz; try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch { z = HOME_TZ; } zones.set(tz, z); }
  return zones.get(tz);
}
/** A DATE-TIME as { ms, day, min } (California), or a DATE as { date: true, day }. */
function when(prop, t = prop?.getFirstValue()) {
  if (!t) return null;
  if (t.isDate) return { date: true, day: dayOf(t) };
  const ms = zonedMs(dayOf(t), t.hour * 60 + t.minute, zoneOf(prop, t));
  return { ms, ...homeParts(ms) };
}
const zoneOf = (prop, t = prop.getFirstValue()) => known(t.zone?.tzid === 'UTC' ? 'UTC' : prop.getFirstParameter('tzid') || undefined);
/** A repeat rule's times, one by one. ical.js looks for the next match without a limit, so a rule that never matches (or a
 *  huge interval) would freeze the page: this throws instead. */
function repeats(rule, start) {
  if (rule.interval > 1000) throw new Error('interval');
  const it = rule.iterator(start), matches = it.check_contracting_rules;
  let tries = 0;
  it.check_contracting_rules = function counted() { if (++tries > 20000) throw new Error('no match'); return matches.call(this); };
  return it;
}
/** Start and end minutes on the start's day: past midnight stops there, and nothing is shorter than 15 minutes. */
function span(at, end) {
  const start = Math.min(DAY_END - 15, at.min);
  return { day: at.day, start, end: Math.min(DAY_END, Math.max(start + 15, at.min + Math.round((end - at.ms) / 6e4))) };
}

/** Runs fn for each event. One that can't be read is left out and named in `unread`, instead of failing the whole calendar. */
function each(events, unread, keyOf, fn) {
  for (const v of events) { try { fn(v); } catch { unread.push(keyOf(v)); } }
}

// round 38: what an event's card shows besides its time. Google writes descriptions in HTML; the card shows words.
const CHARS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const plain = (s) => (/<[a-z/!][^>]*>/i.test(s) ? s
  .replace(/<(script|style)\b[^]*?<\/\1\s*>/gi, '')
  .replace(/<a\b[^>]*?href="([^"]*)"[^>]*>([^]*?)<\/a>/gi, (_, href, t) => (t.includes(href) ? t : `${t} ${href}`))
  .replace(/<(br|\/p|\/div|\/li|\/ul|\/ol|\/h\d)\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, '') : s)
  .replace(/&(#\d{1,6}|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(Math.min(+e.slice(1), 0x10ffff)) : CHARS[e.toLowerCase()] ?? m))
  .replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, (m) => (m.length > 2 ? '\n\n' : '\n')).trim();
/** { where?, words?, url? } of an event, or null when it has none of them. */
function detailsIn(v) {
  const where = cut(text(v, 'location'), NAME_MAX), words = cut(plain(text(v, 'description')), WORDS_MAX).trim();
  const url = [text(v, 'x-google-conference'), text(v, 'url')].map(safeUrl).find(Boolean)?.href;
  return where || words || url ? { ...(where && { where }), ...(words && { words }), ...(url && { url }) } : null;
}

/** The link names the assignment itself; an extension changes the UID. Sub-assignments share their parent's link. */
function canvasKey(v) {
  const uid = text(v, 'uid'), ref = text(v, 'url').split('#')[1];
  return `canvas:${ref && !uid.startsWith('event-sub-assignment-') ? ref : uid}`;
}
function readCanvas(events, { feed, courses, unread, about }) {
  const out = [];
  each(events, unread, canvasKey, (v) => {
    const at = when(v.getFirstProperty('dtstart')); if (!at) return;
    const uid = text(v, 'uid'), url = text(v, 'url');
    let name = text(v, 'summary');
    const code = name.match(/\s*\[([^\]]*)\]$/);
    if (code) name = name.slice(0, code.index);
    if (uid.includes('-override-')) name = name.replace(/\s*\([^()]*\)$/, '');
    const title = cut(name.trim(), NAME_MAX), course = (code && courseIn(code[1], courses)) || courseIn(title, courses);
    const base = { source: 'canvas', key: canvasKey(v), feed, title, course: course?.id ?? null };
    const more = detailsIn(v); if (more) about[base.key] = more;
    const assignment = !uid.startsWith('event-calendar-event-'), personal = !assignment && /[?&]include_contexts=user_/.test(url);
    if (assignment || personal || (!at.date && isExam(title))) {
      const due = at.date ? zonedMs(at.day, DAY_END - 1) : at.ms;
      out.push({ type: 'deadline', ...base, kind: deadlineKind(title), due: new Date(due).toISOString(), ...(personal ? { personal: true } : {}) });
    } else if (!at.date) {
      const end = when(v.getFirstProperty('dtend'));
      out.push({ type: 'block', ...base, kind: course ? 'class' : 'light', ...span(at, end?.ms ?? at.ms) });
    }
  });
  return out;
}

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
/** Every week on the same days (a daily event is that too, on all seven). Anything else is expanded into single blocks. */
const isWeekly = (rule) => (rule.freq === 'WEEKLY' || rule.freq === 'DAILY') && (rule.interval || 1) === 1 && Object.keys(rule.parts).every((k) => k === 'BYDAY');

function readGoogle(events, { feed, courses, nowMs, owner, unread, about }) {
  const out = [], main = [], changed = new Map();   // changed: uid → the single weeks edited on their own
  for (const v of events) {
    const uid = text(v, 'uid'); if (!uid) continue;
    if (!v.getFirstProperty('recurrence-id')) { main.push(v); continue; }
    if (!changed.has(uid)) changed.set(uid, []);
    changed.get(uid).push(v);
  }
  const today = homeParts(nowMs).day, from = addDays(today, -35), to = addDays(today, 400);
  const dropped = (v) => /^cancelled$/i.test(text(v, 'status')) || v.getAllProperties('attendee').some((a) => String(a.getFirstParameter('partstat')).toUpperCase() === 'DECLINED' && String(a.getFirstValue()).replace(/^mailto:/i, '').toLowerCase() === owner);
  /** The parts every block from this event shares, or null when it's left out (all day, a day or longer, declined). */
  const shape = (v, at) => {
    if (!at || at.date || dropped(v)) return null;
    const end = when(v.getFirstProperty('dtend'))?.ms ?? (v.getFirstPropertyValue('duration') ? at.ms + v.getFirstPropertyValue('duration').toSeconds() * 1000 : at.ms);
    if (end - at.ms >= 864e5) return null;
    const title = cut(text(v, 'summary'), NAME_MAX), low = title.toLowerCase();
    const course = courseIn(title, courses) || courses.find((c) => low.includes(c.title.toLowerCase()));
    return { fields: { feed, title, course: course?.id ?? null, kind: course ? 'class' : 'light' }, length: end - at.ms, more: detailsIn(v) };
  };
  const block = (key, s, at, more = {}) => { if (s.more) about[key] = s.more; const { day, start, end } = span(at, at.ms + s.length); return { type: 'block', source: 'google', key, ...s.fields, day, start, end, ...more }; };

  const seriesOf = (uid) => `google:${uid.replace(/_R\d{8}(T\d{6}Z?)?(?=@|$)/, '')}`;   // Google splits "this and following" into a second event named like this
  const week = (uid, was, is, cs) => (cs && is.day >= from ? [block(`google:${uid}:${was.day}`, cs, is, { series: seriesOf(uid), originalDay: was.day })] : []);
  const listed = new Set();   // uids whose whole series is in the feed

  each(main, unread, (v) => { listed.add(text(v, 'uid')); return `google:${text(v, 'uid')}`; }, (v) => {
    const uid = text(v, 'uid'), key = `google:${uid}`, prop = v.getFirstProperty('dtstart'), at = when(prop), rule = v.getFirstPropertyValue('rrule');
    const s = shape(v, at); if (!s) return;
    if (!rule) { if (at.day >= from) out.push(block(key, s, at)); return; }

    listed.add(uid);
    const series = seriesOf(uid);
    const skip = new Set(v.getAllProperties('exdate').flatMap((p) => p.getValues().map((t) => when(p, t).day)));
    const moved = [];
    for (const c of changed.get(uid) || []) {
      const was = when(c.getFirstProperty('recurrence-id')), is = when(c.getFirstProperty('dtstart')), cs = shape(c, is);
      if (cs && is.ms === was.ms && cs.length === s.length) continue;   // only its words changed: the series keeps the week
      skip.add(was.day);
      moved.push(...week(uid, was, is, cs));
    }
    // the days it happens on, in California time. Weekly: the first two weeks name its weekdays; the last one ends it.
    const days = [], bounded = rule.count || rule.until, regular = isWeekly(rule), abroad = zoneOf(prop) !== HOME_TZ;
    const last = !regular || bounded ? to : abroad ? [to, addDays(at.day, 400)].sort()[1] : addDays(at.day, 14);
    const it = repeats(rule, prop.getFirstValue());
    for (let t = it.next(), n = 0; t && n < 5000; t = it.next(), n++) {
      const o = when(prop, t);
      if (o.day > last && !(regular && bounded)) break;
      if (rule.until && o.ms > when(prop, rule.until).ms && !rule.until.isDate) break;
      days.push(o);
    }
    if (!days.length) return;
    // a zone whose clocks change on other dates (or never) shifts it here for part of the year: then each time is its own block
    if (regular && days.every((o) => o.min === days[0].min)) {
      const until = bounded ? days.at(-1).day : null, firsts = new Map();
      for (const o of days) { const wd = BYDAY[weekday(o.day)]; if (!firsts.has(wd)) firsts.set(wd, o); }
      for (const [wd, o] of firsts) {
        const off = [...skip].filter((d) => BYDAY[weekday(d)] === wd).sort();
        out.push(block(`${key}:${wd}`, s, o, { series, repeat: 'weekly', ...(until ? { until } : {}), ...(off.length ? { skip: off } : {}) }));
      }
    } else for (const o of days) if (o.day >= from && !skip.has(o.day)) out.push(block(`${key}:${o.day}`, s, o, { series, originalDay: o.day }));
    out.push(...moved);
  });
  // invited to some weeks of an event, but not to the series
  for (const [uid, vs] of changed) if (!listed.has(uid)) each(vs, unread, () => `google:${uid}`, (c) => {
    const is = when(c.getFirstProperty('dtstart')); out.push(...week(uid, when(c.getFirstProperty('recurrence-id')), is, shape(c, is)));
  });
  return out;
}

/** feeds = the calendars function's reply. Returns how each feed went, every item in the ones that loaded, and their
 *  details (about: feed id → item key → { where?, words?, url? }). */
export function readFeeds(feeds, { courses, nowMs }) {
  const results = [], items = [], about = {};
  for (const { id, source, ok, text: body, error } of feeds) {
    const fail = (e) => results.push({ id, source, ok: false, error: e, count: 0, capped: false });
    if (!ok) { fail(error || 'http'); continue; }
    try {
      const cal = new ICAL.Component(ICAL.parse(body));
      if (cal.name !== 'vcalendar') throw new Error('not a calendar');
      const events = cal.getAllSubcomponents('vevent');
      const unread = [], details = {};
      const found = source === 'canvas' ? readCanvas(events, { feed: id, courses, unread, about: details }) : readGoogle(events, { feed: id, courses, nowMs, unread, about: details, owner: text(cal, 'x-wr-calname').toLowerCase() });
      const calendarEvents = events.filter((v) => text(v, 'uid').startsWith('event-calendar-event-')).length;
      items.push(...found); about[id] = details;
      results.push({ id, source, ok: true, count: events.length, capped: source === 'canvas' && Math.max(calendarEvents, events.length - calendarEvents) >= CANVAS_LIMIT, ...(unread.length ? { unread } : {}) });
    } catch { fail('not-a-calendar'); }
  }
  return { results, items, about };
}
