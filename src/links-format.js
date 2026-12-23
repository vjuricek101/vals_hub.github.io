// Useful links: turns pasted text into links (titles, notes, kinds). Pure (no DOM), so it's unit-tested.
//
// What a pasted block understands (everything else is kept as a note):
//   # CS 217          a heading starts a group ("CS 217:" on its own line works too). A course code tints it.
//   title https://…   a link; the words around the URL become its title ("title - url" and "url title" both work)
//   www.example.com   a bare www. address counts as a link
//   a plain line      right under a link: that link's description; elsewhere: a note in the group
//   - / * / •          bullets are fine; the marker is dropped
// Only http(s) links are ever produced, so a pasted "javascript:" can't become a clickable link.

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi;
const TRAIL_RE = /[.,;:!?'"»”’]+$/;

/** Cut trailing punctuation off a URL found in prose, keeping a closing bracket that belongs to it (Wikipedia links). */
function trimUrl(u) {
  let s = u.replace(TRAIL_RE, '');
  for (const [o, c] of [['(', ')'], ['[', ']']]) {
    while (s.endsWith(c) && s.split(o).length < s.split(c).length) s = s.slice(0, -1).replace(TRAIL_RE, '');
  }
  return s;
}

/** A safe absolute http(s) URL, or null. */
export function safeUrl(raw) {
  const s = /^www\./i.test(raw) ? `https://${raw}` : raw;
  try { const u = new URL(s); return u.protocol === 'http:' || u.protocol === 'https:' ? u : null; } catch { return null; }
}

const KINDS = [
  [/(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/, 'video'],
  [/(^|\.)github\.com$|(^|\.)gitlab\.com$/, 'code'],
  [/(^|\.)arxiv\.org$|(^|\.)ieeexplore\.ieee\.org$|(^|\.)dl\.acm\.org$|(^|\.)openreview\.net$/, 'paper'],
  [/^docs\.google\.com$/, 'doc'],
  [/^drive\.google\.com$/, 'drive'],
  [/(^|\.)(edstem\.org|piazza\.com|gradescope\.com|instructure\.com)$|^canvas\./, 'class site'],
  [/(^|\.)wikipedia\.org$/, 'wiki'],
];
/** A short label for the kind of thing a link is, from its address (or '' when it's just a page). */
export function kindOf(u) {
  if (/\.pdf$/i.test(u.pathname)) return 'pdf';
  const host = u.hostname.toLowerCase();
  for (const [re, k] of KINDS) if (re.test(host)) return k;
  return '';
}

const host = (u) => u.hostname.replace(/^www\./i, '');
/** A readable title when the line had none: the last part of the path, or the site's name. */
export function titleFromUrl(u) {
  const parts = u.pathname.split('/').filter(Boolean);
  let last = parts.at(-1) || '';
  try { last = decodeURIComponent(last); } catch { /* keep it raw */ }
  last = last.replace(/\.(html?|php|aspx?)$/i, '').replace(/[-_+]+/g, ' ').trim();
  if (host(u) === 'youtube.com' || host(u) === 'youtu.be') return 'video';
  if (!last || /^\d+$/.test(last) || last.length > 80) return host(u);
  return last.charAt(0).toUpperCase() + last.slice(1);
}

/** A course whose code (or one of its `aliases`) appears in the text ("CS 217", "cs217", "ee 292a"), or null. */
export function courseIn(text, courses = []) {
  const t = text.toLowerCase();
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return courses.find((c) => [c.code, ...(c.aliases || [])].some((code) => {
    const [, letters, rest] = code.toLowerCase().match(/^([a-z]+)\s*(.*)$/) || [];
    if (!letters) return false;
    return new RegExp(`(?<![a-z])${esc(letters)}[\\s_-]*${esc(rest.replace(/\s+/g, ''))}(?![0-9])`).test(t);
  })) || null;
}

const SEP_RE = /^[\s\-–—:|·•>,.;]+|[\s\-–—:|·•<,.;]+$/g;   // separators left around the title once the URL is cut out

/**
 * @param {string} text  what was pasted
 * @param {{id:string, code:string, tint:string}[]} courses
 * @returns {{ groups: {title:string, course:object|null, items:({type:'link', href:string, title:string, host:string, kind:string, note:string}|{type:'note', text:string})[]}[], count:number }}
 */
export function parseLinks(text = '', courses = []) {
  const groups = [];
  let group = null, lastLink = null, count = 0;
  const open = (title) => { group = { title, course: title ? courseIn(title, courses) : null, items: [] }; groups.push(group); };

  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, '');
    if (!line) { lastLink = null; continue; }
    const urls = [...line.matchAll(URL_RE)].map((m) => { const raw = trimUrl(m[0]); return { raw, url: safeUrl(raw) }; }).filter((m) => m.url);
    const heading = /^#{1,6}\s*\S/.test(line) ? line.replace(/^#+\s*/, '').replace(/:$/, '').trim()
      : (!urls.length && /:$/.test(line) && line.length <= 60) ? line.slice(0, -1).trim() : null;
    if (heading) { open(heading); lastLink = null; continue; }
    if (!group) open('');
    if (!urls.length) {
      if (lastLink) lastLink.note = lastLink.note ? `${lastLink.note} ${line}` : line;
      else group.items.push({ type: 'note', text: line });
      continue;
    }
    // the words that aren't URLs are the title (shared by every URL on the line)
    let words = line;
    for (const m of urls) words = words.replace(m.raw, ' ');
    words = words.replace(/\(\s*\)|\[\s*\]/g, ' ').replace(/\s+([,.;:!?])/g, '$1').replace(/\s{2,}/g, ' ').replace(SEP_RE, '').trim();
    for (const m of urls) {
      const u = m.url;
      lastLink = { type: 'link', href: u.href, title: words || titleFromUrl(u), host: host(u), kind: kindOf(u), note: '' };
      group.items.push(lastLink); count++;
    }
  }
  return { groups: groups.filter((g) => g.items.length || g.title), count };
}
