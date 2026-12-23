// Comparing calendars with the planner: node tests/unit/calendars-reconcile.test.mjs (npm run test:unit).
import { COURSES, checker } from './calendar-fixtures.mjs';
import { reconcile, itemId } from '../../src/calendars/reconcile.js';
const { ok, is, done } = checker();
const NOW = Date.parse('2027-01-10T20:00:00Z');   // Sunday Jan 10, noon in California
const DAY = 864e5, clone = (x) => JSON.parse(JSON.stringify(x));

const fC = { id: 'fc', source: 'canvas', ok: true, count: 5, capped: false }, fG = { id: 'fg', source: 'google', ok: true, count: 5, capped: false };
const hw = (o = {}) => ({ type: 'deadline', source: 'canvas', key: 'canvas:assignment_1', feed: 'fc', title: 'HW 4', course: 'ee180', kind: 'hw', due: '2027-01-16T07:59:00.000Z', ...o });
const lec = (wd = 'MO', o = {}) => ({ type: 'block', source: 'google', key: `google:u1:${wd}`, feed: 'fg', title: 'CS 217 lecture', course: 'cs217', kind: 'class', day: { MO: '2027-01-04', TU: '2027-01-05', WE: '2027-01-06' }[wd], start: 630, end: 710, series: 'google:u1', repeat: 'weekly', ...o });
const one = (o = {}) => ({ type: 'block', source: 'google', key: 'google:d1', feed: 'fg', title: 'dinner', course: null, kind: 'light', day: '2027-01-12', start: 1080, end: 1140, ...o });
const empty = () => ({ deadlines: [], blocks: [], hidden: {} });

/** What store.actions.applyCalendar does, on plain arrays. */
function apply(state, ch) {
  const s = clone(state);
  for (const k of ['deadlines', 'blocks']) {
    s[k] = s[k].filter((x) => !ch[k].remove.includes(x.id));
    for (const u of ch[k].update) { const x = s[k].find((y) => y.id === u.id); for (const [f, v] of Object.entries(u.patch)) if (v === undefined) delete x[f]; else x[f] = v; }
    s[k].push(...ch[k].add);
  }
  return clone(s);
}
const raw = (state, items, { results = [fC, fG], nowMs = NOW } = {}) => reconcile({ ...clone(state), items: clone(items), results, courses: COURSES, nowMs });
const none = (ch) => ['deadlines', 'blocks'].every((k) => !ch[k].add.length && !ch[k].update.length && !ch[k].remove.length);
/** One check, then the same check again, which must find nothing to do. */
function check(state, items, opts = {}) {
  const before = JSON.stringify(state), next = apply(state, raw(state, items, opts)), again = raw(next, items, opts);
  if (!none(again)) ok(false, `a second check changes things: ${JSON.stringify(again)}`);
  if (JSON.stringify(state) !== before) ok(false, 'reconcile changed its input');
  return next;
}
const names = (s) => [...s.deadlines.map((d) => d.title), ...s.blocks.map((b) => b.label)];
const edit = (s, fn) => { const c = clone(s); fn(c); return c; };

// ---------- adding ----------
const A = check(empty(), [hw(), lec('MO'), lec('WE'), one()]);
is(A.deadlines, [{ id: itemId('canvas:assignment_1', 'deadline'), title: 'HW 4', due: '2027-01-16T07:59:00.000Z', course: 'ee180', kind: 'hw', src: { key: 'canvas:assignment_1', feed: 'fc', title: 'HW 4', course: 'ee180', kind: 'hw' } }], 'adds a deadline');
is([A.blocks.length, A.blocks[0].series === A.blocks[1].series, 'course' in A.blocks[2], A.blocks[0].repeat, A.blocks[0].src.series], [3, true, false, 'weekly', 'google:u1'], 'adds weekly and single blocks');
ok(/^dc[a-z0-9]+$/.test(A.deadlines[0].id) && /^bc[a-z0-9]+$/.test(A.blocks[0].id), 'ids are letters and digits');
is(names(check(empty(), [hw({ due: '2027-01-09T07:59:00.000Z' }), one({ day: '2027-01-09' }), lec('MO', { until: '2027-01-08' })])), [], 'nothing that is over gets added');
is([names(check(empty(), [one({ day: '2027-05-09' })])), names(check(empty(), [one({ day: '2027-05-11' })]))], [['dinner'], []], 'single Google events: up to 120 days ahead');
is(names(check(empty(), [hw({ due: '2027-10-16T07:59:00.000Z' })])), ['HW 4'], 'Canvas deadlines: any time ahead');
is(raw(empty(), [hw(), lec()]).blocks.add[0].id, raw(empty(), [lec(), hw()]).blocks.add[0].id, 'two devices give an item the same id');
check(empty(), [hw({ title: 'Réading, part 2 🎉, "quoted"' }), hw({ key: 'canvas:assignment_2', title: 'x'.repeat(200) }), one({ title: '' }), hw({ key: 'canvas:assignment_3', title: '' })]);

// ---------- following the source, keeping what Val did ----------
const moved = hw({ due: '2027-01-20T07:59:00.000Z', title: 'HW 4 (v2)' });
is([check(A, [moved, lec('MO'), lec('WE'), one()]).deadlines[0]].map((d) => [d.due, d.title]), [['2027-01-20T07:59:00.000Z', 'HW 4 (v2)']], 'a moved due date and a new name are followed');
{ const s = check(edit(A, (x) => { x.deadlines[0].done = 5; }), [moved, lec('MO'), lec('WE'), one()]).deadlines[0]; is([s.done, s.due], [5, '2027-01-20T07:59:00.000Z'], 'crossed off stays crossed off, and still moves'); }
{ const s = check(edit(A, (x) => { x.blocks[0].label = 'my lecture'; x.blocks[0].kind = 'deep'; }), [hw(), lec('MO', { title: 'CS 217 new', start: 660, end: 740, course: null }), lec('WE'), one()]).blocks[0];
  is([s.label, s.kind, s.start, s.course], ['my lecture', 'deep', 660, undefined], 'only what Val changed stays Val’s'); }
is(names(check({ ...edit(A, (x) => { x.deadlines = []; }), hidden: { 'canvas:assignment_1': 1 } }, [moved, lec('MO'), lec('WE'), one()])).includes('HW 4 (v2)'), false, 'deleted by Val: stays gone, even when it changes');
is(check({ ...A, hidden: { 'canvas:assignment_1': 1 } }, [hw(), lec('MO'), lec('WE'), one()]).deadlines, [], 'the hidden list wins over an item a merge brought back');

// ---------- weekly blocks ----------
const W = check(empty(), [lec('MO'), lec('WE')]);
{ const s = check(edit(W, (x) => { x.blocks[1].skip = ['2027-01-13']; }), [lec('MO'), lec('WE', { skip: ['2027-01-27'] })]); is(s.blocks[1].skip, ['2027-01-13', '2027-01-27'], 'Val’s skipped week and the calendar’s');
  is(check(s, [lec('MO'), lec('WE')]).blocks[1].skip, ['2027-01-13'], 'the calendar can take its own skip back'); }
const guest = one({ key: 'google:u1:2027-01-20', title: 'CS 217 lecture', course: 'cs217', kind: 'class', day: '2027-01-21', series: 'google:u1', originalDay: '2027-01-20' });
is(check(W, [lec('MO'), lec('WE', { skip: ['2027-01-20'] }), guest]).blocks.length, 3, 'one week moved: a single block');
{ const s = check(edit(W, (x) => { x.blocks[1].skip = ['2027-01-20']; }), [lec('MO'), lec('WE', { skip: ['2027-01-20'] }), guest]); is(s.blocks.length, 2, 'a week Val removed isn’t added back when it moves'); }
const ends = [lec('MO', { until: '2027-03-10' }), lec('WE', { until: '2027-03-10' })];
is(check(W, ends).blocks.map((b) => b.until), ['2027-03-10', '2027-03-10'], 'an end date arrives');
is(check(check(W, ends), [lec('MO'), lec('WE')]).blocks.map((b) => b.until), [undefined, undefined], 'and goes away again');
const renamed = edit(W, (x) => { x.blocks[0].label = 'lecture w/ friends'; });
{ const s = check(renamed, [lec('TU'), lec('WE')]); const tu = s.blocks.find((b) => b.src.key.endsWith(':TU')); is([tu.label, tu.src.title], ['lecture w/ friends', 'CS 217 lecture'], 'a new weekday takes Val’s name'); }
const split = (wd, day) => lec(wd, { key: `google:u1_R20270201T183000:${wd}`, day, start: 700, end: 780 });
{ const s = check(renamed, [lec('MO', { until: '2027-01-27' }), lec('WE', { until: '2027-01-27' }), split('MO', '2027-02-01'), split('WE', '2027-02-03')]);
  is(s.blocks.map((b) => b.label), ['lecture w/ friends', 'CS 217 lecture', 'lecture w/ friends', 'CS 217 lecture'], 'a split series takes Val’s name on the same weekday');
  ok(s.blocks[0].series !== s.blocks[2].series, 'the two halves are listed apart'); }
is(check({ ...empty(), hidden: { 'google:u1': 1, 'google:u1:MO': 1, 'google:u1:WE': 1 } }, [lec('MO'), lec('WE'), lec('TU'), split('MO', '2027-02-01'), guest]).blocks, [], 'a hidden series stays hidden: splits, new weekdays, moved weeks');
is(check({ ...empty(), hidden: { 'google:u1:MO': 1 } }, [lec('MO'), lec('WE'), split('MO', '2027-02-01'), split('WE', '2027-02-03')]).blocks.map((b) => b.src.key.slice(-2)), ['WE', 'WE'], 'only Monday deleted: Mondays stay gone after a split too');

// ---------- things that vanish ----------
is(names(check(A, [])), ['CS 217 lecture', 'CS 217 lecture'], 'upcoming things that vanish are removed');
is(check(A, []).blocks.map((b) => b.until), ['2027-01-09', '2027-01-09'], 'a weekly event that had started ends yesterday');
ok(none(raw(check(A, []), [], { nowMs: NOW + DAY })), 'and doesn’t change again the next day');
is(check(check(A, []), [lec('MO'), lec('WE')]).blocks.map((b) => b.until), [undefined, undefined], 'and comes back if the event does');
is(check(check(empty(), [lec('MO', { day: '2027-01-11' })]), []).blocks, [], 'a weekly event that hadn’t started is removed');
is(check(edit(A, (x) => { x.deadlines[0].done = 5; }), []).deadlines.length, 1, 'crossed off: kept');
is(check(A, [], { nowMs: NOW + 40 * DAY }).deadlines.length, 1, 'past: kept');
for (const [why, r] of [['failed', { ok: false, error: 'http', count: 0 }], ['is empty', { count: 0 }], ['is at its limit', { capped: true }]]) is(check(A, [lec('MO'), lec('WE'), one()], { results: [{ ...fC, ...r }, fG] }).deadlines.length, 1, `a feed that ${why} removes nothing`);
is(names(check(A, [hw()], { results: [fC, { ...fG, id: 'other' }] })).includes('dinner'), false, 'a calendar taken out: its items go');
is(names(check(A, [hw()], { results: [fC] })).includes('dinner'), true, 'no Google calendar at all: nothing is removed');
is(check(A, [hw({ feed: 'new' }), lec('MO'), lec('WE'), one()], { results: [{ ...fC, id: 'new' }, fG] }).deadlines[0].src.feed, 'new', 'a new link for the same calendar');

// ---------- linking what Val typed ----------
const typed = (o = {}) => ({ id: 'd1', title: 'EE 180 · homework 4', due: '2027-01-15T20:00:00.000Z', course: 'ee180', kind: 'lab', ...o });
const withD = (...ds) => ({ ...empty(), deadlines: ds });
{ const s = check(withD(typed()), [hw()]); is([s.deadlines.length, s.deadlines[0].id, s.deadlines[0].title, s.deadlines[0].kind, s.deadlines[0].due, s.deadlines[0].src.linked], [1, 'd1', 'EE 180 · homework 4', 'lab', '2027-01-16T07:59:00.000Z', true], 'a typed deadline is linked, not doubled');
  is(check(s, []).deadlines, [{ ...typed(), due: '2027-01-16T07:59:00.000Z' }], 'and is Val’s own again if the calendar drops it'); }
for (const [why, o] of [['another class', { course: 'cs217' }], ['another day', { due: '2027-01-16T20:00:00.000Z' }], ['another name', { title: 'hw 5' }], ['no class', { course: null }]]) is(check(withD(typed(o)), [hw()]).deadlines.length, 2, `not linked: ${why}`);
{ const s = check(withD(typed(), typed({ id: 'd2' })), [hw()]); is([s.deadlines.length, s.deadlines.filter((d) => d.src).length], [3, 1], 'two typed ones fit: neither is linked'); }
{ const s = check(withD(typed()), [hw(), hw({ key: 'canvas:assignment_2' })]); is([s.deadlines.length, s.deadlines[0].src], [3, undefined], 'two items fit one typed one: not linked'); }
const typedB = (o = {}) => ({ id: 'b1', label: 'accelerators', kind: 'class', course: 'cs217', day: '2027-01-11', start: 635, end: 700, repeat: 'weekly', series: 's1', ...o });
const withB = (...bs) => ({ ...empty(), blocks: bs });
{ const s = check(withB(typedB({ skip: ['2027-01-18'] })), [lec('MO', { until: '2027-03-10' })]); is([s.blocks.length, s.blocks[0].id, s.blocks[0].start, s.blocks[0].label, s.blocks[0].until, s.blocks[0].series], [1, 'b1', 630, 'accelerators', '2027-03-10', 's1'], 'a typed weekly block is linked');
  const b = check(s, []).blocks[0]; is([b.src, b.until, b.repeat, b.skip], [undefined, undefined, 'weekly', ['2027-01-18']], 'and keeps repeating if the calendar drops it'); }
for (const [why, o] of [['another weekday', { day: '2027-01-12' }], ['a one-off', { repeat: undefined }], ['20 minutes apart', { start: 650 }], ['another class and name', { course: 'ee180' }], ['a scheduled to-do', { taskId: 't1', kind: 'task' }], ['a scheduled deadline', { deadlineId: 'd9', kind: 'task' }]]) is(check(withB(typedB(o)), [lec('MO')]).blocks.length, 2, `block not linked: ${why}`);
is(check(withB({ id: 'b1', label: 'Dinner', kind: 'light', day: '2027-01-12', start: 1080, end: 1200 }), [one()]).blocks.map((b) => [b.id, b.end]), [['b1', 1140]], 'a typed one-off is linked by name');
{ const mine = withB(typedB({ id: 'zz', kind: 'deep', day: '2027-01-14', repeat: undefined })); is(check(mine, [lec('MO')]).blocks[0], clone(mine.blocks[0]), 'anything else Val typed is untouched'); }

// ---------- the same thing twice in the calendars ----------
const mine = hw({ key: 'canvas:calendar_event_7', title: 'EE 180 hw 4', personal: true });
const P = check(empty(), [mine]);
is(P.deadlines.map((d) => d.title), ['EE 180 hw 4'], 'a personal Canvas event');
{ const s = check(edit(P, (x) => { x.deadlines[0].done = 5; }), [mine, hw({ title: 'Homework 4: Caches' })]); is(s.deadlines.map((d) => [d.done, d.src.key, d.title]), [[5, 'canvas:assignment_1', 'Homework 4: Caches']], 'the real assignment takes over its item');
  is(check(s, [mine, hw({ title: 'Homework 4: Caches', due: '2027-01-20T07:59:00.000Z' })]).deadlines.length, 1, 'and the personal event stays out when the assignment later moves'); }
is(check({ ...empty(), hidden: { 'canvas:calendar_event_7': 1 } }, [mine, hw()]).deadlines.length, 1, 'deleting the personal copy never hides the real one');
const review = one({ source: 'canvas', feed: 'fc', key: 'canvas:calendar_event_8', title: 'CS 217 class', course: 'cs217', kind: 'class', day: '2027-01-11', start: 660, end: 720 });
is(check(empty(), [review, lec('MO')]).blocks.length, 1, 'a Canvas course event during the same class is left out');
is(check(empty(), [{ ...review, course: 'ee180' }, lec('MO')]).blocks.length, 2, 'for another class it is added');
is(check(withB(typedB({ kind: 'deep', repeat: undefined, start: 600, end: 720 })), [review]).blocks.length, 2, 'Val’s own study time doesn’t hide a review session');
{ const dup = edit(A, (x) => { x.deadlines.push({ ...x.deadlines[0], id: 'd9', src: { ...x.deadlines[0].src, linked: true } }); }); is(check(dup, [hw(), lec('MO'), lec('WE'), one()]).deadlines.map((d) => d.id), ['d9'], 'two copies of one item: the linked one stays');
  const dup2 = edit(A, (x) => { x.deadlines.push({ ...x.deadlines[0], id: 'zz', done: 5 }); }); is(check(dup2, [hw(), lec('MO'), lec('WE'), one()]).deadlines.map((d) => d.id), ['zz'], 'two copies: the crossed-off one stays'); }
{ const both = [one({ feed: 'fh' }), one()], rs = { results: [fC, fG, { ...fG, id: 'fh' }] };
  const s = check(empty(), both, rs); is(s.blocks.length, 1, 'an event in two Google calendars is added once'); is(check(s, [...both].reverse(), rs).blocks[0].src.feed, s.blocks[0].src.feed, 'and stays with the calendar it came from'); }
is(names(check(check(empty(), [one({ key: 'google:x', title: 'CS 217 extra', course: 'cs217', kind: 'class', day: '2027-01-11', start: 660, end: 720 })]), [review])), ['CS 217 class'], 'an event that vanishes doesn’t hold back the one that replaces it');
{ const s = check(withD(typed()), [hw()]); is(check(s, [hw({ key: 'canvas:assignment_99' })]).deadlines.map((d) => [d.id, d.src.key]), [['d1', 'canvas:assignment_99']], 'an assignment made again links to the same typed deadline'); }
// ---------- found by the final review ----------
const personal = (n, title) => hw({ key: `canvas:calendar_event_${n}`, title, personal: true });
is(names(check(empty(), [personal(7, 'EE 180 lab 3 prelab'), hw({ title: 'Lab 3 report' })])), ['EE 180 lab 3 prelab', 'Lab 3 report'], 'a prelab isn’t the report');
is(names(check(empty(), [personal(7, 'hw 4 written'), personal(8, 'hw 4 code'), hw()])).length, 3, 'two parts Val typed and the assignment all stay');
is(names(check(empty(), [personal(7, 'hw 4'), personal(8, 'EE 180 hw 4'), hw()])).length, 3, 'two personal events fit one assignment: neither gives way');
is(check(withD(typed({ title: 'lab 3 prelab' })), [hw({ title: 'Lab 3 report' })]).deadlines.length, 2, 'a typed prelab isn’t linked to the report');
{ const two = check(empty(), [one(), one({ key: 'google:g2', feed: 'fg2', title: 'gym' })], { results: [fC, fG, { ...fG, id: 'fg2' }] });
  const reset = (o) => names(check(two, [one({ key: 'google:g2', feed: 'fg2', title: 'gym' })], { results: [fC, { ...fG, id: 'fnew', ...o }, { ...fG, id: 'fg2' }] }));
  is([reset({ ok: false, count: 0 }), reset({})], [['dinner', 'gym'], ['gym']], 'a reset link that fails removes nothing; once every calendar loads, what’s missing goes'); }
is(names(check(A, [hw(), lec('MO'), lec('WE')], { results: [fC, { ...fG, unread: ['google:d1'] }] })).includes('dinner'), true, 'an event that couldn’t be read isn’t gone');
is(names(check(A, [hw(), lec('MO'), lec('WE')], { results: [fC, { ...fG, unread: ['google:d'] }] })).includes('dinner'), false, 'others still go');
{ const s = check(edit(W, (x) => { x.blocks[0].skip = ['2027-02-15']; }), [lec('MO', { until: '2027-01-27' }), lec('WE', { until: '2027-01-27' }), split('MO', '2027-02-01'), split('WE', '2027-02-03')]);
  is(s.blocks.map((b) => b.skip), [['2027-02-15'], undefined, ['2027-02-15'], undefined], 'a week Val removed stays gone after a split');
  const late = one({ key: 'google:u1_R20270201T183000:2027-02-15', title: 'CS 217 lecture', course: 'cs217', kind: 'class', day: '2027-02-16', series: 'google:u1', originalDay: '2027-02-15' });
  is(check(edit(W, (x) => { x.blocks[0].skip = ['2027-02-15']; }), [lec('MO', { until: '2027-01-27' }), lec('WE'), split('MO', '2027-02-01'), late]).blocks.length, 3, 'even when that week moves in the same check'); }
{ const old = { ...clone(W.blocks[0]), id: 'old', until: '2027-01-05' }; is(check({ ...empty(), blocks: [old], hidden: { 'google:u1': 1 } }, []).blocks.map((b) => b.id), ['old'], 'hiding a series leaves the half that already ended'); }
is(check(edit(check(empty(), [lec('MO')]), (x) => { x.blocks[0].skip = ['2027-01-11']; }), [review, lec('MO')]).blocks.length, 1, 'removing one week of a class doesn’t bring in Canvas’s copy of it');
{ const s = check(withB(typedB()), [lec('MO', { until: '2027-03-10' })]); is(check(s, [], { nowMs: NOW + 90 * DAY }).blocks.map((b) => [b.until, b.src]), [['2027-03-10', undefined]], 'a typed class that is over doesn’t start again when the calendar drops it'); }
is(names(check(P, [{ ...review, key: 'canvas:calendar_event_7', source: 'canvas' }])), ['CS 217 class'], 'an item that turns from a deadline into a block moves across');
done();
