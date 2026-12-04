import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, fail } from './lib/args.mjs';
import { readJson, readText, writeText } from './lib/io.mjs';
import { abs } from './lib/paths.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skillDir = path.resolve(here, '..');

try {
  const args = parseArgs();
  const out = abs(args.out || '');
  if (!out) fail('--out <artifact-dir> is required');

  const reviewFile = abs(args.review || path.join(out, 'review.json'));
  const data = readJson(reviewFile, null);
  if (!data) fail(`review.json not found: ${reviewFile}`);

  const templateFile = path.join(skillDir, 'templates', 'review.html');
  const template = readText(templateFile);
  if (!template.includes('/*__REVIEW_DATA__*/')) {
    fail(`template placeholder missing: ${templateFile}`);
  }

  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const html = template.replace('/*__REVIEW_DATA__*/', json);
  const outFile = path.join(out, 'review.html');
  writeText(outFile, html);

  console.log(
    JSON.stringify(
      {
        ok: true,
        outFile,
        items: Array.isArray(data.items) ? data.items.length : 0,
      },
      null,
      2
    )
  );
} catch (err) {
  fail(err?.message || String(err));
}
