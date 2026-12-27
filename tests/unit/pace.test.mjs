// The loop's pacing: node tests/unit/pace.test.mjs (npm run test:unit). A made-up screen: 120 refreshes a second.
import { checker } from './calendar-fixtures.mjs';
const { is, done } = checker();

const VSYNC = 1000 / 120;
let clock = 0, jobs = [], ids = 0, used = -1;
const add = (at, fn) => { jobs.push({ id: ++ids, at, fn }); return ids; };
const drop = (id) => { jobs = jobs.filter((j) => j.id !== id); };
const listeners = {};
Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true });
// like Chrome: asked between two refreshes, it runs at once with the last refresh's time if nothing has drawn for that one yet
globalThis.requestAnimationFrame = (fn) => {
  const n = Math.floor(clock / VSYNC + 1e-6), k = n > used ? n : n + 1;
  return add(Math.max(clock, k * VSYNC), () => { used = k; fn(k * VSYNC); });
};
globalThis.cancelAnimationFrame = drop;
globalThis.setTimeout = (fn, ms) => add(clock + ms, fn);
globalThis.clearTimeout = drop;
globalThis.document = { hidden: false };
globalThis.window = { addEventListener: (k, fn) => { listeners[k] = fn; }, removeEventListener: (k) => { delete listeners[k]; } };
function run(ms) {
  const end = clock + ms;
  for (;;) {
    const j = jobs.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
    if (!j) break;
    drop(j.id); clock = Math.max(clock, j.at); j.fn();
  }
  clock = end;
}

const { createPace, EVERY, SMOOTH, IDLE } = await import('../../src/world/pace.js');
const { createGovernor, TIERS } = await import('../../src/world/quality.js');

/** a little world: its frame() asks for the next one the way world.js does */
function world({ linger = 60000, hears = () => true } = {}) {
  const w = { frames: 0, gap: IDLE, flow: 1, last: 0 };
  w.pace = createPace((now) => {
    const dt = Math.min(.05, (now - w.last) / 1000); w.last = now;
    w.frames++; w.flow = w.pace.flow(dt);
    if (!w.pace.asleep) w.pace.next(now, w.gap);
  }, { linger: () => linger, hears });
  w.pace.wake(); w.pace.soon();
  w.count = (ms) => { const f = w.frames; run(ms); return w.frames - f; };
  return w;
}
const near = (n, want, slack = 2) => Math.abs(n - want) <= slack;

let w = world();
is(near(w.count(1000), 30), true, 'idling: 30 frames a second, not the screen’s 120');
w.gap = SMOOTH; is(near(w.count(1000), 60, 3), true, 'answering the pointer: 60');
w.gap = EVERY; is(near(w.count(1000), 120), true, 'the camera moving: every refresh');
w.pace.dispose();

w = world({ linger: 4000 }); run(3900);
is(w.flow, 1, 'awake until the linger is over');
run(2000); is([w.flow, w.pace.asleep], [0, true], 'then motion glides to a stop');
is(w.count(60000), 0, 'asleep: no frames at all for a minute');
w.pace.soon(); is(w.count(5000), 1, 'asleep, something changed: one frame, then back to sleep');
listeners.pointermove({}); is(near(w.count(1000), 30), true, 'the pointer wakes it');
is(w.flow, 1, 'and time runs at full speed again');
w.pace.dispose(); is(Object.keys(listeners), [], 'dispose takes its listeners away');

w = world({ linger: 4000, hears: (e) => e.onRoom }); run(7000);
listeners.keydown({ onRoom: false }); is(w.count(5000), 0, 'typing on a page leaves the room asleep');
listeners.pointermove({ onRoom: true }); is(w.count(1000) > 25, true, 'touching the room itself wakes it');
w.pace.dispose();

w = world(); run(1000); w.pace.settle(4000); run(7000);
is(w.pace.asleep, true, 'opening a page cuts the room’s long linger short');
w.pace.dispose();
w = world(); run(1000); listeners.blur({}); run(12000);
is(w.pace.asleep, true, 'switching to another app settles it within seconds');
w.pace.dispose();

w = world(); document.hidden = true; w.pace.stop(); is(w.count(5000), 0, 'a hidden tab draws nothing');
w.pace.soon(); is(w.count(5000), 0, 'even when asked'); document.hidden = false; w.pace.dispose();

// the governor (lowers the resolution when frames run slow) must not read a wanted 30 fps as a slow one
const steps = (ms, paced, n = 600) => { let pr = 0; const g = createGovernor(TIERS.high, 1.5, (p) => { pr ||= p; }); for (let i = 0; i < n; i++) g.sample(ms, paced); return pr; };
is(steps(1000 / 30, IDLE), 0, 'idling at 30 on purpose: the resolution stays');
is(steps(50, IDLE), 1.25, 'asked for 30 and only getting 20: step down');
is(steps(30, 0), 1.25, 'a moving camera at 33 fps still steps down');
done();
