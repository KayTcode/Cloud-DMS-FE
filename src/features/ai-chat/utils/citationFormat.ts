import type { AiCitationDto } from '../types/aiChat.types';

const SHEET_ROW_RE = /^(?:xl\/worksheets\/)?sheet(\d+)\.xml:rows?:(\d+(?:-\d+)?)$/i;
const SLIDE_RE = /^(?:ppt\/slides\/)?slide(\d+)\.xml$/i;
const PARA_RE = /^paragraph:(\d+(?:-\d+)?)$/i;
const PAGE_RE = /^page:(\d+(?:-\d+)?)$/i;
const CHUNK_RE = /^chunk:(\d+)$/i;
const CHUNKS_RE = /^chunks:(\d+)\.\.(\d+)$/i;
const RANGE_PREFIX_RE = /^(Đoạn|Trang|Phần)\s+(\d+)(?:-(\d+))?$/;

function humanizeLocationToken(token: string): string {
  const raw = token.trim();
  if (!raw) return '';
  const low = raw.toLowerCase();
  if (low === 'metadata') return 'Thông tin mô tả';
  if (low === 'text') return 'Nội dung';

  const para = raw.match(PARA_RE);
  if (para) return `Đoạn ${para[1]}`;

  const page = raw.match(PAGE_RE);
  if (page) return `Trang ${page[1]}`;

  const sheet = raw.match(SHEET_ROW_RE);
  if (sheet) return `Sheet ${sheet[1]}, dòng ${sheet[2]}`;

  const slide = raw.match(SLIDE_RE);
  if (slide) return `Slide ${slide[1]}`;

  const chunk = raw.match(CHUNK_RE);
  if (chunk) return `Phần ${Number(chunk[1]) + 1}`;

  const chunks = raw.match(CHUNKS_RE);
  if (chunks) return `Phần ${Number(chunks[1]) + 1}-${Number(chunks[2]) + 1}`;

  return raw;
}

function stripRedundantFilePrefix(fileName: string, part: string): string {
  const trimmed = part.trim();
  const fileClean = fileName.trim();
  const hashIndex = trimmed.indexOf('#');

  if (hashIndex === -1) {
    if (trimmed.toLowerCase() === fileClean.toLowerCase()) return '';
    return humanizeLocationToken(trimmed);
  }

  const prefixClean = trimmed.slice(0, hashIndex).trim();
  const suffixHuman = humanizeLocationToken(trimmed.slice(hashIndex + 1));
  const prefixBase = prefixClean.split('/').pop() ?? prefixClean;

  if (
    prefixClean.toLowerCase() === fileClean.toLowerCase() ||
    prefixBase.toLowerCase() === fileClean.toLowerCase() ||
    fileClean.toLowerCase().endsWith(`(${prefixClean.toLowerCase()})`)
  ) {
    return suffixHuman;
  }

  return suffixHuman ? `${prefixClean} · ${suffixHuman}` : prefixClean;
}

/**
 * Chuyển chuỗi vị trí kỹ thuật (vd: `04_bien_ban.docx#paragraph:1-5`)
 * sang nhãn tiếng Việt gọn đẹp (`Đoạn 1-5`), không lặp tên tệp.
 */
export function formatCitationLocation(fileName: string, location?: string | null): string {
  const raw = (location ?? '').trim();
  if (!raw) return '';

  const arrowIdx = raw.indexOf(' -> ');
  if (arrowIdx !== -1) {
    const first = stripRedundantFilePrefix(fileName, raw.slice(0, arrowIdx));
    const last = stripRedundantFilePrefix(fileName, raw.slice(arrowIdx + 4));
    if (!first) return last;
    if (!last || first === last) return first;

    const m1 = first.match(RANGE_PREFIX_RE);
    const m2 = last.match(RANGE_PREFIX_RE);
    if (m1 && m2 && m1[1] === m2[1]) {
      const startNum = m1[2];
      const endNum = m2[3] || m2[2];
      return startNum === endNum ? `${m1[1]} ${startNum}` : `${m1[1]} ${startNum}-${endNum}`;
    }
    return `${first} – ${last}`;
  }

  return stripRedundantFilePrefix(fileName, raw);
}

/**
 * Chuyển các chuỗi trích dẫn thô của tin nhắn cũ trong DB
 * (vd: `[04_bien_ban.docx | Vị trí: 04_bien_ban.docx#paragraph:1-5]`)
 * về chỉ số `[n]` tương ứng nếu khớp với `citations`, bỏ qua các khối code.
 */
export function normalizeLegacyCitations(content: string, citations?: AiCitationDto[]): string {
  if (!content || !citations || citations.length === 0) return content;
  if (!content.includes('|')) return content;

  const segments = content.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return segments
    .map((segment, idx) => {
      // Giữ nguyên các phần code (index lẻ do capturing group)
      if (idx % 2 === 1) return segment;
      return segment.replace(/\[([^\[\]\n|]{1,200})\|([^\[\]\n]{1,300})\]/g, (full, rawFile, rawLoc) => {
        const filePart = String(rawFile).replace(/^Nguồn:\s*/i, '').trim().toLowerCase();
        const locPart = String(rawLoc).replace(/^Vị trí:\s*/i, '').trim().toLowerCase();
        if (!filePart) return full;

        // Ưu tiên khớp cả fileName và location
        let matchIdx = citations.findIndex((c) => {
          const cFile = c.fileName.trim().toLowerCase();
          const cLoc = (c.location ?? '').trim().toLowerCase();
          return cFile === filePart && (cLoc === locPart || (locPart.length > 0 && cLoc.includes(locPart)));
        });

        // Fallback: khớp theo fileName nếu location đã bị rút gọn/đổi format
        if (matchIdx === -1) {
          matchIdx = citations.findIndex((c) => c.fileName.trim().toLowerCase() === filePart);
        }

        return matchIdx !== -1 ? `[${matchIdx + 1}]` : full;
      });
    })
    .join('');
}

/**
 * Trích danh sách chỉ số 0-based của các nguồn `[n]` thực sự được AI nhắc trong câu trả lời
 * (bỏ qua code block và inline code).
 */
export function extractCitedIndices(content: string, citations?: AiCitationDto[]): number[] {
  if (!content || !citations || citations.length === 0) return [];
  const normalized = normalizeLegacyCitations(content, citations);
  const segments = normalized.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  const seen = new Set<number>();
  const result: number[] = [];

  for (let i = 0; i < segments.length; i += 2) {
    const matches = segments[i].matchAll(/\[(\d{1,2})\]/g);
    for (const m of matches) {
      const n = Number(m[1]);
      if (n >= 1 && n <= citations.length) {
        const zeroIdx = n - 1;
        if (!seen.has(zeroIdx)) {
          seen.add(zeroIdx);
          result.push(zeroIdx);
        }
      }
    }
  }

  return result;
}
