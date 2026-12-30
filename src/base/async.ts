import { IDisposable } from '@/base/lifecycle.js';

/** 等待指定毫秒后 resolve */
export function timeout(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 等待指定毫秒后以给定值 resolve */
export function timeoutWithValue<T>(ms: number, value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

/** 等待指定毫秒后以给定错误 reject */
export function timeoutWithError(ms: number, error: Error): Promise<void> {
  return new Promise((_, reject) => setTimeout(() => reject(error), ms));
}

/** 节流：delay 内最多执行一次（窗口内首次立即执行） */
export function throttle<T extends (...args: any[]) => any>(
  func: T,
  delay: number,
): T {
  let lastCall = 0;
  return function (...args: Parameters<T>) {
    const now = Date.now();
    if (now - lastCall >= delay) {
      lastCall = now;
      return func(...args);
    }
  } as T;
}

/** 防抖：停止调用 delay 后才执行一次 */
export function debounce<T extends (...args: any[]) => any>(
  func: T,
  delay: number,
): T {
  let timeoutId: NodeJS.Timeout | null = null;
  return function (...args: Parameters<T>) {
    if (timeoutId) clearTimeout(timeoutId);
    timeoutId = setTimeout(() => {
      func(...args);
    }, delay);
  } as T;
}

/** 创建可取消的 Promise 工厂；通过 token 感知取消，取消后结果被丢弃 */
export function createCancelablePromise<T>(
  factory: (token: {
    isCancellationRequested: boolean;
    onCancellationRequested: (cb: () => void) => { dispose: () => void; };
  }) => Promise<T>,
) {
  let cancelled = false;
  const listeners: (() => void)[] = [];
  const token = {
    get isCancellationRequested() {
      return cancelled;
    },
    onCancellationRequested(cb: () => void) {
      listeners.push(cb);
      return {
        dispose: () => {
          const i = listeners.indexOf(cb);
          if (i >= 0) listeners.splice(i, 1);
        },
      };
    },
  };

  const p = factory(token).finally(() => {
    /* 空操作 */
  });
  return Object.assign(p, {
    cancel() {
      if (!cancelled) {
        cancelled = true;
        listeners.slice().forEach((l) => l());
      }
    },
  });
}

export function CancelablePromise<T>(
  promise: Promise<T>,
): Promise<T> & { cancel(): void; } {
  let cancel: () => void;
  const wrappedPromise = new Promise<T>((resolve, reject) => {
    cancel = () => reject(new Error('Promise was cancelled'));
    promise.then(resolve, reject);
  }) as Promise<T> & { cancel(): void; };

  wrappedPromise.cancel = cancel!;
  return wrappedPromise;
}

export async function sampleExampleUsage(): Promise<void> {
  const job = createCancelablePromise<number>(async (token) => {
    return new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => resolve(42), 1000);
      token.onCancellationRequested(() => {
        clearTimeout(timer);
        reject(new Error('Cancelled by token'));
      });
    });
  });

  setTimeout(() => {
    job.cancel();
  }, 200);

  try {
    const value = await job;
    console.log('Promise resolved:', value);
  } catch (error) {
    console.log('Promise cancelled:', (error as Error).message);
  }
}

type IdleApi = Pick<typeof globalThis, 'requestIdleCallback' | 'cancelIdleCallback'>;

export let _runWhenIdle: (targetWindow: IdleApi, callback: (idle: IdleDeadline) => void, timeout?: number) => IDisposable;


/** 惰性值基类：首次访问时才计算，可主动释放并重新计算 */
export abstract class AbstractIdleValue<T> {

  private readonly _executor: () => void;
  private readonly _handle: IDisposable;

  private _didRun: boolean = false;
  private _value?: T;
  private _error: unknown;

  constructor(targetWindow: IdleApi, executor: () => T) {
    this._executor = () => {
      try {
        this._value = executor();
      } catch (err) {
        this._error = err;
      } finally {
        this._didRun = true;
      }
    };
    this._handle = _runWhenIdle(targetWindow, () => this._executor());
  }

  dispose(): void {
    this._handle.dispose();
  }

  get value(): T {
    if (!this._didRun) {
      this._handle.dispose();
      this._executor();
    }
    if (this._error) {
      throw this._error;
    }
    return this._value!;
  }

  get isInitialized(): boolean {
    return this._didRun;
  }
}


/**
 * 始终使用当前窗口的 `IdleValue`（窗口可能被限流或处于非活动状态）
 *
 * **注意**：另有 `dom.ts#WindowIdleValue`，在浏览器上下文中
 * 运行时更适合使用它
 */
export class GlobalIdleValue<T> extends AbstractIdleValue<T> {

  constructor(executor: () => T) {
    super(globalThis, executor);
  }
}
