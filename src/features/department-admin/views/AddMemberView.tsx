import React, { useState } from 'react';
import { ArrowLeft, UserPlus, Mail, Phone, HardDrive, Sparkles, AlertTriangle, Loader2, Check } from 'lucide-react';
import { useDepartment } from '../context/DepartmentContext';
import { CreateEmployeePayload } from '../types';
import { QuotaUnitInput } from '@/components/common';
import { QuotaUnit, unitToBytes, formatQuotaAuto, formatQuotaWithUnit } from '@/utils/quotaUnitUtils';
import { bytesToGB } from '../utils/quotaUtils';
import { apiErrorMessage } from '../utils/apiErrorMessage';

interface AddMemberViewProps {
  onBack: () => void;
  /** Gọi sau khi tạo thành công — portal điều hướng sang tab nhân sự */
  onCreated: (activationEmailSent: boolean, email: string) => void;
}

export const AddMemberView: React.FC<AddMemberViewProps> = ({ onBack, onCreated }) => {
  const { summary, createEmployee } = useDepartment();

  const availableQuotaGB = bytesToGB(summary?.unallocatedDepartmentQuotaBytes);
  const maxQuotaBytes = Math.max(0, availableQuotaGB * 1024 * 1024 * 1024);
  const defaultInitialQuota = availableQuotaGB >= 5 ? 5 : Math.max(1, Math.floor(availableQuotaGB));

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [quotaValue, setQuotaValue] = useState<number>(defaultInitialQuota);
  const [quotaUnit, setQuotaUnit] = useState<QuotaUnit>('GB');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const currentQuotaBytes = unitToBytes(quotaValue, quotaUnit);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!firstName.trim() || !lastName.trim() || !email.trim()) {
      setErrorMessage('Vui lòng điền đầy đủ họ, tên và email nhân viên.');
      return;
    }

    if (maxQuotaBytes <= 0) {
      setErrorMessage('Phòng ban không còn dung lượng khả dụng để cấp cho nhân viên mới.');
      return;
    }

    if (currentQuotaBytes > maxQuotaBytes) {
      setErrorMessage(
        `Hạn mức cấp (${formatQuotaWithUnit(currentQuotaBytes, quotaUnit)}) vượt quá dung lượng khả dụng của phòng ban (${formatQuotaAuto(maxQuotaBytes)}).`
      );
      return;
    }

    if (currentQuotaBytes <= 0) {
      setErrorMessage('Hạn mức Quota phải lớn hơn 0.');
      return;
    }

    const payload: CreateEmployeePayload = {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      phoneNumber: phoneNumber.trim() || undefined,
      storageQuotaBytes: currentQuotaBytes,
    };

    setIsSubmitting(true);
    try {
      const { activationEmailSent } = await createEmployee(payload);
      onCreated(activationEmailSent, payload.email);
    } catch (err: any) {
      setErrorMessage(apiErrorMessage(err, 'Không thể thêm nhân viên. Vui lòng kiểm tra lại.'));
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mt-5 space-y-5 animate-in fade-in duration-200">
      {/* Điều hướng */}
      <div className="flex items-center gap-2 text-xs">
        <button
          onClick={onBack}
          className="text-blue-600 hover:text-blue-700 hover:underline font-medium flex items-center gap-1 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Quay lại</span>
        </button>
        <span className="text-slate-400">/</span>
        <span className="text-slate-600 font-medium">Mời nhân viên mới</span>
      </div>

      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
        {/* Tiêu đề */}
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 tracking-tight">Mời nhân viên vào phòng ban</h3>
              <p className="text-xs text-slate-500">{summary?.departmentName ?? 'Phòng ban'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-semibold px-3.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
          >
            Hủy
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Banner kích hoạt email */}
          <div className="p-3 bg-blue-50 border border-blue-100 rounded-xl flex items-start gap-2.5 text-xs text-blue-900">
            <Sparkles className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              <strong>Thư mời kích hoạt bảo mật (48 giờ):</strong> Tài khoản nhân viên sẽ được tạo ở trạng thái chờ kích hoạt. Hệ thống sẽ gửi email kèm liên kết bảo mật để nhân viên tự tạo mật khẩu lần đầu.
            </div>
          </div>

          {/* Họ và Tên */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Họ <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Nguyễn"
                className="w-full px-3 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Tên đệm và tên <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Văn An"
                className="w-full px-3 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          {/* Email */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Email nhân viên <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Nhập email nhân viên..."
                className="w-full pl-9 pr-3 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono"
              />
            </div>
          </div>

          {/* Số điện thoại */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Số điện thoại <span className="text-slate-400 font-normal">(Tuỳ chọn)</span>
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="Nhập số điện thoại..."
                className="w-full pl-9 pr-3 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          {/* Hạn mức quota */}
          <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-2">
            <div className="flex items-center gap-2.5 mb-2">
              <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                <HardDrive className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-800">Hạn mức lưu trữ ban đầu</p>
                <p className="text-[11px] text-slate-500">Dung lượng cá nhân phân bổ cho nhân viên này</p>
              </div>
            </div>
            <QuotaUnitInput
              value={quotaValue}
              unit={quotaUnit}
              onChange={(val, u) => { setQuotaValue(val); setQuotaUnit(u); }}
              maxBytes={maxQuotaBytes}
              label=""
              required
              disabled={maxQuotaBytes <= 0}
              placeholder="5"
            />
            {maxQuotaBytes <= 0 && (
              <div className="mt-2 p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Phòng ban đã hết dung lượng lưu trữ khả dụng. Vui lòng yêu cầu Quản trị viên cấp thêm Quota cho phòng ban.
                </span>
              </div>
            )}
          </div>

          {/* Nút hành động */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onBack}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={isSubmitting || maxQuotaBytes <= 0}
              className="px-5 py-2 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors shadow-2xs flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang gửi thư mời...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Gửi thư mời nhân viên</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
