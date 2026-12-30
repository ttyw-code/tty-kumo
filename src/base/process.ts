import { INodeProcess, isMacintosh, isWindows } from '@/base/platform.js';

let safeProcess: Omit<INodeProcess, 'arch'> & { arch: string | undefined; };
declare const process: INodeProcess;

// 原生沙箱环境
const vscodeGlobal = (globalThis as { vscode?: { process?: INodeProcess; }; }).vscode;
if (typeof vscodeGlobal !== 'undefined' && typeof vscodeGlobal.process !== 'undefined') {
  const sandboxProcess: INodeProcess = vscodeGlobal.process;
  safeProcess = {
    get platform() { return sandboxProcess.platform; },
    get arch() { return sandboxProcess.arch; },
    get env() { return sandboxProcess.env; },
    cwd() { return sandboxProcess.cwd(); }
  };
}

// 原生 node.js 环境
else if (typeof process !== 'undefined' && typeof process?.versions?.node === 'string') {
  safeProcess = {
    get platform() { return process.platform; },
    get arch() { return process.arch; },
    get env() { return process.env; },
    cwd() { return process.env['VSCODE_CWD'] || process.cwd(); }
  };
}

// Web 环境
else {
  safeProcess = {

    // 支持
    get platform() { return isWindows ? 'win32' : isMacintosh ? 'darwin' : 'linux'; },
    get arch() { return undefined; /* Web 环境下 arch 为 undefined */ },

    // 不支持
    get env() { return {}; },
    cwd() { return '/'; }
  };
}

/**
 * 提供对 node.js、沙箱或 Web 环境中 `cwd` 属性的安全访问。
 *
 * 注意：在 Web 环境中，该属性被硬编码为 `/`。
 *
 * @skipMangle
 */
export const cwd = safeProcess.cwd;

/**
 * 提供对 node.js、沙箱或 Web 环境中 `env` 属性的安全访问。
 *
 * 注意：在 Web 环境中，该属性被硬编码为 `{}`。
 */
export const env = safeProcess.env;

/**
 * 提供对 node.js、沙箱或 Web 环境中 `platform` 属性的安全访问。
 */
export const platform = safeProcess.platform;

/**
 * 提供对 node.js、沙箱或 Web 环境中 `arch` 方法的安全访问。
 * 注意：Web 环境中 `arch` 为 `undefined`
 */
export const arch = safeProcess.arch;