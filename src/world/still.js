// The world without WebGL: the room's still picture in place of the 3D, with the same API as createWorld() so the
// pond, the landing and the pages work unchanged. Used when the browser can't make a WebGL context (old devices,
// graphics turned off, a blocked GPU) or with ?webgl=0 (debug, tests). The pond is a 2D canvas and still runs here.
export function createStillWorld(host, { pond = null, reduced = false } = {}) {
  document.documentElement.classList.remove('room-poster');
  if (pond) pond.visible = false;   // no 3D pond to texture: the pond only runs as the landing (which ignores this flag)
  const still = document.createElement('div'); still.className = 'world-still'; still.setAttribute('aria-hidden', 'true');
  host.appendChild(still);

  // the one loop, for the pond and the ice (no 3D to draw)
  const tickers = new Set();
  let raf = 0, last = performance.now(), station = 'hub', covered = false;
  function frame(now) {
    raf = 0;
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
    for (const fn of tickers) { try { fn(dt, now); } catch (e) { console.error(e); } }
    if (tickers.size && !reduced && !document.hidden) raf = requestAnimationFrame(frame);
  }
  function invalidate() { if (!raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  const slow = reduced ? setInterval(invalidate, 1000) : 0;   // reduced motion: a slow cadence, like world.js
  const onVis = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else invalidate(); };
  document.addEventListener('visibilitychange', onVis);

  /** panels grow from the middle of the screen (there are no 3D anchors to grow from) */
  function rectFor(s) {
    const r = host.getBoundingClientRect();
    if (s === 'pond') return new DOMRect(r.left, r.top, r.width, r.height);
    return new DOMRect(r.left + r.width * .4, r.top + r.height * .4, r.width * .2, r.height * .2);
  }

  return {
    go(next) { station = next; return Promise.resolve(); },
    rectFor,
    tick(fn) { tickers.add(fn); invalidate(); return () => tickers.delete(fn); },
    setIce() {}, setPond() {}, setPondSize() {}, skip() {}, scrub() { return false; }, syncPond() {},
    setCovered(on) { covered = !!on; },
    get covered() { return covered; },
    get hand() { return station === 'pond' ? 1 : 0; },
    get station() { return station; },
    get moving() { return false; },
    get pondVisible() { return false; },
    get quality() { return { tier: 'none', pr: 0 }; },
    get lost() { return false; },
    renderer: { domElement: still },   // the landing fades/scales "the world canvas": here, the still
    invalidate, stats: { frames: 0, ms: 0 },
    dispose() { cancelAnimationFrame(raf); clearInterval(slow); document.removeEventListener('visibilitychange', onVis); still.remove(); },
  };
}
