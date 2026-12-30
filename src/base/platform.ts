import * as nls from '@/nls.js';
import { app } from 'electron';
import path from 'path';

export const LANGUAGE_DEFAULT = 'en';

let _isWindows = false;
let _isMacintosh = false;
let _isLinux = false;
let _isLinuxSnap = false;
let _isNative = false;
let _isWeb = false;
let _isElectron = false;
let _isIOS = false;
let _isCI = false;
let _isMobile = false;
let _locale: string | undefined = undefined;
let _language: string = LANGUAGE_DEFAULT;
let _platformLocale: string = LANGUAGE_DEFAULT;
let _translationsConfigFile: string | undefined = undefined;
let _userAgent: string | undefined = undefined;

export interface IProcessEnvironment {
  [key: string]: string | undefined;
}

/**
 * 此接口刻意不与 node.js 的 process 完全相同，因为它
 * 也适用于沙箱环境，那里的 process 对象实现方式不同。
 * 我们在此只定义 `platform` 正常工作所需的属性，
 * 不多定义其他任何属性。
 */
export interface INodeProcess {
  platform: string;
  arch: string;
  env: IProcessEnvironment;
  versions?: {
    node?: string;
    electron?: string;
    chrome?: string;
  };
  type?: string;
  cwd: () => string;
}

declare const process: INodeProcess;

const $globalThis: any = globalThis;

let nodeProcess: INodeProcess | undefined = undefined;
if (typeof $globalThis.vscode !== 'undefined' && typeof $globalThis.vscode.process !== 'undefined') {
  // 原生环境（沙箱）
  nodeProcess = $globalThis.vscode.process;
} else if (typeof process !== 'undefined' && typeof process?.versions?.node === 'string') {
  // 原生环境（非沙箱）
  nodeProcess = process;
}

const isElectronProcess = typeof nodeProcess?.versions?.electron === 'string';
const isElectronRenderer = isElectronProcess && nodeProcess?.type === 'renderer';

interface INavigator {
  userAgent: string;
  maxTouchPoints?: number;
  language: string;
}
declare const navigator: INavigator;

// 原生环境
if (typeof nodeProcess === 'object') {
  _isWindows = (nodeProcess.platform === 'win32');
  _isMacintosh = (nodeProcess.platform === 'darwin');
  _isLinux = (nodeProcess.platform === 'linux');
  _isLinuxSnap = _isLinux && !!nodeProcess.env['SNAP'] && !!nodeProcess.env['SNAP_REVISION'];
  _isElectron = isElectronProcess;
  _isCI = !!nodeProcess.env['CI'] || !!nodeProcess.env['BUILD_ARTIFACTSTAGINGDIRECTORY'] || !!nodeProcess.env['GITHUB_WORKSPACE'];
  _locale = LANGUAGE_DEFAULT;
  _language = LANGUAGE_DEFAULT;
  const rawNlsConfig = nodeProcess.env['VSCODE_NLS_CONFIG'];
  if (rawNlsConfig) {
    try {
      const nlsConfig: nls.INLSConfiguration = JSON.parse(rawNlsConfig);
      _locale = nlsConfig.userLocale;
      _platformLocale = nlsConfig.osLocale;
      _language = nlsConfig.resolvedLanguage || LANGUAGE_DEFAULT;
      _translationsConfigFile = nlsConfig.languagePack?.translationsConfigFile;
    } catch (e) {
    }
  }
  _isNative = true;
}

// Web 环境
else if (typeof navigator === 'object' && !isElectronRenderer) {
  _userAgent = navigator.userAgent;
  _isWindows = _userAgent.indexOf('Windows') >= 0;
  _isMacintosh = _userAgent.indexOf('Macintosh') >= 0;
  _isIOS = (_userAgent.indexOf('Macintosh') >= 0 || _userAgent.indexOf('iPad') >= 0 || _userAgent.indexOf('iPhone') >= 0) && !!navigator.maxTouchPoints && navigator.maxTouchPoints > 0;
  _isLinux = _userAgent.indexOf('Linux') >= 0;
  _isMobile = _userAgent?.indexOf('Mobi') >= 0;
  _isWeb = true;
  _language = nls.getNLSLanguage() || LANGUAGE_DEFAULT;
  _locale = navigator.language.toLowerCase();
  _platformLocale = _locale;
}

// 未知环境
else {
  console.error('Unable to resolve platform.');
}

export const enum Platform {
  Web,
  Mac,
  Linux,
  Windows
}
export type PlatformName = 'Web' | 'Windows' | 'Mac' | 'Linux';

export function PlatformToString(platform: Platform): PlatformName {
  switch (platform) {
    case Platform.Web: return 'Web';
    case Platform.Mac: return 'Mac';
    case Platform.Linux: return 'Linux';
    case Platform.Windows: return 'Windows';
  }
}

let _platform: Platform = Platform.Web;
if (_isMacintosh) {
  _platform = Platform.Mac;
} else if (_isWindows) {
  _platform = Platform.Windows;
} else if (_isLinux) {
  _platform = Platform.Linux;
}

export const isWindows = _isWindows;
export const isMacintosh = _isMacintosh;
export const isLinux = _isLinux;
export const isLinuxSnap = _isLinuxSnap;
export const isNative = _isNative;
export const isElectron = _isElectron;
export const isWeb = _isWeb;
export const isWebWorker = (_isWeb && typeof $globalThis.importScripts === 'function');
export const webWorkerOrigin = isWebWorker ? $globalThis.origin : undefined;
export const isIOS = _isIOS;
export const isMobile = _isMobile;
/**
 * 是否运行在 CI 环境中，例如
 * GH actions 或 Azure Pipelines。
 */
export const isCI = _isCI;
export const platform = _platform;
export const userAgent = _userAgent;

/**
 * 用户界面使用的语言。字符串格式为全小写
 * （例如 zh-tw 表示繁体中文，de 表示德语）。
 */
export const language = _language;

export namespace Language {

  export function value(): string {
    return language;
  }

  export function isDefaultVariant(): boolean {
    if (language.length === 2) {
      return language === 'en';
    } else if (language.length >= 3) {
      return language[0] === 'e' && language[1] === 'n' && language[2] === '-';
    } else {
      return false;
    }
  }

  export function isDefault(): boolean {
    return language === 'en';
  }
}

/**
 * 桌面端：操作系统区域设置，或由 --locale 或 `argv.json` 指定的区域设置。
 * Web 端：与 `platformLocale` 一致。
 *
 * 界面不一定以所指定的区域设置显示。
 */
export const locale = _locale;

/**
 * 无论其他处如何指定，此项始终设为操作系统/浏览器的区域设置。
 * 字符串格式为全小写（例如 zh-tw 表示繁体中文）。
 * 界面不一定以该区域设置显示。
 */
export const platformLocale = _platformLocale;

/**
 * 通过语言包提供的可用翻译。
 */
export const translationsConfigFile = _translationsConfigFile;

export const setTimeout0IsFaster = (typeof $globalThis.postMessage === 'function' && !$globalThis.importScripts);

/**
 * 参见 https://html.spec.whatwg.org/multipage/timers-and-user-prompts.html#:~:text=than%204%2C%20then-,set%20timeout%20to%204,-.
 *
 * 行为与 `setTimeout(0)` 类似，但不受浏览器在嵌套层级 > 5 时
 * 强加的 4ms 人为延迟影响。
 */
export const setTimeout0 = (() => {
  if (setTimeout0IsFaster) {
    interface IQueueElement {
      id: number;
      callback: () => void;
    }
    const pending: IQueueElement[] = [];

    $globalThis.addEventListener('message', (e: any) => {
      if (e.data && e.data.vscodeScheduleAsyncWork) {
        for (let i = 0, len = pending.length; i < len; i++) {
          const candidate = pending[i];
          if (candidate.id === e.data.vscodeScheduleAsyncWork) {
            pending.splice(i, 1);
            candidate.callback();
            return;
          }
        }
      }
    });
    let lastId = 0;
    return (callback: () => void) => {
      const myId = ++lastId;
      pending.push({
        id: myId,
        callback: callback
      });
      $globalThis.postMessage({ vscodeScheduleAsyncWork: myId }, '*');
    };
  }
  return (callback: () => void) => setTimeout(callback);
})();

export const enum OperatingSystem {
  Windows = 1,
  Macintosh = 2,
  Linux = 3
}
export const OS = (_isMacintosh || _isIOS ? OperatingSystem.Macintosh : (_isWindows ? OperatingSystem.Windows : OperatingSystem.Linux));

let _isLittleEndian = true;
let _isLittleEndianComputed = false;
export function isLittleEndian(): boolean {
  if (!_isLittleEndianComputed) {
    _isLittleEndianComputed = true;
    const test = new Uint8Array(2);
    test[0] = 1;
    test[1] = 2;
    const view = new Uint16Array(test.buffer);
    _isLittleEndian = (view[0] === (2 << 8) + 1);
  }
  return _isLittleEndian;
}

export const isChrome = !!(userAgent && userAgent.indexOf('Chrome') >= 0);
export const isFirefox = !!(userAgent && userAgent.indexOf('Firefox') >= 0);
export const isSafari = !!(!isChrome && (userAgent && userAgent.indexOf('Safari') >= 0));
export const isEdge = !!(userAgent && userAgent.indexOf('Edg/') >= 0);
export const isAndroid = !!(userAgent && userAgent.indexOf('Android') >= 0);
export const hasElectronUserAgent = !!(userAgent && userAgent.indexOf('Electron') >= 0);

export function isTahoeOrNewer(osVersion: string): boolean {
  return parseFloat(osVersion) >= 25;
}

// --- Electron 应用级平台工具 ---
// 全部惰性访问 app，避免在非主进程环境（渲染端 / 单测）import 本模块时依赖 app 就绪。

/** Windows 任务栏分组用的 AppUserModelID，与 electron-builder.yml 的 appId 一致 */
export const APP_USER_MODEL_ID = 'com.tty.kumo';

/** 应用是否处于打包态（dev 下为 false） */
export function isPackaged(): boolean {
  return app.isPackaged;
}

/** 应用根目录：打包态为 asar 路径，开发态为工作目录（用于定位包内代码与产物） */
export function getAppRoot(): string {
  return app.isPackaged ? app.getAppPath() : process.cwd();
}

/** 资源根目录：打包态为 resources/（extraResources 落点），开发态为工作目录 */
export function getResourcesRoot(): string {
  return app.isPackaged ? (globalThis.process as NodeJS.Process).resourcesPath : process.cwd();
}

/** 当前平台的应用图标文件名 */
export function getIconFileName(): string {
  return isMacintosh ? 'brain.icns' : isLinux ? 'brain.png' : 'brain.ico';
}

/** 当前平台的应用图标绝对路径，供窗口与托盘共用 */
export function getIconPath(): string {
  return path.join(getResourcesRoot(), 'build', 'icons', getIconFileName());
}
