#!/usr/bin/env node
// Tries EVERY order in which edits, timers, requests, answers, live updates and lost connections can happen, for each small
// scenario below, against the site's real sync code (world.mjs). ../SKILL.md explains how to read the result.
//   check.mjs                 every scenario on the code as it is now, then every broken variant (each must be caught)
//   check.mjs --only <text>   scenarios whose name contains the text; skips the variants
//   check.mjs --list          the scenarios and variants
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { bundle, World, ROOT } from './world.mjs';

const MAX_STATES = 1500000, DETOURS = +(process.env.DETOURS || 2);
const OPS = ['append', 'replace', 'delete', 'add'];
// words are named after their device (l, p). The phone's clock is 5 ms off, so edits on both never carry the same time.
const HOUR = 3600000, two = (phone = 5) => [{ name: 'l', tabs: ['laptop'] }, { name: 'p', tabs: ['phone'], offset: phone }], tabs = [{ name: 'l', tabs: ['tab1', 'tab2'] }];
const pairs = OPS.flatMap((a, i) => OPS.slice(i).map((b) => [a, b])), SAY = { scratch: 'notes', pad: 'pad' };
const scenarios = [];
for (const slice of ['scratch', 'pad']) {
  for (const [a, b] of pairs) {
    scenarios.push({ name: `${SAY[slice]}: two devices, ${a} + ${b}`, slice, devices: two(), plans: [[a], [b]] });
    scenarios.push({ name: `${SAY[slice]}: two tabs signed out, ${a} + ${b}`, slice, devices: tabs, plans: [[a, 'append'], [b]], signedOut: true });
    scenarios.push({ name: `${SAY[slice]}: two tabs, ${a} + ${b}`, slice, devices: tabs, plans: [[a], [b]], detours: DETOURS });   // every order is too many here
    scenarios.push({ name: `${SAY[slice]}: two devices, one failure, ${a} + ${b}`, slice, devices: two(), plans: [[a], [b]], faults: 1 });
  }
  for (const [a, b] of [['append', 'append'], ['append', 'replace'], ['replace', 'delete'], ['add', 'delete']]) for (const c of OPS)
    scenarios.push({ name: `${SAY[slice]}: two devices, ${a} then ${b} + ${c}`, slice, devices: two(), plans: [[a, b], [c]] });
  for (const [say, off] of [['slow', -HOUR], ['fast', HOUR]]) for (const b of ['append', 'delete'])
    scenarios.push({ name: `${SAY[slice]}: phone clock an hour ${say}, replace + ${b}`, slice, devices: two(off), plans: [['replace'], [b]] });
  scenarios.push({ name: `${SAY[slice]}: two devices, deleting the only line + add`, slice, devices: two(), plans: [['delete'], ['add']], lone: true });
  scenarios.push({ name: `${SAY[slice]}: new device signs in with its own words`, slice, devices: two(), plans: [['append'], []], fresh: true });
}
// Breaks already found and reported (../SKILL.md, "Known breaks"). They're shown but don't fail the run; a new one does, and so
// does one that has gone: take it off this list then.
const ACK = 'its own save, unconfirmed', known = new Map();
for (const s of ['notes', 'pad']) {
  known.set(`${s}: two tabs, append + delete`, ACK); known.set(`${s}: two devices, one failure, append + delete`, ACK);
}
// The same code with one guard taken out. `rule` = what must break, `on` = the scenario that shows it.
const S = /sync\/sync\.js$/, ST = /src\/store\.js$/;
const variants = [
  { name: 'the server accepts a save made from an old copy', rule: 'NothingLost', on: 'notes: two devices, append + append', stale: true },
  { name: 'a server copy replaces unsent edits', rule: 'NothingLost', on: 'notes: two devices, append + append', patch: [[S, 'if (!isDirty(k) || (persistence.isEmpty(k) && !meta.base[k])) {', 'if (true) {']] },
  { name: 'merging forgets what both sides last agreed on', rule: 'StaysDeleted', on: 'pad: two devices, delete + add', patch: [[S, 'row.data, baseCopy(k));', 'row.data, null);']] },
  { name: 'an edit made while a save is on its way counts as sent', rule: 'NothingLost', on: 'notes: two devices, append then append + add', patch: [[S, 'Math.max(meta.synced[k] || 0, stamps[k])', 'persistence.updated()[k]']] },
  { name: 'live updates during a sync are ignored', rule: 'AllAgree', on: 'notes: two devices, append + append', patch: [[S, 'if (busy) { again = true; return; }', 'if (busy) return;']] },
  { name: 'an answer older than what was agreed is taken', rule: 'AllAgree', on: 'notes: two tabs, append + append', patch: [[S, 'if (meta.base[k] > v) return isDirty(k);', '']] },
  { name: 'a list emptied on purpose counts as never used', rule: 'StaysDeleted', on: 'pad: two devices, deleting the only line + add', patch: [[S, 'if (!isDirty(k) || (persistence.isEmpty(k) && !meta.base[k])) {', 'if (!isDirty(k) || persistence.isEmpty(k)) {']] },
  { name: 'a tab saves without looking at what other tabs saved', rule: 'NothingLost', on: 'notes: two tabs signed out, add + add', patch: [[ST, 'if (!over) { refresh();', 'if (false) { refresh();'], [ST, 'if (saveTimer) writeNow(); else refresh(); };', 'if (saveTimer) writeNow(); };'], [ST, 'if (e.key === SAVE_KEY) refresh(); });', '});']] },
];

/** The starting point: both signed in, both holding the same shared line, nothing under way. */
async function begin(code, sc, v) {
  const w = new World(code, { ...sc, stale: v?.stale }), at = sc.devices.flatMap((d, i) => d.tabs.map((_, j) => [i, j])), [a, b] = at;
  let s = w.start; if (!sc.signedOut) { s = await w.settle(s, ['open', ...a]); if (!sc.fresh) s = await w.settle(s, ['open', ...b]); }
  s = await w.settle(await w.edit(s, ...a, 'first')); if (!sc.lone) s = await w.settle(await w.edit(s, ...a, 'keep'));
  if (sc.fresh) s = await w.step(await w.edit(s, ...b, 'add'), ['open', ...b]);   // written before ever signing in there
  s.plan = sc.devices.map((d) => d.tabs.map(() => [])); sc.plans.forEach((p, i) => { const [x, y] = at[i]; s.plan[x][y] = p; });
  s.faults = sc.faults || 0; if (sc.detours) s.detours = sc.detours;
  return { w, s, at };
}
/** Breadth first through every situation, so the first break found is a shortest one. */
async function explore(code, sc, v) {
  const { w, s: s0, at } = await begin(code, sc, v), same = code({ __peep: {} }, { getItem: () => null }, { search: '' }, {}, { addEventListener() {} }, {}, () => {}, () => {}, () => 0, () => {}, Date, Math, console).same;
  const ids = new WeakMap(), long = new Map(), short = (o) => { let n = ids.get(o); if (n == null) { const k = JSON.stringify(o); n = long.get(k); if (n == null) long.set(k, n = long.size); ids.set(o, n); } return n; };   // each row or request counts once
  const key = (s) => createHash('sha1').update(JSON.stringify([s.d, s.wire.map((d) => d.map(short)), s.live.map((d) => d.map((l) => l.map(short))), s.plan, s.rows.map(short), s.version, s.faults, s.detours])).digest('latin1');
  const seen = new Map([[key(s0), 0]]), from = [-1], by = [null], edges = []; let level = [[0, s0]], ends = [];
  const result = (o = {}) => ({ states: from.length, ends: ends.length, runs: w.sims.runs, ...o });
  const story = async (id) => { const path = []; for (let n = id; n > 0; n = from[n]) path.unshift(by[n]); const said = []; let s = s0; for (const x of path) { const t = await w.step(s, x); said.push(w.say(s, x, t)); s = t; } return said; };
  while (level.length) {
    const deeper = [];
    for (const [id, s] of level) {
      const next = w.next(s);
      if (!next.length) {
        let end = s; ends.push(id);   // something failed on the way? Then Val opens each device once more (twice round, so both hear)
        if (s.faults < (sc.faults || 0)) for (let n = 0; n < 2; n++) for (const x of at) end = await w.settle(end, ['look', ...x]);
        const bad = w.judge(end, same); if (bad) return result({ bad, steps: [...await story(id), ...(end !== s ? ['each device is opened once more, and everything finishes'] : [])] });
        continue;
      }
      for (const x of next) {
        const t = await w.step(s, x), k = key(t); let n = seen.get(k);
        if (n == null) { n = from.length; seen.set(k, n); from.push(id); by.push(x); deeper.push([n, t]); }
        edges.push(id, n);
      }
      if (from.length > MAX_STATES) return result({ capped: true });
    }
    level = deeper;
  }
  // it must always be able to finish: no situation may lead only round in circles
  const can = new Uint8Array(from.length); for (const e of ends) can[e] = 1;
  for (let more = true; more;) { more = false; for (let i = edges.length - 2; i >= 0; i -= 2) if (!can[edges[i]] && can[edges[i + 1]]) can[edges[i]] = more = true; }
  const stuck = can.indexOf(0); if (stuck >= 0) return result({ bad: { rule: 'Settles', why: 'from here it goes round in circles and never finishes' }, steps: await story(stuck) });
  return result();
}

if (!isMainThread) {
  const codes = new Map(), codeFor = (v) => { const k = v?.patch ? v.name : ''; if (!codes.has(k)) codes.set(k, bundle(v?.patch)); return codes.get(k); };
  parentPort.on('message', async ({ i, sc, vi }) => {
    try { const v = vi == null ? null : variants[vi], code = await codeFor(v), t = Date.now(); const r = await explore(code, sc, v); parentPort.postMessage({ i, r, ms: Date.now() - t }); }
    catch (e) { parentPort.postMessage({ i, r: { error: e.stack } }); }
  });
} else {
  const args = process.argv.slice(2), only = args[0] === '--only' ? args[1] : null;
  if (args[0] === '--list') { console.log([...scenarios.map((s) => s.name), '', ...variants.map((v) => `broken variant: ${v.name} → ${v.rule}`)].join('\n')); process.exit(0); }
  if (args.length && !only) { console.error('usage: check.mjs [--only <text> | --list]'); process.exit(2); }
  // the invented server only stands in for schema.sql while schema.sql still says this
  if (!readFileSync(join(ROOT, 'supabase/schema.sql'), 'utf8').includes("if tg_op = 'UPDATE' and new.base_at is distinct from old.updated_at then\n    return null;")) { console.error('✗ supabase/schema.sql changed how it refuses old saves: update serve() in world.mjs first.'); process.exit(2); }
  const jobs = scenarios.filter((s) => !only || s.name.includes(only)).map((sc) => ({ sc, vi: null }));
  if (!jobs.length) { console.error('no scenario matches. Try --list.'); process.exit(2); }
  if (!only) variants.forEach((v, vi) => jobs.push({ sc: scenarios.find((s) => s.name === v.on), vi }));
  const t = Date.now(), results = Array(jobs.length); let at = 0;
  await Promise.all(Array.from({ length: Math.min(jobs.length, Math.max(1, availableParallelism() - 2)) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData }), more = () => { if (at >= jobs.length) { w.terminate(); return done(); } const i = at++; w.postMessage({ i, ...jobs[i] }); };
    w.on('message', ({ i, r, ms }) => { results[i] = { ...r, ms }; more(); }); w.on('error', fail); more();
  })));
  let bad = 0, broken = 0; const tell = (r) => r.steps.map((s, i) => `      ${i + 1}. ${s}`).join('\n') + `\n      → ${r.bad.why}`;
  const shown = new Map(), old = new Map();
  jobs.forEach(({ sc, vi }, i) => {
    const r = results[i];
    if (r.error) { broken++; console.log(`✗ couldn't check "${sc.name}": ${r.error}`); return; }
    if (vi != null) { const v = variants[vi], ok = r.bad?.rule === v.rule; if (!ok) broken++; console.log(`${ok ? '✓' : '✗'} caught? ${v.name}: ${r.bad ? `${r.bad.rule} breaks in ${r.steps.length} steps` : 'NOT CAUGHT'}`); return; }
    if (r.capped) { broken++; console.log(`✗ too big to finish: ${sc.name} (${r.states} situations)`); return; }
    const k = known.get(sc.name);
    if (!r.bad && k) { broken++; console.log(`✗ no longer breaks: ${sc.name} (${k}). Good: take it off \`known\` in check.mjs and SKILL.md.`); return; }
    if (!r.bad) { if (only) console.log(`✓ ${sc.name}: ${r.states} situations, ${r.ends} endings, the real code ran ${r.runs} times, ${r.ms} ms`); return; }
    if (k) { old.set(k, [...(old.get(k) || []), sc.name]); if (!only) return; } else bad++;
    const n = shown.get(r.bad.rule) || 0; shown.set(r.bad.rule, n + 1);
    console.log(`${k ? `(known: ${k})` : '✗ NEW'} ${sc.name}: ${r.bad.rule} breaks${n && !only ? ` (${r.steps.length} steps; --only "${sc.name}" tells it)` : `\n${tell(r)}`}`);
  });
  const real = jobs.map((j, i) => [j, results[i]]).filter(([j]) => j.vi == null), sum = (f) => real.reduce((n, [, r]) => n + (r[f] || 0), 0);
  for (const [k, names] of old) console.log(`(known) ${k}: ${names.length} scenario${names.length > 1 ? 's' : ''}, e.g. --only "${names.at(-1)}"`);
  const kept = real.filter(([, r]) => !r.bad && !r.capped && !r.error).length;
  console.log(`\n${kept}/${real.length} scenarios keep the promise · ${sum('states').toLocaleString('en')} situations, ${sum('ends').toLocaleString('en')} endings · ${((Date.now() - t) / 1000).toFixed(1)} s`);
  process.exit(broken ? 2 : bad ? 1 : 0);
}
