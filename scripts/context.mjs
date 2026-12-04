import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, fail } from './lib/args.mjs';
import { readJson, writeJson } from './lib/io.mjs';
import { abs, resolveOut, isGit, addGitExclude, listFiles, rel } from './lib/paths.mjs';

const FRAMEWORKS = [
  ['next', 'next'],
  ['nuxt', 'nuxt'],
  ['@remix-run/react', 'remix'],
  ['astro', 'astro'],
  ['@sveltejs/kit', 'sveltekit'],
  ['svelte', 'svelte'],
  ['vite', 'vite'],
  ['@angular/core', 'angular'],
  ['react-scripts', 'cra'],
  ['vue', 'vue'],
  ['react', 'react'],
];

function detectFramework(deps) {
  for (const [dep, name] of FRAMEWORKS) {
    if (deps[dep]) return name;
  }
  return null;
}

function guessUrl(framework) {
  switch (framework) {
    case 'next':
    case 'nuxt':
    case 'cra':
      return 'http://localhost:3000';
    case 'vite':
    case 'svelte':
    case 'sveltekit':
      return 'http://localhost:5173';
    case 'astro':
      return 'http://localhost:4321';
    case 'angular':
      return 'http://localhost:4200';
    default:
      return 'http://localhost:3000';
  }
}

function collectNavLinks(root, htmlFiles) {
  const out = [];
  const seen = new Set();
  for (const relFile of htmlFiles.slice(0, 30)) {
    let text = '';
    try {
      text = fs.readFileSync(path.join(root, relFile), 'utf8');
    } catch {
      continue;
    }
    const re = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let match;
    while ((match = re.exec(text))) {
      const href = match[1].trim();
      if (!href || /^(#|https?:|mailto:|tel:|javascript:)/i.test(href)) continue;
      const label = match[2]
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
      const key = `${href}|${label}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ text: label || href, href });
      if (out.length >= 60) return out;
    }
  }
  return out;
}

function collectRoutes(root, framework) {
  const patterns = [];
  if (framework === 'next') {
    patterns.push(/^(pages|app)\/.+\.(js|jsx|ts|tsx|mdx)$/);
  } else {
    patterns.push(/^(src|app)\/.+\.(js|jsx|ts|tsx|vue|svelte|astro)$/);
  }
  return listFiles(root, (file) => {
    const r = rel(root, file);
    return patterns.some((re) => re.test(r));
  })
    .slice(0, 200)
    .map((file) => rel(root, file));
}

try {
  const args = parseArgs();
  const root = abs(args.root || '.');
  if (!fs.existsSync(root)) fail(`root not found: ${root}`);

  const out = resolveOut(root, args.out);
  addGitExclude(root, out);

  const pkg = readJson(path.join(root, 'package.json'), null);
  const deps = { ...(pkg?.dependencies || {}), ...(pkg?.devDependencies || {}) };
  const framework = detectFramework(deps);
  const scripts = pkg?.scripts || {};
  const startScript = ['dev', 'start', 'serve'].find((s) => scripts[s]) || null;

  const htmlFiles = listFiles(root, (file) => /\.html?$/i.test(file)).map((file) => rel(root, file));
  const type = pkg && startScript ? 'npm' : htmlFiles.length ? 'static' : 'unknown';
  const pages = htmlFiles.length ? htmlFiles : collectRoutes(root, framework);
  const navLinks = collectNavLinks(root, htmlFiles);

  const context = {
    root,
    out,
    type,
    framework,
    git: isGit(root),
    packageJson: pkg
      ? { name: pkg.name || null, version: pkg.version || null, scripts, framework }
      : null,
    start: startScript
      ? { script: startScript, command: `npm run ${startScript}`, suggestedUrl: guessUrl(framework) }
      : null,
    htmlFiles,
    pages,
    navLinks,
    generatedAt: new Date().toISOString(),
  };

  writeJson(path.join(out, 'context.json'), context);
  console.log(JSON.stringify({ ok: true, out, context }, null, 2));
} catch (err) {
  fail(err?.message || String(err));
}
