# Taskbox demo · before / after

> 用 product-polish 打磨 `demo/` 的完整记录。截图来自真实浏览器（Playwright + Chrome，1280×900），不是手绘。

## 流程

首页 → 添加任务 → 出错 → 更多选项 → 删除全部（确认 + 撤销）→ 空态 → 语言切换 → 载入示例。

## Before / After

| Before | After |
|---|---|
| ![before home](before-home.png) | ![after home](after-home.png) |
| ![before error](before-error.png) | ![after error](after-error.png) |
| ![before empty](before-empty.png) | ![after empty](after-empty.png) |

补充 after 证据：

| 状态 | 截图 |
|---|---|
| 更多选项（渐进披露） | ![after more](after-more.png) |
| 删除全部 · 二次确认 | ![after confirm](after-confirm.png) |
| 删除全部 · 撤销 toast | ![after toast](after-toast.png) |
| 语言切换 | ![after lang](after-lang.png) |
| 载入示例 | ![after seed](after-seed.png) |

## 改了什么

| ID | 问题 | 严重度 | 修法 | 证据 |
|---|---|---|---|---|
| F-001 | 城市必须手填，系统本可从时区推断 | P1 | 按时区自动填入 +「自动识别」标记；可改；语言切换同步更新 | before/after home |
| F-002 | 高级备注在第一步就出现 | P2 | 收进「更多选项」，用到再展开 | after-more |
| F-003 | 删除全部紧挨保存，无确认无撤销 | **P0** | 移到「危险操作」；二次点击确认；删除后 5s 内可撤销 | after-confirm / after-toast |
| F-004 | 语言切换整页瞬换、无过渡 | P1 | 内容 120ms 淡出/淡入；`prefers-reduced-motion` 下即时 | after-lang |
| F-005 | 按钮 / 链接没有按下态 | P1 | `:active` 轻微缩放 + 120ms 过渡 | after-confirm |
| F-006 | 空态一片空白 | P1 | 空态文案 +「载入示例」 | after-empty |
| F-007 | 每个字段下都有冗余灰字 | P2 | 删掉；靠标签、占位与「自动识别」chip 说明 | before/after home |
| F-008 | hover 没有过渡，状态切换生硬 | P2 | 150ms 背景 / 颜色过渡 | after-home |
| F-009 | 列表增删瞬变 | P2 | 进入 200ms、退出 150ms；单删/全删都带撤销 | after-toast |
| F-010 | 错误只标红，输入后不消失 | P2 | inline 文案 + focus + 输入即清除 | after-error |

## 证据与回归

- before：`docs/demo/before-*.png`
- after：`docs/demo/after-*.png`
- 状态清单：`demo/.product-polish/phase3/states.json`（本地，已 gitignore）
- 功能回归：城市自动推断、添加、单删撤销、全删二次确认 + 撤销、语言切换，全部通过。

## 结论

- **P0 / P1 清零**；P2 顺手修完，没有留待办。
- 未改产品范围（仍是任务清单），未重做视觉风格——这符合 skill 的定位：不改变产品是什么，只改变它用起来有多顺。
