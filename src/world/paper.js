// The room's live paper: the to-do easel board, the open notepad and the big wall calendar.
// Each is one 2D canvas → CanvasTexture, redrawn only when the store changes (store.on('tasks')), the day
// rolls over, or the web fonts arrive. Nothing here runs per frame.
//   • easel board: Val's OPEN sticky notes (store.state.tasks, done ones left off), placed by each task's x/y on
//     the planner board, so the room and #planner/today agree. Notes are tilted by a hash of the id, pinned,
//     with a short down-right shadow (moon key is upper-left).
//   • notepad: left page = the date + next hard deadline; right page = today's list, done ones ticked + struck.
//   • calendar: this month from store.now(), today ringed in ember, deadline days marked in lantern gold with a
//     short label, and a "coming up" strip with the next three deadlines (most of them fall next month).
// Colours: the brief's tokens + the sticky-note tokens from tokens.css. Fonts: Fraunces / Manrope / Caveat with
// local fallbacks (the Google Fonts link is optional).
import * as THREE from 'three';

export const TOK = {
  night0: '#060a18', night1: '#0c1430', night2: '#18214a', dusk: '#3b2b5e', duskGlow: '#c79ac4', frost: '#cdd8ec',
  frostDim: '#8e9bb8', lantern: '#f5c46a', ember: '#e88f4a', starlight: '#fff3d2', sepia: '#8a7d72', sepiaDeep: '#3a332f', cream: '#fbe7b5',
};
const NOTE = { butter: '#fbe9a6', rose: '#f6c9cf', sage: '#cfe3c4', sky: '#c9dcf2', lilac: '#dcd0f2', blush: '#f4cbd9', berry: '#f4cbd9', peach: '#f8d6bd' };
const HAND = '"Caveat", "Bradley Hand", "Segoe Print", "Comic Sans MS", cursive';
const UI = '"Manrope", "Avenir Next", "Segoe UI", system-ui, sans-serif';
const DISPLAY = '"Fraunces", Georgia, "Times New Roman", serif';
const DAY = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTH = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const hashStr = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; };
function tex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const nowOf = (store) => (store?.now ? store.now() : new Date());
const clock = (d) => { const h = d.getHours(), m = d.getMinutes(), ap = h < 12 ? 'am' : 'pm'; return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${ap}`; };

/** wrap text into at most maxLines lines that fit maxW (last line ellipsised) */
function wrap(g, text, maxW, maxLines) {
  const words = String(text).split(/\s+/), lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (g.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; let l = lines[maxLines - 1]; while (l && g.measureText(l + '…').width > maxW) l = l.slice(0, -1); lines[maxLines - 1] = l.trimEnd() + '…'; }
  return lines;
}
/** paper grain: a few hundred faint specks, seeded so redraws match */
function grain(g, w, h, seed = 3, n = 900, dark = '58,51,47') {
  let s = seed * 9973; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${dark},${(.015 + r() * .035).toFixed(3)})`; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
}

// ------------------------------------------------------------------ easel board (sticky notes)
export function createTodoBoard(store, { w = 1024, h = 820 } = {}) {
  const c = mk(w, h), g = c.getContext('2d'), texture = tex(c);
  // cork, painted once
  const cork = mk(w, h), cg = cork.getContext('2d');
  cg.fillStyle = '#b98f63'; cg.fillRect(0, 0, w, h);
  { let s = 11; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 9000; i++) { const v = r(); cg.fillStyle = v < .5 ? `rgba(58,40,24,${(.05 + r() * .12).toFixed(3)})` : `rgba(251,231,181,${(.04 + r() * .1).toFixed(3)})`; cg.beginPath(); cg.arc(r() * w, r() * h, .8 + r() * 2.4, 0, Math.PI * 2); cg.fill(); }
    const vg = cg.createRadialGradient(w * .45, h * .4, h * .2, w * .5, h * .5, h * .85); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(40,24,12,.28)'); cg.fillStyle = vg; cg.fillRect(0, 0, w, h); }
  function draw() {
    const tasks = (store?.state?.tasks || []).filter((t) => !t.done);
    g.drawImage(cork, 0, 0);
    // header strip of masking tape with the title
    g.save(); g.translate(w * .5, 54); g.rotate(-.015);
    g.fillStyle = 'rgba(251,231,181,.92)'; g.fillRect(-170, -30, 340, 60);
    g.fillStyle = TOK.sepiaDeep; g.font = `700 52px ${HAND}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('to-do', 0, 2);
    g.restore();
    if (!tasks.length) {
      g.fillStyle = 'rgba(255,243,210,.9)'; g.font = `700 92px ${HAND}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('all clear ✓', w / 2, h * .55); texture.needsUpdate = true; return;
    }
    const nw = 268, nh = 250, list = tasks.slice(0, 6);
    list.forEach((t, i) => {
      // planner x/y (0..1 of its board) → this board; fall back to a 3 × 2 grid
      const gx = (i % 3) / 3 + .02, gy = Math.floor(i / 3) * .44;
      const ux = Number.isFinite(t.x) ? Math.min(1, t.x / .8) : gx, uy = Number.isFinite(t.y) ? Math.min(1, t.y / .62) : gy;
      const x = 40 + ux * (w - nw - 80), y = 112 + uy * (h - nh - 150);
      const rot = (hashStr(t.id) - .5) * .16;
      g.save(); g.translate(x + nw / 2, y + nh / 2); g.rotate(rot);
      g.fillStyle = 'rgba(30,16,8,.32)'; g.fillRect(-nw / 2 + 9, -nh / 2 + 12, nw, nh);         // shadow falls down-right
      g.fillStyle = NOTE[t.color] || NOTE.butter; g.fillRect(-nw / 2, -nh / 2, nw, nh);
      const sh = g.createLinearGradient(0, -nh / 2, 0, nh / 2); sh.addColorStop(0, 'rgba(255,255,255,.18)'); sh.addColorStop(.7, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(58,40,24,.12)');
      g.fillStyle = sh; g.fillRect(-nw / 2, -nh / 2, nw, nh);
      g.fillStyle = TOK.sepiaDeep; g.font = `700 50px ${HAND}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      wrap(g, t.text, nw - 40, 4).forEach((ln, k) => g.fillText(ln, -nw / 2 + 20, -nh / 2 + 70 + k * 48));
      // pin
      g.fillStyle = 'rgba(30,16,8,.35)'; g.beginPath(); g.arc(5, -nh / 2 + 22, 12, 0, Math.PI * 2); g.fill();
      g.fillStyle = TOK.ember; g.beginPath(); g.arc(0, -nh / 2 + 16, 12, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,243,210,.7)'; g.beginPath(); g.arc(-4, -nh / 2 + 12, 4, 0, Math.PI * 2); g.fill();
      g.restore();
    });
    if (tasks.length > list.length) { g.fillStyle = TOK.starlight; g.font = `700 44px ${HAND}`; g.textAlign = 'right'; g.fillText(`+${tasks.length - list.length} more`, w - 40, h - 30); }
    texture.needsUpdate = true;
  }
  draw();
  return { canvas: c, texture, draw };
}

// ------------------------------------------------------------------ notepad (two pages)
export function createNotepad(store, { w = 512, h = 680 } = {}) {
  const L = mk(w, h), R = mk(w, h), lg = L.getContext('2d'), rg = R.getContext('2d');
  const left = tex(L), right = tex(R);
  function page(g, side) {
    g.fillStyle = TOK.starlight; g.fillRect(0, 0, w, h);
    const gut = g.createLinearGradient(side === 'left' ? w : 0, 0, side === 'left' ? w - 70 : 70, 0);
    gut.addColorStop(0, 'rgba(58,51,47,.22)'); gut.addColorStop(1, 'rgba(58,51,47,0)'); g.fillStyle = gut; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(142,155,184,.45)'; g.lineWidth = 2;
    for (let y = 120; y < h - 20; y += 46) { g.beginPath(); g.moveTo(26, y); g.lineTo(w - 26, y); g.stroke(); }
    grain(g, w, h, side === 'left' ? 5 : 6, 500);
  }
  function draw() {
    const s = store?.state || {}, now = nowOf(store), tasks = s.tasks || [];
    // left: date + next deadline + a moon doodle
    page(lg, 'left');
    lg.fillStyle = TOK.sepiaDeep; lg.font = `700 64px ${HAND}`; lg.textBaseline = 'alphabetic'; lg.textAlign = 'left';
    lg.fillText(`${DAY[now.getDay()]} · ${MON[now.getMonth()]} ${now.getDate()}`, 34, 98);
    const next = [...(s.deadlines || [])].filter((d) => !d.done && new Date(d.due) > now).sort((a, b) => new Date(a.due) - new Date(b.due))[0];
    lg.font = `700 40px ${HAND}`; lg.fillStyle = TOK.sepia; lg.fillText('next deadline', 34, 156);
    if (next) {
      const due = new Date(next.due); lg.fillStyle = TOK.sepiaDeep; lg.font = `700 46px ${HAND}`;
      wrap(lg, next.title, w - 70, 2).forEach((ln, k) => lg.fillText(ln, 34, 202 + k * 46));
      lg.fillStyle = TOK.ember; lg.font = `700 40px ${HAND}`; lg.fillText(`${DAY[due.getDay()]} ${MON[due.getMonth()]} ${due.getDate()} · ${clock(due)}`, 34, 300);
    }
    lg.strokeStyle = TOK.lantern; lg.lineWidth = 4; lg.lineCap = 'round';
    lg.beginPath(); lg.arc(w - 110, h - 120, 44, Math.PI * .3, Math.PI * 1.7); lg.arc(w - 128, h - 126, 36, Math.PI * 1.6, Math.PI * .4, true); lg.stroke();
    left.needsUpdate = true;
    // right: the list
    page(rg, 'right');
    rg.fillStyle = TOK.sepiaDeep; rg.font = `700 64px ${HAND}`; rg.textAlign = 'left'; rg.fillText('to-do', 40, 98);
    const open = tasks.filter((t) => !t.done).length;
    rg.font = `700 40px ${HAND}`; rg.fillStyle = TOK.sepia; rg.textAlign = 'right'; rg.fillText(open ? `${open} open` : 'all done ✓', w - 36, 98); rg.textAlign = 'left';
    tasks.slice(0, 11).forEach((t, i) => {
      const y = 158 + i * 46;
      rg.strokeStyle = TOK.sepiaDeep; rg.lineWidth = 3; rg.strokeRect(40, y - 28, 26, 26);
      if (t.done) { rg.strokeStyle = TOK.ember; rg.lineWidth = 5; rg.beginPath(); rg.moveTo(43, y - 16); rg.lineTo(52, y - 5); rg.lineTo(72, y - 36); rg.stroke(); }
      rg.fillStyle = t.done ? TOK.sepia : TOK.sepiaDeep; rg.font = `700 40px ${HAND}`;
      const ln = wrap(rg, t.text, w - 130, 1)[0]; rg.fillText(ln, 84, y - 2);
      if (t.done) { rg.strokeStyle = 'rgba(58,51,47,.6)'; rg.lineWidth = 3; rg.beginPath(); rg.moveTo(82, y - 14); rg.lineTo(86 + rg.measureText(ln).width, y - 16); rg.stroke(); }
    });
    right.needsUpdate = true;
  }
  draw();
  return { left, right, draw };
}

// ------------------------------------------------------------------ wall calendar (this month)
export function createCalendar(store, { w = 840, h = 1024 } = {}) {
  const c = mk(w, h), g = c.getContext('2d'), texture = tex(c);
  let drawnFor = '';
  function draw() {
    const s = store?.state || {}, now = nowOf(store), Y = now.getFullYear(), M = now.getMonth();
    drawnFor = `${Y}-${M}-${now.getDate()}`;
    const deadlines = (s.deadlines || []).map((d) => ({ ...d, at: new Date(d.due) })).sort((a, b) => a.at - b.at);
    g.fillStyle = TOK.starlight; g.fillRect(0, 0, w, h); grain(g, w, h, 9, 1400);
    // header
    g.fillStyle = TOK.sepiaDeep; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.font = `500 112px ${DISPLAY}`; g.fillText(MONTH[M], 56, 150);
    g.font = `600 34px ${UI}`; g.fillStyle = TOK.sepia; g.textAlign = 'right'; g.fillText(String(Y), w - 56, 150);
    g.fillStyle = TOK.lantern; g.fillRect(56, 176, w - 112, 5);
    // weekdays
    const gx = 50, gw = w - 100, cw = gw / 7, top = 240, ch = 96;
    g.font = `700 26px ${UI}`; g.fillStyle = TOK.sepia; g.textAlign = 'center';
    ['s', 'm', 't', 'w', 't', 'f', 's'].forEach((d, i) => g.fillText(d, gx + cw * (i + .5), top - 12));
    const first = new Date(Y, M, 1).getDay(), days = new Date(Y, M + 1, 0).getDate();
    g.strokeStyle = 'rgba(138,125,114,.28)'; g.lineWidth = 2;
    for (let r = 0; r <= 6; r++) { g.beginPath(); g.moveTo(gx, top + r * ch); g.lineTo(gx + gw, top + r * ch); g.stroke(); }
    for (let d = 1; d <= days; d++) {
      const i = d - 1 + first, col = i % 7, row = Math.floor(i / 7), x = gx + col * cw, y = top + row * ch;
      const due = deadlines.filter((k) => k.at.getFullYear() === Y && k.at.getMonth() === M && k.at.getDate() === d);
      const past = d < now.getDate();
      const open = due.filter((k) => !k.done);
      if (open.length) {   // lantern wash + label
        g.fillStyle = 'rgba(245,196,106,.42)'; g.beginPath(); g.roundRect(x + 5, y + 6, cw - 10, ch - 12, 12); g.fill();
        g.fillStyle = TOK.sepiaDeep; g.font = `700 19px ${UI}`; g.textAlign = 'left';
        g.fillText(wrap(g, open[0].title.replace(/^.*·\s*/, ''), cw - 18, 1)[0], x + 10, y + ch - 14);
      } else if (due.length) {   // round 31: all crossed off: no wash, the label faded with a line through it
        g.fillStyle = 'rgba(58,51,47,.42)'; g.font = `700 19px ${UI}`; g.textAlign = 'left';
        const t = wrap(g, due[0].title.replace(/^.*·\s*/, ''), cw - 18, 1)[0], tw = g.measureText(t).width;
        g.fillText(t, x + 10, y + ch - 14); g.fillRect(x + 10, y + ch - 21, tw, 2);
      }
      g.font = `600 36px ${UI}`; g.textAlign = 'left'; g.fillStyle = past ? 'rgba(58,51,47,.38)' : TOK.sepiaDeep;
      g.fillText(String(d), x + 12, y + 44);
      if (d === now.getDate()) {   // today: a hand-drawn ember ring
        g.strokeStyle = TOK.ember; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath();
        g.ellipse(x + 33, y + 31, 30, 26, -.1, .2, Math.PI * 2 + .05); g.stroke();
      }
    }
    // coming up
    const up = deadlines.filter((k) => !k.done && k.at > now).slice(0, 3), by = top + 6 * ch + 52;
    g.fillStyle = TOK.sepia; g.font = `700 26px ${UI}`; g.textAlign = 'left'; g.fillText('coming up', 56, by);
    up.forEach((k, i) => {
      const y = by + 46 + i * 44, days2 = Math.ceil((k.at - now) / 864e5);
      g.fillStyle = TOK.ember; g.beginPath(); g.arc(66, y - 9, 7, 0, Math.PI * 2); g.fill();
      g.fillStyle = TOK.sepiaDeep; g.font = `600 28px ${UI}`;
      g.fillText(`${MON[k.at.getMonth()]} ${k.at.getDate()}`, 86, y);
      g.fillText(wrap(g, k.title, w - 380, 1)[0], 210, y);
      g.fillStyle = TOK.sepia; g.textAlign = 'right'; g.fillText(days2 <= 1 ? 'tomorrow' : `${days2} days`, w - 56, y); g.textAlign = 'left';
    });
    texture.needsUpdate = true;
  }
  draw();
  return { canvas: c, texture, draw, get stale() { const n = nowOf(store); return drawnFor !== `${n.getFullYear()}-${n.getMonth()}-${n.getDate()}`; } };
}
