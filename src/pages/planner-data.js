// The planner's data panel: a small status chip in the planner's eyebrow row that opens a popover with
// sync (sign in with an emailed code), export (.json) and import. Owned by the planner desk.
// The Supabase client loads only when the panel opens or the browser is already signed in (src/sync/index.js).
import { getSync } from '../sync/index.js';
import { AUTH_STORAGE_KEY } from '../sync/config.js';
import { uploadCourses } from '../sync/course-pages.js';

const LABEL = { 'signed-out': 'sync off', syncing: 'syncing…', synced: 'synced', offline: 'offline', error: 'sync problem' };

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(c));
  return n;
}

/** host = the eyebrow row. Returns a cleanup function. */
export function mountDataPanel(host, { store, announce = () => {} }) {
  let signedInHere = false;
  try { signedInHere = !!localStorage.getItem(AUTH_STORAGE_KEY); } catch { /* private mode */ }
  let sync = null, offSync = null, st = { status: signedInHere ? 'syncing' : 'signed-out', email: null };
  let step = 'email', email = '', code = '', busy = false, pendingImport = null;   // typed values survive repaints
  let upload = '';   // course-pages upload progress / result (dev server only)

  const dot = el('span', { class: 'pl-sync-dot', 'aria-hidden': 'true' });
  const chipText = el('span', { text: LABEL[st.status] });
  const chip = el('button', { class: 'pl-sync-chip', type: 'button', 'aria-expanded': 'false', 'aria-haspopup': 'dialog', 'data-status': st.status, onclick: () => toggle() }, dot, chipText);
  // A <dialog> kept shut with `hidden`: a popover beside the chip on a computer. On a touch screen or a narrow window it
  // opens as a modal sheet instead (round 33): the page behind is off, so the keyboard's "next" can't leave the email
  // for the Notes pad, and its layout doesn't depend on the height the keyboard leaves.
  const pop = el('dialog', { class: 'pl-data', 'aria-label': 'Planner data', hidden: true });
  const sheetMq = matchMedia('(max-width: 640px), (pointer: coarse)');
  const wrap = el('span', { class: 'pl-data-wrap' }, chip, pop);
  host.append(wrap);   // the planner then moves it into the open tab's header (dockChip), so `host` no longer holds it

  function attach(s) {
    sync = s; offSync = s.onChange((x) => { st = x; paint(); }); st = s.state(); paint();
  }
  if (signedInHere) getSync().then(attach, () => { st = { status: 'error', detail: 'Couldn’t load sync.' }; paint(); });

  function toggle(open = pop.hidden) {
    pop.hidden = !open; chip.setAttribute('aria-expanded', String(open));
    if (!open && pop.open) pop.close();
    if (open) {
      pop.classList.toggle('is-sheet', sheetMq.matches);
      if (sheetMq.matches) pop.showModal();
      if (!sync) getSync().then(attach, () => { st = { status: 'error', detail: 'Couldn’t load sync.' }; paint(); });
      paint();
      (pop.querySelector('input, button:not([disabled])') || pop).focus({ preventScroll: true });   // it opens right under the chip
    }
  }
  const onDoc = (e) => { if (!pop.hidden && !wrap.contains(e.target)) toggle(false); };
  const onLeave = () => { if (pop.open) toggle(false); };   // back gesture: the chip moves to another tab's header, which would leave the sheet half open
  const onKey = (e) => { if (e.key === 'Escape' && !pop.hidden) { e.preventDefault(); e.stopPropagation(); toggle(false); chip.focus(); } };
  document.addEventListener('pointerdown', onDoc); addEventListener('hashchange', onLeave);
  pop.addEventListener('keydown', onKey);
  pop.addEventListener('close', () => { if (!pop.hidden && !pop.open && pop.classList.contains('is-sheet')) toggle(false); });   // the phone's back gesture, or the page closing it
  pop.addEventListener('click', (e) => {   // a tap on the dimmed page around the sheet
    if (e.target !== pop || !pop.open) return;
    const r = pop.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) toggle(false);
  });

  const msg = el('p', { class: 'pl-data-msg', role: 'status', 'aria-live': 'polite' });
  const say = (t, bad = false) => { msg.textContent = t || ''; msg.classList.toggle('is-bad', bad); };

  async function run(fn) {
    if (busy) return; busy = true; paint();
    try { await fn(); } catch (e) { say(e.message || String(e), true); } finally { busy = false; paint(); }
  }

  function syncSection() {
    if (st.email) {
      const when = st.lastSynced ? new Date(st.lastSynced).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null;
      return el('section', { class: 'pl-data-sec' },
        el('h3', { class: 'pl-data-h', text: 'sync' }),
        el('p', { class: 'pl-data-p' }, 'signed in as ', el('b', { text: st.email })),
        el('p', { class: 'pl-data-p pl-data-dim', text: st.status === 'synced' ? `up to date${when ? ` · ${when}` : ''}` : st.detail || LABEL[st.status] }),
        el('div', { class: 'pl-data-row' },
          el('button', { class: 'pl-btn', type: 'button', text: 'sync now', disabled: busy, onclick: () => run(() => sync.syncNow()) }),
          el('button', { class: 'pl-btn', type: 'button', text: 'sign out', disabled: busy, onclick: () => run(async () => { await sync.signOut(); step = 'email'; say('Signed out. Your planner stays on this device.'); }) })));
    }
    if (step === 'code') {
      const codeIn = el('input', { class: 'pl-data-in', type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', enterkeyhint: 'go', maxlength: '10', placeholder: '6-digit code', 'aria-label': 'Code from the email', required: true, value: code, oninput: () => { code = codeIn.value; } });
      return el('form', { class: 'pl-data-sec', onsubmit: (e) => { e.preventDefault(); run(async () => { await sync.verifyCode(email, code); code = ''; say(''); announce('Signed in. Syncing your planner.'); }); } },
        el('h3', { class: 'pl-data-h', text: 'sync' }),
        el('p', { class: 'pl-data-p', text: `code sent to ${email}` }),
        el('div', { class: 'pl-data-row' }, codeIn, el('button', { class: 'pl-btn pl-btn-gold', type: 'submit', text: 'sign in', disabled: busy || !sync })),
        el('button', { class: 'pl-linkish pl-data-back', type: 'button', text: 'use a different email', onclick: () => { step = 'email'; code = ''; say(''); paint(); } }));
    }
    const input = el('input', { class: 'pl-data-in', type: 'email', autocomplete: 'email', enterkeyhint: 'send', placeholder: 'email', 'aria-label': 'Email', required: true, value: email, oninput: () => { email = input.value; } });
    return el('form', { class: 'pl-data-sec', onsubmit: (e) => { e.preventDefault(); email = input.value.trim(); if (!email) return; run(async () => { await sync.sendCode(email); step = 'code'; say('Check your email for the code.'); }).then(() => { if (step === 'code' && !pop.hidden) pop.querySelector('input')?.focus({ preventScroll: true }); }); } },
      el('h3', { class: 'pl-data-h', text: 'sync' }),
      el('div', { class: 'pl-data-row' }, input, el('button', { class: 'pl-btn pl-btn-gold', type: 'submit', text: 'send code', disabled: busy || !sync })));
  }

  // round 32: Canvas and Google → the planner (src/calendars/). "sync now" looks at them too
  function calendarsSection() {
    const c = st.email && st.calendars; if (!c || !(c.at || c.busy || c.canvas || c.google)) return null;
    const line = (name, l, word) => l && [el('dt', { text: name }), el('dd', { class: l.status === 'error' ? 'is-bad' : null, text: l.status === 'error' ? `couldn’t read it${l.why ? `: ${l.why}` : ''}` : l.status === 'unset' ? 'not set up' : `${l.count} ${word}${l.count === 1 ? '' : 's'}` })];
    const lines = [line('canvas', c.canvas, 'deadline'), line('google', c.google, 'event')].filter(Boolean).flat();
    const at = c.at ? new Date(c.at) : null, today = at && at.toDateString() === new Date().toDateString();
    return el('section', { class: 'pl-data-sec' },
      el('h3', { class: 'pl-data-h', text: 'calendars' }),
      lines.length ? el('dl', { class: 'pl-cal-lines' }, lines) : null,
      c.busy || at ? el('p', { class: 'pl-data-p pl-data-dim', text: c.busy ? 'checking…' : `checked ${at.toLocaleString([], { ...(today ? {} : { month: 'short', day: 'numeric' }), hour: 'numeric', minute: '2-digit' })}` }) : null);
  }

  // dev server only: copy the course pages (content/) to Val's private storage, so the live site can show them to Val
  function coursesSection() {
    if (!import.meta.env.DEV || !st.email) return null;
    return el('section', { class: 'pl-data-sec' },
      el('h3', { class: 'pl-data-h', text: 'course pages' }),
      el('div', { class: 'pl-data-row' },
        el('button', { class: 'pl-btn', type: 'button', text: 'upload course pages', disabled: busy, onclick: () => run(async () => {
          upload = 'starting…'; paint();
          const res = await uploadCourses(sync, store.state.courses.map((c) => c.id), ({ course, done, total }) => { upload = `${course}: ${done} of ${total}`; paint(); });
          const got = res.filter((r) => !r.missing), miss = res.filter((r) => r.missing).map((r) => r.course);
          upload = `uploaded ${got.length} course page${got.length === 1 ? '' : 's'} (${got.reduce((n, r) => n + r.sent, 0)} files changed)${miss.length ? ` · no local copy: ${miss.join(', ')}` : ''}`;
          announce('Course pages uploaded.');
        }) })),
      upload ? el('p', { class: 'pl-data-p pl-data-dim', role: 'status', text: upload }) : null);
  }

  function fileSection() {
    const file = el('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: () => readFile(file.files?.[0]) });
    const kids = [
      el('h3', { class: 'pl-data-h', text: 'backup' }),
      el('div', { class: 'pl-data-row' },
        el('button', { class: 'pl-btn', type: 'button', text: 'export', onclick: exportFile }),
        el('button', { class: 'pl-btn', type: 'button', text: 'import…', onclick: () => file.click() }), file),
    ];
    if (pendingImport) {
      const c = pendingImport.counts;
      kids.push(el('div', { class: 'pl-data-confirm', role: 'group', 'aria-label': 'Confirm import' },
        el('p', { class: 'pl-data-p', text: `Replace this planner with ${pendingImport.name}? ${c}` }),
        el('div', { class: 'pl-data-row' },
          el('button', { class: 'pl-btn pl-btn-gold', type: 'button', text: 'replace', onclick: () => {
            const r = store.actions.importData(pendingImport.data); pendingImport = null;
            say(r.ok ? 'Imported.' : r.error, !r.ok); if (r.ok) announce('Planner replaced from the file.'); paint();
          } }),
          el('button', { class: 'pl-btn', type: 'button', text: 'cancel', onclick: () => { pendingImport = null; say(''); paint(); } }))));
    }
    return el('section', { class: 'pl-data-sec' }, kids);
  }

  function exportFile() {
    const data = store.actions.exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `vals-hub-planner-${data.exportedAt.slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    say('Exported.');
  }
  async function readFile(f) {
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const d = data?.data;
      if (data?.app !== 'vals-hub' || !d) throw new Error('That file isn’t a val’s hub export.');
      const n = (k) => (Array.isArray(d[k]) ? d[k].length : 0);
      pendingImport = { data, name: f.name, counts: `(${n('deadlines')} deadlines, ${n('tasks')} notes, ${n('blocks')} blocks)` };
      say('');
    } catch (e) { pendingImport = null; say(e instanceof SyntaxError ? 'That file isn’t valid JSON.' : e.message, true); }
    paint();
    pop.querySelector('.pl-data-confirm .pl-btn-gold')?.focus();
  }

  function paint() {
    const trouble = st.status === 'synced' && st.calendars?.problem;   // the calendars haven't loaded for a day
    const label = trouble ? 'calendar problem' : LABEL[st.status] || st.status;
    chip.dataset.status = trouble ? 'error' : st.status; chipText.textContent = label;
    chip.setAttribute('aria-label', `Planner data: ${label}`);
    if (pop.hidden) return;
    const had = pop.contains(document.activeElement) ? document.activeElement : null;
    const keep = had?.getAttribute('aria-label') || had?.textContent;
    const shut = pop.open && el('button', { class: 'pl-btn pl-icon pl-data-x', type: 'button', 'aria-label': 'Close', onclick: () => { toggle(false); chip.focus({ preventScroll: true }); } }, '×');
    pop.replaceChildren(...[syncSection(), calendarsSection(), coursesSection(), fileSection(), msg, shut].filter(Boolean));
    if (had && !pop.contains(had)) {   // repainted: put focus back on the matching control
      const match = [...pop.querySelectorAll('input, button')].find((x) => (x.getAttribute('aria-label') || x.textContent) === keep);
      (match || pop.querySelector('input, button'))?.focus();
    }
  }
  paint();

  return () => { offSync?.(); document.removeEventListener('pointerdown', onDoc); removeEventListener('hashchange', onLeave); };
}
