// Allow-list HTML sanitizer for scratchpad notes (the only planner data that is HTML). Used where notes come in
// (import, sync) and where they are turned back into DOM (the editor, note titles, plain-text export).
// DOMParser builds an inert document: no scripts run and no images load while it is parsed.
const TAGS = new Set(['DIV', 'P', 'BR', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'A']);
const DROP_WITH_CONTENT = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'NOSCRIPT', 'TITLE', 'HEAD']);
const SAFE_HREF = /^(https?:|mailto:)/i;

const escapeText = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function sanitizeHtml(html) {
  const src = typeof html === 'string' ? html : '';
  if (typeof DOMParser === 'undefined') return escapeText(src.replace(/<[^>]*>/g, ''));   // non-browser (tests): text only
  const doc = new DOMParser().parseFromString(`<body>${src}</body>`, 'text/html');
  const out = document.createElement('div');
  const walk = (from, to) => {
    for (const n of from.childNodes) {
      if (n.nodeType === 3) { to.append(n.textContent); continue; }
      if (n.nodeType !== 1 || DROP_WITH_CONTENT.has(n.tagName)) continue;
      if (!TAGS.has(n.tagName)) { walk(n, to); continue; }   // unknown wrapper: keep its text, drop the tag
      const el = document.createElement(n.tagName.toLowerCase());
      const cls = (n.getAttribute('class') || '').split(/\s+/).filter((c) => /^sp-[a-z-]+$/.test(c));
      if (cls.length) el.className = cls.join(' ');
      if (n.hasAttribute('data-done')) el.setAttribute('data-done', '1');
      if (n.tagName === 'A') {
        const href = (n.getAttribute('href') || '').trim();
        if (SAFE_HREF.test(href)) { el.setAttribute('href', href); el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer'); }
      }
      walk(n, el);
      to.append(el);
    }
  };
  walk(doc.body, out);
  return out.innerHTML;
}
