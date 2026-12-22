import { createRequire } from 'node:module';

/**
 * 让 Node 的全局 fetch 走系统代理。
 *
 * 背景：Electron 主进程里的全局 fetch 是 Node 的 undici 实现，它**不读**系统代理，
 * 也不读 HTTPS_PROXY 环境变量。Node 22.21+ 提供了 `NODE_USE_ENV_PROXY=1` 开关，
 * 但那必须在**进程启动前**设置 —— 打包后的 exe 是用户直接双击启动的，拿不到它。
 * 结果就是「配好了 API key 却总是 fetch failed」。
 *
 * 这里在运行时用 undici 的 ProxyAgent 装一个全局 dispatcher。幂等：重复调用只装一次；
 * 没有代理环境变量时什么也不做（直连用户不受影响）。
 */

const require = createRequire(import.meta.url);

let installed = false;

interface UndiciLike {
  ProxyAgent: new (uri: string) => unknown;
  setGlobalDispatcher: (agent: unknown) => void;
}

/** 默认加载器：undici 是 cheerio 的传递依赖，显式 require */
function defaultLoadUndici(): UndiciLike {
  return require('undici') as UndiciLike;
}

/** 是否已有原生 env-proxy 支持（Node 自己会读 HTTPS_PROXY，无需我们插手） */
export function hasNativeEnvProxy(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_USE_ENV_PROXY === '1';
}

/** 当前生效的代理地址（HTTPS_PROXY 优先，其次 HTTP_PROXY） */
export function proxyUrlFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const url = env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy;
  return url && url.trim() ? url.trim() : null;
}

/**
 * 若环境里配置了代理且 Node 未原生处理，则给全局 fetch 装上 ProxyAgent。
 * 加载失败时静默降级（直连），不让可选的网络优化把 LLM 请求整个打断。
 *
 * @param loadUndici 可注入的加载器（测试用）；生产走 defaultLoadUndici
 */
export function ensureProxyDispatcher(
  env: NodeJS.ProcessEnv = process.env,
  loadUndici: () => UndiciLike = defaultLoadUndici,
): boolean {
  if (installed) return false;
  if (hasNativeEnvProxy(env)) return false;
  const proxyUrl = proxyUrlFromEnv(env);
  if (!proxyUrl) return false;

  try {
    const undici = loadUndici();
    undici.setGlobalDispatcher(new undici.ProxyAgent(proxyUrl));
    installed = true;
    return true;
  } catch {
    return false;
  }
}

/** 仅供测试重置幂等标记 */
export function resetProxyForTest(): void {
  installed = false;
}
