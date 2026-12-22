// Course pages on the live site, for Val only. The pages stay out of the repo and the public site; instead they're
// uploaded from the laptop into Val's private Supabase bucket (supabase/schema.sql: only the signed-in owner can
// read files under their own id) and opened from there when Val is signed in.
//   upload (dev server only): content/<course>/files.json lists the local copy; changed files go up, stale ones go.
//   open: the page's HTML is downloaded with Val's session, its clips get short-lived signed links, and the page is
//         shown from a blob: URL (same origin, so its own saved progress keeps working). The pages build their
//         <video src="clips/…"> in script, so a small script added to the page swaps each clips/ path for its link.
//   formula sheets (round 27): content/<course>/formula-sheet.json goes up with the page and comes back the same way,
//         so the sheets are private too (never in the repo or the public site).

const TYPES = { html: 'text/html; charset=utf-8', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', vtt: 'text/vtt', json: 'application/json' };
const LINK_HOURS = 6;
const typeOf = (p) => TYPES[p.split('.').pop().toLowerCase()] || 'application/octet-stream';
const pageFile = (cid) => `${cid}_coursepage.html`;
export const SHEET_FILE = 'formula-sheet.json';
const SAFE_PATH = /^(?:clips\/)?[\w.\-]+$/;   // what the sync script writes: the page, and flat files in clips/

/** Upload the local copies (content/<course>/) of `courseIds` to Val's private bucket. Dev server only.
 *  onProgress({ course, done, total }) after each file. Returns one line of results per course. */
export async function uploadCourses(sync, courseIds, onProgress = () => {}) {
  const uid = await sync.userId();
  if (!uid) throw new Error('Sign in first.');
  const bucket = sync.files();
  const out = [];
  for (const cid of courseIds) {
    const res = await fetch(`${import.meta.env.BASE_URL}content/${cid}/files.json`, { cache: 'no-store' });
    if (!res.ok) { out.push({ course: cid, missing: true }); continue; }
    const files = (await res.json()).filter((f) => SAFE_PATH.test(f.path));
    const have = new Map();
    for (const dir of ['', 'clips']) {
      const { data, error } = await bucket.list(`${uid}/${cid}${dir && `/${dir}`}`, { limit: 1000 });
      if (error) throw new Error(friendly(error));
      for (const o of data || []) if (o.id) have.set(dir ? `${dir}/${o.name}` : o.name, o.metadata?.size);
    }
    let sent = 0, done = 0;
    for (const f of files) {
      // the page and the formula sheet always go up (small, and an edit can keep the size); media only when its size changed
      if (/\.(html|json)$/.test(f.path) || have.get(f.path) !== f.size) {
        const blob = await (await fetch(`${import.meta.env.BASE_URL}content/${cid}/${f.path}`, { cache: 'no-store' })).blob();
        const { error } = await bucket.upload(`${uid}/${cid}/${f.path}`, blob, { upsert: true, contentType: typeOf(f.path), cacheControl: '3600' });
        if (error) throw new Error(`${cid}/${f.path}: ${friendly(error)}`);
        sent++;
      }
      onProgress({ course: cid, done: ++done, total: files.length });
    }
    const stale = [...have.keys()].filter((k) => !files.some((f) => f.path === k));
    if (stale.length) {
      const { error } = await bucket.remove(stale.map((k) => `${uid}/${cid}/${k}`));
      if (error) throw new Error(friendly(error));
    }
    out.push({ course: cid, files: files.length, sent, removed: stale.length });
  }
  return out;
}

const opened = new Map();   // course → { at, promise }: one download per course per few hours (links last LINK_HOURS)

/** Open course `cid` from the private bucket. Resolves { state: 'ok', url } or { state: 'missing' | 'error' }. */
export function openCoursePage(sync, cid) {
  const hit = opened.get(cid);
  if (hit && Date.now() - hit.at < (LINK_HOURS - 1) * 3600e3) return hit.promise;
  const promise = load(sync, cid).then((r) => { if (r.state !== 'ok') opened.delete(cid); return r; });
  opened.set(cid, { at: Date.now(), promise });
  return promise;
}

async function load(sync, cid) {
  const uid = await sync.userId();
  if (!uid) return { state: 'signed-out' };
  const bucket = sync.files(), base = `${uid}/${cid}`;
  const { data: html, error } = await bucket.download(`${base}/${pageFile(cid)}`);
  if (error) return { state: isMissing(error) ? 'missing' : 'error' };
  const { data: list } = await bucket.list(`${base}/clips`, { limit: 1000 });
  const names = (list || []).filter((o) => o.id).map((o) => `clips/${o.name}`);
  const links = {};
  if (names.length) {
    const { data: signed, error: e2 } = await bucket.createSignedUrls(names.map((n) => `${base}/${n}`), LINK_HOURS * 3600);
    if (e2) return { state: 'error' };
    signed.forEach((s, i) => { if (s.signedUrl) links[names[i]] = s.signedUrl; });
  }
  const doc = withClipLinks(await html.text(), links);
  return { state: 'ok', url: URL.createObjectURL(new Blob([doc], { type: 'text/html' })) };
}

/** Course `cid`'s formula sheet from the private bucket: the parsed JSON, or null when there is none (or no session). */
export async function openFormulaSheet(sync, cid) {
  const uid = await sync.userId();
  if (!uid) return null;
  const { data, error } = await sync.files().download(`${uid}/${cid}/${SHEET_FILE}`);
  if (error || !data) return null;
  try { return JSON.parse(await data.text()); } catch { return null; }
}

/** Add, at the top of the page, a script that swaps src / poster values like "clips/x.mp4" for their signed links. */
export function withClipLinks(html, links) {
  const json = JSON.stringify(links).replace(/</g, '\\u003c');
  const js = `<script>(()=>{const L=${json};const fix=(e,a)=>{const v=e.getAttribute&&e.getAttribute(a);if(v){const k=v.replace(/^\\.\\//,'');if(L[k])e.setAttribute(a,L[k]);}};`
    + `const sweep=(n)=>{if(n.nodeType!==1)return;for(const a of['src','poster']){fix(n,a);n.querySelectorAll('['+a+']').forEach((e)=>fix(e,a));}};`
    + `new MutationObserver((ms)=>{for(const m of ms){if(m.type==='attributes')fix(m.target,m.attributeName);else m.addedNodes.forEach(sweep);}})`
    + `.observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['src','poster']});})();</script>`;
  const head = html.match(/<head[^>]*>/i);
  return head ? html.replace(head[0], head[0] + js) : js + html;
}

const isMissing = (e) => /not.?found/i.test(e?.message || '') || [400, 404].includes(+e?.statusCode || +e?.status);
function friendly(e) {
  const m = String(e?.message || e || '');
  if (/bucket not found/i.test(m)) return 'The course-pages storage isn’t set up yet: run supabase/schema.sql again in Supabase.';
  if (/row-level security|unauthorized|not authorized/i.test(m)) return 'Supabase refused the upload: run supabase/schema.sql again, then sign in again.';
  if (/exceeded|too large|payload/i.test(m)) return 'A file is over Supabase’s 50 MB limit.';
  return m || 'Something went wrong.';
}
