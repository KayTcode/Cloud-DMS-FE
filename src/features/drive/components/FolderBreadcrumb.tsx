import React from 'react';
import { ChevronRight, FolderUp } from 'lucide-react';
import { BreadcrumbItem } from '../types/folder.types';

interface FolderBreadcrumbProps {
  rootLabel?: string;
  breadcrumb: BreadcrumbItem[];
  onNavigate: (id: string | null) => void;
  parentDropTarget?: { folderId: string | null; highlighted: boolean; props: React.HTMLAttributes<HTMLElement> };
}

export const FolderBreadcrumb: React.FC<FolderBreadcrumbProps> = ({ breadcrumb, onNavigate, rootLabel = 'Drive của tôi', parentDropTarget }) => {
  return (
    <div className="flex items-center gap-1 text-xs overflow-x-auto whitespace-nowrap py-1">
      {parentDropTarget && <button type="button" aria-label="Thư mục cha" title="Thả tệp để di chuyển lên một cấp"
        {...parentDropTarget.props} onClick={() => onNavigate(parentDropTarget.folderId)}
        className={`mr-2 inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-2 font-medium ${parentDropTarget.highlighted ? 'border-blue-500 bg-blue-50 text-blue-700 ring-2 ring-blue-300' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
        <FolderUp className="h-4 w-4" /> .. / Thư mục cha
      </button>}
      <button
        onClick={() => onNavigate(null)}
        className={`font-semibold transition-colors cursor-pointer shrink-0 ${
          breadcrumb.length === 0
            ? 'text-slate-900'
            : 'text-blue-600 hover:text-blue-800 hover:underline'
        }`}
      >
        {rootLabel}
      </button>
      {breadcrumb.map((item, index) => {
        const isLast = index === breadcrumb.length - 1;
        return (
          <React.Fragment key={item.id}>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            {isLast ? (
              <span className="font-semibold text-slate-900 shrink-0">{item.name}</span>
            ) : (
              <button
                onClick={() => onNavigate(item.id)}
                className="font-semibold text-blue-600 hover:text-blue-800 hover:underline transition-colors cursor-pointer shrink-0"
              >
                {item.name}
              </button>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};
