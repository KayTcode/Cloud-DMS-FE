import React from 'react';

interface AiMarkdownMessageProps {
  content: string;
}

/**
 * Render inline Markdown tokens (`**bold**`, `*italic*`, `` `code` ``) without HTML injection.
 * Unclosed delimiters remain plain text so partial streaming chunks render cleanly.
 */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let tokenIndex = 0;

  const pushPlain = (slice: string) => {
    if (!slice) return;
    const last = nodes[nodes.length - 1];
    if (typeof last === 'string') {
      nodes[nodes.length - 1] = last + slice;
    } else {
      nodes.push(slice);
    }
  };

  while (cursor < text.length) {
    if (text[cursor] === '`') {
      const close = text.indexOf('`', cursor + 1);
      if (close > cursor + 1) {
        nodes.push(
          <code
            key={`${keyPrefix}-c-${tokenIndex++}`}
            className="px-1 py-0.5 rounded bg-gray-200/80 text-gray-900 font-mono text-[12px]"
          >
            {text.slice(cursor + 1, close)}
          </code>
        );
        cursor = close + 1;
        continue;
      }
    }

    if (text.startsWith('**', cursor)) {
      const close = text.indexOf('**', cursor + 2);
      if (close > cursor + 2) {
        const inner = text.slice(cursor + 2, close);
        nodes.push(
          <strong key={`${keyPrefix}-b-${tokenIndex++}`} className="font-semibold text-gray-900">
            {renderInline(inner, `${keyPrefix}-b-${tokenIndex}`)}
          </strong>
        );
        cursor = close + 2;
        continue;
      }
    }

    if (text[cursor] === '*' && text[cursor + 1] !== '*' && text[cursor + 1] !== ' ') {
      const prevChar = cursor > 0 ? text[cursor - 1] : ' ';
      if (!/[A-Za-z0-9]/.test(prevChar)) {
        const close = text.indexOf('*', cursor + 1);
        if (close > cursor + 1 && text[close - 1] !== ' ' && text[close + 1] !== '*') {
          const inner = text.slice(cursor + 1, close);
          nodes.push(
            <em key={`${keyPrefix}-i-${tokenIndex++}`} className="italic">
              {inner}
            </em>
          );
          cursor = close + 1;
          continue;
        }
      }
    }

    const nextSpecial = findNextDelimiter(text, cursor + 1);
    pushPlain(text.slice(cursor, nextSpecial));
    cursor = nextSpecial;
  }

  return nodes;
}

function findNextDelimiter(text: string, from: number): number {
  let idx = text.length;
  for (const ch of ['`', '*']) {
    const pos = text.indexOf(ch, from);
    if (pos !== -1 && pos < idx) {
      idx = pos;
    }
  }
  return idx;
}

function renderParagraphLines(lines: string[], keyPrefix: string): React.ReactNode {
  return (
    <p key={keyPrefix} className="leading-relaxed">
      {lines.map((line, i) => (
        <React.Fragment key={`${keyPrefix}-l-${i}`}>
          {i > 0 && <br />}
          {renderInline(line, `${keyPrefix}-l-${i}`)}
        </React.Fragment>
      ))}
    </p>
  );
}

function collectListItems(
  lines: string[],
  startIndex: number,
  pattern: RegExp,
  ordered: boolean,
  listKey: string
): { node: React.ReactNode; nextIndex: number } {
  const items: string[] = [];
  let i = startIndex;
  while (i < lines.length && pattern.test(lines[i])) {
    items.push(lines[i].replace(pattern, ''));
    i++;
  }
  const ListTag = ordered ? 'ol' : 'ul';
  const listClass = ordered ? 'list-decimal pl-5 space-y-1' : 'list-disc pl-5 space-y-1';
  const node = (
    <ListTag key={listKey} className={listClass}>
      {items.map((item, idx) => (
        <li key={`${listKey}-${idx}`} className="leading-relaxed">
          {renderInline(item, `${listKey}-${idx}`)}
        </li>
      ))}
    </ListTag>
  );
  return { node, nextIndex: i };
}

/**
 * Lightweight, XSS-safe Markdown renderer for AI Notebook responses and streaming text.
 */
export const AiMarkdownMessage: React.FC<AiMarkdownMessageProps> = ({ content }) => {
  const normalized = content.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: React.ReactNode[] = [];

  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    if (line.trimStart().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre
          key={`code-${blockKey++}`}
          className="my-1.5 p-2.5 rounded-lg bg-gray-900 text-gray-100 text-xs font-mono overflow-x-auto"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // ATX headings (# .. ####)
    const headingMatch = line.match(/^\s{0,3}(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].trim();
      const cls =
        level <= 2
          ? 'font-semibold text-gray-900 text-sm mt-1.5'
          : 'font-semibold text-gray-900 text-[13px] mt-1';
      blocks.push(
        <div key={`h-${blockKey++}`} className={cls}>
          {renderInline(headingText, `h-${blockKey}`)}
        </div>
      );
      i++;
      continue;
    }

    // Unordered list (* , - , + )
    if (/^\s*[-*+]\s+/.test(line)) {
      const result = collectListItems(lines, i, /^\s*[-*+]\s+/, false, `ul-${blockKey++}`);
      blocks.push(result.node);
      i = result.nextIndex;
      continue;
    }

    // Ordered list (1. , 2. )
    if (/^\s*\d+\.\s+/.test(line)) {
      const result = collectListItems(lines, i, /^\s*\d+\.\s+/, true, `ol-${blockKey++}`);
      blocks.push(result.node);
      i = result.nextIndex;
      continue;
    }

    // Paragraph lines until blank line or next block syntax
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trimStart().startsWith('```') &&
      !/^\s{0,3}#{1,4}\s+/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push(renderParagraphLines(paraLines, `p-${blockKey++}`));
  }

  return <div className="space-y-2">{blocks}</div>;
};
