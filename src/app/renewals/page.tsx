'use client';
// Monthly-plan auto-renewals: one row per (subscription, next period). Shows
// where each renewal is in the prepare → charge → retry → lapse cycle, and
// flags renewals whose visit dates were kept with no gardener capacity so ops
// can arrange cover.
import { Fragment, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { IconDownload } from '@tabler/icons-react';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { usePerms } from '@/lib/perms';

const STATUS_BADGE: Record<string, { cls: string; label: string }> = {
  scheduled: { cls: 'badge-blue', label: 'Scheduled' },
  charging: { cls: 'badge-orange', label: 'Charging' },
  failed: { cls: 'badge-red', label: 'Failed' },
  paid: { cls: 'badge-green', label: 'Paid' },
  expired: { cls: 'badge-gray', label: 'Expired' },
  cancelled: { cls: 'badge-gray', label: 'Cancelled' },
};
const STATUSES = ['scheduled', 'charging', 'failed', 'paid', 'expired', 'cancelled'];
const OPEN = new Set(['scheduled', 'charging', 'failed']);

// JSON columns can arrive as strings on MariaDB — accept both.
const asList = (v: any): string[] => {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string' && v.trim()) { try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch { return []; } }
  return [];
};
const fmtD = (iso?: string) => iso ? new Date(`${String(iso).slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—';
const fmtDY = (iso?: string) => iso ? new Date(`${String(iso).slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—';
const fmtDT = (v: any) => v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const inr = (n: any) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
// Dates kept with no gardener capacity that are still on the renewal. A renewal
// paid late in the grace period is re-planned from tomorrow, which can drop the
// original no-capacity dates while unavailable_dates still lists them.
const coverGaps = (r: any): string[] => {
  const dates = asList(r.visit_dates);
  return asList(r.unavailable_dates).filter((d) => dates.length === 0 || dates.includes(d));
};
const needsCover = (r: any) => (OPEN.has(r.status) || r.status === 'paid') && coverGaps(r).length > 0;

export default function RenewalsPage() {
  const qc = useQueryClient();
  const { canManage } = usePerms();
  const [status, setStatus] = useState('');
  const [coverOnly, setCoverOnly] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [downloading, setDownloading] = useState<number | null>(null);

  // GST tax invoice for a paid renewal. The number is assigned on first
  // download if the row didn't have one yet, so refresh the list afterwards.
  const downloadInvoice = async (r: any) => {
    setDownloading(r.id);
    try {
      await AdminAPI.downloadRenewalInvoice(r.id);
      if (!r.invoice_number) qc.invalidateQueries({ queryKey: ['admin-renewals'] });
    } catch (e: any) {
      toast.error(e?.message || 'Failed to download invoice');
    }
    setDownloading(null);
  };

  // Unfiltered list drives the tab counts; the selected tab is fetched with ?status=.
  const { data: allRaw, isLoading: loadingAll } = useQuery({ queryKey: ['admin-renewals', ''], queryFn: () => AdminAPI.renewals() });
  const { data: tabRaw, isLoading: loadingTab } = useQuery({
    queryKey: ['admin-renewals', status],
    queryFn: () => AdminAPI.renewals(status),
    enabled: !!status,
  });
  const all: any[] = Array.isArray(allRaw) ? allRaw : [];
  const tabRows: any[] = status ? (Array.isArray(tabRaw) ? tabRaw : []) : all;
  const isLoading = status ? loadingTab : loadingAll;
  const rows = coverOnly ? tabRows.filter(needsCover) : tabRows;

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of all) c[r.status] = (c[r.status] || 0) + 1;
    return c;
  }, [all]);
  // Upcoming/current periods only — past paid periods with gaps are history.
  const today = new Date().toLocaleDateString('en-CA'); // local YYYY-MM-DD
  const coverAlerts = all.filter((r) => needsCover(r) && String(r.period_end).slice(0, 10) >= today);

  const runMut = useMutation({
    mutationFn: () => AdminAPI.runRenewals(),
    onSuccess: (d: any) => {
      const charged: any[] = Array.isArray(d?.charged) ? d.charged : [];
      const paid = charged.filter((r) => r.status === 'paid').length;
      const autopay = charged.filter((r) => r.status === 'charging').length;
      const failed = charged.filter((r) => r.status === 'failed').length;
      toast.success(
        `Renewals run — ${d?.prepared?.created ?? 0} prepared · ${charged.length} charge attempt${charged.length === 1 ? '' : 's'}` +
        (charged.length ? ` (${paid} paid, ${autopay} autopay started, ${failed} failed)` : '') +
        ` · ${d?.expired?.expired ?? 0} expired`,
        { duration: 7000 },
      );
      qc.invalidateQueries({ queryKey: ['admin-renewals'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const tabBtn = (value: string, label: string, n: number) => (
    <button
      key={value || 'all'}
      className={`btn btn-sm ${status === value ? 'btn-primary' : 'btn-ghost'}`}
      onClick={() => { setStatus(value); setExpanded(null); }}
    >
      {label} <span style={{ opacity: 0.7, marginLeft: 4 }}>{n}</span>
    </button>
  );

  return (
    <AdminLayout>
      <div style={{ marginBottom: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ maxWidth: 720 }}>
          <h1 className="page-title" style={{ marginBottom: 4 }}>Plan Renewals</h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Monthly plans renew automatically. A renewal is prepared 5 days before the plan ends (next month&apos;s
            visit dates at the current matrix price), charged 2 days before — from the wallet, otherwise the
            customer&apos;s Razorpay autopay — and retried daily for 3 days after the new period starts. If it still
            isn&apos;t paid, the plan lapses. The job runs daily; use &ldquo;Run renewals now&rdquo; to run it immediately.
          </p>
        </div>
        {canManage('subscriptions') && (
          <button
            className="btn btn-primary"
            disabled={runMut.isPending}
            onClick={() => {
              if (window.confirm('Run renewals now? This prepares upcoming renewals, charges wallets / autopay for any that are due, and expires overdue ones. Customers are notified.')) runMut.mutate();
            }}
          >{runMut.isPending ? 'Running…' : 'Run renewals now'}</button>
        )}
      </div>

      {coverAlerts.length > 0 && (
        <div className="card" style={{ padding: '14px 18px', marginBottom: 16, borderLeft: '4px solid #dc2626', background: 'rgba(220,38,38,0.05)', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <div style={{ fontWeight: 800, color: '#7f1d1d' }}>
              {coverAlerts.length} renewal{coverAlerts.length === 1 ? '' : 's'} with visits kept but no gardener capacity
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2 }}>
              No gardener was free on these dates (or nearby), so the visit was kept as-is. Arrange cover before the visit day.
            </div>
          </div>
          <button className={`btn btn-sm ${coverOnly ? 'btn-primary' : 'btn-outline'}`} onClick={() => setCoverOnly((v) => !v)}>
            {coverOnly ? 'Show all rows' : 'Show only these'}
          </button>
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {tabBtn('', 'All', all.length)}
        {STATUSES.map((s) => tabBtn(s, STATUS_BADGE[s].label, counts[s] || 0))}
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Subscription</th>
              <th>Period</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Method</th>
              <th>Attempts</th>
              <th>Last error</th>
              <th>Invoice</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={9} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={9} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                {coverOnly ? 'No renewals in this view need cover.' : 'No renewals here yet — they appear 5 days before a monthly plan ends.'}
              </td></tr>
            ) : rows.map((r: any) => {
              const badge = STATUS_BADGE[r.status] || { cls: 'badge-gray', label: r.status || '—' };
              const gaps = coverGaps(r);
              const flag = needsCover(r);
              const dates = asList(r.visit_dates);
              const isOpen = expanded === r.id;
              return (
                <Fragment key={r.id}>
                  <tr
                    onClick={() => setExpanded(isOpen ? null : r.id)}
                    style={{ cursor: 'pointer', ...(flag ? { background: 'rgba(220,38,38,0.05)', boxShadow: 'inset 4px 0 0 #dc2626' } : {}) }}
                  >
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.customer?.name || `Customer #${r.customer_id ?? '—'}`}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{r.customer?.phone}</div>
                    </td>
                    <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>#{r.subscription_id}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {fmtD(r.period_start)} – {fmtDY(r.period_end)}
                      {flag && (
                        <div style={{ marginTop: 4 }}>
                          <span className="badge badge-red" title={`No gardener capacity on ${gaps.join(', ')}`}>
                            ⚠ Needs cover: {gaps.map(fmtD).join(', ')}
                          </span>
                        </div>
                      )}
                    </td>
                    <td style={{ fontWeight: 700 }}>{inr(r.amount)}</td>
                    <td>
                      <span className={`badge ${badge.cls}`}>{badge.label}</span>
                      {r.status === 'paid' && r.paid_at && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 4 }}>{fmtDT(r.paid_at)}</div>}
                    </td>
                    <td style={{ textTransform: 'capitalize' }}>{r.method || '—'}</td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{r.attempts ?? 0}</div>
                      {r.last_attempt_at && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{fmtDT(r.last_attempt_at)}</div>}
                    </td>
                    <td style={{ maxWidth: 260, fontSize: '0.78rem', color: r.last_error ? '#7f1d1d' : 'var(--text-muted)' }} title={r.last_error || ''}>
                      {r.last_error || '—'}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {r.status === 'paid' && r.invoice_path ? (
                        <>
                          {r.invoice_number && <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.78rem', marginBottom: 4 }}>{r.invoice_number}</div>}
                          <button
                            className="btn btn-xs btn-outline"
                            disabled={downloading === r.id}
                            onClick={(e) => { e.stopPropagation(); downloadInvoice(r); }}
                            style={{ gap: 4 }}
                          >
                            <IconDownload size={13} /> {downloading === r.id ? '…' : 'Invoice'}
                          </button>
                        </>
                      ) : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td colSpan={9} style={{ background: 'var(--bg)', padding: '12px 24px', fontSize: '0.8rem' }}>
                        <div style={{ fontWeight: 700, marginBottom: 8 }}>Visit dates ({dates.length})</div>
                        {dates.length === 0 ? (
                          <div style={{ color: 'var(--text-muted)' }}>No dates on this renewal.</div>
                        ) : (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {dates.map((d) => (
                              <span key={d} className={`badge ${gaps.includes(d) ? 'badge-red' : 'badge-gray'}`} title={gaps.includes(d) ? 'No gardener capacity — arrange cover' : undefined}>
                                {fmtDY(d)}{gaps.includes(d) ? ' · no capacity' : ''}
                              </span>
                            ))}
                          </div>
                        )}
                        <div style={{ color: 'var(--text-muted)', marginTop: 10 }}>Renewal #{r.id}</div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {all.length >= 500 && (
        <p style={{ fontSize: '0.75rem', color: 'var(--text-faint)', marginTop: 8 }}>
          Showing the 500 most recent renewals; tab counts cover those rows only.
        </p>
      )}
    </AdminLayout>
  );
}
