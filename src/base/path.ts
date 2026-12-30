// NOTE: VSCode 复制的 nodejs path 库，使其可用于通用（非 node）命名空间
// 复制自：https://github.com/nodejs/node/commits/v22.15.0/lib/path.js
// 排除：添加 primordials 的改动
// (https://github.com/nodejs/node/commit/187a862d221dec42fa9a5c4214e7034d9092792f 及其他)
// 排除：添加 glob 匹配的改动
// (https://github.com/nodejs/node/commit/57b8b8e18e5e2007114c63b71bf0baedc01936a6)

/**
 * 版权所有 Joyent, Inc. 及其他 Node 贡献者。
 *
 * 特此免费授予任何获得本软件及
 * 相关文档文件（以下简称\"软件\"）
 * 副本的人，可不受限制地处理该软件，
 * 包括但不限于使用、复制、修改、合并、
 * 发布、分发、再许可和/或销售软件副本，
 * 并允许向获授软件的人执行上述操作，
 * 但须遵守以下条件：
 *
 * 上述版权声明与本许可声明应包含在
 * 本软件的所有副本或实质部分中。
 *
 * 本软件按\"原样\"提供，不附任何明示或
 * 暗示的担保，包括但不限于适销性、
 * 特定用途适用性与不侵权保证。在任何
 * 情况下，作者或版权持有人均不对任何
 * 索赔、损害赔偿或其他责任负责，无论
 * 其源自合同、侵权或其他与软件、软件
 * 使用或其他处置有关的情形。
 */

import * as process from '@/base/process.js';

const CHAR_UPPERCASE_A = 65;/* A */
const CHAR_LOWERCASE_A = 97; /* a */
const CHAR_UPPERCASE_Z = 90; /* Z */
const CHAR_LOWERCASE_Z = 122; /* z */
const CHAR_DOT = 46; /* . */
const CHAR_FORWARD_SLASH = 47; /* / */
const CHAR_BACKWARD_SLASH = 92; /* \ */
const CHAR_COLON = 58; /* : */
const CHAR_QUESTION_MARK = 63; /* ? */

class ErrorInvalidArgType extends Error {
  code: 'ERR_INVALID_ARG_TYPE';
  constructor(name: string, expected: string, actual: unknown) {
    // determiner: 'must be' 或 'must not be'
    let determiner;
    if (typeof expected === 'string' && expected.indexOf('not ') === 0) {
      determiner = 'must not be';
      expected = expected.replace(/^not /, '');
    } else {
      determiner = 'must be';
    }

    const type = name.indexOf('.') !== -1 ? 'property' : 'argument';
    let msg = `The "${name}" ${type} ${determiner} of type ${expected}`;

    msg += `. Received type ${typeof actual}`;
    super(msg);

    this.code = 'ERR_INVALID_ARG_TYPE';
  }
}

function validateObject(pathObject: object, name: string) {
  if (pathObject === null || typeof pathObject !== 'object') {
    throw new ErrorInvalidArgType(name, 'Object', pathObject);
  }
}

function validateString(value: string, name: string) {
  if (typeof value !== 'string') {
    throw new ErrorInvalidArgType(name, 'string', value);
  }
}

const platformIsWin32 = (process.platform === 'win32');

function isPathSeparator(code: number | undefined) {
  return code === CHAR_FORWARD_SLASH || code === CHAR_BACKWARD_SLASH;
}

function isPosixPathSeparator(code: number | undefined) {
  return code === CHAR_FORWARD_SLASH;
}

function isWindowsDeviceRoot(code: number) {
  return (code >= CHAR_UPPERCASE_A && code <= CHAR_UPPERCASE_Z) ||
    (code >= CHAR_LOWERCASE_A && code <= CHAR_LOWERCASE_Z);
}

// 解析带目录名的路径中的 . 和 .. 元素
function normalizeString(path: string, allowAboveRoot: boolean, separator: string, isPathSeparator: (code?: number) => boolean) {
  let res = '';
  let lastSegmentLength = 0;
  let lastSlash = -1;
  let dots = 0;
  let code = 0;
  for (let i = 0; i <= path.length; ++i) {
    if (i < path.length) {
      code = path.charCodeAt(i);
    }
    else if (isPathSeparator(code)) {
      break;
    }
    else {
      code = CHAR_FORWARD_SLASH;
    }

    if (isPathSeparator(code)) {
      if (lastSlash === i - 1 || dots === 1) {
        // NOOP
      } else if (dots === 2) {
        if (res.length < 2 || lastSegmentLength !== 2 ||
          res.charCodeAt(res.length - 1) !== CHAR_DOT ||
          res.charCodeAt(res.length - 2) !== CHAR_DOT) {
          if (res.length > 2) {
            const lastSlashIndex = res.lastIndexOf(separator);
            if (lastSlashIndex === -1) {
              res = '';
              lastSegmentLength = 0;
            } else {
              res = res.slice(0, lastSlashIndex);
              lastSegmentLength = res.length - 1 - res.lastIndexOf(separator);
            }
            lastSlash = i;
            dots = 0;
            continue;
          } else if (res.length !== 0) {
            res = '';
            lastSegmentLength = 0;
            lastSlash = i;
            dots = 0;
            continue;
          }
        }
        if (allowAboveRoot) {
          res += res.length > 0 ? `${separator}..` : '..';
          lastSegmentLength = 2;
        }
      } else {
        if (res.length > 0) {
          res += `${separator}${path.slice(lastSlash + 1, i)}`;
        }
        else {
          res = path.slice(lastSlash + 1, i);
        }
        lastSegmentLength = i - lastSlash - 1;
      }
      lastSlash = i;
      dots = 0;
    } else if (code === CHAR_DOT && dots !== -1) {
      ++dots;
    } else {
      dots = -1;
    }
  }
  return res;
}

function formatExt(ext: string): string {
  return ext ? `${ext[0] === '.' ? '' : '.'}${ext}` : '';
}

function _format(sep: string, pathObject: ParsedPath) {
  validateObject(pathObject, 'pathObject');
  const dir = pathObject.dir || pathObject.root;
  const base = pathObject.base ||
    `${pathObject.name || ''}${formatExt(pathObject.ext)}`;
  if (!dir) {
    return base;
  }
  return dir === pathObject.root ? `${dir}${base}` : `${dir}${sep}${base}`;
}

export interface ParsedPath {
  root: string;
  dir: string;
  base: string;
  ext: string;
  name: string;
}

export interface IPath {
  normalize(path: string): string;
  isAbsolute(path: string): boolean;
  join(...paths: string[]): string;
  resolve(...pathSegments: string[]): string;
  relative(from: string, to: string): string;
  dirname(path: string): string;
  basename(path: string, suffix?: string): string;
  extname(path: string): string;
  format(pathObject: ParsedPath): string;
  parse(path: string): ParsedPath;
  toNamespacedPath(path: string): string;
  sep: '\\' | '/';
  delimiter: string;
  win32: IPath | null;
  posix: IPath | null;
}

export const win32: IPath = {
  // path.resolve([from ...], to)
  resolve(...pathSegments: string[]): string {
    let resolvedDevice = '';
    let resolvedTail = '';
    let resolvedAbsolute = false;

    for (let i = pathSegments.length - 1; i >= -1; i--) {
      let path;
      if (i >= 0) {
        path = pathSegments[i];
        validateString(path, `paths[${i}]`);

        // 跳过空条目
        if (path.length === 0) {
          continue;
        }
      } else if (resolvedDevice.length === 0) {
        path = process.cwd();
      } else {
        // Windows 有「每个盘符各自的工作目录」这一概念。
        // 如果已解析出盘符但尚未得到绝对路径，
        // 则获取该盘的 cwd，若不可用则使用进程的 cwd。
        // 此时可以确定该设备不是 UNC 路径，
        // 因为 UNC 路径始终是绝对路径。
        path = process.env[`=${resolvedDevice}`] || process.cwd();

        // 验证是否找到了 cwd，且它确实指向
        // 当前盘符。若不是，则默认使用该盘符的根目录。
        if (path === undefined ||
          (path.slice(0, 2).toLowerCase() !== resolvedDevice.toLowerCase() &&
            path.charCodeAt(2) === CHAR_BACKWARD_SLASH)) {
          path = `${resolvedDevice}\\`;
        }
      }

      const len = path.length;
      let rootEnd = 0;
      let device = '';
      let isAbsolute = false;
      const code = path.charCodeAt(0);

      // 尝试匹配根路径
      if (len === 1) {
        if (isPathSeparator(code)) {
          // `path` 仅包含一个路径分隔符
          rootEnd = 1;
          isAbsolute = true;
        }
      } else if (isPathSeparator(code)) {
        // 可能是 UNC 根路径

        // 如果以分隔符开头，就知道至少存在某种
        // 绝对路径（UNC 或其他形式）
        isAbsolute = true;

        if (isPathSeparator(path.charCodeAt(1))) {
          // 匹配到开头的双路径分隔符
          let j = 2;
          let last = j;
          // 匹配一个或多个非路径分隔符
          while (j < len && !isPathSeparator(path.charCodeAt(j))) {
            j++;
          }
          if (j < len && j !== last) {
            const firstPart = path.slice(last, j);
            // 匹配成功！
            last = j;
            // 匹配一个或多个路径分隔符
            while (j < len && isPathSeparator(path.charCodeAt(j))) {
              j++;
            }
            if (j < len && j !== last) {
              // 匹配成功！
              last = j;
              // 匹配一个或多个非路径分隔符
              while (j < len && !isPathSeparator(path.charCodeAt(j))) {
                j++;
              }
              if (j === len || j !== last) {
                // 匹配到了 UNC 根路径
                device = `\\\\${firstPart}\\${path.slice(last, j)}`;
                rootEnd = j;
              }
            }
          }
        } else {
          rootEnd = 1;
        }
      } else if (isWindowsDeviceRoot(code) &&
        path.charCodeAt(1) === CHAR_COLON) {
        // 可能是设备根路径
        device = path.slice(0, 2);
        rootEnd = 2;
        if (len > 2 && isPathSeparator(path.charCodeAt(2))) {
          // 将盘符后的分隔符视为绝对路径的
          // 标志
          isAbsolute = true;
          rootEnd = 3;
        }
      }

      if (device.length > 0) {
        if (resolvedDevice.length > 0) {
          if (device.toLowerCase() !== resolvedDevice.toLowerCase()) {
            // 该路径指向其他设备，因此不适用
            continue;
          }
        } else {
          resolvedDevice = device;
        }
      }

      if (resolvedAbsolute) {
        if (resolvedDevice.length > 0) {
          break;
        }
      } else {
        resolvedTail = `${path.slice(rootEnd)}\\${resolvedTail}`;
        resolvedAbsolute = isAbsolute;
        if (isAbsolute && resolvedDevice.length > 0) {
          break;
        }
      }
    }

    // 此时路径应已解析为完整的绝对路径，
    // 但为安全起见仍处理相对路径（当 process.cwd()
    // 失败时可能出现）

    // 规范化尾部路径
    resolvedTail = normalizeString(resolvedTail, !resolvedAbsolute, '\\',
      isPathSeparator);

    return resolvedAbsolute ?
      `${resolvedDevice}\\${resolvedTail}` :
      `${resolvedDevice}${resolvedTail}` || '.';
  },

  normalize(path: string): string {
    validateString(path, 'path');
    const len = path.length;
    if (len === 0) {
      return '.';
    }
    let rootEnd = 0;
    let device;
    let isAbsolute = false;
    const code = path.charCodeAt(0);

    // 尝试匹配根路径
    if (len === 1) {
      // `path` 仅包含单个字符，提前返回以避免
      // 不必要的处理
      return isPosixPathSeparator(code) ? '\\' : path;
    }
    if (isPathSeparator(code)) {
      // 可能是 UNC 根路径

      // 如果以分隔符开头，就知道至少存在某种
      // 绝对路径（UNC 或其他形式）
      isAbsolute = true;

      if (isPathSeparator(path.charCodeAt(1))) {
        // 匹配到开头的双路径分隔符
        let j = 2;
        let last = j;
        // 匹配一个或多个非路径分隔符
        while (j < len && !isPathSeparator(path.charCodeAt(j))) {
          j++;
        }
        if (j < len && j !== last) {
          const firstPart = path.slice(last, j);
          // 匹配成功！
          last = j;
          // 匹配一个或多个路径分隔符
          while (j < len && isPathSeparator(path.charCodeAt(j))) {
            j++;
          }
          if (j < len && j !== last) {
            // 匹配成功！
            last = j;
            // 匹配一个或多个非路径分隔符
            while (j < len && !isPathSeparator(path.charCodeAt(j))) {
              j++;
            }
            if (j === len) {
              // 仅匹配到了 UNC 根路径
              // 没有剩余内容需要处理，直接返回
              // 规范化后的 UNC 根路径
              return `\\\\${firstPart}\\${path.slice(last)}\\`;
            }
            if (j !== last) {
              // 匹配到了 UNC 根路径且其后仍有剩余内容
              device = `\\\\${firstPart}\\${path.slice(last, j)}`;
              rootEnd = j;
            }
          }
        }
      } else {
        rootEnd = 1;
      }
    } else if (isWindowsDeviceRoot(code) && path.charCodeAt(1) === CHAR_COLON) {
      // 可能是设备根路径
      device = path.slice(0, 2);
      rootEnd = 2;
      if (len > 2 && isPathSeparator(path.charCodeAt(2))) {
        // 将盘符后的分隔符视为绝对路径的
        // 标志
        isAbsolute = true;
        rootEnd = 3;
      }
    }

    let tail = rootEnd < len ?
      normalizeString(path.slice(rootEnd), !isAbsolute, '\\', isPathSeparator) :
      '';
    if (tail.length === 0 && !isAbsolute) {
      tail = '.';
    }
    if (tail.length > 0 && isPathSeparator(path.charCodeAt(len - 1))) {
      tail += '\\';
    }
    if (!isAbsolute && device === undefined && path.includes(':')) {
      // 如果原始路径不是绝对路径，且未能将其
      // 解析为相对于某个特定设备的路径，则需确保
      // `tail` 不会变成 Windows 可能解释为绝对路径的
      // 内容。参见 CVE-2024-36139。
      if (tail.length >= 2 &&
        isWindowsDeviceRoot(tail.charCodeAt(0)) &&
        tail.charCodeAt(1) === CHAR_COLON) {
        return `.\\${tail}`;
      }
      let index = path.indexOf(':');
      do {
        if (index === len - 1 || isPathSeparator(path.charCodeAt(index + 1))) {
          return `.\\${tail}`;
        }
      } while ((index = path.indexOf(':', index + 1)) !== -1);
    }
    if (device === undefined) {
      return isAbsolute ? `\\${tail}` : tail;
    }
    return isAbsolute ? `${device}\\${tail}` : `${device}${tail}`;
  },

  isAbsolute(path: string): boolean {
    validateString(path, 'path');
    const len = path.length;
    if (len === 0) {
      return false;
    }

    const code = path.charCodeAt(0);
    return isPathSeparator(code) ||
      // 可能是设备根路径
      (len > 2 &&
        isWindowsDeviceRoot(code) &&
        path.charCodeAt(1) === CHAR_COLON &&
        isPathSeparator(path.charCodeAt(2)));
  },

  join(...paths: string[]): string {
    if (paths.length === 0) {
      return '.';
    }

    let joined;
    let firstPart: string | undefined;
    for (let i = 0; i < paths.length; ++i) {
      const arg = paths[i];
      validateString(arg, 'path');
      if (arg.length > 0) {
        if (joined === undefined) {
          joined = firstPart = arg;
        }
        else {
          joined += `\\${arg}`;
        }
      }
    }

    if (joined === undefined) {
      return '.';
    }

    // 确保拼接后的路径不以两个斜杠开头，否则
    // normalize() 会将其误认为 UNC 路径。
    //
    // 当很明显用户确实想指向 UNC 路径时，会跳过此步骤。
    // 假定这种情况为：第一个非空字符串参数恰好以两个
    // 斜杠开头，且其后至少还有一个非斜杠字符。
    //
    //
    // 注意，normalize() 要将路径视为 UNC 路径需要至少
    // 2 个组成部分，因此这里不做该判断。
    // 这意味着用户可以用 join 从服务器名和共享名
    // 构造 UNC 路径；例如：
    //   path.join('//server', 'share') -> '\\\\server\\share\\')
    let needsReplace = true;
    let slashCount = 0;
    if (typeof firstPart === 'string' && isPathSeparator(firstPart.charCodeAt(0))) {
      ++slashCount;
      const firstLen = firstPart.length;
      if (firstLen > 1 && isPathSeparator(firstPart.charCodeAt(1))) {
        ++slashCount;
        if (firstLen > 2) {
          if (isPathSeparator(firstPart.charCodeAt(2))) {
            ++slashCount;
          } else {
            // 第一部分匹配到了 UNC 路径
            needsReplace = false;
          }
        }
      }
    }
    if (needsReplace) {
      // 查找是否还有其他需要替换的连续斜杠
      while (slashCount < joined.length &&
        isPathSeparator(joined.charCodeAt(slashCount))) {
        slashCount++;
      }

      // 必要时替换这些斜杠
      if (slashCount >= 2) {
        joined = `\\${joined.slice(slashCount)}`;
      }
    }

    return win32.normalize(joined);
  },


  // 计算从 `from` 到 `to` 的相对路径，例如：
  //  from = 'C:\\orandea\\test\\aaa'
  //  to = 'C:\\orandea\\impl\\bbb'
  // 该函数的输出应为：'..\\..\\impl\\bbb'
  relative(from: string, to: string): string {
    validateString(from, 'from');
    validateString(to, 'to');

    if (from === to) {
      return '';
    }

    const fromOrig = win32.resolve(from);
    const toOrig = win32.resolve(to);

    if (fromOrig === toOrig) {
      return '';
    }

    from = fromOrig.toLowerCase();
    to = toOrig.toLowerCase();

    if (from === to) {
      return '';
    }

    if (fromOrig.length !== from.length || toOrig.length !== to.length) {
      const fromSplit = fromOrig.split('\\');
      const toSplit = toOrig.split('\\');
      if (fromSplit[fromSplit.length - 1] === '') {
        fromSplit.pop();
      }
      if (toSplit[toSplit.length - 1] === '') {
        toSplit.pop();
      }

      const fromLen = fromSplit.length;
      const toLen = toSplit.length;
      const length = fromLen < toLen ? fromLen : toLen;

      let i;
      for (i = 0; i < length; i++) {
        if (fromSplit[i].toLowerCase() !== toSplit[i].toLowerCase()) {
          break;
        }
      }

      if (i === 0) {
        return toOrig;
      } else if (i === length) {
        if (toLen > length) {
          return toSplit.slice(i).join('\\');
        }
        if (fromLen > length) {
          return '..\\'.repeat(fromLen - 1 - i) + '..';
        }
        return '';
      }

      return '..\\'.repeat(fromLen - i) + toSplit.slice(i).join('\\');
    }

    // 去除开头的所有反斜杠
    let fromStart = 0;
    while (fromStart < from.length &&
      from.charCodeAt(fromStart) === CHAR_BACKWARD_SLASH) {
      fromStart++;
    }
    // 去除末尾的反斜杠（仅适用于 UNC 路径）
    let fromEnd = from.length;
    while (fromEnd - 1 > fromStart &&
      from.charCodeAt(fromEnd - 1) === CHAR_BACKWARD_SLASH) {
      fromEnd--;
    }
    const fromLen = fromEnd - fromStart;

    // 去除开头的所有反斜杠
    let toStart = 0;
    while (toStart < to.length &&
      to.charCodeAt(toStart) === CHAR_BACKWARD_SLASH) {
      toStart++;
    }
    // 去除末尾的反斜杠（仅适用于 UNC 路径）
    let toEnd = to.length;
    while (toEnd - 1 > toStart &&
      to.charCodeAt(toEnd - 1) === CHAR_BACKWARD_SLASH) {
      toEnd--;
    }
    const toLen = toEnd - toStart;

    // 比较路径以找出从根目录开始的最长公共路径
    const length = fromLen < toLen ? fromLen : toLen;
    let lastCommonSep = -1;
    let i = 0;
    for (; i < length; i++) {
      const fromCode = from.charCodeAt(fromStart + i);
      if (fromCode !== to.charCodeAt(toStart + i)) {
        break;
      } else if (fromCode === CHAR_BACKWARD_SLASH) {
        lastCommonSep = i;
      }
    }

    // 在遇到第一个公共路径分隔符之前就发现了不匹配，
    // 因此返回原始的 `to`。
    if (i !== length) {
      if (lastCommonSep === -1) {
        return toOrig;
      }
    } else {
      if (toLen > length) {
        if (to.charCodeAt(toStart + i) === CHAR_BACKWARD_SLASH) {
          // 当 `from` 恰好是 `to` 的基础路径时会走到这里。
          // 例如：from='C:\\foo\\bar'; to='C:\\foo\\bar\\baz'
          return toOrig.slice(toStart + i + 1);
        }
        if (i === 2) {
          // 当 `from` 是设备根路径时会走到这里。
          // 例如：from='C:\\'; to='C:\\foo'
          return toOrig.slice(toStart + i);
        }
      }
      if (fromLen > length) {
        if (from.charCodeAt(fromStart + i) === CHAR_BACKWARD_SLASH) {
          // 当 `to` 恰好是 `from` 的基础路径时会走到这里。
          // 例如：from='C:\\foo\\bar'; to='C:\\foo'
          lastCommonSep = i;
        } else if (i === 2) {
          // 当 `to` 是设备根路径时会走到这里。
          // 例如：from='C:\\foo\\bar'; to='C:\\'
          lastCommonSep = 3;
        }
      }
      if (lastCommonSep === -1) {
        lastCommonSep = 0;
      }
    }

    let out = '';
    // 根据 `to` 与 `from` 的路径差异生成
    // 相对路径
    for (i = fromStart + lastCommonSep + 1; i <= fromEnd; ++i) {
      if (i === fromEnd || from.charCodeAt(i) === CHAR_BACKWARD_SLASH) {
        out += out.length === 0 ? '..' : '\\..';
      }
    }

    toStart += lastCommonSep;

    // 最后，追加目标路径（`to`）中位于
    // 公共路径部分之后的剩余部分
    if (out.length > 0) {
      return `${out}${toOrig.slice(toStart, toEnd)}`;
    }

    if (toOrig.charCodeAt(toStart) === CHAR_BACKWARD_SLASH) {
      ++toStart;
    }

    return toOrig.slice(toStart, toEnd);
  },

  toNamespacedPath(path: string): string {
    // 注意：这*多半*会在某处抛出异常。
    if (typeof path !== 'string' || path.length === 0) {
      return path;
    }

    const resolvedPath = win32.resolve(path);

    if (resolvedPath.length <= 2) {
      return path;
    }

    if (resolvedPath.charCodeAt(0) === CHAR_BACKWARD_SLASH) {
      // 可能是 UNC 根路径
      if (resolvedPath.charCodeAt(1) === CHAR_BACKWARD_SLASH) {
        const code = resolvedPath.charCodeAt(2);
        if (code !== CHAR_QUESTION_MARK && code !== CHAR_DOT) {
          // 匹配到非长路径形式的 UNC 根，将路径转换为长 UNC 路径
          return `\\\\?\\UNC\\${resolvedPath.slice(2)}`;
        }
      }
    } else if (isWindowsDeviceRoot(resolvedPath.charCodeAt(0)) &&
      resolvedPath.charCodeAt(1) === CHAR_COLON &&
      resolvedPath.charCodeAt(2) === CHAR_BACKWARD_SLASH) {
      // 匹配到设备根，将路径转换为长 UNC 路径
      return `\\\\?\\${resolvedPath}`;
    }

    return resolvedPath;
  },

  dirname(path: string): string {
    validateString(path, 'path');
    const len = path.length;
    if (len === 0) {
      return '.';
    }
    let rootEnd = -1;
    let offset = 0;
    const code = path.charCodeAt(0);

    if (len === 1) {
      // `path` 仅包含一个路径分隔符，提前返回以避免
      // 不必要的处理或产生点号。
      return isPathSeparator(code) ? path : '.';
    }

    // 尝试匹配根路径
    if (isPathSeparator(code)) {
      // 可能是 UNC 根路径

      rootEnd = offset = 1;

      if (isPathSeparator(path.charCodeAt(1))) {
        // 匹配到开头的双路径分隔符
        let j = 2;
        let last = j;
        // 匹配一个或多个非路径分隔符
        while (j < len && !isPathSeparator(path.charCodeAt(j))) {
          j++;
        }
        if (j < len && j !== last) {
          // 匹配成功！
          last = j;
          // 匹配一个或多个路径分隔符
          while (j < len && isPathSeparator(path.charCodeAt(j))) {
            j++;
          }
          if (j < len && j !== last) {
            // 匹配成功！
            last = j;
            // 匹配一个或多个非路径分隔符
            while (j < len && !isPathSeparator(path.charCodeAt(j))) {
              j++;
            }
            if (j === len) {
              // 仅匹配到了 UNC 根路径
              return path;
            }
            if (j !== last) {
              // 匹配到了 UNC 根路径且其后仍有剩余内容

              // 偏移量加 1，以包含 UNC 根之后的分隔符，
              // 将其视为叠加在 (UNC) 根之上的「普通根」
              rootEnd = offset = j + 1;
            }
          }
        }
      }
      // 可能是设备根路径
    } else if (isWindowsDeviceRoot(code) && path.charCodeAt(1) === CHAR_COLON) {
      rootEnd = len > 2 && isPathSeparator(path.charCodeAt(2)) ? 3 : 2;
      offset = rootEnd;
    }

    let end = -1;
    let matchedSlash = true;
    for (let i = len - 1; i >= offset; --i) {
      if (isPathSeparator(path.charCodeAt(i))) {
        if (!matchedSlash) {
          end = i;
          break;
        }
      } else {
        // 遇到了第一个非路径分隔符
        matchedSlash = false;
      }
    }

    if (end === -1) {
      if (rootEnd === -1) {
        return '.';
      }

      end = rootEnd;
    }
    return path.slice(0, end);
  },

  basename(path: string, suffix?: string): string {
    if (suffix !== undefined) {
      validateString(suffix, 'suffix');
    }
    validateString(path, 'path');
    let start = 0;
    let end = -1;
    let matchedSlash = true;
    let i;

    // 检查盘符前缀，以免将随后的路径分隔符
    // 误认为位于路径末尾、可忽略的
    // 额外分隔符
    if (path.length >= 2 &&
      isWindowsDeviceRoot(path.charCodeAt(0)) &&
      path.charCodeAt(1) === CHAR_COLON) {
      start = 2;
    }

    if (suffix !== undefined && suffix.length > 0 && suffix.length <= path.length) {
      if (suffix === path) {
        return '';
      }
      let extIdx = suffix.length - 1;
      let firstNonSlashEnd = -1;
      for (i = path.length - 1; i >= start; --i) {
        const code = path.charCodeAt(i);
        if (isPathSeparator(code)) {
          // 如果遇到不属于字符串末尾那组连续路径
          // 分隔符的路径分隔符，则立即停止
          if (!matchedSlash) {
            start = i + 1;
            break;
          }
        } else {
          if (firstNonSlashEnd === -1) {
            // 遇到了第一个非路径分隔符，记下该索引，
            // 以便扩展名最终不匹配时使用
            matchedSlash = false;
            firstNonSlashEnd = i + 1;
          }
          if (extIdx >= 0) {
            // 尝试匹配指定的扩展名
            if (code === suffix.charCodeAt(extIdx)) {
              if (--extIdx === -1) {
                // 扩展名匹配成功，将此位置标记为路径
                // 组成部分的结束位置
                end = i;
              }
            } else {
              // 扩展名不匹配，因此结果为整个路径
              // 组成部分
              extIdx = -1;
              end = firstNonSlashEnd;
            }
          }
        }
      }

      if (start === end) {
        end = firstNonSlashEnd;
      } else if (end === -1) {
        end = path.length;
      }
      return path.slice(start, end);
    }
    for (i = path.length - 1; i >= start; --i) {
      if (isPathSeparator(path.charCodeAt(i))) {
        // 如果遇到不属于字符串末尾那组连续路径
        // 分隔符的路径分隔符，则立即停止
        if (!matchedSlash) {
          start = i + 1;
          break;
        }
      } else if (end === -1) {
        // 遇到了第一个非路径分隔符，将其标记为
        // 路径组成部分的结束位置
        matchedSlash = false;
        end = i + 1;
      }
    }

    if (end === -1) {
      return '';
    }
    return path.slice(start, end);
  },

  extname(path: string): string {
    validateString(path, 'path');
    let start = 0;
    let startDot = -1;
    let startPart = 0;
    let end = -1;
    let matchedSlash = true;
    // 记录第一个点号之前以及所遇到的路径分隔符之后
    // 出现的字符状态（如有）
    let preDotState = 0;

    // 检查盘符前缀，以免将随后的路径分隔符
    // 误认为位于路径末尾、可忽略的
    // 额外分隔符

    if (path.length >= 2 &&
      path.charCodeAt(1) === CHAR_COLON &&
      isWindowsDeviceRoot(path.charCodeAt(0))) {
      start = startPart = 2;
    }

    for (let i = path.length - 1; i >= start; --i) {
      const code = path.charCodeAt(i);
      if (isPathSeparator(code)) {
        // 如果遇到不属于字符串末尾那组连续路径
        // 分隔符的路径分隔符，则立即停止
        if (!matchedSlash) {
          startPart = i + 1;
          break;
        }
        continue;
      }
      if (end === -1) {
        // 遇到了第一个非路径分隔符，将其标记为
        // 扩展名的结束位置
        matchedSlash = false;
        end = i + 1;
      }
      if (code === CHAR_DOT) {
        // 如果是第一个点号，则将其标记为扩展名的起始位置
        if (startDot === -1) {
          startDot = i;
        }
        else if (preDotState !== 1) {
          preDotState = 1;
        }
      } else if (startDot !== -1) {
        // 在点号之前遇到了既非点号也非路径分隔符的字符，
        // 因此很可能得到非空的扩展名
        preDotState = -1;
      }
    }

    if (startDot === -1 ||
      end === -1 ||
      // 点号紧前方是一个非点号字符
      preDotState === 0 ||
      // 最右侧裁剪后的路径部分恰好是 '..'
      (preDotState === 1 &&
        startDot === end - 1 &&
        startDot === startPart + 1)) {
      return '';
    }
    return path.slice(startDot, end);
  },

  format: _format.bind(null, '\\'),

  parse(path) {
    validateString(path, 'path');

    const ret = { root: '', dir: '', base: '', ext: '', name: '' };
    if (path.length === 0) {
      return ret;
    }

    const len = path.length;
    let rootEnd = 0;
    let code = path.charCodeAt(0);

    if (len === 1) {
      if (isPathSeparator(code)) {
        // `path` 仅包含一个路径分隔符，提前返回以避免
        // 不必要的处理
        ret.root = ret.dir = path;
        return ret;
      }
      ret.base = ret.name = path;
      return ret;
    }
    // 尝试匹配根路径
    if (isPathSeparator(code)) {
      // 可能是 UNC 根路径

      rootEnd = 1;
      if (isPathSeparator(path.charCodeAt(1))) {
        // 匹配到开头的双路径分隔符
        let j = 2;
        let last = j;
        // 匹配一个或多个非路径分隔符
        while (j < len && !isPathSeparator(path.charCodeAt(j))) {
          j++;
        }
        if (j < len && j !== last) {
          // 匹配成功！
          last = j;
          // 匹配一个或多个路径分隔符
          while (j < len && isPathSeparator(path.charCodeAt(j))) {
            j++;
          }
          if (j < len && j !== last) {
            // 匹配成功！
            last = j;
            // 匹配一个或多个非路径分隔符
            while (j < len && !isPathSeparator(path.charCodeAt(j))) {
              j++;
            }
            if (j === len) {
              // 仅匹配到了 UNC 根路径
              rootEnd = j;
            } else if (j !== last) {
              // 匹配到了 UNC 根路径且其后仍有剩余内容
              rootEnd = j + 1;
            }
          }
        }
      }
    } else if (isWindowsDeviceRoot(code) && path.charCodeAt(1) === CHAR_COLON) {
      // 可能是设备根路径
      if (len <= 2) {
        // `path` 仅包含盘符根目录，提前返回以避免
        // 不必要的处理
        ret.root = ret.dir = path;
        return ret;
      }
      rootEnd = 2;
      if (isPathSeparator(path.charCodeAt(2))) {
        if (len === 3) {
          // `path` 仅包含盘符根目录，提前返回以避免
          // 不必要的处理
          ret.root = ret.dir = path;
          return ret;
        }
        rootEnd = 3;
      }
    }
    if (rootEnd > 0) {
      ret.root = path.slice(0, rootEnd);
    }

    let startDot = -1;
    let startPart = rootEnd;
    let end = -1;
    let matchedSlash = true;
    let i = path.length - 1;

    // 记录第一个点号之前以及所遇到的路径分隔符之后
    // 出现的字符状态（如有）
    let preDotState = 0;

    // 获取非目录部分的信息
    for (; i >= rootEnd; --i) {
      code = path.charCodeAt(i);
      if (isPathSeparator(code)) {
        // 如果遇到不属于字符串末尾那组连续路径
        // 分隔符的路径分隔符，则立即停止
        if (!matchedSlash) {
          startPart = i + 1;
          break;
        }
        continue;
      }
      if (end === -1) {
        // 遇到了第一个非路径分隔符，将其标记为
        // 扩展名的结束位置
        matchedSlash = false;
        end = i + 1;
      }
      if (code === CHAR_DOT) {
        // 如果是第一个点号，则将其标记为扩展名的起始位置
        if (startDot === -1) {
          startDot = i;
        } else if (preDotState !== 1) {
          preDotState = 1;
        }
      } else if (startDot !== -1) {
        // 在点号之前遇到了既非点号也非路径分隔符的字符，
        // 因此很可能得到非空的扩展名
        preDotState = -1;
      }
    }

    if (end !== -1) {
      if (startDot === -1 ||
        // 点号紧前方是一个非点号字符
        preDotState === 0 ||
        // 最右侧裁剪后的路径部分恰好是 '..'
        (preDotState === 1 &&
          startDot === end - 1 &&
          startDot === startPart + 1)) {
        ret.base = ret.name = path.slice(startPart, end);
      } else {
        ret.name = path.slice(startPart, startDot);
        ret.base = path.slice(startPart, end);
        ret.ext = path.slice(startDot, end);
      }
    }

    // 如果目录就是根，则将整个根作为 `dir`（含末尾斜杠，
    // 如有：`C:\abc` -> `C:\`）。否则去掉末尾斜杠
    // （`C:\abc\def` -> `C:\abc`）。
    if (startPart > 0 && startPart !== rootEnd) {
      ret.dir = path.slice(0, startPart - 1);
    } else {
      ret.dir = ret.root;
    }

    return ret;
  },

  sep: '\\',
  delimiter: ';',
  win32: null,
  posix: null
};

const posixCwd = (() => {
  if (platformIsWin32) {
    // 将 Windows 的反斜杠路径分隔符转换为 POSIX 正斜杠，
    // 并截去任何盘符标识
    const regexp = /\\/g;
    return () => {
      const cwd = process.cwd().replace(regexp, '/');
      return cwd.slice(cwd.indexOf('/'));
    };
  }

  // 当前已是 POSIX 系统，无需任何转换
  return () => process.cwd();
})();

export const posix: IPath = {
  // path.resolve([from ...], to)
  resolve(...pathSegments: string[]): string {
    let resolvedPath = '';
    let resolvedAbsolute = false;

    for (let i = pathSegments.length - 1; i >= 0 && !resolvedAbsolute; i--) {
      const path = pathSegments[i];
      validateString(path, `paths[${i}]`);

      // 跳过空条目
      if (path.length === 0) {
        continue;
      }

      resolvedPath = `${path}/${resolvedPath}`;
      resolvedAbsolute = path.charCodeAt(0) === CHAR_FORWARD_SLASH;
    }

    if (!resolvedAbsolute) {
      const cwd = posixCwd();
      resolvedPath = `${cwd}/${resolvedPath}`;
      resolvedAbsolute =
        cwd.charCodeAt(0) === CHAR_FORWARD_SLASH;
    }

    // 此时路径应已解析为完整的绝对路径，但为安全起见
    // 仍处理相对路径（process.cwd() 失败时可能出现）

    // 规范化路径
    resolvedPath = normalizeString(resolvedPath, !resolvedAbsolute, '/',
      isPosixPathSeparator);

    if (resolvedAbsolute) {
      return `/${resolvedPath}`;
    }
    return resolvedPath.length > 0 ? resolvedPath : '.';
  },

  normalize(path: string): string {
    validateString(path, 'path');

    if (path.length === 0) {
      return '.';
    }

    const isAbsolute = path.charCodeAt(0) === CHAR_FORWARD_SLASH;
    const trailingSeparator =
      path.charCodeAt(path.length - 1) === CHAR_FORWARD_SLASH;

    // 规范化路径
    path = normalizeString(path, !isAbsolute, '/', isPosixPathSeparator);

    if (path.length === 0) {
      if (isAbsolute) {
        return '/';
      }
      return trailingSeparator ? './' : '.';
    }
    if (trailingSeparator) {
      path += '/';
    }

    return isAbsolute ? `/${path}` : path;
  },

  isAbsolute(path: string): boolean {
    validateString(path, 'path');
    return path.length > 0 && path.charCodeAt(0) === CHAR_FORWARD_SLASH;
  },

  join(...paths: string[]): string {
    if (paths.length === 0) {
      return '.';
    }

    const path = [];
    for (let i = 0; i < paths.length; ++i) {
      const arg = paths[i];
      validateString(arg, 'path');
      if (arg.length > 0) {
        path.push(arg);
      }
    }

    if (path.length === 0) {
      return '.';
    }

    return posix.normalize(path.join('/'));
  },

  relative(from: string, to: string): string {
    validateString(from, 'from');
    validateString(to, 'to');

    if (from === to) {
      return '';
    }

    // 去除开头的正斜杠。
    from = posix.resolve(from);
    to = posix.resolve(to);

    if (from === to) {
      return '';
    }

    const fromStart = 1;
    const fromEnd = from.length;
    const fromLen = fromEnd - fromStart;
    const toStart = 1;
    const toLen = to.length - toStart;

    // 比较路径以找出从根目录开始的最长公共路径
    const length = (fromLen < toLen ? fromLen : toLen);
    let lastCommonSep = -1;
    let i = 0;
    for (; i < length; i++) {
      const fromCode = from.charCodeAt(fromStart + i);
      if (fromCode !== to.charCodeAt(toStart + i)) {
        break;
      } else if (fromCode === CHAR_FORWARD_SLASH) {
        lastCommonSep = i;
      }
    }
    if (i === length) {
      if (toLen > length) {
        if (to.charCodeAt(toStart + i) === CHAR_FORWARD_SLASH) {
          // 当 `from` 恰好是 `to` 的基础路径时会走到这里。
          // 例如：from='/foo/bar'; to='/foo/bar/baz'
          return to.slice(toStart + i + 1);
        }
        if (i === 0) {
          // 当 `from` 是根目录时会走到这里。
          // 例如：from='/'; to='/foo'
          return to.slice(toStart + i);
        }
      } else if (fromLen > length) {
        if (from.charCodeAt(fromStart + i) === CHAR_FORWARD_SLASH) {
          // 当 `to` 恰好是 `from` 的基础路径时会走到这里。
          // 例如：from='/foo/bar/baz'; to='/foo/bar'
          lastCommonSep = i;
        } else if (i === 0) {
          // 当 `to` 是根目录时会走到这里。
          // 例如：from='/foo/bar'; to='/'
          lastCommonSep = 0;
        }
      }
    }

    let out = '';
    // 根据 `to` 与 `from` 的路径差异生成
    // 相对路径。
    for (i = fromStart + lastCommonSep + 1; i <= fromEnd; ++i) {
      if (i === fromEnd || from.charCodeAt(i) === CHAR_FORWARD_SLASH) {
        out += out.length === 0 ? '..' : '/..';
      }
    }

    // 最后，追加目标路径（`to`）中位于
    // 公共路径部分之后的剩余部分。
    return `${out}${to.slice(toStart + lastCommonSep)}`;
  },

  toNamespacedPath(path: string): string {
    // 在 posix 系统上为空操作
    return path;
  },

  dirname(path: string): string {
    validateString(path, 'path');
    if (path.length === 0) {
      return '.';
    }
    const hasRoot = path.charCodeAt(0) === CHAR_FORWARD_SLASH;
    let end = -1;
    let matchedSlash = true;
    for (let i = path.length - 1; i >= 1; --i) {
      if (path.charCodeAt(i) === CHAR_FORWARD_SLASH) {
        if (!matchedSlash) {
          end = i;
          break;
        }
      } else {
        // 遇到了第一个非路径分隔符
        matchedSlash = false;
      }
    }

    if (end === -1) {
      return hasRoot ? '/' : '.';
    }
    if (hasRoot && end === 1) {
      return '//';
    }
    return path.slice(0, end);
  },

  basename(path: string, suffix?: string): string {
    if (suffix !== undefined) {
      validateString(suffix, 'suffix');
    }
    validateString(path, 'path');

    let start = 0;
    let end = -1;
    let matchedSlash = true;
    let i;

    if (suffix !== undefined && suffix.length > 0 && suffix.length <= path.length) {
      if (suffix === path) {
        return '';
      }
      let extIdx = suffix.length - 1;
      let firstNonSlashEnd = -1;
      for (i = path.length - 1; i >= 0; --i) {
        const code = path.charCodeAt(i);
        if (code === CHAR_FORWARD_SLASH) {
          // 如果遇到不属于字符串末尾那组连续路径
          // 分隔符的路径分隔符，则立即停止
          if (!matchedSlash) {
            start = i + 1;
            break;
          }
        } else {
          if (firstNonSlashEnd === -1) {
            // 遇到了第一个非路径分隔符，记下该索引，
            // 以便扩展名最终不匹配时使用
            matchedSlash = false;
            firstNonSlashEnd = i + 1;
          }
          if (extIdx >= 0) {
            // 尝试匹配指定的扩展名
            if (code === suffix.charCodeAt(extIdx)) {
              if (--extIdx === -1) {
                // 扩展名匹配成功，将此位置标记为路径
                // 组成部分的结束位置
                end = i;
              }
            } else {
              // 扩展名不匹配，因此结果为整个路径
              // 组成部分
              extIdx = -1;
              end = firstNonSlashEnd;
            }
          }
        }
      }

      if (start === end) {
        end = firstNonSlashEnd;
      } else if (end === -1) {
        end = path.length;
      }
      return path.slice(start, end);
    }
    for (i = path.length - 1; i >= 0; --i) {
      if (path.charCodeAt(i) === CHAR_FORWARD_SLASH) {
        // 如果遇到不属于字符串末尾那组连续路径
        // 分隔符的路径分隔符，则立即停止
        if (!matchedSlash) {
          start = i + 1;
          break;
        }
      } else if (end === -1) {
        // 遇到了第一个非路径分隔符，将其标记为
        // 路径组成部分的结束位置
        matchedSlash = false;
        end = i + 1;
      }
    }

    if (end === -1) {
      return '';
    }
    return path.slice(start, end);
  },

  extname(path: string): string {
    validateString(path, 'path');
    let startDot = -1;
    let startPart = 0;
    let end = -1;
    let matchedSlash = true;
    // 记录第一个点号之前以及所遇到的路径分隔符之后
    // 出现的字符状态（如有）
    let preDotState = 0;
    for (let i = path.length - 1; i >= 0; --i) {
      const char = path[i];
      if (char === '/') {
        // 如果遇到不属于字符串末尾那组连续路径
        // 分隔符的路径分隔符，则立即停止
        if (!matchedSlash) {
          startPart = i + 1;
          break;
        }
        continue;
      }
      if (end === -1) {
        // 遇到了第一个非路径分隔符，将其标记为
        // 扩展名的结束位置
        matchedSlash = false;
        end = i + 1;
      }
      if (char === '.') {
        // 如果是第一个点号，则将其标记为扩展名的起始位置
        if (startDot === -1) {
          startDot = i;
        }
        else if (preDotState !== 1) {
          preDotState = 1;
        }
      } else if (startDot !== -1) {
        // 在点号之前遇到了既非点号也非路径分隔符的字符，
        // 因此很可能得到非空的扩展名
        preDotState = -1;
      }
    }

    if (startDot === -1 ||
      end === -1 ||
      // 点号紧前方是一个非点号字符
      preDotState === 0 ||
      // 最右侧裁剪后的路径部分恰好是 '..'
      (preDotState === 1 &&
        startDot === end - 1 &&
        startDot === startPart + 1)) {
      return '';
    }
    return path.slice(startDot, end);
  },

  format: _format.bind(null, '/'),

  parse(path: string): ParsedPath {
    validateString(path, 'path');

    const ret = { root: '', dir: '', base: '', ext: '', name: '' };
    if (path.length === 0) {
      return ret;
    }
    const isAbsolute = path.charCodeAt(0) === CHAR_FORWARD_SLASH;
    let start;
    if (isAbsolute) {
      ret.root = '/';
      start = 1;
    } else {
      start = 0;
    }
    let startDot = -1;
    let startPart = 0;
    let end = -1;
    let matchedSlash = true;
    let i = path.length - 1;

    // 记录第一个点号之前以及所遇到的路径分隔符之后
    // 出现的字符状态（如有）
    let preDotState = 0;

    // 获取非目录部分的信息
    for (; i >= start; --i) {
      const code = path.charCodeAt(i);
      if (code === CHAR_FORWARD_SLASH) {
        // 如果遇到不属于字符串末尾那组连续路径
        // 分隔符的路径分隔符，则立即停止
        if (!matchedSlash) {
          startPart = i + 1;
          break;
        }
        continue;
      }
      if (end === -1) {
        // 遇到了第一个非路径分隔符，将其标记为
        // 扩展名的结束位置
        matchedSlash = false;
        end = i + 1;
      }
      if (code === CHAR_DOT) {
        // 如果是第一个点号，则将其标记为扩展名的起始位置
        if (startDot === -1) {
          startDot = i;
        } else if (preDotState !== 1) {
          preDotState = 1;
        }
      } else if (startDot !== -1) {
        // 在点号之前遇到了既非点号也非路径分隔符的字符，
        // 因此很可能得到非空的扩展名
        preDotState = -1;
      }
    }

    if (end !== -1) {
      const start = startPart === 0 && isAbsolute ? 1 : startPart;
      if (startDot === -1 ||
        // 点号紧前方是一个非点号字符
        preDotState === 0 ||
        // 最右侧裁剪后的路径部分恰好是 '..'
        (preDotState === 1 &&
          startDot === end - 1 &&
          startDot === startPart + 1)) {
        ret.base = ret.name = path.slice(start, end);
      } else {
        ret.name = path.slice(start, startDot);
        ret.base = path.slice(start, end);
        ret.ext = path.slice(startDot, end);
      }
    }

    if (startPart > 0) {
      ret.dir = path.slice(0, startPart - 1);
    } else if (isAbsolute) {
      ret.dir = '/';
    }

    return ret;
  },

  sep: '/',
  delimiter: ':',
  win32: null,
  posix: null
};

posix.win32 = win32.win32 = win32;
posix.posix = win32.posix = posix;

export const normalize = (platformIsWin32 ? win32.normalize : posix.normalize);
export const isAbsolute = (platformIsWin32 ? win32.isAbsolute : posix.isAbsolute);
export const join = (platformIsWin32 ? win32.join : posix.join);
export const resolve = (platformIsWin32 ? win32.resolve : posix.resolve);
export const relative = (platformIsWin32 ? win32.relative : posix.relative);
export const dirname = (platformIsWin32 ? win32.dirname : posix.dirname);
export const basename = (platformIsWin32 ? win32.basename : posix.basename);
export const extname = (platformIsWin32 ? win32.extname : posix.extname);
export const format = (platformIsWin32 ? win32.format : posix.format);
export const parse = (platformIsWin32 ? win32.parse : posix.parse);
export const toNamespacedPath = (platformIsWin32 ? win32.toNamespacedPath : posix.toNamespacedPath);
export const sep = (platformIsWin32 ? win32.sep : posix.sep);
export const delimiter = (platformIsWin32 ? win32.delimiter : posix.delimiter);