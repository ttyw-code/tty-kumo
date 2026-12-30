import { ResourceMap } from '@/base/map.js';
import { URI } from '@/base/uri.js';
import { Iterable } from '@/base/iterator.js';
import { BugIndicatingError, onUnexpectedError } from '@/base/error.js';

// #region Disposable 追踪

/**
 * 启用对可能泄漏的 disposable 的日志记录。
 *
 * 若一个 disposable 既未被释放，也未注册为另一个 disposable 的子对象，则视为泄漏。
 * 此追踪机制非常简单，仅适用于继承 Disposable 或使用 DisposableStore 的类，
 * 因此会产生大量误报。
 */
const TRACK_DISPOSABLES = false;
let disposableTracker: IDisposableTracker | null = null;


export function createSingleCallFunction<T extends Function>(this: unknown, fn: T, fnDidRunCallback?: () => void): T {
  const _this = this;
  let didCall = false;
  let result: unknown;

  return function () {
    if (didCall) {
      return result;
    }

    didCall = true;
    if (fnDidRunCallback) {
      try {
        result = fn.apply(_this, arguments);
      } finally {
        fnDidRunCallback();
      }
    } else {
      result = fn.apply(_this, arguments);
    }

    return result;
  } as unknown as T;
}

export interface IDisposableTracker {
  /**
   * 在构造 disposable 时调用。
  */
  trackDisposable(disposable: IDisposable): void;

  /**
   * 当一个 disposable 注册为另一个 disposable 的子对象时调用（例如 {@link DisposableStore}）。
   * 若 parent 为 `null`，则该 disposable 会从此前的父对象中移除。
  */
  setParent(child: IDisposable, parent: IDisposable | null): void;

  /**
   * 在 disposable 被释放后调用。
  */
  markAsDisposed(disposable: IDisposable): void;

  /**
   * 表示给定对象是无需释放的单例。
  */
  markAsSingleton(disposable: IDisposable): void;
}

/** 基于 GC 的 Disposable 泄漏追踪器（开发环境用，检测未释放对象） */
export class GCBasedDisposableTracker implements IDisposableTracker {

  private readonly _registry = new FinalizationRegistry<string>(heldValue => {
    console.warn(`[LEAKED DISPOSABLE] ${heldValue}`);
  });

  trackDisposable(disposable: IDisposable): void {
    const stack = new Error('CREATED via:').stack!;
    this._registry.register(disposable, stack, disposable);
  }

  setParent(child: IDisposable, parent: IDisposable | null): void {
    if (parent) {
      this._registry.unregister(child);
    } else {
      this.trackDisposable(child);
    }
  }

  markAsDisposed(disposable: IDisposable): void {
    this._registry.unregister(disposable);
  }

  markAsSingleton(disposable: IDisposable): void {
    this._registry.unregister(disposable);
  }
}

export interface DisposableInfo {
  value: IDisposable;
  source: string | null;
  parent: IDisposable | null;
  isSingleton: boolean;
  idx: number;
}

// export class DisposableTracker implements IDisposableTracker {
//   private static idx = 0;

//   private readonly livingDisposables = new Map<IDisposable, DisposableInfo>();

//   private getDisposableData(d: IDisposable): DisposableInfo {
//     let val = this.livingDisposables.get(d);
//     if (!val) {
//       val = { parent: null, source: null, isSingleton: false, value: d, idx: DisposableTracker.idx++ };
//       this.livingDisposables.set(d, val);
//     }
//     return val;
//   }

//   trackDisposable(d: IDisposable): void {
//     const data = this.getDisposableData(d);
//     if (!data.source) {
//       data.source =
//         new Error().stack!;
//     }
//   }

//   setParent(child: IDisposable, parent: IDisposable | null): void {
//     const data = this.getDisposableData(child);
//     data.parent = parent;
//   }

//   markAsDisposed(x: IDisposable): void {
//     this.livingDisposables.delete(x);
//   }

//   markAsSingleton(disposable: IDisposable): void {
//     this.getDisposableData(disposable).isSingleton = true;
//   }

//   private getRootParent(data: DisposableInfo, cache: Map<DisposableInfo, DisposableInfo>): DisposableInfo {
//     const cacheValue = cache.get(data);
//     if (cacheValue) {
//       return cacheValue;
//     }

//     const result = data.parent ? this.getRootParent(this.getDisposableData(data.parent), cache) : data;
//     cache.set(data, result);
//     return result;
//   }

//   getTrackedDisposables(): IDisposable[] {
//     const rootParentCache = new Map<DisposableInfo, DisposableInfo>();

//     const leaking = [...this.livingDisposables.entries()]
//       .filter(([, v]) => v.source !== null && !this.getRootParent(v, rootParentCache).isSingleton)
//       .flatMap(([k]) => k);

//     return leaking;
//   }

//   computeLeakingDisposables(maxReported = 10, preComputedLeaks?: DisposableInfo[]): { leaks: DisposableInfo[]; details: string; } | undefined {
//     let uncoveredLeakingObjs: DisposableInfo[] | undefined;
//     if (preComputedLeaks) {
//       uncoveredLeakingObjs = preComputedLeaks;
//     } else {
//       const rootParentCache = new Map<DisposableInfo, DisposableInfo>();

//       const leakingObjects = [...this.livingDisposables.values()]
//         .filter((info) => info.source !== null && !this.getRootParent(info, rootParentCache).isSingleton);

//       if (leakingObjects.length === 0) {
//         return;
//       }
//       const leakingObjsSet = new Set(leakingObjects.map(o => o.value));

//       // Remove all objects that are a child of other leaking objects. Assumes there are no cycles.
//       uncoveredLeakingObjs = leakingObjects.filter(l => {
//         return !(l.parent && leakingObjsSet.has(l.parent));
//       });

//       if (uncoveredLeakingObjs.length === 0) {
//         throw new Error('There are cyclic diposable chains!');
//       }
//     }

//     if (!uncoveredLeakingObjs) {
//       return undefined;
//     }

//     function getStackTracePath(leaking: DisposableInfo): string[] {
//       function removePrefix(array: string[], linesToRemove: (string | RegExp)[]) {
//         while (array.length > 0 && linesToRemove.some(regexp => typeof regexp === 'string' ? regexp === array[0] : array[0].match(regexp))) {
//           array.shift();
//         }
//       }

//       const lines = leaking.source!.split('\n').map(p => p.trim().replace('at ', '')).filter(l => l !== '');
//       removePrefix(lines, ['Error', /^trackDisposable \(.*\)$/, /^DisposableTracker.trackDisposable \(.*\)$/]);
//       return lines.reverse();
//     }

//     const stackTraceStarts = new SetMap<string, DisposableInfo>();
//     for (const leaking of uncoveredLeakingObjs) {
//       const stackTracePath = getStackTracePath(leaking);
//       for (let i = 0; i <= stackTracePath.length; i++) {
//         stackTraceStarts.add(stackTracePath.slice(0, i).join('\n'), leaking);
//       }
//     }

//     // Put earlier leaks first
//     uncoveredLeakingObjs.sort(compareBy(l => l.idx, numberComparator));

//     let message = '';

//     let i = 0;
//     for (const leaking of uncoveredLeakingObjs.slice(0, maxReported)) {
//       i++;
//       const stackTracePath = getStackTracePath(leaking);
//       const stackTraceFormattedLines = [];

//       for (let i = 0; i < stackTracePath.length; i++) {
//         let line = stackTracePath[i];
//         const starts = stackTraceStarts.get(stackTracePath.slice(0, i + 1).join('\n'));
//         line = `(shared with ${starts.size}/${uncoveredLeakingObjs.length} leaks) at ${line}`;

//         const prevStarts = stackTraceStarts.get(stackTracePath.slice(0, i).join('\n'));
//         const continuations = groupBy([...prevStarts].map(d => getStackTracePath(d)[i]), v => v);
//         delete continuations[stackTracePath[i]];
//         for (const [cont, set] of Object.entries(continuations)) {
//           if (set) {
//             stackTraceFormattedLines.unshift(`    - stacktraces of ${set.length} other leaks continue with ${cont}`);
//           }
//         }

//         stackTraceFormattedLines.unshift(line);
//       }

//       message += `\n\n\n==================== Leaking disposable ${i}/${uncoveredLeakingObjs.length}: ${leaking.value.constructor.name} ====================\n${stackTraceFormattedLines.join('\n')}\n============================================================\n\n`;
//     }

//     if (uncoveredLeakingObjs.length > maxReported) {
//       message += `\n\n\n... and ${uncoveredLeakingObjs.length - maxReported} more leaking disposables\n\n`;
//     }

//     return { leaks: uncoveredLeakingObjs, details: message };
//   }
// }

export function setDisposableTracker(tracker: IDisposableTracker | null): void {
  disposableTracker = tracker;
}

if (TRACK_DISPOSABLES) {
  const __is_disposable_tracked__ = '__is_disposable_tracked__';
  setDisposableTracker(new class implements IDisposableTracker {
    trackDisposable(x: IDisposable): void {
      const stack = new Error('Potentially leaked disposable').stack!;
      setTimeout(() => {
        // eslint-disable-next-line local/code-no-any-casts
        if (!(x as any)[__is_disposable_tracked__]) {
          console.log(stack);
        }
      }, 3000);
    }

    setParent(child: IDisposable, parent: IDisposable | null): void {
      if (child && child !== Disposable.None) {
        try {
          // eslint-disable-next-line local/code-no-any-casts
          (child as any)[__is_disposable_tracked__] = true;
        } catch {
          // noop
        }
      }
    }

    markAsDisposed(disposable: IDisposable): void {
      if (disposable && disposable !== Disposable.None) {
        try {
          // eslint-disable-next-line local/code-no-any-casts
          (disposable as any)[__is_disposable_tracked__] = true;
        } catch {
          // noop
        }
      }
    }
    markAsSingleton(disposable: IDisposable): void { }
  });
}

export function trackDisposable<T extends IDisposable>(x: T): T {
  disposableTracker?.trackDisposable(x);
  return x;
}

export function markAsDisposed(disposable: IDisposable): void {
  disposableTracker?.markAsDisposed(disposable);
}

function setParentOfDisposable(child: IDisposable, parent: IDisposable | null): void {
  disposableTracker?.setParent(child, parent);
}

function setParentOfDisposables(children: IDisposable[], parent: IDisposable | null): void {
  if (!disposableTracker) {
    return;
  }
  for (const child of children) {
    disposableTracker.setParent(child, parent);
  }
}

/**
 * 表示给定对象是无需释放的单例。
*/
export function markAsSingleton<T extends IDisposable>(singleton: T): T {
  disposableTracker?.markAsSingleton(singleton);
  return singleton;
}

// #endregion

/**
 * 调用 `.dispose()` 时执行清理操作的对象。
 *
 * disposable 的一些用法示例：
 *
 * - 事件监听器：调用 `.dispose()` 时移除自身。
 * - 文件系统监视器等资源：调用 `.dispose()` 时清理该资源。
 * - 注册 provider 的返回值：调用 `.dispose()` 时取消注册该 provider。
 */
export interface IDisposable {
  dispose(): void;
}

/**
 * 检查 `thing` 是否为 {@link IDisposable disposable}。
 */
export function isDisposable<E>(thing: E): thing is E & IDisposable {
  // eslint-disable-next-line local/code-no-any-casts
  return typeof thing === 'object' && thing !== null && typeof (<IDisposable><any>thing).dispose === 'function' && (<IDisposable><any>thing).dispose.length === 0;
}

/**
 * 释放传入的一个或多个值。
 */
export function dispose<T extends IDisposable>(disposable: T): T;
export function dispose<T extends IDisposable>(disposable: T | undefined): T | undefined;
export function dispose<T extends IDisposable, A extends Iterable<T> = Iterable<T>>(disposables: A): A;
export function dispose<T extends IDisposable>(disposables: Array<T>): Array<T>;
export function dispose<T extends IDisposable>(disposables: ReadonlyArray<T>): ReadonlyArray<T>;
export function dispose<T extends IDisposable>(arg: T | Iterable<T> | undefined): any {
  if (Iterable.is(arg)) {
    const errors: any[] = [];

    for (const d of arg) {
      if (d) {
        try {
          d.dispose();
        } catch (e) {
          errors.push(e);
        }
      }
    }

    if (errors.length === 1) {
      throw errors[0];
    } else if (errors.length > 1) {
      throw new AggregateError(errors, 'Encountered errors while disposing of store');
    }

    return Array.isArray(arg) ? [] : arg;
  } else if (arg) {
    arg.dispose();
    return arg;
  }
}

export function disposeIfDisposable<T extends IDisposable | object>(disposables: Array<T>): Array<T> {
  for (const d of disposables) {
    if (isDisposable(d)) {
      d.dispose();
    }
  }
  return [];
}

/**
 * 将多个 disposable 值合并为单个 {@link IDisposable}。
 */
export function combinedDisposable(...disposables: IDisposable[]): IDisposable {
  const parent = toDisposable(() => dispose(disposables));
  setParentOfDisposables(disposables, parent);
  return parent;
}

class FunctionDisposable implements IDisposable {
  private _isDisposed: boolean;
  private readonly _fn: () => void;

  constructor(fn: () => void) {
    this._isDisposed = false;
    this._fn = fn;
    trackDisposable(this);
  }

  dispose() {
    if (this._isDisposed) {
      return;
    }
    if (!this._fn) {
      throw new Error(`Unbound disposable context: Need to use an arrow function to preserve the value of this`);
    }
    this._isDisposed = true;
    markAsDisposed(this);
    this._fn();
  }
}

/**
 * 将实现 dispose 的函数包装为 {@link IDisposable}。
 *
 * @param fn 清理函数，保证仅会被调用 **一次**。
 */
export function toDisposable(fn: () => void): IDisposable {
  return new FunctionDisposable(fn);
}

/**
 * 管理一组 disposable 值。
 *
 * 这是管理多个 disposable 的首选方式。
 * 相比 `IDisposable[]`，`DisposableStore` 更安全，因为它考虑了边界情况，
 * 例如多次注册同一个值，或向已释放的 store 添加元素。
 */
/** 可释放对象集合：统一持有多个 IDisposable，dispose 时一次释放全部 */
export class DisposableStore implements IDisposable {

  static DISABLE_DISPOSED_WARNING = false;

  private readonly _toDispose = new Set<IDisposable>();
  private _isDisposed = false;

  constructor() {
    trackDisposable(this);
  }

  /**
   * 释放所有已注册的 disposable，并将此对象标记为已释放。
   *
   * 此后添加到此对象的任何 disposable 都会在 `add` 时立即被释放。
   */
  public dispose(): void {
    if (this._isDisposed) {
      return;
    }

    markAsDisposed(this);
    this._isDisposed = true;
    this.clear();
  }

  /**
   * @return 若此对象已被释放，则返回 `true`。
   */
  public get isDisposed(): boolean {
    return this._isDisposed;
  }

  /**
   * 释放所有已注册的 disposable，但不将此对象标记为已释放。
   */
  public clear(): void {
    if (this._toDispose.size === 0) {
      return;
    }

    try {
      dispose(this._toDispose);
    } finally {
      this._toDispose.clear();
    }
  }

  /**
   * 向集合中添加一个新的 {@link IDisposable disposable}。
   */
  public add<T extends IDisposable>(o: T): T {
    if (!o || o === Disposable.None) {
      return o;
    }
    if ((o as unknown as DisposableStore) === this) {
      throw new Error('Cannot register a disposable on itself!');
    }

    setParentOfDisposable(o, this);
    if (this._isDisposed) {
      if (!DisposableStore.DISABLE_DISPOSED_WARNING) {
        console.warn(new Error('Trying to add a disposable to a DisposableStore that has already been disposed of. The added object will be leaked!').stack);
      }
    } else {
      this._toDispose.add(o);
    }

    return o;
  }

  /**
   * 从 store 中删除一个 disposable 并释放它。即使该 disposable 不在 store 中，
   * 也不会抛出异常或发出警告，仍会继续释放它。
   */
  public delete<T extends IDisposable>(o: T): void {
    if (!o) {
      return;
    }
    if ((o as unknown as DisposableStore) === this) {
      throw new Error('Cannot dispose a disposable on itself!');
    }
    this._toDispose.delete(o);
    o.dispose();
  }

  /**
   * 从 store 中删除该值，但不释放它。
   */
  public deleteAndLeak<T extends IDisposable>(o: T): void {
    if (!o) {
      return;
    }
    if (this._toDispose.delete(o)) {
      setParentOfDisposable(o, null);
    }
  }

  public assertNotDisposed(): void {
    if (this._isDisposed) {
      onUnexpectedError(new BugIndicatingError('Object disposed'));
    }
  }
}

/**
 * {@link IDisposable disposable} 对象的抽象基类。
 *
 * 子类可通过 {@linkcode _register} 注册 disposable，当此对象被释放时会自动清理它们。
 */
/** 可释放基类：子类通过 _register 注册子资源，dispose 时自动释放 */
export abstract class Disposable implements IDisposable {

  /**
   * 释放时不执行任何操作的 disposable。
   *
   * TODO: 这不应是静态属性。
   */
  static readonly None = Object.freeze<IDisposable>({ dispose() { } });

  protected readonly _store = new DisposableStore();

  constructor() {
    trackDisposable(this);
    setParentOfDisposable(this._store, this);
  }

  public dispose(): void {
    markAsDisposed(this);

    this._store.dispose();
  }

  /**
   * 将 `o` 添加到此对象管理的 disposable 集合中。
   */
  protected _register<T extends IDisposable>(o: T): T {
    if ((o as unknown as Disposable) === this) {
      throw new Error('Cannot register a disposable on itself!');
    }
    return this._store.add(o);
  }
}

/**
 * 管理一个可能变化的 disposable 值的生命周期。
 *
 * 这确保在更换 disposable 值时，会先释放之前持有的 disposable。你也可以
 * 将 `MutableDisposable` 注册到 `Disposable` 上，以确保其被自动清理。
 */
/** 可替换的单个可释放对象：赋新值时先释放旧值 */
export class MutableDisposable<T extends IDisposable> implements IDisposable {
  private _value?: T;
  private _isDisposed = false;

  constructor() {
    trackDisposable(this);
  }

  /**
   * 获取当前持有的 disposable 值；若此 MutableDisposable 已释放，则返回 `undefined`。
   */
  get value(): T | undefined {
    return this._isDisposed ? undefined : this._value;
  }

  /**
   * 设置新的 disposable 值。
   *
   * 行为：
   * - 若此 MutableDisposable 已释放，则此 setter 为空操作。
   * - 若新值与当前值严格相等，则此 setter 为空操作。
   * - 否则释放先前的值（如有）并存储新值。
   *
   * 相关辅助方法：
   * - clear() 将值重置为 `undefined`（并释放先前的值）。
   * - clearAndLeak() 返回旧值但不释放它，并移除其父对象。
   */
  set value(value: T | undefined) {
    if (this._isDisposed || value === this._value) {
      return;
    }

    this._value?.dispose();
    if (value) {
      setParentOfDisposable(value, this);
    }
    this._value = value;
  }

  /**
   * 重置存储的值，并释放先前存储的值。
   */
  clear(): void {
    this.value = undefined;
  }

  dispose(): void {
    this._isDisposed = true;
    markAsDisposed(this);
    this._value?.dispose();
    this._value = undefined;
  }

  /**
   * 清除该值，但不释放它。
   * 返回旧值。
  */
  clearAndLeak(): T | undefined {
    const oldValue = this._value;
    this._value = undefined;
    if (oldValue) {
      setParentOfDisposable(oldValue, null);
    }
    return oldValue;
  }
}

/**
 * 与 {@link MutableDisposable} 类似，管理一个可能变化的 disposable 值的生命周期，
 * 但该值必须存在，不能为 undefined。
 */
/** 必填版 MutableDisposable：value 永不为 undefined */
export class MandatoryMutableDisposable<T extends IDisposable> implements IDisposable {
  private readonly _disposable = new MutableDisposable<T>();
  private _isDisposed = false;

  constructor(initialValue: T) {
    this._disposable.value = initialValue;
  }

  get value(): T {
    return this._disposable.value!;
  }

  set value(value: T) {
    if (this._isDisposed || value === this._disposable.value) {
      return;
    }
    this._disposable.value = value;
  }

  dispose() {
    this._isDisposed = true;
    this._disposable.dispose();
  }
}

/** 引用计数包装：acquire 增计数、release 减计数，归零时释放目标 */
export class RefCountedDisposable {

  private _counter: number = 1;

  constructor(
    private readonly _disposable: IDisposable,
  ) { }

  acquire() {
    this._counter++;
    return this;
  }

  release() {
    if (--this._counter === 0) {
      this._disposable.dispose();
    }
    return this;
  }
}

export interface IReference<T> extends IDisposable {
  readonly object: T;
}

/** 按 key 缓存带引用计数的对象；引用归零自动移除并释放 */
export abstract class ReferenceCollection<T> {

  private readonly references: Map<string, { readonly object: T; counter: number; }> = new Map();

  acquire(key: string, ...args: unknown[]): IReference<T> {
    let reference = this.references.get(key);

    if (!reference) {
      reference = { counter: 0, object: this.createReferencedObject(key, ...args) };
      this.references.set(key, reference);
    }

    const { object } = reference;
    const dispose = createSingleCallFunction(() => {
      if (--reference.counter === 0) {
        this.destroyReferencedObject(key, reference.object);
        this.references.delete(key);
      }
    });

    reference.counter++;

    return { object, dispose };
  }

  protected abstract createReferencedObject(key: string, ...args: unknown[]): T;
  protected abstract destroyReferencedObject(key: string, object: T): void;
}

/**
 * 解包由 Promise 值组成的引用集合，确保当 Promise 被拒绝时，
 * 相应的引用也会被释放。
 */
/** 异步版 ReferenceCollection：按 key 异步创建对象并管理引用计数 */
export class AsyncReferenceCollection<T> {

  constructor(private referenceCollection: ReferenceCollection<Promise<T>>) { }

  async acquire(key: string, ...args: unknown[]): Promise<IReference<T>> {
    const ref = this.referenceCollection.acquire(key, ...args);

    try {
      const object = await ref.object;

      return {
        object,
        dispose: () => ref.dispose()
      };
    } catch (error) {
      ref.dispose();
      throw error;
    }
  }
}

/** 永生引用：释放时为空操作，用于不需要回收的对象 */
export class ImmortalReference<T> implements IReference<T> {
  constructor(public object: T) { }
  dispose(): void { /* noop */ }
}

export function disposeOnReturn(fn: (store: DisposableStore) => void): void {
  const store = new DisposableStore();
  try {
    fn(store);
  } finally {
    store.dispose();
  }
}

/**
 * 管理所存储值生命周期的 Map。
 */
/** 以 key 索引可释放对象的 Map，dispose 时释放所有值 */
export class DisposableMap<K, V extends IDisposable = IDisposable> implements IDisposable {

  private readonly _store: Map<K, V>;
  private _isDisposed = false;

  constructor(store: Map<K, V> = new Map<K, V>()) {
    this._store = store;
    trackDisposable(this);
  }

  /**
   * 释放所有存储的值，并将此对象标记为已释放。
   *
   * 在此对象被释放后再使用它属于错误行为。
   */
  dispose(): void {
    markAsDisposed(this);
    this._isDisposed = true;
    this.clearAndDisposeAll();
  }

  /**
   * 释放所有存储的值并清空 Map，但不将此对象标记为已释放。
   */
  clearAndDisposeAll(): void {
    if (!this._store.size) {
      return;
    }

    try {
      dispose(this._store.values());
    } finally {
      this._store.clear();
    }
  }

  has(key: K): boolean {
    return this._store.has(key);
  }

  get size(): number {
    return this._store.size;
  }

  get(key: K): V | undefined {
    return this._store.get(key);
  }

  set(key: K, value: V, skipDisposeOnOverwrite = false): void {
    if (this._isDisposed) {
      console.warn(new Error('Trying to add a disposable to a DisposableMap that has already been disposed of. The added object will be leaked!').stack);
    }

    if (!skipDisposeOnOverwrite) {
      this._store.get(key)?.dispose();
    }

    this._store.set(key, value);
    setParentOfDisposable(value, this);
  }

  /**
   * 从此 Map 中删除 `key` 对应的值并释放它。
   */
  deleteAndDispose(key: K): void {
    this._store.get(key)?.dispose();
    this._store.delete(key);
  }

  /**
   * 从此 Map 中删除 `key` 对应的值并返回它。调用方
   * 负责释放该值。
   */
  deleteAndLeak(key: K): V | undefined {
    const value = this._store.get(key);
    if (value) {
      setParentOfDisposable(value, null);
    }
    this._store.delete(key);
    return value;
  }

  keys(): IterableIterator<K> {
    return this._store.keys();
  }

  values(): IterableIterator<V> {
    return this._store.values();
  }

  [Symbol.iterator](): IterableIterator<[K, V]> {
    return this._store[Symbol.iterator]();
  }
}

/**
 * 管理所存储值生命周期的 Set。
 */
/** 可释放对象的 Set，dispose 时释放所有元素 */
export class DisposableSet<V extends IDisposable = IDisposable> implements IDisposable {

  private readonly _store: Set<V>;
  private _isDisposed = false;

  constructor(store: Set<V> = new Set<V>()) {
    this._store = store;
    trackDisposable(this);
  }

  /**
   * 释放所有存储的值，并将此对象标记为已释放。
   *
   * 在此对象被释放后再使用它属于错误行为。
   */
  dispose(): void {
    markAsDisposed(this);
    this._isDisposed = true;
    this.clearAndDisposeAll();
  }

  /**
   * 释放所有存储的值并清空 Set，但不将此对象标记为已释放。
   */
  clearAndDisposeAll(): void {
    if (!this._store.size) {
      return;
    }

    try {
      dispose(this._store.values());
    } finally {
      this._store.clear();
    }
  }

  has(value: V): boolean {
    return this._store.has(value);
  }

  get size(): number {
    return this._store.size;
  }

  add(value: V): void {
    if (this._isDisposed) {
      console.warn(new Error('Trying to add a disposable to a DisposableSet that has already been disposed of. The added object will be leaked!').stack);
    }

    this._store.add(value);
    setParentOfDisposable(value, this);
  }

  /**
   * 从此 Set 中删除该值并释放它。
   */
  deleteAndDispose(value: V): void {
    if (this._store.delete(value)) {
      value.dispose();
    }
  }

  /**
   * 从此 Set 中删除该值并返回它。调用方
   * 负责释放该值。
   */
  deleteAndLeak(value: V): V | undefined {
    if (this._store.delete(value)) {
      setParentOfDisposable(value, null);
      return value;
    }
    return undefined;
  }

  values(): IterableIterator<V> {
    return this._store.values();
  }

  [Symbol.iterator](): IterableIterator<V> {
    return this._store[Symbol.iterator]();
  }
}

/**
 * 对 Promise 调用 `then`，除非返回的 disposable 已被释放。
 */
export function thenIfNotDisposed<T>(promise: Promise<T>, then: (result: T) => void): IDisposable {
  let disposed = false;
  promise.then(result => {
    if (disposed) {
      return;
    }
    then(result);
  });
  return toDisposable(() => {
    disposed = true;
  });
}

/**
 * 对一个会解析为 {@link IDisposable} 的 promise 调用 `then`，然后根据
 * {@link DisposableStore} 是否已被释放，决定将该 disposable 直接释放，
 * 还是注册到该 store 中。
 */
export function thenRegisterOrDispose<T extends IDisposable>(promise: Promise<T>, store: DisposableStore): Promise<T> {
  return promise.then(disposable => {
    if (store.isDisposed) {
      disposable.dispose();
    } else {
      store.add(disposable);
    }
    return disposable;
  });
}

/** 以 URI 为 key 的 DisposableMap，按资源路径管理可释放对象 */
export class DisposableResourceMap<V extends IDisposable = IDisposable> extends DisposableMap<URI, V> {
  constructor() {
    super(new ResourceMap());
  }
}