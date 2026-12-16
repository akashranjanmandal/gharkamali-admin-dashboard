'use client';
// Model switch requests (Gardener Policy v1.1 §10): gardeners move between
// Salaried (A), Commission (B) and Day-based (C) once every 3 months with 15
// days' notice, effective on the 1st (mid-month only as an exception). Every
// request needs ops approval. Moving to A needs a salaried vacancy (the
// approver confirms it) and a monthly salary within the policy band. An
// approved switch applies automatically on its date, but is held while the
// gardener still has accepted jobs dated before it that are open.
import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { usePerms } from '@/lib/perms';

type StatusTab = 'pending' | 'held' | 'approved' | 'applied' | 'rejected' | 'cancelled' | 'all';
const STATUS_TABS: { value: StatusTab; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'held', label: 'Held' },
  { value: 'approved', label: 'Approved' },
  { value: 'applied', label: 'Applied' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'all', label: 'All' },
];
const STATUS_BADGE: Record<string, { cls: string; label: string }> = {
  pending: { cls: 'badge-gold', label: 'Pending' },
  held: { cls: 'badge-orange', label: 'Held' },
  approved: { cls: 'badge-blue', label: 'Approved' },
  applied: { cls: 'badge-green', label: 'Applied' },
  rejected: { cls: 'badge-red', label: 'Rejected' },
  cancelled: { cls: 'badge-gray', label: 'Cancelled' },
};
const MODEL_LABEL: Record<string, string> = { SALARIED: 'A · Salaried', COMMISSION: 'B · Commission', DAY_BASED: 'C · Day-based' };
const MODEL_CLS: Record<string, string> = { SALARIED: 'badge-forest', COMMISSION: 'badge-blue', DAY_BASED: 'badge-orange' };
const DAY_LABEL: Record<string, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

// JSON columns can arrive as strings on MariaDB — accept both.
const asList = (v: any): any[] => {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string' && v.trim()) { try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch { return []; } }
  return [];
};
const inr = (paise: any) => '₹' + (Number(paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const dt = (v?: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const dOnly = (v?: string | null) => (v ? new Date(`${String(v).slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const dtT = (v?: string | null) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const titleCase = (s?: string) => (s || '').split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const modelLabel = (m?: string | null) => (m ? MODEL_LABEL[m] || titleCase(m.toLowerCase()) : '—');
// Held = approved but waiting for accepted jobs before the effective date.
const statusKey = (r: any) => (r.status === 'approved' && r.hold_reason ? 'held' : r.status);
const badgeOf = (r: any) => STATUS_BADGE[statusKey(r)] || { cls: 'badge-gray', label: titleCase(r.status) || '—' };
// Business dates are IST: the backend rejects an override that is not after today (IST).
const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export default function ModelSwitchesPage() {
  const qc = useQueryClient();
  const { canApprove } = usePerms();
  // Model switches moved to the payroll module (RBAC v2); approve/reject = approve.
  const canDecide = canApprove('payroll');

  const [tab, setTab] = useState<StatusTab>('pending');
  const [openId, setOpenId] = useState<number | null>(null);
  const [mode, setMode] = useState<'approve' | 'reject' | null>(null);
  const [note, setNote] = useState('');
  const [effOverride, setEffOverride] = useState('');
  const [vacancy, setVacancy] = useState(false);
  const [salary, setSalary] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Unfiltered list drives the chip counts; the selected chip is fetched with
  // the server-side status filter.
  const { data: allRaw } = useQuery({
    queryKey: ['model-switches', 'all'],
    queryFn: () => AdminAPI.modelSwitches(),
  });
  const { data: tabRaw, isLoading } = useQuery({
    queryKey: ['model-switches', tab],
    queryFn: () => AdminAPI.modelSwitches(tab),
    enabled: tab !== 'all',
  });
  const all: any[] = useMemo(() => asList((allRaw as any)?.requests), [allRaw]);
  const rows: any[] = useMemo(() => (tab === 'all' ? all : asList((tabRaw as any)?.requests)), [tab, all, tabRaw]);
  const loading = tab === 'all' ? !allRaw : isLoading;
  const salariedActive: number | null = (tabRaw as any)?.salaried_active ?? (allRaw as any)?.salaried_active ?? null;

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: all.length, pending: 0, held: 0, approved: 0, applied: 0, rejected: 0, cancelled: 0 };
    for (const r of all) {
      c[r.status] = (c[r.status] || 0) + 1;      // 'approved' includes held, like the server filter
      if (statusKey(r) === 'held') c.held += 1;
    }
    return c;
  }, [all]);

  // Salary band for moves to A.
  const { data: policyRaw } = useQuery({
    queryKey: ['gardener-policy'],
    queryFn: AdminAPI.gardenerPolicy,
    enabled: canDecide,
    staleTime: 5 * 60_000,
  });
  const salMin = Number((policyRaw as any)?.salaried?.salary_min_paise) || null;
  const salMax = Number((policyRaw as any)?.salaried?.salary_max_paise) || null;

  const detail: any = useMemo(() => [...rows, ...all].find((r) => r.id === openId) || null, [rows, all, openId]);

  const resetForm = () => {
    setMode(null); setNote(''); setEffOverride(''); setVacancy(false); setSalary(''); setRejectReason(''); setFormError(null);
  };
  const openRow = (id: number) => { setOpenId(id); resetForm(); };
  const busy = () => approveMut.isPending || rejectMut.isPending;
  const closeRow = () => { if (!busy()) { setOpenId(null); resetForm(); } };

  const onDecided = () => {
    setOpenId(null); resetForm();
    qc.invalidateQueries({ queryKey: ['model-switches'] });
  };
  const onDecideError = (e: any) => {
    // 400 = validation (vacancy / salary band / date); 409 = already decided.
    const msg = e?.message || 'Could not record the decision';
    setFormError(msg);
    toast.error(msg);
    if (e?.status === 409) qc.invalidateQueries({ queryKey: ['model-switches'] });
  };

  const approveMut = useMutation({
    mutationFn: ({ id, body }: { id: number; body: Parameters<typeof AdminAPI.approveModelSwitch>[1] }) => AdminAPI.approveModelSwitch(id, body),
    onSuccess: (r: any) => {
      // The API helper returns only `data`; the server builds its message from
      // the same fields (applied / hold_reason), so mirror it here.
      if (r?.status === 'applied') toast.success('Approved and applied');
      else if (r?.hold_reason) toast(`Approved — on hold until accepted jobs are done: ${r.hold_reason}`, { icon: '⏸️', duration: 7000 });
      else toast.success(`Approved — switches on ${dOnly(r?.effective_date)}`);
      onDecided();
    },
    onError: onDecideError,
  });

  const rejectMut = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) => AdminAPI.rejectModelSwitch(id, reason),
    onSuccess: () => { toast.success('Request rejected'); onDecided(); },
    onError: onDecideError,
  });

  const toSalaried = detail?.to_model === 'SALARIED';
  const minOverride = addDays(todayIST(), 1);

  const submitApprove = () => {
    if (!detail) return;
    const body: Parameters<typeof AdminAPI.approveModelSwitch>[1] = {};
    if (note.trim()) body.reason = note.trim();
    if (effOverride) {
      if (effOverride < minOverride) { setFormError('The effective date must be a future date.'); return; }
      body.effective_date = effOverride;
    }
    let salaryPaise: number | null = null;
    if (toSalaried) {
      if (!vacancy) { setFormError('Confirm there is a salaried vacancy before approving a move to Salaried.'); return; }
      const rupees = Number(salary);
      if (!salary.trim() || !Number.isFinite(rupees) || rupees <= 0) { setFormError('Set the monthly salary.'); return; }
      salaryPaise = Math.round(rupees * 100);
      if ((salMin != null && salaryPaise < salMin) || (salMax != null && salaryPaise > salMax)) {
        setFormError(`The monthly salary must be within the policy band (${inr(salMin)}–${inr(salMax)}).`);
        return;
      }
      body.vacancy_confirmed = true;
      body.monthly_salary_paise = salaryPaise;
    }
    const eff = effOverride || String(detail.effective_date).slice(0, 10);
    const lines = [
      `Approve switch #${detail.id} for ${detail.gardener?.name || `gardener #${detail.gardener_id}`}?`,
      `${modelLabel(detail.from_model)} → ${modelLabel(detail.to_model)} from ${dOnly(eff)}${effOverride ? ' (date overridden)' : ''}.`,
    ];
    if (salaryPaise != null) lines.push(`Monthly salary: ${inr(salaryPaise)}.`);
    if (eff <= todayIST()) lines.push('The date has passed, so it applies now unless accepted jobs before it are still open.');
    else if (Number(detail.open_jobs_before) > 0) lines.push(`${detail.open_jobs_before} accepted job(s) before the date are still open — it will be held until they are done.`);
    if (!window.confirm(lines.join('\n'))) return;
    setFormError(null);
    approveMut.mutate({ id: detail.id, body });
  };

  const submitReject = () => {
    if (!detail) return;
    const reason = rejectReason.trim();
    if (reason.length < 5) { setFormError('Give a reason for rejecting (at least 5 characters) — it is shared with the gardener.'); return; }
    if (!window.confirm(`Reject switch #${detail.id}? The gardener stays on ${modelLabel(detail.from_model)}.`)) return;
    setFormError(null);
    rejectMut.mutate({ id: detail.id, reason });
  };

  const tabBtn = (t: { value: StatusTab; label: string }) => (
    <button
      key={t.value}
      className={`btn btn-sm ${tab === t.value ? 'btn-primary' : 'btn-ghost'}`}
      onClick={() => setTab(t.value)}
      style={t.value === 'held' && counts.held > 0 && tab !== 'held' ? { color: '#92400e' } : undefined}
    >
      {t.label} <span style={{ opacity: 0.7, marginLeft: 4 }}>{counts[t.value] ?? 0}</span>
    </button>
  );

  const modelBadge = (m?: string | null) => (m
    ? <span className={`badge ${MODEL_CLS[m] || 'badge-gray'}`}>{modelLabel(m)}</span>
    : <span style={{ color: 'var(--text-faint)' }}>—</span>);

  const sectionTitle = (s: string) => <h4 style={{ fontSize: '0.8rem', marginBottom: 8, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{s}</h4>;
  const kv = (k: string, v: React.ReactNode) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: '0.82rem', padding: '3px 0' }}>
      <span style={{ color: 'var(--text-muted)' }}>{k}</span><span style={{ fontWeight: 600, textAlign: 'right' }}>{v}</span>
    </div>
  );
  const warnBox = (children: React.ReactNode) => (
    <div style={{ fontSize: '0.8rem', color: '#92400e', background: 'rgba(217,119,6,0.08)', borderRadius: 10, padding: '8px 12px', marginBottom: 10 }}>{children}</div>
  );
  const errorBox = (children: React.ReactNode) => (
    <div style={{ fontSize: '0.8rem', color: '#7f1d1d', background: 'rgba(220,38,38,0.07)', borderRadius: 10, padding: '8px 12px', marginBottom: 10 }}>{children}</div>
  );
  const clearErr = () => { if (formError) setFormError(null); };

  const days = detail ? asList(detail.available_days) : [];

  return (
    <AdminLayout>
      <div style={{ marginBottom: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ maxWidth: 760 }}>
          <h1 className="page-title" style={{ marginBottom: 4 }}>Model Switch Requests</h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Gardeners can switch between Salaried (A), Commission (B) and Day-based (C) once every 3 months with 15
            days&apos; notice, effective on the 1st (mid-month only as an exception). Every request needs approval; a move
            to Salaried also needs a vacancy and a salary within the policy band. An approved switch applies on its date,
            but is held while the gardener still has open accepted jobs dated before it.
          </p>
        </div>
        {salariedActive != null && (
          <div className="card" style={{ padding: '8px 14px', fontSize: '0.8rem' }}>
            <span style={{ color: 'var(--text-muted)' }}>Active salaried gardeners</span>
            <strong style={{ marginLeft: 8, fontSize: '1rem' }}>{salariedActive}</strong>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        {STATUS_TABS.map(tabBtn)}
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Gardener</th>
              <th>Switch</th>
              <th>Effective</th>
              <th>Open jobs</th>
              <th>Status</th>
              <th>Requested</th>
              <th>Reviewer</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array(4).fill(0).map((_, i) => (
                <tr key={i}>{Array(7).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 18, width: '80%' }} /></td>)}</tr>
              ))
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                {tab === 'pending' ? 'No switch requests waiting for a decision.' : tab === 'held' ? 'No approved switches on hold.' : 'No switch requests here.'}
              </td></tr>
            ) : rows.map((r: any) => {
              const badge = badgeOf(r);
              const before = r.open_jobs_before;
              const after = r.open_jobs_after;
              const held = statusKey(r) === 'held';
              return (
                <tr
                  key={r.id}
                  onClick={() => openRow(r.id)}
                  style={{ cursor: 'pointer', ...(held ? { background: 'rgba(217,119,6,0.05)', boxShadow: 'inset 4px 0 0 #d97706' } : {}) }}
                >
                  <td>
                    <div style={{ fontWeight: 600 }}>{r.gardener?.name || `Gardener #${r.gardener_id}`}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{r.gardener?.phone}</div>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {modelBadge(r.from_model)}
                    <span style={{ margin: '0 6px', color: 'var(--text-muted)' }}>→</span>
                    {modelBadge(r.to_model)}
                  </td>
                  <td style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                    <div style={{ fontWeight: 600 }}>{dOnly(r.effective_date)}</div>
                    {r.mid_month && <span className="badge badge-orange" style={{ marginTop: 2 }}>Mid-month</span>}
                  </td>
                  <td style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                    {before == null && after == null ? <span style={{ color: 'var(--text-faint)' }}>—</span> : (
                      <>
                        <div
                          style={{ fontWeight: Number(before) > 0 ? 700 : 500, color: Number(before) > 0 ? 'var(--error)' : undefined }}
                          title="Open accepted jobs dated before the effective date — the switch is held until these are done"
                        >
                          {Number(before) > 0 ? '⚠ ' : ''}{before ?? 0} before
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }} title="Open accepted jobs on or after the effective date — review once the switch applies">
                          {after ?? 0} on/after
                        </div>
                      </>
                    )}
                  </td>
                  <td style={{ maxWidth: 260 }}>
                    <span className={`badge ${badge.cls}`}>{badge.label}</span>
                    {r.source === 'admin' && <span className="badge badge-outline" style={{ marginLeft: 4 }}>Admin change</span>}
                    {held && (
                      <div style={{ fontSize: '0.7rem', color: '#92400e', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.hold_reason}>
                        {r.hold_reason}
                      </div>
                    )}
                  </td>
                  <td style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>{dt(r.created_at)}</td>
                  <td style={{ fontSize: '0.8rem' }}>
                    {r.reviewer_name || (r.reviewer_id ? `Admin #${r.reviewer_id}` : <span style={{ color: 'var(--text-faint)' }}>—</span>)}
                    {r.decided_at && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{dt(r.decided_at)}</div>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {all.length >= 500 && (
        <p style={{ fontSize: '0.75rem', color: 'var(--text-faint)', marginTop: 8 }}>
          Showing the first 500 requests; chip counts cover those rows only.
        </p>
      )}

      {/* Request detail */}
      {openId != null && (
        <div className="modal-overlay" onClick={closeRow}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 880 }}>
            <div className="modal-header">
              <h3>
                Switch #{openId}{detail?.gardener?.name ? ` — ${detail.gardener.name}` : ''}
                {detail && (
                  <span className={`badge ${badgeOf(detail).cls}`} style={{ marginLeft: 10, verticalAlign: 'middle' }}>{badgeOf(detail).label}</span>
                )}
              </h3>
              <button className="modal-close" onClick={closeRow}>✕</button>
            </div>
            <div className="modal-body">
              {!detail ? (
                <p style={{ color: 'var(--text-muted)' }}>Request not found — it may have moved to another status.</p>
              ) : (
                <div className="order-modal-grid">
                  {/* Main column */}
                  <div>
                    <div style={{ marginBottom: 18 }}>
                      {sectionTitle('Requested switch')}
                      <div className="card" style={{ padding: '10px 14px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                          {modelBadge(detail.from_model)}
                          <span style={{ color: 'var(--text-muted)' }}>→</span>
                          {modelBadge(detail.to_model)}
                        </div>
                        {kv('Effective date', <>{dOnly(detail.effective_date)}{detail.mid_month && <span className="badge badge-orange" style={{ marginLeft: 6 }}>Mid-month</span>}</>)}
                        {kv('Source', detail.source === 'admin' ? 'Changed directly by admin' : 'Gardener request')}
                        {kv('Requested', dtT(detail.created_at))}
                        {detail.to_model === 'DAY_BASED' && kv('Available days', days.length ? days.map((d: any) => DAY_LABEL[String(d).toLowerCase()] || String(d)).join(', ') : '—')}
                        {detail.to_model === 'SALARIED' && detail.status !== 'pending' && (
                          <>
                            {kv('Monthly salary', detail.monthly_salary_paise != null ? inr(detail.monthly_salary_paise) : '—')}
                            {kv('Vacancy confirmed', detail.vacancy_confirmed ? 'Yes' : '—')}
                          </>
                        )}
                        {detail.applied_at && kv('Applied', dtT(detail.applied_at))}
                      </div>
                    </div>

                    <div style={{ marginBottom: 18 }}>
                      {sectionTitle("Gardener's reason")}
                      <p style={{ fontSize: '0.85rem', whiteSpace: 'pre-wrap', background: 'var(--bg)', borderRadius: 10, padding: '10px 12px', fontStyle: detail.reason ? 'normal' : 'italic', color: detail.reason ? undefined : 'var(--text-faint)' }}>
                        {detail.reason || 'No reason given.'}
                      </p>
                    </div>

                    {statusKey(detail) === 'held' && (
                      <div style={{ marginBottom: 18 }}>
                        {sectionTitle('On hold')}
                        {warnBox(<>{detail.hold_reason}<div style={{ marginTop: 4, fontSize: '0.75rem' }}>Complete or reassign these jobs; the switch applies automatically after.</div></>)}
                      </div>
                    )}

                    {detail.status !== 'pending' && (detail.decided_at || detail.decision_reason) && (
                      <div style={{ marginBottom: 6 }}>
                        {sectionTitle('Decision')}
                        <div className="card" style={{ padding: '10px 14px' }}>
                          {kv('Outcome', <span className={`badge ${badgeOf(detail).cls}`}>{badgeOf(detail).label}</span>)}
                          {kv('Reviewer', detail.reviewer_name || (detail.reviewer_id ? `Admin #${detail.reviewer_id}` : '—'))}
                          {kv('Decided', dtT(detail.decided_at))}
                          {detail.decision_reason && <p style={{ fontSize: '0.82rem', whiteSpace: 'pre-wrap', marginTop: 6 }}>{detail.decision_reason}</p>}
                        </div>
                      </div>
                    )}

                    {detail.status === 'pending' && (
                      canDecide ? (
                        <div>
                          {sectionTitle('Decide')}
                          {Number(detail.open_jobs_before) > 0 && warnBox(
                            <>{detail.open_jobs_before} open accepted job(s) are dated before {dOnly(detail.effective_date)}. If approved, the switch is held until they are completed or reassigned.</>,
                          )}
                          {mode == null && (
                            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                              <button className="btn btn-danger" onClick={() => { setMode('reject'); setFormError(null); }}>Reject…</button>
                              <button className="btn btn-primary" onClick={() => { setMode('approve'); setFormError(null); }}>Approve…</button>
                            </div>
                          )}

                          {mode === 'approve' && (
                            <div>
                              {toSalaried && (
                                <>
                                  <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: '0.85rem', marginBottom: 10, cursor: 'pointer' }}>
                                    <input type="checkbox" checked={vacancy} onChange={(e) => { setVacancy(e.target.checked); clearErr(); }} style={{ marginTop: 3 }} />
                                    <span>
                                      <strong>I confirm there is a salaried vacancy</strong>
                                      <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                        Currently {salariedActive ?? '—'} active salaried gardener{salariedActive === 1 ? '' : 's'}.
                                      </span>
                                    </span>
                                  </label>
                                  <div className="form-group" style={{ marginBottom: 10 }}>
                                    <label>Monthly salary (₹, required)</label>
                                    <input
                                      className="input"
                                      type="number"
                                      inputMode="numeric"
                                      min={salMin != null ? salMin / 100 : undefined}
                                      max={salMax != null ? salMax / 100 : undefined}
                                      step={1}
                                      value={salary}
                                      onChange={(e) => { setSalary(e.target.value); clearErr(); }}
                                      placeholder={salMin != null && salMax != null ? `${salMin / 100} – ${salMax / 100}` : 'e.g. 15000'}
                                    />
                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4 }}>
                                      {salMin != null && salMax != null ? `Policy band: ${inr(salMin)} – ${inr(salMax)} per month.` : 'Loading the policy salary band…'}
                                    </div>
                                  </div>
                                </>
                              )}
                              <div className="form-group" style={{ marginBottom: 10 }}>
                                <label>Effective date override (optional)</label>
                                <input
                                  className="input"
                                  type="date"
                                  min={minOverride}
                                  value={effOverride}
                                  onChange={(e) => { setEffOverride(e.target.value); clearErr(); }}
                                />
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4 }}>
                                  Leave blank to keep {dOnly(detail.effective_date)}.
                                  {effOverride && effOverride.slice(8, 10) !== '01' && ' This date is not the 1st, so it becomes a mid-month exception.'}
                                </div>
                              </div>
                              <div className="form-group" style={{ marginBottom: 10 }}>
                                <label>Note (optional — shared with the gardener)</label>
                                <textarea
                                  className="input"
                                  rows={2}
                                  value={note}
                                  onChange={(e) => { setNote(e.target.value); clearErr(); }}
                                  style={{ resize: 'vertical', minHeight: 56 }}
                                />
                              </div>
                              {formError && errorBox(formError)}
                              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                                <button className="btn btn-ghost" disabled={approveMut.isPending} onClick={() => { setMode(null); setFormError(null); }}>Back</button>
                                <button className="btn btn-primary" disabled={approveMut.isPending} onClick={submitApprove}>
                                  {approveMut.isPending ? 'Approving…' : 'Approve switch'}
                                </button>
                              </div>
                            </div>
                          )}

                          {mode === 'reject' && (
                            <div>
                              <div className="form-group" style={{ marginBottom: 10 }}>
                                <label>Reason (required — shared with the gardener)</label>
                                <textarea
                                  className="input"
                                  rows={3}
                                  value={rejectReason}
                                  onChange={(e) => { setRejectReason(e.target.value); clearErr(); }}
                                  placeholder="Why is this switch not approved?"
                                  style={{ resize: 'vertical', minHeight: 70 }}
                                />
                              </div>
                              {formError && errorBox(formError)}
                              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                                <button className="btn btn-ghost" disabled={rejectMut.isPending} onClick={() => { setMode(null); setFormError(null); }}>Back</button>
                                <button className="btn btn-danger" disabled={rejectMut.isPending} onClick={submitReject}>
                                  {rejectMut.isPending ? 'Rejecting…' : 'Reject switch'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>You have view-only access — someone with manage access to Gardeners &amp; Supervisors must decide.</p>
                      )
                    )}
                  </div>

                  {/* Side column */}
                  <div>
                    <div style={{ marginBottom: 18 }}>
                      {sectionTitle('Gardener')}
                      {kv('Name', detail.gardener?.name || `#${detail.gardener_id}`)}
                      {detail.gardener?.phone && kv('Phone', detail.gardener.phone)}
                    </div>

                    {(detail.open_jobs_before != null || detail.open_jobs_after != null) && (
                      <div style={{ marginBottom: 18 }}>
                        {sectionTitle('Open accepted jobs')}
                        {kv(`Before ${dOnly(detail.effective_date)}`, (
                          <span style={{ color: Number(detail.open_jobs_before) > 0 ? 'var(--error)' : undefined }}>
                            {Number(detail.open_jobs_before) > 0 ? '⚠ ' : ''}{detail.open_jobs_before ?? 0}
                          </span>
                        ))}
                        {kv('On / after', detail.open_jobs_after ?? 0)}
                        <p style={{ fontSize: '0.72rem', color: 'var(--text-faint)', marginTop: 4 }}>
                          Jobs before the date must be done first; jobs after it may need reassigning once the model changes.
                        </p>
                      </div>
                    )}

                    <div>
                      {sectionTitle('History')}
                      {asList(detail.history).length === 0 ? (
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No history recorded.</p>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          {asList(detail.history).map((h: any, i: number, arr: any[]) => (
                            <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', alignSelf: 'stretch' }}>
                                <span style={{ width: 9, height: 9, borderRadius: '50%', background: h.action === 'rejected' || h.action === 'cancelled' ? 'var(--error)' : 'var(--forest)', marginTop: 5, flexShrink: 0 }} />
                                {i < arr.length - 1 && <span style={{ width: 2, flex: 1, minHeight: 18, background: 'var(--border)' }} />}
                              </div>
                              <div style={{ paddingBottom: 10, fontSize: '0.78rem' }}>
                                <div><strong>{titleCase(h.action)}</strong>{h.by ? <span style={{ color: 'var(--text-muted)' }}> · {h.by}</span> : null}</div>
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{dtT(h.at)}</div>
                                {h.note && <div style={{ marginTop: 2, whiteSpace: 'pre-wrap' }}>{h.note}</div>}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
