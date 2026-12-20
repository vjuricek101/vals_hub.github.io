// PROTOTYPE — the hub: a cute hello (echoed in the window fog) + a tiny glance at today.
// Each glance card is a link into its page. Short and cute, not an introduction.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAY = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function clock(min) { const h = Math.floor(min / 60) % 24, m = min % 60, ap = h < 12 ? 'am' : 'pm', hh = h % 12 || 12; return m ? `${hh}:${String(m).padStart(2, '0')} ${ap}` : `${hh} ${ap}`; }
function countdown(ms) {
  if (ms <= 0) return 'due now';
  const m = Math.round(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (m < 60) return `in ${m} min`;
  if (h < 48) return d ? `in ${d}d ${h % 24}h` : `in ${h}h ${m % 60}m`;
  return `in ${d} days`;
}
function greetingFor(now) {
  const h = now.getHours();
  if (h < 5) return 'still up? ☾';
  if (h < 12) return 'good morning ☀︎';
  if (h < 17) return 'good afternoon';
  if (h < 22) return 'good evening ✦';
  return 'cozy night ☾';
}

export default {
  id: 'hub', subs: [], label: 'Hub', subLabels: {},
  mount(el, ctx) {
    const { store } = ctx;
    el.innerHTML = `
      <div class="hub">
        <div class="hub-hello-wrap">
          <h1 class="hub-hello" data-heading tabindex="-1">heyy val <span class="hub-spark" aria-hidden="true">✧</span></h1>
          <p class="hub-date"></p>
          <p class="sample-tag">sample data ✧</p>
        </div>
        <ul class="hub-glance" aria-label="today at a glance"></ul>
      </div>`;
    const dateEl = el.querySelector('.hub-date'), list = el.querySelector('.hub-glance');

    function render() {
      const now = store.now ? store.now() : new Date(), s = store.state;
      dateEl.textContent = `${DAY[now.getDay()]} · ${MON[now.getMonth()]} ${now.getDate()} · ${greetingFor(now)}`;
      // next hard deadline
      const next = [...s.deadlines].filter((d) => new Date(d.due) > now).sort((a, b) => new Date(a.due) - new Date(b.due))[0];
      const due = next && new Date(next.due);
      const dueStr = due ? `${DAY[due.getDay()].slice(0, 3)} ${MON[due.getMonth()]} ${due.getDate()} · ${clock(due.getHours() * 60 + due.getMinutes())}` : '';
      // sticky notes
      const open = s.tasks.filter((t) => !t.done);
      // current / next schedule block
      const mins = now.getHours() * 60 + now.getMinutes();
      const blocks = [...s.schedule].sort((a, b) => a.start - b.start);
      const curB = blocks.find((b) => mins >= b.start && mins < b.end);
      const nextB = blocks.find((b) => b.start > mins);
      const blk = curB || nextB;
      const html = `
        <li><a class="glance glance--deadline" href="#planner/calendar">
          <span class="glance-k">next deadline</span>
          <strong class="glance-t">${next ? esc(next.title) : 'nothing due ✧'}</strong>
          <span class="glance-v">${next ? `<b>${countdown(due - now)}</b> · ${dueStr}` : 'enjoy it'}</span></a></li>
        <li><a class="glance glance--notes" href="#planner/today">
          <span class="glance-k">sticky notes</span>
          <strong class="glance-t">${open.length ? `${open.length} open` : 'all clear ✓'}</strong>
          <span class="glance-v">${open.slice(0, 2).map((t) => `<span class="chip chip--${esc(t.color)}">${esc(t.text)}</span>`).join('') || 'nothing on the board'}</span></a></li>
        <li><a class="glance glance--now" href="#planner/schedule">
          <span class="glance-k">${curB ? 'right now' : nextB ? 'up next' : 'today'}</span>
          <strong class="glance-t">${blk ? esc(blk.label) : 'nothing left — rest ☾'}</strong>
          <span class="glance-v">${blk ? `${clock(blk.start)} – ${clock(blk.end)}` : 'see tomorrow'}</span></a></li>`;
      if (html === lastHtml) return;            // nothing changed: leave the DOM (and keyboard focus) alone
      lastHtml = html;
      const had = list.contains(document.activeElement) ? document.activeElement.closest('a')?.getAttribute('href') : null;
      list.innerHTML = html;
      if (had) list.querySelector(`a[href="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
    }
    let lastHtml = '';
    render();
    const offs = [store.on('tasks', render), store.on('change', ({ evt }) => { if (evt !== 'nav' && evt !== 'tasks') render(); })];
    const timer = setInterval(render, 30000);
    return {
      update() { render(); },
      unmount() { offs.forEach((f) => f()); clearInterval(timer); el.innerHTML = ''; },
    };
  },
};
