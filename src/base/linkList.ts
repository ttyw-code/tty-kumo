class Node<E> {

  static readonly Undefined = new Node<unknown>(undefined);

  element: E;
  next: Node<E> | typeof Node.Undefined;
  prev: Node<E> | typeof Node.Undefined;

  constructor(element: E) {
    this.element = element;
    this.next = Node.Undefined;
    this.prev = Node.Undefined;
  }
}

/** 双向链表：头尾插入 O(1)，push/unshift 返回移除该节点的函数 */
export class LinkedList<E> {

  private _first: Node<E> | typeof Node.Undefined = Node.Undefined;
  private _last: Node<E> | typeof Node.Undefined = Node.Undefined;
  private _size: number = 0;

  get size(): number {
    return this._size;
  }

  /** 链表是否为空 */
  isEmpty(): boolean {
    return this._first === Node.Undefined;
  }

  clear(): void {
    let node = this._first;
    while (node !== Node.Undefined) {
      const next = node.next;
      node.prev = Node.Undefined;
      node.next = Node.Undefined;
      node = next;
    }

    this._first = Node.Undefined;
    this._last = Node.Undefined;
    this._size = 0;
  }

  /** 在头部插入元素，返回移除该元素的函数 */
  unshift(element: E): () => void {
    return this._insert(element, false);
  }

  /** 在尾部插入元素，返回移除该元素的函数 */
  push(element: E): () => void {
    return this._insert(element, true);
  }

  /** 内部插入实现，atTheEnd 决定头插或尾插 */
  private _insert(element: E, atTheEnd: boolean): () => void {
    const newNode = new Node(element);
    if (this._first === Node.Undefined) {
      this._first = newNode;
      this._last = newNode;

    } else if (atTheEnd) {
      // push
      const oldLast = this._last;
      this._last = newNode;
      newNode.prev = oldLast;
      oldLast.next = newNode;

    } else {
      // unshift
      const oldFirst = this._first;
      this._first = newNode;
      newNode.next = oldFirst;
      oldFirst.prev = newNode;
    }
    this._size += 1;

    let didRemove = false;
    return () => {
      if (!didRemove) {
        didRemove = true;
        this._remove(newNode);
      }
    };
  }

  shift(): E | undefined {
    if (this._first === Node.Undefined) {
      return undefined;
    } else {
      const res = this._first.element;
      this._remove(this._first);
      return res as E;
    }
  }

  pop(): E | undefined {
    if (this._last === Node.Undefined) {
      return undefined;
    } else {
      const res = this._last.element;
      this._remove(this._last);
      return res as E;
    }
  }

  peek(): E | undefined {
    if (this._last === Node.Undefined) {
      return undefined;
    } else {
      const res = this._last.element;
      return res as E;
    }
  }

  private _remove(node: Node<E> | typeof Node.Undefined): void {
    if (node.prev !== Node.Undefined && node.next !== Node.Undefined) {
      // 中间节点
      const anchor = node.prev;
      anchor.next = node.next;
      node.next.prev = anchor;

    } else if (node.prev === Node.Undefined && node.next === Node.Undefined) {
      // 唯一节点
      this._first = Node.Undefined;
      this._last = Node.Undefined;

    } else if (node.next === Node.Undefined) {
      // 尾节点
      this._last = this._last.prev!;
      this._last.next = Node.Undefined;

    } else if (node.prev === Node.Undefined) {
      // 头节点
      this._first = this._first.next!;
      this._first.prev = Node.Undefined;
    }

    // 完成
    this._size -= 1;
  }

  *[Symbol.iterator](): Iterator<E> {
    let node = this._first;
    while (node !== Node.Undefined) {
      yield node.element as E;
      node = node.next;
    }
  }
}