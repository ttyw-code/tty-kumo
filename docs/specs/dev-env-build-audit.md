# 审计报告 — 开发环境与构建 workflow

**日期**：2026-12-15
**范围**：package.json scripts、Vite/Vitest/TS 配置、electron-builder、CI、开发工具配置与文档一致性
**性质**：只审计；末尾「修复状态」记录后续按顺序落地的结果。
**基线**（本会话实测通过）：`yarn build` 通过、`npx tsc --noEmit` 0 错误、`yarn test` 15 文件 / 182 测试通过、`yarn pack:win` 成功产出 MSI 114MB + NSIS 100MB。

## 修复状态（2026-12-15，按建议顺序）

1. ✅ CI 恢复：`.github/workflows/electron-build.yml`，Node 22（`.nvmrc`）、`yarn install --frozen-lockfile` → `yarn typecheck` → `yarn test` → `yarn build`；Windows 额外 `npx electron-builder --win --publish=never`
2. ✅ 热重启机制两步到位：先把 `dev:electron` 的 `--ext cjs` 改成 `--ext mjs`；2026-12-22 进一步**彻底去掉 nodemon + wait-on**，改由 `src/main/dev/restart-electron-plugin.ts` 的 `closeBundle` 钩子直接 kill/spawn Electron（见「热重启改造」）
3. ✅ 统一 yarn 1.22：`packageManager`、`engines`（`^20.19.0 || >=22.12.0`）、`.nvmrc`（22）、删除 `pnpm` 字段、README 全面改 yarn
4. ✅ `prestart: yarn build`
5. ✅ `clean` 改为 `node -e "require('fs').rmSync('out',{recursive:true,force:true})"`
6. ✅ 单一 Vite 6：`resolutions.vite = ^6.4.3`（锁文件合并到 6.4.3），移除 `vite-plugin-oxc`；`vitest` 不再嵌套 Vite 8，警告消失；`dev` 去掉 `--logLevel error`
7. ✅ `tsconfig.json` 加 `noEmit: true`、`moduleResolution: bundler`；新增 `typecheck` 脚本
8. ✅ `package.json` 补 `description` / `author`（代码签名仍未配置，内部使用可接受）
9. ✅ `AGENTS.md` 更新构建形态 / IPC / 窗口配置 / CI / testing；README 结构修正（`basic-page` → `components`、`store`）
10. ⚠️ 部分：`.vscode/settings.json` 本机 Python 路径已删除；`.opencode/` 与 `opencode.json`、`skills-lock.json` 是否移出业务仓库仍待定
11. ✅ 删除 `tailwind.config.ts`、移除 `autoprefixer`；`vite.main.config.ts` 去 `mode` 残留、`target: node22`；`electron-builder.yml` 排除 `out/**/*.map`；`vite.config.ts` host 改 `127.0.0.1`、`inspect` 仅 serve；`index.html` title 改 `tty-kumo`；`vitest.config.ts` 用 `configDefaults.exclude`

验证：`yarn typecheck` 0 错误；`yarn test` 15 文件 / 182 测试全绿（不再出现 esbuild/oxc 警告）；`yarn clean && yarn build` 通过；`yarn install --frozen-lockfile` 解析阶段通过。

## 热重启改造（2026-12-22，替代 nodemon）

原链路是三段式：`vite --watch`（src → out）→ `nodemon` 轮询 out → 重启 Electron，外加 `wait-on` 等文件就绪、`concurrently` 协调三个进程。问题：轮询延迟、多进程编排、preload 改动也全量重启、`--ext` 漏改就静默失效。

新链路：在 `vite.main.config.ts` 里挂 `devRestartPlugin()`（`src/main/dev/restart-electron-plugin.ts`），在 `closeBundle` 钩子里直接 spawn/kill Electron。`dev:main` 带 `TTY_DEV=1` 标识，生产构建不受影响。

插件处理的三个竞态：

1. **单实例锁** —— 应用有 `requestSingleInstanceLock()`，旧进程没退干净时新进程会直接退出。先 kill 旧进程并等 `exit` 事件（3 秒兜底）再 spawn。
2. **dev server 就绪** —— 首次启动前等 `tcp:127.0.0.1:5175`，避免 `loadURL` 连到还没起来的 Vite。
3. **孤儿进程** —— 注册 `exit`/`SIGINT`/`SIGTERM` 清理，用户 Ctrl+C 时不会留下 Electron 子进程。

收益：依赖从 package.json 移除 `nodemon` 和 `wait-on`；`dev` 从 3 个进程减到 2 个；产物由 vite 保证写完，不需要轮询。主进程代码仍无法真正 HMR（Node 模块缓存），任何方案都得重启；preload 的「只 reload 页面」暂未实现，是后续可选优化。

## 总评

主流程能跑通，但有三类问题：**CI 被误删**、**开发热重启失效**、**包管理器与 Node 版本约定自相矛盾**；另有若干仓库卫生与文档漂移。以下按优先级列出。

## P0 — 高优先级（影响正确性或阻断协作）

### 1. CI 被误删，AGENTS.md 仍在描述它

- 提交 `1542df8`（"fix(ai skills) modern web guidance replace others skills"）删除了 `.github/workflows/electron-build.yml`，与该提交主题无关，疑似顺手删掉。
- 现状：仓库**没有任何 CI**；`AGENTS.md` 的 CI 章节（“GitHub Actions ... builds on windows/macos/ubuntu”）已失实。
- 被删的旧 workflow 本身也有问题：用 `npm install` 但锁文件是 `yarn.lock`；只跑 `npm run build`，**不跑 `tsc` 与 `vitest`**。
- 建议恢复并修正：`yarn install --frozen-lockfile` → `npx tsc --noEmit` → `yarn test` → `yarn build`；Node 用 22（与 `vitest@4` / 嵌套 Vite 8 的要求一致，见第 3 条）。

### 2. `dev:electron` 的 nodemon 还按 `--ext cjs` 监听，产物已全是 `.mjs`

```
"dev:electron": "wait-on file:out/src/main/main.mjs ... && nodemon --watch out/src/main --ext cjs --exec ..."
```

- `539e487` 把主进程产物从 `.cjs` 改成 `.mjs`，但 nodemon 的 `--ext cjs` 没跟着改。
- 实测 `nodemon --dump` 输出 `watching extensions: cjs`：改主进程代码 → vite 重建出 `.mjs` → **nodemon 不会重启 Electron**。开发时改主进程必须手动重启。
- 修法：改成 `--ext mjs`（或直接去掉 `--ext`，nodemon 默认包含 `mjs`）。

### 3. 包管理器与 Node 版本没有统一约定

- `README.md` 全用 `npm install / npm run dev`；仓库只有 `yarn.lock`（无 package-lock）；而 `package.json` 的 `build`、`pack:*`、`dev` 脚本内部又写死调用 `yarn build:main` 等 → 跑 `npm run build` 需要机器上装了 yarn，否则直接失败。
- `package.json` 还残留 `"pnpm": { "onlyBuiltDependencies": [...] }` 字段（来自 pnpm 的配置），三个包管理器混用。
- Node 版本：README 写 `>= 18（推荐 20+）`；但 `vitest@4.1.10` 的 engines 是 `^20 || ^22 || >=24`，其嵌套的 `vite@8.1.4` 要求 `^20.19 || >=22.12`。**按 README 装 Node 18 会直接跑不了测试**。package.json 没有 `engines`，仓库也没有 `.nvmrc`。
- 建议：统一用 yarn 1（与 yarn.lock 一致）+ 加 `"packageManager"` 字段；删掉 `pnpm` 残留；加 `"engines": { "node": ">=20.19" }` 与 `.nvmrc`（建议 22）；README 同步修改。

## P1 — 中优先级

### 4. `start` 脚本不再构建

- 历史：`start` 曾是 `yarn build && electron .`，现改为 `"start": "electron ."`。
- README 写了先 `build` 再 `start`，但直接 `yarn start`（干净 clone / 改完代码）会因为 `out/` 不存在或过期而失败。
- 建议：加 `"prestart": "yarn build"`，或在 README/脚本里明确两步含义。若只是为了调试方便，值得写清楚。

### 5. `clean` 在 Windows 默认 shell 下不可用

- `"clean": "rm -rf ./out"`：Windows 上 npm/yarn 脚本默认由 cmd 执行，`rm` 不是命令（除非 PATH 中有 Git usr/bin）。项目主战场是 Windows（`pack:win`），`yarn clean` 大概率报错。
- 建议改为跨平台写法，如 `node -e "fs.rmSync('out',{recursive:true,force:true})"` 或引入 `rimraf`；是否顺带清 `dist` 可决定。

### 6. Vite 版本双轨：构建用 Vite 6，测试用 Vite 8；`vite-plugin-oxc` 已废弃

- 应用构建：根 `vite@6.4.3`（rollup + esbuild）。
- 测试：`vitest@4.1.10` 的依赖范围是 `^6 || ^7 || ^8`，yarn 解析成了嵌套的 `vite@8.1.4`（rolldown + oxc），位于 `node_modules/vitest/node_modules/vite`。每次 `vitest run` 都打印 `Both esbuild and oxc options were set...` 警告。
- 后果：**测试跑的不是生产构建同一条转换管线**；`vitest.config.ts` 还没有加载 `vite-plugin-oxc`（只有 `@vitejs/plugin-react`），而 `vite.config.ts` 同时挂了 `oxc()` 和 `react()`。
- `vite-plugin-oxc` 的 README 第一行已写明 **deprecated**，推荐用 `@vitejs/plugin-react`（在 rolldown-vite 上自动用 Oxc）。
- 建议二选一：把根 `vite` 升到 7/8 并移除 `vite-plugin-oxc`；或在 `resolutions` 中把 `vite` 钉到 6，消除双版本。顺带把 `vite.config.ts` 的 `logLevel: 'error'` 调回 info/warn（现在把这条警告在内的全部警告静音了）。

### 7. `tsconfig.json` 没有 `noEmit`，也没有 `typecheck` 脚本

- `outDir: "out"` 且没有 `noEmit: true`：误跑一次 `npx tsc` 会向 `out/` 输出 `.js`，与 vite 构建产物混在一起。
- 没有 `typecheck` script，CI（若恢复）和日常都没有强制类型检查入口。`tsc --noEmit` 目前只能靠人口头约定。
- 建议：`compilerOptions.noEmit = true` + `"typecheck": "tsc --noEmit"`；`moduleResolution` 可考虑从 `node` 换成 `bundler`（当前能过，属于现代化项）。

### 8. electron-builder 的元数据警告与代码签名缺失

- 打包日志实际警告过：`description is missed in the package.json`、`Manufacturer is not set for MSI — please set "author" in the package.json`。`package.json` 的 `description` 为空、`author` 为 `""` → MSI 的厂商字段为空。
- `electron-builder.yml` 未配置代码签名（Windows authenticode / macOS notarization）：正式分发会有 SmartScreen / Gatekeeper 提示。若仅内部使用可忽略，但要意识到。

### 9. `AGENTS.md` 与现状大面积失配（会误导后续工作与 agent）

| 文档里的说法 | 现状 |
|---|---|
| `sandbox: true` | `main.ts` 是 `nodeIntegration: true, contextIsolation: true`，无 sandbox |
| “preload 必须单独构建，`--mode main/preload` 两轮” | `539e487` 起已改回**单轮构建**，vite 配置里 `mode` 参数已无用 |
| “Window controls ... exposed as `window.appBridge`” | `appBridge` 已删除，窗口控制走 `ipcChannel.call(IPC.appWindowClose)` |
| “`AgentBridge` 只剩 onStream 与 confirmTool” | `confirmTool` 已删除，确认改走反向请求，`agentBridge` 只剩 `onStream` |
| “Main process outputs CJS (`.mjs`)” | 自相矛盾，实际为 ESM |
| CI 章节描述 GitHub Actions | workflow 已被删 |

另外 `README.md` 的项目结构写了 `renderer/src/basic-page/`（不存在），组件目录实际在 `components/`。

### 10. 仓库卫生

- `.opencode/` 有 97 个文件被跟踪（含 agents/rules 等，62MB 目录里还有未跟踪的 node_modules）；`opencode.json`、`skills-lock.json` 也在库里。属工具配置，是否应进业务仓库值得定一下。
- `.vscode/settings.json` 写了本机绝对路径 `"python.defaultInterpreterPath": "E:\\Python\\Python310\\python.exe"`，不应提交。
- `.gitattributes`、`.gitignore` 正常：`out/`、`dist/`、`node_modules/` 都被忽略；行尾统一 LF 生效。

### 11. 其他死配置 / 可清理项

- `tailwind.config.ts`：Tailwind v4 是 CSS-first，`main.css` 没有 `@config` 引用，这个文件不生效（`content` 配置会被误认为仍在用）。
- `autoprefixer`：postcss.config 只用 `@tailwindcss/postcss`，该依赖未使用。
- `vite.main.config.ts`：`defineConfig(({ mode }) => ...)` 的 `mode` 已无用（两轮构建的残留）；`files: out/**/*` 会把 `.map` 一起打进 asar（约 1.2MB+ 的源码映射，可选排除 `**/*.map`）。
- `vite.config.ts`：`server.host: '0.0.0.0'` 把 dev server 暴露到局域网（建议 127.0.0.1）；`vite-plugin-inspect` 无条件启用（仅 dev 有用）；`logLevel: 'error'` 隐藏警告。
- `index.html`：`<title>tty-mihomo</title>` 与 productName `tty-kumo` 不一致（残留旧名）。
- `vitest.config.ts`：全局 `environment: 'happy-dom'`，主进程测试没有 `@vitest-environment node` 注解（当前恰好通过）；`exclude` 覆盖了默认排除项，只用 `configDefaults.exclude` 展开更稳妥。

## 建议修复顺序

1. 恢复 CI（改成 yarn frozen-lockfile + Node 22 + `tsc --noEmit` + `yarn test` + `yarn build`）
2. `dev:electron` → `--ext mjs`
3. 统一包管理器 / Node engines + 修 README
4. `clean`、`start` 脚本跨平台化
5. 对齐 Vite 版本，移除 `vite-plugin-oxc`
6. `tsconfig` 加 `noEmit` + `typecheck`
7. `package.json` 补 `description` / `author`
8. 更新 `AGENTS.md` 与 README 漂移内容
9. 清理 `.vscode` 绝对路径、死配置与无用依赖

## 本机环境备注（非仓库问题）

- 本机 `NODE_OPTIONS` 带 safe-delete shim，会拖慢/卡住 `rm`、`pnpm`、`git commit` 等；需要时用 `NODE_OPTIONS=` 清空。
- Windows Defender 实时扫描会锁刚解压的 electron.exe → 打包 `EPERM rename win-unpacked.tmp`，清残留重试可过，根治用 `add-defender-exclusion.ps1`。
- 本机 shell 偶尔 `fork: Resource temporarily unavailable`，非项目问题。
