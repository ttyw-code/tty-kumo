# 审计报告 — Modern Web Guidance 合规（2026-12-24 复审）

**依据**：`.agents/skills/modern-web-guidance`（与 `.workbuddy/skills/modern-web-guidance` 内容一致）
**范围**：renderer 全部源码 + 12-15 之后新增/改动的 UI（滚动条、回到底部、发送框、Markdown 渲染、DevTools 开关）
**方式**：人工逐条对照指南。机器扫描 `legacy-scan` 因本机 Node undici 不吃代理、npx 超时未能运行。
**性质**：**已改代码，未提交**，供审核。共 5 文件 / 17 行增、9 行删。

## 已修（真缺陷，对应指南强制项）

| # | 位置 | 违反指南 | 问题 → 改法 |
|---|---|---|---|
| 1 | `message/index.tsx` | `ui-behaviors/motion.md` Respect reduced motion | `scrollTo({behavior:'smooth'})` 与回到底部按钮 `transition-[opacity,translate]` 无视系统「减少动态效果」→ 用 `matchMedia('(prefers-reduced-motion: reduce)')` 切换 `behavior:'auto'`，按钮加 `motion-reduce:transition-none` |
| 2 | `sidebar/index.tsx` | `motion.md`（只过渡具体属性 + reduced motion） | `transition-all duration-300` 过渡所有属性且无 reduced-motion → 改 `transition-[width] duration-300 motion-reduce:transition-none` |
| 3 | `chatList/index.tsx` + `main.css` | `accessibility.md` Mandatory 2.4.7 Focus Visible | 「更多」按钮 `outline-none` 禁用原生焦点圈却无替代 → 改 `focus-visible:outline-2 ... outline-accent`；且 `.chat-ellipsis` 仅 `:hover` 显示，键盘聚焦时不可见 → CSS 补 `:focus-within` |
| 4 | `chatList/index.tsx`、`chatInput/index.tsx` | `accessibility.md` 2.5.8 Target Size ≥24×24 | 图标按钮（更多/加附件/麦克风）点击区仅 14–18px → 补 `min-w-6 min-h-6`（24px）+ `focus-visible` 轮廓；统一 `inline-flex` 消除 display 冲突 |
| 5 | `chatList/index.tsx` | `visual-design/customize-scrollbar-color-and-thickness.md` 一致性 | 会话列表滚动条未套 `.chat-scroller`，与消息区新定制滚动条不协调、无高对比适配 → 补 `chat-scroller` 类 |

## 符合规范（无需改）

- `color-scheme` / `light-dark()` / meta 同步 / `matchMedia` 跟随系统（`dark-mode.md`）✅
- `.chat-scroller` 的 `scrollbar-color` + `prefers-contrast: more` 高对比覆盖 ✅
- IME 安全提交（`ime-safe-enter-submit.md`）、`role="alert"` 错误播报、`<main>`/`<nav>` 地标 ✅
- `contextMenu` 的 `position-try-fallbacks`、方向键/Home/End/Esc、焦点归还 ✅
- `content-visibility:auto` + `contain-intrinsic-size`（`break-up-long-tasks`）✅
- 色值全部走语义 token、状态不只靠颜色（WCAG 1.4.1）✅
- Markdown 渲染无 `dangerouslySetInnerHTML`、链接安全协议白名单（`sanitize-untrusted-html.md`）✅

## 未改（建议 / 产品决策，供审核定夺）

| 项 | 说明 |
|---|---|
| 演示文案残留（`header` "Pro AI components showcase"/"Updated Just now"、`sidebar` "Bob"/"bob@example.com"） | 属产品内容，非指南合规项；旧审计 P1-7 已列为独立任务 |
| Forced Colors Mode (`forced-colors: active`) 系统色回退（`color.md`） | 桌面端高对比度增强；当前靠 HeroUI 语义 token 已有基础，未专门写 `@media (forced-colors: active)` |
| `toolConfirm` 的 `onOpenChange: () => {}` | 有意强制确认，已给用户文字说明，保留 |
| `header` 图标按钮 `hover:rounded-full` 无 :focus-visible 定制 | 未禁用原生 outline，浏览器默认焦点圈保留，符合「prefer native」 |
| Electron 37 不支持 `container-type: scroll-state`（需 144） | 回到底部走 IntersectionObserver fallback，已按指南实现 |

## 验证

- tsc 0 错误；vitest 19 文件 / 211 测试全绿；`yarn build` 通过
- 产物 CSS 确认含 `prefers-reduced-motion:reduce`、`:focus-within`、`:focus-visible`、`.min-w-6`/`.min-h-6`
