'use client';
// Sales Performance — one table with every sales person's numbers for a
// period, so incentives can be settled without disputes. Super Admin +
// Business Manager only. Counts come from the lead activity log (every Save),
// and a lead counts ONCE per status per person, however many times it was saved.
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { usePerms } from '@/lib/perms';

type Summary = {
  name: string; actions: number; updates: number; assigns: number;
  leads_worked: number; follow_ups_set: number;
  statuses: Record<string, number>; outcomes: Record<string, number>;
  converted: number; // distinct leads that reached Booked OR Completed (counted once)
};
type Portfolio = Record<string, { total: number; statuses: Record<string, number> }>;

// Period columns, in the order the funnel flows.
const OUTCOME_COLS: { key: string; label: string }[] = [
  { key: 'contacted', label: 'Contacted' },
  { key: 'not_connected', label: 'Not connected' },
  { key: 'follow_up', label: 'Follow-up' },
  { key: 'booked', label: 'Booked' },
  { key: 'completed', label: 'Completed' },
  { key: 'not_interested', label: 'Not interested' },
  { key: 'invalid', label: 'Invalid' },
];

const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;

export default function SalesPerformancePage() {
  const { loaded, role } = usePerms();
  const todayStr = iso(new Date());
  const [preset, setPreset] = useState<'today' | '7d' | 'month' | 'lastmonth' | 'custom'>('month');
  const [fromCustom, setFromCustom] = useState(`${todayStr.slice(0, 7)}-01`);
  const [toCustom, setToCustom] = useState(todayStr);

  const { from, to } = useMemo(() => {
    const now = new Date();
    if (preset === 'today') return { from: todayStr, to: todayStr };
    if (preset === '7d') { const d = new Date(now); d.setDate(d.getDate() - 6); return { from: iso(d), to: todayStr }; }
    if (preset === 'lastmonth') {
      const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const last = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: iso(first), to: iso(last) };
    }
    if (preset === 'custom') return { from: fromCustom || todayStr, to: toCustom || todayStr };
    return { from: `${todayStr.slice(0, 7)}-01`, to: todayStr };
  }, [preset, fromCustom, toCustom, todayStr]);

  const allowed = role === 'admin' || role === 'business';
  const { data, isLoading } = useQuery({
    queryKey: ['sales-performance', from, to],
    queryFn: () => AdminAPI.leadsReport(from, to),
    enabled: allowed,
    refetchInterval: 120_000,
  });
  const summary: Summary[] = (data as any)?.summary || [];
  const portfolio: Portfolio = (data as any)?.portfolio || {};

  // One row per person: everyone active in the period OR currently holding leads.
  const rows = useMemo(() => {
    const names = new Set<string>([...summary.map(s => s.name), ...Object.keys(portfolio)]);
    const list = [...names].map(name => {
      const s = summary.find(x => x.name === name);
      const hold = portfolio[name];
      const booked = s?.outcomes?.booked || 0;
      const completed = s?.outcomes?.completed || 0;
      const worked = s?.leads_worked || 0;
      // Booked and Completed are two separate achievements — both count.
      const converted = booked + completed;
      const holdingTotal = hold?.total || 0;
      const holdingBooked = hold?.statuses?.booked || 0;
      const holdingCompleted = hold?.statuses?.completed || 0;
      // Conversion is ALL-TIME, from the current status of their leads:
      // (booked + completed) ÷ (assigned − invalid − not connected).
      // It does not depend on the selected period or the activity log.
      const convDen = holdingTotal - (hold?.statuses?.invalid || 0) - (hold?.statuses?.not_connected || 0);
      const convNum = holdingBooked + holdingCompleted;
      return {
        name,
        worked,
        actions: s?.actions || 0,
        followUps: s?.follow_ups_set || 0,
        outcomes: s?.outcomes || {},
        booked, completed, converted,
        convNum, convDen,
        conversion: convDen > 0 ? Math.round((convNum / convDen) * 100) : null,
        holdingTotal, holdingBooked, holdingCompleted,
      };
    });
    return list.sort((a, b) => b.converted - a.converted || b.worked - a.worked || a.name.localeCompare(b.name));
  }, [summary, portfolio]);

  const totals = useMemo(() => ({
    worked: rows.reduce((n, r) => n + r.worked, 0),
    actions: rows.reduce((n, r) => n + r.actions, 0),
    booked: rows.reduce((n, r) => n + r.booked, 0),
    completed: rows.reduce((n, r) => n + r.completed, 0),
    converted: rows.reduce((n, r) => n + r.converted, 0),
    convNum: rows.reduce((n, r) => n + r.convNum, 0),
    convDen: rows.reduce((n, r) => n + r.convDen, 0),
  }), [rows]);

  const downloadCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      esc(`GKM sales performance ${from} to ${to}`),
      ['Sales person', 'Leads worked', 'Total saves', 'Follow-ups set', ...OUTCOME_COLS.map(c => c.label), 'Conversion %', 'Assigned now', 'Booked now', 'Completed now'].map(esc).join(','),
      ...rows.map(r => [
        r.name, r.worked, r.actions, r.followUps,
        ...OUTCOME_COLS.map(c => r.outcomes[c.key] || 0),
        r.conversion === null ? '' : r.conversion,
        r.holdingTotal, r.holdingBooked, r.holdingCompleted,
      ].map(esc).join(',')),
    ];
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `gkm-sales-performance_${from}_to_${to}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(a.href);
  };

  const card: React.CSSProperties = { background: '#fff', borderRadius: 20, border: '1px solid var(--border)' };
  const th: React.CSSProperties = { padding: '11px 12px', fontSize: '0.66rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', whiteSpace: 'nowrap', textAlign: 'right' };
  const td: React.CSSProperties = { padding: '10px 12px', textAlign: 'right', whiteSpace: 'nowrap' };

  if (loaded && !allowed) {
    return (
      <AdminLayout>
        <h1 className="page-title">Sales Performance</h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginTop: 10 }}>
          Only the Super Admin and business managers can see the team&apos;s performance numbers.
        </p>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
        <div>
          <h1 className="page-title">Sales Performance</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: 4 }}>
            Every number counts a lead <strong>once per person per status</strong> — saving the same lead twice doesn&apos;t inflate anything.
            Counted from the activity log (started 10 Dec 2026).
          </p>
        </div>
        <button className="btn btn-outline" onClick={downloadCsv} disabled={rows.length === 0}>⬇ Download CSV</button>
      </div>

      {/* Period */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        {([['today', 'Today'], ['7d', 'Last 7 days'], ['month', 'This month'], ['lastmonth', 'Last month'], ['custom', 'Custom']] as const).map(([k, label]) => (
          <button key={k} className={`btn btn-sm ${preset === k ? 'btn-primary' : 'btn-outline'}`} onClick={() => setPreset(k)}>{label}</button>
        ))}
        {preset === 'custom' && (
          <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="date" className="input" style={{ padding: '6px 10px', width: 150 }} value={fromCustom} max={toCustom || undefined} onChange={e => setFromCustom(e.target.value)} />
            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>to</span>
            <input type="date" className="input" style={{ padding: '6px 10px', width: 150 }} value={toCustom} min={fromCustom || undefined} onChange={e => setToCustom(e.target.value)} />
          </span>
        )}
        <span style={{ marginLeft: 'auto', fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>{from} → {to}</span>
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 16 }}>
        {[
          { label: 'Booked (period)', value: totals.booked, color: '#15803d' },
          { label: 'Completed (period)', value: totals.completed, color: '#0f766e' },
          { label: 'Leads worked', value: totals.worked, color: 'var(--text)' },
          { label: 'Total saves', value: totals.actions, color: 'var(--text-muted)' },
        ].map(k => (
          <div key={k.label} style={{ ...card, padding: '14px 18px' }}>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>{k.label}</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: k.color, marginTop: 2 }}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* The table */}
      <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: 'var(--bg-muted, #f6f7f6)' }}>
                <th style={{ ...th, textAlign: 'left' }}>Sales person</th>
                <th style={th} title="Distinct leads they saved in the period">Leads worked</th>
                <th style={th} title="Every save they made (calls/updates)">Saves</th>
                <th style={th} title="Saves that set a follow-up date">Follow-ups</th>
                {OUTCOME_COLS.map(c => (
                  <th key={c.key} style={{ ...th, ...(c.key === 'booked' || c.key === 'completed' ? { color: '#15803d' } : {}) }}
                    title={`Distinct leads they moved to "${c.label}" in the period`}>{c.label}</th>
                ))}
                <th style={th} title="All-time: (Booked + Completed) ÷ (Assigned − Invalid − Not connected), from the current status of their leads">Conv %</th>
                <th style={th} title="Leads assigned to them right now (all time)">Assigned now</th>
                <th style={th} title="Of their current leads, how many are booked / completed right now">Now booked / done</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={13} style={{ padding: 30, textAlign: 'center', color: 'var(--text-muted)' }}>Loading…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={13} style={{ padding: 30, textAlign: 'center', color: 'var(--text-muted)' }}>No activity in this period yet.</td></tr>
              ) : (
                <>
                  {rows.map((r, i) => (
                    <tr key={r.name} style={{ borderTop: '1px solid var(--border)', background: i === 0 && r.converted > 0 ? 'rgba(21,128,61,0.04)' : undefined }}>
                      <td style={{ ...td, textAlign: 'left', fontWeight: 700 }}>
                        {r.name}{i === 0 && r.converted > 0 && <span title="Top performer this period" style={{ marginLeft: 6 }}>⭐</span>}
                      </td>
                      <td style={td}>{r.worked}</td>
                      <td style={{ ...td, color: 'var(--text-muted)' }}>{r.actions}</td>
                      <td style={td}>{r.followUps}</td>
                      {OUTCOME_COLS.map(c => {
                        const v = r.outcomes[c.key] || 0;
                        const hot = (c.key === 'booked' || c.key === 'completed') && v > 0;
                        return <td key={c.key} style={{ ...td, fontWeight: hot ? 800 : 500, color: hot ? '#15803d' : v === 0 ? 'var(--text-faint, #c4c4c4)' : undefined }}>{v}</td>;
                      })}
                      <td style={{ ...td, fontWeight: 700 }}>{r.conversion === null ? '—' : `${r.conversion}%`}</td>
                      <td style={td}>{r.holdingTotal}</td>
                      <td style={td}>{r.holdingBooked} / {r.holdingCompleted}</td>
                    </tr>
                  ))}
                  <tr style={{ borderTop: '2px solid var(--border)', background: 'var(--bg-muted, #f6f7f6)', fontWeight: 800 }}>
                    <td style={{ ...td, textAlign: 'left' }}>Total</td>
                    <td style={td}>{totals.worked}</td>
                    <td style={td}>{totals.actions}</td>
                    <td style={td}>{rows.reduce((n, r) => n + r.followUps, 0)}</td>
                    {OUTCOME_COLS.map(c => <td key={c.key} style={td}>{rows.reduce((n, r) => n + (r.outcomes[c.key] || 0), 0)}</td>)}
                    <td style={td}>{totals.convDen > 0 ? `${Math.round((totals.convNum / totals.convDen) * 100)}%` : '—'}</td>
                    <td style={td}>{rows.reduce((n, r) => n + r.holdingTotal, 0)}</td>
                    <td style={td}>{rows.reduce((n, r) => n + r.holdingBooked, 0)} / {rows.reduce((n, r) => n + r.holdingCompleted, 0)}</td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
