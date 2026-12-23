// Which days a schedule block falls on. The store, the planner and calendar sync all use this one rule.
const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
/** Does block b happen on this 'YYYY-MM-DD' day? Weekly blocks run from `day` to `until` (if any), minus the `skip` days. */
export function occursOn(b, day) {
  const first = b.day || day;
  if (b.skip?.includes(day) || (b.until && day > b.until)) return false;
  return first === day || (b.repeat === 'weekly' && first < day && weekday(first) === weekday(day));
}
