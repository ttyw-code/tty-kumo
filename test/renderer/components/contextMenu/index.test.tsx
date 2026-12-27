import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ContextMenu, { type MenuItemConfig } from '@/renderer/src/components/contextMenu';

function renderMenu(items: MenuItemConfig[]) {
  const onClose = vi.fn();
  const result = render(
    <ContextMenu
      position={{ x: 100, y: 200 }}
      onClose={onClose}
      items={items}
    />,
  );
  return { onClose, ...result };
}

describe('ContextMenu', () => {
  it('渲染所有菜单项', () => {
    renderMenu([
      { icon: '🔗', label: '分享', onClick: () => {} },
      { icon: '✏️', label: '重命名', onClick: () => {} },
    ]);

    expect(screen.getByText('分享')).toBeInTheDocument();
    expect(screen.getByText('重命名')).toBeInTheDocument();
  });

  it('点击遮罩关闭菜单', async () => {
    const { onClose } = renderMenu([
      { icon: '🔗', label: '分享', onClick: () => {} },
    ]);

    await userEvent.click(screen.getByTestId('context-menu-backdrop'));
    expect(onClose).toHaveBeenCalled();
  });

  it('点击菜单项执行对应操作并关闭菜单', async () => {
    const onShare = vi.fn();
    const { onClose } = renderMenu([
      { icon: '🔗', label: '分享', onClick: onShare },
    ]);

    await userEvent.click(screen.getByText('分享'));
    expect(onShare).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('打开时聚焦第一项，菜单有 menu 语义', () => {
    renderMenu([
      { icon: '🔗', label: '分享', onClick: () => {} },
      { icon: '✏️', label: '重命名', onClick: () => {} },
    ]);

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getAllByRole('menuitem')).toHaveLength(2);
    expect(screen.getByText('分享').closest('button')).toHaveFocus();
  });

  it('Esc 关闭菜单', async () => {
    const { onClose } = renderMenu([
      { icon: '🔗', label: '分享', onClick: () => {} },
    ]);

    await userEvent.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalled();
  });

  it('方向键在菜单项之间移动焦点', async () => {
    renderMenu([
      { icon: '🔗', label: '分享', onClick: () => {} },
      { icon: '✏️', label: '重命名', onClick: () => {} },
      { icon: '🗑️', label: '删除', onClick: () => {} },
    ]);

    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByText('重命名').closest('button')).toHaveFocus();

    await userEvent.keyboard('{End}');
    expect(screen.getByText('删除').closest('button')).toHaveFocus();

    await userEvent.keyboard('{Home}');
    expect(screen.getByText('分享').closest('button')).toHaveFocus();

    await userEvent.keyboard('{ArrowUp}');
    expect(screen.getByText('删除').closest('button')).toHaveFocus();
  });

  it('关闭后焦点回到打开菜单前的元素', () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();

    const { unmount } = renderMenu([
      { icon: '🔗', label: '分享', onClick: () => {} },
    ]);
    expect(screen.getByText('分享').closest('button')).toHaveFocus();

    unmount();
    expect(trigger).toHaveFocus();
    trigger.remove();
  });

  it('每个菜单项只占一个 tab stop', () => {
    renderMenu([
      { icon: '🔗', label: '分享', onClick: () => {} },
      { icon: '✏️', label: '重命名', onClick: () => {} },
    ]);

    const items = screen.getAllByRole('menuitem');
    expect(items.every((item) => item.getAttribute('tabindex') === '-1')).toBe(true);
  });
});
