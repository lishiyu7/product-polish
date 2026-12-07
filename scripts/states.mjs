import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, fail } from './lib/args.mjs';
import { readJson, writeJson } from './lib/io.mjs';
import { abs } from './lib/paths.mjs';
import { launchBrowser } from './lib/browser.mjs';

async function act(page, step, baseUrl, { id, statesDir, downloadsDir, meta }) {
  const target = step.path
    ? new URL(step.path, baseUrl).href
    : step.url
      ? new URL(step.url, baseUrl).href
      : baseUrl;

  switch (step.action) {
    case 'goto':
      await page.goto(target, { waitUntil: step.waitUntil || 'domcontentloaded' });
      break;
    case 'click':
      await page.click(step.selector, {
        timeout: step.timeout || 5000,
        ...(step.position ? { position: step.position } : {}),
      });
      break;
    case 'hover':
      await page.hover(step.selector, { timeout: step.timeout || 5000 });
      break;
    case 'press':
      await page.click(step.selector, { timeout: step.timeout || 5000 });
      break;
    case 'pressHold': {
      const el = await page.$(step.selector);
      if (!el) throw new Error(`selector not found: ${step.selector}`);
      const box = await el.boundingBox();
      if (!box) throw new Error(`no bounding box: ${step.selector}`);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      const name = `${id}-pressed.png`;
      await page.screenshot({
        path: path.join(statesDir, name),
        fullPage: !!step.fullPage,
        animations: 'disabled',
        caret: 'hide',
      });
      // Move away before releasing so the press does not trigger a click.
      await page.mouse.move(0, 0);
      await page.mouse.up();
      return `states/${name}`;
    }
    case 'type':
    case 'fill':
      await page.fill(step.selector, step.text || '', { timeout: step.timeout || 5000 });
      break;
    case 'select':
      await page.selectOption(step.selector, step.value, { timeout: step.timeout || 5000 });
      break;
    case 'key':
      await page.keyboard.press(step.key);
      break;
    case 'scroll':
      await page.evaluate(([x, y]) => window.scrollTo(x, y), [step.x || 0, step.y || 0]);
      break;
    case 'wait':
      await page.waitForTimeout(step.ms || 500);
      break;
    case 'screenshot':
      break;
    case 'download': {
      fs.mkdirSync(downloadsDir, { recursive: true });
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: step.timeout || 10000 }),
        page.click(step.selector, { timeout: step.timeout || 5000 }),
      ]);
      const suggested = download.suggestedFilename() || `${id}.bin`;
      const file = path.join(downloadsDir, `${id}-${suggested}`);
      await download.saveAs(file);
      meta.download = {
        file: path.relative(path.dirname(downloadsDir), file).split(path.sep).join('/'),
        size: fs.statSync(file).size,
      };
      break;
    }
    case 'evaluate': {
      // page.evaluate treats a plain string as an expression. A scenario that
      // passes `() => { ... }` expects it to run, so call function expressions.
      const raw = String(step.script || '').trim();
      const expression = /^(\(|function\b|async\b)/.test(raw) ? `(${raw})()` : raw;
      await page.evaluate(expression);
      break;
    }
    default:
      throw new Error(`unknown action: ${step.action}`);
  }

  return null;
}

async function main() {
  const args = parseArgs();
  const out = abs(args.out || '');
  if (!out) fail('--out <artifact-dir> is required');

  const scenarioPath = abs(args.scenario || path.join(out, 'scenario.json'));
  const scenario = readJson(scenarioPath, null);
  if (!scenario) fail(`scenario.json not found: ${scenarioPath}`);

  const serve = readJson(path.join(out, 'serve.json'), null);
  const baseUrl = args.url || scenario.baseUrl || serve?.url;
  if (!baseUrl) fail('no base URL: pass --url, set scenario.baseUrl, or run serve first');

  const statesDir = path.join(out, 'states');
  const videoDir = path.join(out, 'video');
  const downloadsDir = path.join(out, 'downloads');
  fs.mkdirSync(statesDir, { recursive: true });
  fs.mkdirSync(videoDir, { recursive: true });

  const headless = !args.headful;
  const browser = await launchBrowser({ headless });
  const viewport = scenario.viewport || { width: 1440, height: 900 };
  const contextOptions = {
    viewport,
    locale: scenario.locale || 'zh-CN',
    reducedMotion: scenario.reducedMotion || 'no-preference',
  };
  if (scenario.hasTouch) contextOptions.hasTouch = true;
  if (scenario.isMobile) contextOptions.isMobile = true;

  let context;
  const videoLogs = [];
  if (scenario.video) {
    try {
      context = await browser.newContext({
        ...contextOptions,
        recordVideo: { dir: videoDir, size: viewport },
      });
    } catch (err) {
      videoLogs.push({ type: 'video', text: 'recordVideo unavailable; screenshots only', error: String(err) });
      context = await browser.newContext(contextOptions);
    }
  } else {
    context = await browser.newContext(contextOptions);
  }

  const page = await context.newPage();
  const logs = [...videoLogs];

  page.on('console', (msg) => {
    if (msg.type() === 'error') logs.push({ type: 'console', text: msg.text() });
  });
  page.on('pageerror', (err) => logs.push({ type: 'pageerror', text: String(err) }));
  page.on('requestfailed', (req) =>
    logs.push({ type: 'requestfailed', url: req.url(), failure: req.failure()?.errorText || null })
  );
  page.on('dialog', async (dialog) => {
    logs.push({ type: 'dialog', dialogType: dialog.type(), message: dialog.message() });
    await dialog.accept();
  });
  page.on('response', (res) => {
    if (res.status() >= 400) logs.push({ type: 'http', status: res.status(), url: res.url() });
  });

  const results = [];
  let failed = false;

  for (let i = 0; i < (scenario.steps || []).length; i++) {
    const step = scenario.steps[i];
    const id = step.id || `step-${String(i + 1).padStart(2, '0')}`;

    const startedAt = Date.now();
    try {
      const meta = {};
      const innerShot = await act(page, step, baseUrl, { id, statesDir, downloadsDir, meta });

      if (step.waitFor) {
        await page.waitForSelector(step.waitFor, { timeout: step.timeout || 5000 });
      }
      if (step.wait) {
        await page.waitForTimeout(step.wait);
      }

      let shot = innerShot;
      if (step.shot !== false && step.capture !== 'inner') {
        const label = typeof step.shot === 'string' ? `-${step.shot}` : '';
        const name = `${id}${label}.png`;
        await page.screenshot({
          path: path.join(statesDir, name),
          fullPage: !!step.fullPage,
        });
        shot = `states/${name}`;
      }

      results.push({
        id,
        action: step.action,
        selector: step.selector || null,
        state: step.state || null,
        shot,
        download: meta.download || null,
        evidence: 'observed',
        ms: Date.now() - startedAt,
        ok: true,
      });
    } catch (err) {
      failed = true;
      results.push({
        id,
        action: step.action,
        selector: step.selector || null,
        state: step.state || null,
        ok: false,
        error: String(err),
      });
      if (!step.optional) break;
    }
  }

  await context.close();
  await browser.close();

  let videos = [];
  try {
    videos = fs
      .readdirSync(videoDir)
      .filter((f) => f.endsWith('.webm'))
      .map((f) => `video/${f}`);
  } catch {
    videos = [];
  }

  const summary = {
    baseUrl,
    scenario: path.relative(out, scenarioPath).split(path.sep).join('/'),
    viewport,
    results,
    logs,
    videos,
    generatedAt: new Date().toISOString(),
  };

  writeJson(path.join(out, 'states.json'), summary);
  console.log(JSON.stringify({ ok: !failed, ...summary }, null, 2));
  process.exit(failed ? 1 : 0);
}

main().catch((err) => fail(err?.message || String(err)));
