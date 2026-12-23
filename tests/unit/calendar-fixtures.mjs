// Invented calendar feeds for the calendar tests. Nothing here comes from a real calendar.
const wrap = (vevents, head = []) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//invented//EN', ...head, ...vevents.flat(), 'END:VCALENDAR'].join('\r\n') + '\r\n';
/** A whole feed from lists of VEVENT lines. */
export const ics = (vevents, head) => wrap(vevents, head);
const vevent = (lines) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'];

/** A Canvas item the way its feed writes it. `start` = UTC stamp ('20270116T010000Z'), or `date` = all day ('20270115'). */
export function canvasEvent({ uid, url, title, start, end, date, context = 'course_1' }) {
  return vevent([`UID:${uid}`, `SUMMARY:${title}`,
    ...(date ? [`DTSTART;VALUE=DATE:${date}`] : [`DTSTART:${start}`, `DTEND:${end || start}`]),
    `URL:https://canvas.invalid/calendar?include_contexts=${context}&month=01&year=2027#${url}`]);
}
/** A Google event. start/end = local stamps ('20270104T103000') in tz, UTC stamps, or `date`/`dateEnd` for all day. */
export function googleEvent({ uid = 'u1@google.invalid', title = 'CS 217 lecture', start, end, date, dateEnd, tz = 'America/Los_Angeles', extra = [] }) {
  const p = (k, v) => (v.endsWith('Z') ? `${k}:${v}` : `${k};TZID=${tz}:${v}`);
  return vevent([`UID:${uid}`, `SUMMARY:${title}`,
    ...(date ? [`DTSTART;VALUE=DATE:${date}`, ...(dateEnd ? [`DTEND;VALUE=DATE:${dateEnd}`] : [])] : [p('DTSTART', start), p('DTEND', end)]), ...extra]);
}
export const COURSES = [['cs217', 'CS 217', 'ML Accelerators'], ['ee180', 'EE 180', 'Digital Systems'], ['physics41', 'PHYS 41', 'Mechanics']]
  .map(([id, code, title]) => ({ id, code, title, ...(id === 'physics41' ? { aliases: ['PHYSICS 41'] } : {}) }));
/** ok() and done() in the style of store.test.mjs. */
export function checker() {
  let fails = 0;
  const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
  const is = (got, want, m) => ok(JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got) === JSON.stringify(want) ? m : `${m}\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
  return { ok, is, done() { console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0); } };
}
