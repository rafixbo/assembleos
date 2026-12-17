// Dependency-free lint: syntax-check every JS file and scan for secrets.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const roots = ['src', 'public', 'test', 'scripts'];
const files = [];
function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(mjs|js)$/.test(entry)) files.push(path);
  }
}
for (const root of roots) walk(root);

let failed = false;
for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    failed = true;
    console.error(`syntax error in ${file}\n${err.stderr?.toString() || err.message}`);
  }
}

const secretPatterns = [
  /ghp_[A-Za-z0-9]{20,}/, /github_pat_[A-Za-z0-9_]{20,}/, /sk-[A-Za-z0-9]{20,}/,
  /AKIA[0-9A-Z]{16}/, /-----BEGIN (RSA |EC )?PRIVATE KEY-----/,
  /xox[baprs]-[A-Za-z0-9-]{10,}/,
];
for (const file of files) {
  const content = readFileSync(file, 'utf8');
  for (const pattern of secretPatterns) {
    if (pattern.test(content)) {
      failed = true;
      console.error(`possible secret in ${file} matching ${pattern}`);
    }
  }
  if (/\t/.test(content)) console.error(`warning: tab character in ${file}`);
}

if (failed) process.exit(1);
console.log(`lint clean: ${files.length} files syntax-checked, secret scan passed`);
