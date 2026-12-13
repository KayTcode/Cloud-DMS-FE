import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { useAuth } from '@/context/AuthContext';
import { departmentApi } from '../api';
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
  /** Tăng mỗi khi dữ liệu sau thao tác tạo đã đồng bộ xong — view dùng làm reloadToken cho bảng lời mời. */
  dataVersion: number;
  allocateQuota: (userId: string, quotaBytes: number) => Promise<UserStorageQuotaDto>;
  createEmployee: (payload: CreateEmployeePayload) => Promise<CreateEmployeeResult>;
  setupDepartment: (payload: SetupDepartmentPayload) => Promise<DepartmentDto>;
}

const DepartmentContext = createContext<DepartmentContextType | undefined>(undefined);

export const DepartmentProvider: React.FC<{ children: ReactNode; departmentIdOverride?: string }> = ({ children, departmentIdOverride }) => {
  const { user, updateUser } = useAuth();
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
  // Bộ đếm báo cho các bảng tự nạp dữ liệu riêng (vd. Lời mời đang chờ) biết cần tải lại
  const [dataVersion, setDataVersion] = useState<number>(0);
  const loadedDeptIdRef = useRef<string | null>(null);
  const queryRef = useRef({ pageNumber: 1, searchTerm: '', isActive: null as boolean | null });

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
      applyEmployeePageResult(empPage);
    } catch (err) {
      console.error('[DepartmentContext] Lỗi nạp danh sách nhân viên:', err);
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
    const nextSearch = filters.searchTerm !== undefined ? filters.searchTerm : queryRef.current.searchTerm;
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

  useEffect(() => {
    if (departmentId) {
      if (loadedDeptIdRef.current !== departmentId) {
        loadedDeptIdRef.current = departmentId;
        void fetchDepartmentData(departmentId);
      }
    } else {
      loadedDeptIdRef.current = null;
      setSummary(null);
      setEmployees([]);
    }
  }, [departmentId, fetchDepartmentData]);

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

  // Tải lại dữ liệu phòng ban sau khi tạo nhân viên, có retry: ngay sau khi tạo, scope phòng ban
  // bị khóa (IsUpdating) ~1-2s đến khi outbox worker xử lý xong nên request đọc trả lỗi tạm thời.
  // Gọi API trực tiếp (không qua loadDepartmentPayload) để lỗi không bị nuốt thành danh sách rỗng.
  const refreshAfterCreateWithRetry = useCallback(async (deptId: string) => {
    const delaysMs = [500, 1000, 1500, 2000];
    for (const delay of delaysMs) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      // Người dùng đã chuyển sang phòng ban khác thì dừng, tránh ghi đè state
      if (loadedDeptIdRef.current !== deptId) return;
      try {
        const { pageNumber, searchTerm, isActive } = queryRef.current;
        const [quotaSummary, empPage] = await Promise.all([
          departmentApi.getQuotaSummary(deptId),
          departmentApi.getEmployees(deptId, pageNumber, DEFAULT_PAGE_SIZE, searchTerm, isActive),
        ]);
        if (loadedDeptIdRef.current !== deptId) return;
        setSummary(quotaSummary);
        applyEmployeePageResult(empPage);
        // Scope đã mở khóa — báo bảng "Lời mời đang chờ" tải lại để hiện trạng thái Chờ kích hoạt
        setDataVersion((v) => v + 1);
        return;
      } catch {
        // Scope còn đang cập nhật — thử lại ở vòng sau; hết lượt thì giữ dữ liệu đã hiển thị tạm
      }
    }
    // Hết lượt retry vẫn cho bảng lời mời thử tải lại một lần
    if (loadedDeptIdRef.current === deptId) setDataVersion((v) => v + 1);
  }, [applyEmployeePageResult]);

  const createEmployee = async (payload: CreateEmployeePayload): Promise<CreateEmployeeResult> => {
    if (!departmentId) throw new Error('Chưa thiết lập phòng ban');
    setIsMutating(true);
    try {
      const res = await departmentApi.createEmployee(departmentId, payload);

      // Hiển thị ngay nhân viên vừa tạo từ response (giống luồng tạo Trưởng phòng), không chờ API đọc
      if (res?.user?.id) {
        const createdEmployee: DepartmentEmployeeDto = { ...res.user, emailConfirmed: false };
        setEmployees((prev) => [createdEmployee, ...prev.filter((e) => e.id !== createdEmployee.id)]);
        setEmployeesPagination((prev) => ({ ...prev, totalCount: prev.totalCount + 1 }));
      }

      // Đồng bộ lại số liệu thật từ server ở nền (không bắt người dùng chờ)
      void refreshAfterCreateWithRetry(departmentId);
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
        dataVersion,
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
