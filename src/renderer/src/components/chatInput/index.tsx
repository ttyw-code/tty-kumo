import React, { useState, useCallback } from 'react';
import { ArrowUp, ChevronDown, Mic, Plus, ShieldCheck } from 'lucide-react';
import { useStore } from '@/renderer/src/store';

interface ChatInputProps {
  onSend?: (content: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

/** 占位日志统一前缀，后续补真实逻辑时便于全局清理 */
const PLACEHOLDER_TAG = '[ChatInput:placeholder]';

/**
 * 视觉对齐设计稿：圆角卡片 + 上方输入区 + 下方工具栏。
 *
 * 工具栏各控件目前是**可点击的 UI 占位**：点击只打印日志，暂无真实逻辑，
 * 后续按占位逐个替换（加附件 / 权限模式 / 模型切换 / 语音输入 / 斜杠技能）。
 * 输入框与发送按钮是真实交互，保留 IME 安全提交。
 */
const ChatInput: React.FC<ChatInputProps> = ({
  onSend,
  placeholder = '今天帮你做些什么？ @ 引用对话文件，/ 调用技能与指令',
  disabled = false,
}) => {
  const [content, setContent] = useState('');
  const config = useStore((s) => s.config);
  const modelLabel = config?.model || '未配置模型';

  const handleSend = useCallback(() => {
    const trimmed = content.trim();
    if (!trimmed || disabled) return;
    onSend?.(trimmed);
    setContent('');
  }, [content, disabled, onSend]);

  const handleChange = useCallback((value: string) => {
    // 输入 `/` 作为斜杠技能/指令的占位入口（见占位文案「/ 调用技能与指令」）
    if (value === '/' || (value.startsWith('/') && !content.startsWith('/'))) {
      console.log(`${PLACEHOLDER_TAG} 斜杠技能/指令：待实现`);
    }
    setContent(value);
  }, [content]);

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

  // 图标按钮点击区至少 24x24（WCAG 2.5.8），焦点用 :focus-visible 轮廓
  const placeholderButton =
    'inline-flex items-center justify-center min-w-6 min-h-6 rounded-md text-muted hover:text-foreground transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent';

  return (
    <div className="px-4 pb-4 pt-1">
      <div className="rounded-2xl border border-separator bg-surface-secondary px-3 pt-3 pb-2.5 shadow-sm transition-colors focus-within:border-foreground/30">
        <textarea
          placeholder={placeholder}
          value={content}
          onChange={(e) => handleChange(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          rows={2}
          spellCheck={false}
          aria-label="消息输入"
          className="w-full resize-none bg-transparent outline-none text-sm text-foreground placeholder:text-muted leading-relaxed max-h-48"
        />

        <div className="flex items-center justify-between mt-1">
          {/* 左侧：加附件 / 权限模式（可点击占位） */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="添加附件"
              title="添加附件（待实现）"
              onClick={() => console.log(`${PLACEHOLDER_TAG} 添加附件：待实现`)}
              className={placeholderButton}
            >
              <Plus size={18} />
            </button>
            <button
              type="button"
              aria-label="权限模式"
              title="权限模式（待实现）"
              onClick={() => console.log(`${PLACEHOLDER_TAG} 权限模式：待实现`)}
              className={`gap-1 text-xs ${placeholderButton}`}
            >
              <ShieldCheck size={15} />
              默认权限
              <ChevronDown size={13} />
            </button>
          </div>

          {/* 右侧：模型名 + 麦克风（可点击占位）与真实发送按钮 */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="切换模型"
              title="切换模型（待实现）"
              onClick={() => console.log(`${PLACEHOLDER_TAG} 切换模型：待实现，当前 ${modelLabel}`)}
              className={`gap-1 text-xs ${placeholderButton}`}
            >
              {modelLabel}
              <ChevronDown size={13} />
            </button>
            <button
              type="button"
              aria-label="语音输入"
              title="语音输入（待实现）"
              onClick={() => console.log(`${PLACEHOLDER_TAG} 语音输入：待实现`)}
              className={placeholderButton}
            >
              <Mic size={16} />
            </button>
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
