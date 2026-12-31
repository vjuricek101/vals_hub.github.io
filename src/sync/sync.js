// Planner sync: mirrors the store's planner slices to Supabase (table public.planner_slices, supabase/schema.sql).
//
// Offline-first. This browser's copy is what the planner reads and writes; sync moves whole slices around.
// Two bookkeeping maps per slice, saved in localStorage (hub.v1.sync):
//   base[k]   = the server version (its own updated_at) this browser last agreed with. Server clock only.
//   synced[k] = this browser's edit stamp at that moment. Local clock only.
// So "changed here since we agreed" is updated[k] > synced[k] (one clock), and "changed there" is a different server
// version (the other clock). Device clocks never get compared with each other.
//   push: changed slices go up with base_at = base[k]. The server accepts only if that is still its current version.
//         A rejected write means both sides changed: merge item by item (merge.js), then try again.
//   pull: a server version we haven't seen is applied when nothing changed here, merged when both changed.
//   first sign-in on a device: anything already here is merged into the account, never replacing it.
//   another account signs in on this device: the previous person's planner is cleared from it first.
//   base copy (hub.v1.base): each slice as it was in version base[k], so a merge can tell who changed what.
//   several tabs: they share one saved planner and one set of these maps, so both are read again before each use (catchUp).
// Sign-in: an emailed 6-digit code (typed here), or the email's link (PKCE: ?code=… on return, no hash involved).
import { shots, flushShots } from '../shots-live.js';
import { createClient } from '@supabase/supabase-js';
import { store, persistence, SLICES, PAD_FIRST } from '../store.js';
import { mergeSlice, newestUnsupported, same } from './merge.js';
import { lostFolders } from '../folders.js';
import { SUPABASE_URL, SUPABASE_KEY, AUTH_STORAGE_KEY, CALENDARS_FUNCTION } from './config.js';

const TABLE = 'planner_slices';
const COURSE_BUCKET = 'course-pages';   // private files (supabase/schema.sql): Val's course pages
const META_KEY = 'hub.v1.sync';
const BASE_KEY = 'hub.v1.base';
const PUSH_DELAY = 1200;
const LIVE_DELAY = 200;
// slices added after the table was first set up: if the server hasn't been updated for one yet (its check constraint
// refuses the row), that slice stays on this device and the rest of the planner keeps syncing
const NEWER = ['links', 'calendars', 'workouts'];   // oldest first
const OFFLINE_NOTE = 'changes are saved here and will sync when you’re back online';


export function createSync() {
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { storageKey: AUTH_STORAGE_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
  });
  let user = null, channel = null, pushTimer = 0, liveTimer = 0, busy = null, again = false, lastSynced = 0;
  let meta = { v: 1, owner: null, base: {}, synced: {} }, metaRaw = null;
  const unsupported = new Set();   // NEWER slices this server refused (supabase/schema.sql not re-run yet)
  const readMeta = () => { try { const raw = localStorage.getItem(META_KEY); if (!raw || raw === metaRaw) return; const m = JSON.parse(raw); metaRaw = raw; if (m?.v === 1) meta = m; } catch { /* private mode */ } };
  const saveMeta = () => { try { const raw = JSON.stringify(meta); localStorage.setItem(META_KEY, raw); metaRaw = raw; } catch { /* private mode */ } };
  readMeta();
  const readBases = () => { try { return JSON.parse(localStorage.getItem(BASE_KEY) || 'null') || {}; } catch { return {}; } };
  /** This browser and the server now agree on version `v` of a slice, and this is what it held. */
  const agree = (k, v, data) => { meta.base[k] = v; try { localStorage.setItem(BASE_KEY, JSON.stringify({ ...readBases(), [k]: { v, data } })); } catch { /* full / private mode: merges keep everything instead */ } };
  const baseCopy = (k) => { const b = readBases()[k]; return b && b.v === meta.base[k] ? b.data : null; };
  /** Other tabs save the planner and these maps too: start from what's there now. */
  function catchUp() {
    persistence.settle(); readMeta();
    const at = persistence.updated();
    // saved here is older than what was agreed: a tab on an earlier version wrote its old copy back, so take the server's again
    for (const k of SLICES) if ((at[k] || 0) < (meta.synced[k] || 0)) { delete meta.base[k]; meta.synced[k] = at[k] || 0; }
  }
  const mine = () => !!user && (!meta.owner || meta.owner === user.id);   // another tab may just have changed accounts
  const isDirty = (k) => (persistence.updated()[k] || 0) > (meta.synced[k] || 0);

  let status = 'signed-out', detail = '';
  const listeners = new Set();
  const setStatus = (s, d = '') => { status = s; detail = d; for (const fn of listeners) { try { fn(api.state()); } catch (e) { console.error(e); } } };

  // ---------- calendars (round 32): Canvas and Google → the planner, after a planner sync ----------
  let calendars = null, loadingCalendars = null;
  /** The calendar module (and its feed parser), loaded once someone is signed in. */
  const getCalendars = () => (loadingCalendars ??= import('../calendars/index.js').then((m) => {
    calendars = m.createCalendars({ store, fetchFeeds, onChange: () => setStatus(status, detail) });
    setStatus(status, detail);   // the panel can show the last look at once: the next one may be an hour off
    return calendars;
  }));
  /** Why the function didn't answer, for the panel. Supabase's own sign-in check ("Verify JWT") names its code in a header. */
  const refusal = (res) => (!res?.status ? 'no answer' : res.status === 401 && res.headers?.get('sb-error-code') ? 'blocked by Verify JWT'
    : { 401: 'sign-in refused', 403: 'wrong user id', 404: 'no function there' }[res.status] || `function error ${res.status}`);
  async function fetchFeeds() {
    const uid = user?.id; if (!uid) throw new Error('signed out');
    const { data, error } = await client.functions.invoke(CALENDARS_FUNCTION, { method: 'POST' });
    if (error) throw Object.assign(error, { why: refusal(error.context) });
    if (user?.id !== uid) throw new Error('signed out');
    return data?.feeds;
  }
  /** Look at the calendars if it's time (or `now`), but only on top of an up-to-date planner. */
  async function lookAtCalendars(now = false) {
    if (!user || status !== 'synced') return;
    try { const c = await getCalendars(); if (user) await (now ? c.check() : c.maybeCheck()); } catch (e) { console.warn('[calendars] couldn’t start:', e?.message || e); }
  }
  async function forgetCalendars() { try { (await getCalendars()).reset(); } catch { /* it never loaded: nothing under way */ } }

  // ---------- auth ----------
  client.auth.onAuthStateChange((evt, session) => {
    const next = session?.user || null;
    if (next?.id === user?.id) return;
    user = next;
    if (user) setTimeout(() => { claim(user.id); subscribe(); run(); }, 0);   // outside the auth callback (supabase-js advice)
    else { unsubscribe(); calendars?.reset(); setStatus('signed-out'); }
  });
  /** This device's planner now belongs to `uid`. If it belonged to someone else, clear it before syncing. */
  function claim(uid) {
    catchUp();
    if (meta.owner && meta.owner !== uid) { forgetCalendars(); shots.clear(); persistence.reset(uid); meta = { v: 1, owner: uid, base: {}, synced: {} }; }
    else meta.owner = uid;
    saveMeta();
  }
  // back from the email link: drop ?code=… from the address bar once supabase-js has used it
  if (/[?&]code=/.test(location.search)) {
    client.auth.getSession().then(({ data }) => {
      if (!data?.session) setStatus('error', 'That sign-in link opened in a different browser. Ask for a new code and type it here instead.');
    }).finally(() => {
      const q = new URLSearchParams(location.search); q.delete('code');
      history.replaceState(history.state, '', `${location.pathname}${q.size ? `?${q}` : ''}${location.hash}`);
    });
  }

  async function sendCode(email) {
    const { error } = await client.auth.signInWithOtp({
      email: email.trim(),
      // first sign-in creates Val's account; afterwards new sign-ups are switched off in the dashboard (docs/sync-setup.md)
      options: { emailRedirectTo: `${location.origin}${import.meta.env.BASE_URL}`, shouldCreateUser: true },
    });
    if (error) throw new Error(friendly(error));
  }
  async function verifyCode(email, code) {
    const { error } = await client.auth.verifyOtp({ email: email.trim(), token: code.replace(/\s+/g, ''), type: 'email' });
    if (error) throw new Error(friendly(error));
  }
  async function signOut({ clear = false } = {}) {
    if (user) { await run(); await flushShots(); }   // send anything still waiting first
    await client.auth.signOut({ scope: 'local' });
    if (clear) { await shots.clear(); persistence.reset(); meta = { v: 1, owner: null, base: {}, synced: {} }; saveMeta(); }
  }

  // ---------- data ----------
  /** Bring one server row into this browser. Returns true if this slice still needs to go up. */
  function takeRow(row) {
    if (!row || !SLICES.includes(row.slice)) return false;
    catchUp(); if (!mine()) return false;
    const k = row.slice, v = norm(row.updated_at);
    if (meta.base[k] === v) { if (!baseCopy(k)) agree(k, v, row.data); return isDirty(k); }                  // we already agree with this version (or wrote it)
    if (meta.base[k] > v) return isDirty(k);   // an answer from before what we last agreed on (it was slow, or another tab saved since): newer words win
    if (same(persistence.read(k), row.data)) { agree(k, v, row.data); meta.synced[k] = persistence.updated()[k] || 0; saveMeta(); return false; }   // another tab sent it
    if (!isDirty(k) || (persistence.isEmpty(k) && !meta.base[k])) {   // nothing new here: take theirs (a list emptied after it synced is a change)
      const at = persistence.applyRemote(k, row.data);
      if (at == null) return false;
      const kept = k === 'scratch' && lostFolders(persistence.read(k).notes, row.data.notes).length > 0;   // a folder that got lost there was put back: send it
      agree(k, v, row.data); meta.synced[k] = kept ? 0 : at; saveMeta();
      return kept;
    }
    const merged = mergeSlice(k, persistence.read(k), row.data, baseCopy(k));  // both changed: keep everything, then send the merge
    persistence.applyRemote(k, merged);
    agree(k, v, row.data); meta.synced[k] = 0; saveMeta();            // 0 = still needs to go up
    return true;
  }
  async function pull() {
    const uid = user?.id;
    const { data, error } = await client.from(TABLE).select('slice, data, updated_at');
    if (user?.id !== uid) return;   // signed out, or someone else signed in, while this was on its way
    if (error) throw error;
    const seen = new Set();
    for (const row of [...data].sort((a, b) => PAD_FIRST.indexOf(a.slice) - PAD_FIRST.indexOf(b.slice))) { seen.add(row.slice); takeRow(row); }
    catchUp(); if (!mine()) return;
    for (const k of SLICES) if (!seen.has(k) && meta.base[k]) { delete meta.base[k]; meta.synced[k] = 0; }   // row vanished: re-upload
    saveMeta();
  }
  async function push() {
    const uid = user?.id;
    for (let round = 0; round < 4; round++) {
      catchUp(); if (!mine()) return;
      const ks = SLICES.filter((k) => isDirty(k) && !unsupported.has(k) && !(persistence.isEmpty(k) && !meta.base[k]));   // an untouched empty slice needn't exist
      if (!ks.length) return;
      const stamps = persistence.updated();
      const batch = ks.map((k) => ({ user_id: user.id, slice: k, data: persistence.read(k), base_at: meta.base[k] || null }));
      const sent = new Map(batch.map((b) => [b.slice, b.data]));
      const { data, error } = await client.from(TABLE).upsert(batch, { onConflict: 'user_id,slice' }).select('slice, updated_at');
      if (user?.id !== uid) return;
      const held = error?.code === '23514' ? newestUnsupported(ks, NEWER, unsupported) : null;
      if (held) {
        unsupported.add(held);
        console.warn(`[sync] this Supabase project doesn’t accept “${held}” yet: re-run supabase/schema.sql (docs/sync-setup.md). It stays on this device until then.`);
        continue;
      }
      if (error) throw error;
      catchUp(); if (!mine()) return;
      const landed = new Map(data.map((r) => [r.slice, norm(r.updated_at)]));
      const rejected = [];
      for (const k of ks) {
        if (!landed.has(k)) rejected.push(k);
        else if (!(meta.base[k] > landed.get(k))) { agree(k, landed.get(k), sent.get(k)); meta.synced[k] = Math.max(meta.synced[k] || 0, stamps[k]); }   // edited again meanwhile → still dirty
      }
      saveMeta();
      if (!rejected.length) continue;
      const { data: rows, error: e2 } = await client.from(TABLE).select('slice, data, updated_at').in('slice', rejected);   // someone else wrote first
      if (user?.id !== uid) return;
      if (e2) throw e2;
      for (const row of rows) takeRow(row);
    }
  }
  /** One sync pass (pull then push), never two at once; a request during a pass queues one more pass. */
  function run() {
    if (!user) return Promise.resolve();
    if (busy) { again = true; return busy; }
    clearTimeout(pushTimer); pushTimer = 0;
    setStatus('syncing');
    busy = (async () => {
      try {
        do { again = false; await pull(); await push(); } while (again);
        lastSynced = Date.now(); setStatus('synced'); lookAtCalendars();
      } catch (e) { offlineOr(e); }
      finally { busy = null; }
    })();
    return busy;
  }
  const schedule = () => { clearTimeout(pushTimer); pushTimer = setTimeout(run, PUSH_DELAY); };
  function offlineOr(e) {
    if (!navigator.onLine || /fetch|network/i.test(e?.message || '')) setStatus('offline', OFFLINE_NOTE);
    else { console.warn('[sync]', e); setStatus('error', friendly(e)); }
  }

  // ---------- live updates ----------
  function subscribe() {
    if (!user || channel) return;
    channel = client.channel(`planner:${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: TABLE, filter: `user_id=eq.${user.id}` },
        (p) => {
          if (busy) { again = true; return; }
          catchUp();
          if (p.new?.slice && meta.base[p.new.slice] === norm(p.new.updated_at)) return;   // this browser's own write
          // One save arrives as one message per slice, in any order. Fetch them together a moment later, so the pad and its
          // post-its always change as a pair. Unsaved work here waits longer: this may be another tab's write, not noted down yet.
          clearTimeout(liveTimer); liveTimer = setTimeout(run, isDirty(p.new?.slice) ? PUSH_DELAY : LIVE_DELAY);
        })
      .subscribe();
  }
  function unsubscribe() { clearTimeout(liveTimer); if (channel) { client.removeChannel(channel); channel = null; } }

  const offLocal = store.on('local-change', () => { if (user) schedule(); });
  const onVisible = () => { if (!document.hidden && user) run(); };
  const onOnline = () => { if (user) run(); };
  const onOffline = () => { if (user) setStatus('offline', OFFLINE_NOTE); };
  const onStorage = (e) => { if (e.key === META_KEY) { readMeta(); setStatus(status, detail); } };   // another tab synced: the panel's count
  const flush = () => { if (user && pushTimer) run(); };
  document.addEventListener('visibilitychange', onVisible);
  addEventListener('online', onOnline);
  addEventListener('offline', onOffline);
  addEventListener('pagehide', flush);
  addEventListener('storage', onStorage);

  const api = {
    state: () => ({ status, detail, email: user?.email || null, lastSynced, calendars: user ? calendars?.state() || null : null, pending: SLICES.filter((k) => isDirty(k) && !unsupported.has(k)).length }),
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    sendCode, verifyCode, signOut,
    syncNow: () => run().then(() => lookAtCalendars(true)),
    /** The signed-in person's id once the saved session is read (null when signed out). */
    async userId() { const { data } = await client.auth.getSession(); return data?.session?.user?.id || null; },
    /** The private course-pages bucket (src/sync/course-pages.js uses it). */
    files: () => client.storage.from(COURSE_BUCKET),
    destroy() { offLocal(); unsubscribe(); document.removeEventListener('visibilitychange', onVisible); removeEventListener('online', onOnline); removeEventListener('offline', onOffline); removeEventListener('pagehide', flush); removeEventListener('storage', onStorage); },
  };
  return api;
}

/** Server timestamps arrive as "…+00:00" (REST) or "… +00" (realtime): compare them as one ISO form. */
const norm = (t) => {
  const iso = String(t).trim().replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00');   // Safari can't parse the realtime form as is
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? String(t) : new Date(ms).toISOString();
};

function friendly(e) {
  const m = String(e?.message || e || '');
  if (/rate limit|too many|security purposes/i.test(m)) return 'Too many tries. Wait a minute, then try again.';
  if (/expired|invalid.*(otp|token)|token.*(invalid|expired)/i.test(m)) return 'That code didn’t work. Check it, or send a new one.';
  if (/signups not allowed|not allowed for otp/i.test(m)) return 'That email can’t sign in here.';
  if (/invalid.*email|email.*invalid/i.test(m)) return 'That email doesn’t look right.';
  if (/fetch|network/i.test(m)) return 'Can’t reach the sync server right now.';
  return m || 'Something went wrong.';
}
