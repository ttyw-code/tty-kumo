/** 取消令牌：只读视图，供异步操作查询取消状态并订阅取消事件 */
export class CancellationToken {
  private _isRequested = false;
  private _listeners: (() => void)[] = [];

  /** 是否已请求取消 */
  get isCancellationRequested() { return this._isRequested; }

  /** 注册取消回调；若已取消则立即执行一次，返回可取消订阅的 IDisposable */
  onCancellationRequested(listener: () => void) {
    if (this._isRequested) {
      try { listener(); } catch (e) { /* ignore */ }
      return { dispose: () => { } };
    }
    this._listeners.push(listener);
    return { dispose: () => { const i = this._listeners.indexOf(listener); if (i >= 0) this._listeners.splice(i, 1); } };
  }

  /** 触发取消，通知所有已注册回调（只生效一次） */
  cancel() {
    if (!this._isRequested) {
      this._isRequested = true;
      for (const l of this._listeners.slice()) {
        try { l(); } catch (e) { /* ignore */ }
      }
    }
  }
}

/** 取消令牌来源：持有 token 并对外提供 cancel() 触发取消 */
export class CancellationTokenSource {
  private _token = new CancellationToken();
  get token() { return this._token; }
  cancel() { this._token.cancel(); }
}

export default CancellationToken;
