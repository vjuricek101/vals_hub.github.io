// When calendars are checked, against the real store: node tests/unit/calendars-run.test.mjs (npm run test:unit).
import { ics, canvasEvent, googleEvent, checker } from './calendar-fixtures.mjs';
const mem = new Map();
const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.localStorage = storage; globalThis.location = { search: '' }; globalThis.addEventListener = () => {};
const { store, persistence } = await import('../../src/store.js');
const { createCalendars } = await import('../../src/calendars/index.js');
const { ok, is, done } = checker();
const S = store.state, H = 3600e3, T0 = Date.parse('2027-01-10T20:00:00Z');

const hw = (n, title = `HW ${n} [EE-180]`, start = '20270116T010000Z') => canvasEvent({ uid: `event-assignment-${n}`, url: `assignment_${n}`, title, start });
const CANVAS = ics([hw(1), hw(2)]), GOOGLE = ics([googleEvent({ start: '20270104T103000', end: '20270104T115000', extra: ['RRULE:FREQ=WEEKLY;BYDAY=MO,WE'] }), googleEvent({ uid: 'd@google.invalid', title: 'dinner', start: '20270112T180000', end: '20270112T190000' })]);
const cf = { id: 'fc', source: 'canvas', ok: true, text: CANVAS }, gf = { id: 'fg', source: 'google', ok: true, text: GOOGLE };
/** A fresh planner and a runner whose replies and clock the test controls. */
function setup(reply = () => [cf, gf], sources = null) {   // null = what the site uses
  persistence.reset(); mem.delete('hub.v1.calendars');
  const t = { now: T0, fetches: 0, reply, changes: 0 };
  t.c = createCalendars({ store, storage, ...(sources && { sources }), nowMs: () => t.now, onChange: () => { t.changes++; }, fetchFeeds: async () => { t.fetches++; return t.reply(); } });
  return t;
}
const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };

{ const t = setup(); is(t.c.state(), { at: 0, busy: false, problem: false, canvas: null, google: null }, 'before the first check');
  await t.c.maybeCheck();
  is([S.deadlines.length, S.blocks.length], [2, 3], 'a check fills the planner');
  is(t.c.state(), { at: T0, busy: false, problem: false, canvas: { status: 'ok', count: 2 }, google: { status: 'ok', count: 2 } }, 'counts what’s coming, a weekly event once');
  ok(t.changes >= 2, 'says when it starts and ends');
  t.now += 59 * 60e3; await t.c.maybeCheck(); is(t.fetches, 1, 'not again within the hour');
  t.now += 60e3; await t.c.maybeCheck(); is(t.fetches, 2, 'again after an hour');
  await t.c.check(); is(t.fetches, 3, 'sync now always checks');
  const again = createCalendars({ store, storage, nowMs: () => t.now, fetchFeeds: async () => { t.fetches++; return []; } }); await again.maybeCheck(); is(t.fetches, 3, 'the last check is remembered on this device'); }

{ const t = setup(); await t.c.check(); persistence.applyRemote('deadlines', persistence.read('deadlines')); persistence.applyRemote('blocks', persistence.read('blocks'));
  const seen = []; const off = store.on('change', ({ evt }) => seen.push(evt)); await t.c.check(); off(); is(seen, [], 'a second check, after a trip through sync, changes nothing'); }

{ const t = setup(); const g = gate(); t.reply = () => g.p; const a = t.c.check(), b = t.c.check(), m = t.c.maybeCheck(); ok(t.c.state().busy, 'busy while loading'); g.open([cf, gf]); await Promise.all([a, b, m]); is(t.fetches, 1, 'never two checks at once'); }

{ const t = setup(); await t.c.check(); const g = gate(); t.reply = () => g.p; const p = t.c.check();
  store.actions.addDeadline({ title: 'mine', due: '2027-02-01T20:00:00Z' }); store.actions.setDeadlineDone(S.deadlines[0].id, true); store.actions.removeDeadline(S.deadlines[1].id);
  g.open([{ ...cf, text: ics([hw(1, 'HW 1 [EE-180]', '20270120T010000Z'), hw(2)]) }, gf]); await p;
  is(S.deadlines.map((d) => [d.title, !!d.done, d.due.slice(0, 10)]), [['HW 1', true, '2027-01-20'], ['mine', false, '2027-02-01']], 'what Val does while it loads survives'); }

{ const t = setup(); const g = gate(); t.reply = () => g.p; const p = t.c.check(); t.c.reset(); g.open([cf, gf]); await p; is([S.deadlines.length, mem.has('hub.v1.calendars'), t.c.state().at], [0, false, 0], 'signed out while it loads: nothing is applied or saved');
  await t.c.check(); is(S.deadlines.length, 2, 'and it works again afterwards'); }

{ const t = setup(); await t.c.check(); t.reply = () => { throw new Error('offline'); }; t.now += H; await t.c.maybeCheck();
  is([S.deadlines.length, t.c.state().canvas.status, t.c.state().google.status, t.c.state().at], [2, 'error', 'error', T0], 'a failed check changes nothing');
  t.now += 59e3; await t.c.maybeCheck(); is(t.fetches, 2, 'and isn’t tried again at once');
  t.now += 1e3; await t.c.maybeCheck(); is(t.fetches, 3, 'but after a minute, not an hour');
  t.now += 22 * H; await t.c.check(); is(t.c.state().problem, false, 'under a day of failing: no fuss');
  t.now += 3 * H; is(t.c.state().problem, true, 'over a day: a problem');
  t.reply = () => [cf, gf]; await t.c.check(); is([t.c.state().problem, t.c.state().canvas.status], [false, 'ok'], 'cleared by a check that works'); }

{ const t = setup(() => [cf, gf, { id: 'g2', source: 'google', ok: false, error: 'http' }]); await t.c.check(); is([t.c.state().canvas.status, t.c.state().google.status], ['ok', 'error'], 'one of two Google calendars failing shows'); }
{ const t = setup(() => [cf]); await t.c.check(); t.now += 48 * H; await t.c.check(); is([t.c.state().google, t.c.state().problem], [{ status: 'unset', count: 0 }, false], 'a calendar that isn’t set up is not a problem'); }
{ const why = async (...feeds) => { const t = setup(() => feeds); await t.c.check(); const s = t.c.state(); return [s.canvas.why, s.google.why]; }, bad = (source, error) => ({ id: source, source, ok: false, error });
  is(await why(bad('canvas', 'http'), gf), ['link didn’t open', undefined], 'says why one calendar failed');
  is(await why(cf, gf, bad('google', 'not-a-calendar')), [undefined, 'link 2 isn’t a calendar'], 'and which of several links it was');
  const t = setup(() => { throw Object.assign(new Error('x'), { why: 'wrong user id' }); }); await t.c.check(); is([t.c.state().canvas.why, t.c.state().google.why], ['wrong user id', 'wrong user id'], 'says why the whole check failed'); }
{ const t = setup(() => 'nonsense'); await t.c.check(); is(t.c.state().canvas.status, 'error', 'a strange reply counts as a failure'); }
{ const t = setup(); await t.c.check(); is([t.c.state().canvas?.status, S.deadlines.length], ['ok', 2], 'the site brings Canvas in as hard deadlines'); }
// one calendar source switched off (as Canvas was, rounds 34 to 37)
{ const t = setup(() => [{ id: 'fc', source: 'canvas', ok: false, error: 'not-a-calendar' }, gf], ['google']); await t.c.check();
  is([t.c.state().canvas, t.c.state().google.status, t.c.state().problem], [null, 'ok', false], 'a Canvas link that is still saved is ignored, even a broken one');
  t.now += 59 * 60e3; await t.c.maybeCheck(); is(t.fetches, 1, 'and doesn’t cause a retry every minute'); }
{ const t = setup(); await t.c.check(); const d = JSON.stringify(S.deadlines); const c = createCalendars({ store, storage, sources: ['google'], nowMs: () => t.now, fetchFeeds: async () => [cf, gf] });
  is([c.state().canvas, (await c.check(), JSON.stringify(S.deadlines)) === d], [null, true], 'deadlines Canvas already brought in stay'); }
// ---------- round 38: event details stay on this device ----------
{ const { detailsOf } = await import('../../src/calendars/details.js');
  const t = setup(), place = (w) => ({ ...gf, text: ics([googleEvent({ uid: 'd@google.invalid', title: 'dinner', start: '20270112T180000', end: '20270112T190000', extra: [`LOCATION:${w}`] })]) });
  t.reply = () => [cf, place('Mina’s')]; await t.c.check();
  is(detailsOf('google:d@google.invalid', storage), { where: 'Mina’s' }, 'details: found by the event’s key');
  ok(!JSON.stringify(S.blocks).includes('Mina') && !JSON.stringify(persistence.read('blocks')).includes('Mina'), 'details: not in the planner itself, so never synced');
  t.reply = () => [cf, { ...gf, ok: false, error: 'http' }]; await t.c.check(); is(detailsOf('google:d@google.invalid', storage)?.where, 'Mina’s', 'details: kept while a calendar can’t be read');
  t.reply = () => [cf, place('home')]; await t.c.check(); is(detailsOf('google:d@google.invalid', storage)?.where, 'home', 'details: follow the calendar');
  is(detailsOf('google:nope', storage), null, 'details: none');
  const old = JSON.parse(mem.get('hub.v1.calendars')); delete old.about; mem.set('hub.v1.calendars', JSON.stringify(old)); let n = 0;
  const c2 = createCalendars({ store, storage, nowMs: () => t.now, fetchFeeds: async () => { n++; return [cf, place('home')]; } }); await c2.maybeCheck(); await c2.maybeCheck();
  is(n, 1, 'details: a browser that has none yet looks at once, once');
  t.c.reset(); is([detailsOf('google:d@google.invalid', storage), mem.has('hub.v1.calendar-details')], [null, false], 'details: gone after signing out'); }

done();
