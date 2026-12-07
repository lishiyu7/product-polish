import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { parseArgs, fail } from './lib/args.mjs';
import { readJson, writeJson, writeText, exists } from './lib/io.mjs';
import { abs, isGit, listFiles, rel } from './lib/paths.mjs';

function runCapture(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    ...options,
  });
  return {
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
  };
}

function gitDiff(root, base) {
  const args = ['-C', root, 'diff', '--no-color'];
  if (base) args.push(base);
  args.push('--', '.');
  const result = runCapture('git', args);
  if (result.status === 0) return result.stdout;
  const fallback = runCapture('git', ['-C', root, 'diff', '--no-color', '--', '.']);
  return fallback.stdout;
}

function normalizeDiffPaths(text, snapPath, currentPath, relFile) {
  const snap = snapPath.split(path.sep).join('/');
  const current = currentPath.split(path.sep).join('/');
  return text
    .split(/\r?\n/)
    .map((line) => {
      if (line.startsWith('diff --git ')) return `diff --git a/${relFile} b/${relFile}`;
      if (line.startsWith('--- ')) {
        return line.includes('/dev/null') ? '--- /dev/null' : `--- a/${relFile}`;
      }
      if (line.startsWith('+++ ')) {
        return line.includes('/dev/null') ? '+++ /dev/null' : `+++ b/${relFile}`;
      }
      return line;
    })
    .join('\n');
}

function buildPatchFromSnapshots(out, root) {
  const snapRoot = path.join(out, 'snapshots');
  if (!fs.existsSync(snapRoot)) return { patch: '', changed: [] };

  const files = listFiles(snapRoot, () => true).map((file) => rel(snapRoot, file));
  const chunks = [];
  const changed = [];

  for (const relFile of files) {
    const snap = path.join(snapRoot, relFile);
    const current = path.join(root, relFile);

    let result;
    if (exists(current)) {
      result = runCapture('git', ['diff', '--no-index', '--no-color', '--', snap, current]);
    } else {
      const empty = path.join(out, '.empty');
      if (!fs.existsSync(empty)) fs.writeFileSync(empty, '');
      result = runCapture('git', ['diff', '--no-index', '--no-color', '--', snap, empty]);
    }

    if (result.stdout.trim()) {
      chunks.push(normalizeDiffPaths(result.stdout, snap, current, relFile));
      changed.push(relFile);
    }
  }

  return { patch: chunks.join('\n'), changed };
}

function renderFindings(findings) {
  const items = findings.items || [];
  if (!items.length) return '_没有问题记录。_';
  const rows = items.map((item) => {
    const evidence = item.evidence
      ? `${item.evidence.type || ''}${item.evidence.ref ? ` · ${item.evidence.ref}` : ''}`
      : '';
    const lens = item.lens === 'motion' ? `状态 · ${item.state || ''}` : `原则 · ${item.principle || ''}`;
    return `| ${item.id} | ${item.location || ''} | ${lens} | ${item.severity || ''} | ${evidence} | ${item.impact || ''} | ${item.suggestion || ''} | ${item.status || 'open'} |`;
  });
  return [
    '| ID | 位置 | 命中 | 严重度 | 证据 | 影响 | 建议 | 状态 |',
    '|---|---|---|---|---|---|---|---|',
    ...rows,
  ].join('\n');
}

function renderEvidence(states, { maxShots = 12, referenced = new Set() } = {}) {
  if (!states?.results?.length) return '_没有状态截图。_';
  const allShots = states.results.filter((r) => r.shot);
  const chosen = [];
  const seen = new Set();
  // Keep screenshots the findings point at, then fill with the rest.
  for (const r of allShots) {
    if (seen.has(r.id)) continue;
    if (referenced.has(r.shot)) { chosen.push(r); seen.add(r.id); }
  }
  for (const r of allShots) {
    if (chosen.length >= maxShots) break;
    if (seen.has(r.id)) continue;
    chosen.push(r); seen.add(r.id);
  }
  const shots = chosen.map(
    (r) => `- ${r.id}${r.state ? `（${r.state}）` : ''}：\`${r.shot}\``
  );
  const downloads = states.results
    .filter((r) => r.download)
    .map((r) => `- ${r.id} 下载：\`${r.download.file}\`（${r.download.size} bytes）`);
  const omitted = allShots.length - chosen.length;
  if (omitted > 0) shots.push(`- 另有 ${omitted} 张状态截图未列入（已达 --max-shots ${maxShots}）`);
  return [...shots, ...downloads].join('\n') || '_没有状态截图。_';
}

function renderDialogs(states) {
  const dialogs = (states?.logs || []).filter((l) => l.type === 'dialog');
  if (!dialogs.length) return '';
  return [
    '',
    '## 页面对话框记录',
    '',
    ...dialogs.map((d) => `- ${d.dialogType}：${d.message || '(无文案)'}`),
  ].join('\n');
}

try {
  const args = parseArgs();
  const out = abs(args.out || '');
  if (!out) fail('--out <artifact-dir> is required');

  const ctx = readJson(path.join(out, 'context.json'), null);
  if (!ctx) fail('context.json not found');

  const findings = readJson(path.join(out, 'findings.json'), { flow: '', items: [] });
  const states = readJson(path.join(out, 'states.json'), null);
  const maxShots = Math.max(1, Number(args['max-shots'] || 12));
  const referenced = new Set(
    (findings.items || []).map((item) => item.evidence?.ref).filter(Boolean)
  );
  const maxDiffLines = Math.max(100, Number(args['max-diff-lines'] || 5000));

  const mode = args.mode || 'auto';
  let patch = '';
  let patchFile = '';
  let changedFiles = [];

  const useGit = mode === 'git' || (mode === 'auto' && isGit(ctx.root) && runCapture('git', ['-C', ctx.root, 'rev-parse', 'HEAD']).status === 0);

  if (useGit) {
    const base = args.base || ctx.baselineCommit || 'HEAD';
    patch = gitDiff(ctx.root, base);
    patchFile = path.join(out, 'diff.patch');
    try {
      changedFiles = execFileSync('git', ['-C', ctx.root, 'diff', '--name-only', base, '--', '.'], {
        encoding: 'utf8',
      })
        .split(/\r?\n/)
        .filter(Boolean);
    } catch {
      changedFiles = [];
    }
  } else {
    const built = buildPatchFromSnapshots(out, ctx.root);
    patch = built.patch;
    changedFiles = built.changed;
    patchFile = path.join(out, 'changes.patch');
  }

  writeText(patchFile, patch || '');
  const patchLines = (patch || '').split('\n');
  const packetPatch =
    patchLines.length > maxDiffLines
      ? `${patchLines.slice(0, maxDiffLines).join('\n')}\n... (diff truncated at ${maxDiffLines} lines; full patch: ${path.basename(patchFile)})`
      : patch || '(no diff)';

  const generatedAt = new Date().toISOString();
  const packet = [
    '# product-polish packet',
    '',
    `- 项目：\`${ctx.root}\``,
    `- 类型：${ctx.type}${ctx.framework ? ` · ${ctx.framework}` : ''}`,
    `- 流程：${findings.flow || '(未命名)'}`,
    `- 生成：${generatedAt}`,
    `- 模式：${useGit ? 'git diff' : 'changes.patch'}`,
    `- 基线：${args.base || ctx.baselineCommit || (useGit ? 'HEAD' : 'snapshots/')}`,
    '',
    '## 改了什么',
    '',
    changedFiles.length ? changedFiles.map((f) => `- \`${f}\``).join('\n') : '_没有检测到文件改动。_',
    '',
    '~~~diff',
    packetPatch,
    '~~~',
    '',
    '## 问题清单',
    '',
    renderFindings(findings),
    '',
    '## 状态证据',
    '',
    renderEvidence(states, { maxShots, referenced }),
    renderDialogs(states),
    '',
    '## 复审要求',
    '',
    '你是产品审查者，不是代码审查者。只评体验，不评代码风格。',
    '',
    '请回答：',
    '',
    '1. 有没有漏掉的状态、反馈、一致性？',
    '2. 已修项有没有引入回归或新的断裂？',
    '3. 有没有「用户看得懂吗」不过关的动效？',
    '4. 有没有 P0 / P1 被误降级？',
    '',
    '输出：新问题（位置 / 证据 / 严重度 / 建议）+ 对已修项的质疑 + 结论。',
    '不要调用任何 skill、不要执行额外脚本或搜索；直接读本文件与其中引用的文件。',
    '',
  ].join('\n');

  const packetFile = path.join(out, 'packet.md');
  writeText(packetFile, packet);
  writeJson(path.join(out, 'packet.json'), {
    packetFile,
    patchFile,
    mode: useGit ? 'git' : 'patch',
    changedFiles,
    findings: findings.items?.length || 0,
    states: states?.results?.length || 0,
    generatedAt,
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        out,
        packetFile,
        patchFile,
        mode: useGit ? 'git' : 'patch',
        changedFiles,
      },
      null,
      2
    )
  );
} catch (err) {
  fail(err?.message || String(err));
}
