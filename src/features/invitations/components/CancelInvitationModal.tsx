import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button, ModalWrapper } from '@/components/common';
import type { PendingInvitationDto } from '../types/invitation.types';

interface CancelInvitationModalProps {
  invitation: PendingInvitationDto | null;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: (userId: string) => void;
}

export const CancelInvitationModal: React.FC<CancelInvitationModalProps> = ({
  invitation,
  isSubmitting,
  onClose,
  onConfirm,
}) => {
  return (
    <ModalWrapper
      isOpen={invitation !== null}
      onClose={onClose}
      title="Hủy lời mời"
      icon={<AlertTriangle className="w-4 h-4 text-rose-600" />}
      maxWidth="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Giữ lại
          </Button>
          <Button
            variant="danger"
            isLoading={isSubmitting}
            onClick={() => invitation && onConfirm(invitation.userId)}
          >
            Xác nhận hủy
          </Button>
        </>
      }
    >
      {invitation && (
        <div className="space-y-3 text-sm text-slate-600">
          {(invitation.roleName === 'TenantAdmin' || invitation.roleName === 'DepartmentAdmin') && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs leading-relaxed">
              <strong>Lưu ý:</strong> Nếu tài khoản này là Quản trị viên hoặc Trưởng phòng duy nhất của tổ chức/phòng ban đang chờ kích hoạt, hệ thống sẽ từ chối hủy đơn lẻ. Vui lòng sử dụng tính năng <strong>&quot;Thay thế Quản trị viên / Trưởng phòng&quot;</strong> tại màn hình quản lý tương ứng.
            </div>
          )}
          <p>
            Bạn sắp hủy lời mời gửi tới{' '}
            <strong className="text-slate-900">{invitation.email}</strong>. Hãy kiểm tra kỹ địa chỉ
            email trước khi xác nhận.
          </p>
        </div>
      )}
    </ModalWrapper>
  );
};
