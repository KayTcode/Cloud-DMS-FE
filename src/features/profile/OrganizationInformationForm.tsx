import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { getOrganizationInformation, saveOrganizationInformation, OrganizationInformation, OrganizationKind } from './profileApi';

export function OrganizationInformationForm({ kind, onSaved }: { kind: OrganizationKind; onSaved?: () => Promise<void> }) {
  const { updateUser } = useAuth();
  const [value, setValue] = useState<OrganizationInformation | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = async () => {
    setLoading(true); setError('');
    try { setValue(await getOrganizationInformation(kind)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Không thể tải thông tin.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { let active = true; setLoading(true); setValue(null); setError(''); setMessage('');
    getOrganizationInformation(kind).then(v => { if (active) setValue(v); })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : 'Không thể tải thông tin.'); })
      .finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [kind]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (!value || busy.current) return;
    busy.current = true; setSaving(true); setError(''); setMessage('');
    try {
      const saved = await saveOrganizationInformation(kind, value); setValue(saved);
      if (kind === 'tenant') updateUser({ tenantName: saved.name });
      setMessage('Đã lưu thông tin.');
      try { await onSaved?.(); } catch { setError('Đã lưu thông tin. Vui lòng tải lại để cập nhật màn hình tổng quan.'); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Không thể lưu thông tin.'); }
    finally { busy.current = false; setSaving(false); }
  };
  return <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
    <h3 className="text-base font-bold">{kind === 'tenant' ? 'Thông tin doanh nghiệp' : 'Thông tin phòng ban'}</h3>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {message && <p role="status" className="text-emerald-700">{message}</p>}
    {loading ? <p>Đang tải thông tin...</p> : !value ? <button onClick={load}>Thử lại</button> :
      <form onSubmit={save} className="space-y-4">
        <label className="block text-sm">Mã định danh<input className="block w-full border rounded-lg p-2 bg-slate-100" value={value.code} readOnly /></label>
        <fieldset disabled={saving} className="space-y-4">
          <label className="block text-sm">Tên<input className="block w-full border rounded-lg p-2" required maxLength={200} value={value.name} onChange={e => { setMessage(''); setValue({ ...value, name: e.target.value }); }} /></label>
          <label className="block text-sm">Mô tả<textarea className="block w-full border rounded-lg p-2" maxLength={500} value={value.description ?? ''} onChange={e => { setMessage(''); setValue({ ...value, description: e.target.value || null }); }} /></label>
        </fieldset>
        <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-blue-600 text-white disabled:opacity-50">{saving ? 'Đang lưu...' : 'Lưu thông tin'}</button>
      </form>}
  </section>;
}
