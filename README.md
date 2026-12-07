# product-polish

> 对**已有 Web 产品**做体验打磨的 [Claude Code Skill](https://docs.anthropic.com/claude-code/skills)：两镜审查 → 直接改代码 → 浏览器实测 → codex 复审 → 上线。

## 为什么

产品上线前，体验问题往往散落在各处，靠感觉修：

- 系统明明能判断的事，还在让用户填；
- 当前步骤用不上的东西，全堆在首屏；
- 操作有反馈吗？能撤回吗？会不会误触？
- 状态变化是「有来有去」，还是「突然跳过去」？

`product-polish` 用两套尺子把这些问题变成可检查、可修、可复查的闭环。

## 两镜

### 镜 1 · 系统承担复杂度

八条原则，判「该不该有、顺不顺」：

1. 系统能判断的不交给用户
2. 此刻没用的不出现
3. 能替用户做的直接做
4. 同一件事，处处一致
5. 按下有回应，还能撤回
6. 不打断手上正在做的事
7. 常用的做好，会丢东西的难误触
8. 界面自己说明自己

每条保留原句，配 2–3 个可检验问题与反例。见 [`references/principles.md`](references/principles.md)。

### 镜 2 · 状态变化

不按部件查，按状态查：出现 / 消失 / 移动 / 变大小 / 换内容 / 换图标 / 数值跳动 / 按下 / 悬停 / 加载 / 完成 / 出错。

每处都问：**用户看得懂吗？是突然跳过去的，还是有来有去、交代清楚了？**

标准：动效是在解释发生了什么——东西从哪来、到哪去、和什么有关，而不是装饰。附默认参数区间与 `prefers-reduced-motion` 降级。见 [`references/motion.md`](references/motion.md)。

## Demo

`demo/` 是一个故意留了体验问题的任务清单页：两镜审查 + 多轮 codex 复审（每轮补真实证据），完整 before/after 与修法见 [`docs/demo/report.md`](docs/demo/report.md)。

| Before | After |
|---|---|
| ![before home](docs/demo/before-home.png) | ![after home](docs/demo/after-home.png) |
| ![before empty](docs/demo/before-empty.png) | ![after empty](docs/demo/after-empty.png) |

## 安装

```bash
git clone https://github.com/lishiyu7/product-polish.git ~/.claude/skills/product-polish
cd ~/.claude/skills/product-polish
npm install
```

或软链已有目录：

```bash
# macOS / Linux
ln -s "$PWD" ~/.claude/skills/product-polish
# Windows
mklink /D "%USERPROFILE%\.claude\skills\product-polish" "%CD%"
```

也可以用 `skillshare` 管理。安装后重开 Claude Code 会话。

## 使用

在 Claude Code 里直接说：

```
/product-polish 打磨首页 → 结账这条流程
```

或自然语言：

```
用 product-polish 审一下这个页面的体验、状态和动效
```

**触发**：显式调用 + 强信号自动（「打磨 / 优化这个页面的体验、状态、文案、动效」「审一下这条流程顺不顺」）。
**不触发**：从零做页面 / 新功能、视觉方向探索、纯代码审查、后端 / 性能 / 数据。

## 工作流

1. **定目标**：扫项目，给 1–2 条主路径候选，用户选一条。
2. **搭基线**：跑起来，按主路径走一遍，留证据。
3. **镜 1**：八条原则扫一遍。
4. **镜 2**：十二个状态逐个触发。
5. **合并定级**：P0 阻断 / P1 摩擦 / P2 细节；P0/P1 直接修，P2 记录。
6. **走查**：改完再走一遍，补空 / 错 / 慢 / 取消 / 返回。
7. **复审与交付**：打包 diff，调 `codex exec` 复审；打开页面让用户实测；不自动提交。

完整协议见 [`references/protocol.md`](references/protocol.md)。

## 脚本

所有脚本共用一个 `--out <artifact-dir>`。先 `context` 建目录，再传同一个 `--out`。

```bash
node scripts/context.mjs --root <project> --out <dir>
node scripts/serve.mjs   --out <dir> [--stop]
node scripts/states.mjs  --out <dir> [--headful]
node scripts/packet.mjs  --out <dir> [--mode auto|git|patch] [--max-shots 12] [--max-diff-lines 5000]
node scripts/review-gpt.mjs --out <dir> [--effort low|medium|high] [--timeout 300] [--no-codex] [--dry-run]
node scripts/render.mjs  --out <dir>
```

| 脚本 | 做什么 |
|---|---|
| `context` | 识别静态 / npm 项目、框架、启动方式、路由与页面 |
| `serve` | 起本地服务 + 健康检查；静态页零配置 |
| `states` | Playwright-core + 系统 Chrome/Edge，按 `scenario.json` 截图 / 录屏；结果带每步耗时 |
| `packet` | git 用 `git diff`，非 git 用快照生成 `changes.patch`，汇总复审包；默认 12 张关键截图、diff 超 5000 行截断 |
| `review-gpt` | `codex exec` 自动复审；默认低推理 / 300 秒，失败自动降级为 `review-prompt.md`；深审用 `--effort high --timeout 900` |
| `render` | 把 `review.json` 注入固定模板，生成 `review.html` |

**速度建议**：默认只生成 `packet.md` + `review-prompt.md`，不自动跑 codex；单页审核通常在分钟级完成。需要第二意见时再后台跑（单页 1 轮、跨页最多 2 轮，`--effort low --timeout 300`）；发版前深审用 `--effort high --timeout 900`。

产物落在目标项目的 `.product-polish/<时间戳>/`：`context.json`、快照、`states/`、`findings.json`、`report.md`、diff/patch、`packet.md`、`review.html`。

跑一遍自测：

```bash
npm run selftest
```

## 安全边界

- 改动前快照受影响文件；git / gitlab 仓库用 `git diff`，否则生成 `changes.patch`。
- 不自动 commit / merge；用户明确要求才做，且优先新分支。
- 只发 diff + 相关文件给 codex，不发密钥与无关隐私。
- P0/P1 清零、P2 记录即可交；不追求无限细节。

## 限制

- v1 只覆盖 **Web 前端**；不做原生 iOS / Android。
- 一次一条主路径，不自动遍历全站。
- 无源码（线上 URL）降级为只读建议，不声称已上线。
- 自动复审需要 `codex` CLI 可调用；调用失败时生成复审包，用户手动贴给 GPT。
- 默认需要系统 Chrome / Edge；没有时退回 Playwright 自带 Chromium。

## 依赖

- Node.js 18+
- `playwright-core`（`npm install`）
- Chrome 或 Edge
- 可选：`codex` CLI（自动复审）

## License

MIT © 2026 lishiyu7
