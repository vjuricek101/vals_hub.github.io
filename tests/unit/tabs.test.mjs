// Two tabs of one browser: one localStorage, separate memory. Nothing one tab wrote may be lost to the other.
// node tests/unit/tabs.test.mjs (npm run test:unit). The sync part runs the real code against an invented server.
import { mkdtempSync, mkdirSync, cpSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checker } from './calendar-fixtures.mjs';
const { ok, is, done } = checker();
const root = fileURLToPath(new URL('../..', import.meta.url)), KEY = 'hub.v1.planner', META = 'hub.v1.sync';
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), SAVED = 340;   // the store writes 300 ms after a change

let mem, handlers, deaf;   // deaf: a tab the browser has frozen, which hears nothing
const fire = (type, e = {}) => { for (const h of handlers) if (h.type === type && !deaf.has(h.tab)) h.fn({ type, ...e }); };
let tabNow = '';
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, removeItem: (k) => mem.delete(k),
  setItem: (k, v) => { const was = mem.get(k); mem.set(k, String(v)); if (was !== String(v)) queueMicrotask(() => fire('storage', { key: k, newValue: String(v) })); } };
globalThis.location = { search: '', href: 'http://localhost/', origin: 'http://localhost', pathname: '/', hash: '' };
globalThis.addEventListener = (type, fn) => handlers.push({ tab: tabNow, type, fn }); globalThis.removeEventListener = () => {};
globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
const newBrowser = () => { mem = new Map(); handlers = []; deaf = new Set(); };
let n = 0;
const openTab = async (name) => { tabNow = name; const m = await import(`../../src/store.js?tab=${name}${++n}`); return { ...m, S: m.store.state, A: m.store.actions }; };
const note = (t, html) => { const x = t.A.scratchNew(); x.html = html; x.updated = Date.now(); t.A.scratchSave(x); return x; };
const notes = (t) => t.S.scratch.notes.map((x) => x.html).sort();
const disk = () => JSON.parse(mem.get(KEY));

// ---------- signed out: the store alone ----------
{ newBrowser(); const a = await openTab('a'), b = await openTab('b');
  note(a, 'one'); note(a, 'two'); await wait(SAVED);
  is(notes(b), ['one', 'two'], 'a note written in one tab shows up in the other');
  const heard = []; b.store.on('local-change', (k) => heard.push(k)); note(a, 'three'); await wait(SAVED); is(heard, [], 'and doesn’t count as an edit there');
  b.A.addDeadline({ title: 'x', due: '2027-01-02T00:00:00Z' }); await wait(SAVED);
  is([disk().scratch.notes.length, disk().deadlines.length], [3, 1], 'a change in the older tab keeps them');
  is((await openTab('c')).S.scratch.notes.length, 3, 'and they’re there after a reload'); }

{ newBrowser(); const a = await openTab('a'), b = await openTab('b'); deaf.add('b');
  note(a, 'one'); await wait(SAVED); b.A.addDeadline({ title: 'x', due: '2027-01-02T00:00:00Z' }); await wait(SAVED);
  is([disk().scratch.notes.length, disk().deadlines.length], [1, 1], 'a frozen tab that wakes up and saves keeps them too');
  is(notes(b), ['one'], 'and has them itself from then on'); }

{ newBrowser(); const a = await openTab('a'), b = await openTab('b'); deaf.add('b');
  note(a, 'from a'); await wait(SAVED); note(b, 'from b'); await wait(SAVED);
  is([disk().scratch.notes.map((x) => x.html).sort(), notes(a)], [['from a', 'from b'], ['from a', 'from b']], 'notes written in both are both kept'); }

{ newBrowser(); const a = await openTab('a'), b = await openTab('b'); const x = note(a, 'one'); await wait(SAVED);
  a.A.scratchPurge(x.id); await wait(SAVED); b.A.addTask('t'); await wait(SAVED); is([notes(b), disk().scratch.notes], [[], []], 'a note deleted in one tab stays deleted'); }

{ newBrowser(); const a = await openTab('a'), b = await openTab('b'); const x = note(a, 'one'); await wait(SAVED);
  const y = b.S.scratch.notes[0]; y.html = 'one, longer'; y.updated = Date.now() + 5;   // typing: in memory, not saved yet
  note(a, 'two'); await wait(SAVED); b.A.scratchSave(b.S.scratch.notes.find((z) => z.id === x.id)); await wait(SAVED);
  is(disk().scratch.notes.map((z) => z.html).sort(), ['one, longer', 'two'], 'words being typed survive the other tab saving'); }

{ newBrowser(); const a = await openTab('a'), b = await openTab('b'); note(a, 'one'); await wait(SAVED);
  let writes = 0; const set = localStorage.setItem; localStorage.setItem = (k, v) => { writes++; set(k, v); }; note(a, 'two'); await wait(SAVED * 3); localStorage.setItem = set;
  ok(writes <= 2, `the tabs don’t keep answering each other (${writes} writes)`); void b; }

{ newBrowser(); const a = await openTab('a'), b = await openTab('b'); note(a, 'one'); await wait(SAVED); a.persistence.reset(); await wait(20);
  is(notes(b), [], 'another account signing in clears every tab'); await wait(SAVED); b.A.addTask('t'); await wait(SAVED); is(disk().scratch.notes, [], 'and nothing comes back'); }

{ newBrowser(); const a = await openTab('a'); await wait(SAVED); note(a, 'one'); await wait(SAVED);   // a tab left open on the version before this one
  const old = { v: 1, seq: 100, updated: { ...disk().updated, scratch: 0, tasks: Date.now() }, ...Object.fromEntries(['deadlines', 'blocks', 'pad', 'links', 'calendars'].map((k) => [k, disk()[k]])), scratch: { notes: [], openId: null }, tasks: [{ id: 'told', text: 'old tab' }] };
  localStorage.setItem(KEY, JSON.stringify(old)); await wait(SAVED);
  is([notes(a), disk().scratch.notes.length, disk().tasks.length], [['one'], 1, 1], 'a tab on the old version can’t empty the notes, and its own change is kept'); }

// what a tab on the version before this one saves: no `cleared`, and everything it holds in memory
const oldSave = (change) => { const d = disk(); delete d.cleared; change(d); localStorage.setItem(KEY, JSON.stringify(d)); };
const oldClear = () => oldSave((d) => { for (const k of Object.keys(d.updated)) d.updated[k] = 0; Object.assign(d, { tasks: [], deadlines: [], blocks: [], pad: { lines: [{ id: 'p0', kind: 'title', text: 'today' }] }, scratch: { notes: [], openId: null }, links: { items: [] }, calendars: { hidden: {} } }); });
const oldNote = { id: 'nold', html: 'from the old tab', created: 1, updated: Date.now(), deleted: null, pinned: false };
{ newBrowser(); const a = await openTab('a'); note(a, 'one'); note(a, 'two'); await wait(SAVED);
  oldSave((d) => { d.scratch.notes = [oldNote]; d.updated.scratch = Date.now() + 50; }); await wait(SAVED);
  is([notes(a), disk().scratch.notes.length], [['from the old tab', 'one', 'two'], 3], 'a note written in an old-version tab joins the others instead of replacing them'); }
{ newBrowser(); const a = await openTab('a'); note(a, 'one'); await wait(SAVED); oldClear(); await wait(SAVED);
  is([notes(a), disk().scratch.notes], [[], []], 'clearing in an old-version tab clears this one'); a.A.addTask('t'); await wait(SAVED); is(disk().scratch.notes, [], 'for good'); }
{ newBrowser(); mem.set(META, JSON.stringify({ v: 1, owner: 'u1', base: {}, synced: {} })); const a = await openTab('a'); note(a, 'u1 secret'); await wait(SAVED); deaf.add('a');
  oldClear(); mem.set(META, JSON.stringify({ v: 1, owner: 'u2', base: {}, synced: {} })); oldSave((d) => { d.tasks = [{ id: 't2', text: 'u2 task' }]; d.updated.tasks = Date.now(); });
  a.persistence.settle(); await wait(SAVED); is([notes(a), a.S.tasks.map((t) => t.text), disk().scratch.notes], [[], ['u2 task'], []], 'a sleeping tab never brings one account’s notes into the next'); }

// ---------- signed in: two tabs, one account ----------
const dir = mkdtempSync(join(tmpdir(), 'hub-tabs-'));
mkdirSync(join(dir, 'node_modules/@supabase/supabase-js'), { recursive: true });
symlinkSync(join(root, 'node_modules/ical.js'), join(dir, 'node_modules/ical.js'));
writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
writeFileSync(join(dir, 'node_modules/@supabase/supabase-js/package.json'), '{"type":"module","main":"index.js"}');
writeFileSync(join(dir, 'node_modules/@supabase/supabase-js/index.js'), 'export const createClient = () => globalThis.fakeClient();');
let slow = 5, rows, live, clock, writes;   // the server: supabase/schema.sql's versioned rows, and its live updates
const newServer = () => { rows = new Map(); live = []; clock = Date.parse('2027-01-01T00:00:00Z'); writes = 0; };
const jsonb = (v) => (Array.isArray(v) ? v.map(jsonb) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((p, q) => p.length - q.length || (p < q ? -1 : 1)).map((k) => [k, jsonb(v[k])])) : v);   // Postgres reorders keys
const copy = (v) => JSON.parse(JSON.stringify(v));
globalThis.fakeClient = () => ({
  auth: { onAuthStateChange(fn) { globalThis.signIn = (id) => fn('SIGNED_IN', { user: { id, email: 'w@example.com' } }); setTimeout(() => fn('INITIAL_SESSION', { user: { id: 'u1', email: 'v@example.com' } }), 0); }, getSession: async () => ({ data: {} }), signOut: async () => ({}) },
  functions: { invoke: async () => ({ data: { feeds: [] } }) }, storage: { from: () => ({}) },
  channel() { const c = { on(_e, _f, fn) { live.push(fn); return c; }, subscribe() { return c; } }; return c; }, removeChannel() {},
  from: () => ({
    select: () => { const all = async () => { const data = copy([...rows.values()]); await wait(slow); return { data, error: null }; }; return { then: (r, j) => all().then(r, j), in: async (_c, ks) => ({ data: copy([...rows.values()].filter((x) => ks.includes(x.slice))), error: null }) }; },
    upsert: (batch) => ({ select: async () => {
      const sent = copy(batch); await wait(5); const landed = [];
      for (const b of sent) {
        const old = rows.get(b.slice); if (old && b.base_at !== old.updated_at) continue;
        const row = { slice: b.slice, data: jsonb(b.data), updated_at: new Date(clock += 1000).toISOString() }; rows.set(b.slice, row); landed.push(row); writes++;
        for (const fn of live) setTimeout(() => fn({ new: copy(row) }), 10);
      }
      return { data: copy(landed), error: null };
    } }),
  }),
});
const signedTab = async (name) => {
  const d = join(dir, `${name}${++n}`); cpSync(join(root, 'src'), d, { recursive: true, filter: (f) => !/\.(css|glsl|png|jpg)$/.test(f) });
  tabNow = name; const m = await import(pathToFileURL(join(d, 'store.js'))), { createSync } = await import(pathToFileURL(join(d, 'sync/sync.js')));
  const sync = createSync(); await wait(120); return { ...m, sync, S: m.store.state, A: m.store.actions };
};
const server = () => (rows.get('scratch')?.data.notes || []).map((x) => x.html).sort(), SENT = 1700;

try {
  { newBrowser(); newServer(); const a = await signedTab('a'), b = await signedTab('b');
    note(a, 'one'); await wait(SENT); is([server(), notes(b)], [['one'], ['one']], 'signed in: a note reaches the server and the other tab');
    const w = writes; await wait(1500); is(writes, w, 'and then both tabs go quiet');
    note(b, 'two'); await wait(SENT); is([server(), notes(a)], [['one', 'two'], ['one', 'two']], 'a note from the other tab joins it');
    const w2 = writes; await Promise.all([a.sync.syncNow(), b.sync.syncNow()]); await wait(1500); is(writes, w2, 'syncing in both at once sends nothing new');
    note(a, 'three'); note(b, 'four'); await wait(SENT * 1.5); is(server(), ['four', 'one', 'three', 'two'], 'notes written in both at the same moment are all kept');
    const w3 = writes; await wait(1500); is(writes, w3, 'and it settles'); }

  { newBrowser(); newServer(); const a = await signedTab('a'), b = await signedTab('b'); deaf.add('b'); live.pop();   // b is asleep: no storage events, no live updates
    note(a, 'one'); note(a, 'two'); await wait(SENT); b.A.addTask('t'); await wait(SENT);
    is([server(), disk().scratch.notes.length], [['one', 'two'], 2], 'a sleeping tab that wakes up loses nothing, here or on the server'); }

  { newBrowser(); newServer(); const a = await signedTab('a'); note(a, 'one'); note(a, 'two'); await wait(SENT);   // what the old version left behind
    const old = disk(); old.scratch.notes = old.scratch.notes.slice(0, 1); old.updated.scratch = 1; handlers = []; live = []; mem.set(KEY, JSON.stringify(old));
    const c = await signedTab('c'); is([notes(c), server()], [['one', 'two'], ['one', 'two']], 'a browser left with an old copy gets the account’s notes back'); }

  { newBrowser(); newServer(); const a = await signedTab('a'); note(a, 'one'); await wait(SENT);   // the phone closes the page right after an update arrives
    const row = rows.get('scratch'); row.data.notes.push({ id: 'far', html: 'from the phone', created: 1, updated: 1, deleted: null, pinned: false }); row.updated_at = new Date(clock += 1000).toISOString(); live[0]({ new: copy(row) }); await wait(500);
    const saved = disk(), meta = JSON.parse(mem.get(META)); is([saved.scratch.notes.length, saved.updated.scratch >= meta.synced.scratch], [2, true], 'an update from the server is saved before it’s ticked off'); }

  { newBrowser(); newServer(); const a = await signedTab('a'); note(a, 'u1 secret'); await wait(SENT);
    slow = 400; const late = a.sync.syncNow(); await wait(50); rows = new Map(); slow = 5; globalThis.signIn('u2'); await late; await wait(SENT);   // u2's own rows: none yet
    is([notes(a), server()], [[], []], 'an answer that arrives after switching accounts is dropped'); }

  { newBrowser(); newServer(); const a = await signedTab('a'); a.A.setPad([{ id: 'p0', kind: 'title', text: 'today' }, { id: 'l1', kind: 'text', text: 'x' }]); a.A.addTask('t'); await wait(SENT);
    const order = []; a.store.on('pad', () => order.push('pad')); a.store.on('tasks', () => order.push('tasks'));
    for (const k of ['tasks', 'pad']) { const r = rows.get(k); if (k === 'tasks') r.data[0].text = 'changed'; else r.data.lines[1].text = 'changed'; r.updated_at = new Date(clock += 1000).toISOString(); }
    for (const k of ['tasks', 'pad']) { live[0]({ new: copy(rows.get(k)) }); await wait(20); }
    await wait(500); is([order, a.S.pad.lines[1].text, a.S.tasks[0].text], [['pad', 'tasks'], 'changed', 'changed'], 'live updates bring the pad in before its post-its'); }
} finally { rmSync(dir, { recursive: true, force: true }); }
done();
