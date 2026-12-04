import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export function abs(p, base = process.cwd()) {
  return path.resolve(base, p);
}

export function stamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export function resolveOut(root, out) {
  const dir = out ? path.resolve(out) : path.join(root, '.product-polish', stamp());
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function isGit(root) {
  try {
    const out = execFileSync('git', ['-C', root, 'rev-parse', '--is-inside-work-tree'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.trim() === 'true';
  } catch {
    return false;
  }
}

export function gitRoot(root) {
  try {
    return execFileSync('git', ['-C', root, 'rev-parse', '--show-toplevel'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

export function addGitExclude(root, out) {
  const top = gitRoot(root);
  if (!top || !out) return false;

  // Default artifacts live under <root>/.product-polish/<timestamp>/.
  // Ignore the whole .product-polish/ parent, not each timestamped run.
  const defaultParent = path.join(root, '.product-polish');
  const target =
    out === defaultParent || out.startsWith(defaultParent + path.sep) ? defaultParent : out;

  const relOut = path.relative(top, target).split(path.sep).join('/');
  if (!relOut || relOut.startsWith('..')) return false;
  const line = relOut.replace(/\/?$/, '/');
  const exclude = path.join(top, '.git', 'info', 'exclude');
  fs.mkdirSync(path.dirname(exclude), { recursive: true });
  const cur = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : '';
  if (!cur.split(/\r?\n/).includes(line)) {
    fs.appendFileSync(exclude, (cur && !cur.endsWith('\n') ? '\n' : '') + line + '\n');
  }
  return true;
}

export function rel(root, p) {
  return path.relative(root, p).split(path.sep).join('/');
}

export function listFiles(root, filter = () => true, dir = root, acc = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const entry of entries) {
    if (['node_modules', '.git', '.product-polish', 'dist', 'build', '.next'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listFiles(root, filter, full, acc);
    else if (filter(full)) acc.push(full);
  }
  return acc;
}
