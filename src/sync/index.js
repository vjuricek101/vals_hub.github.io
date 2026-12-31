// Tiny always-loaded entry for sync. The Supabase client (src/sync/sync.js) is only downloaded when this browser is
// signed in, is finishing a sign-in link, or someone opens the planner's data panel — public visitors never load it.
import { AUTH_STORAGE_KEY } from './config.js';

let loading = null;
/** The sync engine (loads it on first call). */
export function getSync() {
  if (!loading) loading = import('./sync.js').then((m) => m.createSync()).then((s) => {
    import('../shots-live.js').then(({ flushShots }) => s.onChange(({ status }) => { if (status === 'synced') flushShots(); }), () => {});   // round 48: screenshots waiting to go up
    return s;
  });
  return loading;
}
/** At boot: start syncing straight away if this browser has a session or just came back from a sign-in link. */
export function bootSync() {
  let signedIn = false;
  try { signedIn = !!localStorage.getItem(AUTH_STORAGE_KEY); } catch { /* private mode */ }
  const returning = /[?&]code=/.test(location.search);
  if (signedIn || returning) getSync().catch((e) => console.warn('[sync] could not start', e?.message || e));
}
