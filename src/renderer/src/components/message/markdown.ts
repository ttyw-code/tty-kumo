/**
 * 轻量、零依赖、安全的 Markdown 解析器。
 *
 * 输出的是结构化 AST，由 React 渲染成元素（文本自动转义），
 * 全程不使用 dangerouslySetInnerHTML —— AI 输出是不可信内容，
 * 天然免疫 XSS。见 guides/security/sanitize-untrusted-html.md。
 *
 * 支持：代码块（含流式未闭合）、标题、分割线、引用、有序/无序列表、
 * GFM 表格、行内代码、粗体、斜体、删除线、链接（仅安全协议）。
 */

export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'em'; children: InlineNode[] }
  | { type: 'del'; children: InlineNode[] }
  | { type: 'link'; text: string; href: string };

export type Block =
  | { type: 'code'; lang: string; value: string }
  | { type: 'heading'; level: number; children: InlineNode[] }
  | { type: 'hr' }
  | { type: 'quote'; lines: InlineNode[][] }
  | { type: 'ul'; items: InlineNode[][] }
  | { type: 'ol'; items: InlineNode[][] }
  | { type: 'table'; header: InlineNode[][]; rows: InlineNode[][][] }
  | { type: 'paragraph'; lines: InlineNode[][] };

const INLINE_TOKEN = /(`[^`]+`)|(\[([^\]]+)\]\(([^)]+)\))|(\*\*([^*]+)\*\*)|(~~([^~]+)~~)|(\*([^*]+)\*)/;

/** 仅允许安全的链接协议，其余（javascript:/data: 等）降级为纯文本 */
export function safeHref(raw: string): string | null {
  const href = raw.trim();
  if (/^https?:\/\//i.test(href) || /^mailto:/i.test(href)) return href;
  return null;
}

export function parseInline(text: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let rest = text;

  while (rest) {
    const m = INLINE_TOKEN.exec(rest);
    if (!m) {
      nodes.push({ type: 'text', value: rest });
      break;
    }
    if (m.index > 0) nodes.push({ type: 'text', value: rest.slice(0, m.index) });

    if (m[1]) {
      nodes.push({ type: 'code', value: m[1].slice(1, -1) });
    } else if (m[2]) {
      const href = safeHref(m[4]);
      if (href) nodes.push({ type: 'link', text: m[3], href });
      else nodes.push({ type: 'text', value: m[2] });
    } else if (m[5]) {
      nodes.push({ type: 'strong', children: parseInline(m[6]) });
    } else if (m[7]) {
      nodes.push({ type: 'del', children: parseInline(m[8]) });
    } else if (m[9]) {
      nodes.push({ type: 'em', children: parseInline(m[10]) });
    }
    rest = rest.slice(m.index + m[0].length);
  }
  return nodes;
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableDivider(line: string): boolean {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  const flushParagraph = (buf: string[]) => {
    if (buf.length === 0) return;
    blocks.push({ type: 'paragraph', lines: buf.map(parseInline) });
    buf.length = 0;
  };

  let para: string[] = [];

  while (i < lines.length) {
    const line = lines[i];

    // 代码块：```lang ... ```（流式未闭合时读到末尾）
    const fence = /^\s*```(\S*)\s*$/.exec(line);
    if (fence) {
      flushParagraph(para);
      const lang = fence[1] || '';
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        code.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // 跳过闭合 ```
      blocks.push({ type: 'code', lang, value: code.join('\n') });
      continue;
    }

    // 空行：结束当前段落
    if (line.trim() === '') {
      flushParagraph(para);
      i++;
      continue;
    }

    // 分割线
    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      flushParagraph(para);
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // 标题
    const heading = /^\s*(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph(para);
      blocks.push({
        type: 'heading',
        level: heading[1].length,
        children: parseInline(heading[2].trim()),
      });
      i++;
      continue;
    }

    // 表格：当前行含 | 且下一行是分隔行
    if (line.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
      flushParagraph(para);
      const header = splitTableRow(line).map(parseInline);
      i += 2;
      const rows: InlineNode[][][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]).map(parseInline));
        i++;
      }
      blocks.push({ type: 'table', header, rows });
      continue;
    }

    // 引用
    if (/^\s*>\s?/.test(line)) {
      flushParagraph(para);
      const quoteLines: InlineNode[][] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(parseInline(lines[i].replace(/^\s*>\s?/, '')));
        i++;
      }
      blocks.push({ type: 'quote', lines: quoteLines });
      continue;
    }

    // 无序列表
    if (/^\s*[-*+]\s+/.test(line)) {
      flushParagraph(para);
      const items: InlineNode[][] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(parseInline(lines[i].replace(/^\s*[-*+]\s+/, '')));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // 有序列表
    if (/^\s*\d+\.\s+/.test(line)) {
      flushParagraph(para);
      const items: InlineNode[][] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(parseInline(lines[i].replace(/^\s*\d+\.\s+/, '')));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // 普通段落行
    para.push(line);
    i++;
  }

  flushParagraph(para);
  return blocks;
}
