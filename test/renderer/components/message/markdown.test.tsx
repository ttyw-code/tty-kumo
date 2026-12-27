import { describe, it, expect } from 'vitest';
import { parseMarkdown, parseInline, safeHref } from '@/renderer/src/components/message/markdown';
import { render, screen } from '@testing-library/react';
import MarkdownView from '@/renderer/src/components/message/MarkdownView';

describe('safeHref', () => {
  it('放行 http/https/mailto，拦截 javascript: 与 data:', () => {
    expect(safeHref('https://example.com')).toBe('https://example.com');
    expect(safeHref('http://a.b')).toBe('http://a.b');
    expect(safeHref('mailto:a@b.c')).toBe('mailto:a@b.c');
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref('data:text/html,<script>')).toBeNull();
  });
});

describe('parseMarkdown', () => {
  it('识别标题、分割线、引用、列表', () => {
    const blocks = parseMarkdown('# 标题\n\n---\n\n> 引用\n\n- 一\n- 二\n\n1. 甲\n2. 乙');
    expect(blocks.map((b) => b.type)).toEqual([
      'heading', 'hr', 'quote', 'ul', 'ol',
    ]);
    expect(blocks[0]).toMatchObject({ level: 1 });
    expect(blocks[3]).toMatchObject({ items: [[{ type: 'text', value: '一' }], [{ type: 'text', value: '二' }]] });
  });

  it('识别代码块与语言，流式未闭合时读到末尾', () => {
    const closed = parseMarkdown('```js\nconst a = 1\n```');
    expect(closed[0]).toEqual({ type: 'code', lang: 'js', value: 'const a = 1' });

    const unclosed = parseMarkdown('```ts\nconst b = 2');
    expect(unclosed[0]).toEqual({ type: 'code', lang: 'ts', value: 'const b = 2' });
  });

  it('识别 GFM 表格', () => {
    const blocks = parseMarkdown('| 名称 | 值 |\n| --- | --- |\n| A | 1 |');
    expect(blocks[0].type).toBe('table');
    if (blocks[0].type === 'table') {
      expect(blocks[0].rows).toHaveLength(1);
      expect(blocks[0].header).toHaveLength(2);
    }
  });

  it('行内解析代码、粗体、斜体、删除线、安全链接', () => {
    const nodes = parseInline('用 `code` 和 **粗** *斜* ~~删~~ [链](https://a.b)');
    expect(nodes.map((n) => n.type)).toEqual([
      'text', 'code', 'text', 'strong', 'text', 'em', 'text', 'del', 'text', 'link',
    ]);
  });
});

describe('MarkdownView 渲染与安全', () => {
  it('不同内容渲染为不同 HTML 元素', () => {
    const { container } = render(
      <MarkdownView content={'# 标题\n\n**加粗** 与 `行内代码`\n\n- 项目一\n\n```js\nlet x = 1\n```'} />,
    );
    expect(container.querySelector('h1')).toHaveTextContent('标题');
    expect(container.querySelector('strong')).toHaveTextContent('加粗');
    expect(container.querySelector('code')).toBeInTheDocument();
    expect(container.querySelector('ul li')).toHaveTextContent('项目一');
    expect(container.querySelector('pre')).toHaveTextContent('let x = 1');
  });

  it('原始 HTML 与危险链接不会被执行', () => {
    const { container } = render(
      <MarkdownView content={'<script>alert(1)</script>\n\n[点我](javascript:alert(1))'} />,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    expect(container).toHaveTextContent('<script>alert(1)</script>');
    expect(container).toHaveTextContent('点我');
  });

  it('纯文本按段落正常显示，不丢内容', () => {
    const { container } = render(<MarkdownView content={'第一行\n第二行'} />);
    expect(container.querySelector('p')).toHaveTextContent('第一行');
    expect(container.querySelector('p')).toHaveTextContent('第二行');
  });

  it('多行段落不在 <p> 内嵌 <div>（HTML 嵌套合法，无 React 校验错误）', () => {
    const { container } = render(<MarkdownView content={'第一行\n第二行'} />);
    const p = container.querySelector('p');
    expect(p).not.toBeNull();
    expect(p?.querySelector('div')).toBeNull();
    expect(p?.querySelector('br')).not.toBeNull();
  });

  it('trailing 只追加到最后一个块的最后一行末尾', () => {
    const dots = <span className="thinking-dots" aria-hidden="true">···</span>;
    const { container } = render(
      <MarkdownView content={'# 标题\n\n第一段\n\n- 甲\n- 乙'} trailing={dots} />,
    );
    const allDots = container.querySelectorAll('.thinking-dots');
    expect(allDots).toHaveLength(1);
    // 最后一个块是无序列表，点应在最后一个 li 内
    expect(container.querySelector('ul li:last-child .thinking-dots')).not.toBeNull();
  });

  it('无 trailing 时不渲染任何点', () => {
    const { container } = render(<MarkdownView content={'正文'} />);
    expect(container.querySelector('.thinking-dots')).toBeNull();
  });
});
