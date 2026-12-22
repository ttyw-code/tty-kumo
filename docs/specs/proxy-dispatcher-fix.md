# 改动说明 — 打包版 `fetch failed` 修复（代理 dispatcher）

**提交**：`981721f` — `fix(llm): 打包版 fetch failed —— 运行时补装代理 dispatcher`
**日期**：2026-12-22
**涉及文件**：9 个（新增 2、修改 7）
**一句话**：让打包后的 exe 在双击启动、拿不到启动参数的情况下，也能让主进程的 `fetch` 走系统代理。

---

## 1. 问题现象

在应用设置里填好智谱的配置：

- Base URL：`https://open.bigmodel.cn/api/paas/v4`
- Model：`glm-4-flash`
- API Key：有效密钥

结果：

- **dev 模式**（`yarn dev`）：正常，能看到真实流式回复
- **打包版**（双击 `dist/win-unpacked/tty-kumo.exe`）：总是红字 `错误: 网络请求失败: fetch failed`

两个环境用同一份配置、同一个 key，行为却不同。

---

## 2. 根因

### 2.1 直接原因

`fetch failed` 来自 `openai.ts` 的网络异常分支：

```ts
catch (err) {
  throw new LLMError('network', `网络请求失败: ...`, true);
}
```

它不是 401（认证失败），而是请求**根本没发出去**。底层错误是 `EAI_AGAIN`——DNS 解析失败。

### 2.2 为什么会 DNS 失败

Electron 主进程里的全局 `fetch` 是 **Node 的 undici 实现**，它：

- ❌ 不读 Windows 系统代理设置
- ❌ 不读 `HTTPS_PROXY` / `HTTP_PROXY` 环境变量（除非显式开启）

而这台机器**直连外网会 DNS 失败**，必须走代理。所以裸跑时必然 `EAI_AGAIN`。

### 2.3 为什么 dev 能跑

`package.json` 的 `dev:electron` 脚本里带了 `NODE_USE_ENV_PROXY=1`：

```
cross-env NODE_NO_WARNINGS=1 NODE_USE_ENV_PROXY=1 VITE_DEV_SERVER_URL=... electron .
```

Node 22.21+ 支持这个开关，让 undici 读环境变量里的代理。但它是**进程启动参数**——打包后的 exe 是用户双击启动的，不可能带这个参数，于是修复失效。

### 2.4 为什么不能简单在代码里设环境变量

试过在 `main.ts` 顶部写 `process.env.NODE_USE_ENV_PROXY = '1'`，**无效**。因为 undici 的全局 dispatcher 在 Node 启动期就固化了，运行时再设环境变量已经太晚。

---

## 3. 诊断回路

按 `diagnosing-bugs` 的方法，先建一个能复现确切症状的回路，再动手改。

**关键手法**：用打包出来的 `tty-kumo.exe` 本身当 Node 跑探针——

```bash
ELECTRON_RUN_AS_NODE=1 dist/win-unpacked/tty-kumo.exe probe.mjs
```

这样探测环境和真实运行环境完全一致（同一个 Electron、同一个 Node 版本 v22.21.1）。探针用假 key，不含真实凭据。

| 实验 | 结果 | 结论 |
|---|---|---|
| 打包 exe 裸跑 | `fetch failed EAI_AGAIN` | 复现了用户症状 |
| 带 `NODE_USE_ENV_PROXY=1` + 代理 | HTTP 401（智谱中文报错） | 链路通，只差真 key |
| 代码内设 `process.env.NODE_USE_ENV_PROXY='1'` | 仍然 `EAI_AGAIN` | 启动期已固化，无效 |
| 代码内 `setGlobalDispatcher(new ProxyAgent(proxy))` | HTTP 401 | ✅ 可行，采用 |
| curl 绕过吊销检查打端点 | HTTP 401 | 端点本身没问题，证书是正规 WoTrus CA |

排除了几条歧路：

- **不是 key 的问题**——假 key 都能拿到 401，说明请求能到智谱
- **不是证书中间人**——证书颁发者是正规 CA，curl 的 `CRYPT_E_REVOCATION_OFFLINE` 只是 Windows 吊销检查的毛病，Node fetch 不受影响
- **不是端点写错**——`/api/paas/v4/chat/completions` 响应正常

---

## 4. 修改内容

### 4.1 新增 `src/main/agent/llm/proxy.ts`（核心）

提供 `ensureProxyDispatcher()`，在运行时给全局 fetch 装代理：

```ts
export function ensureProxyDispatcher(env = process.env, loadUndici = defaultLoadUndici): boolean {
  if (installed) return false;                    // 幂等：只装一次
  if (hasNativeEnvProxy(env)) return false;       // 已有原生开关：不插手
  const proxyUrl = proxyUrlFromEnv(env);          // 读 HTTPS_PROXY / HTTP_PROXY
  if (!proxyUrl) return false;                    // 无代理：no-op，走直连

  try {
    const undici = loadUndici();
    undici.setGlobalDispatcher(new undici.ProxyAgent(proxyUrl));
    installed = true;
    return true;
  } catch {
    return false;                                 // 加载失败：静默降级直连
  }
}
```

设计要点：

| 特性 | 行为 | 理由 |
|---|---|---|
| 幂等 | 重复调用只装一次 | 每次 `chat()` 都调，避免重复装 |
| 尊重原生开关 | 有 `NODE_USE_ENV_PROXY=1` 时不插手 | dev 环境已由 Node 处理，不重复 |
| 无代理 no-op | 没有环境变量时直接返回 | 直连用户零影响 |
| 静默降级 | undici 加载失败不抛错 | 可选的网络优化不能打断 LLM 请求 |
| loader 可注入 | 第二参数可替换加载器 | 测试无需真 undici |

### 4.2 修改 `src/main/agent/llm/openai.ts`

在 `chat()` 入口调用一次：

```ts
async *chat(req: ChatRequest): AsyncGenerator<LLMDelta> {
  // 打包后的 exe 是双击启动的，拿不到 NODE_USE_ENV_PROXY 启动参数；
  // 在首次请求前补装代理 dispatcher（幂等，未配代理时是 no-op）。
  ensureProxyDispatcher();
  ...
}
```

放在入口而不是模块顶层，是为了让 dev 和打包产物走同一条路径，且不影响模块加载时机。

### 4.3 修改构建与打包配置（三处，缺一不可）

| 文件 | 改动 | 不改会怎样 |
|---|---|---|
| `package.json` | `undici` 从传递依赖提升为顶层 `dependencies`（`^7.19.0`） | 依赖声明不可靠，随时可能消失 |
| `vite.main.config.ts` | external 加 `node:module` | `createRequire` 被当成浏览器模块 external 掉，构建报错 `"createRequire" is not exported` |
| `vite.main.config.ts` | external 加 `undici` | rollup 试图内联，ESM 下触发 `node:assert` 动态 require 失败 |
| `electron-builder.yml` | files 白名单加 `node_modules/undici/**` | asar 里没有 undici，打包后运行时 require 失败 |

`yarn.lock` 无需改动——`undici@^7.19.0` 的 pattern 原本就存在（由 cheerio 带入），只是提升到了顶层。

### 4.4 `package.json` 的 `dev:electron`

```
TTY_MOCK=1  →  NODE_USE_ENV_PROXY=1
```

这处改动**是用户你自己的**（提交前工作区已有的未提交改动），我提交时一并带上了。现在代码层已修复，这行留着无害（dev 下走 Node 原生代理支持），但不再是必需的。

### 4.5 测试

- 新增 `src/main/agent/llm/proxy.test.ts`（7 个用例）：环境变量优先级、无代理 no-op、原生开关不插手、幂等只装一次、加载失败静默降级
- 修改 `src/main/agent/llm/openai.test.ts`（+1 用例）：验证 `chat()` 在发请求前调用了 `ensureProxyDispatcher()`

测试总数 182 → 190。

---

## 5. 验证结果

| 项目 | 结果 |
|---|---|
| `tsc --noEmit` | 0 错误 |
| `vitest run` | 16 文件 / 190 测试全绿 |
| `yarn pack:win` | 成功，MSI + NSIS 产出 |
| 新 asar 内容 | 含 undici 140 个条目 |
| 模拟打包布局 require | 从 `out/src/main/` 位置 `require('undici')` 成功 |
| 打包 exe 回路 | 装 dispatcher 后拿到 HTTP 401（链路通） |

打包过程中遇到两次环境问题，均与代码无关：

- Defender 锁产物 → `EPERM`，清理 `out/` 后重试解决
- 4 个 tty-kumo.exe 进程占用 `dist/win-unpacked` → `EBUSY`，经用户授权结束进程后打包成功

---

## 6. 换电脑后的行为

这是本次修复最需要说明的边界：**修复只在有代理环境变量时介入，没有时完全不插手。**

| 新电脑网络环境 | 应用表现 |
|---|---|
| 直连能上网（家庭宽带、手机热点、公司直连网） | ✅ 正常工作，走 Node 原生 fetch 直连，修复模块零影响 |
| 必须走代理，且设了 `HTTPS_PROXY` 环境变量 | ✅ 正常，修复会装 dispatcher 走代理 |
| 必须走代理，但只在 Windows 系统设置里配了代理、没设环境变量 | ❌ 失败。当前实现读的是环境变量，不读 Windows 注册表里的系统代理 |

第三项是已知的边界，不是 bug，而是当前实现的选择。若将来要覆盖，两个方向：

1. 设置面板加"代理地址"输入框（最可控，不依赖环境）
2. 读 `HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings\ProxyServer` 自动套用

---

## 7. 复用价值：诊断手法

这次最有用的不是修复本身，而是**用打包 exe 当 Node 跑探针**的手法：

```bash
ELECTRON_RUN_AS_NODE=1 dist/win-unpacked/tty-kumo.exe probe.mjs
```

它解决了"dev 正常但打包后失败"这类问题最难的部分——**让探测环境和真实环境完全一致**。同一个二进制、同一个 Node 版本、同一套 asar 加载路径。以后遇到"打包后才出问题"的 bug，优先考虑这个回路，而不是在 dev 里猜。

注意：这条命令下 `electron` 模块不可用（`import { net } from 'electron'` 会报没有导出），所以探针只能用 Node 原生 API。要测 Electron 专属 API 得另起真实主进程。

---

## 8. 相关文档

- `docs/specs/phase1-llm-integration.md` — LLM 接入原始设计，含「代理适配」章节
- `AGENTS.md` — Build details 里标注了 undici 是运行时依赖及打包清单约束
