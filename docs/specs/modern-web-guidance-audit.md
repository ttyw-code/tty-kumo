# 审计报告 — Modern Web Guidance 合规检查

**日期**：2026-12-15
**范围**：renderer 全部源码（19 个文件：HTML / TSX / CSS / store）
**方法**：skill 的开放式现代化流程 —— `legacy-scan` 机器扫描 + 按 `keepWhen`/`dropWhen` 核验 + 三路指南检索与源码对照
**性质**：先审计、后按优先级修复（2026-12-15 同日）。severity 中的「高」表示会影响实际用户。

## 修复状态（2026-12-15）

全部高/中优先级项已修复，低优先级按判断处理：

| 项 | 状态 |
|---|---|
| 1 IME 误发送 | ✅ 已修：`chatInput` 加 `isComposing` / `keyCode===229` 判断，新增 5 个用例 |
| 2 主题不同步 | ✅ 已修：meta 同步 + CSS `:root:has()` 映射 + 内联防闪脚本 + `matchMedia` change 监听 + `lang=zh-CN`，新增 4 个用例 |
| 3/4/7/8 无障碍语义 | ✅ 已修：图标按钮 aria-label、chatList role=button + 键盘、错误 role=alert、`<main>` 地标 |
| 5/6/9 context menu | ✅ 已修：menu/menuitem 语义、单一 tab stop、方向键/Home/End/Esc、焦点返回、`position-try-fallbacks`，新增 5 个用例 |
| 10 toolConfirm Esc | ✅ 已在弹窗内给用户说明「不能通过 Esc 关闭」（保留强制选择的设计） |
| 11 流式 delta | ❌ 剔除：每个 delta 只做 O(n) 浅遍历且未命中项复用引用，不构成指南意义上的长任务；`content-visibility:auto` 已加到消息项 |
| 12 原生 dialog | ❌ 剔除：HeroUI Modal（RAC）已补齐焦点/Esc，桌面场景下可接受 |

Browser support policy 已写进 `AGENTS.md`。

## 结论摘要

机器扫描命中 2 条，**核验后都是真缺陷**；三路人工审计又补出 10 条。最值得优先处理的是 **IME 误发送**（中文输入选字按回车会把半成品发出去）和 **主题不同步**（无 meta color-scheme、不跟随系统、启动闪白）。

## 高优先级

### 1. 中文输入法选字按回车会误发消息
- **位置**：`src/renderer/src/components/chatInput/index.tsx:27-29`
- **违反**：`ime-safe-enter-submit` —— 自定义 Enter 提交必须检查 `event.isComposing`
- **现状**：`if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }` —— 无任何合成态检查
- **影响**：中文/日文/韩文用户用输入法选字时按回车确认候选词，消息会在转换完成前被发出，得到半成品。对中文用户是核心体验缺陷
- **建议**：加 `!(e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229)`。Electron 37 是 Chromium，`isComposing` 已足够，但加 `keyCode === 229` 更稳

### 2. 主题切换与系统偏好、原生 UI 都不同步
- **位置**：`src/renderer/src/store/theme-context.ts:3-19`、`src/renderer/index.html:2`、`src/renderer/src/assets/main.css:4`
- **违反**：`dark-mode` + `dark-mode-toggle` —— 持久化覆盖必须同步 `<meta name="color-scheme">`，CSS 用 `color-scheme: light dark` + `light-dark()`；跟随系统时须监听 `matchMedia` 的 `change`
- **现状**：
  - 只 toggle `.dark` class 和 `data-theme`，不更新 meta
  - CSS 只有 `@custom-variant dark`，没有 `color-scheme` / `light-dark()`
  - `getInitialTheme()` 读一次 `matchMedia` 就完事，不监听系统切换
  - `<html>` 无 `lang="zh-CN"`，root 固定 `bg-gray-100` → 暗色启动闪白
- **影响**：系统切深浅色时应用不跟随；原生滚动条/表单控件主题不匹配；首次加载闪白；读屏语言错误
- **建议**： meta 同步 + `:root:has(meta[content=dark])` 映射到 CSS `color-scheme`；内联小脚本防 FOUC；加 `matchMedia` change 监听；`<html lang="zh-CN">`

## 中优先级

| # | 位置 | 违反指南 | 问题与建议 |
|---|---|---|---|
| 3 | `header/index.tsx:24-52`、`chatInput/index.tsx:47` | `accessibility` | 纯图标按钮（侧栏/设置/主题/退出/发送）无 `aria-label`，读屏只报"按钮"。补无障碍名称 |
| 4 | `chatList/index.tsx:26-30` | `html` | 会话项是 `div + onClick`，键盘不可达。改用 `<button>` 或加 role/tabindex + keydown |
| 5 | `contextMenu/index.tsx:22-41` | `menu` / `context-menu` | 自研 div 菜单无 role、无方向键/Home/End/Esc、打开不聚焦、每项各自 Tab 停。建议迁移到原生 popover + `menu` 语义，或补齐键盘导航与焦点管理 |
| 6 | `contextMenu/index.tsx:24-29` | `menu` | 无 Esc 关闭、关闭后焦点不返回触发元素 |
| 7 | `configModal/index.tsx:83` | `accessible-error-announcement` | 保存失败仅红色文字，无 `role="alert"` / `aria-live`，读屏无感知 |
| 8 | `app.tsx:73` | `accessibility` | 应用主体无 `<main>` 地标 |

## 低优先级

| # | 位置 | 违反指南 | 问题与建议 |
|---|---|---|---|
| 9 | `contextMenu/index.tsx:32` | `menu` | 纯 x/y 定位无边界翻转（flip），贴近窗口右/下沿会被裁切。用 `position-try` |
| 10 | `toolConfirm/index.tsx:25` | `platform-controls-dismiss-dialog` | `onOpenChange` 空实现，Esc / 遮罩关闭被吞。若是有意强制确认，应给用户明确提示 |
| 11 | `store/index.ts:393-402`、`message/index.tsx:25` | `break-up-long-tasks` | 每个 delta 都全量 `map` 整份消息数组；列表无 `content-visibility:auto` / 虚拟化。长会话高频流易形成长任务、拉低 INP |
| 12 | `configModal` / `toolConfirm` | `dialog` | 用 HeroUI Modal（基于 RAC）而非原生 `<dialog>`，缺少 `showModal` / `closedby` 原生语义 —— **RAC 已补齐焦点与 Esc，属可接受差异，非必须改** |

## ✅ 符合规范的部分

- `index.html` 有 doctype / charset / title；CSP 已配置（虽有 `'unsafe-inline'`，属安全维度另议）
- `configModal` 用 `<label>` 包裹输入、apiKey 为 `password` 类型
- `toolConfirm` 用原生 checkbox + 可见文字按钮
- 颜色全部走语义 token（accent / surface / foreground / danger），无硬编码色值
- 错误 / 停止 / 工具态带文字图标，不只靠颜色传达（WCAG 1.4.1）
- sidebar 用 `<nav>` 地标；HeroUI Modal 自带焦点圈与归还
- 无 gradient / shadow 滥用、无粘性栏干扰阅读

## ❌ 已剔除的误报 / 不适用项

| 项 | 剔除理由 |
|---|---|
| `viewport` meta 缺失 | Electron 固定窗口，非响应式网站 |
| `autocomplete="current-password"` | API Key 不是登录密码，`autofill-sign-in` 不适用 |
| `field-sizing: content` | 渐进增强；聊天框固定行高是合理设计 |
| Safari `isComposing` bug / `keyCode` fallback | Electron 37 基于 Chromium，无 WebKit 事件顺序问题（但保留 229 检查更稳） |
| Safari popover / `closedby` fallback | Electron Chromium 支持良好 |
| PWA 安装、浏览器 UI 主题 | 桌面应用不适用 |
| RAC `usePreventScroll` 在 `<html>` 设 `overflow:hidden` | 应用根本就 `overflow-hidden`，桌面无滚动条跳动 |
| `contrast-color()` / `@function` | 无动态背景文本场景，且 Chromium 138 尚未支持 |

## 建议的 Browser Support Policy（写进 AGENTS.md）

指南在受限 runtime（Electron / Tauri）下建议显式声明策略，避免后续反复讨论 fallback：

```md
**Browser Support:** Electron 37（Chromium 138）为唯一目标。
Baseline Widely Available 特性直接使用，不写 Safari / 旧版 fallback；
Newly Available 特性需特性检测并有轻量降级才可用。
```

## 复现命令

```bash
# 机器扫描（覆盖约 20% guides 的确定性规则）
npx.cmd -y modern-web-guidance@latest legacy-scan src/renderer --json --skill-version 2026_12_03-43a3eefc

# 检索 + 取指南
npx.cmd -y modern-web-guidance@latest search "modal confirmation dialog" --skill-version 2026_12_03-43a3eefc
npx.cmd -y modern-web-guidance@latest retrieve "dialog" --skill-version 2026_12_03-43a3eefc
```
