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
// round 31: crossing a deadline off
store.actions.setDeadlineDone(d.id, true);
const doneAt = S.deadlines[0].done;
ok(doneAt > 0, 'setDeadlineDone stamps when it was crossed off');
store.actions.setDeadlineDone(d.id, true);
ok(S.deadlines[0].done === doneAt, 'crossing off twice keeps the first time');
store.actions.setDeadlineDone(d.id, false);
ok(!('done' in S.deadlines[0]), 'setDeadlineDone(false) puts it back');
ok(store.actions.setDeadlineDone('nope', true) === null, 'setDeadlineDone ignores unknown ids');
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
persistence.applyRemote('deadlines', [{ id: 'dA', title: 'a', due: '2027-01-15T07:59:00.000Z', done: 1767000000000 }, { id: 'dB', title: 'b', due: '2027-01-16T07:59:00.000Z', done: 'yes' }]);
ok(S.deadlines[0].done === 1767000000000 && S.deadlines[1].done === undefined, 'remote deadlines keep a real done stamp, drop junk');
persistence.applyRemote('deadlines', []);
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
const { mergeSlice, newestUnsupported } = await import(new URL('../../src/sync/merge.js', import.meta.url));
const m1 = mergeSlice('deadlines', [{ id: 'a', title: 'mine' }, { id: 'b' }], [{ id: 'a', title: 'theirs' }, { id: 'c' }]);
ok(m1.map((x) => x.id).join() === 'a,b,c' && m1[0].title === 'mine', 'merge: union by id, this device wins on the same id');
const m2 = mergeSlice('pad', { lines: [{ id: 'p0' }, { id: 'p1' }] }, { lines: [{ id: 'p0' }, { id: 'p9' }] });
ok(m2.lines.map((x) => x.id).join() === 'p0,p1,p9', 'merge: pad lines union');
const m3 = mergeSlice('scratch', { notes: [{ id: 'n', html: 'old', updated: 1 }], openId: 'n' }, { notes: [{ id: 'n', html: 'new', updated: 2 }, { id: 'm', html: 'x' }] });
ok(m3.notes[0].html === 'new' && m3.notes.length === 2 && m3.openId === 'n', 'merge: newest scratch note wins, keeps local openId');
ok(mergeSlice('tasks', [], undefined).length === 0, 'merge: tolerates a missing side');
// useful resources: a plain-text slice
const added = store.actions.addLinks('cs217', [{ href: 'https://example.com/a', title: 'slides' }, { href: 'javascript:alert(1)', title: 'bad' }]);
ok(added.length === 1 && S.links.items[0].course === 'cs217' && !persistence.isEmpty('links'), 'addLinks files a link in a class, drops non-http');
store.actions.addLinks('cs217', [{ href: 'https://example.com/b' }]);
ok(S.links.items[0].href === 'https://example.com/b', 'new links go on top');
store.actions.updateLink(added[0].id, { title: 'lecture slides', note: 'week 3' });
ok(S.links.items[1].title === 'lecture slides' && S.links.items[1].note === 'week 3', 'updateLink edits title and note');
ok(store.actions.updateLink(added[0].id, { href: 'javascript:x' }) === null && S.links.items[1].href === 'https://example.com/a', 'updateLink refuses a non-http address');
const gone = store.actions.removeLink(added[0].id);
ok(S.links.items.length === 1 && gone.index === 1, 'removeLink returns the link and where it was');
store.actions.restoreLink(gone.link, gone.index);
ok(S.links.items[1].id === added[0].id, 'restoreLink puts it back in place');
persistence.applyRemote('links', { items: [{ id: 'x', href: 'data:text/html,hi' }, { id: 'y', href: 'https://ok.example' }] });
ok(S.links.items.map((l) => l.id).join() === 'y', 'remote links: only http(s) survive');
persistence.applyRemote('links', { text: '# CS 217\nslides https://example.com/s\nstray https://example.com/t' });
ok(S.links.items.length === 2 && S.links.items.every((l) => l.course === 'cs217') && S.links.items[0].title === 'slides', 'old notepad text migrates into the class folder it named');
ok(persistence.applyRemote('links', { text: 5 }) === null, 'remote links of the wrong shape are refused');
const m4 = mergeSlice('links', { items: [{ id: 'a', title: 'mine' }] }, { items: [{ id: 'a', title: 'theirs' }, { id: 'b' }] });
ok(m4.items.map((x) => x.id).join() === 'a,b' && m4.items[0].title === 'mine', 'merge: links union by id');
const { parseLinks, safeUrl } = await import(new URL('../../src/links-format.js', import.meta.url));
const courses = [{ id: 'cs217', code: 'CS 217', tint: 'lavender' }, { id: 'ee180', code: 'EE 180', tint: 'sky' }];
const P = parseLinks([
  'loose https://loose.example.org/x',
  '',
  '# cs217 stuff',
  '- Lecture slides - https://web.stanford.edu/class/cs217/slides.pdf.',
  'the week 3 ones are best',
  'https://www.youtube.com/watch?v=abc',
  'EE 180:',
  'www.github.com/foo/my-cool_repo',
  'just a thought',
  'see (https://en.wikipedia.org/wiki/Systolic_array_(computing)), and javascript:alert(1)',
].join('\n'), courses);
ok(P.count === 5 && P.groups.length === 3, 'parse: 5 links in 3 groups');
ok(P.groups[0].title === '' && P.groups[0].items[0].title === 'loose', 'parse: links before any heading go in an untitled group');
ok(P.groups[1].course?.id === 'cs217' && P.groups[1].title === 'cs217 stuff', 'parse: heading tinted by the course code in it');
const sl = P.groups[1].items[0];
ok(sl.title === 'Lecture slides' && sl.href.endsWith('slides.pdf') && sl.kind === 'pdf' && sl.note === 'the week 3 ones are best', 'parse: title, trailing dot trimmed, pdf kind, next line is its note');
ok(P.groups[1].items[1].kind === 'video' && P.groups[1].items[1].host === 'youtube.com', 'parse: youtube is a video');
const g2 = P.groups[2];
ok(g2.course?.id === 'ee180' && g2.items[0].href === 'https://www.github.com/foo/my-cool_repo' && g2.items[0].title === 'My cool repo' && g2.items[0].kind === 'code', 'parse: www. link, title from the path');
ok(g2.items[1].type === 'link' && g2.items[0].note === 'just a thought', 'parse: plain line right after a link is its note');
ok(g2.items[1].href === 'https://en.wikipedia.org/wiki/Systolic_array_(computing)', 'parse: keeps a bracket that belongs to the URL');
ok(P.groups.flatMap((g) => g.items).every((i) => i.type !== 'link' || /^https?:/.test(i.href)) && safeUrl('javascript:alert(1)') === null && g2.items[1].title === 'see, and javascript:alert(1)', 'parse: only http(s) links; empty brackets tidied');
const { withClipLinks } = await import(new URL('../../src/sync/course-pages.js', import.meta.url));
const page = withClipLinks('<!doctype html><html><head><meta charset="utf-8"><title>x</title></head><body></body></html>', { 'clips/a.mp4': 'https://s.example/a?token=1', 'clips/</script>.jpg': 'x' });
ok(page.indexOf('<script>') > page.indexOf('<head>') && page.indexOf('<script>') < page.indexOf('<meta') && page.includes('https://s.example/a?token=1'), 'course page: clip links script goes first in <head>');
ok(!page.slice(page.indexOf('<script>') + 8, page.indexOf('</script>')).includes('</'), 'course page: links JSON cannot close the script early');
ok(withClipLinks('<p>no head</p>', {}).startsWith('<script>'), 'course page: a page without <head> still gets the script');
// round 32: calendar sync (imported items, the hidden list, end dates)
persistence.reset();
const src = { key: 'canvas:assignment_1', feed: 'f1', title: 'HW 1', course: 'ee180', kind: 'hw' };
let evts = []; const offA = store.on('change', ({ evt }) => evts.push(evt));
ok(store.actions.applyCalendar({ deadlines: { add: [{ id: 'dx1', title: 'HW 1', due: '2027-01-15T07:59:00.000Z', course: 'ee180', kind: 'hw', src }] } }) && S.deadlines[0].src.key === src.key, 'applyCalendar adds with src');
ok(evts.filter((e) => e === 'deadlines').length === 1 && !evts.includes('schedule'), 'applyCalendar: one event, only for what changed');
evts = []; ok(store.actions.applyCalendar({ deadlines: { add: [], update: [], remove: [] } }) === false && !evts.length, 'applyCalendar: no changes, no event');
const bx = store.actions.addBlock({ deadlineId: 'dx1' });
store.actions.applyCalendar({ deadlines: { remove: ['dx1'] } });
ok(!S.calendars.hidden[src.key] && !S.blocks.find((b) => b.id === bx.id).deadlineId, 'a calendar removal is not a deletion by Val, and unlinks its block');
store.actions.applyCalendar({ deadlines: { add: [{ id: 'dx1', title: 'HW 1', due: '2027-01-15T07:59:00.000Z', course: 'ee180', kind: 'hw', src }] } });
const rm = store.actions.removeDeadline('dx1');
ok(S.calendars.hidden[src.key] > 0, 'Val removing an imported deadline hides it');
store.actions.restoreDeadline(rm);
ok(S.deadlines.some((d) => d.id === 'dx1' && d.src) && !(src.key in S.calendars.hidden), 'restoreDeadline undoes both');
const wk = (id, wd, day) => ({ id, label: 'CS 217', kind: 'class', day, start: 630, end: 710, repeat: 'weekly', until: '2027-03-12', src: { ...src, key: `google:u1:${wd}`, series: 'google:u1' } });
store.actions.applyCalendar({ blocks: { add: [wk('bm', 'MO', '2027-01-04'), wk('bw', 'WE', '2027-01-06')] } });
store.actions.removeBlock('bm'); ok(S.calendars.hidden['google:u1:MO'] && !S.calendars.hidden['google:u1'], 'one weekday deleted: only it is hidden');
const last = store.actions.removeBlock('bw'); ok(S.calendars.hidden['google:u1'] > 0, 'last weekday deleted: the series is hidden');
store.actions.addBlock(last); ok(!S.calendars.hidden['google:u1'] && !S.calendars.hidden['google:u1:WE'], 'undo un-hides the weekday and the series');
persistence.applyRemote('blocks', [{ id: 'j', day: '2027-01-04', until: 'soon', src: { key: 5 } }]);
ok(S.blocks[0].until === undefined && S.blocks[0].src === undefined, 'bad until / src are dropped');
{ const wkOld = { ...wk('bo', 'MO', '2026-01-05'), until: '2026-02-01' }, cur = { ...wk('bc', 'MO', '2026-02-02'), until: undefined }; cur.src = { ...cur.src, key: 'google:u1_R20260202T183000:MO' };
  persistence.applyRemote('calendars', { hidden: {} }); persistence.applyRemote('blocks', [wkOld, cur]);
  const gone = store.actions.removeBlock('bc'); ok(S.calendars.hidden['google:u1'] > 0, 'the half of a split class that already ended doesn’t keep the series alive');
  store.actions.addBlock(gone); ok(!S.calendars.hidden['google:u1'], 'and undo brings the series back'); }
{ persistence.applyRemote('deadlines', [{ id: 'dm', title: 'HW 4', due: '2027-01-15T07:59:00.000Z', course: 'ee180', kind: 'hw', src: { ...src, also: 'canvas:calendar_event_7' } }]);
  const gone = store.actions.removeDeadline('dm'); ok(S.calendars.hidden['canvas:calendar_event_7'] > 0, 'deleting a merged deadline hides Val’s personal copy too');
  store.actions.restoreDeadline(gone); ok(!('canvas:calendar_event_7' in S.calendars.hidden), 'and undo un-hides it'); }
persistence.applyRemote('deadlines', [{ id: 'dz', title: `${'x'.repeat(199)}🎉`, due: '2027-01-15T07:59:00.000Z' }]); ok(S.deadlines[0].title === 'x'.repeat(199), 'a long name is never cut through an emoji');
persistence.applyRemote('calendars', { hidden: { a: 5, b: 'x' } }); ok(S.calendars.hidden.a === 5 && !('b' in S.calendars.hidden), 'calendars slice is cleaned');
ok(Object.keys(mergeSlice('calendars', { hidden: { a: 1 } }, { hidden: { b: 2 } }).hidden).join() === 'a,b', 'merge: hidden lists union');
ok(newestUnsupported(['links', 'calendars'], ['links', 'calendars'], new Set()) === 'calendars' && newestUnsupported(['links'], ['links', 'calendars'], new Set(['calendars'])) === 'links', 'an old schema drops the newest slice first');
// the last day of a weekly block, seen through today's schedule
const dk = (n) => { const d = store.now(); d.setDate(d.getDate() + n); return store.dayKey(d); };
persistence.applyRemote('blocks', [{ id: 'e1', day: dk(-14), start: 600, end: 660, repeat: 'weekly', until: dk(-1) }, { id: 'e2', day: dk(-14), start: 600, end: 660, repeat: 'weekly', until: dk(0) }]);
ok(S.schedule.map((b) => b.id).join() === 'e2', 'a weekly block stops after its last day');
offA();
// round 22: the desk drawer (archive) rides inside the tasks slice
persistence.applyRemote('tasks', [{ id: 'tA', text: 'keep me', prio: 'med', line: 'pA' }, { id: 'tB', text: 'other' }]);
const arc = store.actions.archiveTask('tA', 'keep me fri');
ok(arc && S.tasks.map((t) => t.id).join() === 'tB' && S.archive[0].id === 'tA' && S.archive[0].padText === 'keep me fri', 'archive moves a task into the drawer with its pad text');
ok(persistence.read('tasks').some((t) => t.id === 'tA' && t.archived > 0) && !persistence.isEmpty('tasks'), 'archived tasks are saved and synced inside the tasks slice');
persistence.applyRemote('tasks', persistence.read('tasks'));
ok(S.tasks.map((t) => t.id).join() === 'tB' && S.archive.map((t) => t.id).join() === 'tA', 'a synced tasks slice splits back into live + drawer');
const back = store.actions.unarchiveTask('tA', { x: .2 });
ok(back && !('archived' in back) && !('padText' in back) && back.prio === 'med' && back.x === .2 && S.archive.length === 0 && S.tasks.some((t) => t.id === 'tA'), 'unarchive returns it to the board, keeping priority');
ok(store.actions.archiveTask('nope') === null && store.actions.unarchiveTask('nope') === null, 'archive / unarchive ignore unknown ids');
store.actions.archiveTask('tB');
store.actions.addTask('before reset');
persistence.reset();
ok(SLICES.every((k) => persistence.isEmpty(k) && !persistence.updated()[k]), 'reset empties every slice and clears stamps');
ok(JSON.parse(mem.get('hub.v1.planner')).tasks.length === 0, 'reset is written straight away');
const ids = new Set(Array.from({ length: 500 }, () => store.actions.addTask('x').id)); ok(ids.size === 500, 'ids unique');
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
