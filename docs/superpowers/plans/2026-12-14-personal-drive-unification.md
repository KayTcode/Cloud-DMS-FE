# Plan: Đồng bộ "Drive cá nhân" giữa User và Department Admin

- **Ngày:** 2026-12-14
- **Phạm vi:** Cloud-DMS-FE (chính), Cloud-DMS (một thay đổi DTO bổ sung — xem D1)
- **Trạng thái:** `APPROVED`

---

## 1. Bối cảnh

Hai màn hình cùng hiển thị **Drive cá nhân** và cùng dùng `DriveView`, nhưng mỗi bên tự viết phần dữ liệu và thao tác:

| Role | Màn hình | Logic nằm ở |
|---|---|---|
| User | "Drive của tôi" | [UserPortal.tsx](../../../src/features/user/UserPortal.tsx) (~700 dòng, trộn với profile, storage, AI…) |
| Department Admin | "Tài liệu của tôi" | [useDepartmentDrive.ts](../../../src/features/department-admin/hooks/useDepartmentDrive.ts) + [DepartmentFilesView.tsx](../../../src/features/department-admin/views/DepartmentFilesView.tsx) |

Do viết hai lần nên hai bên đã lệch nhau.

### 1.1 Các điểm lệch hiện tại

| # | Phần | User | Department Admin | Mức độ |
|---|---|---|---|---|
| L1 | Tìm kiếm | `driveApi.searchFiles` (tìm lai, theo nội dung), debounce 350ms | Chỉ lọc tên/metadata ở client, thư mục hiện tại | Cao |
| L2 | Mapper dữ liệu tệp | `mapFileEntryToDriveItem` | `mapDriveChildrenToItems`: `sharedWith=[]`, `updatedAt=createdAt`, không có `storageProvider` | Cao |
| L3 | Nguồn danh sách | `GET /users/me/files` (không có `filter` → nhánh "all" trên BE; nhưng chia sẻ hiện đại dùng `ResourceGrants` không phải `FileShares`, nên thực tế chỉ trả tệp cá nhân, `pageSize=100`) + `folderApi.getRoot/getChildren` | `GET /drive/children?drive=personal` (đúng phạm vi Drive cá nhân, có `isReadOnly`, `breadcrumb`) | Cao |
| L4 | Di chuyển thư mục | Có `MoveFolderModal` | Không có | Trung bình |
| L5 | Thùng rác | `DriveTrashView` riêng | Thùng rác dựng sẵn trong `DriveView`, lọc tên ở client | Trung bình |
| L6 | `isReadOnly` | Truyền từ API | Không truyền (chỉ dùng `moveReadOnly`) | Trung bình |
| L7 | Xoá tệp | Không hỏi xác nhận | `window.confirm` | Thấp |
| L8 | Đổi tên tệp | Tải lại danh sách | Sửa state local | Thấp |
| L9 | Tạo thư mục | `NewFolderModal` chung | Modal tự viết | Thấp |
| L10 | Thành phần UI | Có `PendingUploadsSection`, `PersonalQuotaNotice` | Không có | Thấp |
| L11 | Sắp xếp mặc định | `updatedAt` | `name` | Thấp |
| L12 | Code chết | — | Modal đổi tên thư mục không bao giờ mở; `docModals` không dùng | Thấp |
| L13 | Kiểu thông báo | `showNotification(msg, type)` | `onAddToast(type, msg)` (đảo tham số) | Thấp |

> **Lưu ý:** Dấu sao (star/favorite) đã loại khỏi scope theo quyết định của Human. Không implement.

---

## 2. Mục tiêu và nguyên tắc

**Mục tiêu:** một nguồn logic duy nhất cho Drive cá nhân. Hai role chỉ khác nhau ở *cấu hình* (nhãn, khung thông báo, callback hạn mức), không khác ở *hành vi*.

**Nguyên tắc:**

1. **Một hook, một màn hình dùng chung.** Logic nằm trong `features/drive`, không nằm trong `user` hay `department-admin`.
2. **Một mapper.** Mọi tệp từ API đi qua một hàm chuyển đổi duy nhất.
3. **Hook không biết UI.** Hook nhận `notify(type, message)` và `confirm(...)`, không gọi `window.confirm` hay tự render toast.
4. **Tách từng bước, mỗi bước chạy được và có test.** Chuyển User sang hook mới trước (giữ nguyên hành vi), rồi mới chuyển Department Admin.
5. Code mới/sửa có comment ngắn bằng tiếng Việt giải thích mục đích.

**Ngoài phạm vi:** Kho chung (`SharedStoreView`, `EmployeeSharedStoreView`), "Được chia sẻ", AI Notebook, dấu sao. Ghi nhận ở mục 8 để làm sau.

---

## 3. Kiến trúc đích

```
features/drive/
├── api/
│   └── driveItemMapper.ts        ← MỚI: mapper duy nhất (gộp mapDriveChildrenToItems + mapFileEntryToDriveItem)
├── hooks/
│   └── usePersonalDrive.ts       ← MỚI: toàn bộ state + thao tác Drive cá nhân
└── components/
    └── PersonalDriveScreen.tsx   ← MỚI: render DriveView / DriveTrashView / các modal

features/user/UserPortal.tsx                      → chỉ render <PersonalDriveScreen variant="user" …/>
features/department-admin/views/DepartmentDriveContainer.tsx → chỉ render <PersonalDriveScreen variant="department-admin" …/>
features/department-admin/hooks/useDepartmentDrive.ts       → XOÁ
features/department-admin/views/DepartmentFilesView.tsx     → XOÁ
features/department-admin/views/departmentDriveItems.ts     → giữ cho Kho chung, phần file gọi mapper chung
```

### 3.1 Hợp đồng `usePersonalDrive`

```ts
interface UsePersonalDriveOptions {
  ownerId: string;                    // id người dùng hiện tại (driveOwnerId)
  departmentId?: string;              // truyền khi upload từ Department Admin
  historyKey: string;                 // khoá state lịch sử trình duyệt, tránh đụng nhau giữa các portal
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
  confirm: (opts: { title: string; message: string }) => Promise<boolean>;
  onQuotaChanged?: () => void;        // gọi sau upload / xoá / khôi phục
}

interface UsePersonalDriveResult {
  // Điều hướng
  currentFolderId: string | null;
  navigateToFolder(id: string | null, pushToHistory?: boolean): void;
  breadcrumb: BreadcrumbItem[];
  isReadOnly: boolean;

  // Dữ liệu
  folders: FolderDto[];
  items: DriveItem[];
  isLoading: boolean;
  errorMessage: string | null;
  refresh(): Promise<void>;
  refreshAfterMove(): Promise<void>;

  // Tìm kiếm (server, debounce)
  searchQuery: string;
  setSearchQuery(q: string): void;
  isServerSearch: boolean;

  // Thao tác
  deleteFile(id: string): Promise<void>;
  trashFolder(id: string): Promise<void>;
  renameFile(id: string, name: string): Promise<void>;
  renameFolder(id: string, name: string): Promise<void>;
  createFolder(name: string, parentId?: string | null): Promise<void>;
  moveFolder(folderId: string, targetParentId: string | null): Promise<void>;
  confirmHandover(folderId: string): Promise<void>;
  download(item: DriveItem): Promise<void>;
  downloadsDisabled: boolean;

  // Upload
  upload: ReturnType<typeof useDriveBatchUpload>;
}
```

### 3.2 Props `PersonalDriveScreen`

```ts
interface PersonalDriveScreenProps {
  drive: UsePersonalDriveResult;
  rootLabel: string;                  // "Drive của tôi" | "Tài liệu của tôi"
  view: 'files' | 'trash';
  onViewChange(view: 'files' | 'trash'): void;
  quotaNotice?: React.ReactNode;      // User truyền <PersonalQuotaNotice/>, Department Admin truyền hạn mức phòng ban hoặc bỏ trống
}
```

Màn hình này sở hữu: `ArchiveExplorerBoundary`, `PendingUploadsSection`, `DriveView`, `DriveTrashView`, `ShareModal`, `NewFolderModal`, `MoveFolderModal`, `DriveUploadModals`, `UnscannedDownloadDialog`, `ConfirmDialog`.

---

## 4. Quyết định

| ID | Câu hỏi | Quyết định |
|---|---|---|
| **D1** | Nguồn danh sách chung là gì? | `GET /drive/children?drive=personal` cho cả hai; bổ sung `UpdatedAt`, `IsShared`, `StorageProviderName` vào `DriveFileDto` (không thêm `IsStarred`). `APPROVED` |
| **D2** | Drive của User có mất tệp không? | Đã làm rõ: `FileShares` cũ không cover `ResourceGrants` hiện đại; User đã chỉ thấy tệp cá nhân. Không có rủi ro. `N/A` |
| **D3** | Phạm vi tìm kiếm | Giữ tìm rộng như User hiện tại. `APPROVED` |
| **D4** | Xoá tệp có hỏi xác nhận? | Có, dùng `ConfirmDialog` cho cả hai. `APPROVED` |
| **D5** | Sắp xếp mặc định | `updatedAt` (mới nhất lên đầu) cho cả hai. `APPROVED` |
| **D6** | Dấu sao | **Loại khỏi scope.** Không implement. `APPROVED` |

---

## 5. Các bước thực hiện

Mỗi bước kết thúc ở trạng thái build được, test pass, có thể review riêng.

### Bước 0 — Khoá hành vi hiện tại bằng test (trước khi refactor)

**Mục đích:** biết chắc refactor không làm hỏng User.

- Tạo `src/features/user/UserPortal.drive.test.tsx`: mock `driveApi`, `folderApi`; kiểm tra
  - gõ từ khoá → sau 350ms gọi `searchFiles(term, folderId)` đúng 1 lần;
  - xoá từ khoá → gọi lại danh sách;
  - xoá tệp → gọi `moveToTrash`, tệp biến mất.
- Bổ sung vào `DepartmentFilesView.test.tsx` các test *mô tả hành vi mong muốn* cho L1 — đánh dấu `it.todo` để bật ở Bước 4.

**Kiểm tra:** `npm run lint` · `npm test -- src/features/user src/features/department-admin`

### Bước 1 — Backend: bổ sung trường cho `DriveFileDto`

- [Cloud-DMS/.../Drive/DTOs/FolderDto.cs](../../../../Cloud-DMS/src/CleanArchCqrs.Application/Features/Drive/DTOs/FolderDto.cs): thêm `init` property `UpdatedAt`, `IsShared`, `StorageProviderName`.
- Handler `GetDriveChildren`: chiếu thêm các trường trên (`Include(StorageProvider)`, `Shares.Any(...)`).
- Unit test handler: tệp có share → `IsShared = true`.
- Cập nhật `.sdd` SPEC tương ứng (contract additive).

**Kiểm tra:** `dotnet build` · `dotnet test`

### Bước 2 — Mapper chung

- Tạo `src/features/drive/api/driveItemMapper.ts`:
  - `mapDriveFile(dto)` — dùng cho cả `/drive/children`, `/users/me/files`, `/files/search`;
  - `mapDriveFolder(dto, ownerFallback)`.
- `mapFileEntryToDriveItem` (driveApi.ts) và phần file của `mapDriveChildrenToItems` gọi lại `mapDriveFile` → không còn hai bản logic.
- Test: `driveItemMapper.test.ts` — đủ trường `sharedWith`, `updatedAt`, `storageProvider`, `metadata`, `expiresAt`, `scanStatus`; `departmentDriveItems.test.ts` vẫn pass.

**Kiểm tra:** `npm run lint` · `npm test -- src/features/drive src/features/department-admin`

### Bước 3 — Tạo `usePersonalDrive` và chuyển **User** sang dùng

- Tạo `src/features/drive/hooks/usePersonalDrive.ts` theo hợp đồng mục 3.1. Lấy logic từ `UserPortal.tsx` (fetch, search debounce, history, rename, move, trash, delete, download, upload).
- Danh sách lấy từ `folderApi.getDriveChildren('personal', { folderId })` — một lần gọi trả cả `folders`, `files`, `breadcrumb`, `isReadOnly`.
- Có từ khoá → `driveApi.searchFiles(term, currentFolderId)`, đặt `isServerSearch = true`.
- Chống ghi đè do request cũ về muộn: giữ `requestId` tăng dần, bỏ kết quả không khớp.
- Tạo `src/features/drive/components/PersonalDriveScreen.tsx` theo mục 3.2.
- `UserPortal.tsx`: xoá phần Drive, chỉ còn
  ```tsx
  const drive = usePersonalDrive({ ownerId, historyKey: 'dmsUserFolderNav', notify, confirm, onQuotaChanged: fetchPersonalQuota });
  <PersonalDriveScreen drive={drive} rootLabel="Drive của tôi" quotaNotice={<PersonalQuotaNotice …/>} … />
  ```
- `searchQuery` vẫn lấy từ `AppContext` — hook nhận qua option `searchQuery`/`onSearchChange` nếu có.
- Test: `usePersonalDrive.test.ts` (renderHook) cho search debounce, delete (có confirm), rename, move, request cũ bị bỏ. Test Bước 0 phải vẫn pass.

**Kiểm tra:** `npm run lint` · `npm test` · chạy thử tay màn User: duyệt thư mục, Back/Forward, tìm, xoá, đổi tên, tải lên, tải xuống, thùng rác.

### Bước 4 — Chuyển **Department Admin** sang dùng chung

- `DepartmentDriveContainer.tsx`:
  ```tsx
  const drive = usePersonalDrive({ ownerId, departmentId: department.id, historyKey: 'dmsFolderNav', notify: onAddToast, confirm, onQuotaChanged: onQuotaUpdated });
  <PersonalDriveScreen drive={drive} rootLabel="Tài liệu của tôi" view={…} onViewChange={onTabChange} />
  ```
- Giữ đồng bộ `searchFilter` / `onSearchChange` / `initialTab` / `onTabChange` mà `DepartmentAdminPortal` đang truyền.
- Thùng rác dùng `DriveTrashView` (giải quyết L5). Bỏ các prop `trashItems`, `onRestoreItem`, `onPermanentDelete`… khỏi lời gọi `DriveView`.
- Xoá: `useDepartmentDrive.ts`, `DepartmentFilesView.tsx` (giải quyết L12).
- Viết lại `DepartmentFilesView.test.tsx` → `DepartmentDriveContainer.test.tsx`; bật các `it.todo` ở Bước 0.
- Cập nhật import ở `views/index.ts`, `DepartmentAdminPortal.tsx`.

**Kiểm tra:** `npm run lint` · `npm test` · chạy thử tay màn Department Admin với cùng danh sách thao tác như Bước 3.

### Bước 5 — Dọn dẹp `DriveView`

Sau Bước 4 không còn ai dùng thùng rác dựng sẵn cho Drive cá nhân. Kiểm tra `SharedStoreView` còn dùng không:

- Nếu không: xoá các prop `trashItems`, `trashTotalCount`, `trashTotalSizeBytes`, `isLoadingTrash`, `onRefreshTrash`, `onRestoreItem`, `onPermanentDelete`, `trashLabel` khỏi `DriveView`.
- Nếu còn: giữ lại, ghi chú trong code là "chỉ Kho chung dùng".
- Xoá nhánh `internalSearchQuery` nếu mọi nơi gọi đều truyền `onSearchChange`.

**Kiểm tra:** `npm run lint` · `npm test` · `npm run build`

### Bước 6 — Kiểm tra cuối

- `npm run test:e2e:all` (nếu môi trường có backend chạy).
- Bảng đối chiếu tay, đánh dấu từng ô ở cả hai role:

| Thao tác | User | Dept Admin |
|---|---|---|
| Duyệt thư mục, Back/Forward | ☐ | ☐ |
| Tìm theo tên | ☐ | ☐ |
| Tìm theo nội dung (có snippet) | ☐ | ☐ |
| Biểu tượng "đã chia sẻ" hiện đúng | ☐ | ☐ |
| Xoá tệp (có xác nhận) → thùng rác | ☐ | ☐ |
| Khôi phục / xoá vĩnh viễn | ☐ | ☐ |
| Đổi tên tệp / thư mục | ☐ | ☐ |
| Di chuyển tệp / thư mục | ☐ | ☐ |
| Tạo thư mục | ☐ | ☐ |
| Tải lên tệp / thư mục, trùng tên | ☐ | ☐ |
| Tải xuống, tệp chưa quét virus | ☐ | ☐ |
| Mở gói lưu trữ (archive) | ☐ | ☐ |
| Thư mục chờ bàn giao (chỉ đọc) | ☐ | ☐ |

---

## 6. Danh sách tệp bị ảnh hưởng

| Tệp | Thay đổi |
|---|---|
| `Cloud-DMS/.../Drive/DTOs/FolderDto.cs` | Thêm trường (Bước 1) |
| `Cloud-DMS/.../Drive/Queries/GetDriveChildren/*` | Chiếu thêm trường (Bước 1) |
| `src/features/drive/api/driveItemMapper.ts` | Mới |
| `src/features/drive/api/driveApi.ts` | `mapFileEntryToDriveItem` gọi mapper chung |
| `src/features/drive/hooks/usePersonalDrive.ts` | Mới |
| `src/features/drive/components/PersonalDriveScreen.tsx` | Mới |
| `src/features/drive/views/DriveView.tsx` | Dọn prop (Bước 5) |
| `src/features/user/UserPortal.tsx` | Bỏ ~350 dòng logic Drive |
| `src/features/department-admin/views/DepartmentDriveContainer.tsx` | Dùng hook chung |
| `src/features/department-admin/hooks/useDepartmentDrive.ts` | Xoá |
| `src/features/department-admin/views/DepartmentFilesView.tsx` | Xoá |
| `src/features/department-admin/views/departmentDriveItems.ts` | Phần file gọi mapper chung |
| `src/features/department-admin/views/index.ts`, `DepartmentAdminPortal.tsx` | Cập nhật import |
| Test liên quan | Thêm / viết lại như từng bước |

---

## 7. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| ~~Đổi nguồn danh sách của User làm "mất" tệp được chia sẻ ở gốc~~ | Rủi ro đã loại trừ: chia sẻ hiện đại dùng `ResourceGrants`; User kiểm thử thực tế chỉ thấy tệp cá nhân. |
| Hai portal dùng chung `window.history` state | `historyKey` riêng cho từng portal |
| Ô tìm kiếm header (`AppContext`) và ô tìm trong `DriveView` lệch nhau | Hook nhận `searchQuery` từ ngoài khi có, chỉ có một nguồn sự thật |
| `/files/search` bị rate limit `file-search` | Giữ debounce 350ms, huỷ kết quả request cũ |
| Xoá `DepartmentFilesView` làm hỏng test khác | Bước 4 cập nhật toàn bộ import và test tham chiếu |

---

## 8. Việc để sau (ngoài phạm vi)

- Dấu sao (star/favorite): loại theo quyết định Human 2026-12-14.
- Kho chung (`SharedStoreView`, `EmployeeSharedStoreView`) cũng chỉ lọc client — có thể áp dụng cùng mô hình `useDriveListing(drive: 'personal' | 'shared')` sau khi plan này xong.
- `/files/search` lọc theo `DriveKind` (liên quan D3).
- Nhãn "Hệ thống lưu trữ cục bộ" trong `DocumentDetailsModal` thực chất là "đang chờ đẩy từ MinIO lên kho".

---

## AI Agent Recommendation

- **Đề xuất:** Thực hiện theo thứ tự Bước 0 → 6. Bước 1 (BE) chỉ thêm trường, không phá API cũ.
- **Evidence:** đối chiếu code tại `UserPortal.tsx`, `useDepartmentDrive.ts`, `DepartmentFilesView.tsx`, `departmentDriveItems.ts`, `driveApi.ts`, `GetMyFilesQueryHandler.cs`, `FolderDto.cs`.
- **Chưa kiểm chứng:** chưa xác nhận giới hạn phân trang của `/drive/children`.
- **Đã kiểm chứng:** `GetMyFilesQueryHandler` dùng `FileShares` cho filter shared; chia sẻ hiện đại dùng `ResourceGrants`; User kiểm thử thực tế chỉ thấy tệp cá nhân → D2 không còn chặn implementation.
- **Trạng thái:** `APPROVED`

## Human Final Review

- **Reviewer:** Human (project owner)
- **Quyết định:** D1=APPROVED (bỏ IsStarred); D2=N/A (đã làm rõ); D3=Giữ tìm rộng; D4=Có xác nhận; D5=updatedAt. D6=Dấu sao loại khỏi scope.
- **Decision:** `APPROVED`
- **Thời điểm:** 2026-12-14
