import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { defineConfig } from 'vite';

// GitHub Pages serves the site at https://vjuricek101.github.io/vals_hub.github.io/
const PAGES_BASE = '/vals_hub.github.io/';
const CONTENT_DIR = resolve(import.meta.dirname, 'content');

/** Dev only: serve content/*.html (Val's local course-page copies) byte for byte, without Vite's HTML transform,
 *  so the iframe gets no injected dev client and no rewritten URLs. Their clips/ still go through Vite's static files.
 *  content/ is gitignored and never imported, so it never reaches dist/. */
function rawCoursePages() {
  return {
    name: 'raw-course-pages',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = decodeURIComponent((req.url || '').split('?')[0]);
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

export default defineConfig(({ command, isPreview }) => ({
  // dev stays at "/" so http://localhost:5173/ just works; builds (and `vite preview`) use the Pages path
  base: command === 'build' || isPreview ? PAGES_BASE : '/',
  // hash routes only: no SPA fallback, so a missing content/ page is a real 404 (the notes desk relies on that)
  appType: 'mpa',
  plugins: [rawCoursePages()],
  server: { port: 5173, strictPort: false },
  preview: { port: 4173 },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 900, // three.js core is ~650 kB minified on its own
  },
}));
