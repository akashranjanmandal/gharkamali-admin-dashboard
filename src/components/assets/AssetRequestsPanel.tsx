'use client';
// Tool requests raised by gardeners from "My Tools": approve / reject with a
// reason, or fulfil by issuing a specific asset (a replacement request closes
// the old allocation through the replace flow). High-value tools need an
// issue photo (server rule).
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AdminAPI } from '@/lib/api';
import { OpsAPI, toForm } from '@/lib/opsApi';
import { usePagePerms } from '@/lib/perms';

const CONDITIONS = ['new', 'good', 'fair', 'damaged', 'broken', 'missing'];
const REQ_BADGE: Record<string, string> = { pending: 'badge-gold', approved: 'badge-blue', rejected: 'badge-red', fulfilled: 'badge-green' };
const titleCase = (s?: string) => (s || '').split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const dtT = (v?: string | null) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export default function AssetRequestsPanel({ onChanged }: { onChanged: () => void }) {
  const qc = useQueryClient();
  const pp = usePagePerms('operations');
  const [status, setStatus] = useState('pending');
  const [fulfil, setFulfil] = useState<any>(null);
  const [form, setForm] = useState<any>({ asset_id: '', quantity: '1', condition: '', note: '', old_condition: 'damaged', issue_photo: null as File | null, return_photo: null as File | null });

  const { data, isLoading } = useQuery({ queryKey: ['asset-requests', status], queryFn: () => OpsAPI.assetRequests(status || undefined) });
  const rows: any[] = Array.isArray(data) ? data : [];
  const { data: stock } = useQuery({ queryKey: ['assets', 'issuable'], queryFn: () => AdminAPI.assets(), enabled: !!fulfil });
  const issuable: any[] = (Array.isArray(stock) ? stock : []).filter((a: any) =>
    a.is_consumable || (['available', 'damaged'].includes(a.status) && !(a.allocations || []).some((al: any) => al.status === 'issued')));

  const refresh = () => { qc.invalidateQueries({ queryKey: ['asset-requests'] }); onChanged(); };
  const reviewMut = useMutation({
    mutationFn: ({ id, action, note }: { id: number; action: 'approve' | 'reject'; note?: string }) =>
      action === 'approve' ? OpsAPI.approveAssetRequest(id, note) : OpsAPI.rejectAssetRequest(id, note || ''),
    onSuccess: () => { toast.success('Request updated'); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const fulfilMut = useMutation({
    mutationFn: () => {
      if (!form.asset_id) throw new Error('Pick the asset to issue');
      const asset = issuable.find((a) => String(a.id) === form.asset_id);
      return OpsAPI.fulfilAssetRequest(fulfil.id, toForm({
        asset_id: form.asset_id,
        quantity: asset?.is_consumable ? Math.max(1, Math.round(Number(form.quantity)) || 1) : undefined,
        condition: form.condition || undefined,
        note: form.note.trim() || undefined,
        old_condition: fulfil.replaces_allocation_id ? form.old_condition : undefined,
        issue_photo: form.issue_photo,
        return_photo: fulfil.replaces_allocation_id ? form.return_photo : undefined,
      }));
    },
    onSuccess: () => { toast.success('Tool issued'); setFulfil(null); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });

  const review = (r: any, action: 'approve' | 'reject') => {
    const note = window.prompt(action === 'approve' ? 'Approve this request. Note (optional):' : 'Reject this request. Reason (required, the gardener sees it):');
    if (note === null) return;
    if (action === 'reject' && !note.trim()) { toast.error('Give a reason for rejecting'); return; }
    reviewMut.mutate({ id: r.id, action, note: note.trim() || undefined });
  };

  return (
    <div className="card" style={{ padding: 16, marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
        <h4 style={{ fontSize: '0.85rem', margin: 0 }}>Tool requests from gardeners</h4>
        <select className="input" style={{ width: 'auto', padding: '4px 8px' }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="pending">Pending</option><option value="approved">Approved (to hand over)</option>
          <option value="fulfilled">Fulfilled</option><option value="rejected">Rejected</option><option value="">All</option>
        </select>
        <span className="badge badge-gray">{rows.length}</span>
      </div>
      {isLoading ? <div className="skeleton" style={{ height: 50 }} /> : rows.length === 0 ? (
        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>No requests for this filter.</p>
      ) : (
        <table className="admin-table" style={{ fontSize: '0.82rem' }}>
          <thead><tr><th>#</th><th>Gardener</th><th>Category</th><th>Need</th><th>Status</th><th>Raised</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td style={{ fontFamily: 'monospace' }}>{r.id}</td>
                <td>{r.gardener?.name || `#${r.gardener_id}`}<div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{r.gardener?.phone}</div></td>
                <td>{r.category ? titleCase(r.category) : '—'}{r.replaces_allocation_id && <div><span className="badge badge-orange" style={{ fontSize: '0.62rem' }}>Replacement</span></div>}</td>
                <td style={{ maxWidth: 280, color: 'var(--text-muted)' }}>{r.note}{r.review_note && <div style={{ fontSize: '0.72rem', marginTop: 2 }}>Review: {r.review_note}</div>}</td>
                <td><span className={`badge ${REQ_BADGE[r.status] || 'badge-gray'}`}>{titleCase(r.status)}</span></td>
                <td style={{ fontSize: '0.75rem' }}>{dtT(r.created_at || r.createdAt)}</td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    {r.status === 'pending' && pp.approve && <button className="btn btn-xs btn-outline" disabled={reviewMut.isPending} onClick={() => review(r, 'approve')}>Approve</button>}
                    {['pending', 'approved'].includes(r.status) && pp.edit && (
                      <button className="btn btn-xs btn-primary" onClick={() => { setFulfil(r); setForm({ asset_id: '', quantity: '1', condition: '', note: '', old_condition: 'damaged', issue_photo: null, return_photo: null }); }}>Fulfil</button>
                    )}
                    {r.status === 'pending' && pp.approve && <button className="btn btn-xs btn-danger-ghost" disabled={reviewMut.isPending} onClick={() => review(r, 'reject')}>Reject</button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {fulfil && pp.edit && (
        <div className="modal-overlay" onClick={() => setFulfil(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="modal-header"><h3>Fulfil request #{fulfil.id} — {fulfil.gardener?.name}</h3><button className="modal-close" aria-label="Close" onClick={() => setFulfil(null)}>✕</button></div>
            <div className="modal-body">
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>{fulfil.note}</p>
              <div className="form-group">
                <label>Asset to issue</label>
                <select className="input" value={form.asset_id} onChange={(e) => setForm({ ...form, asset_id: e.target.value })}>
                  <option value="">Select…</option>
                  {issuable.map((a) => <option key={a.id} value={a.id}>{a.asset_code} · {a.name}{a.is_consumable ? ' (consumable)' : ''}</option>)}
                </select>
              </div>
              {issuable.find((a) => String(a.id) === form.asset_id)?.is_consumable && (
                <div className="form-group"><label>Quantity</label><input type="number" min={1} className="input" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></div>
              )}
              <div className="form-row">
                <div className="form-group">
                  <label>Condition at issue (optional)</label>
                  <select className="input" value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
                    <option value="">As recorded</option>
                    {CONDITIONS.filter((c) => c !== 'missing').map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}
                  </select>
                </div>
                {fulfil.replaces_allocation_id && (
                  <div className="form-group">
                    <label>Old tool&apos;s condition</label>
                    <select className="input" value={form.old_condition} onChange={(e) => setForm({ ...form, old_condition: e.target.value })}>
                      {CONDITIONS.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}
                    </select>
                  </div>
                )}
              </div>
              <div className="form-group">
                <label>Issue photo (required for high-value tools)</label>
                <input type="file" accept="image/*" className="input" onChange={(e) => setForm({ ...form, issue_photo: e.target.files?.[0] || null })} />
              </div>
              {fulfil.replaces_allocation_id && (
                <div className="form-group">
                  <label>Photo of the old tool (optional)</label>
                  <input type="file" accept="image/*" className="input" onChange={(e) => setForm({ ...form, return_photo: e.target.files?.[0] || null })} />
                </div>
              )}
              <div className="form-group"><label>Note (optional)</label><input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
              <button className="btn btn-primary" disabled={fulfilMut.isPending} onClick={() => fulfilMut.mutate()}>{fulfilMut.isPending ? 'Issuing…' : 'Issue tool'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
