# AGENTS.md — tty-kumo

**交互语言：简体中文。所有对话、回复、代码注释均使用中文。**

Electron + Vite + React + TypeScript desktop app.

## Commands

```bash
yarn dev              # concurrent main build (watch，含 Electron 热重启) + renderer dev server
yarn build            # build:main then build:renderer
yarn build:main       # vite build --config vite.main.config.ts
yarn build:renderer   # vite build (renderer)
yarn typecheck        # tsc --noEmit（tsconfig 已设 noEmit）
yarn test             # vitest run
yarn start            # prestart 会先 yarn build，再 electron .
yarn pack:win         # build + electron-builder --win
yarn clean            # 删除 ./out（跨平台 node fs.rmSync）
```

Dev server runs on **port 5175** (not default 5173).
包管理器唯一是 **yarn 1.22**（`yarn.lock`）。Node 要求 `^20.19.0 || >=22.12.0`（`.nvmrc` 为 22）。

## Architecture

```
src/
  main/           Electron main process (main.ts, preload.ts, tray.ts)
  renderer/src/   React app entry (main.tsx, app.tsx)
  common/         Shared between main & renderer (IPC contract, session types, LCS)
  base/           VSCode-style primitives (Disposable, Emitter, Event, lifecycle)
  platform/       Platform abstractions (window, DI/graph)
```

- **UI framework**: HeroUI (`@heroui/react`) + Lucide icons (`lucide-react`) + Tailwind CSS v4（CSS-first，不要再加 `tailwind.config.ts`）
- **Database**: LowDB v7 running in a Node `worker_threads` (client: `src/main/database/persister.ts`, worker: `src/main/database/lowdb-worker.ts`). KV 是 `string → string`，每次 `put` 都会整文件重写 —— 别在流式回调里逐 delta 落盘
- **Session storage**: 会话与消息的**真相源在主进程** —— `src/main/agent/session.ts` 的 `SessionStore`（`chat:index` + `chat:{id}`）；渲染端 `store/index.ts` 只是投影。设计见 `docs/specs/phase2-session-persistence.md`
- **Tool safety**: 工具执行统一走 `DefaultToolRegistry.execute`，三层防护（`Tool.validate` 硬拦截 → `risk: 'confirm'` 弹窗放行 → 输出截断）。策略见 `docs/specs/tool-safety-guard.md`
- **Path alias**: `@/` → `src/` (configured in both `tsconfig.json` paths and Vite resolve aliases)

## Coding conventions

- **先接口后类**：新增一个类之前，必须先定义它的 TypeScript `interface`，并用**中文注释逐一描述接口中每个方法的用途**；类再 `implements` 该接口。目的：先定契约、便于替换实现与写测试替身，也让方法职责一目了然。命名可沿用现有 `IXxx` 风格（如 `IDBPersister`、`ISessionStore`）。示例：

  ```ts
  /** 会话真相源，负责聊天与消息的持久化 */
  interface ISessionStore {
    /** 按 chatId 读取会话及其消息，不存在时返回 undefined */
    load(chatId: string): Promise<Session | undefined>;
    /** 追加一条消息并更新索引 */
    appendMessage(chatId: string, msg: StoredMessage): Promise<void>;
  }

  class SessionStore implements ISessionStore {
    async load(chatId: string) { /* ... */ }
    async appendMessage(chatId: string, msg: StoredMessage) { /* ... */ }
  }
  ```

## Build details

- 主进程产物是 **ESM**（`.mjs`），输出到 `out/src/main/`：`main.mjs`、`preload.mjs`、`worker.mjs`，以及公共 chunk `chunk-ipc.mjs`
- Renderer 输出到 `out/renderer/`
- `"type": "module"` 与 `.mjs` 主进程产物一致
- `vite.main.config.ts` 有 `emptyOutDir: false`，让主/预加载/worker 三个入口及共享 chunk 共存；`sourcemap: true`，但打包 `files` 已排除 `out/**/*.map`
- 构建/测试只用 **Vite 6**（`resolutions.vite` 钉住）。`vite-plugin-oxc` 已移除（deprecated），React 由 `@vitejs/plugin-react` 处理
- `undici` 是**运行时依赖**（`agent/llm/proxy.ts` 用它让主进程 fetch 走系统代理），`vite.main.config.ts` external 含 `undici` 与 `node:module`，`electron-builder.yml` 的 files 显式带 `node_modules/undici/**` —— 改打包清单时别漏
- 旧的 `build-esbuild.js` 是遗留脚本，实际构建走 Vite

### preload 与 chunk 的边界

窗口是 `nodeIntegration: true` + `contextIsolation: true`，**没有 sandbox**，因此 preload 可以 `import` 共享 chunk（当前是 `./chunk-ipc.mjs`）。

但**所有 preload 引用的相对文件必须真实存在且被打进安装包**：`common/ipc.ts` 被 main 与 preload 共享后会被 rollup 抽成 `out/src/main/chunk-ipc.mjs`，preload 相对引用它。`chunkFileNames` 固定为 `chunk-[name].mjs` —— **别改回内容 hash 命名**（`emptyOutDir: false` 会不断累积死文件，而打包用的是 `out/**/*` glob，死 chunk 会进安装包）。若把打包清单改为显式列文件，**必须带上 chunk**。

`test/main/build-config.test.ts` 按当前窗口配置自适应：通用约束（入口匹配、preload 相对依赖存在、打包 `files` 覆盖 `out/**/*`）始终生效；sandbox 专属约束仅在检测到 `sandbox: true` 时生效。改构建脚本前先看它。

## Dev workflow gotchas

- 开发热重启由 `src/main/dev/restart-electron-plugin.ts` 的 `closeBundle` 钩子负责：`vite build --watch` 每次重建完成后直接 kill/spawn Electron，**不再用 nodemon + wait-on**（两个依赖已从 package.json 移除）
- 插件处理三个竞态：等旧进程 exit 再 spawn（避开单实例锁）、首次启动等 `tcp:127.0.0.1:5175` 就绪、进程退出时清理子进程
- `dev:main` 必须带 `TTY_DEV=1`，否则插件不启用（生产构建不会误启动 Electron）
- `VITE_DEV_SERVER_URL=http://localhost:5175` is set by the restart plugin — main process reads this to load from dev server vs file
- dev 下自动 `openDevTools()`，会刷出 Electron 上游无害的 `Autofill.enable` / `Autofill.setAddresses` -32601 日志（electron#41614/#46868）；设 `TTY_DEVTOOLS=0 yarn dev` 可关闭自动打开、清净 console，需调前端时按 F12 手动开
- **Preload path**: resolved from `out/src/main/preload.mjs` in both dev and packaged
- CSP headers in `renderer/index.html` allow `localhost:5175` connections; update if port changes
- Build order matters: `build:main` must complete before `build:renderer` in `yarn build` / `yarn start` (and `dev:electron` depends on main files existing)

## App lifecycle (main process)

- `app.requestSingleInstanceLock()` prevents duplicate instances
- `Main.start()` is essentially a no-op (empty `startup()`)
- Real init happens in `app.whenReady()` → `initApp()` → `createWindow()` → `createTray()`
- Window uses frameless/transparent mode with `nodeIntegration: true` and `contextIsolation: true`（无 `sandbox`）
- 窗口控制：`app:quit`、`app:window:minimize`、`app:window:close`，统一走 `window.ipcChannel.call(IPC.xxx)`；`window.appBridge` 已删除
- `platform/window/window.ts` has a `BaseWindow` wrapper class but `main.ts` uses raw `BrowserWindow` directly

## IPC

通道名唯一来源是 `src/common/ipc.ts` 的 `IPC` 常量 —— **不要在 preload 或 handler 里手写字符串**，`test/common/ipc.test.ts` 会检查。

- **所有请求-响应调用走 `window.ipcChannel.call(IPC.xxx, arg)`**。13 个 invoke 通道已全部迁移；`AgentBridge` 只剩 `onStream`（推送订阅），**不要再往上加具名方法**
- **反向请求（主 → 渲染）**：`RendererRequester` + `agent:request` / `agent:request:reply`（`INTERNAL_CHANNELS`，preload 内部处理）。渲染端用 `ipcChannel.register(服务名, handler)` 提供能力，服务名须在 `RENDERER_CHANNELS` 内；**handler 必须回信（成功失败都要）**
- **通道参数必须是单个可结构化克隆的值**。多参数命令打包成对象：`call(IPC.chatRename, { chatId, title })`，不能 `call(IPC.chatRename, chatId, title)`
- **preload 里有白名单**（`INVOKE_COMMANDS` / `EVENT_CHANNELS` / `RENDERER_CHANNELS`；反向请求通道在 `INTERNAL_CHANNELS`）—— contextIsolation 下泛型 call 不收口就等于把整个 `ipcRenderer` 交给渲染进程，别为了省事删掉
- 跨进程错误走 `IPCResult` 信封（`asIPCResult` 包、客户端 `call` 解）：直接 throw 会被 Electron 拼成一坨字符串、`code` 全丢
- `Event<T>` 统一来自 `@/base/event`，不要再就地定义
- 迁移步骤、错误 code 表与已知边界见 `docs/specs/ipc-channel.md`

## Browser Support

**Electron 37（Chromium 138）是唯一目标。** Baseline Widely Available 特性直接用，不写 Safari / 旧版 fallback；Newly Available 特性需特性检测并有轻量降级才可用。改前端 UI 时先查 `modern-web-guidance` 指南（项目级 skill 在 `.workbuddy/skills/modern-web-guidance/`）。审计结果与已剔除的不适用项见 `docs/specs/modern-web-guidance-audit.md`。

## Testing

`yarn test` runs **vitest** (config: `vitest.config.ts`, `happy-dom` + testing-library setup at `test/setup.ts`). 所有测试文件按 `src` 结构分类放在根目录 `test/` 下，内部用 `@/` 别名引用源码（与源码位置解耦）。`yarn test:watch` for watch mode. `yarn typecheck` 跑 `tsc --noEmit`，必须保持 0 错误（tsconfig include 已含 `test/**/*.ts(x)`）。

拒绝类断言要落在**副作用**上（如 `expect(fs.existsSync(target)).toBe(false)`），只验返回文案会漏掉静默失效。

## CI

GitHub Actions (`.github/workflows/electron-build.yml`) runs on windows/macos/ubuntu with Node 22（`.nvmrc`），依次执行 `yarn install --frozen-lockfile` → `yarn typecheck` → `yarn test` → `yarn build`；Windows 上额外 `npx electron-builder --win --publish=never` 验证打包。

## Agent skills

### Issue tracker

Issue 和 PRD 以 GitHub Issues 形式存在于 `ttyw-code/tty-desktop`，通过 `gh` CLI 操作。详见 `docs/agents/issue-tracker.md`。

### Triage labels

使用默认 Matt Pocock 标签词汇：`needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`。详见 `docs/agents/triage-labels.md`。

### Domain docs

单上下文仓库——根目录一个 `CONTEXT.md` + `docs/adr/`。二者尚不存在，engineering skill 静默跳过，直到 `/grill-with-docs` 创建。详见 `docs/agents/domain.md`。
