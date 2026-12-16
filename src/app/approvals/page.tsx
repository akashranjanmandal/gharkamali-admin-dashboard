'use client';
// Approvals (maker-checker). Large wallet credits, payout adjustments, big
// coupons and expense bills wait here until someone ELSE with approve rights
// on that module decides. The server sets can_decide per row; the person who
// raised a request can only cancel it. Thresholds live under Settings rights.
import { Fragment, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { ApprovalsAPI, ApprovalThresholds } from '@/lib/commerceApi';
import { usePerms, moduleLabel } from '@/lib/perms';
import { useAdmin } from '@/store/admin';

const inr = (paise: any) => (paise == null ? '—' : `₹${(Number(paise) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`);
const fmtDT = (v?: string) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const STATUS_BADGE: Record<string, string> = { pending: 'badge-yellow', approved: 'badge-green', rejected: 'badge-red', failed: 'badge-red', cancelled: 'badge-gray' };
const TYPE_LABEL: Record<string, string> = {
  wallet_credit: 'Wallet credit', payout_adjustment: 'Payout adjustment', coupon: 'Coupon', expense: 'Expense / vendor bill',
};
const STATUSES = ['pending', 'approved', 'rejected', 'failed', 'cancelled', 'all'];

export default function ApprovalsPage() {
  const qc = useQueryClient();
  const perms = usePerms();
  const { user } = useAdmin();
  const [status, setStatus] = useState('pending');
  const [decide, setDecide] = useState<{ row: any; action: 'approve' | 'reject' } | null>(null);
  const [note, setNote] = useState('');
  const [open, setOpen] = useState<number | null>(null);

  const { data, isLoading } = useQuery({ queryKey: ['approvals', status], queryFn: () => ApprovalsAPI.list(status) });
  const rows: any[] = Array.isArray(data) ? data : (data as any)?.items || (data as any)?.approvals || [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['approvals'] });

  const decideMut = useMutation({
    mutationFn: () => (decide!.action === 'approve' ? ApprovalsAPI.approve(decide!.row.id, note.trim() || undefined) : ApprovalsAPI.reject(decide!.row.id, note.trim())),
    onSuccess: (r: any) => {
      toast.success(r?.message || (decide!.action === 'approve' ? 'Approved and carried out' : 'Rejected'));
      setDecide(null); setNote(''); refresh();
    },
    onError: (e: any) => { toast.error(e.message); refresh(); },
  });
  const cancelMut = useMutation({
    mutationFn: (id: number) => ApprovalsAPI.cancel(id),
    onSuccess: () => { toast.success('Request cancelled'); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });

  const canSeeThresholds = perms.canView('settings');
  const canEditThresholds = perms.canEdit('settings');

  return (
    <AdminLayout>
      <h1 className="page-title" style={{ marginBottom: 4 }}>Approvals</h1>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 18 }}>
        Money actions above the limits below wait for a second person. You can decide requests in modules where you have approve rights, but never your own.
      </p>

      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        {STATUSES.map((s) => <button key={s} className={`btn btn-sm ${status === s ? 'btn-primary' : 'btn-outline'}`} onClick={() => setStatus(s)}>{s}</button>)}
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="table-wrap">
          <table className="admin-table">
            <thead><tr><th>#</th><th>Request</th><th>Module</th><th>Amount</th><th>Raised by</th><th>Status</th><th>Decided</th><th></th></tr></thead>
            <tbody>
              {isLoading ? <tr><td colSpan={8}><div className="skeleton skel-text" style={{ width: '100%' }} /></td></tr> :
                !rows.length ? <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>Nothing here</td></tr> :
                rows.map((r: any) => {
                  const mine = user && Number(r.requested_by) === Number(user.id);
                  return (
                    <Fragment key={r.id}>
                      <tr style={{ cursor: 'pointer' }} onClick={() => setOpen(open === r.id ? null : r.id)}>
                        <td style={{ fontFamily: 'monospace' }}>#{r.id}</td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{TYPE_LABEL[r.request_type] || r.request_type}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-2)' }}>{r.summary}</div>
                          {r.reason && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Reason: {r.reason}</div>}
                        </td>
                        <td style={{ fontSize: '0.78rem' }}>{moduleLabel(r.module)}</td>
                        <td style={{ fontWeight: 600 }}>{r.amount_paise != null ? inr(r.amount_paise) : r.value_percent != null ? `${Number(r.value_percent)}%` : '—'}</td>
                        <td style={{ fontSize: '0.78rem' }}>{r.requested_by_name || `#${r.requested_by}`}<div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{fmtDT(r.created_at || r.createdAt)}</div></td>
                        <td><span className={`badge badge-sm ${STATUS_BADGE[r.status] || 'badge-gray'}`}>{r.status}</span></td>
                        <td style={{ fontSize: '0.75rem' }}>{r.decided_by_name || (r.decided_by ? `#${r.decided_by}` : '—')}<div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{r.decided_at ? fmtDT(r.decided_at) : ''}</div></td>
                        <td onClick={(e) => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}>
                          {r.status === 'pending' && r.can_decide && (
                            <>
                              <button className="btn btn-xs btn-primary" onClick={() => { setDecide({ row: r, action: 'approve' }); setNote(''); }}>Approve</button>{' '}
                              <button className="btn btn-xs btn-outline" onClick={() => { setDecide({ row: r, action: 'reject' }); setNote(''); }}>Reject</button>
                            </>
                          )}
                          {r.status === 'pending' && mine && (
                            <button className="btn btn-xs btn-ghost" disabled={cancelMut.isPending} onClick={() => window.confirm('Cancel your request?') && cancelMut.mutate(r.id)}>Cancel</button>
                          )}
                          {r.status === 'pending' && !r.can_decide && !mine && <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Needs {r.module} approver</span>}
                        </td>
                      </tr>
                      {open === r.id && (
                        <tr>
                          <td colSpan={8} style={{ background: 'var(--bg)', fontSize: '0.75rem' }}>
                            {r.entity_type && <div>Record: {r.entity_type} #{r.entity_id}</div>}
                            {r.decision_note && <div>Decision note: {r.decision_note}</div>}
                            {r.executed_at && <div>Carried out: {fmtDT(r.executed_at)}</div>}
                            <pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0', fontSize: '0.7rem' }}>{JSON.stringify(r.payload, null, 2)}</pre>
                            {r.result && <pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0', fontSize: '0.7rem', color: r.status === 'failed' ? 'var(--error)' : undefined }}>{JSON.stringify(r.result, null, 2)}</pre>}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {canSeeThresholds && <Thresholds canEdit={canEditThresholds} />}

      {decide && (
        <div className="modal-overlay" onClick={() => setDecide(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <h3>{decide.action === 'approve' ? 'Approve' : 'Reject'} request #{decide.row.id}</h3>
              <button className="modal-close" aria-label="Close" onClick={() => setDecide(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '0.85rem', marginBottom: 10 }}>{decide.row.summary}</p>
              {decide.action === 'approve' && <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: 10 }}>Approving carries the action out immediately (money moves).</p>}
              <div className="form-group">
                <label>{decide.action === 'reject' ? 'Reason (required)' : 'Note (optional)'}</label>
                <textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setDecide(null)}>Cancel</button>
              <button className={`btn ${decide.action === 'approve' ? 'btn-primary' : 'btn-danger'}`} disabled={(decide.action === 'reject' && note.trim().length < 3) || decideMut.isPending} onClick={() => decideMut.mutate()}>
                {decideMut.isPending ? 'Saving…' : decide.action === 'approve' ? 'Approve' : 'Reject'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

// Limits above which an action needs a second person. Blank = never.
function Thresholds({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['approval-thresholds'], queryFn: ApprovalsAPI.thresholds });
  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const t = data as ApprovalThresholds | undefined;
  const view = edit ?? {
    wallet_credit: t?.wallet_credit_paise == null ? '' : String(t.wallet_credit_paise / 100),
    payout_adjustment: t?.payout_adjustment_paise == null ? '' : String(t.payout_adjustment_paise / 100),
    coupon_percent: t?.coupon_percent == null ? '' : String(t.coupon_percent),
  };
  const toPaise = (v: string) => (v.trim() === '' ? null : Math.round(Number(v) * 100));
  const mut = useMutation({
    mutationFn: () => ApprovalsAPI.saveThresholds({
      wallet_credit_paise: toPaise(view.wallet_credit),
      payout_adjustment_paise: toPaise(view.payout_adjustment),
      coupon_percent: view.coupon_percent.trim() === '' ? null : Number(view.coupon_percent),
    }),
    onSuccess: () => { toast.success('Approval limits saved'); setEdit(null); qc.invalidateQueries({ queryKey: ['approval-thresholds'] }); },
    onError: (e: any) => toast.error(e.message),
  });
  const set = (k: string, v: string) => setEdit({ ...view, [k]: v });
  return (
    <div className="card" style={{ padding: 20, maxWidth: 640 }}>
      <h3 style={{ marginBottom: 4 }}>Approval limits</h3>
      <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 12 }}>Above these, the action becomes a request for a second person. Leave blank to never require approval.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 12 }}>
        <div className="form-group" style={{ margin: 0 }}><label>Wallet credit over (₹)</label><input className="input" type="number" min="0" disabled={!canEdit} value={view.wallet_credit} onChange={(e) => set('wallet_credit', e.target.value)} /></div>
        <div className="form-group" style={{ margin: 0 }}><label>Payout adjustment over (₹)</label><input className="input" type="number" min="0" disabled={!canEdit} value={view.payout_adjustment} onChange={(e) => set('payout_adjustment', e.target.value)} /></div>
        <div className="form-group" style={{ margin: 0 }}><label>Coupon over (%)</label><input className="input" type="number" min="0" max="100" disabled={!canEdit} value={view.coupon_percent} onChange={(e) => set('coupon_percent', e.target.value)} /></div>
      </div>
      <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: 10 }}>Expense and vendor bills always need approval before they can be paid.</p>
      {canEdit && <button className="btn btn-primary" disabled={!edit || mut.isPending} onClick={() => mut.mutate()}>{mut.isPending ? 'Saving…' : 'Save limits'}</button>}
    </div>
  );
}
