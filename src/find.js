// Finding words in a note (round 39). Pure: the scratchpad turns these places into highlights.
/** Lowercase, with non-breaking spaces as spaces, and exactly as long as what came in, so places in one fit the other. */
export const fold = (s) => s.replace(/\u00a0/g, ' ').replace(/[^\u0000-\u007f]|[A-Z]/g, (c) => { const l = c.toLowerCase(); return l.length === c.length ? l : c; });

/** Every place `q` (folded) is in `text`: [[start, end], …], left to right, never overlapping. */
export function hits(text, q) {
  const out = [], t = fold(text);
  if (q) for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) out.push([i, i + q.length]);
  return out;
}

const LEAD = 24;   // characters kept before the word, so it's in view in a narrow list
/** The first line under the title with `q` on it, as [before, match, after], or null. */
export function snippet(lines, q) {
  for (const line of lines.slice(1)) {
    const [h] = hits(line, q); if (!h) continue;
    let from = 0;
    if (h[0] > LEAD) { const sp = line.indexOf(' ', h[0] - LEAD); from = sp >= 0 && sp < h[0] ? sp : h[0] - LEAD; }
    return [(from ? '…' : '') + line.slice(from, h[0]), line.slice(...h), line.slice(h[1])];
  }
  return null;
}
