import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import Message from '@/renderer/src/components/message';
import { useStore } from '@/renderer/src/store';

type IOCallback = IntersectionObserverCallback;

/** 可控的 IntersectionObserver mock：手动触发 sentinel 的可见性变化 */
function installIOMock() {
  let callback: IOCallback | null = null;
  const observe = vi.fn();
  const disconnect = vi.fn();

  class MockIO {
    constructor(cb: IOCallback) {
      callback = cb;
    }
    observe = observe;
    disconnect = disconnect;
    unobserve = vi.fn();
    takeRecords = vi.fn(() => []);
    root = null;
    rootMargin = '';
    thresholds = [];
  }

  vi.stubGlobal('IntersectionObserver', MockIO);

  const setIntersecting = (isIntersecting: boolean) => {
    act(() => {
      callback?.(
        [{ isIntersecting } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });
  };

  return { observe, disconnect, setIntersecting };
}

/** 给 store 塞一条消息，让 Message 渲染出列表与 sentinel */
function seedMessages() {
  useStore.setState({
    activeChatId: 'chat-1',
    messagesByChat: {
      'chat-1': [
        { id: 'm1', role: 'user', content: '你好', createdAt: 1 },
        { id: 'm2', role: 'assistant', content: '你好，有什么可以帮你？', createdAt: 2 },
      ],
    },
    streamingByChat: {},
  });
}

const scrollTo = vi.fn();

describe('Message 回到底部按钮', () => {
  let io: ReturnType<typeof installIOMock>;

  beforeEach(() => {
    io = installIOMock();
    scrollTo.mockReset();
    // happy-dom 的 Element.prototype.scrollTo 可能不存在
    Element.prototype.scrollTo = scrollTo;
    seedMessages();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    useStore.setState({ activeChatId: null, messagesByChat: {}, streamingByChat: {} });
  });

  it('sentinel 可见（在底部）时按钮隐藏', () => {
    render(<Message />);
    io.setIntersecting(true);

    const btn = screen.getByRole('button', { name: '回到底部' });
    expect(btn).toHaveClass('invisible');
    expect(io.observe).toHaveBeenCalledTimes(1);
  });

  it('sentinel 离开视口（向上滚动）时按钮显示，点击滚到底部', () => {
    render(<Message />);
    io.setIntersecting(false);

    const btn = screen.getByRole('button', { name: '回到底部' });
    expect(btn).toHaveClass('visible');

    fireEvent.click(btn);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: 'smooth', top: expect.any(Number) }),
    );
  });

  it('回到顶部后按钮隐去时，焦点移回滚动容器而非掉到 body', () => {
    let container!: HTMLElement;
    act(() => {
      container = render(<Message />).container;
    });
    io.setIntersecting(false);

    const btn = screen.getByRole('button', { name: '回到底部' });
    btn.focus();
    expect(document.activeElement).toBe(btn);

    io.setIntersecting(true);
    expect(btn).toHaveClass('invisible');
    const scroller = container.querySelector('.chat-scroller');
    expect(document.activeElement).toBe(scroller);
  });

  it('空会话发出的第一条消息后，observer 仍能挂到 sentinel 上', () => {
    // 模拟应用启动：空会话（此时 sentinel 不渲染）
    useStore.setState({ activeChatId: 'chat-1', messagesByChat: { 'chat-1': [] }, streamingByChat: {} });
    const { rerender } = render(<Message />);
    expect(io.observe).not.toHaveBeenCalled();

    // 发第一条消息：activeChatId 不变，但 sentinel 现在出现了
    act(() => {
      seedMessages();
    });
    rerender(<Message />);

    expect(io.observe).toHaveBeenCalledTimes(1);
    io.setIntersecting(false);
    expect(screen.getByRole('button', { name: '回到底部' })).toHaveClass('visible');
  });

  it('卸载时断开 observer', () => {
    const { unmount } = render(<Message />);
    unmount();
    expect(io.disconnect).toHaveBeenCalledTimes(1);
  });
});
