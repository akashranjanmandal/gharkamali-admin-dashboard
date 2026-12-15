'use client';
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';

// ─── Policy field catalogue ──────────────────────────────────────────────────
// kind 'paise' is shown in rupees and stored in paise; everything else is a
// plain number except 'text'. Optional: hint (help text under the input),
// def (used when the live config lacks the key), positiveInt (validated on save).
type F = { path: string; label: string; kind: 'paise' | 'num' | 'text'; hint?: string; def?: number; positiveInt?: boolean };
const SECTIONS: { title: string; fields: F[] }[] = [
  { title: 'Model A — Monthly Salaried', fields: [
    { path: 'salaried.salary_min_paise', label: 'Salary min (₹/month)', kind: 'paise' },
    { path: 'salaried.salary_max_paise', label: 'Salary max (₹/month)', kind: 'paise' },
    { path: 'salaried.compost_rate_pct', label: 'Compost commission %', kind: 'num' },
    { path: 'salaried.exit_notice_days', label: 'Exit notice (days)', kind: 'num' },
  ]},
  { title: 'Model B — Commission-Based', fields: [
    { path: 'commission.job_share_pct', label: 'Share of booking cost %', kind: 'num' },
    { path: 'commission.partner_rate_pct', label: 'Partner products %', kind: 'num' },
    { path: 'commission.compost_rate_pct', label: 'Compost commission %', kind: 'num' },
    { path: 'commission.exit_notice_days', label: 'Exit notice (days)', kind: 'num' },
  ]},
  { title: 'Model C — Day-Based', fields: [
    { path: 'day.day_rate_paise', label: 'Day rate (₹)', kind: 'paise' },
    { path: 'day.milestone_days', label: 'Milestone days', kind: 'num' },
    { path: 'day.milestone_payout_paise', label: 'Milestone payout (₹)', kind: 'paise' },
    { path: 'day.overtime_rate_paise_per_hour', label: 'Overtime ₹/hour after 6 PM', kind: 'paise' },
    { path: 'day.overtime_block_minutes', label: 'Overtime block (min)', kind: 'num' },
    { path: 'day.partial_rate_paise_per_hour', label: 'Early-leave ₹/hour', kind: 'paise' },
    { path: 'day.partial_cap_paise', label: 'Early-leave cap (₹)', kind: 'paise' },
    { path: 'day.checkin_grace_minutes', label: 'Check-in grace (min)', kind: 'num' },
    { path: 'day.change_notice_hours', label: 'Day-change notice (hours)', kind: 'num' },
    { path: 'day.compost_rate_pct', label: 'Compost commission %', kind: 'num' },
    { path: 'day.exit_notice_days', label: 'Exit notice (days)', kind: 'num' },
  ]},
  { title: 'Registration Fee & Referral', fields: [
    { path: 'fees.registration_fee_paise', label: 'Registration fee (₹)', kind: 'paise' },
    { path: 'fees.instalments', label: 'Instalments allowed', kind: 'num' },
    { path: 'fees.instalment_amount_paise', label: 'Instalment amount (₹)', kind: 'paise' },
    { path: 'fees.kit_issue_days', label: 'Kit issue within (days)', kind: 'num' },
    { path: 'fees.referral_month1_paise', label: 'Referral after 1 month (₹)', kind: 'paise' },
    { path: 'fees.referral_month6_paise', label: 'Referral after 6 months (₹)', kind: 'paise' },
    { path: 'fees.referral_window_months', label: 'Referral window (months)', kind: 'num' },
  ]},
  { title: 'Dispatch — Waves', fields: [
    { path: 'dispatch.wave_size', label: 'Gardeners per wave', kind: 'num' },
    { path: 'dispatch.waves', label: 'Waves before escalation', kind: 'num' },
    { path: 'dispatch.window_minutes_near', label: 'Accept window ≤24h job (min)', kind: 'num' },
    { path: 'dispatch.window_minutes_far', label: 'Accept window >24h job (min)', kind: 'num' },
    { path: 'dispatch.radius_km', label: 'Radius (km)', kind: 'num' },
    { path: 'dispatch.expanded_radius_km', label: 'Expanded radius (km)', kind: 'num' },
    { path: 'dispatch.alert_after_minutes', label: 'Ops alert after (min)', kind: 'num' },
    { path: 'dispatch.daily_visit_capacity', label: 'Visits per gardener per day', kind: 'num', def: 6, positiveInt: true,
      hint: 'Used for the availability check customers see before paying' },
  ]},
  { title: 'Rating & Penalties', fields: [
    { path: 'rating.window_days', label: 'Rating window (days)', kind: 'num' },
    { path: 'rating.min_ratings', label: 'Min reviews before penalty', kind: 'num' },
    { path: 'rating.warn_threshold', label: 'Warning below rating', kind: 'num' },
    { path: 'rating.low_threshold', label: 'Severe below rating', kind: 'num' },
    { path: 'rating.deduct_mid_pct', label: 'Deduction % (2nd month, mid band)', kind: 'num' },
    { path: 'rating.deduct_low_pct', label: 'Deduction % (2nd month, low band)', kind: 'num' },
    { path: 'rating.cap_pct', label: 'Deduction cap % per cycle', kind: 'num' },
    { path: 'rating.appeal_days', label: 'Appeal window (days)', kind: 'num' },
  ]},
  { title: 'Successful Month (referral milestones)', fields: [
    { path: 'monthly.paid_days_a', label: 'Model A: paid days', kind: 'num' },
    { path: 'monthly.successful_jobs_b', label: 'Model B: successful jobs', kind: 'num' },
    { path: 'monthly.successful_days_c', label: 'Model C: successful days', kind: 'num' },
  ]},
  { title: 'Payout Cycle (monthly)', fields: [
    { path: 'payout.claims_close_day', label: 'Claims close (day of month)', kind: 'num' },
    { path: 'payout.statement_day', label: 'Statement by (day)', kind: 'num' },
    { path: 'payout.payment_day', label: 'Payment by (day)', kind: 'num' },
  ]},
];

const getPath = (obj: any, path: string) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
const setPath = (obj: any, path: string, value: any) => {
  const keys = path.split('.');
  const out = { ...obj };
  let cur = out;
  for (let i = 0; i < keys.length - 1; i++) { cur[keys[i]] = { ...(cur[keys[i]] || {}) }; cur = cur[keys[i]]; }
  cur[keys[keys.length - 1]] = value;
  return out;
};

const MODELS = [
  { value: '', label: '— none —' },
  { value: 'SALARIED', label: 'A · Salaried' },
  { value: 'COMMISSION', label: 'B · Commission' },
  { value: 'DAY_BASED', label: 'C · Day-based' },
];
const STATUSES = ['', 'PENDING', 'ACTIVE', 'SUSPENDED', 'EXITED'];
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const inr = (paise: number) => '₹' + Math.round((paise || 0) / 100).toLocaleString('en-IN');

export default function GardenerPolicyPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'policy' | 'gardeners'>('policy');
  const [form, setForm] = useState<any>(null);          // display values (₹ for paise)
  const [rows, setRows] = useState<Record<number, any>>({});
  const [feeModal, setFeeModal] = useState<any>(null);
  const [feeForm, setFeeForm] = useState<any>({ entry_type: 'payment', method: 'cash' });

  const { data: policy } = useQuery({ queryKey: ['gardener-policy'], queryFn: AdminAPI.gardenerPolicy });
  const { data: engagements, isLoading: loadingEng } = useQuery({ queryKey: ['gardener-engagements'], queryFn: AdminAPI.gardenerEngagements });
  const { data: ledger } = useQuery({
    queryKey: ['gardener-fee', feeModal?.id],
    queryFn: () => AdminAPI.gardenerFeeLedger(feeModal.id),
    enabled: !!feeModal,
  });

  // Build the editable form from the live config: paise → rupees for display.
  useEffect(() => {
    if (!policy || form) return;
    let f: any = { tnc_version: policy.tnc_version };
    for (const s of SECTIONS) for (const fl of s.fields) {
      const v = getPath(policy, fl.path) ?? fl.def;
      f = setPath(f, fl.path, fl.kind === 'paise' ? (v ?? 0) / 100 : v);
    }
    setForm(f);
  }, [policy, form]);

  const saveMut = useMutation({
    mutationFn: () => {
      let patch: any = { tnc_version: form.tnc_version };
      for (const s of SECTIONS) for (const fl of s.fields) {
        const raw = getPath(form, fl.path);
        const n = Number(raw);
        if (!Number.isFinite(n)) throw new Error(`${fl.label} must be a number`);
        if (fl.positiveInt && (!Number.isInteger(n) || n < 1)) throw new Error(`${fl.label} must be a whole number of at least 1`);
        patch = setPath(patch, fl.path, fl.kind === 'paise' ? Math.round(n * 100) : n);
      }
      return AdminAPI.saveGardenerPolicy(patch);
    },
    onSuccess: (d: any) => { toast.success(`Policy saved — version ${d?.version ?? ''}`); setForm(null); qc.invalidateQueries({ queryKey: ['gardener-policy'] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const engMut = useMutation({
    mutationFn: ({ id, data }: any) => AdminAPI.updateGardenerEngagement(id, data),
    onSuccess: () => { toast.success('Gardener updated'); qc.invalidateQueries({ queryKey: ['gardener-engagements'] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const feeMut = useMutation({
    mutationFn: () => AdminAPI.recordGardenerFee(feeModal.id, feeForm),
    onSuccess: () => {
      toast.success('Fee entry recorded');
      setFeeForm({ entry_type: 'payment', method: 'cash' });
      qc.invalidateQueries({ queryKey: ['gardener-fee', feeModal?.id] });
      qc.invalidateQueries({ queryKey: ['gardener-engagements'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const list = engagements?.gardeners || [];
  const feeRequired = engagements?.registration_fee_paise ?? 300000;
  const rowState = (g: any) => rows[g.id] ?? g;
  const setRow = (id: number, k: string, v: any) => setRows((p) => ({ ...p, [id]: { ...(p[id] ?? list.find((g: any) => g.id === id) ?? {}), [k]: v } }));

  return (
    <AdminLayout>
      <div style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="page-title" style={{ marginBottom: 4 }}>Gardener Policy</h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            Engagement models A/B/C, rates, dispatch and fees — policy v1.1 · config version {policy?.version ?? '…'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className={`btn ${tab === 'policy' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('policy')}>Rates & Rules</button>
          <button className={`btn ${tab === 'gardeners' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('gardeners')}>Gardeners</button>
        </div>
      </div>

      {tab === 'policy' && (
        !form ? <div className="skeleton" style={{ height: 200 }} /> : (
          <>
            <div className="card" style={{ padding: 20, marginBottom: 16 }}>
              <div className="form-group" style={{ maxWidth: 240, marginBottom: 0 }}>
                <label>T&C version</label>
                <input className="input" value={form.tnc_version || ''} onChange={(e) => setForm(setPath(form, 'tnc_version', e.target.value))} />
              </div>
            </div>
            {SECTIONS.map((s) => (
              <div key={s.title} className="card" style={{ padding: 20, marginBottom: 16 }}>
                <h3 style={{ marginBottom: 14, fontSize: '0.95rem' }}>{s.title}</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 12 }}>
                  {s.fields.map((fl) => (
                    <div className="form-group" key={fl.path} style={{ marginBottom: 0 }}>
                      <label style={{ fontSize: '0.75rem' }}>{fl.label}</label>
                      <input
                        type="number"
                        className="input"
                        value={getPath(form, fl.path) ?? ''}
                        min={fl.positiveInt ? 1 : undefined}
                        step={fl.positiveInt ? 1 : undefined}
                        onChange={(e) => setForm(setPath(form, fl.path, e.target.value === '' ? '' : Number(e.target.value)))}
                      />
                      {fl.hint && <div style={{ fontSize: '0.68rem', color: 'var(--text-faint)', marginTop: 4, lineHeight: 1.35 }}>{fl.hint}</div>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 32 }}>
              <button className="btn btn-ghost" onClick={() => setForm(null)}>Reset</button>
              <button className="btn btn-primary" disabled={saveMut.isPending} onClick={() => saveMut.mutate()}>
                {saveMut.isPending ? 'Saving…' : 'Save Policy (new version)'}
              </button>
            </div>
          </>
        )
      )}

      {tab === 'gardeners' && (
        <div className="card" style={{ padding: 0, overflow: 'auto' }}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>Gardener</th>
                <th>Model</th>
                <th>Status</th>
                <th>Salary / Days</th>
                <th>T&C</th>
                <th>Reg. fee</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loadingEng ? (
                Array(4).fill(0).map((_, i) => (
                  <tr key={i}>{Array(7).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 18, width: '80%' }} /></td>)}</tr>
                ))
              ) : list.length === 0 ? (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>No gardeners yet.</td></tr>
              ) : list.map((g: any) => {
                const r = rowState(g);
                return (
                  <tr key={g.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{g.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{g.phone}</div>
                    </td>
                    <td>
                      <select className="input" style={{ minWidth: 150 }} value={r.engagement_model || ''} onChange={(e) => setRow(g.id, 'engagement_model', e.target.value || null)}>
                        {MODELS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                      </select>
                    </td>
                    <td>
                      <select className="input" style={{ minWidth: 120 }} value={r.engagement_status || ''} onChange={(e) => setRow(g.id, 'engagement_status', e.target.value || null)}>
                        {STATUSES.map((s) => <option key={s} value={s}>{s || '—'}</option>)}
                      </select>
                    </td>
                    <td style={{ minWidth: 200 }}>
                      {r.engagement_model === 'SALARIED' && (
                        <input
                          type="number" className="input" placeholder="₹ / month" style={{ width: 130 }}
                          value={r.monthly_salary_paise != null ? r.monthly_salary_paise / 100 : ''}
                          onChange={(e) => setRow(g.id, 'monthly_salary_paise', e.target.value === '' ? null : Math.round(Number(e.target.value) * 100))}
                        />
                      )}
                      {r.engagement_model === 'DAY_BASED' && (
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {DAYS.map((d) => {
                            const sel = Array.isArray(r.available_days) && r.available_days.includes(d);
                            return (
                              <button
                                key={d}
                                className={`btn btn-sm ${sel ? 'btn-primary' : 'btn-ghost'}`}
                                style={{ padding: '2px 8px', fontSize: '0.7rem', textTransform: 'uppercase' }}
                                onClick={() => {
                                  const cur = Array.isArray(r.available_days) ? r.available_days : [];
                                  setRow(g.id, 'available_days', sel ? cur.filter((x: string) => x !== d) : [...cur, d]);
                                }}
                              >{d}</button>
                            );
                          })}
                        </div>
                      )}
                      {(!r.engagement_model || r.engagement_model === 'COMMISSION') && <span style={{ color: 'var(--text-faint)', fontSize: '0.8rem' }}>—</span>}
                    </td>
                    <td>
                      {g.tnc_accepted_at
                        ? <span className="badge badge-forest">{g.tnc_version}</span>
                        : <span className="badge badge-gold">pending</span>}
                    </td>
                    <td>
                      <span className={`badge ${g.fee_status === 'paid' || g.fee_status === 'waived' ? 'badge-forest' : 'badge-gold'}`}>{g.fee_status || 'unpaid'}</span>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>{inr(g.fee_paid_paise)} / {inr(feeRequired)}</div>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <button
                          className="btn btn-sm btn-primary" style={{ padding: '6px 10px' }}
                          disabled={engMut.isPending}
                          onClick={() => engMut.mutate({ id: g.id, data: {
                            engagement_model: r.engagement_model ?? null,
                            engagement_status: r.engagement_status ?? null,
                            monthly_salary_paise: r.monthly_salary_paise ?? null,
                            available_days: r.available_days ?? null,
                          }})}
                        >Save</button>
                        <button className="btn btn-sm btn-ghost" style={{ padding: '6px 10px' }} onClick={() => { setFeeModal(g); setFeeForm({ entry_type: 'payment', method: 'cash' }); }}>Fee</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {feeModal && (
        <div className="modal-overlay">
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <div className="modal-header">
              <h3>Registration fee — {feeModal.name}</h3>
              <button className="modal-close" onClick={() => setFeeModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <div className="form-row">
                <div className="form-group">
                  <label>Entry type</label>
                  <select className="input" value={feeForm.entry_type} onChange={(e) => setFeeForm({ ...feeForm, entry_type: e.target.value })}>
                    <option value="payment">Payment</option>
                    <option value="refund">Refund</option>
                    <option value="waiver">Waiver</option>
                  </select>
                </div>
                {feeForm.entry_type !== 'waiver' && (
                  <div className="form-group">
                    <label>Amount (₹)</label>
                    <input type="number" className="input" value={feeForm.amount_rupees || ''} onChange={(e) => setFeeForm({ ...feeForm, amount_rupees: e.target.value })} />
                  </div>
                )}
                <div className="form-group">
                  <label>Method</label>
                  <select className="input" value={feeForm.method} onChange={(e) => setFeeForm({ ...feeForm, method: e.target.value })}>
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank">Bank</option>
                    <option value="razorpay">Razorpay</option>
                  </select>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Reference (optional)</label>
                  <input className="input" value={feeForm.reference || ''} onChange={(e) => setFeeForm({ ...feeForm, reference: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Instalment # (optional)</label>
                  <input type="number" className="input" value={feeForm.instalment_no || ''} onChange={(e) => setFeeForm({ ...feeForm, instalment_no: e.target.value })} />
                </div>
              </div>
              <div className="form-group">
                <label>Notes</label>
                <input className="input" value={feeForm.notes || ''} onChange={(e) => setFeeForm({ ...feeForm, notes: e.target.value })} />
              </div>
              <button className="btn btn-primary" disabled={feeMut.isPending} onClick={() => feeMut.mutate()}>
                {feeMut.isPending ? 'Recording…' : 'Record entry'}
              </button>

              <h4 style={{ margin: '18px 0 8px', fontSize: '0.85rem' }}>Ledger</h4>
              {(Array.isArray(ledger) ? ledger : []).length === 0 ? (
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No entries yet.</p>
              ) : (
                <table className="admin-table" style={{ fontSize: '0.8rem' }}>
                  <thead><tr><th>Date</th><th>Type</th><th>Amount</th><th>Method</th><th>By</th></tr></thead>
                  <tbody>
                    {(ledger as any[]).map((l: any) => (
                      <tr key={l.id}>
                        <td>{new Date(l.created_at).toLocaleDateString('en-IN')}</td>
                        <td>{l.entry_type}</td>
                        <td>{l.entry_type === 'waiver' ? '—' : inr(l.amount_paise)}</td>
                        <td>{l.method || '—'}</td>
                        <td>{l.recorded_by_name || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
