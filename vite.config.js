import { readFile, readdir, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { defineConfig } from 'vite';

// GitHub Pages serves the site at https://vjuricek101.github.io/vals_hub.github.io/
const PAGES_BASE = '/vals_hub.github.io/';
const CONTENT_DIR = resolve(import.meta.dirname, 'content');

/** Dev only: serve content/*.html (Val's local course-page copies; formula-sheet.json beside them is a plain static file) byte for byte (and a file list per course), without Vite's HTML transform,
 *  so the iframe gets no injected dev client and no rewritten URLs. Their clips/ still go through Vite's static files.
 *  content/ is gitignored and never imported, so it never reaches dist/. */
function rawCoursePages() {
  return {
    name: 'raw-course-pages',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = decodeURIComponent((req.url || '').split('?')[0]);
        // /content/<course>/files.json: what the local copy holds (the planner's "upload course pages" reads it)
        const list = path.match(/^\/content\/([a-z0-9]+)\/files\.json$/);
        if (list) {
          const dir = resolve(CONTENT_DIR, list[1]);
          try {
            const files = [];
            for (const sub of ['', 'clips']) {
              const names = await readdir(resolve(dir, sub)).catch(() => []);
              for (const n of names) {
                if (!/^[\w.-]+$/.test(n) || (!sub && !n.endsWith('_coursepage.html') && n !== 'formula-sheet.json')) continue;
                const st = await stat(resolve(dir, sub, n));
                if (st.isFile()) files.push({ path: sub ? `${sub}/${n}` : n, size: st.size });
              }
            }
            if (!files.some((f) => f.path.endsWith('.html'))) throw new Error('no page');
            res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store');
            res.end(JSON.stringify(files));
          } catch { res.statusCode = 404; res.end(); }
          return;
        }
        if (!path.startsWith('/content/') || !path.endsWith('.html')) return next();
        const file = resolve(CONTENT_DIR, '.' + path.slice('/content'.length));
        if (!file.startsWith(CONTENT_DIR + sep)) return next();   // no ../ escapes
        try {
          const html = await readFile(file);
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(req.method === 'HEAD' ? undefined : html);
        } catch {
          res.statusCode = 404;
          res.end();
        }
      });
    },
  };
}

/** Build only (round 28): the pond's skater (the ice chunk) is imported the moment the page starts, so ask for it in
 *  the HTML instead of waiting for the main script to run first. */
function preloadStartChunks() {
  return {
    name: 'preload-start-chunks',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const chunks = Object.values(ctx.bundle || {}).filter((c) => c.type === 'chunk' && c.isDynamicEntry && c.name === 'ice');
        return chunks.map((c) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: PAGES_BASE + c.fileName }, injectTo: 'head' }));
      },
    },
  };
}

export default defineConfig(({ command, isPreview }) => ({
  // dev stays at "/" so http://localhost:5173/ just works; builds (and `vite preview`) use the Pages path
  base: command === 'build' || isPreview ? PAGES_BASE : '/',
  // hash routes only: no SPA fallback, so a missing content/ page is a real 404 (the notes desk relies on that)
  appType: 'mpa',
  plugins: [rawCoursePages(), preloadStartChunks()],
  server: { port: 5173, strictPort: false },
  preview: { port: 4173 },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 900, // three.js core is ~650 kB minified on its own
  },
}));
