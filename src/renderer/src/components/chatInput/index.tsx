import React, { useState, useCallback } from 'react';
import { ArrowUp, ChevronDown, Mic, Plus, ShieldCheck } from 'lucide-react';
import { useStore } from '@/renderer/src/store';

interface ChatInputProps {
  onSend?: (content: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

/**
 * 视觉对齐设计稿：圆角卡片 + 上方输入区 + 下方工具栏。
 *
 * 工具栏里 `+`、`默认权限`、`麦克风` 以及模型名目前是**视觉占位**
 * （用 span 呈现，不冒充可点击按钮）：@ 引用、/ 技能、权限模式、
 * 语音输入等功能尚未实现，后续补功能时再把它们升级为真实控件。
 * 当前唯一真实交互是输入框与发送按钮，保留 IME 安全提交。
 */
const ChatInput: React.FC<ChatInputProps> = ({
  onSend,
  placeholder = '今天帮你做些什么？ @ 引用对话文件，/ 调用技能与指令',
  disabled = false,
}) => {
  const [content, setContent] = useState('');
  const config = useStore((s) => s.config);
  const modelLabel = config?.mock ? 'Mock' : config?.model || '未配置模型';

  const handleSend = useCallback(() => {
    const trimmed = content.trim();
    if (!trimmed || disabled) return;
    onSend?.(trimmed);
    setContent('');
  }, [content, disabled, onSend]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key !== 'Enter' || e.shiftKey) return;

      // 输入法合成期（中文/日文/韩文选字）的 Enter 是「确认候选词」，不是发送。
      // isComposing 是标准做法；keyCode===229 兜住个别浏览器的事件顺序问题。
      // 见 guides/forms/ime-safe-enter-submit.md
      const native = e.nativeEvent;
      if (native.isComposing || native.keyCode === 229) return;

      e.preventDefault();
      handleSend();
    },
    [handleSend],
  );

  return (
    <div className="px-4 pb-4 pt-1">
      <div className="rounded-2xl border border-separator bg-surface-secondary px-3 pt-3 pb-2.5 shadow-sm transition-colors focus-within:border-foreground/30">
        <textarea
          placeholder={placeholder}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          rows={2}
          aria-label="消息输入"
          className="w-full resize-none bg-transparent outline-none text-sm text-foreground placeholder:text-muted leading-relaxed max-h-48"
        />

        <div className="flex items-center justify-between mt-1">
          {/* 左侧视觉占位：加附件 / 权限模式（功能待补） */}
          <div className="flex items-center gap-3 text-muted" aria-hidden="true">
            <Plus size={18} />
            <span className="flex items-center gap-1 text-xs">
              <ShieldCheck size={15} />
              默认权限
              <ChevronDown size={13} />
            </span>
          </div>

          {/* 右侧：模型名 + 麦克风（视觉占位）与真实发送按钮 */}
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1 text-xs text-muted" aria-hidden="true">
              {modelLabel}
              <ChevronDown size={13} />
            </span>
            <span className="text-muted" aria-hidden="true">
              <Mic size={16} />
            </span>
            <button
              type="button"
              aria-label="发送消息"
              onClick={handleSend}
              disabled={!content.trim() || disabled}
              className="w-8 h-8 rounded-full bg-accent text-accent-foreground flex items-center justify-center hover:opacity-80 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ArrowUp size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatInput;
