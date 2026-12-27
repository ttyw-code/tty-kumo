import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * theme-context 在模块顶层就会执行 applyTheme，且 document 必须已有 meta。
 * 用 vi.resetModules 让每个用例拿到干净的模块实例。
 */

function setupDom(): { meta: HTMLMetaElement; root: HTMLElement } {
  document.head.innerHTML = '<meta name="color-scheme" content="light dark">';
  document.documentElement.className = '';
  document.documentElement.removeAttribute('data-theme');
  localStorage.clear();
  return {
    meta: document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')!,
    root: document.documentElement,
  };
}

describe('主题同步', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('applyTheme 同步 meta 与 root class', async () => {
    const { meta, root } = setupDom();
    const { applyTheme } = await import('@/renderer/src/store/theme-context');

    applyTheme('dark', false);

    expect(meta.content).toBe('dark');
    expect(root.classList.contains('dark')).toBe(true);
    expect(root.dataset.theme).toBe('dark');
  });

  it('applyTheme 持久化由参数控制 —— 跟随系统时不写入存储', async () => {
    setupDom();
    const { applyTheme } = await import('@/renderer/src/store/theme-context');

    applyTheme('dark', false);
    expect(localStorage.getItem('theme')).toBeNull();

    applyTheme('light', true);
    expect(localStorage.getItem('theme')).toBe('light');
  });

  it('用户显式选过主题时，系统变化不覆盖', async () => {
    const { meta } = setupDom();
    localStorage.setItem('theme', 'light');
    const listeners: Array<(e: MediaQueryListEvent) => void> = [];
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      matches: false,
      addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.push(fn),
      removeEventListener: vi.fn(),
    })));

    const { watchSystemTheme } = await import('@/renderer/src/store/theme-context');
    const onChange = vi.fn();
    watchSystemTheme(onChange);

    listeners.forEach((fn) => fn({ matches: true } as MediaQueryListEvent));

    expect(onChange).not.toHaveBeenCalled();
    // 模块顶层会把存储值同步到 meta；关键是系统事件没有把它改成 dark
    expect(meta.content).toBe('light');
    vi.unstubAllGlobals();
  });

  it('没有用户覆盖时，系统变化会跟随', async () => {
    const { meta } = setupDom();
    const listeners: Array<(e: MediaQueryListEvent) => void> = [];
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      matches: false,
      addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.push(fn),
      removeEventListener: vi.fn(),
    })));

    const { watchSystemTheme } = await import('@/renderer/src/store/theme-context');
    const onChange = vi.fn();
    watchSystemTheme(onChange);

    listeners.forEach((fn) => fn({ matches: true } as MediaQueryListEvent));

    expect(onChange).toHaveBeenCalledWith('dark');
    expect(meta.content).toBe('dark');
    expect(localStorage.getItem('theme')).toBeNull();
    vi.unstubAllGlobals();
  });
});
