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

// ---------- folders: a copy of the site from before folders takes one for an empty note and throws it away ----------
const copyOf = (v) => JSON.parse(JSON.stringify(v));
const folders = (list) => list.filter((x) => x.folder && !x.deleted).map((x) => x.name).sort();
const loses = (fid) => { const d = disk(); d.scratch.notes = d.scratch.notes.filter((x) => x.id !== fid); d.updated.scratch = Date.now() + 5; localStorage.setItem(KEY, JSON.stringify(d)); };
{ newBrowser(); const a = await openTab('a'), f = a.A.scratchFolder('school'), x = note(a, 'in it'); a.A.scratchMove([{ id: x.id, in: f.id }]); await wait(SAVED);
  const heard = []; a.store.on('local-change', (k) => heard.push(k)); loses(f.id); await wait(SAVED);
  is([folders(a.S.scratch.notes), folders(disk().scratch.notes), heard], [['school'], ['school'], ['scratch']], 'a folder an old tab dropped is put back, saved, and sent');
  is(disk().scratch.notes.find((n) => n.id === x.id).in, f.id, 'with its notes still in it');
  a.A.scratchPurge(f.id); is(folders(a.S.scratch.notes), ['school'], 'a folder in use can’t be thrown away as an empty note'); await wait(SAVED); }
{ newBrowser(); const a = await openTab('a'), b = await openTab('b'), f = a.A.scratchFolder('school'); await wait(SAVED);
  a.A.scratchDropFolder(f.id); await wait(SAVED); b.A.addTask('t'); await wait(SAVED);
  is([folders(b.S.scratch.notes), folders(disk().scratch.notes)], [[], []], 'a folder deleted on purpose stays deleted');
  a.A.scratchSave({ ...f, updated: Date.now() }); await wait(SAVED); is(folders(b.S.scratch.notes), ['school'], 'and undo brings it back everywhere'); }
{ newBrowser(); const a = await openTab('a'), b = await openTab('b'), file = copyOf(a.A.exportData()); a.A.scratchFolder('school'); await wait(SAVED);
  a.A.importData(file); await wait(SAVED); is([folders(a.S.scratch.notes), folders(b.S.scratch.notes)], [[], []], 'an imported file replaces the folders in every tab'); }

// ---------- signed in: two tabs, one account ----------
const dir = mkdtempSync(join(tmpdir(), 'hub-tabs-'));
mkdirSync(join(dir, 'node_modules/@supabase/supabase-js'), { recursive: true });
symlinkSync(join(root, 'node_modules/ical.js'), join(dir, 'node_modules/ical.js'));
writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
writeFileSync(join(dir, 'node_modules/@supabase/supabase-js/package.json'), '{"type":"module","main":"index.js"}');
writeFileSync(join(dir, 'node_modules/@supabase/supabase-js/index.js'), 'export const createClient = () => globalThis.fakeClient();');
let slow = 5, rows, live, clock, writes, refuses;   // the server: supabase/schema.sql's versioned rows, and its live updates
const newServer = () => { refuses = new Set(); rows = new Map(); live = []; clock = Date.parse('2027-01-01T00:00:00Z'); writes = 0; };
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
      if (sent.some((b) => refuses.has(b.slice))) return { data: null, error: { code: '23514' } };   // its schema.sql is from before that list
      for (const b of sent) {
        const old = rows.get(b.slice); if (old && b.base_at !== old.updated_at) continue;
        const row = { slice: b.slice, data: jsonb(b.data), updated_at: new Date(clock += 1000).toISOString() }; rows.set(b.slice, row); landed.push(row); writes++;
        for (const fn of live) setTimeout(() => fn({ new: copy(row) }), 10);
      }
      return { data: copy(landed), error: null };
    } }),
  }),
});
const signedTab = async (name, before = null) => {   // before: what happens while signed out, or before the sync code has loaded
  const d = join(dir, `${name}${++n}`); cpSync(join(root, 'src'), d, { recursive: true, filter: (f) => !/\.(css|glsl|png|jpg)$/.test(f) });
  tabNow = name; const m = await import(pathToFileURL(join(d, 'store.js'))), { createSync } = await import(pathToFileURL(join(d, 'sync/sync.js')));
  if (before) { before(m.store.actions); await wait(SAVED); }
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

  { newBrowser(); newServer(); const a = await signedTab('a'), f = a.A.scratchFolder('school'); note(a, 'one'); await wait(SENT);   // another device, on a copy from before folders
    const far = (change) => { const r = rows.get('scratch'); change(r.data); r.updated_at = new Date(clock += 1000).toISOString(); live[0]({ new: copy(r) }); }, there = () => folders(rows.get('scratch').data.notes);
    far((d) => { d.notes = d.notes.filter((x) => x.id !== f.id); }); await wait(SENT);
    is([folders(a.S.scratch.notes), there()], [['school'], ['school']], 'a folder another device dropped is put back here and in the account');
    const w = writes; await a.sync.syncNow(); await wait(300); is(writes, w, 'and it settles');
    far((d) => { d.notes = d.notes.filter((x) => x.id !== f.id); }); note(a, 'two'); await wait(SENT);
    is([folders(a.S.scratch.notes), there(), server()], [['school'], ['school'], ['', 'one', 'two']], 'also when something was written here meanwhile');
    far((d) => { Object.assign(d.notes.find((x) => x.id === f.id), { deleted: 5, updated: Date.now() }); }); await wait(SENT);
    is([folders(a.S.scratch.notes), there()], [[], []], 'a folder really deleted on another device goes here too'); }

  { newBrowser(); newServer(); const a = await signedTab('a'); note(a, 'u1 secret'); await wait(SENT);
    slow = 400; const late = a.sync.syncNow(); await wait(50); rows = new Map(); slow = 5; globalThis.signIn('u2'); await late; await wait(SENT);   // u2's own rows: none yet
    is([notes(a), server()], [[], []], 'an answer that arrives after switching accounts is dropped'); }

  { newBrowser(); newServer(); const a = await signedTab('a'); a.A.setPad([{ id: 'p0', kind: 'title', text: 'today' }, { id: 'l1', kind: 'text', text: 'x' }]); a.A.addTask('t'); await wait(SENT);
    const order = []; a.store.on('pad', () => order.push('pad')); a.store.on('tasks', () => order.push('tasks'));
    for (const k of ['tasks', 'pad']) { const r = rows.get(k); if (k === 'tasks') r.data[0].text = 'changed'; else r.data.lines[1].text = 'changed'; r.updated_at = new Date(clock += 1000).toISOString(); }
    for (const k of ['tasks', 'pad']) { live[0]({ new: copy(rows.get(k)) }); await wait(20); }
    await wait(500); is([order, a.S.pad.lines[1].text, a.S.tasks[0].text], [['pad', 'tasks'], 'changed', 'changed'], 'live updates bring the pad in before its post-its'); }

  // another device changed the same slice while this one had its own unsent edit: `far` edits the server's copy, unseen here
  const far = (k, change) => { const r = rows.get(k); change(r.data); r.updated_at = new Date(clock += 1000).toISOString(); };
  const L = (id, text) => ({ id, kind: id === 'p0' ? 'title' : 'text', text, done: false, indent: 0 });
  { newBrowser(); newServer(); const a = await signedTab('a'); live = [];
    a.A.setPad([L('p0', 'today'), L('l1', 'read chapter'), L('l2', 'call home'), L('l3', 'old plan'), L('l4', 'both')]); a.A.addTask('mine'); note(a, 'shared'); await wait(SENT);
    far('pad', (d) => { d.lines[1].text = 'read chapter four and five'; d.lines[4].text = 'both, from the phone'; d.lines.splice(3, 1); d.lines.splice(2, 0, L('l9', 'new on the phone')); });
    far('scratch', (d) => { d.notes[0].html = 'phone words'; d.notes[0].updated = Date.now() + 1; });
    const ls = copy(a.S.pad.lines); ls[2].text = 'call home tonight'; ls[4].text = 'both, from the laptop'; a.A.setPad(ls);
    const x = a.S.scratch.notes[0]; x.html = 'laptop words'; x.updated = Date.now() + 2; a.A.scratchSave(x); await wait(SENT);
    const want = ['today', 'read chapter four and five', 'new on the phone', 'call home tonight', 'both, from the laptop', 'both, from the phone'];
    is(a.S.pad.lines.map((l) => l.text), want, 'two devices edit the pad: each line keeps its newer words, and a deleted one stays deleted');
    is(rows.get('pad').data.lines.map((l) => l.text), want, 'and the account has the same');
    is(notes(a), ['laptop words', 'phone words'], 'one note edited on both keeps both versions'); is(new Set(a.S.pad.lines.map((l) => l.id)).size, 6, 'no id is used twice');
    const w = writes; await a.sync.syncNow(); await wait(300); is(writes, w, 'and it settles'); }
  { newBrowser(); newServer(); const a = await signedTab('a'); live = []; a.A.setPad([L('p0', 'today'), L('l1', 'old words'), L('l2', 'x')]); await wait(SENT);
    mem.delete('hub.v1.base'); await a.sync.syncNow();   // a browser last synced before there were base copies
    far('pad', (d) => { d.lines[1].text = 'newer words'; }); const ls = copy(a.S.pad.lines); ls[2].text = 'y'; a.A.setPad(ls); await wait(SENT);
    is(a.S.pad.lines.map((l) => l.text), ['today', 'newer words', 'y'], 'the first merge after updating the site knows what was agreed too'); }

  { const { mergeSlice, same } = await import('../../src/sync/merge.js'); let bad = 0, r = 7; const rnd = (m) => (r = (r * 48271) % 2147483647) % m;
    for (let run = 0; run < 4000; run++) for (const k of ['pad', 'tasks', 'scratch']) {
      const f = { pad: 'lines', scratch: 'notes' }[k], w = k === 'scratch' ? 'html' : 'text', wrap = (x) => (f ? { [f]: x } : x);
      const base = Array.from({ length: rnd(6) }, (_, i) => ({ id: `i${i}`, [w]: `base${i}`, updated: 1, done: false }));
      const edit = (who) => { const out = []; for (const x of base) { const c = rnd(5); if (c === 0) continue; out.push(c === 1 ? { ...x, [w]: `${who} ${x.id} ${rnd(99)}`, updated: 2 + rnd(9) } : c === 2 ? { ...x, done: true } : x); } if (rnd(2)) out.splice(rnd(out.length + 1), 0, { id: `new-${who}`, [w]: `${who} new`, updated: 5 }); return out; };
      const m = edit('m'), t = edit('t'), got = mergeSlice(k, wrap(m), wrap(t), wrap(base)), g = f ? got[f] : got, all = g.map((x) => x[w]), B = new Map(base.map((x) => [x.id, x]));
      const kept = [...m, ...t].filter((x) => x[w] !== B.get(x.id)?.[w]).every((x) => all.includes(x[w]) || (k === 'tasks' && m.some((y) => y.id === x.id && all.includes(y[w]))));
      const gone = base.every((x) => !(m.every((y) => y.id !== x.id) && t.every((y) => y.id !== x.id)) || !g.some((y) => y.id === x.id));
      const stale = base.every((x) => { const a = m.find((y) => y.id === x.id), b = t.find((y) => y.id === x.id); return !(a && b && (a[w] !== x[w] || b[w] !== x[w])) || g.find((y) => y.id === x.id)[w] !== x[w]; });
      const again = mergeSlice(k, got, wrap(t), wrap(t)); if (!kept || !gone || !stale || !same(again, got) || new Set(g.map((x) => x.id)).size !== g.length) bad++;
    }
    is(bad, 0, '12,000 random edits on two devices: no words lost, no old words back, no id twice'); }
  // an answer from before the version already agreed on (two tabs share what was agreed)
  { newBrowser(); newServer(); const a = await signedTab('a'), b = await signedTab('b'); note(a, 'one'); await wait(SENT); live = [];
    slow = 500; const late = b.sync.syncNow(); await wait(20); slow = 5;   // b has asked; the answer (just 'one') is on its way
    note(a, 'two'); await a.sync.syncNow(); is(server(), ['one', 'two'], 'the other tab saves something newer meanwhile');
    await late; is([notes(b), disk().scratch.notes.length], [['one', 'two'], 2], 'an old answer that lands late doesn’t replace it');
    await wait(SENT); is([server(), notes(a)], [['one', 'two'], ['one', 'two']], 'on the server and in the first tab too'); }
  // the last item, deleted here while another device added one
  { newBrowser(); newServer(); const a = await signedTab('a'); live = []; const t = a.A.addTask('only one'); await wait(SENT);
    far('tasks', (d) => { d.push({ id: 'far1', text: 'from the phone', done: false, x: .4, y: .4, color: 'butter' }); }); a.A.removeTask(t.id); await wait(SENT);
    is([a.S.tasks.map((x) => x.text), rows.get('tasks').data.map((x) => x.text)], [['from the phone'], ['from the phone']], 'the only item, deleted here, stays deleted when another device added one'); }
  // a list that was used and emptied before ever signing in still takes the account's copy
  { newBrowser(); newServer(); rows.set('tasks', { slice: 'tasks', data: [{ id: 'acc', text: 'in the account', done: false, x: .4, y: .4, color: 'butter' }], updated_at: new Date(clock += 1000).toISOString() });
    const s = await openTab('s'), t = s.A.addTask('scrap'); s.A.removeTask(t.id); await wait(SAVED); const a = await signedTab('a'); await wait(SENT);
    is([a.S.tasks.map((x) => x.text), rows.get('tasks').data.map((x) => x.text)], [['in the account'], ['in the account']], 'a list emptied before signing in takes the account’s copy'); }
  // an old copy of the site, loaded after this one, keeps the stamp but saves no workouts
  { newBrowser(); newServer(); const a = await signedTab('a'); a.A.logWorkout({ day: '2027-01-04', kind: 'back', how: 'hard' }); await wait(SENT);
    const old = disk(); delete old.workouts; handlers = []; live = []; mem.set(KEY, JSON.stringify(old));
    const c = await signedTab('c'); await wait(SENT); c.A.logWorkout({ day: '2027-01-05', kind: 'quads', how: 'easy' }); await wait(SENT);
    is([c.S.workouts.length, rows.get('workouts').data.length], [2, 2], 'workouts an old copy of the site dropped come back, and aren’t wiped by the next one'); }
  { newBrowser(); newServer(); const a = await signedTab('a'); for (const day of ['2027-01-04', '2027-01-05']) a.A.logWorkout({ day, kind: 'back', how: 'hard' }); await wait(SENT);
    const old = disk(); delete old.workouts; handlers = []; live = []; mem.set(KEY, JSON.stringify(old));
    const c = await signedTab('c', (A) => A.logWorkout({ day: '2027-01-06', kind: 'quads', how: 'easy' })); await wait(SENT);
    is([c.S.workouts.length, rows.get('workouts').data.length], [3, 3], 'nor by one logged before sync has started'); }
  { newBrowser(); newServer(); const a = await openTab('a'); a.A.logWorkout({ day: '2027-01-04', kind: 'back', how: 'hard' }); await wait(SAVED);
    const old = disk(); delete old.workouts; old.tasks = [{ id: 'x', text: 'from the old copy' }]; old.updated.tasks = Date.now(); localStorage.setItem(KEY, JSON.stringify(old)); await wait(SAVED * 2);
    is([disk().workouts?.length, disk().tasks.length, (await openTab('c')).S.workouts.length], [1, 1, 1], 'an open tab puts back the workouts an old copy of the site dropped'); }
  { newBrowser(); newServer(); refuses.add('workouts'); const a = await signedTab('a');
    a.A.logWorkout({ day: '2027-01-04', kind: 'back', how: 'hard' }); a.A.addTask('t'); await wait(SENT);
    is([rows.has('workouts'), rows.get('tasks')?.data.length, a.S.workouts.length, a.sync.state().status], [false, 1, 1, 'synced'], 'a server without the new list: workouts wait here, the rest still syncs');
    refuses.clear(); handlers = []; live = []; const c = await signedTab('c'); await wait(SENT);
    is([c.S.workouts.length, rows.get('workouts')?.data.length], [1, 1], 'once schema.sql is re-run they go up at the next visit'); }
  { newBrowser(); newServer(); const a = await signedTab('a'); live = []; const w = a.A.logWorkout({ day: '2027-01-04', kind: 'back', how: 'hard' }); await wait(SENT);
    far('workouts', (d) => { d[0].how = 'easy'; }); a.A.changeWorkout(w.id, { lines: [{ name: 'row', lb: 50, sets: 3, reps: 10 }] }); await wait(SENT);
    is([a.S.workouts[0].how, a.S.workouts[0].lines.length], ['easy', 1], 'how hard from one device, details from the other: both kept');
    far('workouts', (d) => { d[0].how = 'hard'; }); a.A.removeWorkout(w.id); await wait(SENT);
    is(a.S.workouts.map((x) => x.how), ['hard'], 'removed here, changed there: the changed one stays'); }
} finally { rmSync(dir, { recursive: true, force: true }); }
done();
