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

describe('Message 等待首 token 的骨架', () => {
  let io: ReturnType<typeof installIOMock>;

  beforeEach(() => {
    io = installIOMock();
    Element.prototype.scrollTo = scrollTo;
    seedMessages();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    useStore.setState({ activeChatId: null, messagesByChat: {}, streamingByChat: {} });
  });

  it('streaming 且 assistant 内容为空时显示骨架条与 status 播报', () => {
    useStore.setState({
      messagesByChat: {
        'chat-1': [
          { id: 'm1', role: 'user', content: '你好', createdAt: 1 },
          { id: 'm2', role: 'assistant', content: '', createdAt: 2 },
        ],
      },
      streamingByChat: { 'chat-1': { runId: 'r1', assistantId: 'm2' } },
    });

    const { container } = render(<Message />);
    const skeleton = container.querySelector('.thinking-skeleton');
    expect(skeleton).not.toBeNull();
    expect(skeleton?.querySelectorAll('span')).toHaveLength(3);
    expect(skeleton).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('正在生成回复');
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('首 token 到达后骨架消失、渲染 Markdown 内容', () => {
    useStore.setState({
      messagesByChat: {
        'chat-1': [
          { id: 'm1', role: 'user', content: '你好', createdAt: 1 },
          { id: 'm2', role: 'assistant', content: '# 标题\n\n正文', createdAt: 2 },
        ],
      },
      streamingByChat: { 'chat-1': { runId: 'r1', assistantId: 'm2' } },
    });

    const { container } = render(<Message />);
    expect(container.querySelector('.thinking-skeleton')).toBeNull();
    expect(container.querySelector('h1')).toHaveTextContent('标题');
  });

  it('无 streaming 时 status 为空', () => {
    render(<Message />);
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('流式输出有内容时在最后一行显示三个点，非流式不显示', () => {
    useStore.setState({
      messagesByChat: {
        'chat-1': [
          { id: 'm1', role: 'user', content: '你好', createdAt: 1 },
          { id: 'm2', role: 'assistant', content: '正在回答', createdAt: 2 },
        ],
      },
      streamingByChat: { 'chat-1': { runId: 'r1', assistantId: 'm2' } },
    });
    const { container, rerender } = render(<Message />);
    const dots = container.querySelector('.thinking-dots');
    expect(dots).not.toBeNull();
    expect(dots?.textContent).toBe('···');
    expect(dots).toHaveAttribute('aria-hidden', 'true');
    // 点位于最后一段末尾
    const lastP = container.querySelectorAll('p')[container.querySelectorAll('p').length - 1];
    expect(lastP.querySelector('.thinking-dots')).not.toBeNull();

    // 流式结束后点消失
    act(() => {
      useStore.setState({ streamingByChat: {} });
    });
    rerender(<Message />);
    expect(container.querySelector('.thinking-dots')).toBeNull();
  });
});

/** 模拟滚动容器尺寸，便于断言 scrollTop 的自动跟随 */
function mockScrollerSize(scroller: HTMLElement, scrollHeight: number, clientHeight: number) {
  Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: scrollHeight });
  Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: clientHeight });
}

describe('Message 自动贴底跟随', () => {
  let io: ReturnType<typeof installIOMock>;

  beforeEach(() => {
    io = installIOMock();
    Element.prototype.scrollTo = scrollTo;
    seedMessages();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    useStore.setState({ activeChatId: null, messagesByChat: {}, streamingByChat: {} });
  });

  it('发消息后自动滚到底部，显示新追加的 assistant 消息', () => {
    useStore.setState({
      messagesByChat: { 'chat-1': [{ id: 'm1', role: 'user', content: '你好', createdAt: 1 }] },
      streamingByChat: {},
    });
    const { container, rerender } = render(<Message />);
    const scroller = container.querySelector('.chat-scroller') as HTMLElement;
    mockScrollerSize(scroller, 500, 400);

    act(() => {
      useStore.setState({
        messagesByChat: {
          'chat-1': [
            { id: 'm1', role: 'user', content: '你好', createdAt: 1 },
            { id: 'm2', role: 'assistant', content: '', createdAt: 2 },
          ],
        },
        streamingByChat: { 'chat-1': { runId: 'r1', assistantId: 'm2' } },
      });
    });
    rerender(<Message />);

    expect(scroller.scrollTop).toBe(500);
  });

  it('流式 delta 增长时贴底跟随', () => {
    useStore.setState({
      messagesByChat: {
        'chat-1': [
          { id: 'm1', role: 'user', content: '你好', createdAt: 1 },
          { id: 'm2', role: 'assistant', content: 'a', createdAt: 2 },
        ],
      },
      streamingByChat: { 'chat-1': { runId: 'r1', assistantId: 'm2' } },
    });
    const { container, rerender } = render(<Message />);
    const scroller = container.querySelector('.chat-scroller') as HTMLElement;
    mockScrollerSize(scroller, 800, 400);
    act(() => {
      useStore.setState({
        messagesByChat: {
          'chat-1': [
            { id: 'm1', role: 'user', content: '你好', createdAt: 1 },
            { id: 'm2', role: 'assistant', content: 'abc', createdAt: 2 },
          ],
        },
      });
    });
    rerender(<Message />);

    expect(scroller.scrollTop).toBe(800);
  });

  it('用户向上滚离底部后，delta 不再强制拉回', () => {
    useStore.setState({
      messagesByChat: {
        'chat-1': [
          { id: 'm1', role: 'user', content: '你好', createdAt: 1 },
          { id: 'm2', role: 'assistant', content: 'a', createdAt: 2 },
        ],
      },
      streamingByChat: { 'chat-1': { runId: 'r1', assistantId: 'm2' } },
    });
    const { container, rerender } = render(<Message />);
    const scroller = container.querySelector('.chat-scroller') as HTMLElement;
    mockScrollerSize(scroller, 800, 400);

    // 模拟用户滚到顶部看历史（距底 400 > 48）
    scroller.scrollTop = 0;
    fireEvent.scroll(scroller);

    mockScrollerSize(scroller, 1000, 400);
    act(() => {
      useStore.setState({
        messagesByChat: {
          'chat-1': [
            { id: 'm1', role: 'user', content: '你好', createdAt: 1 },
            { id: 'm2', role: 'assistant', content: 'abc', createdAt: 2 },
          ],
        },
      });
    });
    rerender(<Message />);

    expect(scroller.scrollTop).toBe(0);
  });
});
