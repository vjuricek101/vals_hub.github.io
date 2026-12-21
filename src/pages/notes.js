// Notes desk — fluted-glass class folders, each holding the course page and a table-style formula sheet.
// Owns: notes.js, notes.css. Content paraphrased from Val's course pages.
import './notes.css';
import { store } from '../store.js';
import SHEETS from './notes-sheets.js'; // round 9: EE 272, PHYS 41, EE 102A formula sheets
import { linksDocHTML, wireLinksDoc, linksLabel, linksCount } from './notes-links.js';
import { getSync } from '../sync/index.js';
import { AUTH_STORAGE_KEY } from '../sync/config.js';
import { openCoursePage } from '../sync/course-pages.js';

/* ------------------------------------------------------------------ content (sample) */
// round 11: a class folder holds just two things: the course page and the formula sheet (the sample notes are gone)

const FORMULAS = {
  cs217: [
    { tag: 'L1', title: '1. What is a roofline?', chips: 'BANDWIDTH · COMPUTE', rows: [
      { name: 'Arithmetic intensity', formula: 'AI = FLOPs ÷ bytes<sub>DRAM</sub>', intuition: 'How much math each byte you fetch buys you.', application: 'Classify a kernel before optimizing it.', example: 'Decode GEMM (M = 1) → AI ≈ 1 FLOP/B.' },
      { name: 'Attainable throughput', formula: 'P = min(P<sub>peak</sub>, BW × AI)', intuition: 'A slanted memory roof meets a flat compute roof.', application: 'Predict the FLOP/s a kernel can actually reach.', example: 'A100: min(312, 1.935 × 50) = 96.8 TF → 31% of peak.' },
      { name: 'Ridge point', formula: 'AI<sub>ridge</sub> = P<sub>peak</sub> ÷ BW', intuition: 'Machine balance: left of it you are memory-bound.', application: 'Decide whether more FLOPs would help at all.', example: 'A100 FP16: 312 ÷ 1.935 ≈ 161 FLOP/B.' },
      { name: 'GEMM intensity', formula: 'AI = MNK ÷ (MK + KN + MN)', intuition: 'Reuse grows with all three dims; bytes count each matrix once.', application: 'Place a layer on the roofline (FP16: FLOPs = 2MNK, bytes = 2·(…)).', example: 'M = K = 2048, N = 6144 → AI ≈ 878 > 161, compute-bound.', warn: 'Low precision moves the ridge right, so more layers turn memory-bound.' },
    ], therefore: 'a kernel reaches peak only right of the ridge; batching (M) is the main lever that moves it there.' },
    { tag: 'L4', title: '2. Linear quantization', chips: 'INT8 · SCALE · ZERO-POINT', rows: [
      { name: 'Affine mapping', formula: 'r = S (q − Z)', intuition: 'An integer grid, stretched by S and shifted by Z.', application: 'Dequantize, or reason about rounding error.', example: 'Error ≤ S/2 inside the range; values outside clip.' },
      { name: 'Scale', formula: 'S = (r<sub>max</sub> − r<sub>min</sub>) ÷ (q<sub>max</sub> − q<sub>min</sub>)', intuition: 'Step size between neighbouring representable values.', application: 'Pick from the calibration range.', example: '−5…10 in INT8: S = 15/255 ≈ 0.0588.' },
      { name: 'Zero-point', formula: 'Z = round(q<sub>min</sub> − r<sub>min</sub> ÷ S)', intuition: 'Which integer stands for real 0.', application: 'Asymmetric activations (ReLU outputs, softmax).', example: 'round(−128 + 5/0.0588) = −43 ✓' },
      { name: 'Symmetric', formula: 'Z = 0, S = max|r| ÷ 127', intuition: 'No cross terms: WX ≈ s<sub>W</sub>s<sub>X</sub>·W<sub>int</sub>X<sub>int</sub>.', application: 'Weights.', example: 'W = [0.45, −1.1, 0.82, −0.05] → q = [52, −127, 95, −6].', warn: 'Asymmetric W adds a data-dependent z<sub>W</sub>·X term per output.' },
      { name: 'Requantize', formula: 'S ≈ K ÷ 2<sup>s</sup>', intuition: 'Multiply and shift instead of divide.', application: 'Rescale INT32 accumulators back to INT8.', example: '79 / 2<sup>6</sup> = 1.234375 for 1.2346 (0.016% off).' },
    ], therefore: 'symmetric weights, zero-points folded into a precomputed bias, and a wide integer multiply-and-shift.' },
    { tag: 'L5', title: '3. Systolic arrays & efficiency', chips: 'REUSE · ENERGY · DECODE', rows: [
      { name: 'Per cycle', formula: 'D² MACs · D reads · D writes', intuition: 'Operands pulse between neighbours, not back to SRAM.', application: 'Size a weight-stationary array.', example: 'D = 256: 65,536 MACs from 256 reads → 256 : 1 reuse.' },
      { name: 'Utilization', formula: 'U = mapping efficiency × activity', intuition: 'Idle PEs (shape) times stalled PEs (memory).', application: 'Estimate real throughput on a given layer.', example: '4×4 array, 8×2 · 2×8 → only 2 of 4 rows busy → 50%.' },
      { name: 'Energy', formula: 'E = P × t,  TOPS/W = 1 ÷ (pJ/op)', intuition: 'Finishing faster can save energy even at higher power.', application: 'Compare accelerators on energy per task.', example: '1 TOPS/W ⇔ 1 pJ per op.' },
      { name: 'Decode latency', formula: 'ITL ≅ (Model + B·KV$) ÷ BW', intuition: 'Every token streams the weights and the cache.', application: 'Tokens/s for LLM inference (per user: 1 ÷ ITL).', example: '2 GB of weights at 2 TB/s → ≈ 1 ms per token.' },
    ], therefore: 'reuse (D², batching) and fewer bytes per op are what turn peak numbers into delivered work.' },
  ],
  ee180: [
    { tag: 'L5', title: '1. CPU time & Amdahl', chips: 'PERFORMANCE · SPEEDUP', rows: [
      { name: 'CPU time', formula: 'T = IC × CPI × T<sub>clk</sub> = IC × CPI ÷ f', intuition: 'Three levers; only their product is time.', application: 'Compare two designs running the same program.', example: 'A: 10 ns × 2.0 = 20 ns/instr; B: 20 ns × 1.2 = 24 → A is 1.2× faster.' },
      { name: 'Average CPI', formula: 'CPI = Σ CPI<sub>i</sub> · C<sub>i</sub> ÷ IC', intuition: 'Weighted average over instruction classes.', application: 'Turn an instruction mix into cycles.', example: 'Counts (2,1,2), CPIs 1/2/3 → 10 cycles ÷ 5 = 2.0.', warn: 'MIPS can rise while run time gets longer — never rank by MIPS.' },
      { name: 'Amdahl’s law', formula: 'S = 1 ÷ ((1 − f) + f ÷ s)', intuition: 'Only the improved fraction shrinks.', application: 'Is speeding up this part worth it?', example: 'f = 0.8, s = 16 → 1 ÷ (0.2 + 0.05) = 4×.' },
      { name: 'Ceiling', formula: 'S<sub>max</sub> = 1 ÷ (1 − f)', intuition: 'The untouched part caps everything.', application: 'Bound any optimization before starting.', example: 'f = 0.8 → 5× at most; no finite s reaches it.' },
      { name: 'Dynamic power', formula: 'P ≈ ½ · C · V² · f', intuition: 'V² is why voltage scaling mattered so much.', application: 'Explain the power wall and the move to multicore.', example: 'Halve V at the same f → ¼ the dynamic power.' },
    ], therefore: 'spend effort where the time goes — IC, CPI and clock trade off, and only their product predicts time.' },
    { tag: 'L8', title: '2. Pipelining & hazards', chips: 'THROUGHPUT · HAZARDS', rows: [
      { name: 'Cycles for n instr', formula: 'cycles = k + n − 1', intuition: 'Fill the pipe once, then one finishes per cycle.', application: 'Pipelined run time for a short sequence.', example: '3 × lw, k = 5: 7 cycles × 10 ns = 70 ns (vs 120 ns).' },
      { name: 'Clock period', formula: 'T<sub>clk</sub> = max(stage) + t<sub>reg</sub>', intuition: 'The slowest stage sets the beat.', application: 'Balance stages.', example: '10/5/10/10/5 ns → 10 ns (ideal 40/5 = 8).' },
      { name: 'Speedup', formula: 'S → T<sub>single</sub> ÷ T<sub>clk,pipe</sub> ≤ k', intuition: 'Throughput improves; latency doesn’t.', application: 'Long instruction streams.', example: '1003 instr: 40,120 ÷ 10,070 ns ≈ 3.98×.', warn: 'Each instruction’s latency gets longer: 40 → 50 ns.' },
      { name: 'Forwarding', formula: 'EX/MEM @ 1 · MEM/WB @ 2', intuition: 'Grab the result before write-back.', application: 'ALU-to-ALU dependencies.', example: 'Check RegWrite = 1 and rd ≠ $0; newest value wins.' },
      { name: 'Load-use stall', formula: 'ID/EX.MemRead ∧ ID/EX.rt ∈ {IF/ID.rs, IF/ID.rt}', intuition: 'Load data exists only after MEM.', application: 'Hazard unit inserts one bubble.', example: 'lw $2 … then and $4,$2,$5 → 1 stall, then forward.' },
    ], therefore: 'ideal speedup equals the stage count; imbalance, register overhead and hazards eat into it.' },
    { tag: 'L11', title: '3. Caches & AMAT', chips: 'LOCALITY · MISS PENALTY', rows: [
      { name: 'Address split', formula: 'offset = log₂B,  index = log₂(C ÷ (B·A)),  tag = rest', intuition: 'Block size, then set count, then whatever is left.', application: 'Find where an address lives.', example: '64 KB, 16 B blocks, direct-mapped → 16 | 12 | 4.' },
      { name: 'AMAT', formula: 'AMAT = H + m × P', intuition: 'Average cost of one access.', application: 'Compare cache designs.', example: '1 + 0.05 × 20 = 2 cycles.', warn: 'A slower hit can stretch the clock — AMAT alone can mislead.' },
      { name: 'Two-level', formula: 'H₁ + m₁ (H₂ + m₂ · P<sub>mem</sub>)', intuition: 'L2 only shortens L1’s miss penalty.', application: 'Keep L1 small and fast, L2 big.', example: '1 + 0.05 (10 + 0.2 × 100) = 2.5 cycles.' },
      { name: 'CPI with misses', formula: 'CPI = CPI<sub>base</sub> + Σ refs/instr × m × P', intuition: 'Memory stalls add straight onto CPI.', application: 'Cost of misses in run time.', example: '4 + 1 × 0.05 × 12 + 0.33 × 0.10 × 12 ≈ 5.0.' },
    ], therefore: 'a lower base CPI or a faster clock makes the same misses cost more.' },
  ],
  ee292a: [
    { tag: 'LAB2', title: '1. Slack & the clock', chips: 'TIMING · SLACK', rows: [
      { name: 'Slack', formula: 'slack = t<sub>required</sub> − t<sub>arrival</sub>', intuition: 'How early the signal shows up.', application: 'Read timing.rpt.', example: '25 − 22 = +3 ns.' },
      { name: 'Setup slack', formula: 'T<sub>clk</sub> − (t<sub>clk→q</sub> + t<sub>comb</sub> + t<sub>setup</sub>)', intuition: 'Launch, travel, land before the next edge.', application: 'Hand-check one flop-to-flop path.', example: '25 − (0.4 + 22.1 + 0.5) = +2.0 ns.' },
      { name: 'Meets timing', formula: 'worst slack ≥ 0', intuition: 'The slowest path decides for the whole chip.', application: 'Find the minimum legal period.', example: 'Sweep 20–50 ns, keep the smallest T with WNS ≥ 0.', warn: 'Negative slack = a flop can capture the wrong value. A functional bug.' },
      { name: 'Frequency', formula: 'f = 1 ÷ T', intuition: 'Period and frequency are the same knob.', application: 'Report clock speed.', example: '25 ns → 40 MHz.' },
    ], therefore: 'the fastest legal clock is the smallest period at which the worst path still has slack ≥ 0.' },
    { tag: 'LAB2', title: '2. Clock tree & skew', chips: 'CTS · SKEW · POWER', rows: [
      { name: 'Skew', formula: 'skew = t<sub>clk,capture</sub> − t<sub>clk,launch</sub>', intuition: 'A late capture edge gives the data extra time.', application: 'Why CTS changes slack.', example: 'Before CTS 0 / 20 / 50 ps → after 30 / 32 / 31 ps.' },
      { name: 'Slack with skew', formula: '(T + t<sub>capture</sub>) − (t<sub>launch</sub> + d)', intuition: 'Shift each edge by when it really arrives.', application: 'Re-check a path after CTS.', example: '(25 + 0.05) − (0 + 24.0) = +1.05 ns.' },
      { name: 'Dynamic power', formula: 'P ≈ α · C · V² · f', intuition: 'Faster clock → more switching per second.', application: 'Area/power vs period plot.', example: 'Halve T with the same cells → ≈ 2× power.', warn: 'Near the limit area climbs too: tools upsize cells and add buffers.' },
    ], therefore: 'CTS makes the reports realistic but adds area and power, and it can shift the minimum period.' },
    { tag: 'LAB4', title: '3. Hitting the PPA target', chips: 'POWER × AREA', rows: [
      { name: 'Score', formula: 'minimize P × A', intuition: 'Power and area both count, equally.', application: 'Rank Lab 4 configurations.', example: 'Report ≥ 3 configs with T, slack, P, A, P×A.' },
      { name: 'Window', formula: '0 ns < worst slack < 1 ns', intuition: 'Slack above 1 ns means the clock is too loose.', application: 'Tune T until slack lands inside.', example: 'Slack 1.4 ns → shorten T by ~0.5 ns and rerun.' },
      { name: 'Effort knobs', formula: 'SYN_{GENERIC, MAP, OPT}_EFFORT ∈ {low, medium, high}', intuition: 'Opt effort usually moves slack the most.', application: 'Buy timing without bloating area.', example: 'Lab 3: T = 25 ns, CTS on, one knob at a time.' },
      { name: 'Rerun loop', formula: 'design_knobs.tcl → Genus → Innovus → .rpt', intuition: 'Architecture is fixed after Stratus.', application: 'Every experiment.', example: 'Never rerun Stratus for a knob change.' },
    ], therefore: 'pick the effort settings with the best timing per area first, then tune the clock into the 0–1 ns window.' },
  ],
};

store.state.formulas = { ...FORMULAS, ...SHEETS, ...(store.state.formulas || {}) };

/* ------------------------------------------------------------------ helpers */
const TONES = ['lavender', 'sky', 'mint', 'peach', 'rose'];
const sheetFor = (cid) => store.state.formulas[cid] || [];
const courseById = (cid) => store.state.courses.find((c) => c.id === cid);

// UI state survives sub switches (and remounts) for the session. ui.note[course] = 'page' (the course page) or 'sheet'.
const ui = { course: null, note: {}, block: {}, pane: 'list', lastSub: null };

/* ------------------------------------------------------------------ full course pages (copied by tools/sync-courses.sh) */
const CONTENT = new URL(`${import.meta.env.BASE_URL}content/`, location.href); // served by the dev server only (vite.config.js)
const pageUrl = (cid) => new URL(`${cid}/${cid}_coursepage.html`, CONTENT).href;
const SYNC_CMD = 'npm run sync';
const haveCopy = new Map(); // course id → Promise<true | false | 'down'>; only a found copy is cached, so a later sync shows up on remount
/** Live site: the page from Val's private storage when Val is signed in (src/sync/course-pages.js). Visitors never
 *  load the sync code: without a saved session this answers 'signed-out' straight away. */
function privatePage(cid) {
  let signedIn = false;
  try { signedIn = !!localStorage.getItem(AUTH_STORAGE_KEY); } catch { /* private mode */ }
  if (!signedIn) return Promise.resolve({ state: 'signed-out' });
  return getSync().then((s) => openCoursePage(s, cid)).catch(() => ({ state: 'error' }));
}
/** Where course `cid`'s page comes from: the dev server's content/ copy, or (live) Val's private storage. */
const loadPage = (cid) => (import.meta.env.DEV
  ? checkCopy(cid).then((ok) => (ok === true ? { state: 'ok', url: pageUrl(cid) } : { state: ok === 'down' ? 'down' : 'missing' }))
  : privatePage(cid));
function checkCopy(cid) {
  if (!import.meta.env.DEV) return Promise.resolve(false);   // course pages are never published: no request, no 404
  if (haveCopy.has(cid)) return haveCopy.get(cid);
  // 'down' = the request itself failed (the local server was stopped), which is not the same as a missing copy
  const p = fetch(pageUrl(cid), { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok, () => 'down');
  p.then((ok) => { if (ok !== true) haveCopy.delete(cid); });
  haveCopy.set(cid, p);
  return p;
}

/* ------------------------------------------------------------------ folder positions (per viewer; optional) */
const POS_KEY = 'val.notes.folders.v3'; // v3: shelf became 3 a row, so old offsets would scatter the folders
// one set of positions per shelf layout: 'row' (side by side) and 'col' (stacked, phone) — a desktop arrangement
// would only pile the folders on top of each other in a single column
function loadPos() {
  const out = { row: {}, col: {} };
  try {
    const raw = JSON.parse(localStorage.getItem(POS_KEY) || '{}') || {};
    for (const lay of ['row', 'col']) {
      for (const [k, v] of Object.entries(raw[lay] && typeof raw[lay] === 'object' ? raw[lay] : {})) {
        if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) out[lay][k] = { x: v.x, y: v.y, z: Number.isFinite(v.z) ? v.z : 0 };
      }
    }
  } catch { /* unreadable or blocked: start tidy */ }
  return out;
}
function savePos() { try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch { /* private window / blocked storage: positions last for the session */ } }
let pos = loadPos(); // { row|col: { [courseId]: { x, y, z } } } — px offsets from the folder's place on the shelf

/* ------------------------------------------------------------------ renderers */
function folderHTML(c) {
  const sheets = sheetFor(c.id);
  const files = `<span class="nt-file nt-file--page" style="--i:0"><span class="nt-file__title">course page</span><span class="nt-file__lines"></span></span>`
    + (sheets.length ? `<span class="nt-file nt-file--sheet" style="--i:1"><span class="nt-file__title">formula sheet</span><span class="nt-file__grid"></span></span>` : '');
  return `
  <button class="nt-folder" type="button" data-glass="${c.glass}" data-tint="${c.tint}" data-open-course="${c.id}"
    aria-label="${c.code}, ${c.title}. Course page${sheets.length ? ', formula sheet' : ''}${linksCount(c.id) ? `, ${linksLabel(c.id)}` : ''}. Open" aria-describedby="nt-drag-hint">
    <span class="nt-folder__tilt" aria-hidden="true">
      <span class="nt-folder__back"><span class="nt-folder__tab">${c.code}</span></span>
      <span class="nt-folder__files">${files}</span>
      <span class="nt-folder__flap">
        <span class="nt-folder__blur"><span class="nt-folder__files nt-folder__files--copy">${files}</span></span>
        <span class="nt-folder__glass"></span>
        <span class="nt-folder__sheen"></span>
        <span class="nt-folder__glint"></span>
        <span class="nt-folder__label">
          <span class="nt-folder__code">${c.code}</span>
          <span class="nt-folder__title">${c.title}</span>
          <span class="nt-folder__meta">
            <span class="nt-folder__count">${['course page', sheets.length && 'formula sheet', linksCount(c.id) && linksLabel(c.id)].filter(Boolean).join(' · ')}</span>
            <span class="nt-folder__pips"><i></i>${sheets.length ? '<i class="sq"></i>' : ''}</span>
          </span>
        </span>
      </span>
    </span>
  </button>`;
}

function classesHTML() {
  return `
  <section class="nt-view nt-classes" aria-labelledby="nt-h-classes">
    <header class="nt-head nt-head--row">
      <h2 id="nt-h-classes" class="nt-head__title">classes</h2>
      <button type="button" class="nt-tidy" data-tidy aria-label="Tidy up: put the folders back in a row">
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M3 6h14M3 10h14M3 14h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        tidy
      </button>
    </header>
    <p id="nt-drag-hint" class="nt-sr">Drag a folder, or focus it and use the arrow keys, to move it. Enter opens it.</p>
    <div class="nt-shelf">${store.state.courses.map(folderHTML).join('')}</div>
  </section>`;
}

// "← classes": back to the folder shelf (top-left of every open page; also inside the full-screen view)
const shelfBackHTML = (extra = '') => `<button type="button" class="nt-shelfback${extra}" data-shelf aria-label="Back to classes"><span aria-hidden="true">←</span> classes</button>`;

function coursePageHTML(c) {
  const url = pageUrl(c.id);
  return `
  <dialog class="nt-cp" data-cp-course="${c.id}" aria-label="${c.code} course page">
    <div class="nt-cp__bar">
      ${shelfBackHTML()}
      <span class="nt-chip" data-tone="${c.tint}">${c.code}</span>
      <span class="nt-cp__title">course page</span>
      <a class="nt-cp__btn nt-cp__btn--ghost" href="${url}" target="_blank" rel="noopener" hidden>new tab <span aria-hidden="true">↗</span></a>
      <button type="button" class="nt-cp__btn nt-cp__btn--go" data-cp="expand" aria-label="Expand the ${c.code} course page to full screen">
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M12 3h5v5M8 17H3v-5M17 3l-6 6M3 17l6-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        expand
      </button>
      <button type="button" class="nt-cp__btn nt-cp__btn--go" data-cp="close" aria-label="Close full screen and go back to the notes">
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        close <kbd>esc</kbd>
      </button>
    </div>
    <div class="nt-cp__body"><p class="nt-cp__wait">opening the ${c.code} course page…</p></div>
  </dialog>`;
}

// Dev (npm run dev) explains how to get the page; the live site only ever shows the friendly placeholder,
// because course pages stay on Val's laptop (docs/production-plan.md, decision: local-only).
const copyMissingHTML = (c, state) => {
  const sheetGo = sheetFor(c.id).length ? '<button type="button" class="nt-linkbtn nt-cp__empty-go" data-switch="sheet">open the formula sheet →</button>' : '';
  if (!import.meta.env.DEV) return state === 'error' ? `
  <div class="nt-cp__empty">
    <p class="nt-cp__empty-title">Can’t reach the course page right now.</p>
    <p>Check your connection, then reload.</p>
  </div>` : state === 'missing' ? `
  <div class="nt-cp__empty">
    <p class="nt-cp__empty-title">The ${c.code} course page isn’t uploaded yet.</p>
    <p>On your laptop, in <code>personal_web</code>: <code>npm run sync</code>, then <code>npm run dev</code>, then Planner → the sync chip → <b>upload course pages</b>.</p>
    ${sheetGo}
  </div>` : `
  <div class="nt-cp__empty">
    <p class="nt-cp__empty-title">The ${c.code} course page is private.</p>
    <p>Val: sign in from the planner (the sync chip at the top) to read it here.${sheetFor(c.id).length ? ' The formula sheet is open to everyone.' : ''}</p>
    ${sheetGo}
  </div>`;
  return state === 'down' ? `
  <div class="nt-cp__empty">
    <p class="nt-cp__empty-title">Can’t reach the dev server.</p>
    <p>The ${c.code} course page is fine; the server that serves this page has stopped. Start it again in <code>personal_web</code>, then reload:</p>
    <code>npm run dev</code>
  </div>` : `
  <div class="nt-cp__empty">
    <p class="nt-cp__empty-title">The ${c.code} course page isn’t here yet.</p>
    <p>It’s copied from <code>${c.page || `classes/${c.id}/html/${c.id}_coursepage.html`}</code> in your classes folder. Once that file exists, run this from the repo, then reload:</p>
    <code>${SYNC_CMD}</code>
  </div>`;
};

function tabsHTML(active, view) {
  return `<div class="nt-tabs" role="tablist" aria-label="Course">
    ${store.state.courses.map((c) => `<button type="button" role="tab" class="nt-tab" data-tint="${c.tint}" data-glass="${c.glass}"
      data-course="${c.id}" aria-selected="${c.id === active}" aria-controls="nt-${view}-panel" tabindex="${c.id === active ? 0 : -1}">${c.code}</button>`).join('')}
  </div>`;
}

const thereforeHTML = (t) => `<p class="nt-therefore"><span class="nt-therefore__arrow" aria-hidden="true">↳</span><span><b>therefore</b> ${t}</span></p>`;

// round 9: the formula sheet is a doc inside the open class (no separate "formulas" tab any more)
// a class folder holds the course page, the formula sheet (if it has one) and Val's own links
const docFor = (cid) => { const n = ui.note[cid]; return n === 'sheet' && sheetFor(cid).length ? 'sheet' : n === 'links' ? 'links' : 'page'; };
const docKind = (doc) => (doc === 'sheet' || doc === 'links' ? doc : 'page');
const deskHTML = (c, doc) => (doc === 'sheet' ? sheetHTML(c) : doc === 'links' ? linksDocHTML(c, shelfBackHTML()) : coursePageHTML(c));
// course page ⇄ formula sheet ⇄ links switch at the top of the desk
const switchHTML = (c, doc) => `
      <div class="nt-switch" role="group" aria-label="${c.code}: which file">
        <button type="button" class="nt-switch__btn" data-switch="page" aria-pressed="${doc === 'page'}">course page</button>
        ${sheetFor(c.id).length ? `<button type="button" class="nt-switch__btn" data-switch="sheet" aria-pressed="${doc === 'sheet'}">formula sheet</button>` : ''}
        <button type="button" class="nt-switch__btn" data-switch="links" aria-pressed="${doc === 'links'}">links</button>
      </div>`;

function notesHTML(fan) {
  const c = courseById(ui.course);
  const doc = docFor(c.id);
  ui.note[c.id] = doc;
  return `
  <section class="nt-view nt-notes" data-pane="${ui.pane}" data-doc="${docKind(doc)}" aria-labelledby="nt-h-notes">
    <h2 id="nt-h-notes" class="nt-sr">notes · ${c.code}</h2>
    <div class="nt-rail">
      ${shelfBackHTML(' nt-shelfback--room')}
      ${tabsHTML(c.id, 'notes')}
      <div class="nt-openfolder" id="nt-notes-panel" role="tabpanel" data-glass="${c.glass}" data-tint="${c.tint}">
        <div class="nt-openfolder__head">
          <span class="nt-openfolder__code">${c.code}</span>
          <span class="nt-openfolder__title">${c.title}</span>
        </div>
        <ul class="nt-filelist ${fan ? 'is-fanning' : ''}" aria-label="${c.code} files">
          <li style="--i:0"><button type="button" class="nt-filecard nt-filecard--page" data-note="page" aria-current="${doc === 'page'}">
            <span class="nt-filecard__title">course page</span>
            <span class="nt-filecard__date">concept map, schedule and every topic</span>
          </button></li>
          ${sheetFor(c.id).length ? `<li style="--i:1"><button type="button" class="nt-filecard nt-filecard--sheet" data-note="sheet" aria-current="${doc === 'sheet'}">
            <span class="nt-filecard__title">formula sheet</span>
            <span class="nt-filecard__date">${sheetFor(c.id).length} topic blocks</span>
          </button></li>` : ''}
          <li style="--i:${sheetFor(c.id).length ? 2 : 1}"><button type="button" class="nt-filecard nt-filecard--links" data-note="links" aria-current="${doc === 'links'}">
            <span class="nt-filecard__title">links</span>
            <span class="nt-filecard__date">${linksLabel(c.id)}</span>
          </button></li>
        </ul>
      </div>
    </div>
    <div class="nt-desk">
      <button type="button" class="nt-back" data-pane-to="list">← ${c.code} folder</button>
      ${switchHTML(c, doc)}
      <div class="nt-paperwrap">${deskHTML(c, doc)}</div>
    </div>
  </section>`;
}

function formulaBlockHTML(b, i) {
  const tone = TONES[i % TONES.length];
  const cols = ['Formula / Rule', 'Intuition', 'Application', 'Example / Check'];
  return `
  <section class="nt-fblock" data-tone="${tone}" aria-labelledby="nt-fb-${i}">
    <header class="nt-fblock__band">
      <span class="nt-fblock__tag">${b.tag}</span>
      <h3 id="nt-fb-${i}" class="nt-fblock__title">${b.title}</h3>
      <span class="nt-fblock__chips">${b.chips}</span>
    </header>
    <table class="nt-ftable">
      <colgroup><col class="c1"><col class="c2"><col class="c3"><col class="c4"></colgroup>
      <thead><tr>${cols.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead>
      <tbody>${b.rows.map((r) => `
        <tr${r.warn ? ' class="has-warn"' : ''}>
          <th scope="row" data-label="${cols[0]}"><span class="nt-ftable__name">${r.name}</span><span class="nt-ftable__formula">${r.formula}</span></th>
          <td data-label="${cols[1]}">${r.intuition}</td>
          <td data-label="${cols[2]}">${r.application}</td>
          <td data-label="${cols[3]}">${r.example}${r.warn ? `<span class="nt-trap"><b>trap</b> ${r.warn}</span>` : ''}</td>
        </tr>`).join('')}
      </tbody>
    </table>
    ${b.therefore ? thereforeHTML(b.therefore) : ''}
  </section>`;
}

function sheetHTML(c) {
  const blocks = sheetFor(c.id);
  const cur = ui.block[c.id] ?? 0; // index, or 'all'
  const shown = cur === 'all' ? blocks.map((b, i) => [b, i]) : [[blocks[cur], cur]].filter(([b]) => b);
  return `
  <article class="nt-sheet" aria-labelledby="nt-sheet-title">
    <header class="nt-sheet__head">
      ${shelfBackHTML()}
      <div>
        <p class="nt-sheet__kicker">${c.code} · formula sheet</p>
        <h3 id="nt-sheet-title" class="nt-sheet__title">${c.title}</h3>
      </div>
      <nav class="nt-pager" aria-label="Topic blocks">
        ${blocks.map((b, i) => `<button type="button" class="nt-pager__btn" data-block="${i}" aria-pressed="${cur === i}"><span>${b.tag}</span> ${b.title.replace(/^\d+\.\s*/, '')}</button>`).join('')}
        <button type="button" class="nt-pager__btn nt-pager__btn--all" data-block="all" aria-pressed="${cur === 'all'}">whole sheet</button>
      </nav>
    </header>
    <div class="nt-sheet__blocks">${shown.map(([b, i]) => formulaBlockHTML(b, i)).join('')}</div>
    <footer class="nt-paper__foot"><button type="button" class="nt-linkbtn" data-note="page">${import.meta.env.DEV ? `open the full ${c.code} course page` : `${c.code} course page`} →</button></footer>
  </article>`;
}

/* ------------------------------------------------------------------ module */
export default {
  id: 'notes',
  subs: ['classes', 'notes'],
  label: 'Course notes',
  subLabels: { classes: 'Classes', notes: 'Notes' },

  mount(el, ctx = {}) {
    const reduced = !!ctx.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!ui.course) ui.course = store.state.courses[0]?.id;

    const root = document.createElement('div');
    root.className = 'nt';
    root.dataset.reduced = reduced ? 'true' : 'false';
    root.innerHTML = '<div class="nt-stage"></div><p class="nt-sr" role="status" aria-live="polite"></p>';
    el.appendChild(root);
    const stage = root.firstElementChild;
    const live = root.lastElementChild;
    const say = (msg) => { live.textContent = ''; requestAnimationFrame(() => { live.textContent = msg; }); };
    const cleanups = [];   // per render
    const deskOffs = [];   // per course-page frame
    let sub = null;
    let suppressClick = false;

    // ctx.go pushes a hash (a history entry, so browser Back works). Right after our own push we note on that entry how
    // many steps back the shelf is, so "← classes" can step back in history instead of piling up entries.
    const go = (s) => {
      const depth = sub === 'classes' ? 0 : history.state?.ntShelf;
      const before = location.href;
      if (typeof ctx.go === 'function') ctx.go('notes', s);
      if (s !== 'classes' && location.href !== before && Number.isInteger(depth)) {
        try { history.replaceState({ ...(history.state || {}), ntShelf: depth + 1 }, ''); } catch { /* history locked: the button just pushes */ }
      }
      if (sub !== s) render(s); // in case the host doesn't call update synchronously
    };

    function bindFolders() {
      if (reduced) return;
      stage.querySelectorAll('.nt-folder').forEach((f) => {
        let raf = 0, px = 0, py = 0;
        const apply = () => { raf = 0; f.style.setProperty('--px', px.toFixed(3)); f.style.setProperty('--py', py.toFixed(3)); };
        const move = (e) => {
          const r = f.getBoundingClientRect();
          px = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
          py = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
          if (!raf) raf = requestAnimationFrame(apply); // coalesce to the next frame; not a loop
        };
        const leave = () => { px = 0; py = 0; if (!raf) raf = requestAnimationFrame(apply); };
        f.addEventListener('pointermove', move);
        f.addEventListener('pointerleave', leave);
        cleanups.push(() => { f.removeEventListener('pointermove', move); f.removeEventListener('pointerleave', leave); cancelAnimationFrame(raf); });
      });
    }

    /* ---------- drag the glass folders (pointer: 6px threshold; touch: press-and-hold; keys: arrows) */
    function bindDrag() {
      const shelf = stage.querySelector('.nt-shelf');
      if (!shelf) return;
      const folders = [...shelf.querySelectorAll('.nt-folder')];
      const shown = new Map(); // folder → offset currently applied
      const lay = () => (getComputedStyle(shelf).gridTemplateColumns.trim().split(/\s+/).length === 1 ? 'col' : 'row'); // one grid column = phone stack
      const here = () => pos[lay()];
      let topZ = 0;
      const PAD = 4, BELOW = 34; // keep the handwritten glass name under the folder on the shelf too

      // bounds come from layout (offset*), never from transformed rects, so tilt/tidy transitions can't skew them
      const clamp = (f, x, y) => {
        const fit = (v, lo, hi) => (hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
        return {
          x: Math.round(fit(x, PAD - f.offsetLeft, shelf.clientWidth - PAD - f.offsetLeft - f.offsetWidth)),
          y: Math.round(fit(y, PAD - f.offsetTop, shelf.clientHeight - BELOW - f.offsetTop - f.offsetHeight)),
        };
      };
      const apply = (f, x, y) => { shown.set(f, { x, y }); f.style.translate = x || y ? `${x}px ${y}px` : ''; };
      const raise = (f) => { topZ += 1; f.style.zIndex = topZ; return topZ; };
      const remember = (f) => { const s = shown.get(f); here()[f.dataset.openCourse] = { x: s.x, y: s.y, z: +f.style.zIndex || 0 }; savePos(); };
      const layout = () => {
        const saved = here();
        topZ = Math.max(0, ...Object.values(saved).map((p) => p.z));
        folders.forEach((f) => {
          const p = saved[f.dataset.openCourse];
          const c = p ? clamp(f, p.x, p.y) : { x: 0, y: 0 };
          apply(f, c.x, c.y);
          f.style.zIndex = p?.z ? p.z : '';
        });
      };
      layout();
      const ro = new ResizeObserver(layout); // re-fit on resize without overwriting what Val saved
      ro.observe(shelf);
      cleanups.push(() => ro.disconnect());

      folders.forEach((f) => {
        let st = null; // { id, sx, sy, ox, oy, type, drag, timer }
        const begin = () => {
          st.drag = true;
          try { f.setPointerCapture(st.id); } catch { /* pointer already gone */ }
          f.classList.add('is-dragging');
          raise(f);
        };
        const end = () => {
          if (!st) return;
          clearTimeout(st.timer);
          try { if (f.hasPointerCapture?.(st.id)) f.releasePointerCapture(st.id); } catch { /* fine */ }
          f.classList.remove('is-dragging');
          st = null;
          removeEventListener('pointermove', move);
          removeEventListener('pointerup', up);
          removeEventListener('pointercancel', cancel);
        };
        const down = (e) => {
          if (e.button !== 0 || st) return;
          const s = shown.get(f) || { x: 0, y: 0 };
          st = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: s.x, oy: s.y, type: e.pointerType, drag: false, timer: 0 };
          // touch: a quick swipe still scrolls the panel; press-and-hold picks the folder up
          if (e.pointerType === 'touch') st.timer = setTimeout(() => { if (st && !st.drag) begin(); }, 260);
          // follow the gesture on window: a quick flick leaves the folder before the threshold is crossed
          addEventListener('pointermove', move);
          addEventListener('pointerup', up);
          addEventListener('pointercancel', cancel);
        };
        const move = (e) => {
          if (!st || e.pointerId !== st.id) return;
          const dx = e.clientX - st.sx, dy = e.clientY - st.sy;
          if (!st.drag) {
            if (Math.hypot(dx, dy) < (st.type === 'touch' ? 10 : 6)) return;
            if (st.type === 'touch') { end(); return; } // moved before the hold: that's a scroll
            begin();
          }
          e.preventDefault();
          const c = clamp(f, st.ox + dx, st.oy + dy);
          apply(f, c.x, c.y);
        };
        const up = (e) => {
          if (!st || e.pointerId !== st.id) return;
          const dragged = st.drag;
          end();
          if (dragged) {
            remember(f);
            suppressClick = true; // the click that follows this pointerup must not open the folder
            setTimeout(() => { suppressClick = false; }, 0);
          }
        };
        const cancel = (e) => { if (st && e.pointerId === st.id) { const dragged = st.drag; end(); if (dragged) remember(f); } };
        const touchmove = (e) => { if (st?.drag) e.preventDefault(); };   // holds the page still while a folder is up
        const menu = (e) => { if (st && st.type === 'touch') e.preventDefault(); }; // no long-press menu
        const key = (e) => {
          const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
          if (!d || e.altKey || e.metaKey || e.ctrlKey) return;
          e.preventDefault();
          const step = e.shiftKey ? 48 : 16;
          const s = shown.get(f) || { x: 0, y: 0 };
          const c = clamp(f, s.x + d[0] * step, s.y + d[1] * step);
          if (c.x === s.x && c.y === s.y) { say('folder is at the edge of the shelf'); return; }
          apply(f, c.x, c.y);
          raise(f);
          remember(f);
        };
        f.addEventListener('pointerdown', down);
        f.addEventListener('touchmove', touchmove, { passive: false });
        f.addEventListener('contextmenu', menu);
        f.addEventListener('keydown', key);
        cleanups.push(() => {
          end();
          f.removeEventListener('pointerdown', down);
          f.removeEventListener('touchmove', touchmove); f.removeEventListener('contextmenu', menu);
          f.removeEventListener('keydown', key);
        });
      });

      stage.querySelector('[data-tidy]')._tidy = () => {
        pos[lay()] = {}; savePos(); topZ = 0;
        if (!reduced) { root.classList.add('is-tidying'); setTimeout(() => root.classList.remove('is-tidying'), 700); }
        folders.forEach((f) => { apply(f, 0, 0); f.style.zIndex = ''; });
        say('folders tidied back into a row');
      };
    }

    /* ---------- the full course page: same-origin iframe of content/<course>/, expandable to the whole screen */
    const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
    function deskOff() { while (deskOffs.length) deskOffs.pop()(); }

    function backToShelf() {
      deskOff(); // collapse the full-screen view (and leave fullscreen) first: back in one step
      const d = history.state?.ntShelf;
      if (Number.isInteger(d) && d > 0 && d < history.length) history.go(-d); // the router's hashchange → update('classes')
      else go('classes');
    }

    function wireCoursePage() {
      deskOff();
      const dlg = stage.querySelector('.nt-cp');
      if (!dlg) return;
      const c = courseById(dlg.dataset.cpCourse);
      const body = dlg.querySelector('.nt-cp__body');
      const expandBtn = dlg.querySelector('[data-cp="expand"]');
      let alive = true, sawFull = false, frameWin = null;

      const close = () => {
        if (dlg.open) dlg.close(); // → 'close' handler restores focus and leaves fullscreen
        else if (sawFull && fsEl()) leaveFull();
      };
      const leaveFull = () => {
        sawFull = false;
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (fsEl() && exit) { try { const p = exit.call(document); p?.catch?.(() => {}); } catch { /* not ours */ } }
      };
      const onFrameKey = (e) => { if (e.key === 'Escape' && dlg.open) { e.preventDefault(); close(); } };

      dlg._expand = () => {
        if (dlg.open || dlg.dataset.missing) return;
        dlg.showModal(); // top layer: escapes the panel's transform, makes the room behind inert
        root.dataset.expanded = 'true';
        dlg.querySelector('[data-cp="close"]').focus({ preventScroll: true });
        const de = document.documentElement;
        const req = de.requestFullscreen || de.webkitRequestFullscreen;
        if (req && (document.fullscreenEnabled || document.webkitFullscreenEnabled) && !fsEl()) {
          try { const p = req.call(de); p?.catch?.(() => {}); } catch { /* the full-viewport dialog is enough */ }
        }
      };
      dlg._close = close;

      const onClose = () => {
        root.dataset.expanded = 'false';
        if (sawFull) leaveFull();
        if (alive) expandBtn.focus({ preventScroll: true });
      };
      const onFs = () => {
        if (fsEl()) { if (dlg.open) sawFull = true; return; }
        if (sawFull) { sawFull = false; if (dlg.open) dlg.close(); } // Esc left fullscreen → come all the way back
      };
      dlg.addEventListener('close', onClose);
      document.addEventListener('fullscreenchange', onFs);
      document.addEventListener('webkitfullscreenchange', onFs);

      loadPage(c.id).then((r) => {
        if (!alive) return;
        if (r.state !== 'ok') { dlg.dataset.missing = 'true'; body.innerHTML = copyMissingHTML(c, r.state); return; }
        const tab = dlg.querySelector('.nt-cp__btn--ghost'); if (tab) { tab.href = r.url; tab.hidden = false; }
        const f = document.createElement('iframe');
        f.className = 'nt-cp__frame';
        f.title = `${c.code} course page`;
        f.loading = 'lazy';   // built with the course-page doc; loads once it's on screen (narrow screens show the file list first)
        f.src = r.url;
        f.addEventListener('load', () => {
          try { frameWin = f.contentWindow; frameWin.addEventListener('keydown', onFrameKey); } catch { frameWin = null; }
        });
        body.replaceChildren(f);
      });

      deskOffs.push(() => {
        alive = false;
        try { frameWin?.removeEventListener('keydown', onFrameKey); } catch { /* frame gone */ }
        dlg.removeEventListener('close', onClose);
        document.removeEventListener('fullscreenchange', onFs);
        document.removeEventListener('webkitfullscreenchange', onFs);
        if (dlg.open) dlg.close();
        if (sawFull) leaveFull();
        root.dataset.expanded = 'false';
      });
    }

    // the links page: its file card in the folder keeps the count current
    function wireLinks() {
      const card = () => stage.querySelector('.nt-filecard--links .nt-filecard__date');
      deskOffs.push(wireLinksDoc(stage, { say, onCount: () => { const el = card(); if (el) el.textContent = linksLabel(ui.course); } }));
    }

    function showDoc(id, keepFocus = false) {
      const fromPaper = stage.querySelector('.nt-paperwrap')?.contains(document.activeElement);   // a button inside the old doc
      const c = courseById(ui.course);
      ui.note[c.id] = id;
      ui.pane = 'paper';
      const section = stage.querySelector('.nt-notes');
      stage.querySelector('.nt-filelist')?.classList.remove('is-fanning');
      stage.querySelectorAll('.nt-filecard[data-note]').forEach((b) => b.setAttribute('aria-current', String(b.dataset.note === id)));
      stage.querySelectorAll('.nt-switch__btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.switch === id)));
      deskOff();
      stage.querySelector('.nt-paperwrap').innerHTML = deskHTML(c, id);
      section.dataset.doc = docKind(id);
      section.dataset.pane = 'paper';
      wireCoursePage();
      wireLinks();
      if (stage.querySelector('.nt-rail').offsetParent === null) root.scrollTop = 0; // phone: list hid, paper took its place
      const back = stage.querySelector('.nt-back');
      if (fromPaper) { stage.querySelector(`.nt-switch__btn[data-switch="${id}"]`)?.focus({ preventScroll: true }); return; }   // its button is gone: land on the switch
      if (keepFocus) return;
      if (getComputedStyle(back).display !== 'none') back.focus({ preventScroll: true });
    }

    function render(s, { fan = false, focus = null } = {}) {
      const prev = sub;
      if (s === 'formulas') { if (ui.course) ui.note[ui.course] = 'sheet'; s = 'notes'; } // old links
      sub = ['classes', 'notes'].includes(s) ? s : 'classes';
      deskOff();
      while (cleanups.length) cleanups.pop()();
      root.dataset.sub = sub;
      if (sub === 'classes') stage.innerHTML = classesHTML();
      else stage.innerHTML = notesHTML(fan || (prev === 'classes' && !reduced));
      bindFolders();
      bindDrag();
      wireCoursePage();
      wireLinks();
      // coming back to the shelf (button or browser Back): land on the folder you just left
      if (!focus && sub === 'classes' && prev && prev !== 'classes' && ui.course) focus = `.nt-folder[data-open-course="${ui.course}"]`;
      if (focus) stage.querySelector(focus)?.focus({ preventScroll: true });
      ui.lastSub = sub;
      // tell the world which class is open (the ice's cursive mode writes that class's formula)
      if (store.state.nav?.station === 'notes') store.actions.setNav?.('notes', sub, { course: sub === 'classes' ? null : ui.course });
    }

    // a finished drag swallows its own click (capture, before the open-folder handler)
    const onClickCapture = (e) => { if (suppressClick) { suppressClick = false; e.preventDefault(); e.stopPropagation(); } };

    const onClick = (e) => {
      const t = e.target.closest('button');
      if (!t || !stage.contains(t)) return;
      if (t.dataset.shelf !== undefined) { backToShelf(); return; }
      if (t.dataset.openCourse) { ui.course = t.dataset.openCourse; ui.pane = 'paper'; go('notes'); return; } // narrow panels open straight onto the course page
      if (t.dataset.tidy !== undefined) { t._tidy?.(); return; }
      if (t.dataset.cp) { const dlg = t.closest('.nt-cp'); if (t.dataset.cp === 'expand') dlg?._expand?.(); else dlg?._close?.(); return; }
      if (t.dataset.course) {
        if (t.dataset.course === ui.course) return;
        ui.course = t.dataset.course; ui.pane = 'list';
        render(sub, { fan: !reduced, focus: `[data-course="${ui.course}"]` });
        return;
      }
      if (t.dataset.note) { showDoc(t.dataset.note); return; }
      if (t.dataset.switch) {
        const want = ['sheet', 'links'].includes(t.dataset.switch) ? t.dataset.switch : 'page';
        if (want !== docFor(ui.course)) showDoc(want, true);
        return;
      }
      if (t.dataset.openPage !== undefined) { ui.note[ui.course] = 'page'; ui.pane = 'paper'; go('notes'); return; }
      if (t.dataset.paneTo) {
        ui.pane = 'list'; stage.querySelector('.nt-notes').dataset.pane = 'list';
        stage.querySelector(`.nt-filecard[data-note="${ui.note[ui.course]}"]`)?.focus();
        return;
      }
      if (t.dataset.block) {
        ui.block[ui.course] = t.dataset.block === 'all' ? 'all' : +t.dataset.block;
        showDoc('sheet', true);
        stage.querySelector(`[data-block="${t.dataset.block}"]`)?.focus({ preventScroll: true });
      }
    };

    // Arrow keys move between course tabs (ARIA tabs pattern).
    const onKey = (e) => {
      const tab = e.target.closest?.('.nt-tab');
      if (!tab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      const tabs = [...stage.querySelectorAll('.nt-tab')];
      let i = tabs.indexOf(tab);
      i = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      e.preventDefault();
      tabs[i].click();
    };

    root.addEventListener('click', onClickCapture, true);
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKey);
    render(ctx.sub || 'classes');

    return {
      update(s) { if (s !== sub) render(s); },
      unmount() {
        deskOff();
        while (cleanups.length) cleanups.pop()();
        root.removeEventListener('click', onClickCapture, true);
        root.removeEventListener('click', onClick);
        root.removeEventListener('keydown', onKey);
        root.remove();
      },
    };
  },
};
