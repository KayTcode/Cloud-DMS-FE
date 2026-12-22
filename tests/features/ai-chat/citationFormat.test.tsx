import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  extractCitedIndices,
  formatCitationLocation,
  normalizeLegacyCitations,
} from '@/features/ai-chat/utils/citationFormat';
import { AiMarkdownMessage } from '@/features/ai-chat/components/AiMarkdownMessage';
import type { AiCitationDto } from '@/features/ai-chat/types/aiChat.types';

const SAMPLE_CITATIONS: AiCitationDto[] = [
  {
    fileId: 'f-1',
    fileName: '04_bien_ban_hop_trien_khai.docx',
    location: '04_bien_ban_hop_trien_khai.docx#paragraph:1-5',
    chunkOrdinal: 0,
    excerpt: 'Cuộc họp thống nhất triển khai giai đoạn 1 vào ngày 30/06.',
  },
  {
    fileId: 'f-2',
    fileName: 'HopDong.pdf',
    location: 'page:2 -> page:4',
    chunkOrdinal: 1,
    excerpt: 'Thời hạn thanh toán là 30 ngày.',
  },
];

describe('citationFormat', () => {
  it('formatCitationLocation removes redundant filename prefix and humanizes labels', () => {
    expect(
      formatCitationLocation(
        '04_bien_ban_hop_trien_khai.docx',
        '04_bien_ban_hop_trien_khai.docx#paragraph:1-5',
      ),
    ).toBe('Đoạn 1-5');

    expect(
      formatCitationLocation(
        '04_bien_ban_hop_trien_khai.docx',
        '04_bien_ban_hop_trien_khai.docx#paragraph:1-5 -> 04_bien_ban_hop_trien_khai.docx#paragraph:6-9',
      ),
    ).toBe('Đoạn 1-9');

    expect(formatCitationLocation('HopDong.pdf', 'page:2 -> page:4')).toBe('Trang 2-4');
    expect(
      formatCitationLocation('BaoCao.xlsx', 'BaoCao.xlsx#xl/worksheets/sheet1.xml:rows:2-10'),
    ).toBe('Sheet 1, dòng 2-10');
    expect(formatCitationLocation('Slide.pptx', 'ppt/slides/slide3.xml')).toBe('Slide 3');
    expect(formatCitationLocation('Doc.pdf', 'metadata')).toBe('Thông tin mô tả');
    expect(formatCitationLocation('Doc.txt', 'chunk:0')).toBe('Phần 1');
    expect(formatCitationLocation('Pack.zip', 'sub/a.docx#paragraph:2-3')).toBe(
      'sub/a.docx · Đoạn 2-3',
    );
  });

  it('normalizeLegacyCitations converts raw [file | Vị trí: ...] to [n] outside code spans', () => {
    const legacy =
      'Nội dung chính [04_bien_ban_hop_trien_khai.docx | Vị trí: 04_bien_ban_hop_trien_khai.docx#paragraph:1-5]. Code `[04_bien_ban_hop_trien_khai.docx | Vị trí: x]` giữ nguyên.';
    const out = normalizeLegacyCitations(legacy, SAMPLE_CITATIONS);
    expect(out).toBe(
      'Nội dung chính [1]. Code `[04_bien_ban_hop_trien_khai.docx | Vị trí: x]` giữ nguyên.',
    );
  });

  it('extractCitedIndices collects unique cited 0-based indices outside code', () => {
    const content = 'Ý A [2], ý B [1] và [2]. Bỏ qua `[1]` và [99].';
    expect(extractCitedIndices(content, SAMPLE_CITATIONS)).toEqual([1, 0]);
  });
});

describe('AiMarkdownMessage citations', () => {
  it('renders [1] as clickable badge button and ignores out-of-range or code citations', () => {
    const onSelect = vi.fn();
    render(
      <AiMarkdownMessage
        content={'Kết luận giai đoạn 1 [1] và điều khoản [2]. Mã `[1]` cùng [9].'}
        citations={SAMPLE_CITATIONS}
        onSelectCitation={onSelect}
      />,
    );

    const btn1 = screen.getByRole('button', {
      name: /Nguồn 1: 04_bien_ban_hop_trien_khai\.docx · Đoạn 1-5/i,
    });
    const btn2 = screen.getByRole('button', {
      name: /Nguồn 2: HopDong\.pdf · Trang 2-4/i,
    });

    fireEvent.click(btn1);
    expect(onSelect).toHaveBeenCalledWith(0);

    fireEvent.click(btn2);
    expect(onSelect).toHaveBeenCalledWith(1);

    // Out-of-range [9] stays plain text, not a button
    expect(screen.queryByRole('button', { name: /Nguồn 9/i })).toBeNull();
  });

  it('normalizes legacy inline citation text into interactive badge', () => {
    const onSelect = vi.fn();
    render(
      <AiMarkdownMessage
        content="Mốc triển khai [04_bien_ban_hop_trien_khai.docx | Vị trí: 04_bien_ban_hop_trien_khai.docx#paragraph:1-5]."
        citations={SAMPLE_CITATIONS}
        onSelectCitation={onSelect}
      />,
    );

    const btn1 = screen.getByRole('button', {
      name: /Nguồn 1: 04_bien_ban_hop_trien_khai\.docx · Đoạn 1-5/i,
    });
    expect(btn1).toBeTruthy();
    expect(screen.queryByText(/#paragraph:1-5/)).toBeNull();
  });
});
