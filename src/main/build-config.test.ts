import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');

/**
 * 构建形态的护栏。这里守的是**两种架构都成立**的约束，外加 sandbox 专属约束。
 *
 * 背景：
 * - sandbox preload **不能 require 相对文件**。而 rollup 多入口下会把 main 与
 *   preload 共享的模块抽成公共 chunk，preload 一旦引用它就加载失败 →
 *   `window.ipcChannel` 全没 → 「点 New Chat 没反应」。所以 sandbox 模式下
 *   preload 必须单独构建、产物自包含。
 * - 后来改成了 `nodeIntegration: true` + 非 sandbox + ESM 单轮构建，此时
 *   preload 引用 chunk 是合法的。但**被引用到的 chunk 必须真能打进包**，
 *   否则装到别的机器上照样 module not found。
 *
 * 所以测试按当前窗口配置自适应，而不是写死某一种构建方式。
 */
function isSandboxPreload(): boolean {
  const source = readFileSync(join(root, 'src/main/main.ts'), 'utf8');
  return /webPreferences:[\s\S]{0,500}?sandbox:\s*true/.test(source);
}

function readPackage(): { main: string; scripts: Record<string, string> } {
  return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
}

/** 从产物里抠出对所有相对模块的引用（ESM import 与 CJS require 都要） */
function relativeDependencies(code: string): string[] {
  return [...code.matchAll(/(?:from\s+|require\()\s*["'](\.[^"']+)["']/g)].map((m) => m[1]);
}

describe('主进程构建形态', () => {
  it('package.json 声明的主入口与构建脚本匹配', () => {
    const pkg = readPackage();
    expect(pkg.main).toMatch(/^\.\/out\/src\/main\/main\.(cjs|mjs)$/);
    expect(pkg.scripts['build:main']).toBeTruthy();
    expect(pkg.scripts['dev:main']).toBeTruthy();
  });

  it('开发热重启由 Vite 插件负责，不再用 nodemon / wait-on', () => {
    const pkg = readPackage();
    expect(pkg.scripts['dev:main']).toContain('TTY_DEV=1');
    expect(pkg.scripts.dev).not.toMatch(/nodemon|wait-on|dev:electron/);
    expect(pkg.scripts['dev:electron']).toBeUndefined();

    const config = readFileSync(join(root, 'vite.main.config.ts'), 'utf8');
    expect(config).toContain('devRestartPlugin');
    expect(config).toContain('plugins:');

    const plugin = readFileSync(
      join(root, 'src/main/dev/restart-electron-plugin.ts'),
      'utf8',
    );
    expect(plugin).toContain('closeBundle');
    expect(plugin).toContain("process.env.TTY_DEV === '1'");
  });

  it('preload 产物引用的相对文件真实存在', () => {
    const candidates = ['out/src/main/preload.mjs', 'out/src/main/preload.cjs'];
    const file = candidates.map((f) => join(root, f)).find(existsSync);
    if (!file) return; // 尚未构建过

    for (const dep of relativeDependencies(readFileSync(file, 'utf8'))) {
      expect(
        existsSync(join(dirname(file), dep)),
        `preload 引用了不存在的模块：${dep}（打包后一定会 module not found）`,
      ).toBe(true);
    }
  });

  it('打包清单覆盖整个 out 目录，所有主进程产物都能进包', () => {
    const builder = readFileSync(join(root, 'electron-builder.yml'), 'utf8');
    expect(builder, 'files 必须包含 out/**/*，否则 chunk / worker 会漏进安装包').toMatch(
      /out\/\*\*\/\*/,
    );
  });

  describe('sandbox preload 专属约束', () => {
    it('sandbox 模式下必须单独构建 preload', () => {
      if (!isSandboxPreload()) return; // 非 sandbox，约束不适用

      const pkg = readPackage();
      for (const name of ['build:main', 'dev:main']) {
        expect(pkg.scripts[name], `${name} 必须带 --mode preload 单独构建 preload`).toContain(
          '--mode preload',
        );
      }
      expect(readFileSync(join(root, 'vite.main.config.ts'), 'utf8')).toContain('preloadOnly');
    });

    it('sandbox 模式下 preload 产物必须自包含且内联了 IPC 常量', () => {
      if (!isSandboxPreload()) return;

      const file = join(root, 'out/src/main/preload.cjs');
      if (!existsSync(file)) return;

      const code = readFileSync(file, 'utf8');
      expect(relativeDependencies(code), 'sandbox 下 preload 不得引用任何相对文件').toEqual([]);
      expect(code, 'preload 应当内联 common/ipc.ts').toContain('agent:chat:list');
    });
  });
});
