import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@heroui/react';
import { ArrowDown, Square } from 'lucide-react';
import { useStore } from '@/renderer/src/store';
import MarkdownView from './MarkdownView';

const Message: React.FC = () => {
  const activeChatId = useStore((s) => s.activeChatId);
  const messages = useStore((s) => (s.activeChatId ? s.messagesByChat[s.activeChatId] : undefined));
  const streaming = useStore((s) =>
    s.activeChatId ? s.streamingByChat[s.activeChatId] : undefined,
  );
  const stopStreaming = useStore((s) => s.stopStreaming);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const [showBackToBottom, setShowBackToBottom] = useState(false);

  const list = messages ?? [];
  const streamingId = streaming?.assistantId;
  const last = list[list.length - 1];
  // sentinel 只在有内容时渲染，所以依赖必须包含「是否有内容」：
  // 空会话发第一条消息时 activeChatId 不变，若只依赖它，observer 永远挂不上。
  const hasContent = list.length > 0 || !!streaming;

  // Electron 37 (Chromium 138) 不支持 container-type: scroll-state（需 144），
  // 按 guides/ui-atoms/scroll-position-aware-elements.md 的 IntersectionObserver
  // fallback：sentinel 位于列表末端，离开视口说明用户已向上滚离底部。
  useEffect(() => {
    setShowBackToBottom(false);
    const scroller = scrollerRef.current;
    const sentinel = sentinelRef.current;
    if (!scroller || !sentinel || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      ([entry]) => setShowBackToBottom(!entry.isIntersecting),
      { root: scroller },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [activeChatId, hasContent]);

  // 用户是否贴底：由滚动事件维护，供「自动跟随流式输出」判断。
  // 阈值 48px 容忍一点误差；用户主动向上滚离即停止跟随，不打断看历史。
  const handleScroll = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    atBottomRef.current =
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 48;
  }, []);

  // 切会话时重置为贴底，避免沿用上一个会话的滚动位置
  useEffect(() => {
    atBottomRef.current = true;
  }, [activeChatId]);

  // 消息变化（发消息 / 流式 delta / 工具调用）后自动贴底：
  // 只要用户没主动滚离，或刚发出自己的消息，就跟随到底。
  // 用 useLayoutEffect 在绘制前同步 scrollTop，避免闪烁；instant 跟得上高频 delta，
  // 也不与「回到底部」按钮的 smooth 滚动冲突。
  const lastContentLen = last?.content?.length ?? 0;
  const lastToolCount = last?.toolCalls?.length ?? 0;
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const userJustSent = last?.role === 'user';
    if (atBottomRef.current || userJustSent) {
      atBottomRef.current = true;
      scroller.scrollTop = scroller.scrollHeight;
    }
  }, [activeChatId, list.length, lastContentLen, lastToolCount, streamingId, last?.role]);

  const scrollToBottom = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    atBottomRef.current = true;
    // 尊重 prefers-reduced-motion（见 guides/ui-behaviors/motion.md）
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    scroller.scrollTo({
      top: scroller.scrollHeight,
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  }, []);

  // 按钮随滚动隐藏时，避免焦点掉回 body（指南第 4 步）：把焦点移回滚动容器
  useEffect(() => {
    if (
      !showBackToBottom &&
      document.activeElement instanceof HTMLElement &&
      document.activeElement.dataset.backToBottom === 'true'
    ) {
      scrollerRef.current?.focus();
    }
  }, [showBackToBottom]);

  return (
    <div className="relative flex-1 min-h-0">
      {/*
        常驻的状态播报区（见 guides/ui-components/skeleton.md）：
        必须在骨架出现前就存在于 DOM、初始为空，之后改文本才会被读屏播报；
        不随列表条件卸载。骨架本身对读屏隐藏，避免读到空占位。
      */}
      <p role="status" className="sr-only">
        {streaming ? '正在生成回复' : ''}
      </p>
      <div
        ref={scrollerRef}
        tabIndex={-1}
        onScroll={handleScroll}
        className="chat-scroller h-full overflow-y-auto p-4 outline-none"
      >
        {list.length === 0 && !streaming ? (
          <div className="h-full flex items-center justify-center">
            <p className="text-muted text-sm">问问 Wayne 任何问题</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3 max-w-3xl mx-auto pb-2">
            {list.map((msg) => (
              <div
                key={msg.id}
                // 长会话里跳过屏幕外消息的布局/渲染，降低流式输出时的长任务
                className={`flex [content-visibility:auto] [contain-intrinsic-size:auto_80px] ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  aria-busy={msg.id === streamingId ? 'true' : undefined}
                  className={`max-w-[80%] rounded-xl px-3 py-2 wrap-break-word text-sm ${
                    msg.role === 'user'
                      ? 'bg-accent text-accent-foreground'
                      : 'bg-surface-secondary text-foreground'
                  }`}
                >
                  {msg.role === 'assistant' ? (
                    // 首 token 未到、无工具调用、无错误/停止 → 骨架条占位
                    msg.id === streamingId &&
                    !msg.content &&
                    !msg.error &&
                    !msg.stopped &&
                    !(msg.toolCalls && msg.toolCalls.length > 0) ? (
                      <div className="thinking-skeleton" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                      </div>
                    ) : (
                      <MarkdownView
                        content={msg.content}
                        trailing={
                          msg.id === streamingId && msg.content ? (
                            <span className="thinking-dots" aria-hidden="true">
                              <span>·</span><span>·</span><span>·</span>
                            </span>
                          ) : undefined
                        }
                      />
                    )
                  ) : (
                    <div className="whitespace-pre-wrap">{msg.content}</div>
                  )}
                  {msg.stopped && (
                    <span className="block text-xs text-muted mt-1">（已停止）</span>
                  )}
                  {msg.error && (
                    <div className="text-xs text-danger mt-1">错误：{msg.error.message}</div>
                  )}
                  {msg.toolCalls && msg.toolCalls.length > 0 && (
                    <div className="flex flex-col gap-1 mt-1">
                      {msg.toolCalls.map((tc) => (
                        <div
                          key={tc.id}
                          className="text-xs text-muted bg-surface rounded-md px-2 py-1"
                        >
                          调用工具 {tc.name}({tc.args || '{}'})
                          {tc.result !== undefined ? (
                            <div className="mt-0.5 truncate">结果: {tc.result}</div>
                          ) : (
                            <span className="inline-block w-1.5 h-1.5 ml-1 rounded-full bg-accent animate-pulse motion-reduce:animate-none" />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {streaming && (
              <div className="flex justify-center">
                <Button size="sm" variant="secondary" onPress={stopStreaming}>
                  <Square size={12} /> 停止生成
                </Button>
              </div>
            )}

            {/* 列表末端的 sentinel：用于判断用户是否滚离底部 */}
            <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />
          </div>
        )}
      </div>

      <div className="absolute bottom-3 left-1/2 -translate-x-1/2">
        <Button
          data-back-to-bottom="true"
          size="sm"
          variant="secondary"
          isIconOnly
          aria-label="回到底部"
          onPress={scrollToBottom}
          className={`shadow-md transition-[opacity,translate] duration-200 motion-reduce:transition-none ${
            showBackToBottom && list.length > 0
              ? 'visible opacity-100 translate-y-0'
              : 'invisible opacity-0 translate-y-2'
          }`}
        >
          <ArrowDown size={16} />
        </Button>
      </div>
    </div>
  );
};

export default Message;
