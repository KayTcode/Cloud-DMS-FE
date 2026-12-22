import React from 'react';
import type { AiCitationDto } from '../types/aiChat.types';
import { formatCitationLocation, normalizeLegacyCitations } from '../utils/citationFormat';

interface AiMarkdownMessageProps {
  content: string;
  citations?: AiCitationDto[];
  activeCitationIndex?: number | null;
  onSelectCitation?: (index: number) => void;
}

interface InlineRenderContext {
  citations?: AiCitationDto[];
  activeCitationIndex?: number | null;
  onSelectCitation?: (index: number) => void;
}

/**
 * Render inline Markdown tokens (`**bold**`, `*italic*`, `` `code` ``, `[1]` citations) without HTML injection.
 * Unclosed delimiters remain plain text so partial streaming chunks render cleanly.
 */
function renderInline(
  text: string,
  keyPrefix: string,
  ctx: InlineRenderContext,
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let tokenIndex = 0;
  const hasCitations = Boolean(ctx.citations && ctx.citations.length > 0);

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

    if (hasCitations && text[cursor] === '[') {
      const match = text.slice(cursor).match(/^\[(\d{1,2})\]/);
      if (match) {
        const num = Number(match[1]);
        const citations = ctx.citations!;
        if (num >= 1 && num <= citations.length) {
          const zeroIdx = num - 1;
          const cite = citations[zeroIdx];
          const cleanLoc = formatCitationLocation(cite.fileName, cite.location);
          const tooltip = cleanLoc ? `${cite.fileName} · ${cleanLoc}` : cite.fileName;
          const isActive = ctx.activeCitationIndex === zeroIdx;

          nodes.push(
            <button
              key={`${keyPrefix}-cite-${tokenIndex++}`}
              type="button"
              title={tooltip}
              aria-label={`Nguồn ${num}: ${tooltip}`}
              onClick={() => ctx.onSelectCitation?.(zeroIdx)}
              className={`inline-flex items-center justify-center align-baseline mx-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-semibold leading-none transition-colors cursor-pointer ${
                isActive
                  ? 'bg-indigo-600 text-white ring-2 ring-indigo-200'
                  : 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200'
              }`}
            >
              {num}
            </button>
          );
          cursor += match[0].length;
          continue;
        }
      }
    }

    if (text.startsWith('**', cursor)) {
      const close = text.indexOf('**', cursor + 2);
      if (close > cursor + 2) {
        const inner = text.slice(cursor + 2, close);
        nodes.push(
          <strong key={`${keyPrefix}-b-${tokenIndex++}`} className="font-semibold text-gray-900">
            {renderInline(inner, `${keyPrefix}-b-${tokenIndex}`, ctx)}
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

    const nextSpecial = findNextDelimiter(text, cursor + 1, hasCitations);
    pushPlain(text.slice(cursor, nextSpecial));
    cursor = nextSpecial;
  }

  return nodes;
}

function findNextDelimiter(text: string, from: number, includeBrackets: boolean): number {
  let idx = text.length;
  const delimiters = includeBrackets ? ['`', '*', '['] : ['`', '*'];
  for (const ch of delimiters) {
    const pos = text.indexOf(ch, from);
    if (pos !== -1 && pos < idx) {
      idx = pos;
    }
  }
  return idx;
}

function renderParagraphLines(
  lines: string[],
  keyPrefix: string,
  ctx: InlineRenderContext,
): React.ReactNode {
  return (
    <p key={keyPrefix} className="leading-relaxed">
      {lines.map((line, i) => (
        <React.Fragment key={`${keyPrefix}-l-${i}`}>
          {i > 0 && <br />}
          {renderInline(line, `${keyPrefix}-l-${i}`, ctx)}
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
  listKey: string,
  ctx: InlineRenderContext,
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
          {renderInline(item, `${listKey}-${idx}`, ctx)}
        </li>
      ))}
    </ListTag>
  );
  return { node, nextIndex: i };
}

/**
 * Lightweight, XSS-safe Markdown renderer for AI Notebook responses and streaming text.
 */
export const AiMarkdownMessage: React.FC<AiMarkdownMessageProps> = ({
  content,
  citations,
  activeCitationIndex,
  onSelectCitation,
}) => {
  const cleaned = normalizeLegacyCitations(content, citations);
  const normalized = cleaned.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: React.ReactNode[] = [];
  const ctx: InlineRenderContext = { citations, activeCitationIndex, onSelectCitation };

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
          {renderInline(headingText, `h-${blockKey}`, ctx)}
        </div>
      );
      i++;
      continue;
    }

    // Unordered list (* , - , + )
    if (/^\s*[-*+]\s+/.test(line)) {
      const result = collectListItems(lines, i, /^\s*[-*+]\s+/, false, `ul-${blockKey++}`, ctx);
      blocks.push(result.node);
      i = result.nextIndex;
      continue;
    }

    // Ordered list (1. , 2. )
    if (/^\s*\d+\.\s+/.test(line)) {
      const result = collectListItems(lines, i, /^\s*\d+\.\s+/, true, `ol-${blockKey++}`, ctx);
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
    blocks.push(renderParagraphLines(paraLines, `p-${blockKey++}`, ctx));
  }

  return <div className="space-y-2">{blocks}</div>;
};
