#!/usr/bin/env node
// Drives val's hub in a throwaway Chrome, the way a person would. No npm dependencies: Node 22+ and Google Chrome.
// `hub.mjs start` leaves one small daemon running. It owns a Vite dev server on a free port and a headless Chrome with an
// empty profile; every other command talks to it. `hub.mjs help` lists the commands. ../SKILL.md says how to use them.
import { spawn } from 'node:child_process';
import { createServer, request } from 'node:http';
import { createServer as tcp } from 'node:net';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync, openSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url), ROOT = realpathSync(resolve(dirname(SELF), '../../../..'));
const EVIDENCE = join(ROOT, 'test-results/verify-hub');   // gitignored; survives `stop`
const SESSION = join(EVIDENCE, '.session.json');
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const SIZES = { desktop: [1440, 900, 1, false], tablet: [1024, 768, 1, false], phone: [390, 844, 2, true] };
const HELP = `start [--size desktop|tablet|phone] [--query "q=low&reduced"]   start the site + browser (default query: q=low)
doctor                         is this instance worth driving? (read-only)
goto '#planner/today'          change route the way a link does
reload                         reload the page (keeps localStorage)
size desktop|tablet|phone      change the viewport
controls [css]                 list what can be pressed now: role, name, size, and what covers it
click <target>                 real mouse press (touch on phone) in the middle of the target; --double for two
drag <target> --to-css ".x"      mouse drag from the target to another element (--to-nth 0, --hold ms over it, --shot name mid-drag)
fill <target> <text>           click a field, clear it, type
type <text> / press <key>      keyboard, to whatever has focus. Keys: Enter, Escape, Tab, Space, ArrowLeft, a, Meta+b ...
text [css]                     visible text
focus                          what has keyboard focus
stored [slice]                 the planner as saved in this browser (hub.v1.planner), after the 300 ms save
errors                         uncaught errors, console errors and failed requests since start
shot <name>                    screenshot → test-results/verify-hub/<name>.png
eval <js>                      read something else (for looking, never for doing)
stop                           close the browser and server; keeps the evidence
<target> = --role button --name "Add deadline" [--exact]   or   --css ".pl-btn"   [--nth 0]`;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((r) => { const s = tcp().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const session = () => { try { return JSON.parse(readFileSync(SESSION, 'utf8')); } catch { return null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// ---------- the command line ----------
const [cmd = 'help', ...rest] = process.argv.slice(2);
if (cmd === '__daemon') await daemon(JSON.parse(rest[0]));
else if (cmd === 'help' || cmd === '--help') console.log(HELP);
else await cli().catch((e) => { console.error(`✗ ${e.message}`); process.exit(1); });

function parseArgs(args) {
  const o = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--exact') o.exact = true;
    else if (a === '--double') o.double = true;
    else if (a.startsWith('--') && !['--role', '--name', '--css', '--nth', '--size', '--query', '--to-css', '--to-nth', '--hold', '--shot'].includes(a) && cmd !== 'type' && cmd !== 'fill') throw new Error(`unknown option ${a}`);
    else if (['--role', '--name', '--css', '--nth', '--size', '--query', '--to-css', '--to-nth', '--hold', '--shot'].includes(a)) o[a.slice(2)] = args[++i];
    else o._.push(a);
  }
  return o;
}
async function cli() {
  const o = parseArgs(rest), s = session(), up = s && alive(s.pid);
  if (cmd === 'start') {
    if (up) throw new Error(`already running at ${s.url} (pid ${s.pid}). Use it, or \`stop\` first.`);
    if (!CHROME) throw new Error('Google Chrome not found. Set CHROME=/path/to/chrome.');
    if (!existsSync(join(ROOT, 'node_modules/vite'))) throw new Error('run `npm install` first.');
    if (o.size && !SIZES[o.size]) throw new Error(`size is one of ${Object.keys(SIZES).join(', ')}`);
    mkdirSync(EVIDENCE, { recursive: true }); rmSync(SESSION, { force: true });
    const log = openSync(join(EVIDENCE, 'daemon.log'), 'w');
    const child = spawn(process.execPath, [SELF, '__daemon', JSON.stringify({ size: o.size || 'desktop', query: o.query ?? 'q=low' })], { cwd: ROOT, detached: true, stdio: ['ignore', log, log] });
    child.unref();
    for (let i = 0; i < 300; i++) {
      await wait(100);
      const n = session(); if (n?.ready) { console.log(`✓ ready at ${n.url} (${n.size}, pid ${n.pid}). Empty planner, signed out.`); return; }
      if (!alive(child.pid)) break;
    }
    if (alive(child.pid)) process.kill(child.pid, 'SIGTERM');
    throw new Error(`didn't start:\n${readFileSync(join(EVIDENCE, 'daemon.log'), 'utf8').slice(-2000)}`);
  }
  if (cmd === 'stop') {
    if (!up) { rmSync(SESSION, { force: true }); console.log('nothing running'); return; }
    process.kill(s.pid, 'SIGTERM');
    for (let i = 0; i < 80 && alive(s.pid); i++) await wait(100);
    if (alive(s.pid)) throw new Error(`daemon ${s.pid} is still running`);
    console.log(`✓ stopped. Evidence kept in ${EVIDENCE}`); return;
  }
  if (!up) { let why = ''; try { why = readFileSync(join(EVIDENCE, 'daemon.log'), 'utf8').split('\n').find((l) => l.startsWith('stopped by itself')) || ''; } catch { /* never started */ } throw new Error(`not running: \`start\` first.${why ? ` (last time it ${why})` : ''}`); }
  const out = await new Promise((done, fail) => {
    const r = request({ host: '127.0.0.1', port: s.control, method: 'POST', headers: { 'x-token': s.token } }, (res) => { let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => done(JSON.parse(b))); });
    r.on('error', fail); r.end(JSON.stringify({ cmd, o }));
  });
  if (out.error) throw new Error(out.error);
  console.log(typeof out.ok === 'string' ? out.ok : JSON.stringify(out.ok, null, 2));
}

// ---------- the daemon ----------
async function daemon({ size, query }) {
  const profile = mkdtempSync(join(tmpdir(), 'verify-hub-')), port = await freePort(), kids = [];
  let closing = false;
  const close = async (code = 0, why = '') => {
    if (closing) return; closing = true; if (why) console.error(`stopped by itself: ${why}`);
    const gone = kids.map((k) => new Promise((r) => { if (k.exitCode != null || k.signalCode) r(); else { k.once('exit', r); k.kill('SIGTERM'); } }));
    await Promise.race([Promise.all(gone), wait(4000)]);
    for (const k of kids) if (k.exitCode == null && !k.signalCode) k.kill('SIGKILL');
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); rmSync(SESSION, { force: true });
    process.exit(code);
  };
  process.on('SIGTERM', () => close()); process.on('SIGINT', () => close());
  process.on('uncaughtException', (e) => { console.error(e); close(1); }); process.on('unhandledRejection', (e) => { console.error(e); close(1); });

  const vite = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'] });
  kids.push(vite); vite.once('exit', (c, sig) => close(1, `the dev server exited (${sig || c})`));
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; ; i++) { try { if ((await fetch(url)).ok) break; } catch { /* not yet */ } if (i > 100) throw new Error('vite never answered'); await wait(100); }

  // an empty profile = signed out, with an empty planner. Supabase is unreachable on purpose: a run can never touch Val's account.
  const chrome = spawn(CHROME, ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--mute-audio', '--hide-scrollbars', '--host-resolver-rules=MAP *.supabase.co ~NOTFOUND', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  kids.push(chrome); chrome.once('exit', (c, sig) => close(1, `Chrome exited (${sig || c})`));
  const wsUrl = await new Promise((r, j) => { let b = ''; chrome.stderr.on('data', (d) => { b += d; const m = b.match(/DevTools listening on (ws:\S+)/); if (m) r(m[1]); }); setTimeout(() => j(new Error(`Chrome never answered: ${b}`)), 15000).unref(); });
  const pages = await (await fetch(`http://${new URL(wsUrl).host}/json/list`)).json();
  const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('no DevTools connection')); });
  let seq = 0; const waiting = new Map(), errors = [], requests = new Map();
  const send = (method, params = {}) => new Promise((r, j) => { const id = ++seq; waiting.set(id, { r, j, method }); ws.send(JSON.stringify({ id, method, params })); });
  ws.onclose = () => close(1, 'Chrome closed the DevTools connection');
  const note = (kind, text) => { if (errors.length < 200) errors.push({ at: new Date().toISOString(), kind, text }); };
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.j(new Error(`${w.method}: ${m.error.message}`)) : w.r(m.result); return; }
    const p = m.params;
    if (m.method === 'Runtime.exceptionThrown') note('uncaught', p.exceptionDetails.exception?.description || p.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && p.type === 'error') note('console.error', p.args.map((a) => a.value ?? a.description).join(' '));
    if (m.method === 'Network.requestWillBeSent') requests.set(p.requestId, p.request.url);
    if (m.method === 'Network.responseReceived' && p.response.status >= 400) note(`http ${p.response.status}`, p.response.url);
    if (m.method === 'Network.loadingFailed' && !p.canceled) note('request failed', `${requests.get(p.requestId)} ${p.errorText}`);
    if (m.method === 'Inspector.targetCrashed') close(1, 'the page crashed');
    if (m.method === 'Page.javascriptDialogOpening') { note('dialog', p.message); send('Page.handleJavaScriptDialog', { accept: false }); }
  };
  await Promise.all(['Page', 'Runtime', 'Network', 'DOM', 'Accessibility', 'Inspector'].map((d) => send(`${d}.enable`)));
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const js = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const call = (fn, ...a) => js(`(${fn})(...${JSON.stringify(a)})`);
  const setSize = async (name) => {
    if (!SIZES[name]) throw new Error(`size is one of ${Object.keys(SIZES).join(', ')}`);
    const [width, height, deviceScaleFactor, mobile] = SIZES[name]; size = name;
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
  };
  const settled = async () => {   // the page is up, the station is showing, and nothing is mid-morph
    for (let i = 0; i < 150; i++) {
      if (await call(() => { const st = document.documentElement?.dataset.station; if (document.readyState !== 'complete' || !st) return false; if (st === 'pond') return !!document.querySelector('.pond-doors a'); return !!document.querySelector('#panels .is-in:not([hidden])'); })) { await wait(700); return; }
      await wait(100);
    }
    throw new Error('the page never settled (no station panel). Look at `errors` and a `shot`.');
  };
  const load = async () => { await send('Page.navigate', { url: `${url}${query ? `?${query}` : ''}#planner/today` }); await settled(); };

  // ---------- finding things ----------
  const box = (id) => send('DOM.resolveNode', { backendNodeId: id }).then(({ object }) => send('Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true, functionDeclaration: `function () {
    const el = this.nodeType === 1 ? this : this.parentElement; if (!el || el.closest('[hidden], [inert]')) return null;
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility === 'hidden' || cs.display === 'none') return null;
    const top = document.elementFromPoint(x, y), hit = !!top && (el === top || el.contains(top) || top.contains(el) && !!top.closest('label, a, button'));
    const say = (n) => n ? '<' + n.tagName.toLowerCase() + (n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\\s+/).join('.') : '') + '>' : 'outside the viewport';
    return { x, y, w: Math.round(r.width), h: Math.round(r.height), hit, over: hit ? null : say(top), disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true' };
  }` })).then((r) => r.result.value);
  const root = async () => (await send('DOM.getDocument', { depth: 0 })).root;
  async function matches(o) {
    if (o.css) {
      const { nodeIds } = await send('DOM.querySelectorAll', { nodeId: (await root()).nodeId, selector: o.css });
      return Promise.all(nodeIds.map(async (nodeId) => ({ id: (await send('DOM.describeNode', { nodeId })).node.backendNodeId, name: o.css })));
    }
    if (!o.role && !o.name) throw new Error('say what: --role button --name "…"  or  --css "…"');
    const { nodes } = await send('Accessibility.queryAXTree', { backendNodeId: (await root()).backendNodeId, ...(o.role ? { role: o.role } : {}), ...(o.exact && o.name ? { accessibleName: o.name } : {}) });
    const want = (o.name || '').toLowerCase();
    return nodes.filter((n) => !n.ignored && n.backendDOMNodeId && (n.name?.value || '').toLowerCase().includes(want)).map((n) => ({ id: n.backendDOMNodeId, name: n.name?.value, role: n.role?.value }));
  }
  async function find(o) {   // waits up to 5 s for it to be there and to stop moving
    let last = null, seen = [];
    for (let i = 0; i < 50; i++, await wait(100)) {
      seen = []; for (const m of await matches(o)) { const b = await box(m.id).catch(() => null); if (b) seen.push({ ...m, ...b }); }
      const m = seen[+(o.nth || 0)];
      if (m && last && last.id === m.id && Math.abs(last.x - m.x) < 1 && Math.abs(last.y - m.y) < 1) {
        if (seen.length > 1 && o.nth == null) throw new Error(`${seen.length} things match. Add --nth, --exact or a longer name:\n${seen.map((x, k) => `  ${k}: ${x.role || ''} "${x.name}"`).join('\n')}`);
        return m;
      }
      last = m || null;
    }
    throw new Error(`not on screen: ${JSON.stringify({ role: o.role, name: o.name, css: o.css, nth: o.nth })}`);
  }
  async function press(m, double) {
    if (m.disabled) throw new Error(`"${m.name}" is disabled`);
    if (!m.hit) throw new Error(`"${m.name}" can't be pressed: ${m.over} is on top of it at ${Math.round(m.x)},${Math.round(m.y)}`);
    if (SIZES[size][3]) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: m.x, y: m.y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
    else {
      const at = { x: m.x, y: m.y, button: 'left', clickCount: 1 };
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: m.x, y: m.y }); await wait(60);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at }); await wait(40); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at });
      if (double) { await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, clickCount: 2 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, clickCount: 2 }); }
    }
    await wait(250);
  }
  const VK = { Enter: 13, Escape: 27, Tab: 9, Space: 32, Backspace: 8, Delete: 46, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Home: 36, End: 35 };
  async function key(combo) {
    const parts = combo.length > 1 ? combo.split('+') : [combo], k = parts.pop(), bits = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };
    if (k.length > 1 && !VK[k]) throw new Error(`unknown key ${k}`);
    const modifiers = parts.reduce((n, p) => n + (bits[p] || 0), 0), one = k.length === 1;
    const text = modifiers & 6 ? undefined : k === 'Enter' ? '\r' : k === 'Space' ? ' ' : one ? k : undefined;
    const ev = { modifiers, key: k === 'Space' ? ' ' : k, code: one ? (/[a-z]/i.test(k) ? `Key${k.toUpperCase()}` : '') : k, windowsVirtualKeyCode: VK[k] || k.toUpperCase().charCodeAt(0) };
    await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...ev, ...(text ? { text } : {}), ...(modifiers & 4 && k === 'a' ? { commands: ['selectAll'] } : {}) });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...ev }); await wait(120);
  }

  const focused = () => call(() => { const a = document.activeElement; if (!a || a === document.body) return 'nothing'; const r = a.getBoundingClientRect(); return { tag: a.tagName.toLowerCase(), class: a.className || undefined, name: a.getAttribute('aria-label') || a.textContent.trim().slice(0, 80), visible: r.width > 0 && r.height > 0 }; });
  const run = {
    async doctor() {
      const at = await js('location.href'), sup = await js(`!!localStorage.getItem('hub.v1.auth')`), gl = await js(`!!document.querySelector('#world canvas')`);
      const served = await (await fetch(`${url}src/main.js`)).text(), checks = {
        'site answers from this checkout': served.includes('App shell: hash router') && realpathSync(vite.spawnargs[1]).startsWith(ROOT),
        'browser is on that site': at.startsWith(url), 'signed out (throwaway profile)': !sup, 'a page is showing': !!(await js('document.documentElement.dataset.station')), 'no uncaught errors': !errors.some((e) => e.kind === 'uncaught'),
      };
      const bad = Object.values(checks).includes(false), text = Object.entries(checks).map(([k, v]) => `${v ? '✓' : '✗'} ${k}`).join('\n') + `\n  at ${at}, ${size}, 3D room: ${gl ? 'drawing' : 'still picture'}`;
      if (bad) throw new Error(`not worth driving\n${text}`); return text;
    },
    async goto({ _: [hash] }) { if (!/^#/.test(hash || '')) throw new Error("goto '#planner/today'"); await js(`location.hash = ${JSON.stringify(hash)}`); await wait(300); await settled(); return js('location.hash'); },
    async reload() { await wait(400); await send('Page.reload'); await wait(500); await settled(); return js('location.hash'); },
    async size({ _: [name] }) { await setSize(name); await wait(500); return `${name} ${SIZES[name].slice(0, 2).join('×')}`; },
    async controls({ _: [css] }) {
      const scope = css ? await call((c) => [...document.querySelectorAll(c)].map((n) => n.className), css) : null; if (scope && !scope.length) throw new Error(`nothing matches ${css}`);
      return call((c) => {
        const out = [];
        for (const r of document.querySelectorAll(c || 'body')) for (const el of r.querySelectorAll('a[href], button, input, select, textarea, [contenteditable="true"], [role="button"], [tabindex="0"]')) {
          const b = el.getBoundingClientRect(); if (!b.width || !b.height || el.closest('[hidden], [inert]') || getComputedStyle(el).visibility === 'hidden') continue;
          const x = b.left + b.width / 2, y = b.top + b.height / 2, top = document.elementFromPoint(x, y), off = x < 0 || y < 0 || x > innerWidth || y > innerHeight;
          out.push(`${(el.getAttribute('role') || el.tagName.toLowerCase()).padEnd(9)} "${(el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 70)}"  ${Math.round(b.width)}×${Math.round(b.height)}${el.disabled ? '  disabled' : ''}${off ? '  off screen' : top && !el.contains(top) && !top.contains(el) ? `  COVERED by .${String(top.className?.baseVal ?? top.className).split(' ')[0]}` : ''}`);
        }
        return out.join('\n');
      }, css || null);
    },
    async click({ _, ...o }) { const m = await find(o); await press(m, o.double); return `pressed ${m.role || ''} "${m.name}" (${m.w}×${m.h})`; },
    async drag({ 'to-css': css, 'to-nth': nth = 0, hold = 0, shot, ...o }) {
      await find(o); const b = await find({ _: [], css, nth }), a = await find(o), to = (type, x, y, buttons = 1) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x, y: a.y }); await to('mousePressed', a.x, a.y);
      for (let i = 1; i <= 8; i++) { await to('mouseMoved', a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8); await wait(25); }
      await wait(+hold); if (shot) await this.shot({ _: [shot] });
      await to('mouseReleased', b.x, b.y, 0); await wait(250); return `dragged "${a.name}" to "${b.name}"`;
    },
    async fill({ _: [text = ''], ...o }) { const m = await find(o); await press(m); await key('Meta+a'); await key('Backspace'); if (text) await send('Input.insertText', { text }); await wait(120); return `filled "${m.name}"`; },
    async type({ _: [text = ''] }) { for (const c of text) { if (c === '\n') await key('Enter'); else await send('Input.dispatchKeyEvent', { type: 'char', text: c }); await wait(12); } await wait(150); return `typed ${text.length} characters`; },
    async press({ _: [k = ''] }) { await key(k); return { pressed: k, focus: await focused(), at: await js('location.hash') }; },
    async text({ _: [css = '#panels'] }) { return call((c) => { const n = [...document.querySelectorAll(c)].filter((x) => x.getClientRects().length); if (!n.length) throw new Error(`nothing visible matches ${c}`); return n.map((x) => x.innerText.trim()).join('\n---\n'); }, css); },
    focus: focused,
    async stored({ _: [slice] }) { await wait(450); return call((k) => { const d = JSON.parse(localStorage.getItem('hub.v1.planner') || 'null'); if (!d) return 'nothing saved yet'; if (k && !(k in d)) throw new Error(`no slice ${k}`); return k ? d[k] : d; }, slice || null); },
    async errors() { return errors.length ? errors : 'none'; },
    async shot({ _: [name] }) {
      if (!/^[\w-]+$/.test(name || '')) throw new Error('shot <name>: letters, digits, - and _');
      const { data } = await send('Page.captureScreenshot', { format: 'png' }), file = join(EVIDENCE, `${name}.png`);
      writeFileSync(file, Buffer.from(data, 'base64')); return file;
    },
    async eval({ _: [code] }) { return (await js(code)) ?? 'undefined'; },
  };

  const token = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); let line = Promise.resolve();
  const control = createServer((req, res) => {
    let b = ''; req.on('data', (d) => (b += d));
    req.on('end', () => {
      const reply = (v) => res.end(JSON.stringify(v));
      if (req.headers['x-token'] !== token) { res.statusCode = 403; return reply({ error: 'not yours' }); }
      const { cmd: c, o } = JSON.parse(b);
      line = line.then(() => (Object.hasOwn(run, c) ? run[c](o) : Promise.reject(new Error(`no command "${c}". Try help.`)))).then((ok) => reply({ ok }), (e) => reply({ error: e.message }));   // one at a time
    });
  });
  const cport = await freePort(); await new Promise((r) => control.listen(cport, '127.0.0.1', r));
  await setSize(size); await load();
  writeFileSync(SESSION, JSON.stringify({ ready: true, pid: process.pid, url, control: cport, token, size }), { mode: 0o600 });
}
