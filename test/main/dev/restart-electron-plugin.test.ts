import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { restartElectronPlugin, type RestartOptions } from '@/main/dev/restart-electron-plugin';

/** 假的子进程：带 exitCode / kill / once('exit') */
function fakeChild() {
  const emitter = new EventEmitter() as EventEmitter & {
    exitCode: number | null;
    signalCode: NodeJS.Signals | number | null;
    kill: ReturnType<typeof vi.fn>;
  };
  emitter.exitCode = null;
  emitter.signalCode = null;
  emitter.kill = vi.fn(() => {
    emitter.exitCode = null;
    emitter.signalCode = 'SIGTERM';
    emitter.emit('exit', null, 'SIGTERM');
    return true;
  });
  return emitter;
}

function makeSpawn() {
  const children: ReturnType<typeof fakeChild>[] = [];
  const fn = vi.fn(
    (_binary: string, _args: string[], _opts: { env: NodeJS.ProcessEnv }): ChildProcess => {
      const child = fakeChild();
      children.push(child);
      return child as unknown as ChildProcess;
    },
  );
  return { fn, children };
}

/** 取插件的 closeBundle 钩子 */
function closeBundleOf(plugin: ReturnType<typeof restartElectronPlugin>) {
  const hook = plugin.closeBundle;
  if (typeof hook !== 'function') throw new Error('closeBundle hook 不存在');
  return hook as (this: unknown) => Promise<void>;
}

describe('restartElectronPlugin', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_DEV_SERVER_URL', '');
    vi.stubEnv('ELECTRON_RUN_AS_NODE', '1');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('非 dev 模式不启动 Electron', async () => {
    const { fn } = makeSpawn();
    const plugin = restartElectronPlugin({ enabled: false, spawnFn: fn as never });

    await closeBundleOf(plugin).call({});

    expect(fn).not.toHaveBeenCalled();
  });

  it('dev 模式首次构建：等端口后 spawn，并传对环境变量', async () => {
    // 端口探测走真实 net，这里用一个临时监听端口代替固定 5175
    const net = await import('node:net');
    const server = net.createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;

    const { fn, children } = makeSpawn();
    const plugin = restartElectronPlugin({
      enabled: true,
      port,
      env: { TTY_TEST: '1' },
      spawnFn: fn as unknown as typeof import('node:child_process').spawn,
    });

    await closeBundleOf(plugin).call({});

    expect(fn).toHaveBeenCalledTimes(1);
    const opts = fn.mock.calls[0][2] as { env: NodeJS.ProcessEnv };
    expect(opts.env.VITE_DEV_SERVER_URL).toBe(`http://localhost:${port}`);
    expect(opts.env.NODE_USE_ENV_PROXY).toBe('1');
    expect(opts.env.TTY_TEST).toBe('1');
    // 从另一个 Electron 进程里启动 dev 时，这个变量会被继承并让 Electron 退化成 Node
    expect(opts.env.ELECTRON_RUN_AS_NODE).toBeUndefined();
    expect(children).toHaveLength(1);

    server.close();
  });

  it('再次构建：先 kill 旧进程，等 exit 后再 spawn 新进程', async () => {
    const net = await import('node:net');
    const server = net.createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;

    const { fn, children } = makeSpawn();
    const plugin = restartElectronPlugin({ enabled: true, port, spawnFn: fn as never });
    const hook = closeBundleOf(plugin);

    await hook.call({});
    const first = children[0];
    await hook.call({});

    expect(first.kill).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(children[1]).not.toBe(first);

    server.close();
  });

  it('spawn 抛错时不让 watch 进程崩掉', async () => {
    const net = await import('node:net');
    const server = net.createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;

    const plugin = restartElectronPlugin({
      enabled: true,
      port,
      spawnFn: (() => {
        throw new Error('boom');
      }) as unknown as typeof import('node:child_process').spawn,
    });

    await expect(closeBundleOf(plugin).call({})).resolves.toBeUndefined();
    server.close();
  });
});
