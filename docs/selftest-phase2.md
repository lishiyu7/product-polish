# 阶段二自测

- **日期**：2026-12-04
- **命令**：`npm run selftest`
- **目标**：`demo/` 最小静态站（6 类典型体验问题）
- **结果**：`ok: true`，6 步全过，约 5 秒。

| 步骤 | 耗时 | 结果 |
|---|---|---|
| context | 186ms | 识别 static / 1 个页面 |
| serve | 515ms | 静态服务器 + 健康检查 |
| states | 3788ms | 6 个状态截图（含悬停 / 按下 / 出错 / 换内容） |
| packet | 127ms | `packet.md` + `changes.patch`（patch 模式） |
| review-gpt | 116ms | `--dry-run`：生成 `review-prompt.md` |
| render | 131ms | `review.html`（3 条问题，before/after 卡片） |

## 覆盖

- 静态项目的上下文识别、启动、健康检查、停止。
- Playwright-core + 系统 Chrome 驱动；截图、`pressHold`、hover、click。
- 快照 → `changes.patch` 的 patch 模式。
- 复审包生成；codex 未登录时的降级。
- 固定模板注入 + 采用/拒绝/待确认 + 导出决定。
- 全程约 5 秒。

## 未覆盖（留后续）

- 真实 `codex exec` 复审：阶段三已补测。codex 0.173.0 的 `login status` 可能显示 Not logged in，但 `codex exec` 实际可用；脚本现在以 `codex --version` + 实际调用为准，失败才降级。自动复审结果见阶段三实施记录。
- npm dev server 启动：当前 demo 是静态页；阶段四在 etta（静态）或真实 npm 项目上验证。
- 录屏：`scenario.video` 未启用；模板支持，但未验证 ffmpeg 可用性。
- 真实 diff 的 git 模式：手动验证过 `git diff` 路径；selftest 用 patch 模式。

## 产物

`demo/.product-polish/e2e-<时间戳>/`（已 gitignore）：

```
context.json
serve.json
serve.log
scenario.json
findings.json
review.json
states/
states.json
packet.md
changes.patch
review-prompt.md
review.html
```
