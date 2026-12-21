// Notes desk → a class folder → "links": a blank page with a + to paste links into. Each one becomes a tidy card
// (title, site, kind, an optional note) that can be edited or removed. The links are a planner slice
// (store.state.links, filed by class): saved in this browser, synced to Val's account when signed in, never part of
// the site's code. Pasted text is read by src/links-format.js.
import { store } from '../store.js';
import { parseLinks, safeUrl, kindOf, titleFromUrl } from '../links-format.js';

const UNDO_MS = 7000;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const linksFor = (cid) => store.state.links.items.filter((l) => l.course === cid);
/** "3 links" / "add links": for the folder's file card and the shelf. */
export const linksLabel = (cid) => { const n = linksFor(cid).length; return n ? plural(n, 'link') : 'add links'; };
export const linksCount = (cid) => linksFor(cid).length;

const PLUS = '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M10 4v12M4 10h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const PEN = '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M4 16l1-4 8-8 3 3-8 8-4 1zM11.5 5.5l3 3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
const BIN = '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M5 6h10M8 6V4h4v2M6.5 6l.7 10h5.6l.7-10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function display(l) {
  const u = safeUrl(l.href);
  const host = u ? u.hostname.replace(/^www\./i, '') : l.href;
  return { host, kind: u ? kindOf(u) : '', title: l.title || (u ? titleFromUrl(u) : host) };
}

function itemHTML(l) {
  const d = display(l);
  return `<li class="nt-links__item" data-link="${esc(l.id)}">
    <a class="nt-links__link" href="${esc(l.href)}" target="_blank" rel="noopener noreferrer">
      <span class="nt-links__badge" aria-hidden="true">${esc((d.host.split('.').at(-2) || d.host).charAt(0).toUpperCase())}</span>
      <span class="nt-links__text">
        <span class="nt-links__title">${esc(d.title)}<span class="nt-sr"> (opens in a new tab)</span></span>
        <span class="nt-links__meta">${[d.host, d.kind].filter(Boolean).map(esc).join(' · ')}</span>
        ${l.note ? `<span class="nt-links__note">${esc(l.note)}</span>` : ''}
      </span>
    </a>
    <span class="nt-links__tools">
      <button type="button" class="nt-links__tool" data-links="edit" aria-label="Edit ${esc(d.title)}">${PEN}</button>
      <button type="button" class="nt-links__tool" data-links="remove" aria-label="Remove ${esc(d.title)}">${BIN}</button>
    </span>
  </li>`;
}

function editHTML(l) {
  const d = display(l);
  return `<li class="nt-links__item is-editing" data-link="${esc(l.id)}">
    <form class="nt-links__edit" data-links-form="edit" aria-label="Edit link">
      <label class="nt-links__field"><span>title</span><input name="title" value="${esc(l.title || d.title)}" maxlength="300" autocomplete="off"></label>
      <label class="nt-links__field"><span>note</span><input name="note" value="${esc(l.note)}" maxlength="1000" placeholder="optional" autocomplete="off"></label>
      <label class="nt-links__field"><span>link</span><input name="href" value="${esc(l.href)}" inputmode="url" autocomplete="off" spellcheck="false"></label>
      <p class="nt-links__err" role="alert" hidden></p>
      <div class="nt-links__row">
        <button type="submit" class="nt-links__btn nt-links__btn--go">save</button>
        <button type="button" class="nt-links__btn" data-links="cancel-edit">cancel</button>
      </div>
    </form>
  </li>`;
}

function listHTML(cid, editing) {
  const items = linksFor(cid);
  if (!items.length) return `
    <button type="button" class="nt-links__blank" data-links="open">
      <span class="nt-links__blank-plus" aria-hidden="true">+</span>
      <span class="nt-links__blank-title">add your first link</span>
      <span class="nt-links__blank-hint">paste one or a whole pile: they’re tidied up for you</span>
    </button>`;
  return `<ul class="nt-links__list" aria-label="Links">${items.map((l) => (l.id === editing ? editHTML(l) : itemHTML(l))).join('')}</ul>`;
}

/** The links page for class `c`. backHTML = the "← classes" button. */
export function linksDocHTML(c, backHTML = '') {
  return `
  <article class="nt-sheet nt-links" data-links-course="${c.id}" data-tone="${c.tint}" aria-labelledby="nt-links-title">
    <header class="nt-sheet__head">
      ${backHTML}
      <div>
        <p class="nt-sheet__kicker">${c.code} · links</p>
        <h3 id="nt-links-title" class="nt-sheet__title">useful links</h3>
      </div>
      <button type="button" class="nt-links__add" data-links="open" aria-expanded="false" aria-controls="nt-links-form">${PLUS} add links</button>
    </header>
    <form class="nt-links__form" id="nt-links-form" data-links-form="add" hidden>
      <label class="nt-sr" for="nt-links-paste">Paste links for ${c.code}</label>
      <textarea id="nt-links-paste" class="nt-links__paste" rows="3" spellcheck="false" autocomplete="off"
        placeholder="Paste a link, or several (one per line). Words next to a link become its title; a line under it, its note."></textarea>
      <p class="nt-links__err" role="alert" hidden></p>
      <div class="nt-links__row">
        <button type="submit" class="nt-links__btn nt-links__btn--go">add</button>
        <button type="button" class="nt-links__btn" data-links="close">cancel</button>
        <span class="nt-links__keys"><kbd>enter</kbd> adds · <kbd>shift</kbd> + <kbd>enter</kbd> new line</span>
      </div>
    </form>
    <div class="nt-links__body">${listHTML(c.id, null)}</div>
    <p class="nt-links__status" aria-live="polite"></p>
    <footer class="nt-paper__foot">Saved on this device. Signed in from the planner, it syncs to your account too.</footer>
  </article>`;
}

/** Wire the links page in `stage`. onCount() is called after every change (the folder's file card shows the count). */
export function wireLinksDoc(stage, { say = () => {}, onCount = () => {} } = {}) {
  const root = stage.querySelector('.nt-links');
  if (!root) return () => {};
  const cid = root.dataset.linksCourse;
  const body = root.querySelector('.nt-links__body');
  const form = root.querySelector('[data-links-form="add"]');
  const paste = form.querySelector('textarea');
  const addBtn = root.querySelector('.nt-links__add');
  const status = root.querySelector('.nt-links__status');
  let editing = null, undoTimer = 0;

  const draw = () => { body.innerHTML = listHTML(cid, editing); onCount(); };
  const err = (f, msg) => { const p = f.querySelector('.nt-links__err'); p.textContent = msg; p.hidden = !msg; };
  const grow = () => { if (CSS.supports?.('field-sizing', 'content')) return; paste.style.height = 'auto'; paste.style.height = `${Math.min(paste.scrollHeight + 2, 320)}px`; };

  function openForm() {
    form.hidden = false; addBtn.setAttribute('aria-expanded', 'true');
    paste.focus({ preventScroll: false });
  }
  function closeForm({ focus = true } = {}) {
    form.hidden = true; addBtn.setAttribute('aria-expanded', 'false'); paste.value = ''; err(form, ''); grow();
    if (focus) addBtn.focus({ preventScroll: true });
  }
  function submitAdd() {
    const found = parseLinks(paste.value, store.state.courses).groups.flatMap((g) => g.items).filter((i) => i.type === 'link');
    if (!found.length) { err(form, paste.value.trim() ? 'No link in that. Links start with http:// or www.' : 'Paste a link first.'); paste.focus(); return; }
    // a title the line didn't give is left empty, so it keeps following the address (shown from it at draw time)
    const typed = (i) => (i.title === titleFromUrl(safeUrl(i.href)) ? '' : i.title);
    const added = store.actions.addLinks(cid, found.map((i) => ({ href: i.href, title: typed(i), note: i.note })));
    closeForm({ focus: false });
    say(`added ${plural(added.length, 'link')}`);
    root.querySelector('.nt-links__link')?.focus({ preventScroll: true });
  }
  function showUndo(gone) {
    clearTimeout(undoTimer);
    const name = display(gone.link).title;
    status.innerHTML = `Removed “${esc(name)}”. <button type="button" class="nt-linkbtn" data-links="undo">undo</button>`;
    status._gone = gone;
    undoTimer = setTimeout(() => { status.textContent = ''; status._gone = null; }, UNDO_MS);
  }

  const onClick = (e) => {
    const b = e.target.closest('button[data-links]');
    if (!b || !root.contains(b)) return;
    const li = b.closest('[data-link]'), act = b.dataset.links;
    if (act === 'open') { if (form.hidden) openForm(); else paste.focus(); }
    else if (act === 'close') closeForm();
    else if (act === 'edit') { editing = li.dataset.link; draw(); body.querySelector('.is-editing input')?.select(); }
    else if (act === 'cancel-edit') { const id = editing; editing = null; draw(); body.querySelector(`[data-link="${CSS.escape(id)}"] [data-links="edit"]`)?.focus(); }
    else if (act === 'remove') {
      const items = [...body.querySelectorAll('[data-link]')], i = items.indexOf(li);
      const gone = store.actions.removeLink(li.dataset.link);
      if (gone) { showUndo(gone); say('link removed. undo is next to the list'); }
      const next = body.querySelectorAll('[data-links="remove"]')[Math.min(i, items.length - 2)];
      (next || addBtn).focus({ preventScroll: true });
    } else if (act === 'undo' && status._gone) {
      store.actions.restoreLink(status._gone.link, status._gone.index);
      const id = status._gone.link.id;
      clearTimeout(undoTimer); status.textContent = ''; status._gone = null; say('link restored');
      body.querySelector(`[data-link="${CSS.escape(id)}"] .nt-links__link`)?.focus();
    }
  };
  const onSubmit = (e) => {
    const f = e.target.closest('[data-links-form]');
    if (!f) return;
    e.preventDefault();
    if (f.dataset.linksForm === 'add') { submitAdd(); return; }
    const id = editing, fd = new FormData(f);
    const href = String(fd.get('href') || '').trim();
    if (!safeUrl(href)) { err(f, 'That link doesn’t look right. It should start with http:// or www.'); f.href.focus(); return; }
    const url = safeUrl(href).href;
    const title = String(fd.get('title') || '').trim();
    const auto = titleFromUrl(safeUrl(url));
    store.actions.updateLink(id, { href: url, title: title === auto ? '' : title, note: String(fd.get('note') || '').trim() });
    editing = null; draw(); say('link saved');
    body.querySelector(`[data-link="${CSS.escape(id)}"] .nt-links__link`)?.focus();
  };
  const onKey = (e) => {
    if (e.target === paste) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submitAdd(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeForm(); }
    } else if (e.key === 'Escape' && e.target.closest?.('.is-editing')) {
      e.preventDefault(); e.stopPropagation(); body.querySelector('[data-links="cancel-edit"]')?.click();
    }
  };
  // changes from another device (sync) or an import: redraw, but never under an open edit
  const offLinks = store.on('links', () => { if (!editing) draw(); else onCount(); });   // an open edit redraws when it closes
  const onInput = (e) => { if (e.target === paste) { grow(); err(form, ''); } };

  root.addEventListener('click', onClick);
  root.addEventListener('submit', onSubmit);
  root.addEventListener('keydown', onKey);
  root.addEventListener('input', onInput);
  return () => {
    clearTimeout(undoTimer);
    offLinks();
    root.removeEventListener('click', onClick);
    root.removeEventListener('submit', onSubmit);
    root.removeEventListener('keydown', onKey);
    root.removeEventListener('input', onInput);
  };
}
