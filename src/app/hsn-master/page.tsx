'use client';
// GST / HSN / SAC master: the codes and rates every invoice line resolves to
// (services by service type, vermicompost, surcharges, add-ons, products by
// keyword). Changes apply to new invoices only. Deactivating keeps the code on
// record. The second tab lists store products that still fall back to a name
// guess, so they can be given an HSN on the product or its category.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import Link from 'next/link';
import AdminLayout from '@/components/AdminLayout';
import { PricingAPI } from '@/lib/commerceApi';
import { usePerms } from '@/lib/perms';

const RATES = ['', '0', '5', '12', '18', '28', '40']; // server-accepted values ('' = no fixed rate)
type Form = { id?: number; code: string; description: string; kind: 'goods' | 'service'; gst_rate: string; unit: string; keywords: string; applies_to: string; sort_order: string; is_active: boolean };
const EMPTY: Form = { code: '', description: '', kind: 'goods', gst_rate: '', unit: '', keywords: '', applies_to: '', sort_order: '100', is_active: true };

export default function HsnMasterPage() {
  const qc = useQueryClient();
  const perms = usePerms();
  const canEdit = perms.isSuperAdmin; // backend: /admin/hsn-master is not in an RBAC module yet → Super Admin only
  const [tab, setTab] = useState<'codes' | 'unmapped'>('codes');
  const [showInactive, setShowInactive] = useState(false);
  const [form, setForm] = useState<Form | null>(null);

  const { data, isLoading } = useQuery({ queryKey: ['hsn-master'], queryFn: PricingAPI.hsnMaster });
  const rows: any[] = (data as any)?.data || [];
  const meta = (data as any)?.meta || {};
  const shown = showInactive ? rows : rows.filter((r) => r.is_active);
  const { data: unmapped, isLoading: unmappedLoading } = useQuery({ queryKey: ['hsn-unmapped'], queryFn: PricingAPI.unmappedProducts, enabled: tab === 'unmapped' });
  const unmappedRows: any[] = Array.isArray(unmapped) ? unmapped : [];
  const refresh = () => { qc.invalidateQueries({ queryKey: ['hsn-master'] }); qc.invalidateQueries({ queryKey: ['hsn-unmapped'] }); };

  const saveMut = useMutation({
    mutationFn: () => {
      const f = form!;
      const b = {
        code: f.code.trim(), description: f.description.trim(), kind: f.kind, gst_rate: f.gst_rate === '' ? null : Number(f.gst_rate),
        unit: f.unit.trim() || null, keywords: f.keywords, applies_to: f.applies_to, sort_order: Number(f.sort_order) || 100, is_active: f.is_active,
      };
      return f.id ? PricingAPI.updateHsn(f.id, b) : PricingAPI.createHsn(b);
    },
    onSuccess: () => { toast.success('Saved. New invoices use it.'); setForm(null); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const deactivateMut = useMutation({
    mutationFn: (id: number) => PricingAPI.deactivateHsn(id),
    onSuccess: () => { toast.success('Deactivated'); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const reactivateMut = useMutation({
    mutationFn: (id: number) => PricingAPI.updateHsn(id, { is_active: true }),
    onSuccess: () => { toast.success('Reactivated'); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });

  const edit = (r: any) => setForm({
    id: r.id, code: r.code, description: r.description || '', kind: r.kind || 'goods', gst_rate: r.gst_rate == null ? '' : String(Number(r.gst_rate)),
    unit: r.unit || '', keywords: r.keywords || '', applies_to: r.applies_to || '', sort_order: String(r.sort_order ?? 100), is_active: !!r.is_active,
  });
  const formError = form && (!/^\d{4,8}$/.test(form.code.trim()) ? 'Code must be 4–8 digits' : !form.description.trim() ? 'Description is required' : null);

  return (
    <AdminLayout>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
        <div>
          <h1 className="page-title">HSN / SAC master</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: 4 }}>
            GST codes and rates used on every invoice line. Changes apply to new invoices; GST already charged on bookings and orders does not change.
          </p>
        </div>
        {canEdit && tab === 'codes' && <button className="btn btn-primary" onClick={() => setForm({ ...EMPTY })}>+ New code</button>}
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 14, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className={`btn btn-sm ${tab === 'codes' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('codes')}>Codes</button>
        <button className={`btn btn-sm ${tab === 'unmapped' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('unmapped')}>Products without an HSN</button>
        {tab === 'codes' && <label style={{ fontSize: '0.8rem', display: 'flex', gap: 6, alignItems: 'center', marginLeft: 8 }}><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Show inactive</label>}
      </div>

      {tab === 'codes' && (
        <div className="card">
          <div className="table-wrap">
            <table className="admin-table">
              <thead><tr><th>Code</th><th>Description</th><th>Kind</th><th>GST</th><th>Unit</th><th>Used for</th><th>Keywords</th><th>Order</th>{canEdit && <th></th>}</tr></thead>
              <tbody>
                {isLoading ? <tr><td colSpan={9}><div className="skeleton skel-text" style={{ width: '100%' }} /></td></tr> :
                  !shown.length ? <tr><td colSpan={9} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>No codes</td></tr> :
                  shown.map((r: any) => (
                    <tr key={r.id} style={{ opacity: r.is_active ? 1 : 0.5 }}>
                      <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{r.code}</td>
                      <td style={{ fontSize: '0.82rem' }}>{r.description}</td>
                      <td><span className={`badge badge-sm ${r.kind === 'service' ? 'badge-blue' : 'badge-gray'}`}>{r.kind === 'service' ? 'SAC' : 'HSN'}</span></td>
                      <td style={{ fontWeight: 600 }}>{r.gst_rate == null ? '—' : `${Number(r.gst_rate)}%`}</td>
                      <td style={{ fontSize: '0.78rem' }}>{r.unit || '—'}</td>
                      <td style={{ fontSize: '0.7rem', fontFamily: 'monospace', maxWidth: 200 }}>{r.applies_to || '—'}</td>
                      <td style={{ fontSize: '0.7rem', color: 'var(--text-muted)', maxWidth: 200 }}>{r.keywords || '—'}</td>
                      <td style={{ fontSize: '0.75rem' }}>{r.sort_order}</td>
                      {canEdit && (
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button className="btn btn-xs btn-ghost" onClick={() => edit(r)}>Edit</button>
                          {r.is_active
                            ? <button className="btn btn-xs btn-ghost" style={{ color: 'var(--error)' }} onClick={() => window.confirm(`Deactivate ${r.code}? Lines that resolve to it fall back to the next match.`) && deactivateMut.mutate(r.id)}>Deactivate</button>
                            : <button className="btn btn-xs btn-ghost" onClick={() => reactivateMut.mutate(r.id)}>Reactivate</button>}
                        </td>
                      )}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'unmapped' && (
        <div className="card">
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '12px 20px 0' }}>
            Active products with no HSN of their own or from their category. Their invoices use a keyword guess (or none). Set the HSN in the <Link href="/shop-products" style={{ color: 'var(--forest)' }}>shop</Link> product or category form.
          </p>
          <div className="table-wrap">
            <table className="admin-table">
              <thead><tr><th>Product</th><th>Category</th><th>Guessed HSN</th><th>How</th><th>GST now</th></tr></thead>
              <tbody>
                {unmappedLoading ? <tr><td colSpan={5}><div className="skeleton skel-text" style={{ width: '100%' }} /></td></tr> :
                  !unmappedRows.length ? <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>Every active product has an HSN</td></tr> :
                  unmappedRows.map((p: any) => (
                    <tr key={p.id}>
                      <td style={{ fontWeight: 600 }}>{p.name}</td>
                      <td style={{ fontSize: '0.8rem' }}>{p.category || '—'}</td>
                      <td style={{ fontFamily: 'monospace' }}>{p.guessed_hsn || '—'}</td>
                      <td><span className={`badge badge-sm ${p.source === 'keyword' ? 'badge-yellow' : 'badge-red'}`}>{p.source === 'keyword' ? 'name guess' : 'none'}</span></td>
                      <td>{p.effective_gst_rate != null ? `${Number(p.effective_gst_rate)}%` : '—'}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {form && (
        <div className="modal-overlay" onClick={() => setForm(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 600 }}>
            <div className="modal-header"><h3>{form.id ? `Edit ${form.code}` : 'New HSN / SAC code'}</h3><button className="modal-close" aria-label="Close" onClick={() => setForm(null)}>✕</button></div>
            <div className="modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                <div className="form-group"><label>Code *</label><input className="input" inputMode="numeric" maxLength={8} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.replace(/\D/g, '') })} style={{ fontFamily: 'monospace' }} /></div>
                <div className="form-group"><label>Kind</label>
                  <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as any })}><option value="goods">Goods (HSN)</option><option value="service">Service (SAC)</option></select>
                </div>
                <div className="form-group"><label>GST rate</label>
                  <select className="input" value={form.gst_rate} onChange={(e) => setForm({ ...form, gst_rate: e.target.value })}>
                    {RATES.map((r) => <option key={r} value={r}>{r === '' ? 'No fixed rate' : `${r}%`}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-group"><label>Description *</label><input className="input" maxLength={200} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="form-group"><label>Unit</label><input className="input" maxLength={20} value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="Nos, Kg, Visit…" /></div>
                <div className="form-group"><label>Sort order</label><input className="input" type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} /></div>
              </div>
              <div className="form-group">
                <label>Used for (comma-separated keys)</label>
                <input className="input" value={form.applies_to} onChange={(e) => setForm({ ...form, applies_to: e.target.value })} style={{ fontFamily: 'monospace' }} />
                {meta.applies_to_keys?.length > 0 && (
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 4 }}>
                    Keys: {meta.applies_to_keys.join(', ')}{meta.service_types?.length ? ` · service types: ${meta.service_types.join(', ')}` : ''}
                  </div>
                )}
              </div>
              <div className="form-group"><label>Product keywords (comma-separated)</label><input className="input" value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} placeholder="pot, planter" /></div>
              <label style={{ fontSize: '0.82rem', display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} /> Active</label>
              {formError && <p style={{ color: 'var(--error)', fontSize: '0.78rem', marginTop: 8 }}>{formError}</p>}
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={!!formError || saveMut.isPending} onClick={() => saveMut.mutate()}>{saveMut.isPending ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
