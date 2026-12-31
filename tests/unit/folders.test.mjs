// Folders in the scratchpad: node tests/unit/folders.test.mjs (npm run test:unit).
import { checker } from './calendar-fixtures.mjs';
import { parentOf, inside, folderTree, pathOf, canMove, dissolve, targets } from '../../src/folders.js';
import { mergeSlice } from '../../src/sync/merge.js';
const { is, done } = checker();
const f = (id, name, at = null, x = {}) => ({ id, folder: true, name, html: '', in: at, updated: 1, deleted: null, ...x });
const n = (id, at, updated, x = {}) => ({ id, html: `<div>${id}</div>`, in: at, updated, deleted: null, ...x });
const all = [f('s', 'school'), f('a', 'Art'), f('h2', 'hw 10', 's'), f('h1', 'hw 2', 's'), f('x', 'deep', 'h1'),
  n('n1', null, 5), n('n2', 's', 3), n('n3', 's', 9), n('n4', 'x', 1), n('n5', 'gone', 7), n('n6', 's', 8, { deleted: 1 }), { id: 'old', html: '<div>old</div>', updated: 6, deleted: null }];
const ids = (rows) => rows.map((r) => `${' '.repeat(r.depth)}${r.n.id}`);
is(ids(folderTree(all, new Set())), ['a', 's', 'n5', 'old', 'n1'], 'closed: folders by name, then loose notes newest first (a lost folder and an older note count as loose)');
is(ids(folderTree(all, new Set(['s', 'h1', 'x']))), ['a', 's', ' h1', '  x', '   n4', ' h2', ' n3', ' n2', 'n5', 'old', 'n1'], 'open: any depth, hw 2 before hw 10, no deleted notes');
is(folderTree(all, new Set()).filter((r) => r.n.folder).map((r) => r.count), [0, 3], 'a folder counts every note under it');
{ const t = folderTree(all, new Set(['s', 'h1', 'x']), (x) => x.id === 'n4'); is([t.some((r) => r.n.id === 'n4'), t.find((r) => r.n.id === 's').count], [false, 3], 'a note left out (a pinned one, shown on top) still counts in its folder'); }
const loop = [f('p', 'p', 'q'), f('q', 'q', 'p'), f('r', 'r', 'p'), n('z', 'q', 1), f('me', 'me', 'me')];
is([parentOf(loop, 'p'), parentOf(loop, 'q'), parentOf(loop, 'r'), parentOf(loop, 'me')], [null, null, 'p', null], 'folders put inside each other on two devices both come to the top');
is(folderTree(loop, new Set(['p', 'q', 'r', 'me'])).length, 5, 'and nothing in them disappears');
is([pathOf(all, 'n4'), pathOf(all, 'n1')], [['school', 'hw 2', 'deep'], []], 'where a note is');
is([canMove(all, 's', 'x'), canMove(all, 's', 's'), canMove(all, 'x', 's'), canMove(all, 'x', 'h1'), canMove(all, 'n1', 's'), canMove(all, 'n2', null), canMove(all, 'n1', null)], [false, false, true, false, true, true, false], 'never into itself or its own sub-folder, nor where it already is');
is([...inside(all, 's')].sort(), ['h1', 'h2', 'n2', 'n3', 'n4', 'n6', 'x'], 'everything under a folder');
is(dissolve(all, 'h1'), [{ id: 'x', in: 's' }], 'deleting a folder moves what it holds up a level');
is(dissolve(all, 's').map((m) => m.in), [null, null, null, null, null], 'or to the top, deleted notes too');
is(targets(all, 'h1').map((r) => [r.id, r.depth]), [['a', 0], ['s', 0], ['h2', 1]], 'places to move a folder: not itself, not its sub-folders');
// two devices
const base = { notes: [n('m', null, 1), f('s', 'school')] }, w = (x) => ({ notes: base.notes.map((o) => (x[o.id] ? { ...o, ...x[o.id] } : o)) });
const got = (a, b) => mergeSlice('scratch', w(a), w(b), base).notes;
for (const [say, a, b] of [['here', { m: { in: 's' } }, { m: { html: 'new words', updated: 9 } }], ['there', { m: { html: 'new words', updated: 9 } }, { m: { in: 's' } }]])
  is(got(a, b).map((o) => [o.id, o.html, o.in]), [['m', 'new words', 's'], ['s', '', null]], `moved on one device while written on the other (moved ${say}): both kept`);
is(got({ s: { name: 'Stanford', updated: 3 } }, { s: { in: 'q', updated: 4 } })[1], f('s', 'Stanford', 'q', { updated: 4 }), 'a folder renamed on one device and moved on the other: both kept, one folder');
is(got({ s: { name: 'one', updated: 3 } }, { s: { name: 'two', updated: 4 } }).map((o) => o.name), [undefined, 'two'], 'renamed on both: the later name, still one folder');
for (const flip of [false, true]) {
  const two = (a, b) => (flip ? got(b, a) : got(a, b))[0], side = flip ? 'there' : 'here';
  const x = two({ m: { in: 's' } }, { m: { deleted: 5 } }); is([x.in, x.deleted], ['s', 5], `moved ${side}, deleted on the other device: stays deleted`);
  is(two({ m: { in: 's' } }, { m: { pinned: true } }).pinned, true, `moved ${side}, pinned on the other: stays pinned`);
  is(two({ m: { html: 'more words', updated: 9 } }, { m: { deleted: 5 } }).deleted, null, `written ${side}, deleted on the other: comes back`);
}
done();
