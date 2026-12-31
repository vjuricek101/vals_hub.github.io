// The "all to-dos" list: what goes where, and in what order: node tests/unit/todos.test.mjs (npm run test:unit).
import { checker } from './calendar-fixtures.mjs';
const { allTodos } = await import('../../src/todos.js').catch(() => ({ allTodos: () => ({}) }));
const { is, done } = checker();
const now = +new Date('2027-01-09T12:00:00'), at = (d) => new Date(`2027-01-${d}T23:59:00`).toISOString();
const rank = (t) => ({ high: 0, med: 1, low: 3 }[t.prio] ?? 2), ids = (l) => l?.map((t) => t.id);
const tasks = [{ id: 'low', prio: 'low' }, { id: 'plain' }, { id: 'later', dueAt: at('20') }, { id: 'sooner', dueAt: at('12') }, { id: 'high', prio: 'high' }, { id: 'tonight', prio: 'low', dueAt: at('09') }, { id: 'late', dueAt: at('02') },
  { id: 'bank', board: 'life' }, { id: 'flights', board: 'life', prio: 'high' }, { id: 'd1', done: true }, { id: 'd2', done: true, board: 'life' }];
const all = allTodos({ tasks, archive: [{ id: 'a1' }, { id: 'a2', board: 'life', done: true }] }, { rank, now });
is(ids(all.school), ['late', 'tonight', 'high', 'sooner', 'later', 'plain', 'low'], 'late and due within a day first, then by priority, then soonest due, then as added');
is(ids(all.life), ['flights', 'bank'], 'life to-dos have their own list');
is(ids(all.done), ['d2', 'd1'], 'checked-off ones are together, newest first');
is(ids(all.away), ['a1', 'a2'], 'archived ones are listed too, done or not');
is(ids(tasks).slice(0, 2), ['low', 'plain'], 'the planner’s own order is left alone');
is(ids(allTodos({ tasks: [{ id: 'bad', dueAt: 'soon' }, { id: 'ok', dueAt: at('12') }], archive: [] }, { rank, now }).school), ['ok', 'bad'], 'a date that can’t be read counts as none');
is(ids(allTodos({ tasks: [{ id: 'x' }, { id: 'y', done: true }], archive: [] }, { rank, now, keep: new Set(['y']) }).school), ['x', 'y'], 'one just checked off can stay where it is');
is(allTodos({ tasks: [], archive: [] }, { rank, now }), { school: [], life: [], done: [], away: [] }, 'nothing yet');
done();
