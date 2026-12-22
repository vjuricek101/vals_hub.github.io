// Texture worker (round 28): paints one procedural texture per message off the main thread and hands the pixels back
// (the buffer is transferred, not copied). textures.js runs a small pool of these and falls back to the main thread.
import { runBand } from './texpaint.js';

self.onmessage = ({ data: { id, name, opts, y0, y1 } }) => {
  try {
    const { w, h, data } = runBand(name, opts, y0, y1);
    self.postMessage({ id, w, h, buf: data.buffer }, [data.buffer]);
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e) });
  }
};
