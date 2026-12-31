// Workout screenshots: which ones a workout holds, and the on-device copy ⇄ private storage: node tests/unit/shots.test.mjs (npm run test:unit).
import { checker } from './calendar-fixtures.mjs';
import * as fit from '../../src/fitness.js';
import { mergeSlice } from '../../src/sync/merge.js';
const { createShots, fitSize } = await import('../../src/shots.js').catch((e) => { console.log(e.message); return {}; });
const { is, done } = checker();
const W = (id, x = {}) => ({ id, day: '2027-01-09', kind: 'back', how: 'medium', lines: [], created: 1, ...x });

is(fit.cleanWorkout(W('a', { shots: ['s1', 's1', '../x', 5, 's2'] })).shots, ['s1', 's2'], 'a workout keeps its screenshots: real ids, once each');
is('shots' in fit.cleanWorkout(W('a', { shots: [] })), false, 'none leaves no trace, so older workouts stay as they were');
is(fit.cleanWorkout(W('a', { shots: Array.from({ length: 30 }, (_, i) => `s${i}`) })).shots.length, 12, 'twelve at most');
{ const base = [W('a', { shots: ['s1', 's2'] })], mine = [W('a', { shots: ['s1', 's2', 'm'] })], theirs = [W('a', { shots: ['s2', 't'], how: 'hard' })], m = mergeSlice('workouts', mine, theirs, base)[0];
  is([m.shots, m.how], [['s2', 'm', 't'], 'hard'], 'added on two devices: both stay, and one removed stays removed'); }

if (createShots) {
  is([fitSize(1290, 2796), fitSize(4000, 3000), fitSize(1000, 12000)[1] > 7000], [[1290, 2796], [1400, 1050], true], 'a phone screenshot keeps its size, a photo shrinks, a long scroll stays readable');
  let t = 1e6, online = true, uid = 'me', used = new Set(), bucket;
  const make = () => { const rows = new Map(); return { rows, get: async (k) => rows.get(k) ?? null, put: async (r) => { rows.set(r.id, { ...r }); }, del: async (k) => { rows.delete(k); }, all: async () => [...rows.values()], clear: async () => rows.clear() }; };
  const cloud = new Map();
  bucket = { upload: async (p, b) => { if (!online) return { error: { message: 'offline' } }; cloud.set(p, b); return {}; }, download: async (p) => (online && cloud.has(p) ? { data: cloud.get(p) } : { error: { message: 'not found' } }), remove: async (ps) => { if (!online) return { error: {} }; ps.forEach((p) => cloud.delete(p)); return {}; } };
  const device = () => { const db = make(); return { db, shots: createShots({ db, remote: async () => (uid ? { uid, bucket } : null), used: (id) => used.has(id), now: () => t }) }; };
  const a = device(), b = device();
  online = false; const id = await a.shots.add('pic'); used.add(id); await a.shots.flush();
  is([(await a.shots.get(id)).blob, (await a.shots.get(id)).up, cloud.size], ['pic', false, 0], 'offline: it is on this device and says it isn’t backed up');
  is(await b.shots.get(id), null, 'the other device doesn’t have it yet');
  online = true; await a.shots.flush(); is([[...cloud.keys()], (await a.shots.get(id)).up], [[`me/workouts/${id}.jpg`], true], 'back online: it goes up, under Val’s own id');
  is((await b.shots.get(id)).blob, 'pic', 'and opens on the other device'); online = false; is((await b.shots.get(id)).blob, 'pic', 'which keeps a copy'); online = true;
  used.delete(id); await a.shots.drop([id]); await a.shots.flush(); is(cloud.size, 1, 'removed: undo is still possible, so nothing is deleted yet');
  used.add(id); t += 20000; await a.shots.flush(); is([cloud.size, (await a.shots.get(id)).blob], [1, 'pic'], 'undone: it stays');
  used.delete(id); await a.shots.drop([id]); t += 20000; online = false; await a.shots.flush(); is(cloud.size, 1, 'offline, the delete waits');
  online = true; await a.shots.flush(); is([cloud.size, a.db.rows.size], [0, 0], 'then it’s gone from both');
  uid = null; const c = await a.shots.add('two'); used.add(c); await a.shots.flush(); is((await a.shots.get(c)).up, false, 'signed out: only on this device');
  used.delete(c); await a.shots.drop([c]); t += 20000; await a.shots.flush(); is(a.db.rows.size, 0, 'and it can be deleted there');
  uid = 'me'; await b.shots.flush(); t += 2 * 864e5; await b.shots.flush(); is(b.db.rows.size, 0, 'a saved copy no workout uses is cleared after a day');
  const d = await a.shots.add('three'); await a.shots.flush(); is(cloud.size, 0, 'one no workout uses is never sent');
  await a.shots.clear(); is(a.db.rows.size, 0, 'signing out and clearing takes them off this device'); void d;
} else is('shots.js', 'missing', 'the shots module exists');
done();
