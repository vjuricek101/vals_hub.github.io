// Colours come from src/tokens.css only (CLAUDE.md). Fails if any other stylesheet in src/ has a literal colour.
//   npm run lint:colours
// Canvas and WebGL colours in JS are out of scope here (the 3D scene sets its own materials).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/g;
let bad = 0;
for (const f of walk('src').filter((p) => p.endsWith('.css') && !p.endsWith('tokens.css'))) {
  const lines = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).split('\n');
  lines.forEach((l, i) => { for (const m of l.matchAll(LITERAL)) { bad++; console.log(`${f}:${i + 1}: ${m[0]} → use a token from src/tokens.css`); } });
}
if (bad) { console.log(`${bad} literal colour${bad > 1 ? 's' : ''}`); process.exit(1); }
console.log('colours: all from tokens');
