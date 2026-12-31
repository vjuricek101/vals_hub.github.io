// The rules about workouts (round 44): the six kinds, what a workout may hold, "last time", month totals, and what each
// patch of the quilt shows. Pure: no page, no store, no clock. Months are 'YYYY-MM', days 'YYYY-MM-DD'.
//   Workout = { id, day, kind, how: 'easy'|'medium'|'hard', lines: Line[], created: ms, shots?: id[] }   (shots = its screenshots, src/shots.js)
//   Line    = lift { name, lb, sets, reps } | cardio { name, min } | skate { min }   (cardio and skate have at most one)
import { cut } from './text.js';

/** `note` = the --note-* / --tint-* pair its fabric is cut from, `print` = the pattern on it (src/cloth.js). */
export const KINDS = [
  { id: 'skate', label: 'skate', word: 'skate', initial: 'S', note: 'sky', print: 'snowflakes' },
  { id: 'cardio', label: 'cardio', word: 'cardio', initial: 'Ca', note: 'butter', print: 'gingham' },
  { id: 'back', label: 'back/bi', word: 'back', initial: 'B', note: 'lilac', print: 'stripes' },
  { id: 'chest', label: 'chest/shoulder/tri', word: 'chest', initial: 'Ch', note: 'blush', print: 'flowers' },
  { id: 'glutes', label: 'glutes/hamstrings', word: 'glutes', initial: 'G', note: 'peach', print: 'dots' },
  { id: 'quads', label: 'quads', word: 'quads', initial: 'Q', note: 'sage', print: 'leaves' },
];
export const KIND = Object.fromEntries(KINDS.map((k) => [k.id, k]));
export const HOWS = ['easy', 'medium', 'hard'];
export const CARDIO = ['run', '12-3-30', 'stairmaster', 'HIIT bike', 'row'];

export const MAX_SHOTS = 12;
const MAX_LINES = 40, SEWN = 4;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad2 = (n) => String(n).padStart(2, '0');
const has = (map, k) => typeof k === 'string' && Object.hasOwn(map, k);
const isLift = (kind) => kind !== 'cardio' && kind !== 'skate';
const byWhen = (a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.created - b.created);

/** What a number box holds: '12,5' counts as 12.5, '135 lb' as 135, and anything that doesn't start with a number (or is below 0) as 0. */
export function readNum(text) {
  const n = parseFloat(String(text ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}
const whole = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(readNum(v))));

export function cleanLines(kind, lines) {
  const name = (l) => cut(typeof l.name === 'string' ? l.name.trim() : '', 60).trim();
  const list = (Array.isArray(lines) ? lines : []).filter((l) => l && typeof l === 'object');
  if (isLift(kind)) {
    return list.filter(name).slice(0, MAX_LINES)
      .map((l) => ({ name: name(l), lb: Math.min(2000, Math.round(readNum(l.lb) * 100) / 100), sets: whole(l.sets, 1, 99), reps: whole(l.reps, 1, 999) }));
  }
  const l = list[0], min = l ? whole(l.min, 0, 999) : 0;
  if (kind === 'skate') return min ? [{ min }] : [];
  return l && (name(l) || min) ? [{ name: name(l) || 'cardio', min }] : [];
}

const realDay = (day) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof day === 'string' ? day : ''); if (!m) return false;
  const d = new Date(+m[1], m[2] - 1, +m[3]); return d.getMonth() === m[2] - 1 && d.getDate() === +m[3];
};
/** The ids of a workout's screenshots. */
export const cleanShots = (list) => [...new Set((Array.isArray(list) ? list : []).filter((s) => typeof s === 'string' && /^[\w-]{1,40}$/.test(s)))].slice(0, MAX_SHOTS);
/** One workout from outside (a file, the server, the page), type-checked. null when it isn't usable. */
export function cleanWorkout(x) {
  if (!x || typeof x.id !== 'string' || !/^[\w-]{1,80}$/.test(x.id) || !has(KIND, x.kind) || !HOWS.includes(x.how) || !realDay(x.day)) return null;
  const shots = cleanShots(x.shots);
  return { id: x.id, day: x.day, kind: x.kind, how: x.how, lines: cleanLines(x.kind, x.lines), created: Number.isFinite(+x.created) ? +x.created : 0, ...(shots.length ? { shots } : {}) };
}

export const onDay = (workouts, day) => workouts.filter((w) => w.day === day).sort(byWhen);
const inMonth = (workouts, month) => workouts.filter((w) => w.day.startsWith(`${month}-`));
const newestFirst = (workouts, kind) => workouts.filter((w) => w.kind === kind && w.lines.length).sort((a, b) => byWhen(b, a));

/** The newest workout of the same kind, before this one, that has details. */
export function lastTime(workouts, w) {
  const at = { day: w.day, created: w.created ?? Infinity };
  return newestFirst(workouts, w.kind).find((x) => x.id !== w.id && byWhen(x, at) < 0) ?? null;
}
export const totals = (workouts, month) => { const all = inMonth(workouts, month); return Object.fromEntries(KINDS.map((k) => [k.id, all.filter((w) => w.kind === k.id).length])); };
export const daysWith = (workouts, month) => new Set(inMonth(workouts, month).map((w) => w.day)).size;

/** Lines with a name, one per name (capitals don't count), the first one met. */
const byName = (lines) => { const seen = new Map(); for (const l of lines) { const k = l.name.toLowerCase(); if (!seen.has(k)) seen.set(k, l); } return [...seen.values()]; };
export const liftNames = (workouts, kind) => byName(newestFirst(workouts, kind).flatMap((w) => w.lines)).map((l) => l.name);
export const lastLift = (workouts, kind, name) => newestFirst(workouts, kind).flatMap((w) => w.lines).find((l) => l.name.toLowerCase() === String(name).trim().toLowerCase()) ?? null;
/** Shortcuts under the cardio box: what was done before, then the usual ones, five in all. `min` null = never done. */
export const cardioKinds = (workouts) => byName([...newestFirst(workouts, 'cardio').flatMap((w) => w.lines), ...CARDIO.map((name) => ({ name, min: null }))]).slice(0, 5).map(({ name, min }) => ({ name, min }));

export function sayLine(kind, l) {
  if (isLift(kind)) return `${l.name} · ${l.lb ? `${l.lb} lb` : 'bodyweight'} · ${l.sets} × ${l.reps}`;
  return [l.name, l.min ? `${l.min} min` : ''].filter(Boolean).join(' · ');
}
/** 'Wed, Dec 9' */
export const sayDay = (day) => { const [y, m, d] = day.split('-').map(Number); return `${DAYS[new Date(y, m - 1, d).getDay()]}, ${MONTHS[m - 1]} ${d}`; };
export function shiftMonth(month, n) { const [y, m] = month.split('-').map(Number), d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; }

/** A month as a grid of patches, Sunday first. A cell's `key` holds everything its patch is drawn from: same key, same patch. */
export function quiltModel(workouts, month, today) {
  const [y, m] = month.split('-').map(Number), first = new Date(y, m - 1, 1).getDay(), count = new Date(y, m, 0).getDate(), rows = Math.ceil((first + count) / 7);
  const of = new Map(); for (const w of inMonth(workouts, month).sort(byWhen)) of.set(w.day, [...(of.get(w.day) || []), w]);
  const cells = Array.from({ length: rows * 7 }, (_, i) => {
    const n = i - first + 1; if (n < 1 || n > count) return { day: null, later: false, sewn: [], word: '', initials: '', say: '', key: 'outside' };
    const day = `${month}-${pad2(n)}`, ws = of.get(day) || [], sewn = ws.slice(0, SEWN).map(({ kind, how }) => ({ kind, how }));
    const words = ws.map((w) => (w.kind === 'cardio' && w.lines[0]?.name) || KIND[w.kind].word);
    return { day, later: day > today, sewn, word: words.slice(0, SEWN).join(' + '), initials: sewn.map((s) => KIND[s.kind].initial).join('+'),
      say: `${sayDay(day)}${day === today ? ', today' : ''}: ${ws.map((w) => `${KIND[w.kind].label}, ${w.how}`).join('; ') || 'nothing logged'}`,
      key: sewn.map((s) => `${s.kind}-${s.how}`).join('+') || 'linen' };
  });
  return { month, first, count, rows, cells };
}
/** Which patches to repaint to get from one month's grid to another. */
export function changedCells(before, after) {
  const all = !before || before.cells.length !== after.cells.length;
  return after.cells.flatMap((c, i) => (all || before.cells[i].key !== c.key ? [i] : []));
}
