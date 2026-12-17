// Assemble the static demo bundle (dist/) used by GitHub Pages and releases.
// The server needs no build step; dist/ is the PWA shell with demo data.
import { cpSync, mkdirSync, rmSync, writeFileSync, readdirSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
cpSync('public', 'dist', { recursive: true });
writeFileSync('dist/.nojekyll', '');
const files = readdirSync('dist');
console.log(`build complete: dist/ contains ${files.join(', ')}`);
