import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, fail } from './lib/args.mjs';
import { readJson, writeJson } from './lib/io.mjs';
import { abs } from './lib/paths.mjs';
import {
  spawnDetached,
  waitForUrl,
  parseUrlFromLog,
  waitForLogUrl,
  killTree,
} from './lib/proc.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

try {
  const args = parseArgs();
  const out = abs(args.out || '');
  if (!out || !fs.existsSync(path.join(out, 'context.json'))) {
    fail('--out <artifact-dir> with context.json is required');
  }

  const serveFile = path.join(out, 'serve.json');
  const ctx = readJson(path.join(out, 'context.json'));

  if (args.stop) {
    const current = readJson(serveFile, null);
    if (current?.pid) killTree(current.pid);
    writeJson(serveFile, { ...(current || {}), stoppedAt: new Date().toISOString() });
    console.log(JSON.stringify({ ok: true, stopped: current?.pid || null }, null, 2));
    process.exit(0);
  }

  const logFile = path.join(out, 'serve.log');
  let pid = null;
  let url = args.url || null;
  let command = null;
  // Appended logs keep dead URLs from earlier runs; start clean so
  // waitForLogUrl never picks a stale port.
  if (!args.url) fs.writeFileSync(logFile, '');

  if (url) {
    const reachable = await waitForUrl(url, { timeout: 5000 });
    if (!reachable) fail(`URL not reachable: ${url}`);
    url = reachable;
  } else if (ctx.type === 'npm') {
    command = ctx.start.command;
    pid = spawnDetached('npm', ['run', ctx.start.script], {
      cwd: ctx.root,
      logFile,
      shell: true,
    });

    let reachable = await waitForUrl(ctx.start.suggestedUrl, { timeout: 30000 });
    if (!reachable) {
      const found = parseUrlFromLog(logFile);
      if (found) reachable = await waitForUrl(found, { timeout: 30000 });
    }
    if (!reachable) {
      killTree(pid);
      fail(`dev server not reachable. See ${logFile}`);
    }
    url = reachable;
  } else if (ctx.type === 'static') {
    const serverScript = path.join(here, 'lib', 'static-server.mjs');
    command = `node ${serverScript} ${ctx.root} 0`;
    pid = spawnDetached(process.execPath, [serverScript, ctx.root, '0'], {
      cwd: ctx.root,
      logFile,
      shell: false,
    });

    const found = await waitForLogUrl(logFile, 15000);
    if (!found) {
      killTree(pid);
      fail(`static server did not start. See ${logFile}`);
    }
    const reachable = await waitForUrl(found, { timeout: 10000 });
    if (!reachable) {
      killTree(pid);
      fail(`static server not reachable at ${found}`);
    }
    url = reachable;
  } else {
    fail('unknown project type; pass --url <already-running-url>');
  }

  const serve = { url, pid, command, logFile, startedAt: new Date().toISOString() };
  writeJson(serveFile, serve);
  console.log(JSON.stringify({ ok: true, ...serve }, null, 2));
} catch (err) {
  fail(err?.message || String(err));
}
