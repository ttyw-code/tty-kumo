import { URI } from '@/base/uri.js';


interface ResourceMapKeyFn {
  (resource: URI): string;
}

class ResourceMapEntry<T> {
  constructor(readonly uri: URI, readonly value: T) { }
}

function isEntries<T>(arg: ResourceMap<T> | ResourceMapKeyFn | readonly (readonly [URI, T])[] | undefined): arg is readonly (readonly [URI, T])[] {
  return Array.isArray(arg);
}

/** 以 URI 为键的 Map；默认用 uri.toString() 作键，可传自定义归一化函数 */
export class ResourceMap<T> implements Map<URI, T> {

  private static readonly defaultToKey = (resource: URI) => resource.toString();

  readonly [Symbol.toStringTag] = 'ResourceMap';

  private readonly map: Map<string, ResourceMapEntry<T>>;
  private readonly toKey: ResourceMapKeyFn;

  /**
   *
   * @param toKey 自定义的 URI 身份判定函数，例如使用现有的 `IExtUri#getComparison` 工具
   */
  constructor(toKey?: ResourceMapKeyFn);

  /**
   *
   * @param other 创建此 Map 所依据的另一个资源
   * @param toKey 自定义的 URI 身份判定函数，例如使用现有的 `IExtUri#getComparison` 工具
   */
  constructor(other?: ResourceMap<T>, toKey?: ResourceMapKeyFn);

  /**
   *
   * @param other 创建此 Map 所依据的另一个资源
   * @param toKey 自定义的 URI 身份判定函数，例如使用现有的 `IExtUri#getComparison` 工具
   */
  constructor(entries?: readonly (readonly [URI, T])[], toKey?: ResourceMapKeyFn);

  constructor(arg?: ResourceMap<T> | ResourceMapKeyFn | readonly (readonly [URI, T])[], toKey?: ResourceMapKeyFn) {
    if (arg instanceof ResourceMap) {
      this.map = new Map(arg.map);
      this.toKey = toKey ?? ResourceMap.defaultToKey;
    } else if (isEntries(arg)) {
      this.map = new Map();
      this.toKey = toKey ?? ResourceMap.defaultToKey;

      for (const [resource, value] of arg) {
        this.set(resource, value);
      }
    } else {
      this.map = new Map();
      this.toKey = arg ?? ResourceMap.defaultToKey;
    }
  }

  set(resource: URI, value: T): this {
    this.map.set(this.toKey(resource), new ResourceMapEntry(resource, value));
    return this;
  }

  get(resource: URI): T | undefined {
    return this.map.get(this.toKey(resource))?.value;
  }

  has(resource: URI): boolean {
    return this.map.has(this.toKey(resource));
  }

  get size(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  delete(resource: URI): boolean {
    return this.map.delete(this.toKey(resource));
  }

  forEach(clb: (value: T, key: URI, map: Map<URI, T>) => void, thisArg?: object): void {
    if (typeof thisArg !== 'undefined') {
      clb = clb.bind(thisArg);
    }
    for (const [_, entry] of this.map) {
      clb(entry.value, entry.uri, this);
    }
  }

  *values(): MapIterator<T> {
    for (const entry of this.map.values()) {
      yield entry.value;
    }
  }

  *keys(): MapIterator<URI> {
    for (const entry of this.map.values()) {
      yield entry.uri;
    }
  }

  *entries(): MapIterator<[URI, T]> {
    for (const entry of this.map.values()) {
      yield [entry.uri, entry.value];
    }
  }

  *[Symbol.iterator](): MapIterator<[URI, T]> {
    for (const [, entry] of this.map) {
      yield [entry.uri, entry.value];
    }
  }
}