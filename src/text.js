/** At most n characters, and never half an emoji: Postgres refuses to save one, which would stop the whole planner syncing. */
export const cut = (s, n) => s.slice(0, n).replace(/[\uD800-\uDBFF]$/, '');
