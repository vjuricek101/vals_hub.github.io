// PROTOTYPE — the hub: a tiny glance at today. Round 10: only the next deadline, set as type on the scene
// (bottom-left, under the name): a label, the countdown, the title and when it's due. It links to the calendar.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function clock(min) { const h = Math.floor(min / 60) % 24, m = min % 60, ap = h < 12 ? 'am' : 'pm', hh = h % 12 || 12; return m ? `${hh}:${String(m).padStart(2, '0')} ${ap}` : `${hh} ${ap}`; }
// countdown as [number, unit] pairs: 1d 1h · 5h 20m · 45 min · 3 days · or a single word
export function countdownParts(ms) {
  if (ms <= 0) return { word: 'due now', said: 'due now' };
  const m = Math.round(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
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

    function render() {
      const now = store.now ? store.now() : new Date(), s = store.state;
      const next = [...s.deadlines].filter((d) => new Date(d.due) > now).sort((a, b) => new Date(a.due) - new Date(b.due))[0];
      let html;
      if (!next) {
        html = `<a class="due" href="#planner/calendar"><span class="due-k">next deadline</span><span class="due-cd due-cd--word"><b>none</b></span><span class="due-v">nothing due, enjoy it</span></a>`;
      } else {
        const due = new Date(next.due), c = countdownParts(due - now);
        const when = `${DAY[due.getDay()]}, ${MON[due.getMonth()]} ${due.getDate()} · ${clock(due.getHours() * 60 + due.getMinutes())}`;
        const cd = c.word ? `<b>${esc(c.word)}</b>` : c.parts.map(([n, u]) => `<b>${n}</b><i>${u}</i>`).join('');
        html = `<a class="due" href="#planner/calendar" aria-label="Next deadline: ${esc(next.title)}, ${esc(when)}, ${esc(c.said)}. Open the calendar.">
          <span class="due-k" aria-hidden="true">next deadline</span>
          <span class="due-cd${c.word ? ' due-cd--word' : ''}" aria-hidden="true">${cd}</span>
          <span class="due-t" aria-hidden="true">${esc(next.title)}</span>
          <span class="due-v" aria-hidden="true">${esc(when)}</span></a>`;
      }
      if (html === lastHtml) return;            // nothing changed: leave the DOM (and keyboard focus) alone
      lastHtml = html;
      const had = host.contains(document.activeElement);
      host.innerHTML = html;
      if (had) host.querySelector('a')?.focus({ preventScroll: true });
    }
    let lastHtml = '';
    render();
    const offs = [store.on('change', ({ evt }) => { if (evt !== 'nav' && evt !== 'tasks') render(); })];
    const timer = setInterval(render, 30000);
    return {
      update() { render(); },
      unmount() { offs.forEach((f) => f()); clearInterval(timer); el.innerHTML = ''; },
    };
  },
};
