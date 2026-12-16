'use client';
// Registration-fee refund requests (policy 6.2): approve (writes a refund row
// to the fee ledger) or reject with a reason. An ineligible request can only
// be approved by the Super Admin with an override reason.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { OpsAPI } from '@/lib/opsApi';
import { usePagePerms } from '@/lib/perms';
import { inr, dtT, Badge, Modal, asList } from './shared';

const REASONS: Record<string, string> = {
  company_rejected: 'Company rejected',
  withdrew_before_kit: 'Withdrew before kit',
  kit_not_issued_in_time: 'Kit not issued in time',
};

export default function FeeRefundsTab() {
  const qc = useQueryClient();
  const pp = usePagePerms('payroll');
  const [status, setStatus] = useState('pending');
  const [modal, setModal] = useState<{ row: any; action: 'approve' | 'reject' } | null>(null);
  const [f, setF] = useState({ note: '', method: 'upi', reference: '', override_reason: '' });

  const { data, isLoading } = useQuery({ queryKey: ['gardener-fee-refunds', status], queryFn: () => OpsAPI.feeRefunds({ status: status || undefined }) });
  const rows = asList(data);

  const mut = useMutation({
    mutationFn: () => {
      const { row, action } = modal!;
      if (action === 'reject' && !f.note.trim()) throw new Error('A reason is required to reject');
      if (action === 'approve' && !row.eligible && f.override_reason.trim().length < 10) throw new Error('Not eligible under 6.2 — a Super Admin override reason (10+ characters) is required');
      return OpsAPI.decideFeeRefund(row.id, {
        action,
        ...(f.note.trim() ? { note: f.note.trim() } : {}),
        ...(action === 'approve' ? { method: f.method, ...(f.reference.trim() ? { reference: f.reference.trim() } : {}) } : {}),
        ...(action === 'approve' && !row.eligible ? { override_reason: f.override_reason.trim() } : {}),
      });
    },
    onSuccess: (r: any) => {
      toast.success(r?.status === 'approved' ? 'Refund approved and recorded on the fee ledger' : 'Refund rejected');
      setModal(null);
      qc.invalidateQueries({ queryKey: ['gardener-fee-refunds'] });
      qc.invalidateQueries({ queryKey: ['gardener-onboarding'] });
      qc.invalidateQueries({ queryKey: ['gardener-engagements'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <>
      <div className="card" style={{ padding: 16, marginBottom: 16, display: 'flex', gap: 14, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Status</label>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="">All</option>
          </select>
        </div>
        <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0, flex: 1, minWidth: 240 }}>
          Refundable under 6.2 when the company rejects the gardener, the gardener withdraws before the kit is issued, or the kit is not issued in time. New requests are raised from a gardener&apos;s checklist or by the gardener in the app.
        </p>
      </div>
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead><tr><th>#</th><th>Gardener</th><th>Reason</th><th>Eligible (6.2)</th><th style={{ textAlign: 'right' }}>Amount</th><th>Status</th><th>Raised</th><th>Decision</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={9} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={9} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>No refund requests for this filter.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id}>
                <td>{r.id}</td>
                <td><div style={{ fontWeight: 600 }}>{r.gardener?.name || `#${r.gardener_id}`}</div><div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{r.gardener?.phone}</div></td>
                <td>{REASONS[r.reason_code] || r.reason_code}{r.note && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{r.note}</div>}</td>
                <td>{r.eligible ? <span className="badge badge-green">Eligible</span> : <span className="badge badge-red">Not eligible</span>}<div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', maxWidth: 220 }}>{r.eligibility_note}</div></td>
                <td style={{ textAlign: 'right', fontWeight: 600 }}>{inr(r.amount_paise)}</td>
                <td><Badge s={r.status} />{r.override && <div><span className="badge badge-red" style={{ fontSize: '0.6rem' }}>Override</span></div>}</td>
                <td style={{ fontSize: '0.76rem' }}>{dtT(r.created_at || r.createdAt)}<div style={{ color: 'var(--text-muted)' }}>{r.requested_role}</div></td>
                <td style={{ fontSize: '0.76rem', color: 'var(--text-muted)', maxWidth: 220 }}>{r.decision_note || '—'}</td>
                <td style={{ textAlign: 'right' }}>
                  {r.status === 'pending' && pp.approve && (
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <button className="btn btn-xs btn-primary" onClick={() => { setModal({ row: r, action: 'approve' }); setF({ note: '', method: 'upi', reference: '', override_reason: '' }); }}>Approve</button>
                      <button className="btn btn-xs btn-danger-ghost" onClick={() => { setModal({ row: r, action: 'reject' }); setF({ note: '', method: 'upi', reference: '', override_reason: '' }); }}>Reject</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <Modal title={`${modal.action === 'approve' ? 'Approve' : 'Reject'} refund #${modal.row.id} — ${modal.row.gardener?.name || ''}`} onClose={() => setModal(null)}>
          <p style={{ fontSize: '0.84rem', marginBottom: 12 }}>{REASONS[modal.row.reason_code]} · {inr(modal.row.amount_paise)}</p>
          {modal.action === 'approve' && (
            <>
              {!modal.row.eligible && (
                <div className="form-group">
                  <label>Super Admin override reason (10+ characters)</label>
                  <textarea className="input" rows={2} value={f.override_reason} onChange={(e) => setF({ ...f, override_reason: e.target.value })} />
                  <div style={{ fontSize: '0.7rem', color: '#b45309', marginTop: 4 }}>Not refundable under 6.2: {modal.row.eligibility_note}</div>
                </div>
              )}
              <div className="form-row">
                <div className="form-group">
                  <label>Paid by</label>
                  <select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
                    <option value="upi">UPI</option><option value="bank">Bank</option><option value="cash">Cash</option><option value="razorpay">Razorpay</option>
                  </select>
                </div>
                <div className="form-group"><label>Reference (optional)</label><input className="input" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></div>
              </div>
            </>
          )}
          <div className="form-group">
            <label>{modal.action === 'reject' ? 'Reason (required, the gardener sees it)' : 'Note (optional)'}</label>
            <textarea className="input" rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          </div>
          <button className="btn btn-primary" disabled={mut.isPending} onClick={() => mut.mutate()}>{mut.isPending ? 'Saving…' : modal.action === 'approve' ? 'Approve refund' : 'Reject refund'}</button>
        </Modal>
      )}
    </>
  );
}
