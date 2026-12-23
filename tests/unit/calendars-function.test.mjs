// The calendars Edge Function: node tests/unit/calendars-function.test.mjs (npm run test:unit). Links and ids are invented.
import { ics, checker } from './calendar-fixtures.mjs';
import { createHandler } from '../../supabase/functions/calendars/index.ts';
const { ok, is, done } = checker();
const SITE = 'https://vjuricek101.github.io', C = 'https://canvas.invalid/feeds/SECRETCANVAS.ics', G1 = 'https://google.invalid/SECRETONE/basic.ics', G2 = 'https://google.invalid/SECRETTWO/basic.ics';
const cal = ics([]);
const ENV = { SUPABASE_URL: 'https://db.invalid', CALENDAR_OWNER_ID: 'val-id', CANVAS_ICS_URL: C, GOOGLE_ICS_URLS: `${G1}, ${G2}` };
const logs = []; for (const k of ['log', 'warn', 'error', 'info']) { const real = console[k]; console[k] = (...a) => { logs.push(a.map(String).join(' ')); real(...a); }; }

function setup({ env = ENV, user = 'val-id', auth = 200, feed = () => new Response(cal) } = {}) {
  const calls = [];
  const handler = createHandler({ env: (n) => env[n], fetch: async (url, init = {}) => {
    calls.push({ url: String(url), headers: new Headers(init.headers), signal: init.signal });
    if (String(url).startsWith('https://db.invalid')) return auth === 200 ? Response.json({ id: user }) : new Response('{}', { status: auth });
    return feed(String(url));
  } });
  const send = (o = {}) => handler(new Request('https://db.invalid/functions/v1/calendars', { method: 'POST', headers: { Origin: SITE, Authorization: 'Bearer tok', apikey: 'pub', ...o.headers }, ...(o.method ? { method: o.method } : {}) }));
  return { send, calls, feeds: () => calls.filter((c) => !c.url.startsWith('https://db.invalid')) };
}
const body = async (s) => (await (await s.send()).json()).feeds;

// ---------- who may call it ----------
{ const { send } = setup(); const r = await send({ method: 'OPTIONS' });
  is([r.status, r.headers.get('access-control-allow-origin'), r.headers.get('access-control-allow-headers')], [204, SITE, 'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage'], 'preflight from the site');
  is((await send({ method: 'OPTIONS', headers: { Origin: 'https://evil.example' } })).headers.get('access-control-allow-origin'), null, 'preflight from elsewhere gets no permission');
  is((await send({ headers: { Origin: 'http://localhost:5182' } })).headers.get('access-control-allow-origin'), 'http://localhost:5182', 'the test port is allowed');
  is((await send({ method: 'GET' })).status, 405, 'only POST'); }
for (const [why, o, headers, want] of [['no sign-in', {}, { Authorization: '' }, 401], ['a refused sign-in', { auth: 401 }, {}, 401], ['someone else', { user: 'other' }, {}, 403], ['no owner set', { env: { ...ENV, CALENDAR_OWNER_ID: undefined }, user: undefined }, {}, 403]]) {
  const s = setup(o); is([(await s.send({ headers })).status, s.feeds().length], [want, 0], `${why}: ${want}, and no feed is fetched`);
}
{ const s = setup(); await s.send(); const a = s.calls[0]; is([a.url, a.headers.get('authorization'), a.headers.get('apikey')], ['https://db.invalid/auth/v1/user', 'Bearer tok', 'pub'], 'asks the sign-in server who is calling');
  ok(s.feeds().every((c) => !c.headers.get('authorization') && !c.headers.get('apikey')), 'the sign-in is never sent to a calendar'); }

// ---------- feeds ----------
{ const f = await body(setup()), again = await body(setup());
  is(f.map((x) => [x.source, x.ok, x.text === cal]), [['canvas', true, true], ['google', true, true], ['google', true, true]], 'three calendars');
  ok(f.every((x) => /^[0-9a-f]{8}$/.test(x.id)) && new Set(f.map((x) => x.id)).size === 3 && f.every((x, i) => x.id === again[i].id), 'each has a short id that stays the same'); }
is(await body(setup({ env: { SUPABASE_URL: ENV.SUPABASE_URL, CALENDAR_OWNER_ID: 'val-id' } })), [], 'nothing set up: no feeds');
const timeout = () => { throw new DOMException(`timed out ${C}`, 'TimeoutError'); };
const failing = [['http', () => new Response(`no ${C}`, { status: 500 })], ['http', () => { throw new TypeError(`bad ${C}`); }], ['timeout', timeout], ['too-big', () => new Response('x'.repeat(5 * 1024 * 1024 + 1))], ['not-a-calendar', () => new Response(`<html>${C}</html>`)]];
let said = '';
for (const [want, bad] of failing) {
  const s = setup({ feed: (u) => (u === C ? bad() : new Response(cal)) }), r = await s.send(), t = await r.text(); said += t;
  is(JSON.parse(t).feeds.map((x) => [x.ok, x.error]), [[false, want], [true, undefined], [true, undefined]], `a feed that fails (${want}) doesn’t stop the others`);
}
{ const s = setup({ env: { ...ENV, CANVAS_ICS_URL: C.replace('https', 'http') } }); const f = await body(s); is([f[0].error, s.feeds().length], ['http', 2], 'only https links are fetched'); }
{ const s = setup({ env: { ...ENV, CANVAS_ICS_URL: 'webcal://canvas.invalid/feeds/SECRETCANVAS.ics' } }); await body(s); is(s.feeds()[0].url, C, 'a webcal link is the same link over https'); }
{ const s = setup(); await s.send(); ok(s.feeds().every((c) => c.signal), 'every fetch can time out'); is((await s.send()).headers.get('cache-control'), 'no-store', 'never cached'); }
ok(!/SECRET/.test(said + logs.join('\n')), 'no link in any reply or log');
done();
