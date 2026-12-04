import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const skillDir = path.resolve(here, '..');
const demo = path.join(skillDir, 'demo');
const fixtures = path.join(skillDir, 'fixtures');
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const out = path.join(demo, '.product-polish', `e2e-${stamp}`);

function run(script, args) {
  const result = spawnSync(process.execPath, [path.join(here, script), ...args], {
    encoding: 'utf8',
    cwd: skillDir,
  });
  if (result.status !== 0) {
    console.error(`\n--- ${script} stdout ---\n${result.stdout}`);
    console.error(`\n--- ${script} stderr ---\n${result.stderr}`);
    throw new Error(`${script} failed with exit ${result.status}`);
  }
  return result.stdout;
}

const steps = [];
function step(name, fn) {
  const start = Date.now();
  fn();
  steps.push({ name, ms: Date.now() - start, ok: true });
}

fs.mkdirSync(out, { recursive: true });
for (const file of ['scenario.json', 'findings.json', 'review.json']) {
  fs.copyFileSync(path.join(fixtures, file), path.join(out, file));
}

let serving = false;
try {
  step('context', () => run('context.mjs', ['--root', demo, '--out', out]));
  step('serve', () => {
    run('serve.mjs', ['--out', out]);
    serving = true;
  });
  step('states', () => run('states.mjs', ['--out', out]));
  step('packet', () => run('packet.mjs', ['--out', out, '--mode', 'patch']));
  step('review-gpt', () => run('review-gpt.mjs', ['--out', out, '--dry-run']));
  step('render', () => run('render.mjs', ['--out', out]));
} finally {
  if (serving) {
    try {
      run('serve.mjs', ['--out', out, '--stop']);
    } catch {
      // best effort
    }
  }
}

const required = [
  'context.json',
  'serve.json',
  'states.json',
  'states/01-home-home.png',
  'findings.json',
  'packet.md',
  'changes.patch',
  'review-prompt.md',
  'review.html',
];

const missing = required.filter((file) => !fs.existsSync(path.join(out, file)));
const ok = missing.length === 0;

console.log(
  JSON.stringify(
    {
      ok,
      out,
      steps,
      missing,
    },
    null,
    2
  )
);

process.exit(ok ? 0 : 1);
