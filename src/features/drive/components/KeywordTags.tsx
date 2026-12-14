import React from 'react';

export const splitKeywords = (keywords?: string | null): string[] =>
  [...new Set((keywords ?? '').split(',').map(value => value.trim()).filter(Boolean))];

export function KeywordTags({ keywords }: { keywords?: string | null }) {
  const tags = splitKeywords(keywords);
  if (!tags.length) return null;
  return <div aria-label="Từ khóa" className="mt-1.5 flex flex-wrap items-center gap-1">
    {tags.slice(0, 3).map(tag => <span key={tag} title={tag}
      className="max-w-32 truncate rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">{tag}</span>)}
    {tags.length > 3 && <span className="text-[10px] text-slate-400" title={tags.slice(3).join(', ')}>+{tags.length - 3}</span>}
  </div>;
}
