// Pacing: how often the one loop draws, and when it stops (round 40, battery).
//
// The loop used to run at the screen's full rate for ever: 120 full frames a second on a ProMotion Mac, also behind an
// open page. The room only needs that while the camera moves:
//   EVERY   camera moves and crossings               every refresh
//   SMOOTH  answering the pointer, a one-off effect  60 a second
//   IDLE    twinkle, breeze, the skater              30 a second
//   asleep  nobody has touched it for a while        nothing: the last frame stays up and the GPU rests
// Falling asleep is a glide, not a cut: flow (how fast time runs for everything that idles) eases to 0, then the loop
// stops. Input eases it back, and motion carries on from where it stopped.
export const EVERY = 0, SMOOTH = 1000 / 60, IDLE = 1000 / 30;
const INPUT = ['pointermove', 'pointerdown', 'keydown', 'wheel'], QUIET = { passive: true, capture: true };
const AWAY = 5000;                    // another app has the focus: settle soon, unless the pointer comes back over it
const EASE_OUT = 1.2, EASE_IN = .3;   // seconds from full speed to a stop, and back

/**
 * @param frame   the loop's body, called with the refresh time; it asks for the next frame with next()
 * @param linger  () → ms to stay awake after input, here and now
 * @param hears   (event) → does this input wake it?
 */
export function createPace(frame, { linger, hears = () => true }) {
  let raf = 0, timer = 0, until = 0, speed = 1, due = 0;
  // asked between two refreshes, a browser may answer at once with the last one's time: too early, so wait for the next
  const run = (now) => { if (now < due) { raf = requestAnimationFrame(run); return; } raf = due = 0; frame(now); };
  const ask = () => { timer = 0; if (!raf && !document.hidden) raf = requestAnimationFrame(run); };
  const stop = () => { cancelAnimationFrame(raf); clearTimeout(timer); raf = timer = due = 0; };
  const awake = () => performance.now() < until;
  const pace = {
    /** draw at the next refresh (something changed) */
    soon() { clearTimeout(timer); due = 0; ask(); },
    /** draw again `gap` ms after the refresh at `now`. A timer sleeps through the refreshes in between, so they cost nothing;
     *  it ends just before the one we want (5 ms: less than a refresh at 120 Hz, enough for a late timer). */
    next(now, gap) {
      if (raf || timer) return;
      due = gap && now + gap - 5;
      const wait = due - performance.now();
      if (wait > 1) timer = setTimeout(ask, wait); else ask();
    },
    stop,
    /** stay awake for at least `ms` from now */
    wake(ms = linger()) { until = Math.max(until, performance.now() + ms); if (!timer) ask(); },
    /** stay awake for `ms` from now and no longer (arriving somewhere that lingers less) */
    settle(ms = linger()) { until = performance.now() + ms; if (!timer) ask(); },
    /** advance and return the speed of time, 0..1 */
    flow(dt) { speed = Math.min(1, Math.max(0, speed + (awake() ? dt / EASE_IN : -dt / EASE_OUT))); return speed * speed * (3 - 2 * speed); },
    get asleep() { return speed === 0 && !awake(); },
    dispose() { stop(); for (const k of INPUT) window.removeEventListener(k, onInput, QUIET); window.removeEventListener('blur', onBlur); },
  };
  const onInput = (e) => { if (hears(e)) pace.wake(); };
  const onBlur = () => { if (awake()) pace.settle(Math.min(AWAY, linger())); };
  for (const k of INPUT) window.addEventListener(k, onInput, QUIET);
  window.addEventListener('blur', onBlur);
  return pace;
}
