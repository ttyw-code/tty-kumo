import { CharCode } from '@/base/charCode.js';
import { MarshalledId } from '@/base/marshallingIds.js';
import * as paths from '@/base/path.js';
const isWindows = typeof process === 'object' && typeof process.platform === 'string' && process.platform === 'win32';

const _schemePattern = /^\w[\w\d+.-]*$/;
const _singleSlashStart = /^\//;
const _doubleSlashStart = /^\/\//;

function _validateUri(ret: URI, _strict?: boolean): void {

  // scheme，必须设置
  if (!ret.scheme && _strict) {
    throw new Error(`[UriError]: Scheme is missing: {scheme: "", authority: "${ret.authority}", path: "${ret.path}", query: "${ret.query}", fragment: "${ret.fragment}"}`);
  }

  // scheme，https://tools.ietf.org/html/rfc3986#section-3.1
  // ALPHA *( ALPHA / DIGIT / "+" / "-" / "." )
  if (ret.scheme && !_schemePattern.test(ret.scheme)) {
    const matches = [...ret.scheme.matchAll(/[^\w\d+.-]/gu)];
    const detail = matches.length > 0
      ? ` Found '${matches[0][0]}' at index ${matches[0].index} (${matches.length} total)`
      : '';
    throw new Error(`[UriError]: Scheme contains illegal characters.${detail} (len:${ret.scheme.length})`);
  }

  // path，http://tools.ietf.org/html/rfc3986#section-3.3
  // 如果 URI 包含 authority 组件，则 path 组件
  // 必须为空或以斜杠（"/"）字符开头。如果 URI
  // 不包含 authority 组件，则 path 不能以
  // 两个斜杠字符（"//"）开头。
  if (ret.path) {
    if (ret.authority) {
      if (!_singleSlashStart.test(ret.path)) {
        throw new Error('[UriError]: If a URI contains an authority component, then the path component must either be empty or begin with a slash ("/") character');
      }
    } else {
      if (_doubleSlashStart.test(ret.path)) {
        throw new Error('[UriError]: If a URI does not contain an authority component, then the path cannot begin with two slash characters ("//")');
      }
    }
  }
}

// 曾有一段时间我们允许不带 scheme 的 URI，这里是对它们的迁移处理，
// 例如不带 scheme 且未开启严格模式的 URI 会发出警告并
// 回退到 file scheme。这样造成的破坏最小，
// 同时仍能给出明确的警告。
function _schemeFix(scheme: string, _strict: boolean): string {
  if (!scheme && !_strict) {
    return 'file';
  }
  return scheme;
}

// 部分实现 https://tools.ietf.org/html/rfc3986#section-5
function _referenceResolution(scheme: string, path: string): string {

  // 斜杠字符是我们的"默认基准"，因为我们不支持
  // 相对于其他 URI 构造 URI。这也意味着我们会修改
  // 路径，并可能破坏原有路径。
  // 参见 https://tools.ietf.org/html/rfc3986#section-5.1.4
  switch (scheme) {
    case 'https':
    case 'http':
    case 'file':
      if (!path) {
        path = _slash;
      } else if (path[0] !== _slash) {
        path = _slash + path;
      }
      break;
  }
  return path;
}

const _empty = '';
const _slash = '/';
const _regexp = /^(([^:/?#]+?):)?(\/\/([^/?#]*))?([^?#]*)(\?([^#]*))?(#(.*))?/;

/**
 * 统一资源标识符（URI）http://tools.ietf.org/html/rfc3986。
 * 本类是一个简单的解析器，以最少的校验和编码创建 URI 的基本组成部分
 * （http://tools.ietf.org/html/rfc3986#section-3）。
 *
 * ```txt
 *       foo://example.com:8042/over/there?name=ferret#nose
 *       \_/   \______________/\_________/ \_________/ \__/
 *        |           |            |            |        |
 *     scheme     authority       path        query   fragment
 *        |   _____________________|__
 *       / \ /                        \
 *       urn:example:animal:ferret:nose
 * ```
 */
export class URI implements UriComponents {

  static isUri(thing: unknown): thing is URI {
    if (thing instanceof URI) {
      return true;
    }
    if (!thing || typeof thing !== 'object') {
      return false;
    }
    return typeof (<URI>thing).authority === 'string'
      && typeof (<URI>thing).fragment === 'string'
      && typeof (<URI>thing).path === 'string'
      && typeof (<URI>thing).query === 'string'
      && typeof (<URI>thing).scheme === 'string'
      && typeof (<URI>thing).fsPath === 'string'
      && typeof (<URI>thing).with === 'function'
      && typeof (<URI>thing).toString === 'function';
  }

  /**
   * scheme 是 'http://www.example.com/some/path?query#fragment' 中的 'http' 部分，
   * 即第一个冒号之前的部分。
   */
  readonly scheme: string;

  /**
   * authority 是 'http://www.example.com/some/path?query#fragment' 中的 'www.example.com' 部分，
   * 即第一组双斜杠与下一个斜杠之间的部分。
   */
  readonly authority: string;

  /**
   * path 是 'http://www.example.com/some/path?query#fragment' 中的 '/some/path' 部分。
   */
  readonly path: string;

  /**
   * query 是 'http://www.example.com/some/path?query#fragment' 中的 'query' 部分。
   */
  readonly query: string;

  /**
   * fragment 是 'http://www.example.com/some/path?query#fragment' 中的 'fragment' 部分。
   */
  readonly fragment: string;

  /**
   * @internal
   */
  protected constructor(scheme: string, authority?: string, path?: string, query?: string, fragment?: string, _strict?: boolean);

  /**
   * @internal
   */
  protected constructor(components: UriComponents);

  /**
   * @internal
   */
  protected constructor(schemeOrData: string | UriComponents, authority?: string, path?: string, query?: string, fragment?: string, _strict: boolean = false) {

    if (typeof schemeOrData === 'object') {
      this.scheme = schemeOrData.scheme || _empty;
      this.authority = schemeOrData.authority || _empty;
      this.path = schemeOrData.path || _empty;
      this.query = schemeOrData.query || _empty;
      this.fragment = schemeOrData.fragment || _empty;
      // 无需校验，因为这些 URI 组件
      // 正是由本 URI 创建的。
      // _validateUri(this);
    } else {
      this.scheme = _schemeFix(schemeOrData, _strict);
      this.authority = authority || _empty;
      this.path = _referenceResolution(this.scheme, path || _empty);
      this.query = query || _empty;
      this.fragment = fragment || _empty;

      _validateUri(this, _strict);
    }
  }

  // ---- 文件系统路径 -----------------------

  /**
   * 返回一个字符串，表示此 URI 对应的文件系统路径。
   * 会处理 UNC 路径，将 Windows 盘符规范化为小写，并使用
   * 平台特定的路径分隔符。
   *
   * * *不会*校验路径中的非法字符及语义。
   * * *不会*查看此 URI 的 scheme。
   * * 结果*不应*用于显示，而应仅用于访问磁盘上的文件。
   *
   *
   * 与 `URI#path` 的*区别*在于使用平台特定的分隔符以及
   * 对 UNC 路径的处理。下面是一个带 authority 的 file-uri（UNC 路径）示例。
   *
   * ```ts
    const u = URI.parse('file://server/c$/folder/file.txt')
    u.authority === 'server'
    u.path === '/shares/c$/file.txt'
    u.fsPath === '\\server\c$\folder\file.txt'
  ```
   *
   * 仅用 `URI#path` 读取文件（通过 fs API）是不够的，因为路径的一部分
   * 即服务器名会缺失。因此提供了 `URI#fsPath` —— 它是语法糖，方便处理
   * 表示磁盘上文件的 URI（`file` scheme）。
   */
  get fsPath(): string {
    // if (this.scheme !== 'file') {
    // 	console.warn(`[UriError] calling fsPath with scheme ${this.scheme}`);
    // }
    return uriToFsPath(this, false);
  }

  // ---- 构造新 URI -------------------------

  with(change: { scheme?: string; authority?: string | null; path?: string | null; query?: string | null; fragment?: string | null; }): URI {

    if (!change) {
      return this;
    }

    let { scheme, authority, path, query, fragment } = change;
    if (scheme === undefined) {
      scheme = this.scheme;
    } else if (scheme === null) {
      scheme = _empty;
    }
    if (authority === undefined) {
      authority = this.authority;
    } else if (authority === null) {
      authority = _empty;
    }
    if (path === undefined) {
      path = this.path;
    } else if (path === null) {
      path = _empty;
    }
    if (query === undefined) {
      query = this.query;
    } else if (query === null) {
      query = _empty;
    }
    if (fragment === undefined) {
      fragment = this.fragment;
    } else if (fragment === null) {
      fragment = _empty;
    }

    if (scheme === this.scheme
      && authority === this.authority
      && path === this.path
      && query === this.query
      && fragment === this.fragment) {

      return this;
    }

    return new Uri(scheme, authority, path, query, fragment);
  }

  // ---- 解析与校验 ------------------------

  /**
   * 根据字符串创建一个新的 URI，例如 `http://www.example.com/some/path`、
   * `file:///usr/home` 或 `scheme:with/path`。
   *
   * @param value 表示 URI 的字符串（参见 `URI#toString`）。
   */
  static parse(value: string, _strict: boolean = false): URI {
    const match = _regexp.exec(value);
    if (!match) {
      return new Uri(_empty, _empty, _empty, _empty, _empty);
    }
    return new Uri(
      match[2] || _empty,
      percentDecode(match[4] || _empty),
      percentDecode(match[5] || _empty),
      percentDecode(match[7] || _empty),
      percentDecode(match[9] || _empty),
      _strict
    );
  }

  /**
   * 根据文件系统路径创建一个新的 URI，例如 `c:\my\files`、
   * `/usr/home` 或 `\\server\share\some\path`。
   *
   * `URI#parse` 与 `URI#file` 的*区别*在于后者将参数视为路径，
   * 而非字符串化的 URI。例如 `URI.file(path)` **不等同于**
   * `URI.parse('file://' + path)`，因为路径可能包含会被特殊解释的字符
   * （# 和 ?）。示例如下：
   * ```ts
  const good = URI.file('/coding/c#/project1');
  good.scheme === 'file';
  good.path === '/coding/c#/project1';
  good.fragment === '';
  const bad = URI.parse('file://' + '/coding/c#/project1');
  bad.scheme === 'file';
  bad.path === '/coding/c'; // path is now broken
  bad.fragment === '/project1';
  ```
   *
   * @param path 文件系统路径（参见 `URI#fsPath`）
   */
  static file(path: string): URI {

    let authority = _empty;

    // 在 Windows 上规范化为正斜杠，
    // 在其他系统上反斜杠是合法的文件名字符，
    // 例如 /f\oo/ba\r.txt
    if (isWindows) {
      path = path.replace(/\\/g, _slash);
    }

    // 检查是否存在 UNC 共享中使用的 authority，
    // 否则直接使用给定的路径
    if (path[0] === _slash && path[1] === _slash) {
      const idx = path.indexOf(_slash, 2);
      if (idx === -1) {
        authority = path.substring(2);
        path = _slash;
      } else {
        authority = path.substring(2, idx);
        path = path.substring(idx) || _slash;
      }
    }

    return new Uri('file', authority, path, _empty, _empty);
  }

  /**
   * 根据 URI 组成部分创建新的 URI。
   *
   * 除非 `strict` 为 `true`，否则 scheme 默认为 `file`。此函数会执行
   * 校验，适用于从存储、用户输入、命令参数等处获取的不可信 URI 组件。
   */
  static from(components: UriComponents, strict?: boolean): URI {
    const result = new Uri(
      components.scheme,
      components.authority,
      components.path,
      components.query,
      components.fragment,
      strict
    );
    return result;
  }

  /**
   * 将路径片段拼接到 URI 路径上，并对结果路径进行规范化。
   *
   * @param uri 输入的 URI。
   * @param pathFragment 要添加到 URI 路径的路径片段。
   * @returns 得到的 URI。
   */
  static joinPath(uri: URI, ...pathFragment: string[]): URI {
    if (!uri.path) {
      throw new Error(`[UriError]: cannot call joinPath on URI without path: ${uri.toString()}`);
    }
    let newPath: string;
    if (isWindows && uri.scheme === 'file') {
      newPath = URI.file(paths.win32.join(uriToFsPath(uri, true), ...pathFragment)).path;
    } else {
      newPath = paths.posix.join(uri.path, ...pathFragment);
    }
    return uri.with({ path: newPath });
  }

  // ---- 序列化/外部化 ---------------------------

  /**
   * 为此 URI 创建字符串表示。保证将本函数的返回值传给
   * `URI.parse` 后得到的 URI 与此 URI 相等。
   *
   * * 结果*不应*用于显示，而应仅用于外部化或传输。
   * * 结果将使用百分号编码，且编码时基本忽略
   * 特定于 scheme 的编码规则。
   *
   * @param skipEncoding 不对结果编码，默认为 `false`
   */
  toString(skipEncoding: boolean = false): string {
    return _asFormatted(this, skipEncoding);
  }

  toJSON(): UriComponents {
    return this;
  }

  /**
   * 用于还原 URI 的辅助函数。
   *
   * **注意**此函数只应在接收 URI#toJSON 生成的数据时使用，
   * 且不做任何校验。若收到"不可信"的 URI 组件（如命令参数或存储中的数据），
   * 请使用 {@link URI.from}。
   *
   * @param data 要还原的 URI 组件或 URI。
   * @returns 还原后的 URI，或 undefined、null。
   */
  static revive(data: UriComponents | URI): URI;
  static revive(data: UriComponents | URI | undefined): URI | undefined;
  static revive(data: UriComponents | URI | null): URI | null;
  static revive(data: UriComponents | URI | undefined | null): URI | undefined | null;
  static revive(data: UriComponents | URI | undefined | null): URI | undefined | null {
    if (!data) {
      return data;
    } else if (data instanceof URI) {
      return data;
    } else {
      const result = new Uri(data);
      result._formatted = (<UriState>data).external ?? null;
      result._fsPath = (<UriState>data)._sep === _pathSepMarker ? (<UriState>data).fsPath ?? null : null;
      return result;
    }
  }

  [Symbol.for('debug.description')]() {
    return `URI(${this.toString()})`;
  }
}

export interface UriComponents {
  scheme: string;
  authority?: string;
  path?: string;
  query?: string;
  fragment?: string;
}

export function isUriComponents(thing: unknown): thing is UriComponents {
  if (!thing || typeof thing !== 'object') {
    return false;
  }
  return typeof (<UriComponents>thing).scheme === 'string'
    && (typeof (<UriComponents>thing).authority === 'string' || typeof (<UriComponents>thing).authority === 'undefined')
    && (typeof (<UriComponents>thing).path === 'string' || typeof (<UriComponents>thing).path === 'undefined')
    && (typeof (<UriComponents>thing).query === 'string' || typeof (<UriComponents>thing).query === 'undefined')
    && (typeof (<UriComponents>thing).fragment === 'string' || typeof (<UriComponents>thing).fragment === 'undefined');
}

interface UriState extends UriComponents {
  $mid: MarshalledId.Uri;
  external?: string;
  fsPath?: string;
  _sep?: 1;
}

const _pathSepMarker = isWindows ? 1 : undefined;

// 此类的存在是为了让 URI 与 vscode.Uri（API）兼容。
class Uri extends URI {

  _formatted: string | null = null;
  _fsPath: string | null = null;

  override get fsPath(): string {
    if (!this._fsPath) {
      this._fsPath = uriToFsPath(this, false);
    }
    return this._fsPath;
  }

  override toString(skipEncoding: boolean = false): string {
    if (!skipEncoding) {
      if (!this._formatted) {
        this._formatted = _asFormatted(this, false);
      }
      return this._formatted;
    } else {
      // 不缓存这种情况
      return _asFormatted(this, true);
    }
  }

  override toJSON(): UriComponents {
    // eslint-disable-next-line local/code-no-dangerous-type-assertions
    const res = <UriState>{
      $mid: MarshalledId.Uri
    };
    // 缓存的状态
    if (this._fsPath) {
      res.fsPath = this._fsPath;
      res._sep = _pathSepMarker;
    }
    if (this._formatted) {
      res.external = this._formatted;
    }
    //--- URI 组件
    if (this.path) {
      res.path = this.path;
    }
    // TODO
    // 这并不正确，且可能违反 UriComponents 的约定，
    // 但这是 vscode.Uri API 的一部分，不应再改变
    // 其既有行为
    if (this.scheme) {
      res.scheme = this.scheme;
    }
    if (this.authority) {
      res.authority = this.authority;
    }
    if (this.query) {
      res.query = this.query;
    }
    if (this.fragment) {
      res.fragment = this.fragment;
    }
    return res;
  }
}

// 保留字符：https://tools.ietf.org/html/rfc3986#section-2.2
const encodeTable: { [ch: number]: string; } = {
  [CharCode.Colon]: '%3A', // 通用分隔符
  [CharCode.Slash]: '%2F',
  [CharCode.QuestionMark]: '%3F',
  [CharCode.Hash]: '%23',
  [CharCode.OpenSquareBracket]: '%5B',
  [CharCode.CloseSquareBracket]: '%5D',
  [CharCode.AtSign]: '%40',

  [CharCode.ExclamationMark]: '%21', // 子分隔符
  [CharCode.DollarSign]: '%24',
  [CharCode.Ampersand]: '%26',
  [CharCode.SingleQuote]: '%27',
  [CharCode.OpenParen]: '%28',
  [CharCode.CloseParen]: '%29',
  [CharCode.Asterisk]: '%2A',
  [CharCode.Plus]: '%2B',
  [CharCode.Comma]: '%2C',
  [CharCode.Semicolon]: '%3B',
  [CharCode.Equals]: '%3D',

  [CharCode.Space]: '%20',
};

function encodeURIComponentFast(uriComponent: string, isPath: boolean, isAuthority: boolean): string {
  let res: string | undefined = undefined;
  let nativeEncodePos = -1;

  for (let pos = 0; pos < uriComponent.length; pos++) {
    const code = uriComponent.charCodeAt(pos);

    // 非保留字符：https://tools.ietf.org/html/rfc3986#section-2.3
    if (
      (code >= CharCode.a && code <= CharCode.z)
      || (code >= CharCode.A && code <= CharCode.Z)
      || (code >= CharCode.Digit0 && code <= CharCode.Digit9)
      || code === CharCode.Dash
      || code === CharCode.Period
      || code === CharCode.Underline
      || code === CharCode.Tilde
      || (isPath && code === CharCode.Slash)
      || (isAuthority && code === CharCode.OpenSquareBracket)
      || (isAuthority && code === CharCode.CloseSquareBracket)
      || (isAuthority && code === CharCode.Colon)
    ) {
      // 检查是否正在延迟使用原生编码
      if (nativeEncodePos !== -1) {
        res += encodeURIComponent(uriComponent.substring(nativeEncodePos, pos));
        nativeEncodePos = -1;
      }
      // 检查是否需要写入新字符串（默认尝试直接返回参数）
      if (res !== undefined) {
        res += uriComponent.charAt(pos);
      }

    } else {
      // 需要编码，须分配新字符串
      if (res === undefined) {
        res = uriComponent.substr(0, pos);
      }

      // 先查默认编码表
      const escaped = encodeTable[code];
      if (escaped !== undefined) {

        // 检查是否正在延迟使用原生编码
        if (nativeEncodePos !== -1) {
          res += encodeURIComponent(uriComponent.substring(nativeEncodePos, pos));
          nativeEncodePos = -1;
        }

        // 将转义后的结果追加到结果字符串
        res += escaped;

      } else if (nativeEncodePos === -1) {
        // 仅在需要时使用原生编码
        nativeEncodePos = pos;
      }
    }
  }

  if (nativeEncodePos !== -1) {
    res += encodeURIComponent(uriComponent.substring(nativeEncodePos));
  }

  return res !== undefined ? res : uriComponent;
}

function encodeURIComponentMinimal(path: string): string {
  let res: string | undefined = undefined;
  for (let pos = 0; pos < path.length; pos++) {
    const code = path.charCodeAt(pos);
    if (code === CharCode.Hash || code === CharCode.QuestionMark) {
      if (res === undefined) {
        res = path.substr(0, pos);
      }
      res += encodeTable[code];
    } else {
      if (res !== undefined) {
        res += path[pos];
      }
    }
  }
  return res !== undefined ? res : path;
}

/**
 * 计算给定 uri 的 `fsPath`
 */
export function uriToFsPath(uri: URI, keepDriveLetterCasing: boolean): string {

  let value: string;
  if (uri.authority && uri.path.length > 1 && uri.scheme === 'file') {
    // UNC 路径：file://shares/c$/far/boo
    value = `//${uri.authority}${uri.path}`;
  } else if (
    uri.path.charCodeAt(0) === CharCode.Slash
    && (uri.path.charCodeAt(1) >= CharCode.A && uri.path.charCodeAt(1) <= CharCode.Z || uri.path.charCodeAt(1) >= CharCode.a && uri.path.charCodeAt(1) <= CharCode.z)
    && uri.path.charCodeAt(2) === CharCode.Colon
  ) {
    if (!keepDriveLetterCasing) {
      // Windows 盘符：file:///c:/far/boo
      value = uri.path[1].toLowerCase() + uri.path.substr(2);
    } else {
      value = uri.path.substr(1);
    }
  } else {
    // 其他路径
    value = uri.path;
  }
  if (isWindows) {
    value = value.replace(/\//g, '\\');
  }
  return value;
}

/**
 * 创建 uri 的外部化字符串形式
 */
function _asFormatted(uri: URI, skipEncoding: boolean): string {

  const encoder = !skipEncoding
    ? encodeURIComponentFast
    : encodeURIComponentMinimal;

  let res = '';
  let { scheme, authority, path, query, fragment } = uri;
  if (scheme) {
    res += scheme;
    res += ':';
  }
  if (authority || scheme === 'file') {
    res += _slash;
    res += _slash;
  }
  if (authority) {
    let idx = authority.indexOf('@');
    if (idx !== -1) {
      // <user>@<auth>
      const userinfo = authority.substr(0, idx);
      authority = authority.substr(idx + 1);
      idx = userinfo.lastIndexOf(':');
      if (idx === -1) {
        res += encoder(userinfo, false, false);
      } else {
        // <user>:<pass>@<auth>
        res += encoder(userinfo.substr(0, idx), false, false);
        res += ':';
        res += encoder(userinfo.substr(idx + 1), false, true);
      }
      res += '@';
    }
    authority = authority.toLowerCase();
    idx = authority.lastIndexOf(':');
    if (idx === -1) {
      res += encoder(authority, false, true);
    } else {
      // <auth>:<port>
      res += encoder(authority.substr(0, idx), false, true);
      res += authority.substr(idx);
    }
  }
  if (path) {
    // 将 /C:/fff 或 C:/fff 中的 Windows 盘符转为小写
    if (path.length >= 3 && path.charCodeAt(0) === CharCode.Slash && path.charCodeAt(2) === CharCode.Colon) {
      const code = path.charCodeAt(1);
      if (code >= CharCode.A && code <= CharCode.Z) {
        path = `/${String.fromCharCode(code + 32)}:${path.substr(3)}`; // "/c:".length === 3
      }
    } else if (path.length >= 2 && path.charCodeAt(1) === CharCode.Colon) {
      const code = path.charCodeAt(0);
      if (code >= CharCode.A && code <= CharCode.Z) {
        path = `${String.fromCharCode(code + 32)}:${path.substr(2)}`; // "/c:".length === 3
      }
    }
    // 编码路径的其余部分
    res += encoder(path, true, false);
  }
  if (query) {
    res += '?';
    res += encoder(query, false, false);
  }
  if (fragment) {
    res += '#';
    res += !skipEncoding ? encodeURIComponentFast(fragment, false, false) : fragment;
  }
  return res;
}

// --- 解码

function decodeURIComponentGraceful(str: string): string {
  try {
    return decodeURIComponent(str);
  } catch {
    if (str.length > 3) {
      return str.substr(0, 3) + decodeURIComponentGraceful(str.substr(3));
    } else {
      return str;
    }
  }
}

const _rEncodedAsHex = /(%[0-9A-Za-z][0-9A-Za-z])+/g;

function percentDecode(str: string): string {
  if (!str.match(_rEncodedAsHex)) {
    return str;
  }
  return str.replace(_rEncodedAsHex, (match) => decodeURIComponentGraceful(match));
}

/**
 * 将所有出现的 URI 替换为 UriComponents 的映射类型
 */
export type UriDto<T> = { [K in keyof T]: T[K] extends URI
  ? UriComponents
  : UriDto<T[K]> };