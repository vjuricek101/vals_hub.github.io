// What's planned, what was missed, what comes back to the tray: node tests/unit/plan.test.mjs (npm run test:unit).
import { checker } from './calendar-fixtures.mjs';
import * as plan from '../../src/plan.js';
import { plannedAhead, wasPlanned, blockToShow, missedOn } from '../../src/plan.js';
const { is, done } = checker();
const T = '2027-01-09', b = (id, day, x = {}) => ({ id, day, start: 600, end: 660, kind: 'task', ...x });
const tasks = [{ id: 't1', done: false }, { id: 't2', done: true }, { id: 't3', done: false }, { id: 't5', done: false }], deadlines = [{ id: 'd1' }, { id: 'd2', done: 5 }];
const blocks = [b('a', '2027-01-08', { taskId: 't1' }), b('b', '2027-01-08', { taskId: 't2' }), b('c', '2027-01-08', { taskId: 't3' }), b('c2', '2027-01-10', { taskId: 't3' }),
  b('e', '2027-01-08', { taskId: 'deleted' }), b('f', '2027-01-08', { deadlineId: 'd1' }), b('g', '2027-01-08', { deadlineId: 'd2' }), b('h', '2027-01-08', { kind: 'light' }), b('i', '2027-01-01', { taskId: 't5', repeat: 'weekly' })];
const w = { blocks, tasks, deadlines, today: T };
is(missedOn('2027-01-08', w).map((x) => x.id), ['a', 'f'], 'missed: not done, still exists, not planned again, not an event or a weekly one');
is([missedOn(T, w), missedOn('2027-01-07', w)], [[], []], 'nothing is missed today or on an empty day');
is(missedOn('2027-01-08', { ...w, blocks: blocks.map((x) => (x.id === 'f' ? { ...x, done: true } : x)) }).map((x) => x.id), ['a'], 'a study block checked off counts as done though its deadline is open');
is([plannedAhead(blocks, { taskId: 't1' }, T), plannedAhead(blocks, { taskId: 't3' }, T), plannedAhead(blocks, { taskId: 't5' }, T), plannedAhead(blocks, { deadlineId: 'd1' }, T)], [false, true, true, false], 'only today and later count as planned (a weekly one always does)');
is(plannedAhead([b('x', T, { taskId: 't1' })], { taskId: 't1' }, T), true, 'today counts');
is([wasPlanned(blocks, { taskId: 't1' }, T), wasPlanned(blocks, { taskId: 'new' }, T)], [true, false], 'planned before, or never');
is([blockToShow(blocks, 't3', T)?.id, blockToShow(blocks, 't1', T)?.id, blockToShow(blocks, 'new', T)], ['c2', 'a', null], 'a post-it shows its next time, else the last one');
is(plannedAhead([b('w', '2026-09-24', { taskId: 't1', repeat: 'weekly', until: '2026-12-11' })], { taskId: 't1' }, T), false, 'a weekly block that has ended is not ahead');
{ const old = b('o', '2027-01-08', { deadlineId: 'd1' }), again = b('n', T, { deadlineId: 'd1', done: true });
  is([missedOn('2027-01-08', { ...w, blocks: [old, again] }).length, plan.leftOpen?.([old, again], 'd1', T), plan.leftOpen?.([old], 'd1', T)], [0, false, true], 'a study block made up later is no longer missed'); }
is([blockToShow([b('late', T, { taskId: 't1', start: 900 }), b('early', T, { taskId: 't1', start: 540 })], 't1', T).id, blockToShow([b('w', '2026-12-25', { taskId: 't1', repeat: 'weekly' }), b('one', T, { taskId: 't1' })], 't1', T).id], ['early', 'one'], 'the soonest time wins, weekly ones by their next day');
done();
