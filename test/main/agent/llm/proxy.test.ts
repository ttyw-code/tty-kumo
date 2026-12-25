import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  ensureProxyDispatcher,
  hasNativeEnvProxy,
  proxyUrlFromEnv,
  resetProxyForTest,
} from '@/main/agent/llm/proxy';

describe('proxy 环境判定', () => {
  it('HTTPS_PROXY 优先于 HTTP_PROXY', () => {
    expect(
      proxyUrlFromEnv({ HTTPS_PROXY: 'http://a:7897', HTTP_PROXY: 'http://b:7897' }),
    ).toBe('http://a:7897');
  });

  it('没有代理变量时返回 null', () => {
    expect(proxyUrlFromEnv({})).toBeNull();
    expect(proxyUrlFromEnv({ HTTPS_PROXY: '   ' })).toBeNull();
  });

  it('NODE_USE_ENV_PROXY=1 视为原生支持', () => {
    expect(hasNativeEnvProxy({ NODE_USE_ENV_PROXY: '1' })).toBe(true);
    expect(hasNativeEnvProxy({})).toBe(false);
  });
});

describe('ensureProxyDispatcher', () => {
  beforeEach(() => resetProxyForTest());

  it('无代理环境变量时不安装 dispatcher', () => {
    const load = vi.fn();
    expect(ensureProxyDispatcher({}, load)).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });

  it('NODE_USE_ENV_PROXY=1 时不重复安装', () => {
    const load = vi.fn();
    expect(
      ensureProxyDispatcher({ HTTPS_PROXY: 'http://a:7897', NODE_USE_ENV_PROXY: '1' }, load),
    ).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });

  it('有代理变量时安装 undici ProxyAgent，且只装一次', () => {
    const setGlobalDispatcher = vi.fn();
    const ProxyAgent = vi.fn(function (this: unknown, uri: string) {
      (this as { uri: string }).uri = uri;
    });
    const load = vi.fn(() => ({ ProxyAgent, setGlobalDispatcher }));

    const env = { HTTPS_PROXY: 'http://a:7897' };
    expect(ensureProxyDispatcher(env, load)).toBe(true);
    expect(ensureProxyDispatcher(env, load)).toBe(false);

    expect(load).toHaveBeenCalledTimes(1);
    expect(setGlobalDispatcher).toHaveBeenCalledTimes(1);
    expect(ProxyAgent).toHaveBeenCalledWith('http://a:7897');
  });

  it('undici 加载失败时静默降级，不抛错', () => {
    const load = vi.fn(() => {
      throw new Error('module not found');
    });
    expect(ensureProxyDispatcher({ HTTPS_PROXY: 'http://a:7897' }, load)).toBe(false);
  });
});
