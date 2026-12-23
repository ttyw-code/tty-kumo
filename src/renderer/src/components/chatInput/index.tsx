import React, { useState, useCallback } from 'react';
import { TextArea } from '@heroui/react';
import { Send } from 'lucide-react';

interface ChatInputProps {
  onSend?: (content: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

const ChatInput: React.FC<ChatInputProps> = ({
  onSend,
  placeholder = '问问Wayne',
  disabled = false,
}) => {
  const [content, setContent] = useState('');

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
    <div className="flex items-center gap-2 p-4 ">
      <TextArea
        placeholder={placeholder}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        fullWidth
        rows={2}
        className="resize-none place-content-center"
      />
      <button
        type="button"
        aria-label="发送消息"
        onClick={handleSend}
        disabled={!content.trim() || disabled}
        className="p-2.5 rounded-xl bg-accent text-accent-foreground hover:opacity-80 transition-opacity disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
      >
        <Send size={12} />
      </button>
    </div>
  );
};

export default ChatInput;
