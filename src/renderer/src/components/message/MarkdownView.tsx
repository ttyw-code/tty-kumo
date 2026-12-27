import React from 'react';
import { parseInline, parseMarkdown, type Block, type InlineNode } from './markdown';

/** 行内元素渲染：全部输出 React 文本节点，自动转义，无 innerHTML */
function renderInline(nodes: InlineNode[], keyPrefix = ''): React.ReactNode {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}${idx}`;
    switch (node.type) {
      case 'text':
        return <React.Fragment key={key}>{node.value}</React.Fragment>;
      case 'code':
        return (
          <code
            key={key}
            className="px-1 py-0.5 rounded bg-default-soft font-mono text-[0.85em] text-foreground"
          >
            {node.value}
          </code>
        );
      case 'strong':
        return <strong key={key} className="font-semibold text-foreground">{renderInline(node.children, key)}</strong>;
      case 'em':
        return <em key={key}>{renderInline(node.children, key)}</em>;
      case 'del':
        return <del key={key} className="text-muted">{renderInline(node.children, key)}</del>;
      case 'link':
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent underline underline-offset-2 hover:opacity-80"
          >
            {node.text}
          </a>
        );
    }
  });
}

/** trailing 为流式输出末尾指示（三个点），追加到最后一个块的最后一行末尾 */
function renderBlock(block: Block, idx: number, trailing?: React.ReactNode): React.ReactNode {
  const key = `b${idx}`;
  switch (block.type) {
    case 'code':
      return (
        <div key={key} className="my-2 rounded-lg overflow-hidden border border-separator">
          {block.lang && (
            <div className="px-3 py-1 text-[11px] font-mono text-muted bg-default-soft border-b border-separator">
              {block.lang}
            </div>
          )}
          <pre className="p-3 overflow-x-auto bg-default-soft text-[0.85em] leading-relaxed font-mono">
            <code>{block.value}</code>
          </pre>
          {trailing}
        </div>
      );

    case 'heading': {
      const sizes = ['text-lg', 'text-base', 'text-sm', 'text-sm', 'text-xs', 'text-xs'];
      const cls = `${sizes[block.level - 1]} font-semibold text-foreground ${
        block.level <= 2 ? 'mt-3 mb-1.5' : 'mt-2 mb-1'
      } leading-snug`;
      const content = renderInline(block.children, key);
      switch (block.level) {
        case 1: return <h1 key={key} className={cls}>{content}{trailing}</h1>;
        case 2: return <h2 key={key} className={cls}>{content}{trailing}</h2>;
        case 3: return <h3 key={key} className={cls}>{content}{trailing}</h3>;
        case 4: return <h4 key={key} className={cls}>{content}{trailing}</h4>;
        case 5: return <h5 key={key} className={cls}>{content}{trailing}</h5>;
        default: return <h6 key={key} className={cls}>{content}{trailing}</h6>;
      }
    }

    case 'hr':
      return (
        <React.Fragment key={key}>
          <hr className="my-3 border-separator" />
          {trailing}
        </React.Fragment>
      );

    case 'quote':
      return (
        <blockquote
          key={key}
          className="my-2 pl-3 border-l-2 border-separator text-muted flex flex-col gap-0.5"
        >
          {block.lines.map((line, li) => (
            <div key={li}>
              {renderInline(line, `${key}q${li}`)}
              {li === block.lines.length - 1 && trailing}
            </div>
          ))}
        </blockquote>
      );

    case 'ul':
      return (
        <ul key={key} className="my-1.5 pl-5 list-disc flex flex-col gap-1">
          {block.items.map((item, li) => (
            <li key={li}>
              {renderInline(item, `${key}u${li}`)}
              {li === block.items.length - 1 && trailing}
            </li>
          ))}
        </ul>
      );

    case 'ol':
      return (
        <ol key={key} className="my-1.5 pl-5 list-decimal flex flex-col gap-1">
          {block.items.map((item, li) => (
            <li key={li}>
              {renderInline(item, `${key}o${li}`)}
              {li === block.items.length - 1 && trailing}
            </li>
          ))}
        </ol>
      );

    case 'table':
      return (
        <React.Fragment key={key}>
          <div className="my-2 overflow-x-auto">
            <table className="border-collapse text-xs">
              <thead>
                <tr className="bg-default-soft">
                  {block.header.map((cell, ci) => (
                    <th key={ci} className="border border-separator px-2 py-1 text-left font-semibold">
                      {renderInline(cell, `${key}h${ci}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((cell, ci) => (
                      <td key={ci} className="border border-separator px-2 py-1">
                        {renderInline(cell, `${key}r${ri}c${ci}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {trailing}
        </React.Fragment>
      );

    case 'paragraph':
      // <p> 内只允许 phrasing content，不能嵌 <div>（会触发 React 嵌套校验错误）。
      // 多行用 <br /> 分隔，保持语义合法；trailing 是 <span>，属 phrasing content。
      return (
        <p key={key} className="my-1.5">
          {block.lines.map((line, li) => (
            <React.Fragment key={li}>
              {li > 0 && <br />}
              {renderInline(line, `${key}p${li}`)}
              {li === block.lines.length - 1 && trailing}
            </React.Fragment>
          ))}
        </p>
      );
  }
}

interface MarkdownViewProps {
  content: string;
  /** 流式输出末尾指示，渲染在最后一行末尾；非流式时不传 */
  trailing?: React.ReactNode;
}

/** 将 AI 回复的结构化内容按格式呈现；纯文本会作为单段落正常显示 */
const MarkdownView: React.FC<MarkdownViewProps> = ({ content, trailing }) => {
  const blocks = parseMarkdown(content);
  return (
    <div className="break-words">
      {blocks.map((block, idx) =>
        renderBlock(block, idx, idx === blocks.length - 1 ? trailing : undefined),
      )}
    </div>
  );
};

export default MarkdownView;
