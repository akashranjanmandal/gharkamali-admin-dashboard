'use client';
// Rating appeals (Gardener Policy v1.1 §8.3): a gardener can appeal a single
// customer rating (upheld → excluded from their average) or a month's rating
// deduction (amount held; refunded if upheld). An uninvolved reviewer — not
// the gardener's supervisor — decides within the appeal window and must give a
// reason. Overdue appeals are escalated to admins daily and stay held.
// The Warnings tab lists active below-threshold warnings (first month below
// 4.0 = written warning valid 90 days; deductions only on a second month).
import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { usePerms } from '@/lib/perms';
import { useAdmin } from '@/store/admin';

type StatusTab = 'pending' | 'overdue' | 'upheld' | 'rejected' | 'all';
const STATUS_TABS: { value: StatusTab; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'upheld', label: 'Upheld' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All' },
];
const STATUS_BADGE: Record<string, { cls: string; label: string }> = {
  pending: { cls: 'badge-gold', label: 'Pending' },
  upheld: { cls: 'badge-green', label: 'Upheld' },
  rejected: { cls: 'badge-red', label: 'Rejected' },
};
const CATEGORY_LABEL: Record<string, string> = {
  abusive: 'Abusive', unrelated: 'Unrelated to service', incorrect: 'Incorrect', other: 'Other',
};
const BAND: Record<string, { cls: string; label: string }> = {
  mid: { cls: 'badge-gold', label: 'Coaching' },
  low: { cls: 'badge-red', label: 'Retraining' },
};
const MODEL_LABEL: Record<string, string> = { SALARIED: 'A · Salaried', COMMISSION: 'B · Commission', DAY_BASED: 'C · Day-based' };

// JSON columns can arrive as strings on MariaDB — accept both.
const asList = (v: any): any[] => {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string' && v.trim()) { try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch { return []; } }
  return [];
};
const inr = (paise: any) => '₹' + (Number(paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const avg = (v: any) => (v == null || v === '' || !Number.isFinite(Number(v)) ? '—' : Number(v).toFixed(2));
const dt = (v?: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const dOnly = (v?: string | null) => (v ? new Date(`${String(v).slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const dtT = (v?: string | null) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const titleCase = (s?: string) => (s || '').split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const stars = (n: any) => {
  const v = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
  return '★'.repeat(v) + '☆'.repeat(5 - v);
};
const ratingOf = (a: any) => a.rating_value ?? a.booking?.rating;
const disputed = (a: any) => (a.kind === 'deduction'
  ? `${inr(a.amount_paise)} deduction for ${a.statement?.period || '—'}`
  : `${ratingOf(a) ?? '?'}★ on ${a.booking?.booking_number || (a.booking_id ? `booking #${a.booking_id}` : '—')}`);
// Whole days between now and the due date (negative = overdue).
const daysLeft = (due?: string | null) => (due ? Math.ceil((new Date(due).getTime() - Date.now()) / 86_400_000) : null);

export default function RatingAppealsPage() {
  const qc = useQueryClient();
  const { canApprove } = usePerms();
  const { user } = useAdmin();
  // POST /admin/rating-appeals/:id/decide resolves to staff:approve.
  const canDecide = canApprove('staff');

  const [view, setView] = useState<'appeals' | 'warnings'>('appeals');
  const [tab, setTab] = useState<StatusTab>('pending');
  const [kind, setKind] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [decideError, setDecideError] = useState<string | null>(null);

  // Unfiltered (kind only) list drives the tab counts; the selected tab is
  // fetched with the server-side filters.
  const { data: allRaw } = useQuery({
    queryKey: ['rating-appeals', 'all', kind],
    queryFn: () => AdminAPI.ratingAppeals({ kind: kind || undefined }),
    enabled: view === 'appeals',
  });
  const { data: tabRaw, isLoading } = useQuery({
    queryKey: ['rating-appeals', tab, kind],
    queryFn: () => AdminAPI.ratingAppeals({
      kind: kind || undefined,
      status: tab === 'pending' || tab === 'upheld' || tab === 'rejected' ? tab : undefined,
      overdue: tab === 'overdue',
    }),
    enabled: view === 'appeals' && tab !== 'all',
  });
  const all: any[] = useMemo(() => (Array.isArray(allRaw) ? allRaw : []), [allRaw]);
  const rows: any[] = useMemo(() => (tab === 'all' ? all : (Array.isArray(tabRaw) ? tabRaw : [])), [tab, all, tabRaw]);
  const loading = tab === 'all' ? !allRaw : isLoading;

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: all.length, pending: 0, overdue: 0, upheld: 0, rejected: 0 };
    for (const a of all) {
      c[a.status] = (c[a.status] || 0) + 1;
      if (a.overdue) c.overdue += 1;
    }
    return c;
  }, [all]);

  const { data: warningsRaw, isLoading: loadingWarnings } = useQuery({
    queryKey: ['rating-warnings', 'active'],
    queryFn: () => AdminAPI.ratingWarnings(true),
    enabled: view === 'warnings',
  });
  const warnings: any[] = Array.isArray(warningsRaw) ? warningsRaw : [];

  // Detail for the open appeal (adds customer, gardener stats, warnings).
  const listRow = useMemo(() => [...rows, ...all].find((a) => a.id === openId) || null, [rows, all, openId]);
  const { data: detailRaw, isLoading: loadingDetail } = useQuery({
    queryKey: ['rating-appeal', openId],
    queryFn: () => AdminAPI.ratingAppeal(openId as number),
    enabled: openId != null,
  });
  const detail: any = detailRaw || listRow;

  const openAppeal = (id: number) => { setOpenId(id); setReason(''); setDecideError(null); };
  const closeAppeal = () => { if (!decideMut.isPending) { setOpenId(null); setReason(''); setDecideError(null); } };

  const decideMut = useMutation({
    mutationFn: ({ id, decision }: { id: number; decision: 'upheld' | 'rejected' }) =>
      AdminAPI.decideRatingAppeal(id, decision, reason.trim()),
    onSuccess: (_d: any, v) => {
      toast.success(v.decision === 'upheld' ? 'Appeal upheld' : 'Appeal rejected');
      setOpenId(null); setReason(''); setDecideError(null);
      qc.invalidateQueries({ queryKey: ['rating-appeals'] });
      qc.invalidateQueries({ queryKey: ['rating-appeal', v.id] });
      qc.invalidateQueries({ queryKey: ['rating-warnings'] });
    },
    onError: (e: any, v) => {
      // 403 = this reviewer is involved (e.g. the gardener's supervisor);
      // 409 = someone else already decided it. Show the server's message.
      setDecideError(e?.message || 'Could not record the decision');
      toast.error(e?.message || 'Could not record the decision');
      if (e?.status === 409) {
        qc.invalidateQueries({ queryKey: ['rating-appeals'] });
        qc.invalidateQueries({ queryKey: ['rating-appeal', v.id] });
      }
    },
  });

  const decide = (decision: 'upheld' | 'rejected') => {
    if (!detail) return;
    if (reason.trim().length < 5) { setDecideError('Give a reason for the decision (at least 5 characters).'); return; }
    const effect = decision === 'upheld'
      ? (detail.kind === 'deduction'
        ? `The held ${inr(detail.amount_paise)} is refunded to the gardener.`
        : 'The rating is excluded from the gardener\'s average.')
      : (detail.kind === 'deduction' ? 'The deduction stands.' : 'The rating stays in the gardener\'s average.');
    if (!window.confirm(`${decision === 'upheld' ? 'Uphold' : 'Reject'} appeal #${detail.id}? ${effect}`)) return;
    setDecideError(null);
    decideMut.mutate({ id: detail.id, decision });
  };

  const tabBtn = (t: { value: StatusTab; label: string }) => (
    <button
      key={t.value}
      className={`btn btn-sm ${tab === t.value ? 'btn-primary' : 'btn-ghost'}`}
      onClick={() => setTab(t.value)}
      style={t.value === 'overdue' && counts.overdue > 0 && tab !== 'overdue' ? { color: 'var(--error)' } : undefined}
    >
      {t.label} <span style={{ opacity: 0.7, marginLeft: 4 }}>{counts[t.value] ?? 0}</span>
    </button>
  );

  const sectionTitle = (s: string) => <h4 style={{ fontSize: '0.8rem', marginBottom: 8, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{s}</h4>;
  const kv = (k: string, v: React.ReactNode) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: '0.82rem', padding: '3px 0' }}>
      <span style={{ color: 'var(--text-muted)' }}>{k}</span><span style={{ fontWeight: 600, textAlign: 'right' }}>{v}</span>
    </div>
  );

  const isSupervisorOfGardener = !!(user?.id && detail?.gardener_stats?.supervisor_id && detail.gardener_stats.supervisor_id === user.id);

  return (
    <AdminLayout>
      <div style={{ marginBottom: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ maxWidth: 720 }}>
          <h1 className="page-title" style={{ marginBottom: 4 }}>Rating Appeals</h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Gardeners can appeal a single customer rating (if upheld it is excluded from their average) or a month&apos;s
            rating deduction (the amount is held and refunded if upheld). An uninvolved reviewer — not the
            gardener&apos;s supervisor — decides within 7 days and must give a reason. Overdue appeals are escalated to
            admins daily and stay held until decided.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className={`btn ${view === 'appeals' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setView('appeals')}>Appeals</button>
          <button className={`btn ${view === 'warnings' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setView('warnings')}>Warnings</button>
        </div>
      </div>

      {view === 'appeals' && (
        <>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
            {STATUS_TABS.map(tabBtn)}
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Type</span>
              {[{ v: '', l: 'All' }, { v: 'rating', l: 'Rating' }, { v: 'deduction', l: 'Deduction' }].map((k) => (
                <button key={k.v || 'any'} className={`btn btn-xs ${kind === k.v ? 'btn-primary' : 'btn-outline'}`} onClick={() => setKind(k.v)}>{k.l}</button>
              ))}
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'auto' }}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Gardener</th>
                  <th>Type</th>
                  <th>Disputed</th>
                  <th>Category</th>
                  <th>Filed</th>
                  <th>Due</th>
                  <th>Status</th>
                  <th>Reviewer</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array(4).fill(0).map((_, i) => (
                    <tr key={i}>{Array(8).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 18, width: '80%' }} /></td>)}</tr>
                  ))
                ) : rows.length === 0 ? (
                  <tr><td colSpan={8} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                    {tab === 'pending' ? 'No appeals waiting for a decision.' : tab === 'overdue' ? 'No overdue appeals.' : 'No appeals here.'}
                  </td></tr>
                ) : rows.map((a: any) => {
                  const badge = STATUS_BADGE[a.status] || { cls: 'badge-gray', label: titleCase(a.status) || '—' };
                  const left = daysLeft(a.due_at);
                  return (
                    <tr
                      key={a.id}
                      onClick={() => openAppeal(a.id)}
                      style={{ cursor: 'pointer', ...(a.overdue ? { background: 'rgba(220,38,38,0.05)', boxShadow: 'inset 4px 0 0 #dc2626' } : {}) }}
                    >
                      <td>
                        <div style={{ fontWeight: 600 }}>{a.gardener?.name || `Gardener #${a.gardener_id}`}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{a.gardener?.phone}</div>
                      </td>
                      <td><span className={`badge ${a.kind === 'deduction' ? 'badge-orange' : 'badge-blue'}`}>{a.kind === 'deduction' ? 'Deduction' : 'Rating'}</span></td>
                      <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{disputed(a)}</td>
                      <td>{a.category ? <span className="badge badge-outline">{CATEGORY_LABEL[a.category] || titleCase(a.category)}</span> : <span style={{ color: 'var(--text-faint)' }}>—</span>}</td>
                      <td style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>{dt(a.created_at)}</td>
                      <td style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                        {a.status === 'pending' ? (
                          <>
                            <div style={{ fontWeight: a.overdue ? 700 : 500, color: a.overdue ? 'var(--error)' : undefined }}>{dt(a.due_at)}</div>
                            {left != null && (
                              <div style={{ fontSize: '0.7rem', color: a.overdue ? 'var(--error)' : 'var(--text-muted)' }}>
                                {a.overdue ? `Overdue by ${Math.max(1, -left)}d${a.escalated_on ? ' · escalated' : ''}` : left <= 0 ? 'Due today' : `${left}d left`}
                              </div>
                            )}
                          </>
                        ) : <span style={{ color: 'var(--text-muted)' }}>{dt(a.due_at)}</span>}
                      </td>
                      <td>
                        <span className={`badge ${badge.cls}`}>{badge.label}</span>
                        {a.overdue && <span className="badge badge-red" style={{ marginLeft: 4 }}>Overdue</span>}
                      </td>
                      <td style={{ fontSize: '0.8rem' }}>
                        {a.reviewer_name || (a.reviewer_id ? `Admin #${a.reviewer_id}` : <span style={{ color: 'var(--text-faint)' }}>—</span>)}
                        {a.decided_at && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{dt(a.decided_at)}</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {all.length >= 500 && (
            <p style={{ fontSize: '0.75rem', color: 'var(--text-faint)', marginTop: 8 }}>
              Showing the first 500 appeals; tab counts cover those rows only.
            </p>
          )}
        </>
      )}

      {view === 'warnings' && (
        <>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
            Active written warnings. The first month below the warning threshold earns a warning valid for 90 days;
            rating deductions apply only if the next consecutive month is also below it.
          </p>
          <div className="card" style={{ padding: 0, overflow: 'auto' }}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Gardener</th>
                  <th>Period</th>
                  <th>Average</th>
                  <th>Band</th>
                  <th>Message</th>
                  <th>Valid until</th>
                  <th>Issued</th>
                </tr>
              </thead>
              <tbody>
                {loadingWarnings ? (
                  Array(3).fill(0).map((_, i) => (
                    <tr key={i}>{Array(7).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 18, width: '80%' }} /></td>)}</tr>
                  ))
                ) : warnings.length === 0 ? (
                  <tr><td colSpan={7} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>No active rating warnings.</td></tr>
                ) : warnings.map((w: any) => {
                  const band = BAND[w.band] || { cls: 'badge-gray', label: titleCase(w.band) || '—' };
                  return (
                    <tr key={w.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{w.gardener?.name || `Gardener #${w.gardener_id}`}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{w.gardener?.phone}</div>
                      </td>
                      <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{w.period}</td>
                      <td>
                        <span style={{ fontWeight: 700 }}>{avg(w.rating_avg)}</span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginLeft: 4 }}>({w.rating_count ?? 0} ratings)</span>
                      </td>
                      <td><span className={`badge ${band.cls}`}>{band.label}</span></td>
                      <td style={{ maxWidth: 320, fontSize: '0.78rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={w.message || ''}>
                        {w.message || '—'}
                      </td>
                      <td style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>{dOnly(w.valid_until)}</td>
                      <td style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>{dt(w.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Appeal detail */}
      {openId != null && (
        <div className="modal-overlay" onClick={closeAppeal}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 880 }}>
            <div className="modal-header">
              <h3>
                Appeal #{openId}{detail?.gardener?.name ? ` — ${detail.gardener.name}` : ''}
                {detail && (
                  <span className={`badge ${(STATUS_BADGE[detail.status] || { cls: 'badge-gray' }).cls}`} style={{ marginLeft: 10, verticalAlign: 'middle' }}>
                    {(STATUS_BADGE[detail.status] || { label: titleCase(detail.status) }).label}
                  </span>
                )}
                {detail?.overdue && <span className="badge badge-red" style={{ marginLeft: 6, verticalAlign: 'middle' }}>Overdue</span>}
              </h3>
              <button className="modal-close" onClick={closeAppeal}>✕</button>
            </div>
            <div className="modal-body">
              {!detail ? (
                loadingDetail ? <div className="skeleton" style={{ height: 220 }} /> : <p style={{ color: 'var(--text-muted)' }}>Appeal not found.</p>
              ) : (
                <div className="order-modal-grid">
                  {/* Main column */}
                  <div>
                    {detail.kind === 'deduction' ? (
                      <div style={{ marginBottom: 18 }}>
                        {sectionTitle(`Disputed deduction — ${detail.statement?.period || '—'}`)}
                        <div className="card" style={{ padding: '10px 14px' }}>
                          {kv('Amount held', <span style={{ color: 'var(--error)' }}>{inr(detail.amount_paise)}</span>)}
                          {detail.statement ? (
                            <>
                              {kv('Gross earnings', inr(detail.statement.gross_paise))}
                              {kv('Deductions', inr(detail.statement.deduction_paise))}
                              {kv('Net payout', inr(detail.statement.net_paise))}
                              {kv('Month rating', `${avg(detail.statement.rating_avg)} (${detail.statement.rating_count ?? 0} ratings)`)}
                              {kv('Statement status', titleCase(detail.statement.status) || '—')}
                            </>
                          ) : <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Statement #{detail.statement_id ?? '—'} not found.</p>}
                        </div>
                      </div>
                    ) : (
                      <div style={{ marginBottom: 18 }}>
                        {sectionTitle('Disputed rating')}
                        <div className="card" style={{ padding: '12px 14px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
                            <span style={{ fontSize: '1.25rem', color: '#d4a017', letterSpacing: 2 }} title={`${ratingOf(detail) ?? '?'} of 5`}>{stars(ratingOf(detail))}</span>
                            <span style={{ fontWeight: 700 }}>{ratingOf(detail) ?? '?'}/5</span>
                            {detail.booking?.rating_excluded && <span className="badge badge-forest">Excluded from average</span>}
                          </div>
                          {detail.booking ? (
                            <>
                              {kv('Booking', <span style={{ fontFamily: 'monospace' }}>{detail.booking.booking_number}</span>)}
                              {kv('Visit date', dOnly(detail.booking.scheduled_date))}
                              {kv('Rated', dtT(detail.booking.rated_at))}
                              {kv('Customer', detail.booking.customer
                                ? <>{detail.booking.customer.name || `#${detail.booking.customer.id}`}<span style={{ color: 'var(--text-muted)', fontWeight: 400, marginLeft: 6 }}>{detail.booking.customer.phone}</span></>
                                : (detail.booking.customer_id ? `#${detail.booking.customer_id}` : '—'))}
                              <div style={{ marginTop: 8 }}>
                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: 4 }}>Review</div>
                                <p style={{ fontSize: '0.85rem', whiteSpace: 'pre-wrap', fontStyle: detail.booking.review ? 'normal' : 'italic', color: detail.booking.review ? undefined : 'var(--text-faint)' }}>
                                  {detail.booking.review || 'No written review.'}
                                </p>
                              </div>
                              {asList(detail.booking.rating_tags).length > 0 && (
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                                  {asList(detail.booking.rating_tags).map((t: any, i: number) => (
                                    <span key={i} className="badge badge-gray">{typeof t === 'string' ? t : (t?.label || t?.name || JSON.stringify(t))}</span>
                                  ))}
                                </div>
                              )}
                            </>
                          ) : <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Booking #{detail.booking_id ?? '—'} not found.</p>}
                        </div>
                      </div>
                    )}

                    <div style={{ marginBottom: 18 }}>
                      {sectionTitle("Gardener's appeal")}
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' }}>
                        {detail.category && <span className="badge badge-outline">{CATEGORY_LABEL[detail.category] || titleCase(detail.category)}</span>}
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Filed {dtT(detail.created_at)} · due {dtT(detail.due_at)}</span>
                      </div>
                      <p style={{ fontSize: '0.85rem', whiteSpace: 'pre-wrap', background: 'var(--bg)', borderRadius: 10, padding: '10px 12px' }}>{detail.reason || '—'}</p>
                    </div>

                    {detail.status !== 'pending' && (
                      <div style={{ marginBottom: 6 }}>
                        {sectionTitle('Decision')}
                        <div className="card" style={{ padding: '10px 14px' }}>
                          {kv('Outcome', <span className={`badge ${(STATUS_BADGE[detail.status] || { cls: 'badge-gray' }).cls}`}>{(STATUS_BADGE[detail.status] || { label: titleCase(detail.status) }).label}</span>)}
                          {kv('Reviewer', detail.reviewer_name || (detail.reviewer_id ? `Admin #${detail.reviewer_id}` : '—'))}
                          {kv('Decided', dtT(detail.decided_at))}
                          <p style={{ fontSize: '0.82rem', whiteSpace: 'pre-wrap', marginTop: 6 }}>{detail.decision_reason || '—'}</p>
                        </div>
                      </div>
                    )}

                    {detail.status === 'pending' && (
                      canDecide ? (
                        <div>
                          {sectionTitle('Decide')}
                          {isSupervisorOfGardener && (
                            <div style={{ fontSize: '0.8rem', color: '#92400e', background: 'rgba(217,119,6,0.08)', borderRadius: 10, padding: '8px 12px', marginBottom: 10 }}>
                              You supervise this gardener, so policy 8.3 needs another (uninvolved) reviewer to decide.
                            </div>
                          )}
                          <div className="form-group" style={{ marginBottom: 10 }}>
                            <label>Reason (required — shared with the gardener)</label>
                            <textarea
                              className="input"
                              rows={3}
                              value={reason}
                              onChange={(e) => { setReason(e.target.value); if (decideError) setDecideError(null); }}
                              placeholder="Why is this appeal upheld or rejected?"
                              style={{ resize: 'vertical', minHeight: 70 }}
                            />
                          </div>
                          {decideError && (
                            <div style={{ fontSize: '0.8rem', color: '#7f1d1d', background: 'rgba(220,38,38,0.07)', borderRadius: 10, padding: '8px 12px', marginBottom: 10 }}>
                              {decideError}
                            </div>
                          )}
                          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                            <button className="btn btn-danger" disabled={decideMut.isPending} onClick={() => decide('rejected')}>
                              {decideMut.isPending && decideMut.variables?.decision === 'rejected' ? 'Rejecting…' : 'Reject appeal'}
                            </button>
                            <button className="btn btn-primary" disabled={decideMut.isPending} onClick={() => decide('upheld')}>
                              {decideMut.isPending && decideMut.variables?.decision === 'upheld' ? 'Upholding…' : 'Uphold appeal'}
                            </button>
                          </div>
                          <p style={{ fontSize: '0.72rem', color: 'var(--text-faint)', marginTop: 8 }}>
                            {detail.kind === 'deduction'
                              ? `Uphold refunds the held ${inr(detail.amount_paise)}; reject keeps the deduction.`
                              : 'Uphold excludes this rating from the gardener\'s average; reject keeps it.'}
                          </p>
                        </div>
                      ) : (
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>You have view-only access — a reviewer with manage access to Gardeners &amp; Supervisors must decide.</p>
                      )
                    )}
                  </div>

                  {/* Side column */}
                  <div>
                    <div style={{ marginBottom: 18 }}>
                      {sectionTitle('Gardener')}
                      {kv('Name', detail.gardener?.name || `#${detail.gardener_id}`)}
                      {detail.gardener?.phone && kv('Phone', detail.gardener.phone)}
                      {detail.gardener_stats ? (
                        <>
                          {kv('Window average', `${avg(detail.gardener_stats.window_avg)} (${detail.gardener_stats.window_count ?? 0})`)}
                          {kv('Profile rating', avg(detail.gardener_stats.profile_rating))}
                          {kv('Model', MODEL_LABEL[detail.gardener_stats.engagement_model] || detail.gardener_stats.engagement_model || '—')}
                        </>
                      ) : loadingDetail ? <div className="skeleton" style={{ height: 50, marginTop: 6 }} /> : null}
                    </div>

                    <div style={{ marginBottom: 18 }}>
                      {sectionTitle('Warning history')}
                      {loadingDetail && !detailRaw ? <div className="skeleton" style={{ height: 40 }} /> : asList(detail.warnings).length === 0 ? (
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No warnings.</p>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {asList(detail.warnings).map((w: any, i: number) => {
                            const band = BAND[w.band] || { cls: 'badge-gray', label: titleCase(w.band) || '—' };
                            const active = w.valid_until && String(w.valid_until).slice(0, 10) >= new Date().toLocaleDateString('en-CA');
                            return (
                              <div key={w.id ?? i} style={{ fontSize: '0.78rem', borderLeft: `3px solid ${w.band === 'low' ? '#dc2626' : '#d4a017'}`, paddingLeft: 8 }} title={w.message || ''}>
                                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                                  <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{w.period}</span>
                                  <span className={`badge ${band.cls}`}>{band.label}</span>
                                  {active && <span className="badge badge-outline">Active</span>}
                                </div>
                                <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>
                                  Avg {avg(w.rating_avg)} ({w.rating_count ?? 0}) · valid until {dOnly(w.valid_until)}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div>
                      {sectionTitle('History')}
                      {asList(detail.history).length === 0 ? (
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No history recorded.</p>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          {asList(detail.history).map((h: any, i: number, arr: any[]) => (
                            <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', alignSelf: 'stretch' }}>
                                <span style={{ width: 9, height: 9, borderRadius: '50%', background: h.action === 'rejected' ? 'var(--error)' : 'var(--forest)', marginTop: 5, flexShrink: 0 }} />
                                {i < arr.length - 1 && <span style={{ width: 2, flex: 1, minHeight: 18, background: 'var(--border)' }} />}
                              </div>
                              <div style={{ paddingBottom: 10, fontSize: '0.78rem' }}>
                                <div><strong>{titleCase(h.action)}</strong>{h.by ? <span style={{ color: 'var(--text-muted)' }}> · {h.by}</span> : null}</div>
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{dtT(h.at)}</div>
                                {h.note && <div style={{ marginTop: 2, whiteSpace: 'pre-wrap' }}>{h.note}</div>}
                              </div>
                            </div>
                          ))}
                          {detail.escalated_on && (
                            <div style={{ fontSize: '0.72rem', color: 'var(--error)', marginTop: 2 }}>Escalated to admins (overdue) on {dOnly(detail.escalated_on)}</div>
                          )}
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
