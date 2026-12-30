export interface ErrorListenerCallback {
  (error: any): void;
}

export interface ErrorListenerUnbind {
  (): void;
}


/**
 * 此函数只应传入表明产品存在 bug 的错误。
 * 例如，有问题的扩展/无效的用户输入/网络问题不应触发此代码路径。
 * 如果触发了，则说明产品本身也存在 bug。
*/
export function onBugIndicatingError(e: any): undefined {
  errorHandler.onUnexpectedError(e);
  return undefined;
}

export function onUnexpectedError(e: any): undefined {
  // 忽略已取消的 Promise 产生的错误
  if (!isCancellationError(e)) {
    errorHandler.onUnexpectedError(e);
  }
  return undefined;
}


// !!!重要!!!
// 请勿修改此类，因为它同时被用作 API 类型。
export class CancellationError extends Error {
  constructor() {
    super(canceledName);
    this.name = this.message;
  }
}


export const canceledName = 'Canceled';

/**
 * 检查给定错误是否表示已取消的 Promise
 */
export function isCancellationError(error: any): boolean {
  if (error instanceof CancellationError) {
    return true;
  }
  return error instanceof Error && error.name === canceledName && error.message === canceledName;
}


export class ErrorHandler {
  private unexpectedErrorHandler: (e: any) => void;
  private listeners: ErrorListenerCallback[];

  constructor() {

    this.listeners = [];

    this.unexpectedErrorHandler = function (e: any) {
      setTimeout(() => {
        if (e.stack) {
          if (ErrorNoTelemetry.isErrorNoTelemetry(e)) {
            throw new ErrorNoTelemetry(e.message + '\n\n' + e.stack);
          }

          throw new Error(e.message + '\n\n' + e.stack);
        }

        throw e;
      }, 0);
    };
  }

  addListener(listener: ErrorListenerCallback): ErrorListenerUnbind {
    this.listeners.push(listener);

    return () => {
      this._removeListener(listener);
    };
  }

  private emit(e: any): void {
    this.listeners.forEach((listener) => {
      listener(e);
    });
  }

  private _removeListener(listener: ErrorListenerCallback): void {
    this.listeners.splice(this.listeners.indexOf(listener), 1);
  }

  setUnexpectedErrorHandler(newUnexpectedErrorHandler: (e: any) => void): void {
    this.unexpectedErrorHandler = newUnexpectedErrorHandler;
  }

  getUnexpectedErrorHandler(): (e: any) => void {
    return this.unexpectedErrorHandler;
  }

  onUnexpectedError(e: any): void {
    this.unexpectedErrorHandler(e);
    this.emit(e);
  }

  // 对于外部错误，不希望调用监听器
  onUnexpectedExternalError(e: any): void {
    this.unexpectedErrorHandler(e);
  }
}

export const errorHandler = new ErrorHandler();



/**
 * 抛出此类错误时，不会在遥测中记录为未处理错误。
 */
export class ErrorNoTelemetry extends Error {
  override readonly name: string;

  constructor(msg?: string) {
    super(msg);
    this.name = 'CodeExpectedError';
  }

  public static fromError(err: Error): ErrorNoTelemetry {
    if (err instanceof ErrorNoTelemetry) {
      return err;
    }

    const result = new ErrorNoTelemetry();
    result.message = err.message;
    result.stack = err.stack;
    return result;
  }

  public static isErrorNoTelemetry(err: Error): err is ErrorNoTelemetry {
    return err.name === 'CodeExpectedError';
  }
}


/**
 * 此错误表示存在 bug。
 * 请勿针对无效的用户输入抛出此错误。
 * 仅捕获此错误以从 bug 中优雅恢复。
 */
export class BugIndicatingError extends Error {
  constructor(message?: string) {
    super(message || 'An unexpected bug occurred.');
    Object.setPrototypeOf(this, BugIndicatingError.prototype);

    // 由于可以确定只有有 bug 的代码才会抛出此错误，
    // 我们肯定希望在此处中断并修复该 bug。
    // debugger;
  }
}