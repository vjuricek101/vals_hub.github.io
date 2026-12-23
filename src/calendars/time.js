// Wall-clock time for calendar sync. Everything is worked out in California time, whatever zone the device is in:
// otherwise a phone and a laptop in different zones would keep rewriting each other's blocks.
export const HOME_TZ = 'America/Los_Angeles';

const formats = new Map();
function parts(ms, tz) {
  if (!formats.has(tz)) formats.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }));
  const p = Object.fromEntries(formats.get(tz).formatToParts(ms).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
const utc = (day, min = 0) => { const [y, m, d] = day.split('-').map(Number); return Date.UTC(y, m - 1, d, 0, min); };

/** The California day and minute of the day at this moment. */
export const homeParts = (ms) => parts(ms, HOME_TZ);
/** The moment a clock in `tz` reads this day and minute. */
export function zonedMs(day, min, tz = HOME_TZ) {
  const want = utc(day, min);
  let ms = want;
  for (let i = 0; i < 2; i++) { const p = parts(ms, tz); ms += want - utc(p.day, p.min); }   // twice: the first guess can sit on the other side of a clock change
  return ms;
}
export const addDays = (day, n) => new Date(utc(day) + n * 864e5).toISOString().slice(0, 10);
export const weekday = (day) => new Date(utc(day)).getUTCDay();
