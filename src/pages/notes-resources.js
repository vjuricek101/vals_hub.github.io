// Notes desk → resources: a notepad to dump links into, shown as tidy link cards grouped under your own headings.
// The text is a planner slice (store.state.links): saved in this browser, synced to Val's account when signed in,
// never part of the site's code. Formatting rules live in links-format.js.
import { store } from '../store.js';
import { parseLinks } from './links-format.js';

const TONES = ['lavender', 'sky', 'mint', 'peach', 'rose'];
const SAVE_DELAY = 400;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

const PLACEHOLDER = `Paste links here, one per line. For example:

# CS 217
lecture slides https://…
the week 3 ones are best

EE 180:
www.github.com/…`;

let mode = null;   // 'view' | 'edit': kept for the session, like the open folder

function itemHTML(it) {
  if (it.type === 'note') return `<li class="nt-res__aside">${esc(it.text)}</li>`;
  const meta = [it.host, it.kind].filter(Boolean).map(esc).join(' · ');
  return `<li class="nt-res__item">
    <a class="nt-res__link" href="${esc(it.href)}" target="_blank" rel="noopener noreferrer">
      <span class="nt-res__badge" aria-hidden="true">${esc((it.host.split('.').at(-2) || it.host).charAt(0).toUpperCase())}</span>
      <span class="nt-res__text"><span class="nt-res__title">${esc(it.title)}</span><span class="nt-res__meta">${meta}</span></span>
      <span class="nt-res__go" aria-hidden="true">↗</span>
      <span class="nt-sr">(opens in a new tab)</span>
    </a>${it.note ? `<p class="nt-res__note">${esc(it.note)}</p>` : ''}
  </li>`;
}

function viewHTML(parsed) {
  if (!parsed.groups.length) return `
    <div class="nt-res__empty">
      <p class="nt-res__empty-title">Nothing here yet.</p>
      <p>Paste links into the notepad, one per line. A line like <code>CS 217:</code> or <code># papers</code> starts a group.</p>
      <button type="button" class="nt-linkbtn" data-res="edit">open the notepad →</button>
    </div>`;
  let n = 0;
  return `<div class="nt-res__groups">${parsed.groups.map((g) => {
    const tone = g.course?.tint || (g.title ? TONES[n++ % TONES.length] : 'plain');   // links above any heading: a plain band
    const links = g.items.filter((i) => i.type === 'link').length;
    return `<section class="nt-res__group" data-tone="${tone}" aria-label="${esc(g.title || 'unsorted')}">
      <header class="nt-res__band">
        <h3 class="nt-res__gtitle">${esc(g.title || 'unsorted')}</h3>
        ${links ? `<span class="nt-res__gcount">${plural(links, 'link')}</span>` : ''}
      </header>
      <ul class="nt-res__list">${g.items.map(itemHTML).join('')}</ul>
    </section>`;
  }).join('')}</div>`;
}

function bodyHTML(text) {
  if (mode === 'edit') return `
    <label class="nt-sr" for="nt-res-pad">Resources notepad: links and notes, one per line</label>
    <textarea id="nt-res-pad" class="nt-res__pad" spellcheck="false" autocomplete="off" placeholder="${esc(PLACEHOLDER)}">${esc(text)}</textarea>
    <p class="nt-res__hint"><b>tips</b> a line starting with <code>#</code> or ending in <code>:</code> is a heading · words next to a link become its title · a line right under a link is its note · <kbd>esc</kbd> shows the tidy view</p>`;
  return viewHTML(parseLinks(text, store.state.courses));
}

export function resourcesHTML() {
  const text = store.state.links.text;
  if (!mode) mode = text.trim() ? 'view' : 'edit';
  const { count } = parseLinks(text, store.state.courses);
  return `
  <section class="nt-view nt-res" aria-labelledby="nt-h-res">
    <header class="nt-head nt-head--row">
      <h2 id="nt-h-res" class="nt-head__title">resources</h2>
      <span class="nt-res__count" data-res-count>${plural(count, 'link')}</span>
    </header>
    <article class="nt-sheet nt-res__paper">
      <header class="nt-res__bar">
        <p class="nt-sheet__kicker">useful resources</p>
        <div class="nt-pager" role="group" aria-label="Resources: tidy view or notepad">
          <button type="button" class="nt-pager__btn" data-res="view" aria-pressed="${mode === 'view'}">tidy view</button>
          <button type="button" class="nt-pager__btn" data-res="edit" aria-pressed="${mode === 'edit'}">notepad</button>
        </div>
      </header>
      <div class="nt-res__body" data-mode="${mode}">${bodyHTML(text)}</div>
      <footer class="nt-paper__foot">Saved on this device. Signed in from the planner, it syncs to your account too.</footer>
    </article>
  </section>`;
}

/** Wire the resources view in `stage`. Returns a cleanup function. */
export function wireResources(stage, { say = () => {} } = {}) {
  const root = stage.querySelector('.nt-res');
  if (!root) return () => {};
  const body = root.querySelector('.nt-res__body');
  const count = root.querySelector('[data-res-count]');
  let timer = 0;

  const pad = () => body.querySelector('.nt-res__pad');
  const flush = () => { if (!timer) return; clearTimeout(timer); timer = 0; const p = pad(); if (p) store.actions.setLinks(p.value); };
  const grow = (p) => { if (CSS.supports?.('field-sizing', 'content')) return; p.style.height = 'auto'; p.style.height = `${p.scrollHeight + 2}px`; };
  const recount = () => { count.textContent = plural(parseLinks(store.state.links.text, store.state.courses).count, 'link'); };

  function show(next, { focus = true } = {}) {
    flush();
    mode = next;
    body.dataset.mode = mode;
    body.innerHTML = bodyHTML(store.state.links.text);
    recount();
    root.querySelectorAll('.nt-res__bar [data-res]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.res === mode)));
    const p = pad();
    if (p) { grow(p); if (focus) { p.focus({ preventScroll: true }); p.setSelectionRange(p.value.length, p.value.length); } }
    else if (focus) root.querySelector('.nt-res__bar [data-res="view"]')?.focus({ preventScroll: true });
    say(mode === 'edit' ? 'notepad' : `tidy view, ${count.textContent}`);
  }

  const onClick = (e) => {
    const b = e.target.closest('button[data-res]');
    if (!b || !root.contains(b)) return;
    if (b.dataset.res !== mode) show(b.dataset.res);
  };
  const onInput = (e) => {
    if (!e.target.matches('.nt-res__pad')) return;
    grow(e.target);
    clearTimeout(timer);
    timer = setTimeout(() => { timer = 0; store.actions.setLinks(e.target.value); }, SAVE_DELAY);
  };
  const onKey = (e) => {
    if (!e.target.matches('.nt-res__pad')) return;
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); e.stopPropagation(); show('view'); }
  };
  // a change from another device (sync) or an import: redraw, unless it would yank text out from under the cursor
  const offLinks = store.on('links', () => {
    recount();
    const p = pad();
    if (!p) { body.innerHTML = bodyHTML(store.state.links.text); return; }
    if (document.activeElement !== p && !timer && p.value !== store.state.links.text) { p.value = store.state.links.text; grow(p); }
  });

  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('keydown', onKey);
  const p = pad(); if (p) grow(p);
  addEventListener('pagehide', flush);
  return () => {
    flush();
    offLinks();
    removeEventListener('pagehide', flush);
    root.removeEventListener('click', onClick);
    root.removeEventListener('input', onInput);
    root.removeEventListener('keydown', onKey);
  };
}
