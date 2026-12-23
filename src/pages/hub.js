// The hub: a tiny glance at today. Round 10: only the next deadline, set as type on the scene
// (bottom-left, under the name): a label, the countdown, the title and when it's due. It links to the calendar.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function clock(min) { const h = Math.floor(min / 60) % 24, m = min % 60, ap = h < 12 ? 'am' : 'pm', hh = h % 12 || 12; return m ? `${hh}:${String(m).padStart(2, '0')} ${ap}` : `${hh} ${ap}`; }
// countdown as [number, unit] pairs: 1d 1h · 5h 20m · 45 min · 3 days · or a single word
export function countdownParts(ms) {
  if (ms <= 0) return { word: 'due now', said: 'due now' };
  if (ms < 60000) { const sec = Math.ceil(ms / 1000); return { parts: [[sec, 's']], said: `in ${sec} seconds` }; }
  const m = Math.ceil(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (m < 60) return { parts: [[m, 'min']], said: `in ${m} minutes` };
  if (h < 48) return d ? { parts: [[d, 'd'], [h % 24, 'h']], said: `in ${d} day ${h % 24} hours` } : { parts: [[h, 'h'], [m % 60, 'm']], said: `in ${h} hours ${m % 60} minutes` };
  return { parts: [[d, 'days']], said: `in ${d} days` };
}
export function countdown(ms) { const c = countdownParts(ms); return c.word || `in ${c.parts.map(([n, u]) => `${n}${u.length > 1 ? ' ' + u : u}`).join(' ')}`; }

export default {
  id: 'hub', subs: [], label: 'Hub', subLabels: {},
  mount(el, ctx) {
    const { store } = ctx;
    el.innerHTML = `
      <div class="hub">
        <h1 class="sr-only" data-heading tabindex="-1">val's hub</h1>
        <div class="hub-due"></div>
      </div>`;
    const host = el.querySelector('.hub-due');

    const OVERDUE_MS = 60 * 60000;   // a deadline that just passed stays on the hub for an hour, then the next one shows
    const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    function whenText(due, now) {
      const t = clock(due.getHours() * 60 + due.getMinutes()), eod = due.getHours() === 23 && due.getMinutes() === 59;
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      const at = eod ? 'end of day' : t;
      if (sameDay(due, now)) return `today · ${at}`;
      if (sameDay(due, tomorrow)) return `tomorrow · ${at}`;
      return `${DAY[due.getDay()]}, ${MON[due.getMonth()]} ${due.getDate()} · ${at}`;
    }
    let wakeIn = 60000;   // ms until the shown text next changes
    function render() {
      const now = store.now ? store.now() : new Date(), s = store.state;
      const all = s.deadlines.filter((d) => !d.done).map((d) => ({ d, at: new Date(d.due) })).sort((a, b) => a.at - b.at);   // round 31: crossed-off ones are done
      const late = all.filter(({ at }) => at <= now && now - at < OVERDUE_MS).pop();
      const next = all.find(({ at }) => at > now);
      const pick = late || next;
      // next change: the countdown's number ticks (on the second in the last minute, else on the minute), the
      // "N min ago" ticks (it rounds, so at :30 past each minute), the late window ends, or the next deadline arrives
      const toNext = next ? next.at - now : Infinity;
      const tick = (ms, step) => (ms % step) || step;
      if (late) { const e = now - late.at; wakeIn = Math.min(tick(30000 - e % 60000 + 60000, 60000), OVERDUE_MS - e, toNext); }
      else wakeIn = toNext === Infinity ? 60000 : toNext <= 61000 ? tick(toNext, 1000) : tick(toNext, 60000);
      let html;
      if (!all.length && s.deadlines.length) {   // every one crossed off
        html = `<a class="due due--none" href="#planner/calendar"><span class="due-k">next deadline</span><span class="due-cd due-cd--word"><b>all done</b></span></a>`;
      } else if (!all.length) {
        html = `<a class="due due--empty" href="#planner/calendar"><span class="due-k">next deadline</span><span class="due-cd due-cd--word"><b>none yet</b></span></a>`;
      } else if (!pick) {
        html = `<a class="due due--none" href="#planner/calendar"><span class="due-k">next deadline</span><span class="due-cd due-cd--word"><b>none</b></span><span class="due-v">nothing due, enjoy it</span></a>`;
      } else {
        const { d, at: due } = pick, isLate = pick === late;
        const when = whenText(due, now);
        const ago = Math.max(1, Math.round((now - due) / 60000));
        const c = isLate ? { word: `${ago} min ago`, said: `due ${ago} minutes ago` } : countdownParts(due - now);
        const soon = !isLate && due - now < 3600000;
        const cd = c.word ? `<b>${esc(c.word)}</b>` : c.parts.map(([n, u]) => `<b>${n}</b><i>${u}</i>`).join('');
        html = `<a class="due${isLate ? ' due--late' : soon ? ' due--soon' : ''}" href="#planner/calendar" aria-label="${isLate ? 'Just passed' : 'Next deadline'}: ${esc(d.title)}, ${esc(when)}, ${esc(c.said)}. Open the calendar.">
          <span class="due-k" aria-hidden="true">${isLate ? 'just passed' : 'next deadline'}</span>
          <span class="due-cd${c.word ? ' due-cd--word' : ''}" aria-hidden="true">${cd}</span>
          <span class="due-t" aria-hidden="true">${esc(d.title)}</span>
          <span class="due-v" aria-hidden="true">${esc(when)}</span></a>
          <button class="due-done" type="button" data-id="${esc(d.id)}" aria-label="Cross off ${esc(d.title)}" title="Done"><span aria-hidden="true">✓</span></button>`;
      }
      // round 31: what was just crossed off, with undo, for a few seconds
      if (crossed) html += `<p class="due-was" role="status"><span aria-hidden="true">✓ </span><s>${esc(crossed.title)}</s> crossed off <button class="due-undo" type="button" aria-label="Undo: put ${esc(crossed.title)} back">undo</button></p>`;
      html = `<div class="due-box">${html}</div>`;
      if (html === lastHtml) return;            // nothing changed: leave the DOM (and keyboard focus) alone
      lastHtml = html;
      const had = host.contains(document.activeElement) ? document.activeElement.className : null;
      host.innerHTML = html;
      if (had) (host.querySelector(`.${had.split(' ')[0]}`) || host.querySelector('.due-undo') || host.querySelector('a'))?.focus({ preventScroll: true });
    }
    let lastHtml = '';
    // round 31: cross the shown deadline off from the room; undo for 8 seconds
    let crossed = null, crossT = 0;
    host.addEventListener('click', (e) => {
      const done = e.target.closest('.due-done'), undo = e.target.closest('.due-undo');
      if (done) {
        const d = store.actions.setDeadlineDone(done.dataset.id, true); if (!d) return;
        clearTimeout(crossT); crossed = { id: d.id, title: d.title };
        crossT = setTimeout(() => { crossed = null; render(); }, 8000);
        render();
      } else if (undo && crossed) {
        clearTimeout(crossT); const id = crossed.id; crossed = null;
        store.actions.setDeadlineDone(id, false);   // emits 'deadlines' → render
        render(); host.querySelector('.due-done')?.focus({ preventScroll: true });
      }
    });
    // live countdown: wake when the shown text changes (wakeIn, set by render), at least once a minute, never while hidden
    let timer = 0;
    function schedule() {
      clearTimeout(timer); timer = 0;
      if (document.hidden) return;
      timer = setTimeout(() => { render(); schedule(); }, Math.min(Math.max(wakeIn, 0) + 30, 60000));
    }
    const onVis = () => { if (!document.hidden) render(); schedule(); };
    document.addEventListener('visibilitychange', onVis);
    render(); schedule();
    const offs = [store.on('change', ({ evt }) => { if (evt === 'deadlines') { render(); schedule(); } })];
    return {
      update() { render(); },
      unmount() { offs.forEach((f) => f()); clearTimeout(timer); clearTimeout(crossT); document.removeEventListener('visibilitychange', onVis); el.innerHTML = ''; },
    };
  },
};
