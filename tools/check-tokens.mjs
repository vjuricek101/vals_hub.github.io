// Keeps src/tokens.css the one source of truth (docs/design/system.md).
//   npm run lint:tokens
// Fails on:
//   1. a literal duration or easing in a CSS transition/animation (use --dur-* and --ease/--ease-out/--ease-camera/--spring;
//      0s and `linear` are allowed)
//   2. a var(--x) that no stylesheet defines (typo or deleted token)
//   3. a JS colour mirror (src/world/paper.js TOK and NOTE) that no longer matches tokens.css
//   4. a note colour (--note-X with a --tint-X) missing from any of the places it must appear
// Warns (does not fail) on tokens in tokens.css that nothing uses.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
const files = walk('src');
const css = files.filter((p) => p.endsWith('.css'));
const js = files.filter((p) => p.endsWith('.js'));
const read = (p) => readFileSync(p, 'utf8');
const tokensSrc = noComments(read('src/tokens.css'));
const tokens = new Map([...tokensSrc.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const errors = [];
const lineOf = (s, i) => s.slice(0, i).split('\n').length;

// 1. literal timings
const TIMING_PROP = /(?:^|[;{\s])(transition(?:-duration|-delay|-timing-function)?|animation(?:-duration|-delay|-timing-function)?)\s*:\s*([^;}]+)/g;
for (const f of css.filter((p) => !p.endsWith('tokens.css'))) {
  const s = noComments(read(f));
  for (const m of s.matchAll(TIMING_PROP)) {
    let v = m[2];
    while (/var\([^()]*\)/.test(v)) v = v.replace(/var\([^()]*\)/g, '');   // innermost var() first, so fallbacks go too
    const hits = [...v.matchAll(/(?<![\w.-])(\d*\.?\d+m?s)\b|\b(ease(?:-in|-out|-in-out)?|cubic-bezier|steps)\b/g)]
      .map((h) => h[0]).filter((h) => !/^0+(\.0+)?m?s$/.test(h));
    if (hits.length) errors.push(`${f}:${lineOf(s, m.index)}: ${m[1]} uses ${hits.join(', ')} → use --dur-* / easing tokens`);
  }
}

// 2. undefined var() references (page-local custom properties count as defined where any stylesheet or script sets them)
const defined = new Set(tokens.keys());
for (const f of [...css, ...js]) for (const m of read(f).matchAll(/(--[\w-]+)\s*:/g)) defined.add(m[1]);
for (const f of js) for (const m of read(f).matchAll(/setProperty\(\s*['"`](--[\w-]+)/g)) defined.add(m[1]);
for (const f of css) {
  const s = noComments(read(f));
  for (const m of s.matchAll(/var\(\s*(--[\w-]+)\s*(,)?/g)) {
    if (!defined.has(m[1]) && !m[2]) errors.push(`${f}:${lineOf(s, m.index)}: var(${m[1]}) is not defined anywhere`);
  }
}

// 3. JS colour mirrors
const paper = read('src/world/paper.js');
const objAt = (name) => {
  const m = paper.match(new RegExp(`(?:const|export const) ${name} = \\{([\\s\\S]*?)\\};`));
  return m ? Object.fromEntries([...m[1].matchAll(/(\w+):\s*'([^']+)'/g)].map((x) => [x[1], x[2]])) : null;
};
const kebab = (k) => '--' + k.replace(/([a-z])(\d)/g, '$1-$2').replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
const same = (a, b) => a && b && a.toLowerCase() === b.toLowerCase();
const TOK = objAt('TOK'), NOTE = objAt('NOTE');
if (!TOK || !NOTE) errors.push('src/world/paper.js: TOK or NOTE not found (the check reads them)');
for (const [k, v] of Object.entries(TOK || {})) {
  const t = kebab(k);
  if (!tokens.has(t)) errors.push(`src/world/paper.js: TOK.${k} has no ${t} in tokens.css`);
  else if (!same(tokens.get(t), v)) errors.push(`src/world/paper.js: TOK.${k} is ${v} but ${t} is ${tokens.get(t)}`);
}
const ALIAS = { berry: 'blush' };   // round 16 notes, shown as blush
for (const [k, v] of Object.entries(NOTE || {})) {
  const t = `--note-${ALIAS[k] || k}`;
  if (!same(tokens.get(t), v)) errors.push(`src/world/paper.js: NOTE.${k} is ${v} but ${t} is ${tokens.get(t) ?? 'missing'}`);
}

// 4. note colour registry: every --note-X that has a --tint-X is a user-facing note colour
const plcss = read('src/pages/planner.css');
const ice = read('src/ice.js');
const shapeFor = (ice.match(/const SHAPE_FOR = \{([^}]*)\}/) || [, ''])[1];
const noteColours = [...tokens.keys()].filter((t) => t.startsWith('--note-')).map((t) => t.slice(7)).filter((c) => tokens.has(`--tint-${c}`));
for (const c of noteColours) {
  const need = [
    ['src/pages/planner.css', `[data-tint="${c}"]`, plcss.includes(`[data-tint="${c}"]`)],
    ['src/pages/planner.css', `.pl-swatch[data-c="${c}"]`, plcss.includes(`.pl-swatch[data-c="${c}"]`)],
    ['src/pages/planner.css', `.pl-note[data-color="${c}"]`, c === 'butter' || plcss.includes(`.pl-note[data-color="${c}"]`)],   // butter is the default
    ['src/pages/planner.css', `.pl-ball[data-color="${c}"]`, c === 'butter' || plcss.includes(`.pl-ball[data-color="${c}"]`)],
    ['src/world/paper.js', `NOTE.${c}`, !!NOTE?.[c]],
    ['src/ice.js', `SHAPE_FOR.${c}`, new RegExp(`\\b${c}:`).test(shapeFor)],
  ];
  for (const [f, what, ok] of need) if (!ok) errors.push(`${f}: note colour "${c}" needs ${what} (checklist in docs/design/system.md)`);
}

// unused tokens (warning only)
const everything = [...css.filter((p) => !p.endsWith('tokens.css')), ...js, 'index.html', 'public/404.html'].map((p) => { try { return read(p); } catch { return ''; } }).join('\n')
  + tokensSrc.replace(/(--[\w-]+)\s*:/g, '');   // tokens may be built from other tokens
const mirrored = new Set(Object.keys(TOK || {}).map(kebab));
const unused = [...tokens.keys()].filter((t) => !mirrored.has(t) && !new RegExp(`${t}(?![\\w-])`).test(everything));
if (unused.length) console.log(`note: ${unused.length} token${unused.length > 1 ? 's' : ''} unused: ${unused.join(' ')}`);

if (errors.length) { errors.forEach((e) => console.log(e)); console.log(`${errors.length} token problem${errors.length > 1 ? 's' : ''}`); process.exit(1); }
console.log(`tokens: ${tokens.size} defined; timings, mirrors and note colours line up`);
