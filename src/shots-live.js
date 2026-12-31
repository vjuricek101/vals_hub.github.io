// The screenshots of this browser (round 48): shots.js on IndexedDB and Val's private storage. When the browser won't keep a
// database (a private window), they last until the page is closed or, signed in, live in the storage.
import { store } from './store.js';
import { AUTH_STORAGE_KEY } from './sync/config.js';
import { createShots, fitSize } from './shots.js';

const NAME = 'hub.v1.shots', T = 'shots';
let opening = null;
const open = () => (opening ||= new Promise((ok, no) => {
  const q = indexedDB.open(NAME, 1); q.onupgradeneeded = () => q.result.createObjectStore(T, { keyPath: 'id' });
  q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); q.onblocked = () => no(new Error('blocked'));
}));
const ask = async (mode, fn) => { const d = await open(); return new Promise((ok, no) => { const tx = d.transaction(T, mode), q = fn(tx.objectStore(T)); tx.oncomplete = () => ok(q.result); tx.onerror = tx.onabort = () => no(tx.error); }); };
const spare = new Map();   // what the database wouldn't take
const db = {
  get: async (id) => spare.get(id) ?? (await ask('readonly', (s) => s.get(id)).catch(() => null)) ?? null,
  put: async (r) => { try { await ask('readwrite', (s) => s.put(r)); spare.delete(r.id); } catch { spare.set(r.id, r); } },
  del: async (id) => { spare.delete(id); await ask('readwrite', (s) => s.delete(id)).catch(() => {}); },
  all: async () => [...await ask('readonly', (s) => s.getAll()).catch(() => []), ...spare.values()],
  clear: async () => { spare.clear(); await ask('readwrite', (s) => s.clear()).catch(() => {}); },
};
async function remote() {
  try {
    if (!navigator.onLine || !localStorage.getItem(AUTH_STORAGE_KEY)) return null;
    const { getSync } = await import('./sync/index.js'), s = await getSync(), uid = await s.userId();
    return uid ? { uid, bucket: s.files() } : null;
  } catch { return null; }
}
export const shots = createShots({ db, remote, used: (id) => store.state.workouts.some((w) => w.shots?.includes(id)) });
export const flushShots = () => shots.flush().catch((e) => console.warn('[screenshots]', e?.message || e));

/** A picture Val picked or pasted, as a JPEG small enough to keep. Throws when it isn't one this browser can read. */
export async function readPicture(file) {
  const pic = await createImageBitmap(file), [w, h] = fitSize(pic.width, pic.height), c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = 'white'; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = 'high'; g.drawImage(pic, 0, 0, w, h); pic.close();
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', .85)); if (!blob) throw new Error('unreadable picture');
  return blob;
}
