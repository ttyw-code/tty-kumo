import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ChatInput from '@/renderer/src/components/chatInput';
import { useStore } from '@/renderer/src/store';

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

    fireEvent.click(screen.getByRole('button', { name: '发送消息' }));

    expect(onSend).toHaveBeenCalledWith('直接点按钮');
  });
});

describe('ChatInput 工具栏占位按钮', () => {
  it('各占位控件都是可点击按钮，点击打印占位日志', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    renderInput();

    const cases: Array<[string, string]> = [
      ['添加附件', '添加附件'],
      ['权限模式', '权限模式'],
      ['切换模型', '切换模型'],
      ['语音输入', '语音输入'],
    ];
    for (const [label, keyword] of cases) {
      log.mockClear();
      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(log).toHaveBeenCalledTimes(1);
      expect(log.mock.calls[0][0]).toContain('[ChatInput:placeholder]');
      expect(log.mock.calls[0][0]).toContain(keyword);
    }
    log.mockRestore();
  });

  it('输入斜杠命令时打印占位日志，且仍正常输入', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { textarea } = renderInput();

    fireEvent.change(textarea, { target: { value: '/' } });

    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toContain('[ChatInput:placeholder]');
    expect(log.mock.calls[0][0]).toContain('斜杠');
    expect(textarea).toHaveValue('/');
    log.mockRestore();
  });

  it('按当前配置显示模型名', () => {
    useStore.setState({ config: { baseUrl: 'https://x', model: 'glm-4.7', hasKey: true } });
    renderInput();
    expect(screen.getByRole('button', { name: '切换模型' })).toHaveTextContent('glm-4.7');
    useStore.setState({ config: null });
  });
});
