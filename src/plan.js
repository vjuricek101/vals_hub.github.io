// What counts as planned (round 43). A to-do planned on an earlier day and not done is waiting again: it comes back to the
// schedule's tray, and moving it to today leaves the old block where it was, so a past day keeps its plan. Pure, no page code.
import { occursOn } from './occurs.js';
const of = (b, { taskId, deadlineId }) => (taskId ? b.taskId === taskId : !!deadlineId && b.deadlineId === deadlineId);
const ahead = (b, today) => (b.repeat === 'weekly' ? !(b.until && b.until < today) : (b.day || today) >= today);

/** Is it on the plan today or later? (A deadline's block checked off by itself doesn't count.) */
export const plannedAhead = (blocks, item, today) => blocks.some((b) => of(b, item) && ahead(b, today) && !(item.deadlineId && b.done));
/** Was it on an earlier day's plan? */
export const wasPlanned = (blocks, item, today) => blocks.some((b) => of(b, item) && !ahead(b, today));
/** A deadline's study block from an earlier day that wasn't done then or made up on a later one. */
const open = (blocks, b) => !b.done && !blocks.some((x) => x.deadlineId === b.deadlineId && x.done && x.day > b.day);
export const leftOpen = (blocks, deadlineId, today) => blocks.some((b) => b.deadlineId === deadlineId && !ahead(b, today) && open(blocks, b));
/** The day a block happens next (its own day, unless it's weekly). */
function nextOn(b, today) {
  if (b.repeat !== 'weekly') return b.day || today;
  for (let i = 0, d = new Date(`${today}T00:00:00Z`); i < 60; i++, d.setUTCDate(d.getUTCDate() + 1)) { const day = d.toISOString().slice(0, 10); if (occursOn(b, day)) return day; }
  return b.day || today;
}
/** The block a post-it's time comes from: the next one, else the latest past one. */
export function blockToShow(blocks, taskId, today) {
  const mine = blocks.filter((b) => b.taskId === taskId).map((b) => [nextOn(b, today), b]).sort(([d, a], [e, b]) => (d < e ? -1 : d > e ? 1 : a.start - b.start)).map(([, b]) => b);
  return mine.find((b) => ahead(b, today)) || mine.at(-1) || null;
}
/** The to-dos planned on a past day that weren't done and aren't planned again. */
export function missedOn(day, { blocks, tasks, deadlines, today }) {
  if (day >= today) return [];
  return blocks.filter((b) => b.day === day && b.kind === 'task' && b.repeat !== 'weekly' && !b.done && !plannedAhead(blocks, b, today)
    && (b.taskId ? tasks.some((t) => t.id === b.taskId && !t.done) : open(blocks, b) && deadlines.some((d) => d.id === b.deadlineId && !d.done)));
}
