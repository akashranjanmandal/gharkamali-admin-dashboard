'use client';
// Tip Management — online-only, gateway-verified tips.
//   • Tips: filtered list, detail drawer (gateway reconciliation, verification,
//     statement / payout, refund record, audit trail) and refunds.
//   • Reports: the server report under the same filters, plus the four CSV
//     exports (register, reconciliation, gardener-wise, payouts).
//   • Legacy batches: ad-hoc tip payouts created before tips moved onto the
//     monthly gardener statement (D9). New batches are refused server-side, so
//     this tab only finishes or reads existing ones.
//   • Settings: customer tip presets, limits and pending-attempt expiry.
// Every figure comes from the server; this page only formats paise.
import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { usePerms } from '@/lib/perms';

const inr = (paise: any) => `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
const fmtDT = (v?: string | null) => {
  if (!v) return '—';
  const d = new Date(String(v).replace(' ', 'T'));
  return isNaN(d.getTime()) ? String(v) : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
};
const TIP_STATUS_BADGE: Record<string, string> = { successful: 'badge-green', pending: 'badge-yellow', failed: 'badge-red', cancelled: 'badge-gray', refunded: 'badge-red' };
const PAYOUT_BADGE: Record<string, string> = { draft: 'badge-gray', approved: 'badge-blue', processing: 'badge-yellow', paid: 'badge-green', failed: 'badge-red', cancelled: 'badge-gray', pending: 'badge-yellow', in_payout: 'badge-blue' };
const EXPORTS = [
  { type: 'register', label: 'Tip register' },
  { type: 'reconciliation', label: 'Payment reconciliation' },
  { type: 'gardeners', label: 'Gardener-wise report' },
  { type: 'payouts', label: 'Payout register' },
];

type Filters = {
  from_date: string; to_date: string; date_field: string; status: string; payout_status: string;
  gardener_id: string; geofence_id: string; needs_review: string; booking_number: string; reference: string; search: string;
};
const EMPTY: Filters = { from_date: '', to_date: '', date_field: 'created', status: '', payout_status: '', gardener_id: '', geofence_id: '', needs_review: '', booking_number: '', reference: '', search: '' };

export default function TipsPage() {
  const qc = useQueryClient();
  const perms = usePerms();
  const canRefund = perms.canEdit('payouts');           // POST /admin/tips/:id/refund
  const canConfig = perms.canEdit('payouts');           // PUT /admin/tips/config
  const canReport = perms.canExport('analytics');       // /admin/reports/tips(+/export)
  const canBatchApprove = perms.canApprove('payroll');  // legacy batches (/admin/payouts)
  const canBatchEdit = perms.canEdit('payroll');

  const [tab, setTab] = useState<'tips' | 'report' | 'payouts' | 'settings'>('tips');
  const [f, setF] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(1);
  const [reportPage, setReportPage] = useState(1);
  const set = (k: keyof Filters, v: string) => { setF((p) => ({ ...p, [k]: v })); setPage(1); setReportPage(1); };
  const [detailId, setDetailId] = useState<number | null>(null);
  const [payModal, setPayModal] = useState<any>(null);
  const [payRef, setPayRef] = useState('');
  const [payMethod, setPayMethod] = useState('bank_transfer');

  // Query params shared by list, summary, report and exports (so they reconcile).
  const params = useMemo(() => {
    const p: Record<string, any> = {};
    for (const [k, v] of Object.entries(f)) if (v) p[k] = v;
    if (!f.from_date && !f.to_date) delete p.date_field;
    return p;
  }, [f]);

  const { data: summary } = useQuery({ queryKey: ['tip-summary', params], queryFn: () => AdminAPI.tipSummary(params) });
  const s: any = summary || {};

  const { data: gardenersData } = useQuery({ queryKey: ['admin-gardeners-active'], queryFn: () => AdminAPI.gardeners({ status: 'active', limit: 100 }) });
  const gardeners: any[] = (gardenersData as any)?.items || (gardenersData as any)?.gardeners || (Array.isArray(gardenersData) ? gardenersData : []);
  const { data: zonesData } = useQuery({ queryKey: ['admin-geofences'], queryFn: AdminAPI.geofences });
  const zones: any[] = Array.isArray(zonesData) ? zonesData : (zonesData as any)?.geofences || [];

  const { data: tipsData, isLoading } = useQuery({
    queryKey: ['admin-tips', params, page],
    queryFn: () => AdminAPI.tips({ ...params, page, limit: 20 }),
    enabled: tab === 'tips',
  });
  const tips: any[] = (tipsData as any)?.items || [];
  const pages = (tipsData as any)?.pages ?? 1;

  const { data: reportData, isLoading: reportLoading } = useQuery({
    queryKey: ['admin-tip-report', params, reportPage],
    queryFn: () => AdminAPI.tipReport({ ...params, page: reportPage, limit: 50 }),
    enabled: tab === 'report' && canReport,
  });
  const reportRows: any[] = (reportData as any)?.items || [];
  const reportPages = (reportData as any)?.pages ?? 1;

  const { data: payoutsData } = useQuery({ queryKey: ['admin-tip-payouts'], queryFn: () => AdminAPI.tipPayouts(), enabled: tab === 'payouts' });
  const payouts: any[] = Array.isArray(payoutsData) ? payoutsData : (payoutsData as any)?.items || [];

  const refresh = () => {
    for (const k of ['admin-tips', 'admin-tip-payouts', 'tip-summary', 'admin-tip-report', 'admin-tip-detail']) qc.invalidateQueries({ queryKey: [k] });
  };

  const approveMut = useMutation({ mutationFn: (id: number) => AdminAPI.approveTipPayout(id), onSuccess: () => { toast.success('Payout approved'); refresh(); }, onError: (e: any) => toast.error(e.message) });
  const cancelMut = useMutation({ mutationFn: (id: number) => AdminAPI.cancelTipPayout(id), onSuccess: () => { toast.success('Payout cancelled'); refresh(); }, onError: (e: any) => toast.error(e.message) });
  const paidMut = useMutation({
    mutationFn: () => AdminAPI.confirmTipPayoutPaid(payModal.id, { payout_reference: payRef, payment_method: payMethod }),
    onSuccess: () => { toast.success('Payout marked paid'); setPayModal(null); setPayRef(''); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });

  const download = async (type: string) => {
    try { await AdminAPI.downloadTipExport(type, params); toast.success('Export downloaded'); }
    catch (e: any) { toast.error(e.message || 'Export failed'); }
  };

  // Settings
  const { data: cfgData } = useQuery({ queryKey: ['tip-config'], queryFn: AdminAPI.tipConfig, enabled: tab === 'settings' });
  const [cfgEdit, setCfgEdit] = useState<any>(null);
  const cfg = cfgEdit ?? (cfgData as any) ?? { suggested: [], min: 10, max: 5000, pending_expiry_minutes: 30 };
  const saveCfgMut = useMutation({
    mutationFn: () => AdminAPI.saveTipConfig({
      suggested: String(cfg.suggested).split(',').map((n: string) => parseInt(n.trim())).filter(Boolean),
      min: Number(cfg.min), max: Number(cfg.max),
      pending_expiry_minutes: cfg.pending_expiry_minutes === '' || cfg.pending_expiry_minutes == null ? undefined : Number(cfg.pending_expiry_minutes),
    }),
    onSuccess: () => { toast.success('Tip settings saved'); setCfgEdit(null); qc.invalidateQueries({ queryKey: ['tip-config'] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const KPI = ({ label, value, sub, color }: any) => (
    <div className="card" style={{ padding: '14px 18px', flex: '1 1 170px' }}>
      <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{label}</div>
      <div style={{ fontSize: '1.2rem', fontWeight: 900, color: color || 'var(--forest)', marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 2 }}>{sub}</div>}
    </div>
  );

  const payoutCell = (t: any) => {
    if (t.statement_period) {
      return (
        <span className={`badge badge-sm ${t.statement_status === 'paid' ? 'badge-green' : 'badge-blue'}`} title={`Statement #${t.statement_id}`}>
          Statement {t.statement_period} · {t.statement_status || 'draft'}
        </span>
      );
    }
    if (t.payout) return <span className={`badge badge-sm ${PAYOUT_BADGE[t.payout.status] || 'badge-gray'}`}>Batch #{t.payout.id} {t.payout.status}</span>;
    return t.status === 'successful' ? <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>next statement</span> : null;
  };

  const filterBar = (
    <div className="card" style={{ padding: 14, marginBottom: 14 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div><div style={lbl}>From (IST)</div><input type="date" className="input" value={f.from_date} onChange={(e) => set('from_date', e.target.value)} style={{ width: 150 }} /></div>
        <div><div style={lbl}>To (IST)</div><input type="date" className="input" value={f.to_date} onChange={(e) => set('to_date', e.target.value)} style={{ width: 150 }} /></div>
        <div><div style={lbl}>Date of</div>
          <select className="input" value={f.date_field} onChange={(e) => set('date_field', e.target.value)} style={{ width: 120 }}>
            <option value="created">Created</option><option value="verified">Verified</option>
          </select>
        </div>
        <div><div style={lbl}>Status</div>
          <select className="input" value={f.status} onChange={(e) => set('status', e.target.value)} style={{ width: 140 }}>
            <option value="">All</option>
            {['successful', 'pending', 'failed', 'cancelled', 'refunded'].map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </div>
        <div><div style={lbl}>Payout</div>
          <select className="input" value={f.payout_status} onChange={(e) => set('payout_status', e.target.value)} style={{ width: 140 }}>
            <option value="">All</option><option value="pending">Not yet paid</option><option value="in_payout">In payout</option><option value="paid">Paid</option>
          </select>
        </div>
        <div><div style={lbl}>Gardener</div>
          <select className="input" value={f.gardener_id} onChange={(e) => set('gardener_id', e.target.value)} style={{ width: 180 }}>
            <option value="">All</option>
            {gardeners.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </div>
        <div><div style={lbl}>Zone</div>
          <select className="input" value={f.geofence_id} onChange={(e) => set('geofence_id', e.target.value)} style={{ width: 170 }}>
            <option value="">All</option>
            {zones.map((z) => <option key={z.id} value={z.id}>{z.name}{z.city ? ` (${z.city})` : ''}</option>)}
          </select>
        </div>
        <div><div style={lbl}>Visit #</div><input className="input" value={f.booking_number} onChange={(e) => set('booking_number', e.target.value)} placeholder="Booking number" style={{ width: 140 }} /></div>
        <div><div style={lbl}>Gateway ref</div><input className="input" value={f.reference} onChange={(e) => set('reference', e.target.value)} placeholder="order / payment id" style={{ width: 160 }} /></div>
        <div><div style={lbl}>Customer</div><input className="input" value={f.search} onChange={(e) => set('search', e.target.value)} placeholder="Name / phone" style={{ width: 150 }} /></div>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: '0.8rem', fontWeight: 600, paddingBottom: 8 }}>
          <input type="checkbox" checked={f.needs_review === '1'} onChange={(e) => set('needs_review', e.target.checked ? '1' : '')} /> Needs review
        </label>
        <button className="btn btn-sm btn-ghost" onClick={() => { setF(EMPTY); setPage(1); setReportPage(1); }}>Clear</button>
      </div>
    </div>
  );

  const tabs: [typeof tab, string][] = [['tips', 'Tips']];
  if (canReport) tabs.push(['report', 'Reports & exports']);
  tabs.push(['payouts', 'Legacy payout batches'], ['settings', 'Settings']);

  return (
    <AdminLayout>
      <div style={{ marginBottom: 18 }}>
        <h1 className="page-title">Tip Management</h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: 4 }}>
          Online tips only, verified with the payment gateway. Tips are paid to gardeners on their monthly statement.
          A refund is possible only before the tip is paid out.
        </p>
      </div>

      {/* Summary under the current filters — cards, rows and exports reconcile */}
      <div className="stack-sm" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
        <KPI label="Successful" value={inr(s.successful_paise)} sub={`${s.successful_count ?? 0} tips · gross verified ${inr(s.gross_verified_paise)}`} />
        <KPI label="Not yet paid out" value={inr(s.pending_payout_paise ?? s.unallocated_paise)} sub="Goes on the next statement" color="#2563eb" />
        <KPI label="In payout" value={inr(s.in_payout_paise ?? s.in_flight_paise)} color="#9333ea" />
        <KPI label="Paid to gardeners" value={inr(s.paid_out_paise)} color="#16a34a" />
        <KPI label="Refunded" value={inr(s.refunded_paise)} sub={`${s.refunded_count ?? 0} tips`} color="#dc2626" />
        <KPI label="Needs review" value={s.needs_review_count ?? 0} sub={`${inr(s.needs_review_paise)} held · ${s.mismatch_count ?? 0} mismatches`} color="#d97706" />
        <KPI label="Failed / cancelled / expired" value={`${s.failed_count ?? 0} / ${s.cancelled_count ?? 0} / ${s.expired_count ?? 0}`} sub={`${s.pending_attempts ?? 0} pending attempts`} color="var(--text-muted)" />
        <KPI label="Gateway fee + tax" value={inr(Number(s.gateway_fee_paise || 0) + Number(s.gateway_tax_paise || 0))} sub="Borne by GharKaMali" color="var(--text-muted)" />
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        {tabs.map(([t, l]) => (
          <button key={t} className={`btn btn-sm ${tab === t ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab(t)}>{l}</button>
        ))}
      </div>

      {(tab === 'tips' || tab === 'report') && filterBar}

      {tab === 'tips' && (
        <div className="card">
          <div className="table-wrap">
            <table className="admin-table">
              <thead><tr><th>Tip</th><th>Customer</th><th>Gardener</th><th>Visit</th><th>Amount</th><th>Status</th><th>Paid via</th><th>Gateway ref</th><th></th></tr></thead>
              <tbody>
                {isLoading ? <tr><td colSpan={9}><div className="skeleton skel-text" style={{ width: '100%' }} /></td></tr> :
                  !tips.length ? <tr><td colSpan={9} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>No tips match these filters</td></tr> :
                  tips.map((t: any) => (
                    <tr key={t.id} style={{ cursor: 'pointer' }} onClick={() => setDetailId(t.id)}>
                      <td>
                        <div style={{ fontWeight: 700, fontFamily: 'monospace', fontSize: '0.8rem' }}>#{t.id}</div>
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{fmtDT(t.verified_at ?? t.created_at ?? t.createdAt)}</div>
                      </td>
                      <td><div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{t.customer?.name}</div><div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{t.customer?.phone}</div></td>
                      <td style={{ fontWeight: 600, fontSize: '0.85rem' }}>{t.gardener?.name}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>{t.booking?.booking_number || '—'}</td>
                      <td style={{ fontWeight: 800 }}>{inr(t.amount_paise)}</td>
                      <td>
                        <span className={`badge badge-sm ${TIP_STATUS_BADGE[t.status] || 'badge-gray'}`}>{t.status}</span>
                        {t.needs_review ? <span className="badge badge-sm badge-yellow" style={{ marginLeft: 4 }} title={t.review_reason || ''}>review</span> : null}
                      </td>
                      <td>{payoutCell(t)}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: '0.68rem', color: 'var(--text-muted)' }}>{t.gateway_payment_id || t.gateway_order_id || '—'}</td>
                      <td><button className="btn btn-xs btn-ghost" onClick={(e) => { e.stopPropagation(); setDetailId(t.id); }}>Details</button></td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && <Pager page={page} pages={pages} setPage={setPage} />}
        </div>
      )}

      {tab === 'report' && canReport && (
        <>
          <div className="card" style={{ padding: 14, marginBottom: 14, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>CSV exports (current filters, audited):</span>
            {EXPORTS.map((x) => <button key={x.type} className="btn btn-sm btn-outline" onClick={() => download(x.type)}>⬇ {x.label}</button>)}
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>The settlement reference column stays blank until Razorpay settlement reconciliation is connected.</span>
          </div>
          <div className="card">
            <div className="table-wrap">
              <table className="admin-table">
                <thead><tr><th>Tip</th><th>Created / verified (IST)</th><th>Customer</th><th>Gardener</th><th>Visit</th><th>Zone</th><th>Amount</th><th>Captured</th><th>Fee + tax</th><th>Status</th><th>Payout</th><th>Refund</th><th>Flags</th></tr></thead>
                <tbody>
                  {reportLoading ? <tr><td colSpan={13}><div className="skeleton skel-text" style={{ width: '100%' }} /></td></tr> :
                    !reportRows.length ? <tr><td colSpan={13} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>No rows</td></tr> :
                    reportRows.map((r: any) => (
                      <tr key={r.tip_id} style={{ cursor: 'pointer' }} onClick={() => setDetailId(r.tip_id)}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>#{r.tip_id}</td>
                        <td style={{ fontSize: '0.72rem', whiteSpace: 'nowrap' }}>{r.created_at_ist || '—'}<br /><span style={{ color: 'var(--text-muted)' }}>{r.verified_at_ist || '—'}</span></td>
                        <td style={{ fontSize: '0.8rem' }}>{r.customer?.name}<div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{r.customer?.phone}</div></td>
                        <td style={{ fontSize: '0.8rem' }}>{r.gardener?.name}</td>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.72rem' }}>{r.visit?.booking_number || '—'}</td>
                        <td style={{ fontSize: '0.75rem' }}>{r.zone?.name || '—'}</td>
                        <td style={{ fontWeight: 700 }}>{inr(r.amount_paise)}</td>
                        <td>{r.captured_amount_paise != null ? inr(r.captured_amount_paise) : '—'}</td>
                        <td>{inr(Number(r.gateway_fee_paise || 0) + Number(r.gateway_tax_paise || 0))}</td>
                        <td><span className={`badge badge-sm ${TIP_STATUS_BADGE[r.status] || 'badge-gray'}`}>{r.status}</span></td>
                        <td style={{ fontSize: '0.72rem' }}>
                          <span className={`badge badge-sm ${PAYOUT_BADGE[r.payout_status] || 'badge-gray'}`}>{r.payout_status}</span>
                          {r.statement_period && <div style={{ color: 'var(--text-muted)' }}>Stmt {r.statement_period}</div>}
                        </td>
                        <td style={{ fontSize: '0.72rem' }}>{r.refund_status ? `${r.refund_status}${r.refund_amount_paise ? ` · ${inr(r.refund_amount_paise)}` : ''}` : '—'}</td>
                        <td style={{ fontSize: '0.7rem', color: '#b45309' }}>{[r.needs_review && 'review', r.mismatch?.flag && 'amount mismatch'].filter(Boolean).join(', ') || '—'}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {reportPages > 1 && <Pager page={reportPage} pages={reportPages} setPage={setReportPage} />}
          </div>
        </>
      )}

      {tab === 'payouts' && (
        <>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 10 }}>
            Batches created before tips moved onto the monthly statement. New tips are paid with the statement, so no new batches can be created here.
            The person who created a batch cannot approve it.
          </p>
          <div className="card">
            <div className="table-wrap">
              <table className="admin-table">
                <thead><tr><th>Batch</th><th>Gardener</th><th>Amount</th><th>Tips</th><th>Status</th><th>Reference</th><th>Actions</th></tr></thead>
                <tbody>
                  {!payouts.length ? <tr><td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>No legacy batches</td></tr> :
                    payouts.map((p: any) => (
                      <tr key={p.id}>
                        <td><div style={{ fontWeight: 700, fontFamily: 'monospace' }}>#{p.id}</div><div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{fmtDT(p.created_at)}</div></td>
                        <td style={{ fontWeight: 600 }}>{p.gardener?.name}</td>
                        <td style={{ fontWeight: 800 }}>{inr(p.amount_paise)}</td>
                        <td>{p.allocations?.length ?? 0}</td>
                        <td><span className={`badge badge-sm ${PAYOUT_BADGE[p.status] || 'badge-gray'}`}>{p.status}</span></td>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.72rem' }}>{p.payout_reference || '—'}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            {p.status === 'draft' && canBatchApprove && <button className="btn btn-xs btn-primary" onClick={() => approveMut.mutate(p.id)}>Approve</button>}
                            {['approved', 'processing'].includes(p.status) && canBatchApprove && <button className="btn btn-xs btn-primary" onClick={() => { setPayModal(p); setPayRef(''); }}>Mark paid</button>}
                            {['draft', 'approved'].includes(p.status) && canBatchEdit && <button className="btn btn-xs btn-outline" onClick={() => window.confirm('Cancel this batch? Its tips go on the next monthly statement.') && cancelMut.mutate(p.id)}>Cancel</button>}
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'settings' && (
        <div className="card" style={{ maxWidth: 560, padding: 20 }}>
          <h3 style={{ marginBottom: 12 }}>Customer tip options</h3>
          <div className="form-group" style={{ marginBottom: 12 }}>
            <label>Suggested amounts (₹, comma-separated)</label>
            <input className="input" disabled={!canConfig} value={Array.isArray(cfg.suggested) ? cfg.suggested.join(', ') : cfg.suggested}
              onChange={(e) => setCfgEdit({ ...cfg, suggested: e.target.value })} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 14 }}>
            <div className="form-group" style={{ margin: 0 }}><label>Minimum (₹)</label><input className="input" type="number" disabled={!canConfig} value={cfg.min} onChange={(e) => setCfgEdit({ ...cfg, min: e.target.value })} /></div>
            <div className="form-group" style={{ margin: 0 }}><label>Maximum (₹)</label><input className="input" type="number" disabled={!canConfig} value={cfg.max} onChange={(e) => setCfgEdit({ ...cfg, max: e.target.value })} /></div>
            <div className="form-group" style={{ margin: 0 }}><label>Abandon after (min)</label><input className="input" type="number" min={5} max={1440} disabled={!canConfig} value={cfg.pending_expiry_minutes ?? ''} onChange={(e) => setCfgEdit({ ...cfg, pending_expiry_minutes: e.target.value })} /></div>
          </div>
          <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: 12 }}>
            An unpaid checkout older than this is checked with Razorpay and then closed as expired (5–1440 minutes).
          </p>
          {canConfig && (
            <button className="btn btn-primary" disabled={!cfgEdit || saveCfgMut.isPending} onClick={() => saveCfgMut.mutate()}>
              {saveCfgMut.isPending ? 'Saving…' : 'Save settings'}
            </button>
          )}
        </div>
      )}

      {detailId && <TipDetail id={detailId} canRefund={canRefund} onClose={() => setDetailId(null)} onChanged={refresh} />}

      {payModal && (
        <div className="modal-overlay" onClick={() => setPayModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h3>Mark batch #{payModal.id} paid — {inr(payModal.amount_paise)}</h3>
              <button className="modal-close" onClick={() => setPayModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <div className="form-group" style={{ marginBottom: 12 }}>
                <label>Bank / UPI reference *</label>
                <input className="input" value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="UTR / UPI txn id" style={{ fontFamily: 'monospace' }} />
              </div>
              <div className="form-group">
                <label>Method</label>
                <select className="input" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="upi">UPI</option>
                </select>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setPayModal(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={!payRef.trim() || paidMut.isPending} onClick={() => paidMut.mutate()}>
                {paidMut.isPending ? 'Saving…' : 'Confirm paid'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

const lbl: React.CSSProperties = { fontSize: '0.62rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 3 };

function Pager({ page, pages, setPage }: { page: number; pages: number; setPage: (fn: (p: number) => number) => void }) {
  return (
    <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border)', display: 'flex', gap: 8, justifyContent: 'center', alignItems: 'center' }}>
      <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="btn btn-sm btn-ghost">← Prev</button>
      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Page {page}/{pages}</span>
      <button onClick={() => setPage((p) => Math.min(pages, p + 1))} disabled={page === pages} className="btn btn-sm btn-ghost">Next →</button>
    </div>
  );
}

const REFUND_ERRORS: Record<string, string> = {
  TIP_ALREADY_PAID_OUT: 'This tip is already paid to the gardener, so it can no longer be refunded.',
  TIP_PAYOUT_IN_PROGRESS: 'This tip is in a payout that is being processed. Wait for it to finish or cancel it first.',
  TIP_REFUND_IN_PROGRESS: 'A refund for this tip is already in progress.',
  TIP_REFUND_GATEWAY_ERROR: 'Razorpay refused the refund. Nothing was refunded; you can try again.',
};

// Detail drawer: everything the server knows about one tip, plus the refund form.
function TipDetail({ id, canRefund, onClose, onChanged }: { id: number; canRefund: boolean; onClose: () => void; onChanged: () => void }) {
  const { data, isLoading, refetch } = useQuery({ queryKey: ['admin-tip-detail', id], queryFn: () => AdminAPI.tipDetail(id) });
  const t: any = data;
  const [refunding, setRefunding] = useState(false);
  const [reason, setReason] = useState('');
  const [manual, setManual] = useState(false);
  const [ref, setRef] = useState('');

  const refundMut = useMutation({
    mutationFn: () => AdminAPI.refundTip(id, { reason: reason.trim(), ...(manual ? { skip_gateway: true, refund_reference: ref.trim() } : {}) }),
    onSuccess: (r: any) => { toast.success(r?.message || 'Tip refunded'); setRefunding(false); setReason(''); refetch(); onChanged(); },
    onError: (e: any) => { toast.error(REFUND_ERRORS[e?.data?.code] || e.message); refetch(); },
  });

  const row = (k: string, v: any) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '5px 0', borderBottom: '1px dashed var(--border)', fontSize: '0.82rem' }}>
      <span style={{ color: 'var(--text-muted)' }}>{k}</span><span style={{ fontWeight: 600, textAlign: 'right', wordBreak: 'break-all' }}>{v ?? '—'}</span>
    </div>
  );
  const h = (s: string) => <h4 style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', margin: '16px 0 6px' }}>{s}</h4>;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 640 }}>
        <div className="modal-header">
          <h3>Tip #{id}</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          {isLoading || !t ? <div className="skeleton" style={{ height: 300 }} /> : (
            <>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--forest)' }}>{inr(t.amount_paise)}</span>
                <span className={`badge ${TIP_STATUS_BADGE[t.status] || 'badge-gray'}`}>{t.status}</span>
                <span className={`badge ${PAYOUT_BADGE[t.payout_status] || 'badge-gray'}`}>payout: {t.payout_status}</span>
              </div>
              {h('People & visit')}
              {row('Customer', t.customer ? `${t.customer.name} · ${t.customer.phone}` : null)}
              {row('Gardener', t.gardener ? `${t.gardener.name} · ${t.gardener.phone}` : null)}
              {row('Visit', t.booking ? `${t.booking.booking_number} · ${t.booking.scheduled_date || ''} · ${t.booking.status}` : null)}
              {row('Zone', t.geofence ? `${t.geofence.name}${t.geofence.city ? `, ${t.geofence.city}` : ''}` : null)}
              {h('Payment (gateway)')}
              {row('Order / payment', `${t.payment?.order_id || '—'} / ${t.payment?.payment_id || '—'}`)}
              {row('Gateway status · method', `${t.payment?.gateway_status || '—'} · ${t.payment?.method || '—'}`)}
              {row('Expected / captured', `${inr(t.payment?.expected_amount_paise)} / ${t.payment?.captured_amount_paise != null ? inr(t.payment.captured_amount_paise) : '—'}`)}
              {row('Gateway fee / tax', `${inr(t.payment?.fee_paise)} / ${inr(t.payment?.tax_paise)}`)}
              {t.payment?.mismatch?.flag && row('Mismatch', <span style={{ color: '#b45309' }}>{t.payment.mismatch.reason || 'amount or currency differs'}</span>)}
              {h('Verification')}
              {row('Status', t.verification?.status)}
              {row('Verified at', fmtDT(t.verification?.verified_at))}
              {t.verification?.failure_reason && row('Failure reason', t.verification.failure_reason)}
              {t.verification?.needs_review && row('Held for review', t.verification.review_reason || 'yes')}
              {h('Paid to gardener')}
              {t.statement
                ? row('Monthly statement', `${t.statement.period} · #${t.statement.statement_id} · ${t.statement.statement_status}`)
                : t.payout_allocation
                  ? row('Legacy batch', `#${t.payout_allocation.payout_id} · ${t.payout_allocation.status}${t.payout_allocation.payout_reference ? ` · ${t.payout_allocation.payout_reference}` : ''}`)
                  : row('Statement', 'Not on a statement yet')}
              {(t.refund?.refund_id || t.refund?.status) && (
                <>
                  {h('Refund')}
                  {row('Refund', `${t.refund.status || '—'} · ${t.refund.refund_id || ''} · ${inr(t.refund.amount_paise)}`)}
                  {row('Refunded at', fmtDT(t.refund.refunded_at))}
                </>
              )}
              {h('Audit trail')}
              <div style={{ maxHeight: 180, overflow: 'auto' }}>
                {(t.audit_events || []).map((a: any) => (
                  <div key={a.id} style={{ fontSize: '0.75rem', padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                    <strong>{a.action}</strong> {a.from_status || a.to_status ? `(${a.from_status || '—'} → ${a.to_status || '—'})` : ''} · {a.actor_name || `user #${a.actor_id}`}
                    <span style={{ color: 'var(--text-muted)' }}> · {a.at_ist || fmtDT(a.at)}</span>
                    {a.reason && <div style={{ color: 'var(--text-muted)' }}>{a.reason}</div>}
                  </div>
                ))}
                {!(t.audit_events || []).length && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>No events</div>}
              </div>

              {canRefund && refunding && (
                <div style={{ marginTop: 16, padding: 14, border: '1.5px solid rgba(220,38,38,0.3)', borderRadius: 12, background: 'rgba(220,38,38,0.04)' }}>
                  <div style={{ fontWeight: 800, color: 'var(--error)', marginBottom: 8 }}>Refund {inr(t.payment?.captured_amount_paise ?? t.amount_paise)} to the customer</div>
                  <div className="form-group">
                    <label>Reason (required, audited)</label>
                    <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. customer tipped twice by mistake" />
                  </div>
                  <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: '0.8rem', marginBottom: 8 }}>
                    <input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} /> Already refunded in the Razorpay dashboard (record only)
                  </label>
                  {manual && (
                    <div className="form-group">
                      <label>Razorpay refund id / reference</label>
                      <input className="input" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="rfnd_…" style={{ fontFamily: 'monospace' }} />
                    </div>
                  )}
                  <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {manual ? 'No money moves; the refund is recorded and the gardener ledger entry is reversed.' : 'This sends real money back through Razorpay and reverses the tip on the gardener ledger.'}
                  </p>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button className="btn btn-sm btn-ghost" onClick={() => setRefunding(false)}>Cancel</button>
                    <button className="btn btn-sm btn-danger" disabled={reason.trim().length < 3 || (manual && !ref.trim()) || refundMut.isPending}
                      onClick={() => window.confirm('Refund this tip? This cannot be undone.') && refundMut.mutate()}>
                      {refundMut.isPending ? 'Refunding…' : 'Confirm refund'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
        <div className="modal-footer">
          {t && !t.can_refund && t.refund_block_reason && <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginRight: 'auto' }}>Refund not possible: {t.refund_block_reason}</span>}
          <button className="btn btn-ghost" onClick={onClose}>Close</button>
          {t?.can_refund && canRefund && !refunding && <button className="btn btn-danger" onClick={() => setRefunding(true)}>Refund…</button>}
        </div>
      </div>
    </div>
  );
}
