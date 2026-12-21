// Store unit tests: node tests/unit/store.test.mjs (npm run test:unit). Runs the real store against stubbed browser globals.
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.location = { search: '' };
globalThis.addEventListener = () => {};
// legacy prototype data: sample ids + one real task/line/block Val typed
mem.set('valhub.planner.v1', JSON.stringify({ v: 1, seq: 140,
  tasks: [{ id: 't1', text: 'sample' }, { id: 't130', text: 'real task', line: 'p131' }, { id: 't131', text: 'board note', line: 'p2' }],
  blocks: [{ id: 's3', day: '2026-12-19', start: 600, end: 660 }, { id: 'b132', day: '2026-12-21', start: 540, end: 600, label: 'gym' }],
  pad: { lines: [{ id: 'p0', kind: 'title', text: 'today' }, { id: 'p1', kind: 'check', text: 'sample' }, { id: 'p131', kind: 'check', text: 'real task', task: 't130' }] },
  scratch: { notes: [{ id: 'n1', html: 'hello' }], openId: null } }));
const { store, persistence, SLICES } = await import(new URL('../../src/store.js', import.meta.url));
const S = store.state; let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
ok(S.tasks.map((t) => t.id).join() === 't130,t131', 'migration keeps only real tasks');
ok(S.tasks[1].line === undefined, 'task pointing at a sample pad line is unlinked');
ok(S.blocks.length === 1 && S.blocks[0].label === 'gym', 'migration keeps only real blocks');
ok(S.pad.lines.map((l) => l.id).join() === 'p0,p131', 'pad keeps title + real lines');
ok(S.scratch.notes.length === 1, 'scratch migrated');
ok(S.deadlines.length === 0, 'no sample deadlines');
ok(JSON.parse(mem.get('hub.v1.planner')).v === 1, 'written to the versioned key');
const before = persistence.updated().deadlines;
let localEvts = []; store.on('local-change', (k) => localEvts.push(k));
const d = store.actions.addDeadline({ title: '  EE 180 · HW 2 ', due: '2027-01-15T07:59:00.000Z', course: 'ee180', kind: 'hw' });
ok(d && d.title === 'EE 180 · HW 2' && S.deadlines.length === 1, 'addDeadline trims and stores');
ok(store.actions.addDeadline({ title: '', due: 'x' }) === null, 'addDeadline rejects bad input');
ok(persistence.updated().deadlines > before && localEvts.includes('deadlines'), 'local edit bumps updated + local-change');
const b = store.actions.addBlock({ day: '2027-01-14', deadlineId: d.id });
store.actions.removeDeadline(d.id);
ok(S.deadlines.length === 0 && !S.blocks.find((x) => x.id === b.id).deadlineId && S.blocks.find((x) => x.id === b.id).label === 'EE 180 · HW 2', 'removeDeadline unlinks its block, keeps the label');
localEvts = [];
const stampBefore = persistence.updated().tasks;
const at = persistence.applyRemote('tasks', [{ id: 'tR', text: 'from phone' }]);
ok(S.tasks[0].id === 'tR' && at === persistence.updated().tasks && at > stampBefore && !localEvts.includes('tasks'), 'remote apply: no local-change echo, returns a newer local stamp');
ok(persistence.applyRemote('tasks', 'nope') === null && S.tasks[0].id === 'tR', 'remote apply rejects a slice of the wrong type');
persistence.applyRemote('tasks', [{ nope: 1 }, { id: 'tS', text: 'ok' }]);
ok(S.tasks.map((t) => t.id).join() === 'tS', 'remote apply drops items without ids');
persistence.applyRemote('scratch', { notes: [{ id: 'nX', html: '<img src=x onerror=alert(1)>hi<script>bad()</script>' }], openId: null });
ok(!/[<>]/.test(S.scratch.notes[0].html.replace(/&lt;|&gt;/g, '')) && S.scratch.notes[0].html.includes('hi'), 'remote scratch html is sanitized');
const file = JSON.parse(JSON.stringify(store.actions.exportData()));
ok(file.app === 'vals-hub' && SLICES.every((k) => k in file.data), 'export has every slice');
store.actions.addTask('extra');
const r = store.actions.importData(file);
ok(r.ok && S.tasks.length === 1, 'import replaces data');
ok(!store.actions.importData({ app: 'other' }).ok && !store.actions.importData({ app: 'vals-hub', data: { tasks: 'x' } }).ok, 'import rejects foreign/damaged files');
const scrStamp = persistence.updated().scratch; let scrEvt = 0; const offS = store.on('local-change', (k) => { if (k === 'scratch') scrEvt++; });
store.actions.scratchOpen('nX');
ok(persistence.updated().scratch === scrStamp && !scrEvt && S.scratch.openId === 'nX', 'opening a note is not a synced edit');
ok(!('openId' in persistence.read('scratch')), 'open note stays out of what sync sends');
persistence.applyRemote('scratch', { notes: [{ id: 'nX', html: 'hi' }], openId: 'other' });
ok(S.scratch.openId === 'nX', 'remote scratch keeps this device\'s open note'); offS();
const { mergeSlice } = await import(new URL('../../src/sync/merge.js', import.meta.url));
const m1 = mergeSlice('deadlines', [{ id: 'a', title: 'mine' }, { id: 'b' }], [{ id: 'a', title: 'theirs' }, { id: 'c' }]);
ok(m1.map((x) => x.id).join() === 'a,b,c' && m1[0].title === 'mine', 'merge: union by id, this device wins on the same id');
const m2 = mergeSlice('pad', { lines: [{ id: 'p0' }, { id: 'p1' }] }, { lines: [{ id: 'p0' }, { id: 'p9' }] });
ok(m2.lines.map((x) => x.id).join() === 'p0,p1,p9', 'merge: pad lines union');
const m3 = mergeSlice('scratch', { notes: [{ id: 'n', html: 'old', updated: 1 }], openId: 'n' }, { notes: [{ id: 'n', html: 'new', updated: 2 }, { id: 'm', html: 'x' }] });
ok(m3.notes[0].html === 'new' && m3.notes.length === 2 && m3.openId === 'n', 'merge: newest scratch note wins, keeps local openId');
ok(mergeSlice('tasks', [], undefined).length === 0, 'merge: tolerates a missing side');
store.actions.addTask('before reset');
persistence.reset();
ok(SLICES.every((k) => persistence.isEmpty(k) && !persistence.updated()[k]), 'reset empties every slice and clears stamps');
ok(JSON.parse(mem.get('hub.v1.planner')).tasks.length === 0, 'reset is written straight away');
const ids = new Set(Array.from({ length: 500 }, () => store.actions.addTask('x').id)); ok(ids.size === 500, 'ids unique');
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
