'use client';
import { Fragment, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';

// Readable labels for the earnings ledger entry types.
const ENTRY_LABELS: Record<string, string> = {
  job_share: 'Job share',
  compost_commission: 'Compost commission',
  day_pay: 'Day pay',
  partial_day: 'Partial day',
  overtime: 'Overtime',
  milestone_bonus: 'Milestone bonus',
  referral_m1: 'Referral (month 1)',
  referral_m6: 'Referral (month 6)',
  salary: 'Salary',
  rating_deduction: 'Rating deduction',
  adjustment: 'Adjustment',
};
const entryLabel = (t: string) => ENTRY_LABELS[t] || t;

const MODEL_LABELS: Record<string, string> = { SALARIED: 'A · Salaried', COMMISSION: 'B · Commission', DAY_BASED: 'C · Day-based' };

// Signed paise → ₹ string with paise precision only when needed.
const inr = (paise: number) => {
  const r = (paise || 0) / 100;
  return (r < 0 ? '−₹' : '₹') + Math.abs(r).toLocaleString('en-IN', { maximumFractionDigits: 2 });
};

// Previous IST month as 'YYYY-MM' — statements are issued for the month gone by.
const prevMonth = () => {
  const d = new Date(Date.now() + 330 * 60000);
  const y = d.getUTCFullYear(), m = d.getUTCMonth(); // current IST month (0-based)
  return m === 0 ? `${y - 1}-12` : `${y}-${String(m).padStart(2, '0')}`;
};

const dt = (v?: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

const statusBadge = (s: string) => (
  <span className={`badge ${s === 'paid' ? 'badge-forest' : 'badge-gold'}`}>{s}</span>
);

export default function PayoutsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'statements' | 'referrals'>('statements');
  const [period, setPeriod] = useState(prevMonth());
  const [status, setStatus] = useState('');
  const [expanded, setExpanded] = useState<number | null>(null);
  const [showEntriesFor, setShowEntriesFor] = useState<{ gardenerId: number; period: string } | null>(null);
  const [payModal, setPayModal] = useState<any>(null);
  const [payRef, setPayRef] = useState('');
  const [adjModal, setAdjModal] = useState<any>(null); // { gardener_id, name }
  const [adjForm, setAdjForm] = useState<{ rupees: string; note: string }>({ rupees: '', note: '' });
  const [refModal, setRefModal] = useState(false);
  const [refForm, setRefForm] = useState<{ referrer_id: string; referred_id: string; joined: string; notes: string }>({ referrer_id: '', referred_id: '', joined: '', notes: '' });

  // ── Queries ────────────────────────────────────────────────────────────────
  const { data, isLoading } = useQuery({
    queryKey: ['payout-statements', period, status],
    queryFn: () => AdminAPI.payoutStatements(period || undefined, status || undefined),
    enabled: tab === 'statements',
  });
  const { data: entriesData, isLoading: entriesLoading } = useQuery({
    queryKey: ['payout-entries', showEntriesFor?.gardenerId, showEntriesFor?.period],
    queryFn: () => AdminAPI.gardenerMonthEarnings(showEntriesFor!.gardenerId, showEntriesFor!.period),
    enabled: !!showEntriesFor,
  });
  const { data: referrals, isLoading: refsLoading } = useQuery({
    queryKey: ['gardener-referrals'],
    queryFn: AdminAPI.gardenerReferrals,
    enabled: tab === 'referrals',
  });
  // All gardeners (unpaginated) for the referral dropdowns.
  const { data: engagements } = useQuery({
    queryKey: ['gardener-engagements'],
    queryFn: AdminAPI.gardenerEngagements,
    enabled: refModal,
  });
  const gardenerOptions: any[] = engagements?.gardeners || [];

  const statements: any[] = data?.statements || [];
  const totals = data?.totals || { net_paise: 0, unpaid_paise: 0 };

  // ── Mutations ──────────────────────────────────────────────────────────────
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['payout-statements'] });
    qc.invalidateQueries({ queryKey: ['payout-entries'] });
  };

  const genMut = useMutation({
    mutationFn: () => AdminAPI.generateStatements(period || undefined),
    onSuccess: (d: any) => {
      toast.success(`Statements for ${d?.period}: ${d?.created ?? 0} created, ${d?.skipped ?? 0} skipped${d?.errors ? `, ${d.errors} errors` : ''}`);
      invalidate();
    },
    onError: (e: any) => toast.error(e.message),
  });

  const payMut = useMutation({
    mutationFn: () => AdminAPI.markStatementPaid(payModal.id, payRef.trim() || undefined),
    onSuccess: () => { toast.success('Statement marked paid'); setPayModal(null); setPayRef(''); invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });

  const adjMut = useMutation({
    mutationFn: () => {
      const n = Number(adjForm.rupees);
      if (!Number.isFinite(n) || n === 0) throw new Error('Amount must be a non-zero number (₹; negative to recover)');
      if (!adjForm.note.trim()) throw new Error('A note is required for adjustments');
      return AdminAPI.addPayoutAdjustment(adjModal.gardener_id, {
        amount_paise: Math.round(n * 100), note: adjForm.note.trim(), period: period || undefined,
      });
    },
    onSuccess: () => { toast.success('Adjustment recorded'); setAdjModal(null); setAdjForm({ rupees: '', note: '' }); invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });

  const refMut = useMutation({
    mutationFn: () => {
      if (!refForm.referrer_id || !refForm.referred_id) throw new Error('Pick both gardeners');
      return AdminAPI.createGardenerReferral({
        referrer_id: Number(refForm.referrer_id),
        referred_id: Number(refForm.referred_id),
        ...(refForm.joined ? { referred_joined_at: refForm.joined } : {}),
        ...(refForm.notes.trim() ? { notes: refForm.notes.trim() } : {}),
      });
    },
    onSuccess: () => {
      toast.success('Referral recorded');
      setRefModal(false);
      setRefForm({ referrer_id: '', referred_id: '', joined: '', notes: '' });
      qc.invalidateQueries({ queryKey: ['gardener-referrals'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const cancelRefMut = useMutation({
    mutationFn: ({ id, reason }: any) => AdminAPI.cancelGardenerReferral(id, reason),
    onSuccess: () => { toast.success('Referral cancelled'); qc.invalidateQueries({ queryKey: ['gardener-referrals'] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const expand = (st: any) => {
    const next = expanded === st.id ? null : st.id;
    setExpanded(next);
    setShowEntriesFor(null);
  };

  return (
    <AdminLayout>
      <div style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="page-title" style={{ marginBottom: 4 }}>Gardener Payouts</h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            Monthly earnings statements (claims close 2nd · statement 4th · payment 7th) and referral bonuses
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className={`btn ${tab === 'statements' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('statements')}>Statements</button>
          <button className={`btn ${tab === 'referrals' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('referrals')}>Referrals</button>
        </div>
      </div>

      {tab === 'statements' && (
        <>
          <div className="card" style={{ padding: 16, marginBottom: 16, display: 'flex', alignItems: 'flex-end', gap: 14, flexWrap: 'wrap' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontSize: '0.75rem' }}>Period</label>
              <input type="month" className="input" value={period} onChange={(e) => { setPeriod(e.target.value); setExpanded(null); setShowEntriesFor(null); }} />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label style={{ fontSize: '0.75rem' }}>Status</label>
              <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">All</option>
                <option value="issued">Issued (unpaid)</option>
                <option value="paid">Paid</option>
              </select>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', flex: 1 }}>
              <span className="badge badge-gray" style={{ padding: '8px 14px' }}>{statements.length} statement{statements.length === 1 ? '' : 's'}</span>
              <span className="badge badge-forest" style={{ padding: '8px 14px' }}>Total net {inr(totals.net_paise)}</span>
              <span className={`badge ${totals.unpaid_paise > 0 ? 'badge-gold' : 'badge-gray'}`} style={{ padding: '8px 14px' }}>Unpaid {inr(totals.unpaid_paise)}</span>
            </div>
            <button
              className="btn btn-primary"
              disabled={genMut.isPending}
              onClick={() => {
                if (window.confirm(`Generate statements for ${period}? Accrued earnings will be rolled into statements (existing ones are skipped).`)) genMut.mutate();
              }}
            >{genMut.isPending ? 'Generating…' : 'Generate statements'}</button>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'auto' }}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Gardener</th>
                  <th>Model</th>
                  <th style={{ textAlign: 'right' }}>Gross</th>
                  <th style={{ textAlign: 'right' }}>Deductions</th>
                  <th style={{ textAlign: 'right' }}>Net</th>
                  <th>Rating</th>
                  <th>Status</th>
                  <th>Paid</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  Array(4).fill(0).map((_, i) => (
                    <tr key={i}>{Array(9).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 18, width: '80%' }} /></td>)}</tr>
                  ))
                ) : statements.length === 0 ? (
                  <tr><td colSpan={9} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
                    No statements for {period || 'this filter'} yet — generate them once the month's claims close.
                  </td></tr>
                ) : statements.map((st: any) => (
                  <Fragment key={st.id}>
                    <tr onClick={() => expand(st)} style={{ cursor: 'pointer' }}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{st.gardener?.name || `#${st.gardener_id}`}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{st.gardener?.phone}</div>
                      </td>
                      <td>{st.engagement_model ? <span className="badge badge-outline">{MODEL_LABELS[st.engagement_model] || st.engagement_model}</span> : <span style={{ color: 'var(--text-faint)' }}>—</span>}</td>
                      <td style={{ textAlign: 'right' }}>{inr(st.gross_paise)}</td>
                      <td style={{ textAlign: 'right', color: st.deduction_paise > 0 ? 'var(--error)' : undefined }}>
                        {st.deduction_paise > 0 ? `−${inr(st.deduction_paise)}` : '—'}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{inr(st.net_paise)}</td>
                      <td>
                        {st.rating_avg != null
                          ? <span>{Number(st.rating_avg).toFixed(2)} <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>({st.rating_count})</span></span>
                          : <span style={{ color: 'var(--text-faint)' }}>—</span>}
                      </td>
                      <td>{statusBadge(st.status)}</td>
                      <td style={{ fontSize: '0.78rem' }}>
                        {st.status === 'paid'
                          ? <>{dt(st.paid_at)}{st.payment_reference && <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>{st.payment_reference}</div>}</>
                          : <span style={{ color: 'var(--text-faint)' }}>—</span>}
                      </td>
                      <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          {st.status === 'issued' && (
                            <button className="btn btn-sm btn-primary" style={{ padding: '6px 10px' }} onClick={() => { setPayModal(st); setPayRef(''); }}>Mark paid</button>
                          )}
                          <button className="btn btn-sm btn-ghost" style={{ padding: '6px 10px' }} onClick={() => { setAdjModal({ gardener_id: st.gardener_id, name: st.gardener?.name }); setAdjForm({ rupees: '', note: '' }); }}>Adjustment</button>
                        </div>
                      </td>
                    </tr>
                    {expanded === st.id && (
                      <tr>
                        <td colSpan={9} style={{ background: 'var(--bg)', padding: '14px 18px' }}>
                          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                            <div style={{ minWidth: 280 }}>
                              <h4 style={{ fontSize: '0.8rem', marginBottom: 8 }}>Breakdown — {st.period}</h4>
                              {st.breakdown && Object.keys(st.breakdown).length > 0 ? (
                                <table className="admin-table" style={{ fontSize: '0.8rem' }}>
                                  <thead><tr><th>Type</th><th style={{ textAlign: 'right' }}>Amount</th><th style={{ textAlign: 'right' }}>Entries</th></tr></thead>
                                  <tbody>
                                    {Object.entries(st.breakdown as Record<string, any>).map(([k, v]: [string, any]) => (
                                      <tr key={k}>
                                        <td>{entryLabel(k)}</td>
                                        <td style={{ textAlign: 'right', color: (v?.total_paise ?? 0) < 0 ? 'var(--error)' : undefined }}>{inr(v?.total_paise ?? 0)}</td>
                                        <td style={{ textAlign: 'right' }}>{v?.count ?? '—'}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              ) : <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No line items (empty month).</p>}
                            </div>
                            <div style={{ flex: 1, minWidth: 320 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                                <h4 style={{ fontSize: '0.8rem', margin: 0 }}>Month entries</h4>
                                {!showEntriesFor && (
                                  <button className="btn btn-sm btn-ghost" style={{ padding: '4px 10px' }} onClick={() => setShowEntriesFor({ gardenerId: st.gardener_id, period: st.period })}>
                                    View month entries
                                  </button>
                                )}
                              </div>
                              {showEntriesFor?.gardenerId === st.gardener_id && (
                                entriesLoading ? <div className="skeleton" style={{ height: 60 }} /> : (
                                  <table className="admin-table" style={{ fontSize: '0.8rem' }}>
                                    <thead><tr><th>Date</th><th>Type</th><th style={{ textAlign: 'right' }}>Amount</th><th>Notes</th></tr></thead>
                                    <tbody>
                                      {(entriesData?.entries || []).length === 0 ? (
                                        <tr><td colSpan={4} style={{ color: 'var(--text-muted)' }}>No entries this month.</td></tr>
                                      ) : (entriesData?.entries || []).map((e: any) => (
                                        <tr key={e.id}>
                                          <td>{dt(e.created_at)}</td>
                                          <td>{entryLabel(e.entry_type)}</td>
                                          <td style={{ textAlign: 'right', color: e.amount_paise < 0 ? 'var(--error)' : undefined }}>{inr(e.amount_paise)}</td>
                                          <td style={{ color: 'var(--text-muted)' }}>{e.notes || '—'}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                )
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'referrals' && (
        <>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
            <button className="btn btn-primary" onClick={() => setRefModal(true)}>Record referral</button>
          </div>
          <div className="card" style={{ padding: 0, overflow: 'auto' }}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Referrer</th>
                  <th>Referred gardener</th>
                  <th>Joined</th>
                  <th>Status</th>
                  <th>Month-1 bonus</th>
                  <th>Month-6 bonus</th>
                  <th>Notes</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {refsLoading ? (
                  Array(3).fill(0).map((_, i) => (
                    <tr key={i}>{Array(8).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 18, width: '80%' }} /></td>)}</tr>
                  ))
                ) : !Array.isArray(referrals) || referrals.length === 0 ? (
                  <tr><td colSpan={8} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
                    No referrals recorded yet. Gardeners can also enter a referral code at registration.
                  </td></tr>
                ) : (referrals as any[]).map((r: any) => (
                  <tr key={r.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.referrer?.name || `#${r.referrer_id}`}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{r.referrer?.phone}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.referred?.name || `#${r.referred_id}`}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{r.referred?.phone}</div>
                    </td>
                    <td>{dt(r.referred_joined_at)}</td>
                    <td>
                      <span className={`badge ${r.status === 'active' ? 'badge-blue' : r.status === 'completed' ? 'badge-forest' : 'badge-red'}`}>{r.status}</span>
                    </td>
                    <td>{r.m1_paid_at ? <span>✓ {dt(r.m1_paid_at)}</span> : <span style={{ color: 'var(--text-faint)' }}>—</span>}</td>
                    <td>{r.m6_paid_at ? <span>✓ {dt(r.m6_paid_at)}</span> : <span style={{ color: 'var(--text-faint)' }}>—</span>}</td>
                    <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)', maxWidth: 200 }}>{r.notes || '—'}</td>
                    <td style={{ textAlign: 'right' }}>
                      {r.status === 'active' && (
                        <button
                          className="btn btn-sm btn-danger-ghost"
                          disabled={cancelRefMut.isPending}
                          onClick={() => {
                            const reason = window.prompt('Cancel this referral? No further bonuses will be paid.\nReason (optional):');
                            if (reason !== null) cancelRefMut.mutate({ id: r.id, reason: reason.trim() || undefined });
                          }}
                        >Cancel</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {payModal && (
        <div className="modal-overlay" onClick={() => setPayModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h3>Mark paid — {payModal.gardener?.name || `#${payModal.gardener_id}`}</h3>
              <button className="modal-close" onClick={() => setPayModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '0.85rem', marginBottom: 12 }}>
                {payModal.period} statement · net <strong>{inr(payModal.net_paise)}</strong>
              </p>
              <div className="form-group">
                <label>Payment reference (optional — UTR / UPI ref)</label>
                <input className="input" value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="e.g. UTR123456789" />
              </div>
              <button className="btn btn-primary" disabled={payMut.isPending} onClick={() => payMut.mutate()}>
                {payMut.isPending ? 'Saving…' : 'Confirm payment made'}
              </button>
            </div>
          </div>
        </div>
      )}

      {adjModal && (
        <div className="modal-overlay" onClick={() => setAdjModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h3>Adjustment — {adjModal.name || `#${adjModal.gardener_id}`}</h3>
              <button className="modal-close" onClick={() => setAdjModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
                Accrues to {period}. Positive = bonus / correction up; negative = recovery. If the month's statement is already issued, the entry rolls into the next generation run.
              </p>
              <div className="form-group">
                <label>Amount (₹, signed)</label>
                <input type="number" className="input" value={adjForm.rupees} onChange={(e) => setAdjForm({ ...adjForm, rupees: e.target.value })} placeholder="e.g. 500 or -250" />
              </div>
              <div className="form-group">
                <label>Note (required)</label>
                <input className="input" value={adjForm.note} onChange={(e) => setAdjForm({ ...adjForm, note: e.target.value })} placeholder="Why this adjustment?" />
              </div>
              <button className="btn btn-primary" disabled={adjMut.isPending} onClick={() => adjMut.mutate()}>
                {adjMut.isPending ? 'Recording…' : 'Record adjustment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {refModal && (
        <div className="modal-overlay" onClick={() => setRefModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h3>Record referral</h3>
              <button className="modal-close" onClick={() => setRefModal(false)}>✕</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>Referrer (existing gardener)</label>
                <select className="input" value={refForm.referrer_id} onChange={(e) => setRefForm({ ...refForm, referrer_id: e.target.value })}>
                  <option value="">— pick gardener —</option>
                  {gardenerOptions.map((g: any) => <option key={g.id} value={g.id}>{g.name} ({g.phone})</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Referred gardener (new joiner)</label>
                <select className="input" value={refForm.referred_id} onChange={(e) => setRefForm({ ...refForm, referred_id: e.target.value })}>
                  <option value="">— pick gardener —</option>
                  {gardenerOptions.filter((g: any) => String(g.id) !== refForm.referrer_id).map((g: any) => <option key={g.id} value={g.id}>{g.name} ({g.phone})</option>)}
                </select>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Joined date (optional — defaults to their registration)</label>
                  <input type="date" className="input" value={refForm.joined} onChange={(e) => setRefForm({ ...refForm, joined: e.target.value })} />
                </div>
              </div>
              <div className="form-group">
                <label>Notes (optional)</label>
                <input className="input" value={refForm.notes} onChange={(e) => setRefForm({ ...refForm, notes: e.target.value })} />
              </div>
              <button className="btn btn-primary" disabled={refMut.isPending} onClick={() => refMut.mutate()}>
                {refMut.isPending ? 'Recording…' : 'Record referral'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
