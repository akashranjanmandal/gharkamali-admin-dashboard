'use client';
// Add-on services (booked with a one-time visit, or alone at the standalone
// price). Each carries its own HSN/SAC and GST rate for the invoice line; leave
// them blank to use the HSN master's add-on default. Pest control: inspection is
// part of every visit; treatment is a paid add-on — never "free pest control".
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { usePagePerms } from '@/lib/perms';

const GST_RATES = ['', '0', '5', '12', '18', '28']; // accepted by the server ('' = HSN master default)
const NUM_FIELDS = ['price', 'duration_mins', 'standalone_price', 'max_quantity'];
const TEXT_FIELDS = ['name', 'description', 'terms', 'unit'];
const CLEARABLE = ['service_key', 'hsn_code']; // server accepts '' for these

// Only the fields the server validates; blanks are left out (or cleared where allowed).
const payloadOf = (form: any) => {
  const b: any = {};
  for (const k of TEXT_FIELDS) if (String(form[k] ?? '').trim()) b[k] = String(form[k]).trim();
  for (const k of NUM_FIELDS) if (form[k] !== '' && form[k] != null) b[k] = Number(form[k]);
  for (const k of CLEARABLE) b[k] = String(form[k] ?? '').trim();
  if (form.gst_rate !== '' && form.gst_rate != null) b.gst_rate = Number(form.gst_rate);
  if (form.is_active !== undefined) b.is_active = form.is_active;
  return b;
};
const toForm = (item: any) => ({
  name: item.name || '', description: item.description || '', terms: item.terms || '', unit: item.unit || '',
  price: item.price ?? '', duration_mins: item.duration_mins ?? '', standalone_price: item.standalone_price ?? '', max_quantity: item.max_quantity ?? '',
  service_key: item.service_key || '', hsn_code: item.hsn_code || '', gst_rate: item.gst_rate == null ? '' : String(Number(item.gst_rate)),
});
const L = ({ children }: { children: React.ReactNode }) => <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-2)', marginBottom: 5 }}>{children}</label>;

export default function AdminAddonsPage() {
  const qc = useQueryClient();
  const pp = usePagePerms('pricing');
  const [modal, setModal] = useState<any>(null);
  const [form, setForm] = useState<any>({});
  const { data, isLoading } = useQuery({ queryKey: ['admin-addons'], queryFn: AdminAPI.addons });
  const rawItems: any = data; const allItems: any[] = Array.isArray(rawItems) ? rawItems : Array.isArray(rawItems?.items) ? rawItems.items : [];
  // Delete is a soft-delete on the backend (is_active = false) so past bookings keep
  // their add-on history — show inactive ones greyed out with a Restore option.
  const items = [...allItems].sort((a, b) => Number(b.is_active !== false) - Number(a.is_active !== false));
  const saveMut = useMutation({ mutationFn: () => modal.id ? AdminAPI.updateAddon(modal.id, payloadOf(form)) : AdminAPI.createAddon(payloadOf(form)), onSuccess: () => { toast.success('Saved!'); setModal(null); qc.invalidateQueries({ queryKey: ['admin-addons'] }); }, onError: (e: any) => toast.error(e.message) });
  const deleteMut = useMutation({ mutationFn: (id: number) => AdminAPI.deleteAddon(id), onSuccess: () => { toast.success('Add-on removed — it no longer shows to customers'); qc.invalidateQueries({ queryKey: ['admin-addons'] }); }, onError: (e: any) => toast.error(e.message) });
  const restoreMut = useMutation({ mutationFn: (item: any) => AdminAPI.updateAddon(item.id, { ...payloadOf(toForm(item)), is_active: true }), onSuccess: () => { toast.success('Add-on restored'); qc.invalidateQueries({ queryKey: ['admin-addons'] }); }, onError: (e: any) => toast.error(e.message) });
  const f = (k: string, v: any) => setForm((p: any) => ({ ...p, [k]: v }));
  const formError = !String(form.name || '').trim() ? 'Name is required'
    : !(Number(form.price) >= 0) || form.price === '' ? 'Price is required'
      : form.service_key && !/^[a-z0-9_]{2,40}$/.test(form.service_key) ? 'Service key: 2–40 lowercase letters, digits or _'
        : form.hsn_code && !/^\d{4,8}$/.test(form.hsn_code) ? 'HSN/SAC must be 4–8 digits'
          : form.max_quantity !== '' && form.max_quantity != null && !(Number(form.max_quantity) >= 1 && Number(form.max_quantity) <= 50) ? 'Max quantity must be 1–50'
            : String(form.terms || '').length > 4000 ? 'Terms: at most 4000 characters' : null;

  return (
    <AdminLayout>
      <div style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 className="page-title">Add-Ons</h1>
        {pp.create && <button onClick={() => { setForm(toForm({})); setModal({ new: true }); }} className="btn btn-primary">+ New Add-On</button>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))', gap: 16 }}>
        {isLoading ? Array(4).fill(null).map((_, i) => <div key={i} className="skeleton" style={{ height: 160, borderRadius: 20 }} />) : items.map((item: any) => (
          <div key={item.id} style={{ background: '#fff', borderRadius: 20, padding: '20px', border: '1px solid var(--border)', opacity: item.is_active === false ? 0.55 : 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 6 }}>
              <h3 style={{ fontWeight: 600, fontSize: '0.95rem' }}>{item.name}</h3>
              {item.is_active === false && <span style={{ fontSize: '0.68rem', fontWeight: 600, color: '#991b1b', background: '#fee2e2', borderRadius: 999, padding: '3px 10px', whiteSpace: 'nowrap' }}>Removed</span>}
            </div>
            {item.description && <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.6, marginBottom: 10 }}>{item.description}</p>}
            <div style={{ fontSize: '1.6rem', fontWeight: 600, color: 'var(--forest)', marginBottom: 4 }}>+₹{Number(item.price || 0).toLocaleString('en-IN')}{item.unit ? <span style={{ fontSize: '0.8rem', fontWeight: 600 }}> / {item.unit}</span> : null}</div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {item.standalone_price != null && <span>Alone: ₹{Number(item.standalone_price).toLocaleString('en-IN')}</span>}
              {item.max_quantity && <span>Max {item.max_quantity}</span>}
              {item.hsn_code && <span>HSN {item.hsn_code}</span>}
              {item.gst_rate != null && <span>GST {Number(item.gst_rate)}%</span>}
              {item.service_key && <span style={{ fontFamily: 'monospace' }}>{item.service_key}</span>}
            </div>
            {pp.anyWrite && (
              <div style={{ display: 'flex', gap: 8 }}>
                {pp.edit && <button onClick={() => { setForm(toForm(item)); setModal(item); }} className="btn btn-sm btn-outline" style={{ flex: 1 }}>Edit</button>}
                {item.is_active === false
                  ? pp.edit && <button onClick={() => restoreMut.mutate(item)} disabled={restoreMut.isPending} className="btn btn-sm btn-primary">Restore</button>
                  : pp.del && <button onClick={() => window.confirm('Remove this add-on? Customers will no longer see it; past bookings keep it.') && deleteMut.mutate(item.id)} disabled={deleteMut.isPending} className="btn btn-sm btn-danger">Del</button>}
              </div>
            )}
          </div>
        ))}
      </div>
      {modal && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 620 }}>
            <h2 style={{ fontWeight: 600, fontSize: '1.2rem', marginBottom: 20 }}>{modal.new ? 'New Add-On' : 'Edit Add-On'}</h2>
            <div className="form-group"><L>Name *</L><input className="input" value={form.name} onChange={(e) => f('name', e.target.value)} /></div>
            <div className="form-group"><L>Description</L><textarea className="input" value={form.description} onChange={(e) => f('description', e.target.value)} rows={2} style={{ resize: 'vertical' }} /></div>
            <div className="form-row">
              <div className="form-group"><L>Price with a visit (₹, before GST) *</L><input type="number" min="0" className="input" value={form.price} onChange={(e) => f('price', e.target.value)} /></div>
              <div className="form-group"><L>Price on its own (₹, optional)</L><input type="number" min="0" className="input" value={form.standalone_price} onChange={(e) => f('standalone_price', e.target.value)} /></div>
            </div>
            <div className="form-row">
              <div className="form-group"><L>Unit</L><input className="input" maxLength={20} value={form.unit} onChange={(e) => f('unit', e.target.value)} placeholder="Nos, plant, kg…" /></div>
              <div className="form-group"><L>Max quantity (1–50)</L><input type="number" min="1" max="50" className="input" value={form.max_quantity} onChange={(e) => f('max_quantity', e.target.value)} /></div>
              <div className="form-group"><L>Duration (mins)</L><input type="number" className="input" value={form.duration_mins} onChange={(e) => f('duration_mins', e.target.value)} /></div>
            </div>
            <div className="form-row">
              <div className="form-group"><L>HSN / SAC</L><input className="input" inputMode="numeric" maxLength={8} value={form.hsn_code} onChange={(e) => f('hsn_code', e.target.value.replace(/\D/g, ''))} placeholder="HSN master default" style={{ fontFamily: 'monospace' }} /></div>
              <div className="form-group"><L>GST rate</L>
                <select className="input" value={form.gst_rate} onChange={(e) => f('gst_rate', e.target.value)}>
                  {GST_RATES.map((r) => <option key={r} value={r}>{r === '' ? 'HSN master default' : `${r}%`}</option>)}
                </select>
              </div>
              <div className="form-group"><L>Service key (app link)</L><input className="input" value={form.service_key} onChange={(e) => f('service_key', e.target.value.toLowerCase())} placeholder="e.g. pest_treatment" style={{ fontFamily: 'monospace' }} /></div>
            </div>
            <div className="form-group"><L>Terms shown to the customer</L><textarea className="input" value={form.terms} onChange={(e) => f('terms', e.target.value)} rows={3} style={{ resize: 'vertical' }} /></div>
            {formError && <p style={{ color: 'var(--error)', fontSize: '0.78rem' }}>{formError}</p>}
            <div style={{ display: 'flex', gap: 10, marginTop: 8 }}><button onClick={() => setModal(null)} className="btn btn-ghost" style={{ flex: 1 }}>Cancel</button><button onClick={() => saveMut.mutate()} disabled={!!formError || saveMut.isPending} className="btn btn-primary" style={{ flex: 2 }}>Save</button></div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
