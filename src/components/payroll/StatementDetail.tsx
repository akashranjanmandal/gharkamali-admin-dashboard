'use client';
// One statement: the server's ordered lines (policy 9.2: base, commissions,
// overtime, petrol, referral, tips, adjustments, penalties/reversals, TDS),
// carried-in / carried-forward balances and the ledger entries behind it.
// Customer tips are read-only here — tip refunds live on the Tips page and
// are refused once the statement is paid (D9).
import { Fragment, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { OpsAPI } from '@/lib/opsApi';
import { inr, dt, entryLabel } from './shared';

export default function StatementDetail({ id }: { id: number }) {
  const [showEntries, setShowEntries] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ['payout-statement', id], queryFn: () => OpsAPI.statement(id) });
  const st: any = data;
  if (isLoading) return <div className="skeleton" style={{ height: 90 }} />;
  if (error || !st) return <p style={{ fontSize: '0.8rem', color: 'var(--error)' }}>{(error as any)?.message || 'Could not load the statement'}</p>;

  const lines: any[] = Array.isArray(st.lines) ? st.lines : [];
  // Older statements (before line support) only carry `breakdown`.
  const legacy = !lines.length && st.breakdown ? Object.entries(st.breakdown as Record<string, any>) : [];
  const entries: any[] = Array.isArray(st.entries) ? [...st.entries].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))) : [];

  return (
    <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
      <div style={{ minWidth: 340, flex: 1 }}>
        <h4 style={{ fontSize: '0.8rem', marginBottom: 8 }}>Statement — {st.period}</h4>
        {lines.length > 0 ? (
          <table className="admin-table" style={{ fontSize: '0.8rem' }}>
            <thead><tr><th>Line</th><th style={{ textAlign: 'right' }}>Entries</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
            <tbody>
              {lines.map((l, i) => {
                const newGroup = i === 0 || lines[i - 1].group !== l.group;
                return (
                  <Fragment key={`${l.group}-${l.type}-${i}`}>
                    {newGroup && (
                      <tr><td colSpan={3} style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)', background: 'var(--bg)' }}>{l.group_label}</td></tr>
                    )}
                    <tr>
                      <td>
                        {l.label}
                        {l.type === 'tip' && <span className="badge badge-gray" style={{ marginLeft: 6, fontSize: '0.62rem' }}>read-only · refunds on Tips page</span>}
                      </td>
                      <td style={{ textAlign: 'right' }}>{l.count ?? '—'}</td>
                      <td style={{ textAlign: 'right', color: l.amount_paise < 0 ? 'var(--error)' : undefined }}>{inr(l.amount_paise)}</td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        ) : legacy.length > 0 ? (
          <table className="admin-table" style={{ fontSize: '0.8rem' }}>
            <thead><tr><th>Type</th><th style={{ textAlign: 'right' }}>Entries</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
            <tbody>
              {legacy.map(([k, v]: [string, any]) => (
                <tr key={k}>
                  <td>{entryLabel(k)}</td>
                  <td style={{ textAlign: 'right' }}>{v?.count ?? '—'}</td>
                  <td style={{ textAlign: 'right', color: (v?.total_paise ?? 0) < 0 ? 'var(--error)' : undefined }}>{inr(v?.total_paise ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No line items (empty month).</p>}

        <table className="admin-table" style={{ fontSize: '0.8rem', marginTop: 10 }}>
          <tbody>
            <tr><td>Gross</td><td style={{ textAlign: 'right' }}>{inr(st.gross_paise)}</td></tr>
            <tr><td>Deductions (incl. TDS)</td><td style={{ textAlign: 'right', color: st.deduction_paise > 0 ? 'var(--error)' : undefined }}>{st.deduction_paise > 0 ? `−${inr(st.deduction_paise)}` : '—'}</td></tr>
            <tr><td>TDS</td><td style={{ textAlign: 'right' }}>{st.tds_paise ? inr(st.tds_paise) : '—'}</td></tr>
            {st.carried_in_paise > 0 && <tr><td>Balance brought forward from last month</td><td style={{ textAlign: 'right', color: 'var(--error)' }}>−{inr(st.carried_in_paise)}</td></tr>}
            <tr><td style={{ fontWeight: 700 }}>Net payable</td><td style={{ textAlign: 'right', fontWeight: 700 }}>{inr(st.net_paise)}</td></tr>
          </tbody>
        </table>
        {st.carry_forward_paise > 0 && (
          <p style={{ fontSize: '0.78rem', marginTop: 8, color: '#b45309' }}>
            Deductions exceeded earnings: nothing is payable this cycle and {inr(st.carry_forward_paise)} carries forward to the next statement (policy 9.4).
          </p>
        )}
        {st.rating_action && st.rating_action !== 'none' && (
          <p style={{ fontSize: '0.75rem', marginTop: 6, color: 'var(--text-muted)' }}>Rating check: {String(st.rating_action).replace(/_/g, ' ')}</p>
        )}
        <p style={{ fontSize: '0.72rem', marginTop: 6, color: 'var(--text-faint)' }}>TDS rates are set on Gardener Policy → Payout (policy 9.3); 0 means off.</p>
      </div>

      <div style={{ flex: 1, minWidth: 320 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <h4 style={{ fontSize: '0.8rem', margin: 0 }}>Ledger entries ({entries.length})</h4>
          <button className="btn btn-sm btn-ghost" style={{ padding: '4px 10px' }} onClick={() => setShowEntries(!showEntries)}>{showEntries ? 'Hide' : 'Show'}</button>
        </div>
        {showEntries && (
          <table className="admin-table" style={{ fontSize: '0.8rem' }}>
            <thead><tr><th>Date</th><th>Period</th><th>Type</th><th style={{ textAlign: 'right' }}>Amount</th><th>Notes</th></tr></thead>
            <tbody>
              {entries.length === 0 ? (
                <tr><td colSpan={5} style={{ color: 'var(--text-muted)' }}>No entries.</td></tr>
              ) : entries.map((e) => (
                <tr key={e.id}>
                  <td>{dt(e.created_at)}</td>
                  <td>{e.period}</td>
                  <td>{entryLabel(e.entry_type)}</td>
                  <td style={{ textAlign: 'right', color: e.amount_paise < 0 ? 'var(--error)' : undefined }}>{inr(e.amount_paise)}</td>
                  <td style={{ color: 'var(--text-muted)' }}>{e.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
