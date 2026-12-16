'use client';
// Model C overtime approvals (policy 4.3.6): claims are raised from the last
// job's end time, paid only after approval, in completed blocks. The server
// computes the pay; this tab only shows its figures and records the decision.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { OpsAPI } from '@/lib/opsApi';
import { inr, day, dtT, Badge, Who, Modal, FilterBar, Field, EmptyRow, asList, thisMonth } from './shared';
import { usePagePerms } from '@/lib/perms';

export default function OvertimeTab() {
  const qc = useQueryClient();
  // POST payouts/overtime/:id/decide → payroll:approve.
  const pp = usePagePerms('payroll');
  const [status, setStatus] = useState('pending');
  const [period, setPeriod] = useState('');
  const [modal, setModal] = useState<{ row: any; decision: 'approve' | 'reject' } | null>(null);
  const [minutes, setMinutes] = useState('');
  const [reason, setReason] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['payout-overtime', status, period],
    queryFn: () => OpsAPI.overtime({ status: status || undefined, period: period || undefined }),
  });
  const rows = asList(data);

  const mut = useMutation({
    mutationFn: () => {
      if (reason.trim().length < 3) throw new Error('A reason is required');
      const b: any = { decision: modal!.decision, reason: reason.trim() };
      if (modal!.decision === 'approve' && minutes !== '') {
        const n = Math.round(Number(minutes));
        if (!Number.isFinite(n) || n < 0) throw new Error('Approved minutes must be 0 or more');
        b.approved_minutes = n;
      }
      return OpsAPI.decideOvertime(modal!.row.id, b);
    },
    onSuccess: (r: any) => {
      toast.success(r?.status === 'approved' ? `Approved — ${inr(r.approved_paise)} added to earnings` : 'Overtime rejected');
      setModal(null);
      qc.invalidateQueries({ queryKey: ['payout-overtime'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const open = (row: any, decision: 'approve' | 'reject') => { setModal({ row, decision }); setMinutes(''); setReason(''); };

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
          Overtime counts from the last job&apos;s end (not checkout) and is paid in completed blocks only after approval. Review within 2 working days — overdue claims alert ops daily.
        </p>
      </FilterBar>
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead>
            <tr><th>Gardener</th><th>Date</th><th>Last job end</th><th style={{ textAlign: 'right' }}>Claimed</th><th>Status</th><th>Decision</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
          </thead>
          <tbody>
            {isLoading || rows.length === 0 ? <EmptyRow cols={7} loading={isLoading} text="No overtime claims for this filter." /> : rows.map((r) => (
              <tr key={r.id}>
                <td><Who g={r.gardener} id={r.gardener_id} /></td>
                <td>{day(r.date)}{r.overdue && <div><span className="badge badge-red" style={{ fontSize: '0.65rem' }}>Overdue</span></div>}</td>
                <td style={{ fontSize: '0.8rem' }}>
                  {dtT(r.last_job_end_at)}
                  {r.lastBooking && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{r.lastBooking.booking_number}</div>}
                </td>
                <td style={{ textAlign: 'right' }}>
                  {r.claimed_minutes} min
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{inr(r.claimed_paise)}</div>
                </td>
                <td><Badge s={r.status} /></td>
                <td style={{ fontSize: '0.78rem', maxWidth: 220 }}>
                  {r.status === 'approved' && <div style={{ fontWeight: 600 }}>{r.approved_minutes} min · {inr(r.approved_paise)}</div>}
                  {r.decision_reason && <div style={{ color: 'var(--text-muted)' }}>{r.decision_reason}</div>}
                  {r.decided_by_name && <div style={{ color: 'var(--text-faint)', fontSize: '0.7rem' }}>{r.decided_by_name} · {dtT(r.decided_at)}</div>}
                  {r.status === 'pending' && <span style={{ color: 'var(--text-faint)' }}>—</span>}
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
        <Modal title={`${modal.decision === 'approve' ? 'Approve' : 'Reject'} overtime — ${modal.row.gardener?.name || `#${modal.row.gardener_id}`}`} onClose={() => setModal(null)}>
          <p style={{ fontSize: '0.84rem', marginBottom: 12 }}>
            {day(modal.row.date)} · claimed <strong>{modal.row.claimed_minutes} min</strong> ({inr(modal.row.claimed_paise)})
          </p>
          {modal.decision === 'approve' && (
            <div className="form-group">
              <label>Approved minutes (optional — defaults to the claim)</label>
              <input type="number" min={0} className="input" value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder={String(modal.row.claimed_minutes)} />
              <div style={{ fontSize: '0.7rem', color: 'var(--text-faint)', marginTop: 4 }}>The server pays completed blocks of these minutes at the policy rate.</div>
            </div>
          )}
          <div className="form-group">
            <label>Reason (required — the gardener sees it)</label>
            <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <button className="btn btn-primary" disabled={mut.isPending} onClick={() => mut.mutate()}>
            {mut.isPending ? 'Saving…' : modal.decision === 'approve' ? 'Approve overtime' : 'Reject overtime'}
          </button>
        </Modal>
      )}
    </>
  );
}
