// The "all to-dos" list (round 47): every to-do once, split into school and life, then the checked-off ones and the ones in
// the drawers. Same order as "plan all": late or due within a day first, then priority, then soonest due. 
// `keep`: ids just checked off that stay where they are for now. Pure, no page code.
const DAY = 864e5;
export const dueOf = (t) => { const at = t.dueAt ? +new Date(t.dueAt) : NaN; return Number.isNaN(at) ? Infinity : at; };

export function allTodos({ tasks, archive }, { rank, now, keep = new Set() }) {
  const first = (t) => (dueOf(t) - now <= DAY ? -1 : rank(t));
  const by = (a, b) => first(a) - first(b) || (dueOf(a) === dueOf(b) ? 0 : dueOf(a) - dueOf(b));
  const shut = (t) => t.done && !keep.has(t.id), open = tasks.filter((t) => !shut(t)), life = (t) => t.board === 'life';
  return { school: open.filter((t) => !life(t)).sort(by), life: open.filter(life).sort(by), done: tasks.filter(shut).reverse(), away: [...archive] };
}
