import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export interface MenuItemConfig {
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  onClick: () => void;
}

interface ContextMenuProps {
  items: MenuItemConfig[];
  position: { x: number; y: number };
  onClose: () => void;
}

const ContextMenu: React.FC<ContextMenuProps> = ({ items, position, onClose }) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // 打开时聚焦第一项，方向键 / Home / End / Esc 在下面自己处理。
    // 这里用显式 role="menu"/"menuitem" + roving tabindex（单一 tab stop），
    // 不依赖原生 focusgroup —— 两者混用会互相冲突。
    const menu = menuRef.current;
    if (!menu) return;

    // 必须先记下打开前的焦点，再聚焦菜单项 —— 顺序反了会记到菜单项自己
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const first = menu.querySelector<HTMLElement>('button');
    first?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }

      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();

      const buttons = Array.from(menu.querySelectorAll<HTMLButtonElement>('button'));
      if (buttons.length === 0) return;
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      let next: number;
      switch (event.key) {
        case 'ArrowDown':
          next = (current + 1) % buttons.length;
          break;
        case 'ArrowUp':
          next = (current - 1 + buttons.length) % buttons.length;
          break;
        case 'Home':
          next = 0;
          break;
        default:
          next = buttons.length - 1;
      }
      buttons[next]?.focus();
    };

    menu.addEventListener('keydown', onKeyDown);
    return () => {
      menu.removeEventListener('keydown', onKeyDown);
      // 关闭后把焦点还给打开菜单的元素
      previouslyFocused?.focus?.();
    };
  }, [onClose]);

  return createPortal(
    <>
      <div
        data-testid="context-menu-backdrop"
        className="fixed inset-0 z-40"
        onClick={onClose}
        onMouseDown={onClose}
      />
      <div
        ref={menuRef}
        role="menu"
        aria-label="会话操作"
        onMouseDown={(e) => e.stopPropagation()}
        style={{ left: position.x, top: position.y }}
        className="fixed z-50 w-36 py-1 rounded-lg border border-border bg-overlay shadow-lg [position-try-fallbacks:flip-block,flip-inline,flip-block_flip-inline]"
      >
        {items.map((item, index) => (
          <MenuItem key={index} {...item} onClose={onClose} />
        ))}
      </div>
    </>,
    document.body,
  );
};

function MenuItem({
  icon,
  label,
  danger,
  onClick,
  onClose,
}: MenuItemConfig & { onClose: () => void }) {
  return (
    <button
      role="menuitem"
      type="button"
      tabIndex={-1}
      onClick={() => {
        onClick();
        onClose();
      }}
      className={`flex w-full items-center gap-2 px-3 py-1.5 text-sm transition-colors hover:bg-default-soft hover:cursor-pointer ${danger ? 'text-danger' : ''}`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export default ContextMenu;
