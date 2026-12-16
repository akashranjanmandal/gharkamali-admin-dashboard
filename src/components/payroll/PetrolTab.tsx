'use client';
// Petrol reimbursement claims (Model A 4.1.2, Model C 4.3.7; none for B).
// Approved claims become a `petrol` line on the gardener's statement.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { OpsAPI } from '@/lib/opsApi';
import { inr, day, dtT, Badge, Who, Modal, FilterBar, Field, EmptyRow, asList, thisMonth } from './shared';
import { usePagePerms } from '@/lib/perms';

export default function PetrolTab() {
  const qc = useQueryClient();
  // POST payouts/petrol/:id/decide → payroll:approve.
  const pp = usePagePerms('payroll');
  const [status, setStatus] = useState('pending');
  const [period, setPeriod] = useState('');
  const [modal, setModal] = useState<{ row: any; decision: 'approve' | 'reject' } | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['payout-petrol', status, period],
    queryFn: () => OpsAPI.petrol({ status: status || undefined, period: period || undefined }),
  });
  const rows = asList(data);

  const mut = useMutation({
    mutationFn: () => {
      const b: any = { decision: modal!.decision };
      if (modal!.decision === 'reject' && reason.trim().length < 3) throw new Error('A reason is required to reject');
      if (reason.trim()) b.reason = reason.trim();
      if (modal!.decision === 'approve' && amount !== '') {
        const n = Number(amount);
        if (!Number.isFinite(n) || n <= 0) throw new Error('Approved amount must be a positive number');
        b.approved_paise = Math.round(n * 100);
      }
      return OpsAPI.decidePetrol(modal!.row.id, b);
    },
    onSuccess: (r: any) => {
      toast.success(r?.status === 'approved' ? `Approved ${inr(r.approved_paise)} — on the next statement` : 'Petrol claim rejected');
      setModal(null);
      qc.invalidateQueries({ queryKey: ['payout-petrol'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const open = (row: any, decision: 'approve' | 'reject') => { setModal({ row, decision }); setAmount(''); setReason(''); };

  return (
    <>
      <FilterBar>
        <Field label="Status">
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option>
          </select>
        </Field>
        <Field label="Month">
          <input type="month" className="input" value={period} max={thisMonth()} onChange={(e) => setPeriod(e.target.value)} />
        </Field>
        <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', flex: 1, minWidth: 240, margin: 0 }}>
          Claims for a month close on the claims-close day of the next month. The per-km rate and per-claim cap are on Gardener Policy.
        </p>
      </FilterBar>
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead>
            <tr><th>Gardener</th><th>Date</th><th style={{ textAlign: 'right' }}>Km</th><th style={{ textAlign: 'right' }}>Claimed</th><th>Receipt</th><th>Notes</th><th>Status</th><th>Decision</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
          </thead>
          <tbody>
            {isLoading || rows.length === 0 ? <EmptyRow cols={9} loading={isLoading} text="No petrol claims for this filter." /> : rows.map((r) => (
              <tr key={r.id}>
                <td><Who g={r.gardener} id={r.gardener_id} /></td>
                <td>{day(r.claim_date)}</td>
                <td style={{ textAlign: 'right' }}>{r.km != null ? Number(r.km) : '—'}</td>
                <td style={{ textAlign: 'right', fontWeight: 600 }}>{inr(r.amount_paise)}</td>
                <td>{r.receipt_url ? <a href={r.receipt_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--forest)', fontWeight: 600 }}>View</a> : <span style={{ color: 'var(--text-faint)' }}>—</span>}</td>
                <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)', maxWidth: 200 }}>{r.notes || '—'}</td>
                <td><Badge s={r.status} /></td>
                <td style={{ fontSize: '0.78rem', maxWidth: 220 }}>
                  {r.status === 'approved' && <div style={{ fontWeight: 600 }}>{inr(r.approved_paise)}</div>}
                  {r.decision_reason && <div style={{ color: 'var(--text-muted)' }}>{r.decision_reason}</div>}
                  {r.decided_by_name && <div style={{ color: 'var(--text-faint)', fontSize: '0.7rem' }}>{r.decided_by_name} · {dtT(r.decided_at)}</div>}
                </td>
                <td style={{ textAlign: 'right' }}>
                  {r.status === 'pending' && pp.approve && (
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <button className="btn btn-sm btn-primary" style={{ padding: '6px 10px' }} onClick={() => open(r, 'approve')}>Approve</button>
                      <button className="btn btn-sm btn-danger-ghost" style={{ padding: '6px 10px' }} onClick={() => open(r, 'reject')}>Reject</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <Modal title={`${modal.decision === 'approve' ? 'Approve' : 'Reject'} petrol claim — ${modal.row.gardener?.name || `#${modal.row.gardener_id}`}`} onClose={() => setModal(null)}>
          <p style={{ fontSize: '0.84rem', marginBottom: 12 }}>
            {day(modal.row.claim_date)} · claimed <strong>{inr(modal.row.amount_paise)}</strong>{modal.row.km != null ? ` (${Number(modal.row.km)} km)` : ''}
          </p>
          {modal.decision === 'approve' && (
            <div className="form-group">
              <label>Approved amount ₹ (optional — defaults to the claim)</label>
              <input type="number" min={0} step="0.01" className="input" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={String((modal.row.amount_paise || 0) / 100)} />
            </div>
          )}
          <div className="form-group">
            <label>{modal.decision === 'reject' ? 'Reason (required)' : 'Note (optional)'}</label>
            <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <button className="btn btn-primary" disabled={mut.isPending} onClick={() => mut.mutate()}>
            {mut.isPending ? 'Saving…' : modal.decision === 'approve' ? 'Approve claim' : 'Reject claim'}
          </button>
        </Modal>
      )}
    </>
  );
}
