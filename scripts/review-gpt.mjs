import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs, fail } from './lib/args.mjs';
import { readJson, readText, writeText, exists } from './lib/io.mjs';
import { abs } from './lib/paths.mjs';

function codexStatus() {
  const result = spawnSync('codex', ['login', 'status'], { encoding: 'utf8' });
  const text = `${result.stdout || ''}\n${result.stderr || ''}`.trim();
  const loggedIn = result.status === 0 && !/not logged in/i.test(text);
  return { loggedIn, text };
}

try {
  const args = parseArgs();
  const out = abs(args.out || '');
  if (!out) fail('--out <artifact-dir> is required');

  const packetFile = path.join(out, 'packet.md');
  if (!exists(packetFile)) fail('packet.md not found; run packet first');

  const ctx = readJson(path.join(out, 'context.json'), {});
  const findings = readJson(path.join(out, 'findings.json'), { flow: '', items: [] });

  const prompt = [
    '你是产品审查者，不是代码审查者。只评体验，不评代码风格。',
    '',
    `项目：${ctx.root || '(unknown)'}`,
    `流程：${findings.flow || '(未命名)'}`,
    `复审包：${packetFile}`,
    '',
    '请阅读 packet.md 与其中的 diff / 证据，回答：',
    '',
    '1. 有没有漏掉的状态、反馈、一致性？',
    '2. 已修项有没有引入回归或新的断裂？',
    '3. 有没有「用户看得懂吗」不过关的动效？',
    '4. 有没有 P0 / P1 被误降级？',
    '',
    '输出：新问题（位置 / 证据 / 严重度 / 建议）+ 对已修项的质疑 + 结论。',
    '不要重写代码。不要泛泛而谈。',
  ].join('\n');

  const promptFile = path.join(out, 'review-prompt.md');
  writeText(promptFile, prompt);

  if (args['dry-run']) {
    console.log(JSON.stringify({ ok: true, mode: 'dry-run', promptFile }, null, 2));
    process.exit(0);
  }

  const status = codexStatus();
  if (!status.loggedIn || args['no-codex']) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          mode: 'fallback',
          reason: status.loggedIn ? '--no-codex' : 'codex not logged in',
          promptFile,
          hint: 'codex login 后可自动复审；否则把 review-prompt.md 贴给 GPT。',
        },
        null,
        2
      )
    );
    process.exit(0);
  }

  const result = spawnSync(
    'codex',
    ['exec', '-s', 'read-only', '--skip-git-repo-check', '-C', out, prompt],
    {
      encoding: 'utf8',
      timeout: 10 * 60 * 1000,
      maxBuffer: 32 * 1024 * 1024,
    }
  );

  const output = `${result.stdout || ''}\n${result.stderr || ''}`.trim();
  const reviewFile = path.join(out, 'review-gpt.md');
  writeText(reviewFile, output || '(empty)');

  const ok = result.status === 0;
  if (!ok) writeText(promptFile, prompt + '\n\n<!-- codex failed; paste the above into GPT -->\n');

  console.log(
    JSON.stringify(
      {
        ok,
        mode: ok ? 'auto' : 'fallback',
        status: result.status,
        reviewFile,
        promptFile,
        output: output.slice(0, 4000),
      },
      null,
      2
    )
  );
  process.exit(0);
} catch (err) {
  fail(err?.message || String(err));
}
