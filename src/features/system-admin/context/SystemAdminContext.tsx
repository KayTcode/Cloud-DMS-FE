import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useRef,
  ReactNode,
} from 'react';
import { mergeJustCreated } from '@/utils/mergeJustCreated';
import {
  SystemTenant,
  SystemActivityItem,
  StorageProviderItem,
  AuditLogEntry,
  PlanType,
  TenantStatus,
  CreateSystemTenantPayload,
} from '../types';
import {
  getSystemTenantsApi,
  getAdminUsersApi,
  getSystemActivitiesApi,
  getStorageProvidersApi,
  getAuditLogsApi,
} from '../api/systemAdminQueries';
import {
  createSystemTenantApi,
  toggleTenantStatusApi,
  changeTenantPlanApi,
} from '../api/systemAdminCommands';
import { useAppContext } from '@/context/AppContext';

// =========================================================================================
// SYSTEM ADMIN CONTEXT — DỮ LIỆU NGHIỆP VỤ CỦA SYSTEM ADMIN PORTAL
// ─────────────────────────────────────────────────────────────────────────────────────────
// Tách state và fetch logic khỏi SystemAdminPortal.tsx để:
//   · Giảm độ phức tạp của component portal
//   · Tương đương pattern DepartmentContext / TenantAdminContext
//   · Giúp các view/modal truy cập dữ liệu chung không cần prop-drilling
//
// Phạm vi: Chỉ dữ liệu dùng chung giữa các tab (tenants, dashboard, providers, audit logs).
// Modal/view tự gọi command riêng; context chỉ cung cấp hàm refresh sau khi xong.
// =========================================================================================

// ─── Trạng thái phân trang Tenants ───────────────────────────────────────────
export interface TenantsPaginationState {
  pageNumber: number;
  totalPages: number;
  totalCount: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
}

// ─── Interface context ───────────────────────────────────────────────────────
interface SystemAdminContextType {
  // --- Tab Tenants (phân trang, tìm kiếm) ---
  /** Danh sách tenant đang hiển thị ở tab Tenants — phân trang, không dùng cho Dashboard */
  pagedTenants: SystemTenant[];
  tenantsPagination: TenantsPaginationState;
  isTenantsLoading: boolean;
  tenantSearchTerm: string;
  /** Chuyển trang — không reset searchTerm */
  setTenantPage: (page: number) => void;
  /** Đặt từ khóa tìm kiếm và tự reset về trang 1 */
  setTenantSearch: (term: string) => void;
  /** Reload danh sách Tenants theo page/search hiện tại */
  reloadTenants: (throwOnError?: boolean) => Promise<void>;

  // --- Tab Dashboard ---
  /** Danh sách tenant dùng riêng cho Dashboard — không ghi đè pagedTenants */
  dashboardTenants: SystemTenant[];
  activities: SystemActivityItem[];
  /** Tổng số người dùng trong hệ thống (từ /admin/users, không phải từ tenant count) */
  totalUsersCount: number;
  isDashboardLoading: boolean;
  loadDashboard: (throwOnError?: boolean) => Promise<void>;

  // --- Tab Storage Providers ---
  providers: StorageProviderItem[];
  isProvidersLoading: boolean;
  refreshProviders: () => Promise<void>;

  // --- Tab Audit Logs ---
  auditLogs: AuditLogEntry[];
  isAuditLogsLoading: boolean;
  auditLogsError: string | null;
  loadAuditLogs: () => Promise<void>;

  // --- Commands ---
  isMutating: boolean;
  /** Tạo tenant mới — cập nhật pagedTenants tức thì (trang 1, không search) */
  createTenant: (payload: CreateSystemTenantPayload) => Promise<SystemTenant>;
  toggleTenantStatus: (tenantId: string, currentStatus: TenantStatus) => Promise<void>;
  changeTenantPlan: (tenantId: string, plan: PlanType) => Promise<void>;
  /**
   * Làm mới đồng thời Dashboard và Tenants sau khi cập nhật quota —
   * thay cho đoạn Promise.allSettled lồng nhau cũ trong portal.
   */
  refreshAfterQuotaUpdate: () => Promise<void>;
}

// ─── Context instance ────────────────────────────────────────────────────────
const SystemAdminContext = createContext<SystemAdminContextType | undefined>(undefined);

// ─── Provider ────────────────────────────────────────────────────────────────
export const SystemAdminProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { addToast } = useAppContext();

  // ── Tab Tenants ──────────────────────────────────────────────────────────
  const [pagedTenants, setPagedTenants] = useState<SystemTenant[]>([]);
  const [tenantsPagination, setTenantsPagination] = useState<TenantsPaginationState>({
    pageNumber: 1,
    totalPages: 1,
    totalCount: 0,
    hasPreviousPage: false,
    hasNextPage: false,
  });
  const [isTenantsLoading, setIsTenantsLoading] = useState(false);
  const [tenantSearchTerm, setTenantSearchTermState] = useState('');
  // Giữ page và search trong ref để tránh stale closure trong callbacks
  const tenantsQueryRef = useRef({ pageNumber: 1, searchTerm: '' });
  // Lưu tenant vừa tạo — merge vào trang 1 nếu server chưa kịp trả về (backend lock ~1-2s)
  const pendingCreatedTenantRef = useRef<SystemTenant | null>(null);

  // ── Tab Dashboard ─────────────────────────────────────────────────────────
  const [dashboardTenants, setDashboardTenants] = useState<SystemTenant[]>([]);
  const [activities, setActivities] = useState<SystemActivityItem[]>([]);
  const [totalUsersCount, setTotalUsersCount] = useState(0);
  const [isDashboardLoading, setIsDashboardLoading] = useState(false);

  // ── Tab Storage Providers ─────────────────────────────────────────────────
  const [providers, setProviders] = useState<StorageProviderItem[]>([]);
  const [isProvidersLoading, setIsProvidersLoading] = useState(false);

  // ── Tab Audit Logs ────────────────────────────────────────────────────────
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [isAuditLogsLoading, setIsAuditLogsLoading] = useState(false);
  const [auditLogsError, setAuditLogsError] = useState<string | null>(null);

  // ── Mutation flag ─────────────────────────────────────────────────────────
  const [isMutating, setIsMutating] = useState(false);

  // ═══════════════════════════════════════════════════════════════════════════
  // QUERIES
  // ═══════════════════════════════════════════════════════════════════════════

  // [Query] Lấy danh sách Tenants phân trang theo query hiện tại trong ref
  const reloadTenants = useCallback(async (throwOnError = false) => {
    setIsTenantsLoading(true);
    try {
      const { pageNumber, searchTerm } = tenantsQueryRef.current;
      const result = await getSystemTenantsApi({ pageNumber, pageSize: 10, searchTerm }, throwOnError);

      // Ghép tenant vừa tạo nếu trang 1 và không tìm kiếm
      if (pageNumber === 1 && !searchTerm && pendingCreatedTenantRef.current) {
        const { items: merged, merged: didMerge } = mergeJustCreated(result.items, pendingCreatedTenantRef);
        setPagedTenants(merged);
        setTenantsPagination({
          pageNumber: result.pageNumber,
          totalPages: result.totalPages,
          totalCount: didMerge ? result.totalCount + 1 : result.totalCount,
          hasPreviousPage: result.hasPreviousPage,
          hasNextPage: result.hasNextPage,
        });
      } else {
        setPagedTenants(result.items);
        setTenantsPagination({
          pageNumber: result.pageNumber,
          totalPages: result.totalPages,
          totalCount: result.totalCount,
          hasPreviousPage: result.hasPreviousPage,
          hasNextPage: result.hasNextPage,
        });
      }
    } catch (err) {
      console.error('[SystemAdminContext] Lỗi nạp danh sách tenants:', err);
      if (throwOnError) throw err;
    } finally {
      setIsTenantsLoading(false);
    }
  }, []);

  // Chuyển trang — giữ nguyên searchTerm
  const setTenantPage = useCallback((page: number) => {
    const nextPage = Math.max(1, page);
    tenantsQueryRef.current = { ...tenantsQueryRef.current, pageNumber: nextPage };
    void reloadTenants();
  }, [reloadTenants]);

  // Đặt từ khóa tìm kiếm — reset về trang 1 để tránh trang rỗng
  const setTenantSearch = useCallback((term: string) => {
    tenantsQueryRef.current = { pageNumber: 1, searchTerm: term };
    setTenantSearchTermState(term);
    void reloadTenants();
  }, [reloadTenants]);

  // [Query] Nạp dữ liệu Dashboard — dùng API riêng, KHÔNG ghi đè pagedTenants
  const loadDashboard = useCallback(async (throwOnError = false) => {
    setIsDashboardLoading(true);
    try {
      const [tenantResult, aList, pList, usersResult] = await Promise.all([
        getSystemTenantsApi({ pageNumber: 1, pageSize: 100 }, throwOnError),
        getSystemActivitiesApi(),
        getStorageProvidersApi(throwOnError),
        // Q1: dùng getAdminUsersApi để lấy tổng số user thực của hệ thống
        getAdminUsersApi({ pageNumber: 1, pageSize: 1 }).catch(() => null),
      ]);
      setDashboardTenants(tenantResult.items);
      setActivities(aList);
      setProviders(pList);
      // totalCount từ phân trang user = tổng user toàn hệ thống
      if (usersResult?.totalCount !== undefined) {
        setTotalUsersCount(usersResult.totalCount);
      }
    } catch (err) {
      console.error('[SystemAdminContext] Lỗi nạp Dashboard:', err);
      if (throwOnError) throw err;
    } finally {
      setIsDashboardLoading(false);
    }
  }, []);

  // [Query] Nạp danh sách Storage Providers
  const refreshProviders = useCallback(async () => {
    setIsProvidersLoading(true);
    try {
      const pList = await getStorageProvidersApi();
      setProviders(pList);
    } catch (err) {
      console.error('[SystemAdminContext] Lỗi nạp providers:', err);
    } finally {
      setIsProvidersLoading(false);
    }
  }, []);

  // [Query] Nạp Audit Logs hệ thống
  const loadAuditLogs = useCallback(async () => {
    setIsAuditLogsLoading(true);
    setAuditLogsError(null);
    try {
      const logs = await getAuditLogsApi(1, 100);
      setAuditLogs(logs);
    } catch (err: any) {
      const msg = err?.message || 'Không thể tải nhật ký kiểm toán hệ thống.';
      setAuditLogsError(msg);
      setAuditLogs([]);
    } finally {
      setIsAuditLogsLoading(false);
    }
  }, []);

  // ═══════════════════════════════════════════════════════════════════════════
  // COMMANDS
  // ═══════════════════════════════════════════════════════════════════════════

  // [Command] Tạo Tenant mới — hiển thị tức thì ở trang 1
  const createTenant = useCallback(async (payload: CreateSystemTenantPayload): Promise<SystemTenant> => {
    setIsMutating(true);
    try {
      const newTenant = await createSystemTenantApi(payload);

      // Chèn ngay vào đầu danh sách phân trang (trang 1, không tìm kiếm)
      const { pageNumber, searchTerm } = tenantsQueryRef.current;
      if (pageNumber === 1 && !searchTerm) {
        setPagedTenants((prev) => [newTenant, ...prev]);
        setTenantsPagination((prev) => ({ ...prev, totalCount: prev.totalCount + 1 }));
      }

      // Ghi log hoạt động phía client để hiển thị tức thời trên Dashboard
      const newActivity: SystemActivityItem = {
        id: `act-${Date.now()}`,
        title: `Tổ chức ${newTenant.name || payload.name} đã được khởi tạo`,
        timeAgo: 'Vừa xong',
        actor: 'System Admin',
        type: 'upgrade',
      };
      setActivities((prev) => [newActivity, ...prev]);

      // Lưu ref để merge nếu server chưa kịp trả về bản ghi này ở lần fetch kế tiếp
      pendingCreatedTenantRef.current = newTenant;

      addToast('success', `Đã tạo thành công tổ chức ${newTenant.name || payload.name}!`);
      return newTenant;
    } finally {
      setIsMutating(false);
    }
  }, [addToast]);

  // [Command] Bật/tắt trạng thái Tenant
  const toggleTenantStatus = useCallback(async (tenantId: string, currentStatus: TenantStatus) => {
    setIsMutating(true);
    try {
      await toggleTenantStatusApi(tenantId, currentStatus);
    } finally {
      setIsMutating(false);
    }
  }, []);

  // [Command] Đổi gói dịch vụ Tenant
  const changeTenantPlan = useCallback(async (tenantId: string, plan: PlanType) => {
    setIsMutating(true);
    try {
      await changeTenantPlanApi(tenantId, plan);
    } finally {
      setIsMutating(false);
    }
  }, []);

  /**
   * Làm mới đồng thời Dashboard và Tenants sau khi cập nhật quota —
   * tránh việc hai lần fetch cũ ghi đè state lẫn nhau.
   */
  const refreshAfterQuotaUpdate = useCallback(async () => {
    const { pageNumber, searchTerm } = tenantsQueryRef.current;
    const [dashResult, tenantsResult] = await Promise.allSettled([
      loadDashboard(true),
      getSystemTenantsApi({ pageNumber, pageSize: 10, searchTerm }, true),
    ]);

    // Cập nhật tenants phân trang nếu fetch thành công
    if (tenantsResult.status === 'fulfilled') {
      setPagedTenants(tenantsResult.value.items);
      setTenantsPagination({
        pageNumber: tenantsResult.value.pageNumber,
        totalPages: tenantsResult.value.totalPages,
        totalCount: tenantsResult.value.totalCount,
        hasPreviousPage: tenantsResult.value.hasPreviousPage,
        hasNextPage: tenantsResult.value.hasNextPage,
      });
    }

    // Ném lỗi nếu cả hai đều thất bại (giữ hành vi cũ cho TenantDetailsModal)
    if (dashResult.status === 'rejected' && tenantsResult.status === 'rejected') {
      throw new Error('Không thể làm mới đầy đủ dữ liệu quota.');
    }
  }, [loadDashboard]);

  // ─── Render ──────────────────────────────────────────────────────────────
  return (
    <SystemAdminContext.Provider
      value={{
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

        isMutating,
        createTenant,
        toggleTenantStatus,
        changeTenantPlan,
        refreshAfterQuotaUpdate,
      }}
    >
      {children}
    </SystemAdminContext.Provider>
  );
};

// ─── Hooks ───────────────────────────────────────────────────────────────────

/** Hook chính — báo lỗi nếu dùng ngoài SystemAdminProvider */
export const useSystemAdmin = (): SystemAdminContextType => {
  const context = useContext(SystemAdminContext);
  if (!context) {
    throw new Error('useSystemAdmin phải được dùng bên trong SystemAdminProvider');
  }
  return context;
};

/** Hook an toàn — trả về undefined khi dùng ngoài Provider (dành cho layout dùng chung) */
export const useOptionalSystemAdmin = () => useContext(SystemAdminContext);
