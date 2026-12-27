# 审查协议

一次打磨的完整操作手册。按顺序执行；每一步都有产物和停止条件。

## 输入与降级

| 输入 | 做法 | 产物 |
|---|---|---|
| 本地有源码的 Web 项目 | 主场景：跑起来、实测、改代码 | 全套 |
| 线上 URL / 别人的产品 | **只读模式**：只出建议或可粘贴代码 | 建议 + 证据 |
| 截图 / 设计稿 | 只出评审意见，不碰代码 | 评审意见 |
| 从零做产品 | 不接，交给 `build-webapp` / `oil-ui` | — |

一次只审**一条主路径**。跨页可以，但不自动遍历全站。

## 脚本用法（快速开始）

所有脚本共用一个 `--out <artifact-dir>`。先跑 `context` 建目录，再把同一个 `--out` 传给后续脚本。

```bash
node scripts/context.mjs --root <project> --out <artifact-dir>
node scripts/serve.mjs   --out <artifact-dir>
# 写 <artifact-dir>/scenario.json
node scripts/states.mjs  --out <artifact-dir>
# 写 <artifact-dir>/findings.json
node scripts/packet.mjs  --out <artifact-dir> [--mode auto|git|patch] [--base <commit>]
node scripts/review-gpt.mjs --out <artifact-dir> [--dry-run] [--no-codex]
# 达到阈值时写 <artifact-dir>/review.json
node scripts/render.mjs  --out <artifact-dir>
node scripts/serve.mjs   --out <artifact-dir> --stop
```

- `serve`：静态项目起内置服务器；npm 项目读 `dev/start/serve` 脚本。`--stop` 收尾。
- `states`：默认读 `<out>/scenario.json`；`--headful` 可看真实浏览器。
- `packet`：`auto` 判断 git；`git` 用 `git diff`；`patch` 用 `snapshots/` 生成 `changes.patch`。
- `review-gpt`：`codex login` 后自动复审；未登录 / 不可用自动降级为 `review-prompt.md`。
- `render`：默认读 `<out>/review.json`，输出 `<out>/review.html`。
- `selftest`：用 `demo/` + `fixtures/` 跑一遍全链路（不含真实 codex 复审）。

## 步骤 0 · 上下文与主路径

读：`README`、`package.json`、路由表、导航、主要 CTA、已有产品文档。

判断项目类型：

- **静态**：有 `index.html`、无构建 → 起静态服务器。
- **npm**：有 `package.json` → 读 `scripts.dev` / `scripts.start`，起开发服务器。
- **其他**：请用户提供已启动的 URL。

给 **1–2 条主路径候选**，每条写：

- 入口
- 经过的页面 / 步骤
- 终点
- 为什么是主路径（导航权重 / CTA / README / 用户目标）

让用户选一条。用户已指定任务时，确认后直接进入下一步。

候选格式：

| # | 入口 | 经过 | 终点 | 为什么是主路径 |
|---|---|---|---|---|
| A | 首页 | 语言切换 → Skills 列表 | 某个 skill 详情 | 导航第三项 + 首页模块入口 |
| B | 首页 | 文章列表 → 文章正文 | 读完一篇 | 首屏「文章」模块 + 首页主 CTA |

记录环境：视口、浏览器、语言、`prefers-reduced-motion`。

## 步骤 1 · 基线

不改任何东西，按主路径走一遍。

- 每步截图到 `states/before-*`
- 记录空 / 错 / 慢 / 取消 / 返回的初始表现
- 记录当前动效：代码里有什么、实际看到什么

## 步骤 2 · 镜 1（系统承担复杂度）

读 `principles.md`，逐条对照八条原则，再过一遍三份补充清单：

- 八条原则（系统承担复杂度）
- 补充 A 视觉克制（总判据「让布局自己说话，能用画面就别用文字」；多余说明 / 无信息量小标签 / 布局表达关系 / 能用图别用字 / 选择做成按钮卡片 / 一屏一个重点 / 标签只给特别信息 / 不框套框 / 卡片有大小 / 阴影只给浮起元素 / 去渐变发光 / 去装饰 Emoji / 圆角 4–8px / 间距有节奏 / 塞满与过度卡片化 / 颜色阴影渐变是否有理由 / 高密度是否有层级）
- 补充 B 文案（说人话、写出用户处境、一句一意思、无文档腔、不解释技术实现、不编造数字留白、删多余说明、能删 30% 就继续删）
- 补充 C 产品哲学（真实交互、一次性界面也打磨、统一设计语言、设计呼应产品、给 AI 看参考图并指定参考部分、AI 实现 / 人主导判断、少限制词先自由发挥再对照清单打磨、定期复盘更新审美清单）

- 命中就记问题
- 不命中就写「未命中」——**不制造问题**
- 证据优先于印象

## 步骤 3 · 镜 2（状态变化）

读 `motion.md`，枚举这条流程上的状态：

- 每个页面 / 组件 × 十二状态中适用的那些
- 逐个触发，记录 `observed` / `inferred` / `unknown`
- 对照默认参数；偏离记录理由
- 额外确认：动画进出有空间连续性；日常操作克制，关键时刻的仪式感是否挡路或过度

不能实际触发的（如支付成功、权限不足），标 `inferred` 或 `unknown`，不假装验证过。

状态清单（按页面 × 十二状态，适用才填）：

| 页面 / 组件 | 出现 | 消失 | 移动 | 变大小 | 换内容 | 换图标 | 数值 | 按下 | 悬停 | 加载 | 完成 | 出错 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 首页 | ✓ | - | - | - | ✓ 语言切换 | - | - | ✓ | ✓ | - | - | - |
| Skills 列表 | ✓ | - | - | - | - | - | - | ✓ | ✓ | - | - | - |

## 步骤 4 · 合并与定级

- **去重**：同一根因合并成一条
- **分组**：按位置或根因
- **定级**：P0 / P1 / P2（见下）
- **标记必须先问**：业务规则、数据口径、不可逆操作、事实性文案
- 产出 `findings.json` 与 `report.md` 初稿

## 步骤 5 · 快照与修复

- 建 `.product-polish/<YYYY-MM-DD-HHmm>/`
- 受影响文件快照到 `snapshots/`
- git / gitlab 仓库：记录基线 commit（`git rev-parse HEAD`），确认工作区状态
- **先修 P0，再修 P1**；P2 记录不修（除非顺手且零风险）
- 一个逻辑改动一组；不混入无关重构
- 遇到「必须先问」的项，停下来问（含视觉方向、品牌语气、审美取舍）
- 每修完一组，跑一次主路径，避免错误累积
- 一次性界面（Onboarding 等）按需多轮迭代；判断是否改好由用户看真实交互后拍板

## 步骤 6 · 走查

从入口重新走完整路径，额外走：

- 空态
- 错误态
- 慢网 / 加载
- 取消
- 返回 / 后退
- 重复提交
- 刷新后状态

对比 before / after 截图；检查是否引入回归（布局、文案、状态）。

## 步骤 7 · codex 复审

生成 `packet.md`：

- 改了什么（diff / patch 摘要）
- 两镜问题清单（已修 / 未修）
- before / after 证据引用
- 验收清单

复审 prompt 要求：

- 以**产品审查者**视角，不评代码风格
- 找遗漏的状态、原则冲突、回归、没交代清楚的变化
- 输出：新问题 + 对已修项的质疑 + 优先级

调用 `codex exec`（非交互），设超时；只发 diff + 相关文件，不发密钥与无关隐私。

手动调用示例：

```bash
codex exec -s read-only "你是产品审查者。只评体验，不评代码风格。
读 packet.md 与 diff，找：遗漏状态、原则冲突、回归、没交代清楚的变化。
输出：新问题（含位置 / 证据 / 优先级）+ 对已修项的质疑。"
```

失败降级：写 `review-prompt.md`，让用户手动贴给 GPT。

处理意见：逐条对照证据，采纳 / 拒绝都写理由；**不盲从**。

## 步骤 8 · 用户实测与交付

- 打开页面（Windows `start`，macOS `open`）
- 给用户一段 30 秒测试脚本：

```markdown
1. 从这里开始：<URL / 入口>
2. 走这条路径：<步骤>
3. 重点看：<3–5 个状态 / 反馈>
4. 试异常：空 / 错 / 慢 / 取消 / 返回
5. 通过标准：<P0/P1 已修、无新增阻断>
```

- 交付：diff / patch、`report.md`、P2 待办、证据目录
- **不自动提交 / 合并**：用户明确要求才做，且优先新分支
- 用户通过后，更新需求文档与实施记录

## 问题记录格式

```json
{
  "id": "F-001",
  "location": "settings/profile#save",
  "lens": "principles",
  "principle": "按下有回应，还能撤回",
  "state": null,
  "severity": "P1",
  "evidence": {
    "type": "observed",
    "ref": "states/after-003.png"
  },
  "impact": "点保存后没有反馈，用户重复点击导致重复提交",
  "suggestion": "保存中禁用按钮并改文案；成功后 toast + 自动收起",
  "confidence": "high",
  "status": "fixed",
  "ask_first": false
}
```

`lens`：`principles` / `motion`。`status`：`open` / `fixed` / `recorded` / `asked` / `rejected`。

视觉克制 / 文案 / 产品哲学命中时，`lens` 仍写 `principles`，`principle` 写「视觉克制」「文案」「产品哲学」加具体条目（如「文案 · 能删 30% 就继续删」），不改 schema。

## 严重度

| 级别 | 定义 | 例子 |
|---|---|---|
| **P0 阻断** | 任务走不通、状态不明、会丢数据或误操作 | 提交无反馈导致重复扣款；删除无确认无撤销 |
| **P1 摩擦** | 多一步、要猜、没反馈、同一件事两处不一致 | 可推断的字段仍让用户填；成功静默；两处叫法不同 |
| **P2 细节** | 文案冗余、动效生硬、节奏 / 对齐不齐 | 每个字段下都有一行灰字；弹窗从中心突然出现 |

## 证据分级

| 类型 | 含义 | 能说什么 |
|---|---|---|
| `provided` | 用户提供 | 「用户提供的材料显示……」 |
| `observed` | 实际看到 / 触发 | 「实测看到……」 |
| `inferred` | 从代码 / 样式推断 | 「代码推断……」 |
| `unknown` | 无法确定 | 「未验证」 |

**截图不能证明行为；代码不能证明观感。** 没实测过的，不写「验证通过」。

## 产物目录

```
.product-polish/<YYYY-MM-DD-HHmm>/
  context.json
  serve.json
  snapshots/
  states/
  findings.json
  report.md
  diff.patch | changes.patch
  packet.md
  review-prompt.md
  review.html
```

截图命名：`before-<步骤>-<状态>.png` / `after-<步骤>-<状态>.png`，例 `before-02-skills-hover.png`。

git / gitlab 仓库：把 `.product-polish/` 写进 `.git/info/exclude`（只本地忽略，不改 tracked `.gitignore`）。只读模式落临时目录。

## 安全网

- 改动前快照受影响文件
- git / gitlab 仓库：`git diff`；否则 `changes.patch`
- 不碰无关文件
- 不自动 commit / merge
- 用户要求提交时：优先新分支，提交信息说明「product-polish: <流程名>」

## 完成标准

- [ ] P0 / P1 清零
- [ ] P2 全部记录成待办
- [ ] 两镜复查完成（含视觉克制 / 文案 / 产品哲学补充清单；去 AI 味逐条过一遍：布局自己说话、能图不字、多余说明 / 标签 / 阴影 / 渐变 / Emoji / 圆角 / 间距 / 编造数字）
- [ ] codex 复审无新增 P0 / P1
- [ ] 浏览器实测证据齐全（before / after），实测走的是真实交互
- [ ] 视觉方向 / 品牌取舍 / 审美决策由用户确认，不由 AI 拍板
- [ ] 用户亲手实测通过

## 脚本契约

Agent 只写 JSON，脚本做确定性动作：

| 脚本 | 输入 | 输出 |
|---|---|---|
| `context` | 项目根 | `context.json` |
| `serve` | `context.json` | `serve.json` |
| `states` | `scenario.json` + URL | `states/*` + `states.json` |
| `packet` | `findings.json` + 截图 + 快照 | `packet.md` + diff/patch |
| `review-gpt` | `packet.md` | `review-gpt.md` / `review-prompt.md` |
| `render` | `review.json` + 模板 | `review.html` |

判断（命中哪条原则、定级、怎么改、GPT 意见采不采）始终由 Agent 做。`schema/` 下的四个 JSON Schema 是 Agent 写文件时的格式约束。
