import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { useAuth } from '@/context/AuthContext';
import { departmentApi } from '../api';
import { mergeJustCreated } from '@/utils/mergeJustCreated';
import {
  DepartmentUsersQuotaSummaryDto,
  UserStorageQuotaDto,
  DepartmentEmployeeDto,
  CreateEmployeePayload,
  CreateEmployeeResult,
  SetupDepartmentPayload,
  DepartmentDto,
} from '../types';

export interface EmployeesPaginationState {
  pageNumber: number;
  pageSize: number;
  totalPages: number;
  totalCount: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
}

interface DepartmentContextType {
  departmentId: string | null;
  hasDepartment: boolean;
  summary: DepartmentUsersQuotaSummaryDto | null;
  employees: DepartmentEmployeeDto[];
  employeesPagination: EmployeesPaginationState;
  isEmployeesLoading: boolean;
  employeeSearchTerm: string;
  employeeIsActiveFilter: boolean | null;
  setEmployeePage: (page: number) => void;
  setEmployeeFilters: (filters: { searchTerm?: string; isActive?: boolean | null }) => void;
  isLoading: boolean;
  isMutating: boolean;
  error: string | null;
  refreshData: () => Promise<void>;
  /** Tải lại danh sách nhân viên theo query hiện tại — dùng để lazy load khi vào tab Staff. */
  reloadEmployees: () => void;
  allocateQuota: (userId: string, quotaBytes: number) => Promise<UserStorageQuotaDto>;
  createEmployee: (payload: CreateEmployeePayload) => Promise<CreateEmployeeResult>;
  setupDepartment: (payload: SetupDepartmentPayload) => Promise<DepartmentDto>;
}

const DepartmentContext = createContext<DepartmentContextType | undefined>(undefined);

export const DepartmentProvider: React.FC<{ children: ReactNode; departmentIdOverride?: string }> = ({ children, departmentIdOverride }) => {
  const { user, updateUser } = useAuth();
  //Lấy ID của department 
  const departmentId = departmentIdOverride || user?.departmentId || null;

  const DEFAULT_PAGE_SIZE = 10;
  const [summary, setSummary] = useState<DepartmentUsersQuotaSummaryDto | null>(null);
  const [employees, setEmployees] = useState<DepartmentEmployeeDto[]>([]);
  const [employeesPagination, setEmployeesPagination] = useState<EmployeesPaginationState>({
    pageNumber: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    totalPages: 1,
    totalCount: 0,
    hasPreviousPage: false,
    hasNextPage: false,
  });
  const [employeeSearchTerm, setEmployeeSearchTerm] = useState<string>('');
  const [employeeIsActiveFilter, setEmployeeIsActiveFilter] = useState<boolean | null>(null);
  const [isEmployeesLoading, setIsEmployeesLoading] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isMutating, setIsMutating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const loadedDeptIdRef = useRef<string | null>(null);
  const queryRef = useRef({ pageNumber: 1, searchTerm: '', isActive: null as boolean | null });
  // Lưu nhân viên vừa tạo để ghép vào nếu server chưa kịp trả về (backend khoá ~1-2s)
  const pendingCreatedRef = useRef<DepartmentEmployeeDto | null>(null);

  const applyEmployeePageResult = useCallback((empPage: any) => {
    setEmployees(empPage?.items || []);
    setEmployeesPagination({
      pageNumber: empPage?.pageNumber ?? 1,
      pageSize: DEFAULT_PAGE_SIZE,
      totalPages: Math.max(1, empPage?.totalPages ?? 1),
      totalCount: empPage?.totalCount ?? (empPage?.items?.length ?? 0),
      hasPreviousPage: Boolean(empPage?.hasPreviousPage),
      hasNextPage: Boolean(empPage?.hasNextPage),
    });
  }, []);

  // Lấy quota của phòng ban và danh sách nhân viên 
  const loadDepartmentPayload = useCallback(async (deptId: string) => {
    const { pageNumber, searchTerm, isActive } = queryRef.current;
    const [quotaSummary, empPage] = await Promise.all([
      departmentApi.getQuotaSummary(deptId),
      departmentApi.getEmployees(deptId, pageNumber, DEFAULT_PAGE_SIZE, searchTerm, isActive).catch(() => ({
        items: [],
        pageNumber: 1,
        totalPages: 1,
        totalCount: 0,
        hasPreviousPage: false,
        hasNextPage: false,
      })),
    ]);
    // Lưu vào bảng 
    setSummary(quotaSummary);
    applyEmployeePageResult(empPage);
  }, [applyEmployeePageResult]);

  const fetchEmployeesOnly = useCallback(async (
    deptId: string,
    pageNumber: number,
    searchTerm: string,
    isActive: boolean | null
  ) => {
    setIsEmployeesLoading(true);
    try {
      const empPage = await departmentApi.getEmployees(deptId, pageNumber, DEFAULT_PAGE_SIZE, searchTerm, isActive);
      let items: DepartmentEmployeeDto[] = empPage.items ?? [];
      let totalCount: number = empPage.totalCount ?? items.length;

      // Ghép bản ghi vừa tạo nếu trang 1, không filter
      if (pageNumber === 1 && !searchTerm && isActive === null && pendingCreatedRef.current) {
        const { items: merged, merged: didMerge } = mergeJustCreated(items, pendingCreatedRef);
        if (didMerge) { items = merged; totalCount += 1; }
      }

      applyEmployeePageResult({ ...empPage, items, totalCount });
    } catch (err) {
      console.error('[DepartmentContext] Lỗi nạp danh sách nhân viên:', err);
      // Giữ nguyên state hiện tại — không xoá ref để lần nạp sau thử lại
    } finally {
      setIsEmployeesLoading(false);
    }
  }, [applyEmployeePageResult]);

  const setEmployeePage = useCallback((page: number) => {
    const nextPage = Math.max(1, page);
    queryRef.current = { ...queryRef.current, pageNumber: nextPage };
    if (departmentId) {
      void fetchEmployeesOnly(departmentId, nextPage, queryRef.current.searchTerm, queryRef.current.isActive);
    }
  }, [departmentId, fetchEmployeesOnly]);

  const setEmployeeFilters = useCallback((filters: { searchTerm?: string; isActive?: boolean | null }) => {
    const nextSearch =
      filters.searchTerm !== undefined
        ? filters.searchTerm.trim().replace(/\s+/g, ' ')
        : queryRef.current.searchTerm;
    const nextIsActive = filters.isActive !== undefined ? filters.isActive : queryRef.current.isActive;
    if (nextSearch === queryRef.current.searchTerm && nextIsActive === queryRef.current.isActive) {
      return;
    }
    queryRef.current = { pageNumber: 1, searchTerm: nextSearch, isActive: nextIsActive };
    setEmployeeSearchTerm(nextSearch);
    setEmployeeIsActiveFilter(nextIsActive);
    if (departmentId) {
      void fetchEmployeesOnly(departmentId, 1, nextSearch, nextIsActive);
    }
  }, [departmentId, fetchEmployeesOnly]);

  // Chỉ nạp summary (quota) — dùng cho initial load, không kéo employees trước
  const fetchSummaryOnly = useCallback(async (deptId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const quota = await departmentApi.getQuotaSummary(deptId);
      setSummary(quota);
    } catch (err: any) {
      const msg = err?.response?.data?.detail || err?.response?.data?.message || 'Không thể tải dữ liệu phòng ban';
      setError(msg);
      console.error('[DepartmentContext] Lỗi nạp summary:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Tải lại danh sách nhân viên theo query hiện tại — lazy, chỉ gọi khi vào tab Staff
  const reloadEmployees = useCallback(() => {
    if (!departmentId) return;
    const { pageNumber, searchTerm, isActive } = queryRef.current;
    void fetchEmployeesOnly(departmentId, pageNumber, searchTerm, isActive);
  }, [departmentId, fetchEmployeesOnly]);


  const fetchDepartmentData = useCallback(async (deptId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      await loadDepartmentPayload(deptId);
    } catch (err: any) {
      const msg = err?.response?.data?.detail || err?.response?.data?.message || 'Không thể tải dữ liệu phòng ban';
      setError(msg);
      console.error('[DepartmentContext] Lỗi nạp dữ liệu:', err);
    } finally {
      setIsLoading(false);
    }
  }, [loadDepartmentPayload]);

  // Tự động đồng bộ departmentId nếu tài khoản DepartmentAdmin chưa có departmentId trong session
  useEffect(() => {
    if (departmentIdOverride) return;
    let isCancelled = false;
    if (!departmentIdOverride && !departmentId && user?.role === 'DepartmentAdmin') {
      departmentApi
        .getSetupInfo()
        .then((info) => {
          if (!isCancelled && info?.hasDepartment && info?.departmentId) {
            updateUser({ departmentId: info.departmentId });
          }
        })
        .catch(() => {
          // Bỏ qua lỗi nếu chưa setup
        });
    }
    return () => {
      isCancelled = true;
    };
  }, [departmentIdOverride, departmentId, user?.role, updateUser]);

  // Chỉ nạp summary khi departmentId thay đổi — employees được load lazy khi vào tab Staff
  useEffect(() => {
    if (departmentId) {
      if (loadedDeptIdRef.current !== departmentId) {
        loadedDeptIdRef.current = departmentId;
        // Xoá bản ghi pending khi chuyển phòng ban để tránh ghép nhầm
        pendingCreatedRef.current = null;
        void fetchSummaryOnly(departmentId);
      }
    } else {
      loadedDeptIdRef.current = null;
      pendingCreatedRef.current = null;
      setSummary(null);
      setEmployees([]);
    }
  }, [departmentId, fetchSummaryOnly]);

  const refreshData = async () => {
    if (departmentId) {
      await fetchDepartmentData(departmentId);
    }
  };

  const allocateQuota = async (userId: string, quotaBytes: number): Promise<UserStorageQuotaDto> => {
    if (!departmentId) throw new Error('Chưa thiết lập phòng ban');
    setIsMutating(true);
    try {
      const res = await departmentApi.allocateUserQuota(departmentId, userId, quotaBytes);
      // Reload quota summary sau khi cấp phát thành công
      await refreshData();
      return res;
    } finally {
      setIsMutating(false);
    }
  };

  const createEmployee = async (payload: CreateEmployeePayload): Promise<CreateEmployeeResult> => {
    if (!departmentId) throw new Error('Chưa thiết lập phòng ban');
    setIsMutating(true);
    try {
      const res = await departmentApi.createEmployee(departmentId, payload);

      // Chèn ngay vào danh sách; emailConfirmed = false vì chưa qua email kích hoạt
      const optimisticEmployee: DepartmentEmployeeDto = { ...res.user, emailConfirmed: false };
      setEmployees((prev) => [optimisticEmployee, ...prev]);
      setEmployeesPagination((prev) => ({ ...prev, totalCount: prev.totalCount + 1 }));

      // Cập nhật quota summary tại chỗ để UI hub hiển thị đúng ngay
      setSummary((prev) => prev ? {
        ...prev,
        unallocatedDepartmentQuotaBytes: prev.unallocatedDepartmentQuotaBytes - (payload.storageQuotaBytes ?? 0),
        totalUsersCount: (prev.totalUsersCount ?? 0) + 1,
      } : prev);

      // Lưu ref để merge nếu lần nạp tiếp theo server chưa kịp trả về bản ghi này
      pendingCreatedRef.current = optimisticEmployee;

      return res;
    } finally {
      setIsMutating(false);
    }
  };

  const setupDepartment = async (payload: SetupDepartmentPayload): Promise<DepartmentDto> => {
    setIsMutating(true);
    try {
      const res = await departmentApi.setupDepartment(payload);
      // Nạp ngay dữ liệu phòng ban mới (retry nhẹ nếu Redis projection vừa được đồng bộ) rồi mới chuyển view
      if (res?.id) {
        loadedDeptIdRef.current = res.id;
        setIsLoading(true);
        setError(null);
        try {
          let lastErr: any = null;
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              await loadDepartmentPayload(res.id);
              lastErr = null;
              break;
            } catch (err) {
              lastErr = err;
              if (attempt < 2) {
                await new Promise((resolve) => setTimeout(resolve, 350));
              }
            }
          }
          if (lastErr) {
            const msg = lastErr?.response?.data?.detail || lastErr?.response?.data?.message || 'Không thể tải dữ liệu phòng ban';
            setError(msg);
            console.error('[DepartmentContext] Lỗi nạp dữ liệu sau khi thiết lập:', lastErr);
          }
        } finally {
          setIsLoading(false);
        }
        updateUser({ departmentId: res.id });
      }
      return res;
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <DepartmentContext.Provider
      value={{
        departmentId,
        hasDepartment: !!departmentId,
        summary,
        employees,
        employeesPagination,
        isEmployeesLoading,
        employeeSearchTerm,
        employeeIsActiveFilter,
        setEmployeePage,
        setEmployeeFilters,
        isLoading,
        isMutating,
        error,
        refreshData,
        reloadEmployees,
        allocateQuota,
        createEmployee,
        setupDepartment,
      }}
    >
      {children}
    </DepartmentContext.Provider>
  );
};

export const useDepartment = (): DepartmentContextType => {
  const context = useContext(DepartmentContext);
  if (!context) {
    throw new Error('useDepartment must be used within a DepartmentProvider');
  }
  return context;
};
