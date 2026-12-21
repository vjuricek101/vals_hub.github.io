// Merging two copies of a planner slice when both changed since they last agreed (or a device signs in for the
// first time with its own edits). Items are matched by id: nothing either side added is lost. On the same id this
// device's version wins, except scratch notes, which keep whichever was edited last (they carry `updated`).
// Known trade-off (no deletion records): an item deleted on one side during a conflict comes back.
const byId = (mine = [], theirs = []) => {
  const seen = new Set(mine.map((x) => x.id));
  return [...mine, ...theirs.filter((x) => !seen.has(x.id))];
};
const byIdNewest = (mine = [], theirs = [], field = 'updated') => {
  const theirsById = new Map(theirs.map((x) => [x.id, x]));
  const out = mine.map((x) => { const t = theirsById.get(x.id); return t && (t[field] || 0) > (x[field] || 0) ? t : x; });
  const seen = new Set(mine.map((x) => x.id));
  return [...out, ...theirs.filter((x) => !seen.has(x.id))];
};

export function mergeSlice(k, mine, theirs) {
  if (k === 'pad') return { ...mine, lines: byId(mine?.lines, theirs?.lines) };
  if (k === 'scratch') return { ...mine, notes: byIdNewest(mine?.notes, theirs?.notes) };
  if (k === 'links') return { ...mine, items: byId(mine?.items, theirs?.items) };
  return byId(mine, theirs);
}
