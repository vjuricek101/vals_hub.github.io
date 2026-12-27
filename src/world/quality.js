// Quality tiers + the frame-time governor (workstream 5, phones and safety first).
//
// Two tiers, picked once at start-up:
//   high: desktops and big tablets. The look as designed: pixel ratio up to 1.5, glass with real refraction,
//         soft shadows, bloom at half resolution, 4× MSAA.
//   low:  phones, small tablets, software renderers, very low memory. Pixel ratio 1, glass drawn as plain
//         see-through (no extra refraction render), harder 512 px shadows, bloom at quarter resolution, 2× MSAA.
// ?q=low / ?q=high forces a tier (debug + Lighthouse comparisons).
//
// The governor watches the real time between rendered frames while the room is animating. If frames run slow
// (< ~40 fps) for a couple of seconds, it steps the pixel ratio down by 0.25 (never below the tier's floor).
// If they run steadily at the screen's rate for a while, it steps back up toward the tier's cap. A steady 30 fps
// (iOS Low Power Mode caps rAF there) counts as keeping up, not as slow. It never changes the tier itself.

const SOFTWARE_GPU = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i;

export const TIERS = {
  high: { name: 'high', prCap: 1.5, prFloor: .75, samples: 4, glass: 'refract', shadowSize: 1024, softShadows: true, bloomDiv: 2 },
  low: { name: 'low', prCap: 1, prFloor: .6, samples: 2, glass: 'flat', shadowSize: 512, softShadows: false, bloomDiv: 4 },
};

/** the GPU's name, if the browser shares it ('' otherwise) */
export function gpuName(gl) {
  try {
    const plain = String(gl.getParameter(gl.RENDERER) || '');   // Firefox gives the real name here (and warns on the extension)
    if (!/^webkit webgl$/i.test(plain)) return plain;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');    // Chrome + Safari say "WebKit WebGL" without it
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : plain;
  } catch { return ''; }
}

/** pick a tier for this device. `gl` is the renderer's context (for the GPU name). */
export function pickTier(gl) {
  const q = new URLSearchParams(location.search).get('q');
  if (q === 'low' || q === 'high') return TIERS[q];
  const coarse = matchMedia('(pointer: coarse)').matches;
  const shortSide = Math.min(screen.width || innerWidth, screen.height || innerHeight);
  const mem = navigator.deviceMemory;   // Chromium only; undefined elsewhere
  if (SOFTWARE_GPU.test(gpuName(gl))) return TIERS.low;
  if (coarse && shortSide < 800) return TIERS.low;   // phones and small tablets (an iPad mini is 744 wide)
  if (mem && mem <= 2) return TIERS.low;
  return TIERS.high;
}

/** the starting pixel ratio for a tier on this screen (DPR ≤ 2 rule; the caps are lower still) */
export const startPR = (tier) => Math.min(window.devicePixelRatio || 1, tier.prCap);

/**
 * Frame-time governor. Call sample(ms) with the real interval between two consecutive RENDERED frames while the
 * scene is live (not idle, not covered, not hidden). It calls apply(newPR) when it decides to step.
 */
export function createGovernor(tier, pr0, apply) {
  let pr = pr0, avg = 0, jit = 0, n = 0, slowT = 0, fastT = 0, coolT = 0, sinceUp = Infinity;
  let cap = pr0;                            // never go above where we started (the tier cap or the screen's DPR)
  const floor = Math.min(cap, tier.prFloor);
  return {
    get pr() { return pr; },
    /** `paced`: the gap the loop asked for (pace.js), 0 = every refresh. Only a frame later than that is slow. */
    sample(ms, paced = 0) {
      if (!(ms > 0) || ms > 100) return;     // gaps (idle loop, hidden tab, a stall from a shader compile) don't count
      const idle = paced > 1000 / 60 + 1;    // on time at 30 says nothing about room to spare
      if (idle) ms = Math.max(1, ms - paced + 1000 / 60);
      jit = n ? jit * .92 + Math.abs(ms - avg) * .08 : 0;   // how uneven the frames are (a vsync cap is very even)
      avg = n < 10 ? (avg * n + ms) / (n + 1) : avg * .92 + ms * .08; n++;
      const s = ms / 1000;
      coolT += s; sinceUp += s;
      if (n < 20) return;
      const steady = jit < 2;
      const capped30 = !idle && steady && avg > 31 && avg < 35.5;                 // rAF capped at 30 fps and keeping up
      slowT = avg > 25 && !capped30 ? slowT + s : 0;                     // under ~40 fps
      if (!idle) fastT = avg < 17.5 && steady ? fastT + s : 0;                      // keeping up with a 60 or 120 Hz screen
      if (coolT < 1.5) return;               // at most one step every 1.5 s
      let next = pr;
      if (slowT > 2 && pr > floor) {
        next = Math.max(floor, +(pr - .25).toFixed(2));
        if (sinceUp < 12) cap = next;          // stepped up, then ran slow again: stay here (no back-and-forth)
      } else if (fastT > 8 && pr < cap) { next = Math.min(cap, +(pr + .25).toFixed(2)); sinceUp = 0; }
      if (next !== pr) { pr = next; slowT = fastT = coolT = 0; n = 0; apply(pr); }
    },
  };
}

/**
 * Low tier glass: transmission makes three render the whole opaque scene a second time each frame. Swap it for
 * plain alpha see-through with the same tint, so the folders and the vase still read as glass.
 */
export function flattenGlass(root) {
  root.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      if (!m.isMeshPhysicalMaterial || !(m.transmission > 0)) continue;
      m.transmission = 0; m.thickness = 0;
      const tinted = m.attenuationColor && m.attenuationDistance < Infinity;
      if (tinted) m.color.lerp(m.attenuationColor, .7);   // the tint the refraction gave (the folders)
      // clear glass stays see-through: the vase faintly, the window pane (rough-mapped, under its fog film) almost entirely
      m.transparent = true; m.opacity = tinted ? .8 : m.roughnessMap ? .08 : .3; m.depthWrite = false;
      m.needsUpdate = true;
    }
  });
}
