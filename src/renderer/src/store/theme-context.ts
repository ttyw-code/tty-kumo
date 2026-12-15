export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'theme';

/** 用户显式选择过才返回；没有值表示「跟随系统」 */
function getStoredTheme(): Theme | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : null;
  } catch {
    return null; // 存储被禁用时仍可正常跟随系统
  }
}

function systemTheme(): Theme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function getInitialTheme(): Theme {
  return getStoredTheme() ?? systemTheme();
}

/**
 * 把主题同步到 meta 与 root class。
 *
 * `<meta name="color-scheme">` 是给浏览器看的信号（原生滚动条、表单控件、画布背景），
 * CSS 里用 `:root:has(meta[content=...])` 把信号映射成 `color-scheme` 属性；
 * `.dark` / `data-theme` 留给 Tailwind 的 dark variant 与 HeroUI。
 *
 * 见 guides/visual-design/dark-mode.md 与 guides/ui-atoms/dark-mode-toggle.md
 */
export function applyTheme(theme: Theme, persist = true): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) meta.content = theme;

  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.setAttribute('data-theme', theme);

  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // 存不了不影响当前页面的主题
    }
  }
}

/**
 * 系统深浅色变化时跟随 —— 但仅在用户没有显式覆盖时。
 * 用户一旦在设置里选过主题，就不该被系统的自动切换（比如按时间）覆盖。
 */
export function watchSystemTheme(onChange: (theme: Theme) => void): () => void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const handler = (event: MediaQueryListEvent) => {
    if (getStoredTheme()) return;
    const next: Theme = event.matches ? 'dark' : 'light';
    applyTheme(next, false);
    onChange(next);
  };
  media.addEventListener('change', handler);
  return () => media.removeEventListener('change', handler);
}

export const initialTheme = getInitialTheme();

// index.html 里的内联脚本已先设过 meta 与 .dark，这里再同步一次保证一致。
// persist=false：首次加载不写存储，保持「跟随系统」直到用户主动切换。
applyTheme(initialTheme, false);
