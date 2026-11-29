import apiClient from '@/api/axiosClient';
import { MeResponse } from '@/types/auth.types';
import { BASE_URL } from '@/api/axiosClient';

export const getMeApi = async (): Promise<MeResponse> => {
  const response = await apiClient.get<any, MeResponse>('/me');
  return response;
};

export interface UpdateMePayload {
  fullName: string;
  phone?: string;
  jobTitle?: string;
  location?: string;
  timezone?: string;
  language?: string;
}

const VALID_LANGS = new Set(['vi', 'en']);
// IANA/Windows IDs contain '/' or are single-word Windows IDs (no spaces, no GMT± pattern)
const isValidTimezone = (tz: string) => tz.includes('/') || /^[A-Za-z_]+$/.test(tz);

export const updateMeApi = async (payload: UpdateMePayload): Promise<void> => {
  const parts = payload.fullName.trim().split(/\s+/);
  const firstName = parts[0] ?? '';
  const lastName = parts.slice(1).join(' ') || firstName;
  const tz = payload.timezone && isValidTimezone(payload.timezone) ? payload.timezone : null;
  const lang = payload.language && VALID_LANGS.has(payload.language) ? payload.language : null;
  await apiClient.put('/me', {
    firstName,
    lastName,
    phoneNumber: payload.phone || null,
    jobTitle: payload.jobTitle || null,
    location: payload.location || null,
    timezone: tz,
    language: lang,
  });
};

/**
 * Trả về URL để điều hướng trình duyệt đến bắt đầu luồng Google OAuth.
 * mode='login': đăng nhập thông thường.
 * mode='invitation': nhận lời mời với token kèm theo.
 */
export const googleStartUrl = (mode: 'login' | 'invitation', invitationToken?: string): string => {
  let url = `${BASE_URL}/auth/google/start?mode=${mode}`;
  if (mode === 'invitation' && invitationToken) {
    url += `&invitation=${encodeURIComponent(invitationToken)}`;
  }
  return url;
};
