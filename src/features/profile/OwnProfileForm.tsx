import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { getMeApi } from '@/features/auth/api/authApi';
import { mapMe } from '@/features/auth/mapMe';
import { MeResponse } from '@/types/auth.types';
import { ProfileFields, saveOwnProfile } from './profileApi';

const fields = [
  ['firstName', 'Họ', 100], ['lastName', 'Tên', 100], ['phoneNumber', 'Số điện thoại', 25],
  ['jobTitle', 'Chức danh', 100], ['location', 'Địa điểm', 100], ['timezone', 'Múi giờ', 64],
] as const;
const extract = (me: MeResponse): ProfileFields => ({ firstName: me.firstName, lastName: me.lastName,
  phoneNumber: me.phoneNumber ?? null, jobTitle: me.jobTitle ?? null, location: me.location ?? null, timezone: me.timezone ?? null });

export function OwnProfileForm({ onSaved }: { onSaved?: (me: MeResponse) => void }) {
  const { updateUser } = useAuth();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [form, setForm] = useState<ProfileFields | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const load = async () => {
    setLoading(true); setError('');
    try { const value = await getMeApi(); setMe(value); setForm(extract(value)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Không thể tải hồ sơ.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { let active = true; getMeApi().then(value => {
    if (active) { setMe(value); setForm(extract(value)); }
  }).catch(e => { if (active) setError(e instanceof Error ? e.message : 'Không thể tải hồ sơ.'); })
    .finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (!form || busy.current) return;
    busy.current = true; setSaving(true); setError(''); setMessage('');
    try {
      await saveOwnProfile(form);
      setMessage('Đã lưu hồ sơ cá nhân.');
      try {
        const saved = await getMeApi();
        setMe(saved); setForm(extract(saved)); updateUser(mapMe(saved)); onSaved?.(saved);
      } catch {
        setError('Hồ sơ đã được lưu. Không thể tải lại thông tin; vui lòng tải lại trang.');
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Không thể lưu hồ sơ.'); }
    finally { busy.current = false; setSaving(false); }
  };
  return <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
    <h3 className="text-base font-bold">Hồ sơ cá nhân</h3>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {message && <p role="status" className="text-emerald-700">{message}</p>}
    {loading ? <p>Đang tải hồ sơ...</p> : !form ? <button onClick={load}>Thử lại</button> :
      <form onSubmit={save} className="space-y-4">
        <label className="block text-sm">Email<input className="block w-full border rounded-lg p-2 bg-slate-100" value={me?.email ?? ''} readOnly /></label>
        <fieldset disabled={saving} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {fields.map(([key, label, max]) => <label key={key} className="block text-sm">{label}
            <input className="block w-full border rounded-lg p-2" name={key} maxLength={max}
              required={key === 'firstName' || key === 'lastName'} value={form[key] ?? ''}
              placeholder={key === 'timezone' ? 'Asia/Ho_Chi_Minh' : undefined}
              onChange={e => { setMessage(''); setForm({ ...form, [key]: key === 'firstName' || key === 'lastName' ? e.target.value : e.target.value || null }); }} />
          </label>)}
        </fieldset>
        <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-blue-600 text-white disabled:opacity-50">{saving ? 'Đang lưu...' : 'Lưu hồ sơ'}</button>
      </form>}
  </section>;
}
