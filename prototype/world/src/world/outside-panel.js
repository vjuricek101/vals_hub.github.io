// PROTOTYPE — the ice-meaning picker (what the skater's drawing means; ice.setMode). Round 4: #outside routes to
// the pond, so this now lives tucked inside the pond's "little settings" popover. Owned by the world desk.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** ctx = { ice, iceModes, iceReady, getIceModes, onPick? } */
export function mountIcePicker(el, ctx = {}) {
  el.innerHTML = `<div class="outside-modes" role="radiogroup" aria-label="what the drawing means"></div><p class="outside-meaning" aria-live="polite"></p>`;
  const meaning = el.querySelector('.outside-meaning'), modesEl = el.querySelector('.outside-modes');
  let ice = ctx.ice, modes = ctx.iceModes || [];
  function render() {
    const cur = modes.find((m) => m.id === ice?.mode) || modes[0];
    meaning.innerHTML = cur ? `<strong>${esc(cur.name)}</strong> — ${esc(cur.meaning)}` : 'warming up the ice…';
    modesEl.innerHTML = modes.length > 1 ? modes.map((m) => `<button type="button" role="radio" class="mode-chip" data-mode="${esc(m.id)}" aria-checked="${m.id === cur?.id}" tabindex="${m.id === cur?.id ? 0 : -1}">${esc(m.name)}</button>`).join('') : '';
  }
  const select = (id) => {
    if (!id || !ice?.setMode) return;
    if (ice.mode !== id) { ice.setMode(id); ctx.onPick?.(id); }
    render();
    modesEl.querySelector(`[data-mode="${CSS.escape(id)}"]`)?.focus();
  };
  modesEl.addEventListener('click', (e) => { select(e.target.closest('[data-mode]')?.dataset.mode); });
  // radiogroup pattern: one tab stop (roving tabindex); arrows / Home / End move AND select
  modesEl.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
    const bs = [...modesEl.querySelectorAll('[data-mode]')], i = bs.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault();
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : (i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + bs.length) % bs.length;
    select(bs[j].dataset.mode);
  });
  render();
  let alive = true;
  ctx.iceReady?.then((i) => { if (!alive) return; ice = i; modes = ctx.getIceModes?.() || modes; render(); });
  const timer = setInterval(() => { if (alive && ice && !el.contains(document.activeElement)) render(); }, 4000);   // reflect auto mode changes (first-visit greeting → day clock)
  return { update: render, unmount() { alive = false; clearInterval(timer); el.innerHTML = ''; } };
}
