'use client';
// Monthly statements (policy 9): one per gardener per month, paid monthly.
// Lines, TDS and carry-forward come from the server; tips are read-only (D9).
import { Fragment, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AdminAPI } from '@/lib/api';
import StatementDetail from './StatementDetail';
import { inr, dt, Badge, Who, Modal, FilterBar, Field, EmptyRow, prevMonth, MODEL_LABELS } from './shared';
import { usePagePerms } from '@/lib/perms';

export default function StatementsTab() {
  const qc = useQueryClient();
  // Generate (POST payouts/generate) → create; mark paid (PATCH statements/:id/pay)
  // and adjustment (payouts/gardeners/:id/adjustment route rule) → edit.
  const pp = usePagePerms('payroll');
  const [period, setPeriod] = useState(prevMonth());
  const [status, setStatus] = useState('');
  const [expanded, setExpanded] = useState<number | null>(null);
  const [payModal, setPayModal] = useState<any>(null);
  const [payRef, setPayRef] = useState('');
  const [adjModal, setAdjModal] = useState<any>(null);
  const [adj, setAdj] = useState({ rupees: '', note: '' });

  const { data, isLoading } = useQuery({
    queryKey: ['payout-statements', period, status],
    queryFn: () => AdminAPI.payoutStatements(period || undefined, status || undefined),
  });
  const statements: any[] = data?.statements || [];
  const totals = data?.totals || { net_paise: 0, unpaid_paise: 0, tds_paise: 0, carry_forward_paise: 0 };
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['payout-statements'] });
    qc.invalidateQueries({ queryKey: ['payout-statement'] });
  };

  const genMut = useMutation({
    mutationFn: () => AdminAPI.generateStatements(period || undefined),
    onSuccess: (d: any) => { toast.success(`Statements for ${d?.period}: ${d?.created ?? 0} created, ${d?.skipped ?? 0} skipped${d?.errors ? `, ${d.errors} errors` : ''}`); invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });
  const payMut = useMutation({
    mutationFn: () => AdminAPI.markStatementPaid(payModal.id, payRef.trim() || undefined),
    onSuccess: () => { toast.success('Statement marked paid'); setPayModal(null); setPayRef(''); invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });
  const adjMut = useMutation({
    mutationFn: () => {
      const n = Number(adj.rupees);
      if (!Number.isFinite(n) || n === 0) throw new Error('Amount must be a non-zero number (₹; negative to recover)');
      if (!adj.note.trim()) throw new Error('A note is required for adjustments');
      return AdminAPI.addPayoutAdjustment(adjModal.gardener_id, { amount_paise: Math.round(n * 100), note: adj.note.trim(), period: period || undefined });
    },
    onSuccess: (r: any) => {
      toast.success(r?.approval_id || r?.pending_approval ? 'Adjustment sent for approval' : 'Adjustment recorded');
      setAdjModal(null); setAdj({ rupees: '', note: '' }); invalidate();
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <>
      <FilterBar>
        <Field label="Period">
          <input type="month" className="input" value={period} onChange={(e) => { setPeriod(e.target.value); setExpanded(null); }} />
        </Field>
        <Field label="Status">
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option><option value="issued">Issued (unpaid)</option><option value="paid">Paid</option>
          </select>
        </Field>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', flex: 1 }}>
          <span className="badge badge-gray" style={{ padding: '8px 14px' }}>{statements.length} statement{statements.length === 1 ? '' : 's'}</span>
          <span className="badge badge-forest" style={{ padding: '8px 14px' }}>Total net {inr(totals.net_paise)}</span>
          <span className={`badge ${totals.unpaid_paise > 0 ? 'badge-gold' : 'badge-gray'}`} style={{ padding: '8px 14px' }}>Unpaid {inr(totals.unpaid_paise)}</span>
          <span className="badge badge-outline" style={{ padding: '8px 14px' }}>TDS {inr(totals.tds_paise)}</span>
          {totals.carry_forward_paise > 0 && <span className="badge badge-orange" style={{ padding: '8px 14px' }}>Carried forward {inr(totals.carry_forward_paise)}</span>}
        </div>
        {pp.create && <button className="btn btn-primary" disabled={genMut.isPending} onClick={() => {
          if (window.confirm(`Generate statements for ${period}? Accrued earnings are rolled into statements (existing ones are skipped).`)) genMut.mutate();
        }}>{genMut.isPending ? 'Generating…' : 'Generate statements'}</button>}
      </FilterBar>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Gardener</th><th>Model</th><th style={{ textAlign: 'right' }}>Gross</th><th style={{ textAlign: 'right' }}>Deductions</th>
              <th style={{ textAlign: 'right' }}>TDS</th><th style={{ textAlign: 'right' }}>Net</th><th>Rating</th><th>Status</th><th>Paid</th><th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading || statements.length === 0 ? (
              <EmptyRow cols={10} loading={isLoading} text={`No statements for ${period || 'this filter'} yet — generate them once the month's claims close.`} />
            ) : statements.map((st: any) => (
              <Fragment key={st.id}>
                <tr onClick={() => setExpanded(expanded === st.id ? null : st.id)} style={{ cursor: 'pointer' }}>
                  <td><Who g={st.gardener} id={st.gardener_id} /></td>
                  <td>{st.engagement_model ? <span className="badge badge-outline">{MODEL_LABELS[st.engagement_model] || st.engagement_model}</span> : '—'}</td>
                  <td style={{ textAlign: 'right' }}>{inr(st.gross_paise)}</td>
                  <td style={{ textAlign: 'right', color: st.deduction_paise > 0 ? 'var(--error)' : undefined }}>{st.deduction_paise > 0 ? `−${inr(st.deduction_paise)}` : '—'}</td>
                  <td style={{ textAlign: 'right' }}>{st.tds_paise ? inr(st.tds_paise) : '—'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>
                    {inr(st.net_paise)}
                    {st.carry_forward_paise > 0 && <div style={{ fontSize: '0.68rem', color: '#b45309', fontWeight: 500 }}>{inr(st.carry_forward_paise)} carried fwd</div>}
                  </td>
                  <td>{st.rating_avg != null ? <span>{Number(st.rating_avg).toFixed(2)} <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>({st.rating_count})</span></span> : '—'}</td>
                  <td><Badge s={st.status} /></td>
                  <td style={{ fontSize: '0.78rem' }}>
                    {st.status === 'paid' ? <>{dt(st.paid_at)}{st.payment_reference && <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>{st.payment_reference}</div>}</> : '—'}
                  </td>
                  <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      {st.status === 'issued' && pp.edit && <button className="btn btn-sm btn-primary" style={{ padding: '6px 10px' }} onClick={() => { setPayModal(st); setPayRef(''); }}>Mark paid</button>}
                      {pp.edit && <button className="btn btn-sm btn-ghost" style={{ padding: '6px 10px' }} onClick={() => { setAdjModal({ gardener_id: st.gardener_id, name: st.gardener?.name }); setAdj({ rupees: '', note: '' }); }}>Adjustment</button>}
                    </div>
                  </td>
                </tr>
                {expanded === st.id && (
                  <tr><td colSpan={10} style={{ background: 'var(--bg)', padding: '14px 18px' }}><StatementDetail id={st.id} /></td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {payModal && (
        <Modal title={`Mark paid — ${payModal.gardener?.name || `#${payModal.gardener_id}`}`} onClose={() => setPayModal(null)} width={440}>
          <p style={{ fontSize: '0.85rem', marginBottom: 12 }}>{payModal.period} statement · net <strong>{inr(payModal.net_paise)}</strong></p>
          <div className="form-group">
            <label>Payment reference (optional — UTR / UPI ref)</label>
            <input className="input" value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="e.g. UTR123456789" />
          </div>
          <p style={{ fontSize: '0.72rem', color: 'var(--text-faint)', marginBottom: 10 }}>Once paid, customer tips on this statement can no longer be refunded.</p>
          <button className="btn btn-primary" disabled={payMut.isPending} onClick={() => payMut.mutate()}>{payMut.isPending ? 'Saving…' : 'Confirm payment made'}</button>
        </Modal>
      )}

      {adjModal && (
        <Modal title={`Adjustment — ${adjModal.name || `#${adjModal.gardener_id}`}`} onClose={() => setAdjModal(null)} width={440}>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
            Accrues to {period}. Positive = bonus / correction up; negative = recovery. Large adjustments wait for a second approver. If the month&apos;s statement is already issued, the entry rolls into the next one.
          </p>
          <div className="form-group">
            <label>Amount (₹, signed)</label>
            <input type="number" className="input" value={adj.rupees} onChange={(e) => setAdj({ ...adj, rupees: e.target.value })} placeholder="e.g. 500 or -250" />
          </div>
          <div className="form-group">
            <label>Note (required)</label>
            <input className="input" value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} placeholder="Why this adjustment?" />
          </div>
          <button className="btn btn-primary" disabled={adjMut.isPending} onClick={() => adjMut.mutate()}>{adjMut.isPending ? 'Recording…' : 'Record adjustment'}</button>
        </Modal>
      )}
    </>
  );
}
