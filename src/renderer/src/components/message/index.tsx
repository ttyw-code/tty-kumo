import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  const [showBackToBottom, setShowBackToBottom] = useState(false);

  const list = messages ?? [];
  const streamingId = streaming?.assistantId;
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

  const scrollToBottom = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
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
      <div ref={scrollerRef} tabIndex={-1} className="chat-scroller h-full overflow-y-auto p-4 outline-none">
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
                  className={`max-w-[80%] rounded-xl px-3 py-2 wrap-break-word text-sm ${
                    msg.role === 'user'
                      ? 'bg-accent text-accent-foreground'
                      : 'bg-surface-secondary text-foreground'
                  }`}
                >
                  {msg.role === 'assistant' ? (
                    <MarkdownView
                      content={
                        msg.content ||
                        (!msg.error && !msg.stopped ? '\u200b' : '')
                      }
                    />
                  ) : (
                    <div className="whitespace-pre-wrap">{msg.content}</div>
                  )}
                  {msg.id === streamingId && (
                    <span className="inline-block w-2 h-4 ml-0.5 align-text-bottom bg-foreground/60 animate-pulse" />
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
                            <span className="inline-block w-1.5 h-1.5 ml-1 rounded-full bg-accent animate-pulse" />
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
                  <Square size={14} /> 停止生成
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
