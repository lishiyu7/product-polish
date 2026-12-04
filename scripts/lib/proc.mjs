import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';

export function spawnDetached(
  command,
  args,
  { cwd, logFile, env, shell = process.platform === 'win32' } = {}
) {
  const out = logFile ? fs.openSync(logFile, 'a') : 'ignore';
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    detached: true,
    stdio: ['ignore', out, out],
    shell,
  });
  child.unref();
  return child.pid;
}

export async function waitForUrl(url, { timeout = 30000, interval = 500 } = {}) {
  const candidates = [url];
  if (url.includes('localhost')) candidates.push(url.replace('localhost', '127.0.0.1'));

  const start = Date.now();
  while (Date.now() - start < timeout) {
    for (const candidate of candidates) {
      try {
        const res = await fetch(candidate, { redirect: 'manual' });
        if (res.status < 500) return candidate;
      } catch {
        // keep waiting
      }
    }
    await new Promise((r) => setTimeout(r, interval));
  }
  return null;
}

export function parseUrlFromLog(logFile) {
  try {
    const text = fs.readFileSync(logFile, 'utf8');
    const matches = text.match(/https?:\/\/(?:localhost|127\.0\.0\.1):\d+/g);
    return matches ? matches[matches.length - 1] : null;
  } catch {
    return null;
  }
}

export async function waitForLogUrl(logFile, timeout = 15000, interval = 300) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const url = parseUrlFromLog(logFile);
    if (url) return url;
    await new Promise((r) => setTimeout(r, interval));
  }
  return null;
}

export function killTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        // already gone
      }
    }
  }
}
