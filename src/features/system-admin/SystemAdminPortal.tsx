import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAppContext } from '@/context/AppContext';
import { CreateSystemTenantPayload } from './types';
import {
  DashboardView,
  TenantManagementView,
  StorageProvidersView,
  AuditLogsView,
  AdminHubView,
  QuotaRequestsView,
  CreateTenantView,
} from './views';
import { TenantDetailsModal } from './components';
import { ArrowLeft } from 'lucide-react';
import { ChangePasswordForm } from '@/features/profile/ChangePasswordForm';
import { SystemAdminProvider, useSystemAdmin } from './context/SystemAdminContext';
import {
  toggleTenantStatusApi,
  changeTenantPlanApi,
} from './api/systemAdminCommands';

// =========================================================================================
// SYSTEM ADMIN PORTAL (MÀN HÌNH ĐIỀU HÀNH DÀNH CHO ADMIN TOÀN HỆ THỐNG)
// ─────────────────────────────────────────────────────────────────────────────────────────
// Mental Model:
//   · SystemAdminPortal     = shell bọc Provider; App.tsx mount trực tiếp component này.
//   · SystemAdminProvider   = chứa toàn bộ state nghiệp vụ, fetch và command handlers.
//   · SystemAdminContent    = router view + các useEffect tải dữ liệu theo tab.
//
// Các modal (TenantDetailsModal, AllocateQuotaModal, ...) tự gọi command riêng;
// context chỉ cung cấp hàm refreshX() để reload sau khi xong việc.
// =========================================================================================

// ─── Content (router view + side-effect controller) ──────────────────────────
const SystemAdminPortalContent: React.FC = () => {
  // 1. GLOBAL STATE — layout shell dùng chung (Sidebar nav, Toast, search)
  const {
    activeNav,
    setActiveNav,
    searchQuery,
    addToast,
  } = useAppContext();

  // 2. BUSINESS STATE — từ SystemAdminContext
  const {
    pagedTenants,
    tenantsPagination,
    isTenantsLoading,
    tenantSearchTerm,
    setTenantPage,
    setTenantSearch,
    reloadTenants,

    dashboardTenants,
    activities,
    totalUsersCount,
    isDashboardLoading,
    loadDashboard,

    providers,
    isProvidersLoading,
    refreshProviders,

    auditLogs,
    isAuditLogsLoading,
    auditLogsError,
    loadAuditLogs,

    createTenant,
    refreshAfterQuotaUpdate,
  } = useSystemAdmin();

  // 3. UI-LOCAL STATE — chỉ dùng trong portal, không cần đưa vào context
  const [selectedQuickTenant, setSelectedQuickTenant] = useState<import('./types').SystemTenant | null>(null);
  const [tenantSearchInput, setTenantSearchInput] = useState(searchQuery || tenantSearchTerm);
  const lastAppSearchRef = useRef(searchQuery);

  // Đồng bộ nếu global searchQuery từ AppContext thay đổi 
  useEffect(() => {
    if (lastAppSearchRef.current === searchQuery) return;
    lastAppSearchRef.current = searchQuery;
    setTenantSearchInput(searchQuery);
  }, [searchQuery]);


  // Trigger 1: Vào tab 'dashboard' → nạp số liệu tổng quan
  useEffect(() => {
    if (activeNav === 'dashboard') {
      void loadDashboard();
    }
  }, [activeNav, loadDashboard]);

  // Trigger 2: Vào tab 'tenants' → reload danh sách phân trang
  useEffect(() => {
    if (activeNav === 'tenants') {
      void reloadTenants();
    }
  }, [activeNav, reloadTenants]);

  // Trigger 3: Debounce 300ms khi từ khóa tìm kiếm thay đổi lúc đang ở tab 'tenants'
  useEffect(() => {
    if (activeNav !== 'tenants') return;
    const timer = setTimeout(() => {
      if (tenantSearchInput !== tenantSearchTerm) {
        setTenantSearch(tenantSearchInput);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [activeNav, tenantSearchInput, tenantSearchTerm, setTenantSearch]);

  // Trigger 4: Vào tab 'storage-providers' → fetch danh sách provider
  useEffect(() => {
    if (activeNav === 'storage-providers') {
      void refreshProviders();
    }
  }, [activeNav, refreshProviders]);

  // Trigger 5: Vào tab 'audit-logs' → fetch lịch sử kiểm toán
  useEffect(() => {
    if (activeNav === 'audit-logs') {
      void loadAuditLogs();
    }
  }, [activeNav, loadAuditLogs]);

  // ─── Command handlers ────────────────────────────────────────────────────
  // [POST] Tạo Tenant mới → chuyển về tab Tenants sau khi thành công
  const handleCreateTenant = useCallback(async (payload: CreateSystemTenantPayload) => {
    await createTenant(payload);
    setActiveNav('tenants');
  }, [createTenant, setActiveNav]);

  // ─── JSX router (SPA view switching) ─────────────────────────────────────
  return (
    <div className="system-admin-portal">
      {/* Nút quay về Hub — ẩn khi đang ở Hub hoặc form tạo Tenant */}
      {activeNav !== 'hub' && activeNav !== 'create-tenant' && (
        <div className="mb-4 flex items-center justify-between">
          <button
            onClick={() => setActiveNav('hub')}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:text-blue-600 bg-white hover:bg-slate-50 border border-slate-200/80 rounded-full transition-all cursor-pointer shadow-2xs"
            title="Quay về bảng chọn chức năng chính"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Trung tâm điều khiển</span>
          </button>
        </div>
      )}

      {activeNav === 'change-password' && <ChangePasswordForm />}

      {/* SUB-VIEW 0: Trung tâm điều khiển (Hub) — 0 API load */}
      {(activeNav === 'hub' || !activeNav) && (
        <AdminHubView
          onNavigate={(nav) => setActiveNav(nav)}
          onOpenCreateTenantModal={() => setActiveNav('create-tenant')}
        />
      )}

      {/* SUB-VIEW 1: Dashboard tổng quan (thống kê tài nguyên & hoạt động) */}
      {activeNav === 'dashboard' && (
        <DashboardView
          tenants={dashboardTenants}
          activities={activities}
          providers={providers}
          auditLogs={auditLogs}
          totalUsersCount={totalUsersCount}
          onNavigateNav={setActiveNav}
          onSelectTenant={(t) => setSelectedQuickTenant(t)}
        />
      )}

      {/* SUB-VIEW 2: Quản lý Tenant (phân trang, tìm kiếm) */}
      {activeNav === 'tenants' && (
        <TenantManagementView
          tenants={pagedTenants}
          totalCount={tenantsPagination.totalCount}
          currentPage={tenantsPagination.pageNumber}
          totalPages={tenantsPagination.totalPages}
          searchQuery={tenantSearchInput}
          onSearchChange={setTenantSearchInput}
          onPageChange={(page) => setTenantPage(page)}
          onOpenCreateModal={() => setActiveNav('create-tenant')}
          onSelectTenant={(t) => setSelectedQuickTenant(t)}
          onRefreshTenants={() => reloadTenants()}
        />
      )}

      {/* SUB-VIEW 3: Storage Providers */}
      {activeNav === 'storage-providers' && (
        <StorageProvidersView
          providers={providers}
          onAddToast={addToast}
          onProvidersChange={refreshProviders}
        />
      )}

      {/* SUB-VIEW 3b: Phê duyệt Yêu cầu Quota */}
      {activeNav === 'quota-requests' && (
        <QuotaRequestsView />
      )}

      {/* SUB-VIEW 4: Audit Logs hệ thống */}
      {activeNav === 'audit-logs' && (
        <AuditLogsView
          logs={auditLogs}
          isLoading={isAuditLogsLoading}
          error={auditLogsError}
          onRefresh={loadAuditLogs}
        />
      )}

      {/* SUB-VIEW 5: Tạo Tenant mới (thay modal cũ) */}
      {activeNav === 'create-tenant' && (
        <CreateTenantView
          onBack={() => setActiveNav('tenants')}
          onCreate={handleCreateTenant}
        />
      )}

      {/* Modal chi tiết Tenant — dùng refreshAfterQuotaUpdate thay cho Promise.allSettled lồng nhau */}
      <TenantDetailsModal
        tenant={selectedQuickTenant}
        onClose={() => setSelectedQuickTenant(null)}
        onToggleStatus={(tenantId) => toggleTenantStatusApi(tenantId, selectedQuickTenant?.status || 'Active')}
        onChangePlan={(tenantId, plan) => changeTenantPlanApi(tenantId, plan)}
        onQuotaUpdated={async () => {
          await refreshAfterQuotaUpdate();
          addToast('success', 'Hạn mức Quota của Tenant đã được cập nhật!');
        }}
      />
    </div>
  );
};

// ─── Portal = Provider shell ──────────────────────────────────────────────────
export const SystemAdminPortal: React.FC = () => {
  return (
    <SystemAdminProvider>
      <SystemAdminPortalContent />
    </SystemAdminProvider>
  );
};
