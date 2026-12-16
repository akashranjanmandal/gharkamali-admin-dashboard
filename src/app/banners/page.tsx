'use client';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { usePagePerms } from '@/lib/perms';

export default function AdminBannersPage() {
  const qc = useQueryClient();
  const pp = usePagePerms('marketing');
  const [modal, setModal] = useState<any>(null);
  const [form, setForm] = useState<any>({});

  const { data: banners, isLoading } = useQuery({ queryKey: ['admin-banners'], queryFn: AdminAPI.banners });

  const saveMut = useMutation({
    mutationFn: (data: any) => {
      if (modal.new && !(data.image instanceof File)) throw new Error('Please choose a banner image');
      const fd = new FormData();
      Object.entries(data).forEach(([k, v]) => {
        if (k === 'image' && v instanceof File) fd.append('image', v);
        else if (k !== 'image' && k !== 'image_url' && v !== undefined && v !== null) fd.append(k, String(v));
      });
      return modal.id ? AdminAPI.updateBanner(modal.id, fd) : AdminAPI.createBanner(fd);
    },
    onSuccess: () => { toast.success('Banner saved — live in the app'); setModal(null); qc.invalidateQueries({ queryKey: ['admin-banners'] }); },
    onError: (e: any) => toast.error(e.message)
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => AdminAPI.deleteBanner(id),
    onSuccess: () => { toast.success('Banner removed'); qc.invalidateQueries({ queryKey: ['admin-banners'] }); },
    onError: (e: any) => toast.error(e.message)
  });

  const f = (k: string, v: any) => setForm((p: any) => ({ ...p, [k]: v }));

  const list = Array.isArray(banners) ? banners : [];

  return (
    <AdminLayout>
      <div style={{ marginBottom: 32, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 className="page-title" style={{ marginBottom: 4 }}>App Banners</h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Advertisement images on the app home screen. Wide images work best (about 1200 × 500 px).</p>
        </div>
        {pp.create && <button onClick={() => { setForm({ title: '', display_order: 0, is_active: true }); setModal({ new: true }); }} className="btn btn-primary" style={{ height: 44 }}>+ Upload Banner</button>}
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th style={{ width: 60 }}>Order</th>
              <th>Banner</th>
              <th>Title</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              Array(3).fill(0).map((_, i) => (
                <tr key={i}>
                  {Array(5).fill(0).map((_, j) => (
                    <td key={j}><div className="skeleton" style={{ height: 20, width: '80%' }} /></td>
                  ))}
                </tr>
              ))
            ) : list.length === 0 ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>No banners yet. Upload one to show it on the app home screen.</td></tr>
            ) : list.map((b: any) => (
              <tr key={b.id}>
                <td style={{ fontWeight: 600, color: 'var(--text-muted)' }}>#{b.display_order}</td>
                <td>
                  <img src={b.image_url} alt={b.title || 'banner'} style={{ width: 144, height: 60, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }} />
                </td>
                <td style={{ fontWeight: 600, color: 'var(--text)' }}>{b.title || <span style={{ color: 'var(--text-faint)', fontWeight: 400 }}>—</span>}</td>
                <td><span className={`badge ${b.is_active ? 'badge-forest' : 'badge-gold'}`}>{b.is_active ? 'Live' : 'Hidden'}</span></td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    {pp.edit && <button onClick={() => { setForm({ ...b }); setModal(b); }} className="btn btn-sm btn-ghost" style={{ padding: '6px 12px' }}>Edit</button>}
                    {pp.del && <button onClick={() => window.confirm('Remove this banner from the app?') && deleteMut.mutate(b.id)} className="btn btn-sm btn-danger-ghost" style={{ padding: '6px' }}>
                      Remove
                    </button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <div className="modal-overlay">
          <div className="modal-box" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="modal-header">
              <h3>{modal.new ? 'Upload Banner' : 'Edit Banner'}</h3>
              <button className="modal-close" onClick={() => setModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>Banner Image {modal.new ? '*' : ''}</label>
                <input type="file" className="input" onChange={e => f('image', e.target.files?.[0])} accept="image/*" />
                {form.image_url && !form.image && <img src={form.image_url} alt="Current" style={{ marginTop: 8, borderRadius: 8, width: '100%', aspectRatio: '2.4', objectFit: 'cover', border: '1px solid var(--border)' }} />}
                {form.image && <img src={URL.createObjectURL(form.image)} alt="Preview" style={{ marginTop: 8, borderRadius: 8, width: '100%', aspectRatio: '2.4', objectFit: 'cover', border: '1px solid var(--border)' }} />}
                <p style={{ fontSize: '0.75rem', marginTop: 6, color: 'var(--text-muted)' }}>Shown cropped to a wide strip (preview above matches the app). JPG/PNG up to 10 MB.</p>
              </div>
              <div className="form-group">
                <label>Title (only for this list)</label>
                <input className="input" value={form.title || ''} onChange={e => f('title', e.target.value)} placeholder="e.g. Winter makeover offer" />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Display Order</label>
                  <input type="number" className="input" value={form.display_order ?? 0} onChange={e => f('display_order', parseInt(e.target.value) || 0)} />
                </div>
                <div className="form-group" style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 10 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', margin: 0 }}>
                    <input type="checkbox" checked={!!form.is_active} onChange={e => f('is_active', e.target.checked)} />
                    Live in the app
                  </label>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setModal(null)} className="btn btn-ghost">Cancel</button>
              <button onClick={() => saveMut.mutate(form)} disabled={saveMut.isPending} className="btn btn-primary">{saveMut.isPending ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
