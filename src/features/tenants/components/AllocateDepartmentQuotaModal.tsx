import React from 'react';
import { X, HardDrive } from 'lucide-react';
import { Department } from '@/features/tenants/types';
import { DepartmentQuotaByProviderPanel } from './DepartmentQuotaByProviderPanel';

interface AllocateDepartmentQuotaModalProps {
  isOpen: boolean;
  onClose: () => void;
  department: Department | null;
}

export const AllocateDepartmentQuotaModal: React.FC<AllocateDepartmentQuotaModalProps> = ({
  isOpen,
  onClose,
  department,
}) => {
  if (!isOpen || !department) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center">
              <HardDrive className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Cấp Quota Lưu Trữ Phòng Ban</h3>
              <p className="text-[11px] text-slate-500">{department.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body — Theo nguồn lưu trữ */}
        <div className="p-5">
          <DepartmentQuotaByProviderPanel department={department} onClose={onClose} />
        </div>
      </div>
    </div>
  );
};
