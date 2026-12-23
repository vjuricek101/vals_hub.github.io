// What the sync panel is told about the calendars, with the real sync code and an invented server and sign-in:
// node tests/unit/calendars-panel.test.mjs (npm run test:unit).
import { ics, canvasEvent, checker } from './calendar-fixtures.mjs';
const { ok, is, done } = checker();
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.location = { search: '', href: 'http://localhost/' }; globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {}; globalThis.window = globalThis;   // supabase-js reads a saved sign-in only in a browser
globalThis.document = { hidden: false, visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
globalThis.WebSocket = class { readyState = 0; addEventListener() {} send() {} close() {} };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), exp = Math.floor(Date.now() / 1000) + 86400;
mem.set('hub.v1.auth', JSON.stringify({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp })}.${b64('x')}`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: { id: 'u1', email: 'test@example.invalid' } }));
// this browser looked a minute ago, so the next look is an hour off
mem.set('hub.v1.calendars', JSON.stringify({ v: 1, tried: Date.now() - 6e4, at: Date.now() - 6e4, failing: 0, status: { canvas: 'ok', google: 'ok' } }));
const calls = []; let refuse = null;   // refuse = [status, headers]: how the function turns a call down
globalThis.fetch = async (url) => {
  const path = new URL(String(url?.url || url)).pathname; calls.push(path);
  if (refuse && path.startsWith('/functions/')) return new Response('{}', { status: refuse[0], headers: { 'Content-Type': 'application/json', ...refuse[1] } });
  const soon = new Date(Date.now() + 5 * 864e5).toISOString().replace(/[-:]|\.\d+/g, '');
  const body = path.startsWith('/functions/') ? { feeds: [{ id: 'fc', source: 'canvas', ok: true, text: ics([canvasEvent({ uid: 'event-assignment-1', url: 'assignment_1', title: 'HW 1 [EE-180]', start: soon })]) }] } : [];
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
const { createSync } = await import('../../src/sync/sync.js');
const { CALENDARS_FUNCTION } = await import('../../src/sync/config.js');
const sync = createSync(); let seen = null; sync.onChange((s) => { seen = s; });
const until = async (f) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 30)); };
await until(() => seen?.status === 'synced' && seen.calendars);
is([seen?.status, seen?.calendars?.canvas?.status], ['synced', 'ok'], 'after a reload the panel shows the last look, without waiting for the next one');
ok(!calls.some((p) => p.startsWith('/functions/')), 'and nothing is fetched again within the hour');
await sync.syncNow();
is([calls.filter((p) => p.startsWith('/functions/')), seen.calendars.canvas], [[`/functions/v1/${CALENDARS_FUNCTION}`], { status: 'ok', count: 1 }], 'sync now asks the function and shows what came in');
for (const [r, why] of [[[404], 'no function there'], [[403], 'wrong user id'], [[401], 'sign-in refused'], [[401, { 'sb-error-code': 'UNAUTHORIZED_ASYMMETRIC_JWT' }], 'blocked by Verify JWT'], [[500], 'function error 500']]) {
  refuse = r; await sync.syncNow(); is(seen.calendars.canvas, { status: 'error', count: 1, why }, `a refusal is explained: ${why}`);
}
done();
