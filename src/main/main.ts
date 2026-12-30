import { app, BrowserWindow, Menu, ipcMain, Tray } from 'electron';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { asIPCResult, IPC } from '@/common/ipc';
import { launchWorker } from '@/main/database/worker-launcher';
import { DBPersister } from '@/main/database/persister';
import type { IDBPersister } from '@/main/database/types';
import { createTray } from '@/main/tray';
import { APP_USER_MODEL_ID, getAppRoot, getIconPath, isWindows } from '@/base/platform';
import { registerAgentIpc, type AgentIpcHandle } from '@/main/agent/ipc';
import { AgentConfigStore } from '@/main/agent/config';
import { OpenAIProvider } from '@/main/agent/llm/openai';
import { DefaultToolRegistry } from '@/main/agent/tools/registry';
import { nowTool } from '@/main/agent/tools/now';
import { readFileTool, writeFileTool, listDirTool } from '@/main/agent/tools/fs';
import { shellTool } from '@/main/agent/tools/shell';
import { clipboardGetTool, clipboardSetTool } from '@/main/agent/tools/clipboard';
import { webSearchTool } from '@/main/agent/tools/web';
import { createDbTools } from '@/main/agent/tools/db';
import { configureSandboxRoots } from '@/main/agent/tools/guard';
import { createCalendarTools } from '@/main/agent/tools/calendar';
import { abortAllRuns } from '@/main/agent/run';
import { SessionStore } from '@/main/agent/session';

class Application {
  private mainWindow: BrowserWindow | null = null;
  private db: IDBPersister | null = null;
  private agentIpc: AgentIpcHandle | null = null;
  private tray: Tray | null = null;

  start(): void {
    if (!app.requestSingleInstanceLock()) {
      app.quit();
      return;
    }
    Menu.setApplicationMenu(null);  //在onReady前触发
    // Windows 任务栏按 AppUserModelID 分组；dev 下进程是 electron.exe，
    // 不设 AUMID 会归到 Electron 组并显示官方图标。与 electron-builder.yml 的 appId 保持一致。
    if (isWindows) {
      app.setAppUserModelId(APP_USER_MODEL_ID);
    }
    app.disableHardwareAcceleration();
    this.registerAppListeners();
    app.whenReady().then(() => this.init());
  }

  private registerAppListeners(): void {
    app.on('will-quit', () => {
      abortAllRuns();
      this.db?.close();
      this.agentIpc?.gateway.dispose();
    });

    app.on('second-instance', () => {
      if (this.mainWindow)
        this.showWindow();
    });

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        this.createWindow();
      } else {
        this.showWindow();
      }
    });
  }

  private async init(): Promise<void> {
    try {
      await this.initBasicUtils();
      this.createWindow();
      this.createTray();
    } catch (error) {
      abortAllRuns();
      this.db?.close();
      this.agentIpc?.gateway.dispose();
      console.error('Startup failed:', error);
      app.exit(1);
    }
  }

  private async initBasicUtils(): Promise<void> {
    const dbPath = path.join(app.getPath('userData'), 'mydb');
    fs.mkdirSync(dbPath, { recursive: true });

    try {
      const worker = launchWorker();
      this.db = new DBPersister(worker);
      await this.db.init(dbPath);
    } catch (err) {
      this.db = null;
      console.error('DB init failed:', err);
    }

    this.registerIpcHandlers();
    this.configureToolSandbox();
    if (this.db) {
      const sessions = new SessionStore(this.db);
      await sessions.ensureSchema();
      // 上次进程留下的 streaming 占位不可能再有人收尾，标成中断
      const interrupted = await sessions.markInterrupted();
      if (interrupted > 0) {
        console.log(`Marked ${interrupted} session(s) with interrupted runs`);
      }

      const tools = new DefaultToolRegistry();
      tools.register(nowTool);
      tools.register(readFileTool);
      tools.register(writeFileTool);
      tools.register(listDirTool);
      tools.register(shellTool);
      tools.register(clipboardGetTool);
      tools.register(clipboardSetTool);
      tools.register(webSearchTool);
      for (const tool of createDbTools(this.db)) tools.register(tool);
      for (const tool of createCalendarTools(this.db)) tools.register(tool);
      this.agentIpc = registerAgentIpc({
        configStore: new AgentConfigStore(this.db),
        createProvider: () => new OpenAIProvider(),
        tools,
        sessions,
      });
    }
  }

  /**
   * 工具可读写的目录边界。默认只放开用户主目录与常用文档目录
   */
  private configureToolSandbox(): void {
    try {
      const extras: string[] = [];
      for (const name of ['documents', 'downloads', 'desktop'] as const) {
        try {
          extras.push(app.getPath(name));
        } catch {
          // 某些平台取不到该目录，忽略即可
        }
      }
      const roots = [os.homedir(), ...extras];
      configureSandboxRoots({ read: roots, write: roots });
    } catch (err) {
      // 拿不到边界就保持「全部拒绝」，绝不放开无限制的路径权限
      console.error('Tool sandbox not configured:', err);
    }
  }

  private getPreloadPath(): string | null {
    const preload = path.join(getAppRoot(), 'out/src/main/preload.mjs');
    if (!fs.existsSync(preload)) {
      console.warn('Preload not found:', preload);
      return null;
    }
    return preload;
  }

  private createWindow(): void {


    const preloadPath = this.getPreloadPath();
    if (!preloadPath) {
      console.error('Cannot create window: preload missing');
      return;
    }

    const win = new BrowserWindow({
      width: 960,
      height: 800,
      frame: false,
      transparent: true,
      resizable: false,
      icon: getIconPath(),
      webPreferences: {
        preload: preloadPath,
        nodeIntegration: true,
        contextIsolation: true,
        // 全局关闭拼写检查：URL / 模型名 / key 等非词典文本不该出现红色波浪线
        spellcheck: false,
      },
    });

    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-attach-webview', (e) => e.preventDefault());

    // 反向请求（主进程 → 渲染端）要跟着页面生命周期走，两种「页面消失」必须分开：
    //   重载（Ctrl+R、渲染进程崩溃恢复）→ 页面会回来，挂起并续传，弹窗重新出现
    //   销毁                          → 不会回来了，立即结算，别白等到超时
    const wc = win.webContents;
    wc.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
      // 页内跳转（hash 变化等）不涉及重新加载，不该影响未决请求
      if (!isMainFrame || isInPlace) return;
      this.agentIpc?.requester.suspendTarget(wc);
    });
    wc.on('did-finish-load', () => {
      this.agentIpc?.requester.resumeTarget(wc);
    });
    wc.on('did-fail-load', (_event, errorCode, _desc, _url, isMainFrame) => {
      // did-start-navigation 已挂起未决请求；若加载失败，did-finish-load 不会来，
      // 请求会永久挂起（停了计时又没结算）。fail-closed 立即按失败结算。
      // -3 = ERR_ABORTED：导航被新导航打断，后面还会有 did-finish-load，别误杀。
      if (!isMainFrame || errorCode === -3) return;
      this.agentIpc?.requester.cancelTarget(wc, '页面加载失败');
    });
    wc.once('destroyed', () => {
      this.agentIpc?.requester.cancelTarget(wc);
    });

    const devUrl = process.env.VITE_DEV_SERVER_URL;
    if (devUrl) {
      const allowedOrigin = new URL(devUrl).origin;
      win.webContents.on('will-navigate', (e, url) => {
        if (url.startsWith('file://')) return;
        try {
          if (new URL(url).origin === allowedOrigin) return;
        } catch { /* malformed url */ }
        e.preventDefault();
      });
      win.loadURL(devUrl);
      // DevTools 前端会请求 Electron 未实现的 Autofill CDP 方法，在 terminal
      // 刷出无害的 -32601 日志（electron#41614 / #46868）。设 TTY_DEVTOOLS=0
      // 可关闭自动打开，需要干净 console 时用 `TTY_DEVTOOLS=0 yarn dev`。
      if (process.env.TTY_DEVTOOLS !== '0') {
        win.webContents.openDevTools();
      }
    } else {
      win.loadFile('out/renderer/index.html');
    }

    this.mainWindow = win;
    win.once('closed', () => {
      // 窗口真销毁后置空，避免 second-instance / showWindow 对已销毁窗口调用
      // isMinimized() / show() 抛 "Object has been destroyed"
      if (this.mainWindow === win) this.mainWindow = null;
    });
  }

  private createTray(): void {
    this.tray = createTray(() => this.showWindow());
  }

  private showWindow(): void {
    if (!this.mainWindow) return;
    if (this.mainWindow.isMinimized()) this.mainWindow.restore();
    this.mainWindow.show();
    this.mainWindow.focus();
  }

  private registerIpcHandlers(): void {
    ipcMain.handle(IPC.appQuit, () =>
      asIPCResult(() => {
        app.quit();
      }),
    );
    ipcMain.handle(IPC.appWindowMinimize, () =>
      asIPCResult(() => {
        BrowserWindow.getFocusedWindow()?.minimize();
      }),
    );
    ipcMain.handle(IPC.appWindowClose, () =>
      asIPCResult(() => {
        BrowserWindow.getFocusedWindow()?.hide();
      }),
    );
  }
}

new Application().start();
