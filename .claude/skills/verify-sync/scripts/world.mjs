// The small world check.mjs explores: the site's REAL store.js, sync.js and merge.js (bundled from src/, not copied or
// modelled) running on a few devices, against an invented server. Nothing happens by itself: every timer, request, answer,
// live update and storage event waits until the checker picks it, so the checker can try every order.
//   Device  = one browser: its localStorage and its tabs, running the real code. It only ever reacts to its own events.
//   Devices = remembers what each device situation does with each event, so the real code runs once per distinct case.
//   World   = plain data: a situation per device, the server's rows, what is on its way. Copying one is free.
import { build } from 'esbuild';   // comes with vite
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const ROOT = fileURLToPath(new URL('../../../..', import.meta.url));
const T0 = Date.parse('2027-01-01T00:00:00Z');
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const tick = () => new Promise(setImmediate);   // lets every waiting promise in the site's code finish

// The checker has to see the few variables that decide what happens next (two worlds are only "the same" if these are).
// Nothing in the site's behaviour changes: a read-only peephole is added in memory, never in src/. If a name moves, this stops.
const PEEP = [
  [/sync\/sync\.js$/, '  return api;\n}', '  globalThis.__peep.sync = () => ({ user: user?.id, status, again, busy: !!busy, meta, metaRaw, unsupported: [...unsupported], push: !!pushTimer });\n  return api;\n}'],
  [/src\/store\.js$/, 'export default store;', 'globalThis.__peep.store = () => ({ updated, seen, seenRaw, cleared, holder, save: !!saveTimer, all: Object.fromEntries(SLICES.map((k) => [k, sliceOut(k)])) });\nexport default store;'],
];
export async function bundle(patch = null) {
  const { readFile } = await import('node:fs/promises'), used = new Set();
  const out = await build({
    stdin: { contents: `export { store, persistence, SLICES } from './src/store.js'; export { createSync } from './src/sync/sync.js'; export { same } from './src/sync/merge.js';`, resolveDir: ROOT },
    bundle: true, write: false, format: 'iife', globalName: 'hub', target: 'es2022', define: { 'import.meta.env.BASE_URL': '"/"', globalThis: '__g' },
    plugins: [{ name: 'world', setup(b) {
      b.onResolve({ filter: /^@supabase\/supabase-js$/ }, () => ({ path: 'client', namespace: 'stub' }));
      b.onResolve({ filter: /calendars\/index\.js$/ }, () => ({ path: 'calendars', namespace: 'stub' }));   // runs after a sync; not part of this check
      b.onLoad({ filter: /.*/, namespace: 'stub' }, ({ path }) => ({ contents: path === 'client' ? 'export const createClient = () => __g.client;' : 'export const createCalendars = () => ({ state: () => null, maybeCheck: async () => {}, check: async () => {}, reset() {} });' }));
      b.onLoad({ filter: /src\/(store|sync\/(sync|merge))\.js$/ }, async ({ path }) => {
        let s = await readFile(path, 'utf8');
        for (const [file, from, to] of [...PEEP, ...(patch || [])]) if (file.test(path)) {
          if (s.split(from).length !== 2) throw new Error(`${path} no longer has exactly one:\n${from}\nThe code moved: update PEEP in world.mjs or the variant in check.mjs.`);
          s = s.replace(from, () => to); used.add(from);
        }
        return { contents: s };
      });
    } }],
  });
  if (used.size !== PEEP.length + (patch?.length || 0)) throw new Error('a peephole or variant was never applied');
  return new Function('__g', 'localStorage', 'location', 'history', 'document', 'navigator', 'addEventListener', 'removeEventListener', 'setTimeout', 'clearTimeout', 'Date', 'Math', 'console', `${out.outputFiles[0].text}\nreturn hub;`);
}

const K = (v) => JSON.stringify(v);
const textOf = (k, x) => (k === 'scratch' ? x.html : x.text) || '', wordsIn = (s) => s.match(/w[a-z]*\d+/g) || [];
const listOf = (k, v) => (k === 'scratch' ? v?.notes : v?.lines) || [];

/** One browser. `tabs` = names; `offset` = how far its clock is from the server's. */
class Device {
  constructor(code, { name, tabs, slice, offset = 0 }) {
    Object.assign(this, { code, name, slice, now: T0 + offset, disk: new Map(), tabs: new Map(), wire: [], out: [], written: 0, ghost: { edits: [], removed: [] } });
    for (const t of tabs) this.open(t);
  }
  open(name) {
    const d = this, { disk } = d, t = { name, timers: new Map(), storage: [], handlers: [], ids: 0, listening: null };
    const tell = (key, newValue) => { for (const o of d.tabs.values()) if (o !== t) o.storage.push({ key, newValue }); };
    const storage = { getItem: (k) => disk.get(k) ?? null, removeItem: (k) => { if (disk.delete(k)) tell(k, null); }, setItem: (k, v) => { v = String(v); if (disk.get(k) !== v) { disk.set(k, v); tell(k, v); } } };
    // the clock moves only when Val edits: the store's stamps always step forward anyway, and only their order matters
    class D extends Date { constructor(...a) { a.length ? super(...a) : super(d.now); } static now() { return d.now; } }
    let r = [...name].reduce((n, c) => n * 7 + c.charCodeAt(0), 1); const M = Object.create(Math, { random: { value: () => ((r = (r * 48271) % 2147483647) / 2147483647) } });
    const g = t.g = { __peep: {}, client: d.client(t) }, hear = (type, fn) => t.handlers.push({ type, fn });
    Object.assign(t, this.code(g, storage, { search: '', hash: '', pathname: '/', origin: 'http://x' }, { replaceState() {}, state: null }, { hidden: false, addEventListener: hear, removeEventListener() {} }, { onLine: true }, hear, () => {},
      (fn, ms = 0) => { const id = ++t.ids; t.timers.set(id, { left: ms, id, fn }); return id; }, (id) => t.timers.delete(id), D, M, { ...console, warn() {}, error: (e) => { t.crash ??= e; } }));
    this.tabs.set(name, t);
  }
  client(t) {
    const d = this, ask = (kind, body) => new Promise((done) => { const q = { tab: t.name, kind, body: clone(body), stamps: clone(t.g.__peep.store().updated) }; d.wire.push({ ...q, done }); d.out.push(q); });
    return {
      auth: { onAuthStateChange(fn) { t.auth = fn; }, getSession: async () => ({ data: {} }), signOut: async () => ({}) },
      channel() { const c = { on(_e, _f, fn) { t.listening = fn; return c; }, subscribe: () => c }; return c; }, removeChannel() { t.listening = null; },
      from: () => ({ select: () => ({ then: (a, b) => ask('read').then(a, b), in: (_c, ks) => ask('read', ks) }), upsert: (batch) => ({ select: () => ask('write', batch) }) }),
    };
  }
  fire(t, type, e = {}) { for (const h of t.handlers) if (h.type === type) h.fn({ type, ...e }); }
  /** One event, then let the page finish reacting. */
  async react([what, who, arg]) {
    const t = this.tabs.get(who); this.out = [];
    if (what === 'open') { t.sync = t.createSync(); t.auth('INITIAL_SESSION', { user: { id: 'val' } }); }
    else if (what === 'edit') { this.now += 1000; this.edit(t, arg); }
    else if (what === 'timer') { const e = [...t.timers.values()].sort((a, b) => a.left - b.left || a.id - b.id)[0]; t.timers.delete(e.id); for (const o of t.timers.values()) o.left -= e.left; e.fn(); }   // a page's timers go off in order
    else if (what === 'storage') this.fire(t, 'storage', t.storage.shift());
    else if (what === 'live') t.listening?.(arg);
    else if (what === 'look') this.fire(t, 'visibilitychange');
    else if (what === 'answer') { const [q] = this.wire.splice(who, 1); q.done(clone(arg)); }
    await tick();
    for (const x of this.tabs.values()) if (x.crash) throw x.crash;
  }
  /** What Val does, the way planner.js does it, and a record of what was written and what was knowingly taken away. */
  edit(t, op) {
    const k = this.slice, G = this.ghost, A = t.store.actions, list = listOf(k, t.store.state[k]), x = list.find((i) => i.id === 'shared');
    const fresh = ['add', 'first', 'keep']; if (!fresh.includes(op) && !x) op = 'add';   // it's gone here: Val writes a new one instead
    const w = op === 'first' ? 'w0' : op === 'keep' ? 'w00' : op === 'delete' ? null : `w${this.name}${++this.written}`, text = op === 'append' ? `${textOf(k, x)} ${w}` : w;
    const id = op === 'first' ? 'shared' : op === 'keep' ? 'keep' : op === 'add' ? `n-${w}` : 'shared';
    if (op === 'replace' || op === 'delete') { const saw = list.flatMap((i) => wordsIn(textOf(k, i))); for (const word of wordsIn(textOf(k, x))) G.removed.push({ word, saw, line: id }); }
    if (w) G.edits.push({ own: w, line: id });
    const at = this.now;
    if (k === 'scratch') {   // planner.js: change the note, stamp it, scratchSave / scratchPurge
      if (op === 'delete') A.scratchPurge('shared');
      else if (fresh.includes(op)) A.scratchSave({ id, html: text, pinned: false, created: at, updated: at, deleted: null });
      else { x.html = text; x.updated = at; A.scratchSave(x); }
    } else {                 // planner.js: setPad with every line
      A.setPad(op === 'delete' ? list.filter((i) => i !== x) : fresh.includes(op) ? [...list, { id, kind: 'text', text, done: false, indent: 0 }] : list.map((i) => (i === x ? { ...i, text } : i)));
    }
    this.did = op;
  }
  /** Everything that decides how this device behaves from here on. The store's own edit stamps (`updated`, `synced`, `cleared`)
   *  only ever get compared with each other and with the clock, so they count by their order; the times inside notes stay exact. */
  key() {
    const s = K([this.now, this.written, [...this.disk].sort(), this.ghost, this.wire.map(({ done, ...q }) => q),
      [...this.tabs.values()].map((t) => [t.g.__peep.store(), t.g.__peep.sync?.() ?? null, !!t.listening, t.storage, [...t.timers.values()].map((e) => [e.left, String(e.fn).slice(0, 60)])])]);
    const re = /(?<!(?:created|updated)\\*":)\b1[78]\d{11}\b/g, all = [...new Set(s.match(re))].sort(), at = new Map(all.map((v, i) => [v, i]));
    return `${this.now}${s.replace(re, (v) => `#${at.get(v)}`)}`;
  }
  view() {
    const saved = JSON.parse(this.disk.get('hub.v1.planner') || 'null')?.[this.slice]; if (saved && this.slice === 'scratch') delete saved.openId;   // which note is open is each tab's own
    return { ghost: clone(this.ghost), did: this.did, saved, tabs: [...this.tabs.values()].map((t) => { const s = t.sync?.state(); return { name: t.name, timers: t.timers.size, storage: t.storage.length, listening: !!t.listening, data: t.persistence.read(this.slice), status: s?.status, pending: s?.pending }; }) };
  }
}

/** Runs the real code only for a (situation, event) it hasn't seen, by repeating that situation's events on a fresh device. */
export class Devices {
  constructor(code) { Object.assign(this, { code, all: [], ids: new Map(), runs: 0 }); }
  add(dev, spec, history) {
    const k = spec.name + dev.key(); let id = this.ids.get(k);
    if (id == null) { id = this.all.length; this.ids.set(k, id); this.all.push({ spec, history, view: dev.view(), then: new Map(), live: dev }); }
    return id;
  }
  create(spec) { return this.add(new Device(this.code, spec), spec, []); }
  /** → { id, asks }: the situation after `event`, and the requests it sends. */
  async after(id, event) {
    const at = this.all[id], ek = K(event); let r = at.then.get(ek);
    if (!r) {
      let dev = at.live; at.live = null; this.runs++;
      if (!dev) { dev = new Device(this.code, at.spec); for (const e of at.history) await dev.react(e); }
      await dev.react(event);
      r = { asks: dev.out, id: this.add(dev, at.spec, [...at.history, event]) }; at.then.set(ek, r);
    }
    return r;
  }
}

export class World {
  /** devices: [{ name, tabs, offset? }] · signedOut: no account, only what the browser saves · stale: a broken server that accepts saves made from an old copy */
  constructor(code, { devices, slice, stale = false, signedOut = false }) {
    Object.assign(this, { sims: new Devices(code), slice, stale, signedOut, specs: devices });
    this.start = { d: devices.map((x) => this.sims.create({ ...x, slice })), wire: devices.map(() => []), live: devices.map((x) => x.tabs.map(() => [])), plan: devices.map((x) => x.tabs.map(() => [])), rows: [], version: 0, faults: 0 };
  }
  view(s, i) { return this.sims.all[s.d[i]].view; }

  // ---------- the server: supabase/schema.sql's planner_slices_versioned() ----------
  serve(s, q) {
    if (q.kind === 'read') return { data: s.rows.filter((r) => !q.body || q.body.includes(r.slice)), error: null };
    const landed = []; s.rows = [...s.rows]; s.live = s.live.map((d) => [...d]);   // one statement: every row of a batch at once
    for (const b of q.body) {
      const at = s.rows.findIndex((r) => r.slice === b.slice); if (at >= 0 && b.base_at !== s.rows[at].updated_at && !this.stale) continue;
      const row = { slice: b.slice, data: b.data, updated_at: new Date(T0 + ++s.version * 1000).toISOString() };
      if (at < 0) s.rows.push(row); else s.rows[at] = row;
      landed.push({ slice: row.slice, updated_at: row.updated_at });
      s.live.forEach((d, i) => d.forEach((l, j) => { if (this.view(s, i).tabs[j].listening) d[j] = [...l, { new: row }]; }));
    }
    return { data: landed, error: null };
  }

  // ---------- what can happen next ----------
  /** With `s.detours` set, only that many steps may leave the plain order (edits are always free to come at any moment). */
  next(s) {
    const out = this.all(s); if (s.detours == null || s.detours > 0) return out;
    const plain = this.plain(out); return out.filter((x) => x === plain || x[0] === 'edit');
  }
  plain(out) { return out.find(([w]) => !['lose', 'miss', 'edit'].includes(w)); }
  all(s) {
    const out = [];
    s.d.forEach((_, i) => {
      this.view(s, i).tabs.forEach((t, j) => {
        if (s.plan[i][j].length) out.push(['edit', i, j]);
        if (t.timers) out.push(['timer', i, j]);
        if (t.storage) out.push(['storage', i, j]);
        if (s.live[i][j].length) { out.push(['live', i, j]); if (s.faults) out.push(['miss', i, j]); }
      });
      s.wire[i].forEach((q, j) => { out.push([q.result ? 'answer' : 'arrive', i, j]); if (s.faults) out.push(['lose', i, j]); });
    });
    return out;
  }
  async step(s0, [what, i, j]) {
    const s = { ...s0 }, set = (k, v) => { s[k] = [...s[k]]; s[k][i] = v; }, cut = (l, n) => l.filter((_, x) => x !== n), swap = (l, n, v) => l.map((x, y) => (y === n ? v : x));
    if (s.detours > 0 && what !== 'edit' && what !== 'look' && what !== 'open') { const p = this.plain(this.all(s0)); if (p && String(p) !== String([what, i, j])) s.detours--; }
    let event = null; const tab = this.specs[i].tabs[j];
    if (what === 'arrive') { const q = s.wire[i][j]; set('wire', swap(s.wire[i], j, { ...q, result: this.serve(s, q) })); return s; }
    if (what === 'miss') { set('live', swap(s.live[i], j, s.live[i][j].slice(1))); s.faults--; return s; }
    if (what === 'live') { event = ['live', tab, s.live[i][j][0]]; set('live', swap(s.live[i], j, s.live[i][j].slice(1))); }
    else if (what === 'answer') { event = ['answer', j, s.wire[i][j].result]; set('wire', cut(s.wire[i], j)); }
    else if (what === 'lose') { event = ['answer', j, { data: null, error: { message: 'TypeError: Failed to fetch' } }]; set('wire', cut(s.wire[i], j)); s.faults--; }
    else if (what === 'edit') { event = ['edit', tab, s.plan[i][j][0]]; set('plan', swap(s.plan[i], j, s.plan[i][j].slice(1))); }
    else event = [what, tab];
    const r = await this.sims.after(s.d[i], event); set('d', r.id);
    if (r.asks.length) set('wire', [...s.wire[i], ...r.asks]);
    return s;
  }
  /** Do these to one tab, then let everything finish in a plain order. */
  async settle(s, ...first) {
    for (const f of first) s = await this.step(s, f);
    for (let n = 0; n < 500; n++) { const x = this.plain(this.all(s)); if (!x) return s; s = await this.step(s, x); }
    throw new Error('never settles');
  }
  async edit(s, i, j, op) { return this.step({ ...s, plan: s.plan.map((d, a) => d.map((p, b) => (a === i && b === j ? [op] : p))) }, ['edit', i, j]); }
  say(s, [what, i, j], after) {
    const tab = this.specs[i].tabs[j], q = s.wire[i][j], req = q && `${q.tab}'s ${q.kind === 'read' ? 'request for the account’s copy' : 'save'}`;
    if (what === 'edit') { const G = this.view(after, i), w = G.ghost.edits.at(-1)?.own; return `Val ${{ delete: 'deletes the shared line', add: `adds a new line "${w}"`, append: `adds "${w}" to the shared line`, replace: `rewrites the shared line as "${w}"` }[G.did]} on ${tab}`; }
    if (what === 'arrive') return `${req} reaches the server${q.kind === 'read' ? '' : after.wire[i][j].result.data.length ? ' and is stored' : ' and is refused (someone saved first)'}`;
    if (what === 'lose') return `${req} is lost on the ${q.result ? 'way back (the server has already handled it)' : 'way there'}`;
    return { timer: `${tab}: a timer goes off`, storage: `${tab} hears that another tab saved`, live: `${tab} hears that the account changed`, miss: `${tab} misses a live update`, answer: `${req}: the answer comes back`, look: `${tab} is opened again` }[what];
  }

  // ---------- the promise ----------
  /** Everything has arrived: is the promise kept? Returns the broken rule, or null. */
  judge(s, same) {
    const k = this.slice, views = s.d.map((_, i) => this.view(s, i)), row = this.signedOut ? views[0].saved : s.rows.find((r) => r.slice === k)?.data, where = this.signedOut ? 'saved' : 'account', tabs = views.flatMap((v) => v.tabs);
    const edits = views.flatMap((v) => v.ghost.edits), removed = views.flatMap((v) => v.ghost.removed), has = new Set(listOf(k, row).flatMap((x) => wordsIn(textOf(k, x))));
    const show = (v) => K(listOf(k, v).filter((x) => x.id !== 'p0').map((x) => textOf(k, x))), all = `${where}: ${show(row)}; ${tabs.map((t) => `${t.name}: ${show(t.data)}`).join('; ')}`;
    for (const { own } of edits) if (!has.has(own) && !removed.some((r) => r.word === own)) return { rule: 'NothingLost', why: `"${own}" was written and never deleted, but it's gone. ${all}` };
    // a line taken away may only come back if the same line was being written somewhere else, unseen: then merge.js keeps both on purpose
    for (const r of removed) if (has.has(r.word) && !edits.some((e) => e.line === r.line && !r.saw.includes(e.own))) return { rule: 'StaysDeleted', why: `"${r.word}" was deleted or rewritten, and came back. ${all}` };
    for (const t of tabs) {
      if (!same(t.data, row)) return { rule: 'AllAgree', why: `${t.name} and what is ${this.signedOut ? 'saved' : 'in the account'} differ for good. ${all}` };
      if (!this.signedOut && (t.pending || t.status !== 'synced')) return { rule: 'AllAgree', why: `${t.name} still says "${t.status}" with ${t.pending} unsent` };
    }
    return null;
  }
}
