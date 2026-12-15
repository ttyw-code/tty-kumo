import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ChatInput from './index';

function renderInput(onSend = vi.fn()) {
  render(<ChatInput onSend={onSend} />);
  return { onSend, textarea: screen.getByRole('textbox') };
}

/** 模拟输入法合成期的 Enter（确认候选词） */
function composingEnter(textarea: HTMLElement): void {
  fireEvent.keyDown(textarea, {
    key: 'Enter',
    code: 'Enter',
    keyCode: 229,
    isComposing: true,
  });
}

describe('ChatInput 的 IME 安全提交', () => {
  it('合成期的 Enter 不发送消息', () => {
    const { onSend, textarea } = renderInput();
    fireEvent.change(textarea, { target: { value: '你好' } });

    composingEnter(textarea);

    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox')).toHaveValue('你好');
  });

  it('普通 Enter 照常发送', () => {
    const { onSend, textarea } = renderInput();
    fireEvent.change(textarea, { target: { value: 'hello' } });

    fireEvent.keyDown(textarea, { key: 'Enter', code: 'Enter' });

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith('hello');
  });

  it('Shift+Enter 不发送（留给换行）', () => {
    const { onSend, textarea } = renderInput();
    fireEvent.change(textarea, { target: { value: '第一行' } });

    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });

    expect(onSend).not.toHaveBeenCalled();
  });

  it('合成结束后再按 Enter 可以发送', () => {
    const { onSend, textarea } = renderInput();
    fireEvent.change(textarea, { target: { value: '你好' } });
    composingEnter(textarea);
    expect(onSend).not.toHaveBeenCalled();

    fireEvent.keyDown(textarea, { key: 'Enter', code: 'Enter' });

    expect(onSend).toHaveBeenCalledWith('你好');
  });

  it('发送按钮点击不受合成态影响', () => {
    const { onSend, textarea } = renderInput();
    fireEvent.change(textarea, { target: { value: '直接点按钮' } });

    fireEvent.click(screen.getByRole('button'));

    expect(onSend).toHaveBeenCalledWith('直接点按钮');
  });
});
