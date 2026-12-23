import React from 'react';
import { Building2 } from 'lucide-react';
import { TenantInfo } from '@/features/tenants/types';

interface TenantBannerProps {
  tenant: TenantInfo;
  onSuspendToggle?: () => void;
  onManageSubscriptions?: () => void;
  onNavigateToTenants?: () => void;
  onAssignNewAdmin?: () => void;
}

export const TenantBanner: React.FC<TenantBannerProps> = ({
  tenant,
  onNavigateToTenants,
  onAssignNewAdmin,
}) => {

  return (
    <div className="space-y-3">
      {/* 1. COMPACT SURFACE HEADER (GOOGLE WORKSPACE STYLE) */}
      <div className="p-4 sm:p-5 bg-white rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
        {/* Left: Identity & Badges */}
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-full bg-blue-50 text-blue-600 font-bold text-lg flex items-center justify-center shrink-0 border border-blue-100">
            {tenant.name ? tenant.name.charAt(0).toUpperCase() : <Building2 className="w-5 h-5" />}
          </div>

          <div className="min-w-0">
            {/* Breadcrumb line */}
            <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-0.5">
              <button
                onClick={onNavigateToTenants}
                className="hover:text-blue-600 transition-colors font-medium cursor-pointer"
              >
                Doanh nghiệp
              </button>
              <span>/</span>
              <span className="text-slate-600 font-medium truncate">{tenant.name || 'Hồ sơ'}</span>
            </div>

            {/* Title & Badges */}
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight truncate">
                {tenant.name}
              </h2>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
