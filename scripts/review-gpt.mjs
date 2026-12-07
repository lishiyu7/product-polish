import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs, fail } from './lib/args.mjs';
import { readJson, readText, writeText, exists } from './lib/io.mjs';
import { abs } from './lib/paths.mjs';

function codexAvailable() {
  const result = spawnSync('codex', ['--version'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  return result.status === 0;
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
    '不要调用任何 skill、不要执行额外脚本或搜索；直接读 packet.md 与其中引用的文件即可。',
  ].join('\n');

  const promptFile = path.join(out, 'review-prompt.md');
  writeText(promptFile, prompt);

  if (args['dry-run']) {
    console.log(JSON.stringify({ ok: true, mode: 'dry-run', promptFile }, null, 2));
    process.exit(0);
  }

  if (args['no-codex'] || !codexAvailable()) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          mode: 'fallback',
          reason: args['no-codex'] ? '--no-codex' : 'codex unavailable',
          promptFile,
          hint: '把 review-prompt.md 贴给 GPT，或修好 codex 后重跑。',
        },
        null,
        2
      )
    );
    process.exit(0);
  }

  const lastFile = path.join(out, 'review-last.md');
  const rawFile = path.join(out, 'review-gpt.raw.log');
  // Default to a fast pass: low effort and a 5 minute cap. Pass
  // --effort high --timeout 900 for a deeper review.
  const timeoutSec = Math.max(30, Number(args.timeout || 300));
  const effort = args.effort || process.env.PRODUCT_POLISH_EFFORT || 'low';
  const startedAt = Date.now();
  // Prompt goes through stdin (`-`) to avoid Windows quoting issues.
  // cwd = artifact dir, so packet.md and review-last.md are relative.
  const result = spawnSync(
    'codex',
    [
      'exec',
      '-c',
      `model_reasoning_effort=${effort}`,
      '-s',
      'read-only',
      '--skip-git-repo-check',
      '-o',
      'review-last.md',
      '-',
    ],
    {
      cwd: out,
      shell: process.platform === 'win32',
      input: prompt,
      encoding: 'utf8',
      timeout: timeoutSec * 1000,
      maxBuffer: 32 * 1024 * 1024,
    }
  );
  const elapsedMs = Date.now() - startedAt;

  const raw = `${result.stdout || ''}\n${result.stderr || ''}`.trim();
  writeText(rawFile, raw || '(empty)');

  const last = exists(lastFile) ? readText(lastFile).trim() : '';
  const ok = result.status === 0 && last.length > 0;
  const reviewFile = path.join(out, 'review-gpt.md');
  writeText(reviewFile, ok ? last : raw || '(empty)');

  if (!ok) writeText(promptFile, prompt + '\n\n<!-- codex failed; paste the above into GPT -->\n');

  console.log(
    JSON.stringify(
      {
        ok,
        mode: ok ? 'auto' : 'fallback',
        status: result.status,
        timeoutSec,
        effort,
        elapsedMs,
        reviewFile,
        rawFile,
        promptFile,
        output: (ok ? last : raw).slice(0, 4000),
      },
      null,
      2
    )
  );
  process.exit(0);
} catch (err) {
  fail(err?.message || String(err));
}
