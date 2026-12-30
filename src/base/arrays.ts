// import { findFirstIdxMonotonousOrArrLen } from './arraysFind.js';
// import { CancellationToken } from './cancellation.js';
// import { CancellationError } from './errors.js';
// import { ISplice } from './sequence.js';

/**
 * 以 [rest, last] 元组的形式返回数组的最后一项及前面 N-1 项。
 *
 * 数组必须至少包含一个元素。
 *
 * @param arr 输入数组
 * @returns [rest, last] 元组，其中 rest 为除最后一项外的所有元素，last 为最后一项
 * @throws 数组为空时抛出 Error
 */
export function tail<T>(arr: T[]): [T[], T] {
  if (arr.length === 0) {
    throw new Error('Invalid tail call');
  }

  return [arr.slice(0, arr.length - 1), arr[arr.length - 1]];
}

export function equals<T>(one: ReadonlyArray<T> | undefined, other: ReadonlyArray<T> | undefined, itemEquals: (a: T, b: T) => boolean = (a, b) => a === b): boolean {
  if (one === other) {
    return true;
  }

  if (!one || !other) {
    return false;
  }

  if (one.length !== other.length) {
    return false;
  }

  for (let i = 0, len = one.length; i < len; i++) {
    if (!itemEquals(one[i], other[i])) {
      return false;
    }
  }

  return true;
}

/**
 * 用最后一个元素替换 `index` 处的元素以将其移除。这比 `splice` 更快，
 * 但会改变数组元素的顺序
 */
export function removeFastWithoutKeepingOrder<T>(array: T[], index: number) {
  const last = array.length - 1;
  if (index < last) {
    array[index] = array[last];
  }
  array.pop();
}

/**
 * 对已排序的数组执行二分查找算法。
 *
 * @param array 要搜索的数组。
 * @param key 要查找的值。
 * @param comparator 接受两个数组元素的函数，
 *   若两元素相等则返回零，若第一个元素在排序顺序中位于
 *   第二个元素之前则返回负数，
 *   若第二个元素位于第一个元素之前则返回正数。
 * @return 参见 {@link binarySearch2}
 */
export function binarySearch<T>(array: ReadonlyArray<T>, key: T, comparator: (op1: T, op2: T) => number): number {
  return binarySearch2(array.length, i => comparator(array[i], key));
}

/**
 * 对已排序的集合执行二分查找算法。适用于需要
 * 对并非真正数组的数据进行二分查找的场景，
 * 因为先将数据转换为数组会抵消使用二分查找
 * 本身的优势。
 *
 * @param length 集合的长度。
 * @param compareToKey 接受集合中元素索引的函数，
 *   若该索引处的值等于查找键则返回零，
 *   若该值在排序顺序中位于查找键之前则返回负数，
 *   若查找键位于该值之前则返回正数。
 * @return 若找到，返回元素的非负索引。若未找到，结果为
 *   -(n+1)（或用按位记法表示为 ~n），其中 n 为
 *   为保持排序顺序而应插入该键的索引位置。
 */
export function binarySearch2(length: number, compareToKey: (index: number) => number): number {
  let low = 0,
    high = length - 1;

  while (low <= high) {
    const mid = ((low + high) / 2) | 0;
    const comp = compareToKey(mid);
    if (comp < 0) {
      low = mid + 1;
    } else if (comp > 0) {
      high = mid - 1;
    } else {
      return mid;
    }
  }
  return -(low + 1);
}

type Compare<T> = (a: T, b: T) => number;

/**
 * 使用快速选择算法查找数组中的第 n 小元素。
 * 数据无需预先排序。
 *
 * @param nth 要查找元素的从零开始的索引（0 为最小，1 为第二小，依此类推）
 * @param data 未排序的数组
 * @param compare 定义排序顺序的比较函数
 * @returns 第 n 小的元素
 * @throws 若 nth >= data.length 则抛出 TypeError
 */
export function quickSelect<T>(nth: number, data: T[], compare: Compare<T>): T {

  nth = nth | 0;

  if (nth >= data.length) {
    throw new TypeError('invalid index');
  }

  const pivotValue = data[Math.floor(data.length * Math.random())];
  const lower: T[] = [];
  const higher: T[] = [];
  const pivots: T[] = [];

  for (const value of data) {
    const val = compare(value, pivotValue);
    if (val < 0) {
      lower.push(value);
    } else if (val > 0) {
      higher.push(value);
    } else {
      pivots.push(value);
    }
  }

  if (nth < lower.length) {
    return quickSelect(nth, lower, compare);
  } else if (nth < lower.length + pivots.length) {
    return pivots[0];
  } else {
    return quickSelect(nth - (lower.length + pivots.length), higher, compare);
  }
}

export function groupBy<T>(data: ReadonlyArray<T>, compare: (a: T, b: T) => number): T[][] {
  const result: T[][] = [];
  let currentGroup: T[] | undefined = undefined;
  for (const element of data.slice(0).sort(compare)) {
    if (!currentGroup || compare(currentGroup[0], element) !== 0) {
      currentGroup = [element];
      result.push(currentGroup);
    } else {
      currentGroup.push(element);
    }
  }
  return result;
}

/**
 * 将给定的项拆分为若干（非空）分组列表。
 * `shouldBeGrouped` 用于判断两个相邻的项是否应归入同一分组。
 * 保持各项原有的顺序。
 */
export function* groupAdjacentBy<T>(items: Iterable<T>, shouldBeGrouped: (item1: T, item2: T) => boolean): Iterable<T[]> {
  let currentGroup: T[] | undefined;
  let last: T | undefined;
  for (const item of items) {
    if (last !== undefined && shouldBeGrouped(last, item)) {
      currentGroup!.push(item);
    } else {
      if (currentGroup) {
        yield currentGroup;
      }
      currentGroup = [item];
    }
    last = item;
  }
  if (currentGroup) {
    yield currentGroup;
  }
}

export function forEachAdjacent<T>(arr: T[], f: (item1: T | undefined, item2: T | undefined) => void): void {
  for (let i = 0; i <= arr.length; i++) {
    f(i === 0 ? undefined : arr[i - 1], i === arr.length ? undefined : arr[i]);
  }
}

export function forEachWithNeighbors<T>(arr: T[], f: (before: T | undefined, element: T, after: T | undefined) => void): void {
  for (let i = 0; i < arr.length; i++) {
    f(i === 0 ? undefined : arr[i - 1], arr[i], i + 1 === arr.length ? undefined : arr[i + 1]);
  }
}

export function concatArrays<T extends any[]>(...arrays: T): T[number][number][] {
  return [].concat(...arrays);
}

// interface IMutableSplice<T> extends ISplice<T> {
//   readonly toInsert: T[];
//   deleteCount: number;
// }

/**
 * 比较两个*已排序*数组并计算应用该差异的 splice 操作。
//  */
// export function sortedDiff<T>(before: ReadonlyArray<T>, after: ReadonlyArray<T>, compare: (a: T, b: T) => number): ISplice<T>[] {
//   const result: IMutableSplice<T>[] = [];

//   function pushSplice(start: number, deleteCount: number, toInsert: T[]): void {
//     if (deleteCount === 0 && toInsert.length === 0) {
//       return;
//     }

//     const latest = result[result.length - 1];

//     if (latest && latest.start + latest.deleteCount === start) {
//       latest.deleteCount += deleteCount;
//       latest.toInsert.push(...toInsert);
//     } else {
//       result.push({ start, deleteCount, toInsert });
//     }
//   }

//   let beforeIdx = 0;
//   let afterIdx = 0;

//   while (true) {
//     if (beforeIdx === before.length) {
//       pushSplice(beforeIdx, 0, after.slice(afterIdx));
//       break;
//     }
//     if (afterIdx === after.length) {
//       pushSplice(beforeIdx, before.length - beforeIdx, []);
//       break;
//     }

//     const beforeElement = before[beforeIdx];
//     const afterElement = after[afterIdx];
//     const n = compare(beforeElement, afterElement);
//     if (n === 0) {
//       // equal
//       beforeIdx += 1;
//       afterIdx += 1;
//     } else if (n < 0) {
//       // beforeElement is smaller -> before element removed
//       pushSplice(beforeIdx, 1, []);
//       beforeIdx += 1;
//     } else if (n > 0) {
//       // beforeElement is greater -> after element added
//       pushSplice(beforeIdx, 0, [afterElement]);
//       afterIdx += 1;
//     }
//   }

//   return result;
// }

/**
 * 接受两个*已排序*数组并计算它们的差异（移除、新增的元素）。
 * 在 `Math.min(before.length, after.length)` 步内完成。
 */
// export function delta<T>(before: ReadonlyArray<T>, after: ReadonlyArray<T>, compare: (a: T, b: T) => number): { removed: T[]; added: T[]; } {
//   const splices = sortedDiff(before, after, compare);
//   const removed: T[] = [];
//   const added: T[] = [];

//   for (const splice of splices) {
//     removed.push(...before.slice(splice.start, splice.start + splice.deleteCount));
//     added.push(...splice.toInsert);
//   }

//   return { removed, added };
// }

/**
 * 返回数组中的前 N 个元素。
 *
 * 当数组远大于 N 时，比对整个数组排序更快。
 *
 * @param array 未排序的数组。
 * @param compare 用于元素比较的排序函数。
 * @param n 要返回的元素数量。
 * @return 按 compare 排序后数组中的前 n 个元素。
 */
// export function top<T>(array: ReadonlyArray<T>, compare: (a: T, b: T) => number, n: number): T[] {
//   if (n === 0) {
//     return [];
//   }
//   const result = array.slice(0, n).sort(compare);
//   topStep(array, compare, result, n, array.length);
//   return result;
// }

/**
 * `top()` 的异步版本，可将工作拆分为若干批次，批次之间可让事件循环得以运行。
 *
 * 返回数组中的前 N 个元素。
 *
 * 当数组远大于 N 时，比对整个数组排序更快。
 *
 * @param array 未排序的数组。
 * @param compare 用于元素比较的排序函数。
 * @param n 要返回的元素数量。
 * @param batch 让出事件循环前要检查的元素数量。
 * @return 按 compare 排序后数组中的前 n 个元素。
 */
// export function topAsync<T>(array: T[], compare: (a: T, b: T) => number, n: number, batch: number, token?: CancellationToken): Promise<T[]> {
// 	if (n === 0) {
// 		return Promise.resolve([]);
// 	}

// 	return new Promise((resolve, reject) => {
// 		(async () => {
// 			const o = array.length;
// 			const result = array.slice(0, n).sort(compare);
// 			for (let i = n, m = Math.min(n + batch, o); i < o; i = m, m = Math.min(m + batch, o)) {
// 				if (i > n) {
// 					await new Promise(resolve => setTimeout(resolve)); // any other delay function would starve I/O
// 				}
// 				if (token && token.isCancellationRequested) {
// 					throw new CancellationError();
// 				}
// 				topStep(array, compare, result, i, m);
// 			}
// 			return result;
// 		})()
// 			.then(resolve, reject);
// 	});
// }

// function topStep<T>(array: ReadonlyArray<T>, compare: (a: T, b: T) => number, result: T[], i: number, m: number): void {
//   for (const n = result.length; i < m; i++) {
//     const element = array[i];
//     if (compare(element, result[n - 1]) < 0) {
//       result.pop();
//       const j = findFirstIdxMonotonousOrArrLen(result, e => compare(element, e) < 0);
//       result.splice(j, 0, element);
//     }
//   }
// }

/**
 * @returns 移除所有假值后的新数组。不会修改原数组。
 */
export function coalesce<T>(array: ReadonlyArray<T | undefined | null>): T[] {
  return array.filter((e): e is T => !!e);
}

/**
 * 从 `array` 中移除所有假值。会修改原数组。
 */
export function coalesceInPlace<T>(array: Array<T | undefined | null>): asserts array is Array<T> {
  let to = 0;
  for (let i = 0; i < array.length; i++) {
    if (!!array[i]) {
      array[to] = array[i];
      to += 1;
    }
  }
  array.length = to;
}

/**
 * @deprecated 请改用 `Array.copyWithin`
 */
export function move(array: unknown[], from: number, to: number): void {
  array.splice(to, 0, array.splice(from, 1)[0]);
}

/**
 * @returns 若传入对象是数组且不为空，则返回 false。
 */
export function isFalsyOrEmpty(obj: unknown): boolean {
  return !Array.isArray(obj) || obj.length === 0;
}

/**
 * @returns 若传入对象是数组且至少包含一个元素，则为 true。
 */
export function isNonEmptyArray<T>(obj: T[] | undefined | null): obj is T[];
export function isNonEmptyArray<T>(obj: readonly T[] | undefined | null): obj is readonly T[];
export function isNonEmptyArray<T>(obj: T[] | readonly T[] | undefined | null): obj is T[] | readonly T[] {
  return Array.isArray(obj) && obj.length > 0;
}

/**
 * 移除给定数组中的重复元素。可选的 keyFn 可通过为每个元素
 * 返回一个替代值来指定判断元素相等的方式。
 */
export function distinct<T>(array: ReadonlyArray<T>, keyFn: (value: T) => unknown = value => value): T[] {
  const seen = new Set<any>();

  return array.filter(element => {
    const key = keyFn(element);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

export function uniqueFilter<T, R>(keyFn: (t: T) => R): (t: T) => boolean {
  const seen = new Set<R>();

  return element => {
    const key = keyFn(element);

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  };
}

export function commonPrefixLength<T>(one: ReadonlyArray<T>, other: ReadonlyArray<T>, equals: (a: T, b: T) => boolean = (a, b) => a === b): number {
  let result = 0;

  for (let i = 0, len = Math.min(one.length, other.length); i < len && equals(one[i], other[i]); i++) {
    result++;
  }

  return result;
}

export function range(to: number): number[];
export function range(from: number, to: number): number[];
export function range(arg: number, to?: number): number[] {
  let from = typeof to === 'number' ? arg : 0;

  if (typeof to === 'number') {
    from = arg;
  } else {
    from = 0;
    to = arg;
  }

  const result: number[] = [];

  if (from <= to) {
    for (let i = from; i < to; i++) {
      result.push(i);
    }
  } else {
    for (let i = from; i > to; i--) {
      result.push(i);
    }
  }

  return result;
}

export function index<T>(array: ReadonlyArray<T>, indexer: (t: T) => string): { [key: string]: T; };
export function index<T, R>(array: ReadonlyArray<T>, indexer: (t: T) => string, mapper: (t: T) => R): { [key: string]: R; };
export function index<T, R>(array: ReadonlyArray<T>, indexer: (t: T) => string, mapper?: (t: T) => R): { [key: string]: R; } {
  return array.reduce((r, t) => {
    r[indexer(t)] = mapper ? mapper(t) : t;
    return r;
  }, Object.create(null));
}

/**
 * 向数组中插入一个元素。返回一个函数，调用该函数
 * 将从数组中移除该元素。
 *
 * @deprecated 几乎所有情况下都应改用 `Set<T>`。
 */
export function insert<T>(array: T[], element: T): () => void {
  array.push(element);

  return () => remove(array, element);
}

/**
 * 若数组中存在某元素，则将其移除。
 *
 * @deprecated 几乎所有情况下都应改用 `Set<T>`。
 */
export function remove<T>(array: T[], element: T): T | undefined {
  const index = array.indexOf(element);
  if (index > -1) {
    array.splice(index, 1);

    return element;
  }

  return undefined;
}

/**
 * 将 `insertArr` 插入到 `target` 的 `insertIndex` 位置。
 * 除非理解 https://jsperf.com/inserting-an-array-within-an-array，否则请勿修改。
 */
export function arrayInsert<T>(target: T[], insertIndex: number, insertArr: T[]): T[] {
  const before = target.slice(0, insertIndex);
  const after = target.slice(insertIndex);
  return before.concat(insertArr, after);
}

/**
 * 使用 Fisher-Yates 洗牌算法打乱给定数组
 */
export function shuffle<T>(array: T[], _seed?: number): void {
  let rand: () => number;

  if (typeof _seed === 'number') {
    let seed = _seed;
    // JS 中的带种子随机数生成器。修改自：
    // https://stackoverflow.com/questions/521295/seeding-the-random-number-generator-in-javascript
    rand = () => {
      const x = Math.sin(seed++) * 179426549; // throw away most significant digits and reduce any potential bias
      return x - Math.floor(x);
    };
  } else {
    rand = Math.random;
  }

  for (let i = array.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const temp = array[i];
    array[i] = array[j];
    array[j] = temp;
  }
}

/**
 * 若数组中存在该元素，则将其移至数组开头。
 */
export function pushToStart<T>(arr: T[], value: T): void {
  const index = arr.indexOf(value);

  if (index > -1) {
    arr.splice(index, 1);
    arr.unshift(value);
  }
}

/**
 * 若数组中存在该元素，则将其移至数组末尾。
 */
export function pushToEnd<T>(arr: T[], value: T): void {
  const index = arr.indexOf(value);

  if (index > -1) {
    arr.splice(index, 1);
    arr.push(value);
  }
}

export function pushMany<T>(arr: T[], items: ReadonlyArray<T>): void {
  for (const item of items) {
    arr.push(item);
  }
}

export function mapArrayOrNot<T, U>(items: T | T[], fn: (_: T) => U): U | U[] {
  return Array.isArray(items) ?
    items.map(fn) :
    fn(items);
}

export function mapFilter<T, U>(array: ReadonlyArray<T>, fn: (t: T) => U | undefined): U[] {
  const result: U[] = [];
  for (const item of array) {
    const mapped = fn(item);
    if (mapped !== undefined) {
      result.push(mapped);
    }
  }
  return result;
}

export function withoutDuplicates<T>(array: ReadonlyArray<T>): T[] {
  const s = new Set(array);
  return Array.from(s);
}

export function asArray<T>(x: T | T[]): T[];
export function asArray<T>(x: T | readonly T[]): readonly T[];
export function asArray<T>(x: T | T[]): T[] {
  return Array.isArray(x) ? x : [x];
}

export function getRandomElement<T>(arr: T[]): T | undefined {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * 向数组中插入新项。
 * @param array 原数组。
 * @param start 数组中开始插入元素的从零开始的位置。
 * @param newItems 要插入的项
 */
export function insertInto<T>(array: T[], start: number, newItems: T[]): void {
  const startIdx = getActualStartIndex(array, start);
  const originalLength = array.length;
  const newItemsLength = newItems.length;
  array.length = originalLength + newItemsLength;
  // 移动起始索引之后的元素，从末尾开始以避免覆盖任何值。
  for (let i = originalLength - 1; i >= startIdx; i--) {
    array[i + newItemsLength] = array[i];
  }

  for (let i = 0; i < newItemsLength; i++) {
    array[i + startIdx] = newItems[i];
  }
}

/**
 * 从数组中移除元素并在其位置插入新元素，返回被删除的元素。作为原生 Array.splice 方法的替代方案，
 * 受最大调用栈大小限制，它只能支持有限数量的项。
 * @param array 原数组。
 * @param start 数组中开始移除元素的从零开始的位置。
 * @param deleteCount 要移除的元素数量。
 * @returns 包含被删除元素的数组。
 */
export function splice<T>(array: T[], start: number, deleteCount: number, newItems: T[]): T[] {
  const index = getActualStartIndex(array, start);
  let result = array.splice(index, deleteCount);
  if (result === undefined) {
    // 参见 https://bugs.webkit.org/show_bug.cgi?id=261140
    result = [];
  }
  insertInto(array, index, newItems);
  return result;
}

/**
 * 确定实际的起始索引（与原生 splice() 或 slice() 的逻辑相同）
 * 若大于数组长度，start 将被设为数组长度。此时不会删除任何元素，而表现为添加函数，按提供的 item[n*] 数量添加元素。
 * 若为负数，则从数组末尾倒数相应数量的元素开始。（此时起点为 -1，即 -n 表示倒数第 n 个元素的索引，等价于 array.length - n。）若 array.length + start 小于 0，则从索引 0 开始。
 * @param array 目标数组。
 * @param start 操作索引。
 */
function getActualStartIndex<T>(array: T[], start: number): number {
  return start < 0 ? Math.max(start + array.length, 0) : Math.min(start, array.length);
}



/**
 * 比较两个值时，
 * 负数表示第一个值小于第二个值，
 * 正数表示第一个值大于第二个值，
 * 零表示既不小于也不大于（即相等）。
*/
export type CompareResult = number;

export namespace CompareResult {
  export function isLessThan(result: CompareResult): boolean {
    return result < 0;
  }

  export function isLessThanOrEqual(result: CompareResult): boolean {
    return result <= 0;
  }

  export function isGreaterThan(result: CompareResult): boolean {
    return result > 0;
  }

  export function isNeitherLessOrGreaterThan(result: CompareResult): boolean {
    return result === 0;
  }

  export const greaterThan = 1;
  export const lessThan = -1;
  export const neitherLessOrGreaterThan = 0;
}

/**
 * 比较函数 `c` 在 `T` 上定义如下全序关系 `<=`：
 * 当且仅当 `a` <= `b` 时，`c(a, b) <= 0`。
 * 同时当且仅当 `c(b, a) == 0` 时，`c(a, b) == 0`。
*/
export type Comparator<T> = (a: T, b: T) => CompareResult;

export function compareBy<TItem, TCompareBy>(selector: (item: TItem) => TCompareBy, comparator: Comparator<TCompareBy>): Comparator<TItem> {
  return (a, b) => comparator(selector(a), selector(b));
}

export function tieBreakComparators<TItem>(...comparators: Comparator<TItem>[]): Comparator<TItem> {
  return (item1, item2) => {
    for (const comparator of comparators) {
      const result = comparator(item1, item2);
      if (!CompareResult.isNeitherLessOrGreaterThan(result)) {
        return result;
      }
    }
    return CompareResult.neitherLessOrGreaterThan;
  };
}

/**
 * 数字的自然顺序。
*/
export const numberComparator: Comparator<number> = (a, b) => a - b;

export const booleanComparator: Comparator<boolean> = (a, b) => numberComparator(a ? 1 : 0, b ? 1 : 0);

export function reverseOrder<TItem>(comparator: Comparator<TItem>): Comparator<TItem> {
  return (a, b) => -comparator(a, b);
}

/**
 * 返回一个将 `undefined` 视为最小值的比较函数。
 * 其他所有值均使用给定的比较函数进行比较。
*/
export function compareUndefinedSmallest<T>(comparator: Comparator<T>): Comparator<T | undefined> {
  return (a, b) => {
    if (a === undefined) {
      return b === undefined ? CompareResult.neitherLessOrGreaterThan : CompareResult.lessThan;
    } else if (b === undefined) {
      return CompareResult.greaterThan;
    }

    return comparator(a, b);
  };
}

export class ArrayQueue<T> {
  private readonly items: readonly T[];
  private firstIdx = 0;
  private lastIdx: number;

  /**
   * 构造一个由给定数组支撑的队列。时间复杂度为 O(1)。
  */
  constructor(items: readonly T[]) {
    this.items = items;
    this.lastIdx = this.items.length - 1;
  }

  get length(): number {
    return this.lastIdx - this.firstIdx + 1;
  }

  /**
   * 只要谓词返回 true，就从队列开头依次取出元素。
   * 若未取出任何元素，则返回 `null`。时间复杂度为 O(result.length)。
  */
  takeWhile(predicate: (value: T) => boolean): T[] | null {
    // P(k) := k <= this.lastIdx && predicate(this.items[k])
    // Find s := min { k | k >= this.firstIdx && !P(k) } and return this.data[this.firstIdx...s)

    let startIdx = this.firstIdx;
    while (startIdx < this.items.length && predicate(this.items[startIdx])) {
      startIdx++;
    }
    const result = startIdx === this.firstIdx ? null : this.items.slice(this.firstIdx, startIdx);
    this.firstIdx = startIdx;
    return result;
  }

  /**
   * 只要谓词返回 true，就从队列末尾依次取出元素。
   * 若未取出任何元素，则返回 `null`。
   * 返回结果的顺序与底层数组一致！
  */
  takeFromEndWhile(predicate: (value: T) => boolean): T[] | null {
    // P(k) := this.firstIdx >= k && predicate(this.items[k])
    // Find s := max { k | k <= this.lastIdx && !P(k) } and return this.data(s...this.lastIdx]

    let endIdx = this.lastIdx;
    while (endIdx >= 0 && predicate(this.items[endIdx])) {
      endIdx--;
    }
    const result = endIdx === this.lastIdx ? null : this.items.slice(endIdx + 1, this.lastIdx + 1);
    this.lastIdx = endIdx;
    return result;
  }

  peek(): T | undefined {
    if (this.length === 0) {
      return undefined;
    }
    return this.items[this.firstIdx];
  }

  peekLast(): T | undefined {
    if (this.length === 0) {
      return undefined;
    }
    return this.items[this.lastIdx];
  }

  dequeue(): T | undefined {
    const result = this.items[this.firstIdx];
    this.firstIdx++;
    return result;
  }

  removeLast(): T | undefined {
    const result = this.items[this.lastIdx];
    this.lastIdx--;
    return result;
  }

  takeCount(count: number): T[] {
    const result = this.items.slice(this.firstIdx, this.firstIdx + count);
    this.firstIdx += count;
    return result;
  }
}

/**
 * 对于惰性计算的数据，此类比迭代器和数组更快。
*/
export class CallbackIterable<T> {
  public static readonly empty = new CallbackIterable<never>(_callback => { });

  constructor(
    /**
     * 对每一项调用回调函数。
     * 当回调返回 false 时停止。
    */
    public readonly iterate: (callback: (item: T) => boolean) => void
  ) {
  }

  forEach(handler: (item: T) => void) {
    this.iterate(item => { handler(item); return true; });
  }

  toArray(): T[] {
    const result: T[] = [];
    this.iterate(item => { result.push(item); return true; });
    return result;
  }

  filter(predicate: (item: T) => boolean): CallbackIterable<T> {
    return new CallbackIterable(cb => this.iterate(item => predicate(item) ? cb(item) : true));
  }

  map<TResult>(mapFn: (item: T) => TResult): CallbackIterable<TResult> {
    return new CallbackIterable<TResult>(cb => this.iterate(item => cb(mapFn(item))));
  }

  some(predicate: (item: T) => boolean): boolean {
    let result = false;
    this.iterate(item => { result = predicate(item); return !result; });
    return result;
  }

  findFirst(predicate: (item: T) => boolean): T | undefined {
    let result: T | undefined;
    this.iterate(item => {
      if (predicate(item)) {
        result = item;
        return false;
      }
      return true;
    });
    return result;
  }

  findLast(predicate: (item: T) => boolean): T | undefined {
    let result: T | undefined;
    this.iterate(item => {
      if (predicate(item)) {
        result = item;
      }
      return true;
    });
    return result;
  }

  findLastMaxBy(comparator: Comparator<T>): T | undefined {
    let result: T | undefined;
    let first = true;
    this.iterate(item => {
      if (first || CompareResult.isGreaterThan(comparator(item, result!))) {
        first = false;
        result = item;
      }
      return true;
    });
    return result;
  }
}

/**
 * 表示数组中各项的一种重新排列。
 */
export class Permutation {
  constructor(private readonly _indexMap: readonly number[]) { }

  /**
   * 返回一个排列，可按给定的比较函数对给定数组进行排序。
   */
  public static createSortPermutation<T>(arr: readonly T[], compareFn: (a: T, b: T) => number): Permutation {
    const sortIndices = Array.from(arr.keys()).sort((index1, index2) => compareFn(arr[index1], arr[index2]));
    return new Permutation(sortIndices);
  }

  /**
   * 返回一个新数组，其中的元素按此排列对给定数组重新排列。
   */
  apply<T>(arr: readonly T[]): T[] {
    return arr.map((_, index) => arr[this._indexMap[index]]);
  }

  /**
   * 返回一个可撤销此排列重排效果的新排列。
  */
  inverse(): Permutation {
    const inverseIndexMap = this._indexMap.slice();
    for (let i = 0; i < this._indexMap.length; i++) {
      inverseIndexMap[this._indexMap[i]] = i;
    }
    return new Permutation(inverseIndexMap);
  }
}

/**
 * `Array.find()` 的异步版本，返回数组中
 * 使谓词返回 true 的第一个元素。
 *
 * 此实现不会提前退出，而是等待所有 Promise
 * 完成后再返回。
 */
export async function findAsync<T>(array: readonly T[], predicate: (element: T, index: number) => Promise<boolean>): Promise<T | undefined> {
  const results = await Promise.all(array.map(
    async (element, index) => ({ element, ok: await predicate(element, index) })
  ));

  return results.find(r => r.ok)?.element;
}

export function sum(array: readonly number[]): number {
  return array.reduce((acc, value) => acc + value, 0);
}

export function sumBy<T>(array: readonly T[], selector: (value: T) => number): number {
  return array.reduce((acc, value) => acc + selector(value), 0);
}