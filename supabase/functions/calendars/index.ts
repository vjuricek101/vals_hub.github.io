// val's hub: the "calendars" Edge Function. Fetches Val's private calendar links and hands the text to Val's signed-in
// browser, which does everything else (src/calendars/). It stores nothing and never touches planner data.
//
// Secrets (Supabase → Edge Functions → Secrets; never in this file, see docs/calendar-setup.md):
//   CANVAS_ICS_URL      the Canvas calendar feed link
//   GOOGLE_ICS_URLS     Google "secret address in iCal format" links, separated by commas
//   CALENDAR_OWNER_ID   Val's user id: nobody else gets an answer
// Supabase also gives every function a service-role key. This one never reads it.
//
// Plain JavaScript on purpose (no imports, no types): it pastes into the dashboard as one file and runs in Node's tests.

const ORIGINS = ['https://vjuricek101.github.io', ...[5173, 4173, 5182, 4183].map((p) => `http://localhost:${p}`)];
const LIMIT = 5 * 1024 * 1024;   // bytes per feed
const TIMEOUT = 20000;

/** The body as text, or null once it passes the limit. */
async function readUpTo(res, limit) {
  const reader = res.body?.getReader(); if (!reader) return '';
  const decoder = new TextDecoder();
  let size = 0, text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.length;
    if (size > limit) { await reader.cancel(); return null; }
    text += decoder.decode(value, { stream: true });
  }
}

export function createHandler({ env, fetch }) {
  /** One feed. `error` is a fixed word: the real message could contain the private link. */
  async function load(source, link) {
    const url = link.replace(/^webcal:/i, 'https:');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
    const id = [...new Uint8Array(digest)].slice(0, 4).map((b) => b.toString(16).padStart(2, '0')).join('');
    const fail = (error) => ({ id, source, ok: false, error });
    if (!/^https:\/\//i.test(url)) return fail('http');
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT) });
      if (!res.ok) return fail('http');
      const text = await readUpTo(res, LIMIT);
      if (text === null) return fail('too-big');
      return /^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text) ? { id, source, ok: true, text } : fail('not-a-calendar');
    } catch (e) { return fail(e?.name === 'TimeoutError' ? 'timeout' : 'http'); }
  }

  /** The signed-in person's id, from Supabase's own sign-in server, or null. */
  async function caller(req) {
    const authorization = req.headers.get('authorization'); if (!authorization) return null;
    try {
      const res = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { authorization, apikey: req.headers.get('apikey') || '' }, signal: AbortSignal.timeout(TIMEOUT) });
      return res.ok ? (await res.json()).id || null : null;
    } catch { return null; }
  }

  return async (req) => {
    const origin = req.headers.get('origin');
    const headers = { 'Cache-Control': 'no-store', Vary: 'Origin', ...(ORIGINS.includes(origin) ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage', 'Access-Control-Allow-Methods': 'POST, OPTIONS' } : {}) };
    const reply = (status, data) => new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (req.method !== 'POST') return reply(405, { error: 'method' });
    const id = await caller(req);
    if (!id && env('CALENDAR_OWNER_ID')) return reply(401, { error: 'sign-in' });
    if (!env('CALENDAR_OWNER_ID') || id !== env('CALENDAR_OWNER_ID')) return reply(403, { error: 'not-yours' });
    const links = (name) => (env(name) || '').split(/[\s,]+/).filter(Boolean);
    const feeds = await Promise.all([...links('CANVAS_ICS_URL').slice(0, 1).map((l) => load('canvas', l)), ...links('GOOGLE_ICS_URLS').map((l) => load('google', l))]);
    return reply(200, { feeds });
  };
}

if (globalThis.Deno?.serve) Deno.serve(createHandler({ env: (name) => Deno.env.get(name), fetch }));
