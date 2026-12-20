// PROTOTYPE — the hub: a tiny glance at today, as three paper things on the desk (round 9 "scrapbook"):
// a ticket stub (next deadline), a sticky-note stack (open notes), a notebook page (right now). Each links into its page.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAY = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function clock(min) { const h = Math.floor(min / 60) % 24, m = min % 60, ap = h < 12 ? 'am' : 'pm', hh = h % 12 || 12; return m ? `${hh}:${String(m).padStart(2, '0')} ${ap}` : `${hh} ${ap}`; }
export function countdown(ms) {
  if (ms <= 0) return 'due now';
  const m = Math.round(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (m < 60) return `in ${m} min`;
  if (h < 48) return d ? `in ${d}d ${h % 24}h` : `in ${h}h ${m % 60}m`;
  return `in ${d} days`;
}

export default {
  id: 'hub', subs: [], label: 'Hub', subLabels: {},
  mount(el, ctx) {
    const { store } = ctx;
    el.innerHTML = `
      <div class="hub">
        <h1 class="sr-only" data-heading tabindex="-1">val's hub</h1>
        <ul class="hub-glance" aria-label="today at a glance"></ul>
      </div>`;
    const list = el.querySelector('.hub-glance');

    function render() {
      const now = store.now ? store.now() : new Date(), s = store.state;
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
      const cd = next ? countdown(due - now) : '', [cdA, ...cdB] = cd.split(' ');
      const [lt, ...lr] = blk ? String(blk.label).split(' · ') : [];
      const html = `
        <li class="g-ticket"><a class="glance glance--deadline" href="#planner/calendar">
          <span class="glance-main">
            <span class="glance-k">next deadline</span>
            <strong class="glance-t">${next ? esc(next.title) : 'nothing due'}</strong>
            ${next ? `<span class="glance-v">${dueStr}</span>` : ''}
          </span>
          ${next ? `<span class="glance-stub">${cdB.length ? `${esc(cdA)}<b>${esc(cdB.join(' '))}</b>` : `<b>${esc(cd)}</b>`}</span>` : ''}</a></li>
        <li class="g-stack"><a class="glance glance--notes" href="#planner/today">
          <span class="glance-k">sticky notes${open.length ? ` · ${open.length}` : ''}</span>
          ${open.length ? open.slice(0, 2).map((t) => `<span class="glance-todo">${esc(t.text)}</span>`).join('') + (open.length > 2 ? `<span class="glance-more">+ ${open.length - 2} more</span>` : '') : '<span class="glance-h">none open</span>'}</a></li>
        <li class="g-page"><a class="glance glance--now" href="#planner/schedule">
          <span class="glance-k">${curB ? 'right now' : nextB ? 'up next' : 'today'}</span>
          <strong class="glance-t">${blk ? esc(lt) : 'nothing left'}</strong>
          ${lr.length ? `<span class="glance-h">${esc(lr.join(' · '))}</span>` : ''}
          ${blk ? `<span class="glance-v">${clock(blk.start)} – ${clock(blk.end)}</span>` : ''}</a></li>`;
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
