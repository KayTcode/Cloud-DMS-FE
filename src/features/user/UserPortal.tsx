import { PersonalQuotaNotice } from './components/PersonalQuotaNotice';
import type { ShareTarget } from '@/features/drive/components/ShareModal';
import { isOpenableArchive } from '@/features/drive/utils/archiveItem';
import { ArchiveExplorerBoundary } from '@/features/drive/components/ArchiveBrowser';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { getMeApi } from '@/features/auth/api/authApi';
import {
  SharedFilesView,
  driveApi,
  DriveItem,
  usePersonalDrive,
  PersonalDriveScreen,
} from '@/features/drive';
import {
  StorageView,
  ProfileView,
  EmployeeSharedStoreView,
} from './views';
import { AiNotebookView } from '@/features/ai-chat/views/AiNotebookView';
import { AdjustQuotaModal } from './components';
import {
  DepartmentQuota,
  PersonalStorageQuotaDto,
  UserActivity,
  UserProfile,
  UserNavTab,
} from './types';
import {
  HardDrive,
  FolderLock,
  Share2,
  Building2,
  User,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { userApi } from './api/userApi';
import { UNSCANNED_DOWNLOAD_DISABLED_MESSAGE } from '@/services/download/linkDownload';
import { useAppContext } from '@/context/AppContext';
import { useAuth } from '@/context/AuthContext';
import { PendingUploadsSection } from '@/components/upload/PendingUploadsSection';

const DEFAULT_USER_PROFILE: UserProfile = {
  id: '',
  fullName: 'Người dùng',
  email: '',
  jobTitle: 'Nhân viên',
  department: 'Phòng ban',
  role: 'User',
  phone: '',
  location: 'Việt Nam',
  timezone: 'GMT+7',
  avatarUrl: '',
  storageQuotaGB: 10,
  storageUsedGB: 0,
  twoFactorEnabled: false,
  joinedDate: '',
  lastLogin: 'Hôm nay',
};

const loadUserActivities = (userId?: string): UserActivity[] => {
  try {
    const key = `dms_user_activities_${userId || 'default'}`;
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
};

const saveUserActivities = (userId: string | undefined, list: UserActivity[]) => {
  try {
    const key = `dms_user_activities_${userId || 'default'}`;
    localStorage.setItem(key, JSON.stringify(list.slice(0, 50)));
  } catch { }
};

// Sub-component: chỉ mount khi activeTab === 'documents'
// → usePersonalDrive (và API fetch drive) không chạy cho đến khi người dùng vào tab Documents
interface PersonalDriveTabProps {
  ownerId: string;
  ownerFallback: string;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
  onQuotaChanged: () => void;
  quotaNotice?: React.ReactNode;
  currentUser: { id: string; fullName: string; email: string };
  userDepartment: string;
  driveView: 'files' | 'trash';
  onViewChange: (view: 'files' | 'trash') => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
}

const PersonalDriveTab: React.FC<PersonalDriveTabProps> = ({
  ownerId, ownerFallback, notify, onQuotaChanged, quotaNotice,
  currentUser, userDepartment, driveView, onViewChange, searchQuery, onSearchQueryChange,
}) => {
  const drive = usePersonalDrive({
    ownerId,
    historyKey: 'dmsUserFolderNav',
    notify: (type, message) => notify(type, message),
    onQuotaChanged,
    externalSearchQuery: searchQuery,
    onSearchQueryChange,
    ownerFallback,
  });
  return (
    <PersonalDriveScreen
      drive={drive}
      rootLabel="Drive của tôi"
      view={driveView}
      onViewChange={onViewChange}
      currentUser={currentUser}
      ownerId={ownerId}
      userDepartment={userDepartment}
      quotaNotice={driveView === 'files' ? quotaNotice : undefined}
    />
  );
};

// Lookup tables: đồng bộ activeNav → activeTab / driveView
const NAV_TO_USER_TAB: Record<string, UserNavTab> = {
  dashboard: 'documents',
  trash: 'documents',
  'storage-providers': 'storage',
  settings: 'profile',
  shared: 'shared',
  'shared-store': 'shared-store',
  'ai-notebook': 'ai-notebook',
};

const NAV_TO_DRIVE_VIEW: Record<string, 'files' | 'trash'> = {
  dashboard: 'files',
  trash: 'trash',
};

export const UserPortal: React.FC = () => {
  const { user: authUser } = useAuth();
  const { activeNav, setActiveNav, searchQuery, setSearchQuery } = useAppContext();
  const [activeTab, setActiveTab] = useState<UserNavTab>('documents');
  const [profileActiveTab, setProfileActiveTab] = useState<'info' | 'storage' | 'security' | 'activity'>('info');
  // driveView thay thế activeFilter: chỉ cần 'files' | 'trash' cho PersonalDriveScreen
  const [driveView, setDriveView] = useState<'files' | 'trash'>('files');
  const [currentUser, setCurrentUser] = useState<UserProfile>(() => ({
    ...DEFAULT_USER_PROFILE,
    id: authUser?.id || '',
    fullName: authUser?.fullName || 'Người dùng',
    email: authUser?.email || '',
    role: authUser?.role || 'User',
  }));

  // Đồng bộ authUser vào currentUser khi thông tin đăng nhập thay đổi
  useEffect(() => {
    if (authUser) {
      setCurrentUser((prev) => ({
        ...prev,
        id: authUser.id || prev.id,
        fullName: authUser.fullName || prev.fullName,
        email: authUser.email || prev.email,
        role: authUser.role || prev.role,
      }));
    }
  }, [authUser]);

  const [personalQuota, setPersonalQuota] = useState<PersonalStorageQuotaDto | null>(null);
  const [departmentQuotas, setDepartmentQuotas] = useState<DepartmentQuota[]>([]);
  const [activities, setActivities] = useState<UserActivity[]>(() => loadUserActivities(authUser?.id));

  useEffect(() => {
    if (authUser?.id) {
      setActivities(loadUserActivities(authUser.id));
    }
  }, [authUser?.id]);

  const addActivity = useCallback((action: UserActivity['action'], targetName: string) => {
    const newActivity: UserActivity = {
      id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      action,
      targetName,
      timestamp: new Date().toLocaleString('vi-VN'),
      ipAddress: '127.0.0.1 (Local Client)',
      device: navigator.userAgent.includes('Windows') ? 'Windows Web Client' : 'Web Browser',
    };
    setActivities((prev) => {
      const updated = [newActivity, ...prev];
      saveUserActivities(authUser?.id, updated);
      return updated;
    });
  }, [authUser?.id]);

  // Thùng rác chia sẻ / archive cho tab Được chia sẻ (ngoài phạm vi refactor Drive)
  const [sharedArchiveFile, setSharedArchiveFile] = useState<DriveItem | null>(null);
  useEffect(() => { setSharedArchiveFile(null); }, [activeTab, authUser?.id]);

  // Modal hạn mức phòng ban (không liên quan Drive cá nhân)
  const [isAdjustQuotaOpen, setIsAdjustQuotaOpen] = useState(false);
  const [selectedDeptForQuota, setSelectedDeptForQuota] = useState<DepartmentQuota | null>(null);

  // Toast notification
  const [notification, setNotification] = useState<{ type: 'success' | 'info' | 'error'; message: string } | null>(null);
  const showNotification = useCallback((message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 4000);
  }, []);

  // Hạn mức dung lượng cá nhân
  const fetchPersonalQuota = useCallback(async () => {
    try {
      const [quota, me] = await Promise.all([userApi.getMyQuota(), getMeApi()]);
      if (quota) {
        setPersonalQuota(quota);
        const quotaBytes = (quota as any)?.quotaBytes ?? (quota as any)?.QuotaBytes ?? 0;
        const usedBytes = (quota as any)?.usedBytes ?? (quota as any)?.UsedBytes ?? 0;
        const quotaGB = parseFloat((quotaBytes / (1024 * 1024 * 1024)).toFixed(2));
        const usedGB = parseFloat((usedBytes / (1024 * 1024 * 1024)).toFixed(2));
        const deptName = quota.departmentName || (quota as any)?.DepartmentName;
        setCurrentUser((prev) => ({
          ...prev,
          fullName: quota.fullName || (quota as any)?.FullName || prev.fullName,
          department: deptName || prev.department,
          storageQuotaGB: quotaGB,
          storageUsedGB: usedGB,
          phone: me.phoneNumber ?? prev.phone,
          jobTitle: me.jobTitle ?? prev.jobTitle,
          location: me.location ?? prev.location,
          timezone: me.timezone ?? prev.timezone,
        }));
      }
    } catch (error) {
      console.warn('Không thể nạp hạn mức Quota từ máy chủ:', error);
    }
  }, []);

  useEffect(() => {
    fetchPersonalQuota();
  }, [fetchPersonalQuota]);

  // ── Điều hướng sidebar / driveView ─────────────────────────────────────────

  useEffect(() => {
    const tab = NAV_TO_USER_TAB[activeNav];
    if (tab) setActiveTab(tab);
    const view = NAV_TO_DRIVE_VIEW[activeNav];
    if (view) setDriveView(view);
    if (activeNav === 'settings') setProfileActiveTab('info');
  }, [activeNav]);

  const handleDriveViewChange = (view: 'files' | 'trash') => {
    setDriveView(view);
    if (view === 'trash') setActiveNav('trash');
    else if (activeNav === 'trash') setActiveNav('dashboard');
  };

  // ── Tải xuống tệp dùng cho tab Được chia sẻ ────────────────────────────────

  const sharedDownloadsDisabledRef = useRef(false);

  const handleSharedDownloadItem = useCallback(async (item: DriveItem, confirmUnscanned?: () => Promise<boolean>) => {
    try {
      showNotification(`Đang chuẩn bị tải xuống "${item.name}"...`, 'info');
      await driveApi.downloadFile(item.id, item.name, item.archiveKind, confirmUnscanned);
    } catch (error: any) {
      if (error?.message === UNSCANNED_DOWNLOAD_DISABLED_MESSAGE) {
        sharedDownloadsDisabledRef.current = true;
      }
      showNotification(error?.message || 'Không thể tải tệp tin về máy.', 'error');
    }
  }, [showNotification]);

  const handleUpdateUserProfile = (updated: Partial<UserProfile>) => {
    setCurrentUser((prev) => ({ ...prev, ...updated }));
    addActivity('edit_profile', 'Cập nhật thông tin tài khoản');
  };

  const handleSaveDepartmentQuota = (deptId: string, newQuotaGB: number) => {
    setDepartmentQuotas((prev) =>
      prev.map((q) => {
        if (q.id === deptId) {
          const used = q.usedSpaceGB;
          const available = Math.max(0, newQuotaGB - used);
          const usagePercent = Math.round((used / newQuotaGB) * 100);
          return { ...q, allocatedQuotaGB: newQuotaGB, availableSpaceGB: available, usagePercent };
        }
        return q;
      })
    );
    showNotification('Đã cập nhật hạn mức lưu trữ phòng ban thành công!', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {notification && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between text-xs font-semibold animate-in fade-in zoom-in-95 ${notification.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : notification.type === 'error'
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : 'bg-blue-50 text-blue-800 border-blue-200'
            }`}
        >
          <span>{notification.message}</span>
          <button
            onClick={() => setNotification(null)}
            className="text-slate-400 hover:text-slate-600 font-bold ml-4 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Tab "Drive của tôi" — PersonalDriveTab chỉ mount khi activeTab === 'documents'
          → usePersonalDrive và API fetch drive không chạy khi user ở tab khác */}
      {activeTab === 'documents' && (
        <PersonalDriveTab
          ownerId={authUser?.id ?? ''}
          ownerFallback={currentUser.fullName || 'Tôi'}
          notify={(type, message) => showNotification(message, type)}
          onQuotaChanged={fetchPersonalQuota}
          quotaNotice={<PersonalQuotaNotice quota={personalQuota} onRefresh={fetchPersonalQuota} />}
          currentUser={{ id: currentUser.id, fullName: currentUser.fullName, email: currentUser.email }}
          userDepartment={currentUser.department}
          driveView={driveView}
          onViewChange={handleDriveViewChange}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
        />
      )}

      {/* Các tab ngoài phạm vi Drive cá nhân — giữ nguyên hành vi */}

      {activeTab !== 'documents' && (
        <ArchiveExplorerBoundary
          file={sharedArchiveFile}
          onClose={() => setSharedArchiveFile(null)}
          rootLabel="Được chia sẻ"
          parentBreadcrumb={[]}
          onDownloadPackage={() => sharedArchiveFile ? void handleSharedDownloadItem(sharedArchiveFile) : undefined}
        >
          <div className="tab-content-area">
            {activeTab === 'shared-store' && (
              <EmployeeSharedStoreView
                currentUser={currentUser}
                onShowToast={showNotification}
              />
            )}

            {activeTab === 'shared' && (
              <SharedFilesView
                onOpenItem={(file) => {
                  if (isOpenableArchive(file)) setSharedArchiveFile(file);
                  else void handleSharedDownloadItem(file);
                }}
                onDownloadItem={handleSharedDownloadItem}
                onShowToast={showNotification}
              />
            )}

            {activeTab === 'ai-notebook' && (
              <AiNotebookView onShowToast={showNotification} />
            )}

            {activeTab === 'storage' && (
              <StorageView
                personalQuota={personalQuota}
                onRefresh={fetchPersonalQuota}
                onShowToast={showNotification}
              />
            )}

            {activeTab === 'profile' && (
              <ProfileView
                currentUser={currentUser}
                onUpdateProfile={handleUpdateUserProfile}
                activities={activities}
                onShowToast={showNotification}
                onGoToDrive={() => setActiveTab('documents')}
                initialTab={profileActiveTab}
                onTabChange={setProfileActiveTab}
              />
            )}
          </div>
        </ArchiveExplorerBoundary>
      )}

      {/* Modal hạn mức phòng ban */}
      <AdjustQuotaModal
        isOpen={isAdjustQuotaOpen}
        onClose={() => setIsAdjustQuotaOpen(false)}
        quotas={departmentQuotas}
        selectedDeptQuota={selectedDeptForQuota}
        onSaveQuota={handleSaveDepartmentQuota}
      />
    </div>
  );
};
