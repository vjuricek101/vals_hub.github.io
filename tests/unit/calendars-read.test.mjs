// Reading calendar feeds: node tests/unit/calendars-read.test.mjs (npm run test:unit). All feeds are invented.
import { ics, canvasEvent, googleEvent, COURSES, checker } from './calendar-fixtures.mjs';
import { readFeeds } from '../../src/calendars/read.js';
import { zonedMs, homeParts, addDays, weekday } from '../../src/calendars/time.js';
import { sameName } from '../../src/calendars/names.js';
import { courseIn } from '../../src/links-format.js';
const { ok, is, done } = checker();
const nowMs = Date.parse('2027-01-10T20:00:00Z');
const read = (source, vevents, head) => readFeeds([{ id: 'f1', source, ok: true, text: ics(vevents, head) }], { courses: COURSES, nowMs });
const canvas = (o) => read('canvas', [canvasEvent({ uid: 'event-assignment-11', url: 'assignment_11', title: 'HW 1 [W27-EE-180-01]', start: '20270116T010000Z', ...o })]).items;

// ---------- time ----------
is(zonedMs('2027-03-14', 180), Date.parse('2027-03-14T10:00:00Z'), 'time: 3 am after the March clock change');
is(zonedMs('2027-11-07', 23 * 60), Date.parse('2027-11-08T07:00:00Z'), 'time: the evening after the November change');
is(homeParts(Date.parse('2027-01-16T07:59:00Z')), { day: '2027-01-15', min: 1439 }, 'time: UTC to California day and minute');
is([addDays('2027-03-13', 2), weekday('2027-01-04')], ['2027-03-15', 1], 'time: day arithmetic');

// ---------- names ----------
const s = (a, b) => sameName(a, b, COURSES[1]);
ok(s('EE 180 · HW 04', 'Homework 4') && s('hw 4', 'Homework 4: Caches') && s('PSET 4', 'Problem Set 4') && s('Reading: Ch. 2', 'reading ch 2'), 'names: the same thing written differently');
ok(!s('hw 4', 'hw 5') && !s('hw 1', 'hw 11') && !s('hw 4', 'lab 4') && !s('', '') && !s('EE 180', 'ee180'), 'names: different things stay different');
ok(!s('lab 3 prelab', 'Lab 3 report') && !s('hw 4 written', 'HW 4') && !s('lab 3 prelab', 'Lab 3') && !s('lab 3', 'Lab 3 prelab') && !s('hw 4', 'HW 4 (code)'), 'names: parts of one assignment are different things');
is(courseIn('W27-PHYSICS-41-01', COURSES)?.id, 'physics41', 'courses: an alias counts');

// ---------- Canvas ----------
is(canvas({}), [{ type: 'deadline', source: 'canvas', key: 'canvas:assignment_11', feed: 'f1', title: 'HW 1', course: 'ee180', kind: 'hw', due: '2027-01-16T01:00:00.000Z' }], 'canvas: an assignment');
is(canvas({ date: '20270115' })[0].due, '2027-01-16T07:59:00.000Z', 'canvas: no time means 11:59 pm');
is(canvas({ date: '20270315' })[0].due, '2027-03-16T06:59:00.000Z', 'canvas: 11:59 pm in summer time');
{ const [x] = canvas({ uid: 'event-assignment-override-77', title: 'HW 1 (Val) [EE-180]' }); is([x.key, x.title], ['canvas:assignment_11', 'HW 1'], 'canvas: an extension keeps its key and name'); }
is(canvas({ title: 'HW 1 (optional) [EE-180]' })[0].title, 'HW 1 (optional)', 'canvas: other brackets stay in the name');
is(canvas({ uid: 'event-sub-assignment-5' })[0].key, 'canvas:event-sub-assignment-5', 'canvas: a sub-assignment has its own key');
is(canvas({ title: 'PS 2 [PHYSICS-41-01]' })[0].course, 'physics41', 'canvas: PHYSICS 41');
is(canvas({ title: 'Essay [HIST-1]' })[0].course, null, 'canvas: a class the hub does not have');
const ev = { uid: 'event-calendar-event-9', url: 'calendar_event_9' };
{ const [x] = canvas({ ...ev, title: 'EE 180 hw 4', context: 'user_9' }); is([x.type, x.key, x.course, x.personal, x.title], ['deadline', 'canvas:calendar_event_9', 'ee180', true, 'EE 180 hw 4'], 'canvas: a personal event is a deadline'); }
is(canvas({ ...ev, title: 'EE 180 hw 4', context: 'user_9', date: '20270115' })[0].due, '2027-01-16T07:59:00.000Z', 'canvas: an all-day personal event is due at 11:59 pm');
{ const [x] = canvas({ ...ev, title: 'Midterm [CS-217]' }); is([x.type, x.kind, x.course], ['deadline', 'exam', 'cs217'], 'canvas: a midterm is an exam'); }
is(canvas({ ...ev, title: 'Midterm review [CS-217]', end: '20270116T020000Z' })[0].type, 'block', 'canvas: a midterm review is not an exam');
is(canvas({ ...ev, title: 'Final project demo [CS-217]', end: '20270116T020000Z' }), [{ type: 'block', source: 'canvas', key: 'canvas:calendar_event_9', feed: 'f1', title: 'Final project demo', course: 'cs217', kind: 'class', day: '2027-01-15', start: 1020, end: 1080 }], 'canvas: a course event is a block');
is(canvas({ ...ev, title: 'Holiday [CS-217]', date: '20270118' }), [], 'canvas: an all-day course event is left out');
is(['Lab 3', 'Final project', 'Quiz 2', 'Practice midterm', 'Final exam', 'Final'].map((t) => canvas({ title: `${t} [EE-180]` })[0].kind), ['lab', 'hw', 'hw', 'hw', 'exam', 'exam'], 'canvas: kinds');
is(canvas({ title: 'Reading on caches\\, pipelines and\r\n  everything else 🎉 [EE-180]' })[0].title, 'Reading on caches, pipelines and everything else 🎉', 'canvas: folded lines and escaped commas');
is(canvas({ title: `${'x'.repeat(250)} [EE-180]` })[0].title.length, 200, 'canvas: a very long name is cut');

is(canvas({ title: `${'x'.repeat(199)}🎉 [EE-180]` })[0].title, 'x'.repeat(199), 'canvas: a long name is never cut through an emoji');

// ---------- Google ----------
const G = 'google:u1@google.invalid';
const google = (...evs) => read('google', evs.map((o) => googleEvent({ start: '20270104T103000', end: '20270104T115000', ...o }))).items;
const weekly = (rule = '', extra = []) => ({ extra: [`RRULE:FREQ=WEEKLY;BYDAY=MO,WE${rule}`, ...extra] });
const wk = (o) => ({ type: 'block', source: 'google', key: `${G}:${o.wd}`, feed: 'f1', title: 'CS 217 lecture', course: 'cs217', kind: 'class', day: o.day, start: 630, end: 710, series: G, repeat: 'weekly', ...(o.until ? { until: o.until } : {}), ...(o.skip ? { skip: o.skip } : {}) });
const until = '2027-03-10', END = ';UNTIL=20270313T075959Z';
is(google(weekly(END)), [wk({ wd: 'MO', day: '2027-01-04', until }), wk({ wd: 'WE', day: '2027-01-06', until })], 'google: a weekly class, one block per weekday');
is(google(weekly(';COUNT=4')).map((x) => x.until), ['2027-01-13', '2027-01-13'], 'google: a class that meets four times');
is(google(weekly()), [wk({ wd: 'MO', day: '2027-01-04' }), wk({ wd: 'WE', day: '2027-01-06' })], 'google: no end date');
is(google({ extra: ['RRULE:FREQ=WEEKLY'] }).map((x) => x.key), [`${G}:MO`], 'google: weekly without a weekday uses the first day');
is(google(weekly('', ['EXDATE;TZID=America/Los_Angeles:20270118T103000'])).map((x) => x.skip), [['2027-01-18'], undefined], 'google: a cancelled week is skipped');
const moved = (rid, o = {}) => ({ start: '20270121T103000', end: '20270121T115000', ...o, extra: [rid, ...(o.extra || [])] });
const single = { type: 'block', source: 'google', key: `${G}:2027-01-20`, feed: 'f1', title: 'CS 217 lecture', course: 'cs217', kind: 'class', day: '2027-01-21', start: 630, end: 710, series: G, originalDay: '2027-01-20' };
const local = 'RECURRENCE-ID;TZID=America/Los_Angeles:20270120T103000';
is(google(weekly(), moved(local)), [wk({ wd: 'MO', day: '2027-01-04' }), wk({ wd: 'WE', day: '2027-01-06', skip: ['2027-01-20'] }), single], 'google: one week moved');
is(google(moved(local)), [single], 'google: invited to one week only, without the series');
is(google(weekly(), moved('RECURRENCE-ID:20270120T183000Z')).at(-1), single, 'google: one week moved, written in UTC');
is(google(moved(local), weekly()).at(-1), single, 'google: the moved week can come first in the file');
{ const r = google(weekly(), moved(local, { extra: ['STATUS:CANCELLED'] })); is([r.length, r[1].skip], [2, ['2027-01-20']], 'google: one week cancelled'); }
{ const r = google(weekly(), moved(local, { start: '20270120T103000', end: '20270120T115000', title: 'CS 217 guest' })); is([r.length, r[1].skip], [2, undefined], 'google: a retitled week stays in the series'); }
is(google({ extra: ['RRULE:FREQ=DAILY'] }).map((x) => x.key.slice(-2)).sort(), ['FR', 'MO', 'SA', 'SU', 'TH', 'TU', 'WE'], 'google: every day is seven weekly blocks');
is(google({ extra: ['RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR'] }).length, 5, 'google: every weekday is five');
{ const r = google({ start: '20270111T103000', end: '20270111T115000', extra: ['RRULE:FREQ=WEEKLY;INTERVAL=2'] });
  is(r.slice(0, 2).map((x) => [x.key, x.day, x.series, x.repeat]), [[`${G}:2027-01-11`, '2027-01-11', G, undefined], [`${G}:2027-01-25`, '2027-01-25', G, undefined]], 'google: every two weeks is single blocks');
  ok(r.length > 25 && r.length < 32, 'google: they stop a year or so ahead'); }
{ const r = google({ start: '20270111T103000', end: '20270111T115000', extra: ['RRULE:FREQ=WEEKLY;INTERVAL=2'] }, { start: '20270126T103000', end: '20270126T115000', extra: ['RECURRENCE-ID;TZID=America/Los_Angeles:20270125T103000'] });
  is(r.filter((x) => x.key.endsWith('2027-01-25')).map((x) => x.day), ['2027-01-26'], 'google: a moved single occurrence replaces the original'); }
{ const [x] = google({ start: '20270121T040000Z', end: '20270121T050000Z' }); is([x.key, x.day, x.start, x.end, x.series], [G, '2027-01-20', 1200, 1260, undefined], 'google: an evening event sent in UTC is on the right day'); }
{ const [x] = google({ start: '20270120T230000', end: '20270121T010000' }); is([x.day, x.start, x.end], ['2027-01-20', 1380, 1440], 'google: past midnight stops at midnight'); }
is([google({ date: '20270120' }), google({ start: '20270120T100000', end: '20270121T100000' })], [[], []], 'google: all day and 24 hours are left out');
const invite = (stat) => read('google', [googleEvent({ start: '20270120T100000', end: '20270120T110000', extra: [`ATTENDEE;PARTSTAT=${stat}:mailto:me@example.invalid`] })], ['X-WR-CALNAME:me@example.invalid']).items.length;
is([invite('DECLINED'), invite('ACCEPTED')], [0, 1], 'google: a declined invitation is left out');
is(google({ start: '20270120T100000', end: '20270120T110000', extra: ['STATUS:CANCELLED'] }), [], 'google: a cancelled event is left out');
{ const [x] = google({ uid: 'abc_R20270201T183000@google.invalid', ...weekly() }); is([x.key, x.series], ['google:abc_R20270201T183000@google.invalid:MO', 'google:abc@google.invalid'], 'google: "this and following" stays in its series'); }
is(['ML Accelerators lecture', 'gym'].map((title) => { const [x] = google({ title, start: '20270120T100000', end: '20270120T110000' }); return [x.course, x.kind]; }), [['cs217', 'class'], [null, 'light']], 'google: a class by its title, or none');
is(google({ start: '20260601T100000', end: '20260601T110000' }), [], 'google: old one-offs are left out');
is(google({ start: '20270120T100000', end: '20270120T110000', tz: 'America/New_York' }).map((x) => x.start), [420], 'google: another time zone is converted');
is(google({ start: '20270120T100000', end: '20270120T110000', tz: 'Somewhere Odd' }).map((x) => x.start), [600], 'google: an unknown time zone reads as California');
is(read('google', [googleEvent({ start: '20270120T100000', end: '20270120T110000', extra: [] }).filter((l) => !l.startsWith('DTEND')).concat()]).items.map((x) => [x.start, x.end]), [[600, 615]], 'google: no end time');

// ---------- feeds that fail ----------
const bad = (f) => readFeeds([{ id: 'f1', source: 'canvas', ...f }], { courses: COURSES, nowMs });
is(bad({ ok: true, text: '<html>log in</html>' }), { results: [{ id: 'f1', source: 'canvas', ok: false, error: 'not-a-calendar', count: 0, capped: false }], items: [], about: {} }, 'feeds: a web page is not a calendar');
is(bad({ ok: true, text: ics([canvasEvent({ uid: 'event-assignment-1', url: 'assignment_1', title: 'a', start: '20270116T010000Z' })]).replace('END:VCALENDAR\r\n', '') }).results[0].error, 'not-a-calendar', 'feeds: a cut-off calendar is refused');
is(bad({ ok: false, error: 'timeout' }), { results: [{ id: 'f1', source: 'canvas', ok: false, error: 'timeout', count: 0, capped: false }], items: [], about: {} }, 'feeds: a failure is passed on');
{ const many = Array.from({ length: 1000 }, (_, i) => canvasEvent({ uid: `event-assignment-${i}`, url: `assignment_${i}`, title: 'a', start: '20270116T010000Z' }));
  const r = read('canvas', many).results[0]; is([r.ok, r.count, r.capped], [true, 1000, true], 'feeds: Canvas at its limit is marked');
  is(read('canvas', many.slice(1)).results[0].capped, false, 'feeds: under the limit is not'); }

// ---------- odd events (final review) ----------
{ const abroad = (tz, more = '') => google({ tz, start: '20260907T200000', end: '20260907T210000', extra: [`RRULE:FREQ=WEEKLY${more}`] });
  const k = abroad('Asia/Kolkata'), at = (d) => k.find((x) => x.day === d);
  is([at('2027-01-11')?.start, at('2027-03-15')?.start, k.some((x) => x.repeat)], [390, 450, false], 'google: a weekly call in India follows its own clock');
  is(abroad('Europe/London').some((x) => x.repeat), false, 'google: so does one in London');
  is(abroad('America/New_York').map((x) => [x.key, x.start, x.repeat]), [[`${G}:MO`, 1020, 'weekly']], 'google: one in New York stays a weekly block'); }
{ const good = googleEvent({ uid: 'ok@google.invalid', title: 'dinner', start: '20270120T180000', end: '20270120T190000' }), t0 = Date.now();
  for (const rule of ['FREQ=DAILY;INTERVAL=7;BYDAY=TU', 'FREQ=DAILY;INTERVAL=7;BYDAY=TU;COUNT=3', 'FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30', 'FREQ=HOURLY;BYMONTH=2;BYMONTHDAY=30', 'FREQ=SECONDLY;BYMONTH=2;BYMONTHDAY=30', 'FREQ=MONTHLY;BYMONTH=2;BYMONTHDAY=30', 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30', 'FREQ=DAILY;INTERVAL=999999999', 'FREQ=WEEKLY;INTERVAL=99999999;BYDAY=MO', 'FREQ=WEEKLY;BYMONTHDAY=3']) {
    const r = read('google', [googleEvent({ start: '20270104T103000', end: '20270104T115000', extra: [`RRULE:${rule}`] }), good]);
    is([r.results[0].ok, r.items.some((x) => x.title === 'dinner')], [true, true], `google: ${rule} can’t freeze or block the calendar`);
  }
  ok(Date.now() - t0 < 8000, 'google: and they’re given up on quickly');
  const r = read('google', [googleEvent({ start: '20270104T103000', end: '20270104T115000', extra: ['RRULE:FREQ=DAILY;INTERVAL=7;BYDAY=TU'] }), good]);
  is(r.results[0].unread, [G], 'google: an event it can’t read is named, so its blocks aren’t taken for gone'); }
// ---------- round 38: what an event's card shows ----------
{ const g = (extra, o = {}) => read('google', [googleEvent({ start: '20270112T103000', end: '20270112T115000', extra, ...o })]).about.f1;
  is(g(['LOCATION:Gates B1', 'DESCRIPTION:Bring a laptop.\\nRoom changes in week 3', 'X-GOOGLE-CONFERENCE:https://meet.invalid/abc']),
    { 'google:u1@google.invalid': { where: 'Gates B1', words: 'Bring a laptop.\nRoom changes in week 3', url: 'https://meet.invalid/abc' } }, 'details: place, words and call link');
  is(g(['DESCRIPTION:<p>Read <b>ch. 2</b> &amp\\; 3</p><ul><li>see <a href="https://x.invalid/a">the page</a></li></ul><script>alert(1)</script>'])['google:u1@google.invalid'].words,
    'Read ch. 2 & 3\nsee the page https://x.invalid/a', 'details: a description in HTML reads as text');
  is(g([]), {}, 'details: none, nothing kept');
  is(g(['X-GOOGLE-CONFERENCE:javascript:alert(1)']), {}, 'details: only web links');
  is(Object.keys(g(['LOCATION:Gates', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE'], { start: '20270111T103000', end: '20270111T115000' })), ['google:u1@google.invalid:MO', 'google:u1@google.invalid:WE'], 'details: every weekday of a class has them');
  ok(g([`DESCRIPTION:${'x'.repeat(5000)}`])['google:u1@google.invalid'].words.length <= 1000, 'details: long words are cut');
  const c = canvasEvent({ uid: 'event-assignment-11', url: 'assignment_11', title: 'HW 1 [EE-180]', start: '20270116T010000Z' });
  is(read('canvas', [c]).about.f1['canvas:assignment_11'], { url: 'https://canvas.invalid/calendar?include_contexts=course_1&month=01&year=2027#assignment_11' }, 'details: canvas’s own link'); }

done();
