import { spawn, type ChildProcess } from 'node:child_process';
import net from 'node:net';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Plugin } from 'vite';

/**
 * 开发期热重启插件：替代原先的 nodemon + wait-on 三段式。
 *
 * 原理：vite build --watch 每次重建完成后触发 closeBundle，这里直接
 * spawn/kill Electron。产物由 vite 保证写完，不需要轮询 out 目录；
 * 也不再需要 wait-on 等文件就绪。
 *
 * 三个竞态必须处理：
 * 1. 单实例锁 —— 应用有 requestSingleInstanceLock，旧进程没退干净时新进程会直接退出。
 *    所以先 kill 旧进程并等 exit 事件，再 spawn。
 * 2. renderer dev server —— 首次启动时 Vite 监听端口可能还没起来，
 *    loadURL 会失败。等端口就绪再 spawn。
 * 3. 孤儿进程 —— 用户 Ctrl+C 停掉 dev 时，vite 退了但 electron 子进程还活着。
 *    注册 exit/SIGINT/SIGTERM 清理。
 */

const require = createRequire(import.meta.url);

export interface RestartOptions {
  /** 开发模式判定；false 时插件完全不做事 */
  enabled: boolean;
  /** Vite renderer dev server 端口 */
  port?: number;
  /** 传给 Electron 子进程的额外环境变量 */
  env?: NodeJS.ProcessEnv;
  /** 可注入的 spawn，便于测试 */
  spawnFn?: typeof spawn;
}

/** 等 TCP 端口就绪（renderer dev server） */
export function waitForPort(port: number, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.createConnection({ host: '127.0.0.1', port });
      socket.once('connect', () => {
        socket.destroy();
        resolve();
      });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() >= deadline) {
          reject(new Error(`等待 dev server 端口 ${port} 超时`));
        } else {
          setTimeout(attempt, 200);
        }
      });
    };
    attempt();
  });
}

export function restartElectronPlugin(options: RestartOptions): Plugin {
  const { enabled, port = 5175, env = {}, spawnFn = spawn } = options;
  let child: ChildProcess | null = null;
  let firstLaunch = true;

  const resolveElectronBinary = (): string => {
    // electron 包的 default export 就是可执行文件绝对路径
    return require('electron') as unknown as string;
  };

  const stopChild = async (): Promise<void> => {
    if (!child || child.exitCode !== null || child.signalCode !== null) {
      child = null;
      return;
    }
    const old = child;
    child = null;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 3000); // 兜底：最多等 3 秒
      old.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      old.kill();
    });
  };

  const startChild = (): void => {
    const binary = resolveElectronBinary();
    const childEnv: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_NO_WARNINGS: '1',
      NODE_USE_ENV_PROXY: '1',
      VITE_DEV_SERVER_URL: `http://localhost:${port}`,
      ...env,
    };
    // 若 dev 是从另一个 Electron 进程里启动的（如 AI 工具的终端），
    // ELECTRON_RUN_AS_NODE 会被继承，导致 Electron 以纯 Node 模式启动、
    // import { app } from 'electron' 直接失败。显式剔除，确保 GUI 模式。
    delete childEnv.ELECTRON_RUN_AS_NODE;
    child = spawnFn(binary, ['.'], {
      cwd: process.cwd(),
      env: childEnv,
      stdio: 'inherit',
    });
    child.on('exit', () => {
      child = null;
    });
  };

  const cleanup = (): void => {
    if (child && child.exitCode === null && child.signalCode === null) child.kill();
  };
  process.once('exit', cleanup);
  process.once('SIGINT', () => process.exit(0));
  process.once('SIGTERM', () => process.exit(0));

  return {
    name: 'tty-restart-electron',
    apply: 'build',
    async closeBundle() {
      if (!enabled) return;
      try {
        await stopChild();
        if (firstLaunch) {
          await waitForPort(port);
          firstLaunch = false;
        }
        startChild();
      } catch (err) {
        // 启动失败不该让整个 watch 进程崩掉，打日志继续
        console.error(`[restart-electron] ${err instanceof Error ? err.message : String(err)}`);
      }
    },
  };
}

/** 供 vite.main.config.ts 使用：仅在 TTY_DEV=1 时启用 */
export function devRestartPlugin(): Plugin {
  const enabled = process.env.TTY_DEV === '1';
  const port = Number(process.env.TTY_DEV_PORT || 5175);
  return restartElectronPlugin({ enabled, port });
}
