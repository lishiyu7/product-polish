import fs from 'node:fs';
import { chromium } from 'playwright-core';

const WINDOWS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

const MAC = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
];

const LINUX = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge',
];

export function systemBrowserPath() {
  const list = process.platform === 'win32' ? WINDOWS : process.platform === 'darwin' ? MAC : LINUX;
  return list.find((p) => fs.existsSync(p)) || null;
}

export async function launchBrowser({ headless = true } = {}) {
  const exe = systemBrowserPath();
  const attempts = [];
  if (exe) attempts.push({ executablePath: exe });
  attempts.push({ channel: 'chrome' }, { channel: 'msedge' });

  let lastError;
  for (const opts of attempts) {
    try {
      return await chromium.launch({ headless, ...opts });
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(
    `No usable browser. Tried ${attempts.map((a) => Object.keys(a).join('=')).join(', ')}. ` +
      `Install Chrome/Edge or run: npx playwright install chromium. Last error: ${lastError?.message || 'unknown'}`
  );
}
