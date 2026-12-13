'use client';
import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Doughnut, Bar } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Tooltip, Legend, Filler } from 'chart.js';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { usePerms } from '@/lib/perms';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Tooltip, Legend, Filler);

type Lead = {
  id: number; name?: string; phone?: string; email?: string; city?: string;
  service?: string; source?: string; sheet_date?: string; raw?: string;
  status: string; notes?: string; follow_up_on?: string; follow_up_time?: string;
  status_updated_at?: string; status_updated_by_name?: string;
  assigned_to_name?: string; assigned_at?: string; assigned_by_name?: string;
  createdAt?: string; created_at?: string;
};

// The auto-assignment names (backend defaults) — always offered in the
// reassign dropdown even before anyone has a lead.
const DEFAULT_ASSIGNEES = ['Poulami Kayal', 'GKM-Saniya', 'Rupali Mohan', 'Ishan Agarwal'];

const STATUSES = [
  { key: 'new',            label: 'New',            color: '#2563eb', bg: '#dbeafe' },
  { key: 'contacted',      label: 'Contacted',      color: '#b45309', bg: '#fef3c7' },
  { key: 'not_connected',  label: 'Not connected',  color: '#be185d', bg: '#fce7f3' },
  { key: 'follow_up',      label: 'Follow-up',      color: '#7c3aed', bg: '#ede9fe' },
  { key: 'booked',         label: 'Booked',         color: '#15803d', bg: '#dcfce7' },
  { key: 'completed',      label: 'Completed',      color: '#0f766e', bg: '#ccfbf1' },
  { key: 'not_interested', label: 'Not interested', color: '#52525b', bg: '#e4e4e7' },
  { key: 'invalid',        label: 'Invalid',        color: '#b91c1c', bg: '#fee2e2' },
];
const statusMeta = (s: string) => STATUSES.find(x => x.key === s) || STATUSES[0];

const leadDate = (l: Lead) => l.sheet_date || l.createdAt || l.created_at || '';
const fmtDT = (v?: string) => {
  if (!v) return '—';
  const d = new Date(String(v).replace(' ', 'T'));
  return isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
};
const dayKey = (v: string) => String(v).slice(0, 10);
const todayStr = () => new Date().toISOString().slice(0, 10);
const fmtTime12 = (t?: string) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'pm' : 'am'}`;
};
// A follow-up is due once its date has passed — or today, once its time has.
const isDue = (l: Lead) => {
  if (!l.follow_up_on || ['booked', 'completed', 'not_interested', 'invalid'].includes(l.status)) return false;
  const today = todayStr();
  if (l.follow_up_on < today) return true;
  if (l.follow_up_on > today) return false;
  if (!l.follow_up_time) return true;
  const now = new Date();
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return l.follow_up_time.slice(0, 5) <= hm;
};

export default function LeadsPage() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [handlerFilter, setHandlerFilter] = useState<string>('all'); // 'all' | 'none' | a panel user's name
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all'); // 'all' | 'none' | a sales person's name
  const [editAssigned, setEditAssigned] = useState('');
  const [search, setSearch] = useState('');
  // Date range: presets + custom from/to. Applies to KPIs, charts and table.
  const [preset, setPreset] = useState<'all' | 'today' | '7d' | 'month' | 'lastmonth' | 'custom'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selected, setSelected] = useState<Lead | null>(null);
  const [editNotes, setEditNotes] = useState('');
  const [editFollowUp, setEditFollowUp] = useState('');
  const [editFollowUpTime, setEditFollowUpTime] = useState('');
  const [editStatus, setEditStatus] = useState('new');
  const [showConfig, setShowConfig] = useState(false);
  const [configMode, setConfigMode] = useState<'private' | 'link'>('private');
  const [sheetUrl, setSheetUrl] = useState('');
  const [webappUrl, setWebappUrl] = useState('');
  // Shared secret between our backend and the Apps Script on the sheet.
  // Editable: if the sheet already has a script with its own TOKEN (e.g. the
  // WhatsApp-bot bridge), paste that value here instead.
  const [token, setToken] = useState(() => {
    try {
      const saved = localStorage.getItem('gkm_leads_token');
      if (saved) return saved;
      const t = Array.from(crypto.getRandomValues(new Uint8Array(12))).map(b => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('gkm_leads_token', t);
      return t;
    } catch { return 'gkm-' + Math.random().toString(36).slice(2, 12); }
  });

  const { data, isLoading, isFetching, error: leadsError, refetch } = useQuery({
    queryKey: ['admin-leads'],
    queryFn: AdminAPI.leads,
    refetchInterval: 120_000, // keep it live — backend re-syncs from the sheet
    retry: (count, err: any) => err?.data?.code !== 'CHECKIN_REQUIRED' && count < 2,
  });
  // Sales people see their leads only after checking in for the day.
  const checkinRequired = (leadsError as any)?.data?.code === 'CHECKIN_REQUIRED';
  const leads: Lead[] = Array.isArray((data as any)?.leads) ? (data as any).leads : [];
  const sync = (data as any)?.sync;
  const liveSheetUrl: string = (data as any)?.sheet_url || '';
  const connection: string = (data as any)?.connection || '';

  const syncMut = useMutation({
    mutationFn: AdminAPI.syncLeads,
    onSuccess: (r: any) => {
      qc.invalidateQueries({ queryKey: ['admin-leads'] });
      const s = r?.sync || r;
      if (s?.ok === false) toast.error(s.error || 'Sync failed');
      else toast.success(`Synced — ${s?.added ?? 0} new, ${s?.updated ?? 0} updated`);
    },
    onError: (e: any) => toast.error(e.message),
  });
  const updateMut = useMutation({
    mutationFn: (p: { id: number; body: any }) => AdminAPI.updateLead(p.id, p.body),
    onSuccess: (lead: any) => {
      qc.invalidateQueries({ queryKey: ['admin-leads'] });
      setSelected(prev => (prev && prev.id === lead?.id ? { ...prev, ...lead } : prev));
    },
    onError: (e: any) => toast.error(e.message),
  });
  const configMut = useMutation({
    mutationFn: (cfg: { sheet_url?: string; webapp_url?: string; token?: string }) => AdminAPI.saveLeadsConfig(cfg),
    onSuccess: () => { toast.success('Connected — syncing now'); setShowConfig(false); setSheetUrl(''); setWebappUrl(''); qc.invalidateQueries({ queryKey: ['admin-leads'] }); },
    onError: (e: any) => toast.error(e.message),
  });

  // ── Date range bounds (local dates, not UTC) ──
  const bounds = useMemo(() => {
    const d = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    const now = new Date();
    switch (preset) {
      case 'today': return { from: d(now), to: d(now) };
      case '7d': { const f = new Date(); f.setDate(f.getDate() - 6); return { from: d(f), to: d(now) }; }
      case 'month': return { from: d(new Date(now.getFullYear(), now.getMonth(), 1)), to: d(now) };
      case 'lastmonth': return {
        from: d(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        to: d(new Date(now.getFullYear(), now.getMonth(), 0)),
      };
      case 'custom': return { from: fromDate || null, to: toDate || null };
      default: return { from: null, to: null };
    }
  }, [preset, fromDate, toDate]);

  // Leads inside the selected date range (everything below derives from this).
  const dateFiltered = useMemo(() => leads.filter(l => {
    const k = dayKey(leadDate(l));
    if (bounds.from && k < bounds.from) return false;
    if (bounds.to && k > bounds.to) return false;
    return true;
  }), [leads, bounds]);

  // Non-status facets (assignee / handled-by / search). The status tabs, KPIs
  // and charts all count within these, so picking a sales person makes every
  // number on the page theirs.
  const matchesFacets = (l: Lead) => {
    if (handlerFilter === 'none') {
      if (l.status_updated_by_name) return false;
    } else if (handlerFilter !== 'all' && l.status_updated_by_name !== handlerFilter) return false;
    if (assigneeFilter === 'none') {
      if (l.assigned_to_name) return false;
    } else if (assigneeFilter !== 'all' && l.assigned_to_name !== assigneeFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [l.name, l.phone, l.email, l.city, l.service, l.source, l.notes, l.status_updated_by_name, l.assigned_to_name].some(v => String(v || '').toLowerCase().includes(q));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const facetFiltered = useMemo(() => dateFiltered.filter(matchesFacets), [dateFiltered, handlerFilter, assigneeFilter, search]);

  // ── Derived stats (within the range + facets) ──
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: facetFiltered.length };
    for (const s of STATUSES) c[s.key] = 0;
    for (const l of facetFiltered) c[l.status] = (c[l.status] || 0) + 1;
    return c;
  }, [facetFiltered]);
  const converted = (counts.booked || 0) + (counts.completed || 0);
  const conversion = facetFiltered.length ? Math.round((converted / facetFiltered.length) * 100) : 0;
  // The follow-up queue is an action list — it ignores the date range on purpose.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const followUpsDue = useMemo(() => leads.filter(l => isDue(l) && matchesFacets(l)).length, [leads, handlerFilter, assigneeFilter, search]);

  // Volume chart: daily bars for spans up to ~10 weeks, monthly beyond that.
  const perDay = useMemo(() => {
    const d = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    let from = bounds.from;
    let to = bounds.to || d(new Date());
    if (!from) { const f = new Date(); f.setDate(f.getDate() - 29); from = d(f); } // default view: last 30 days
    const fromD = new Date(from + 'T00:00:00'), toD = new Date(to + 'T00:00:00');
    const spanDays = Math.round((toD.getTime() - fromD.getTime()) / 864e5) + 1;
    if (spanDays <= 0) return { labels: [], values: [], caption: '' };

    if (spanDays <= 70) {
      const days: string[] = [];
      for (let x = new Date(fromD); x <= toD; x.setDate(x.getDate() + 1)) days.push(d(x));
      const m = new Map(days.map(k => [k, 0]));
      for (const l of facetFiltered) { const k = dayKey(leadDate(l)); if (m.has(k)) m.set(k, (m.get(k) || 0) + 1); }
      return {
        labels: days.map(k => new Date(k + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })),
        values: days.map(k => m.get(k) || 0),
        caption: 'per day',
      };
    }
    const months: string[] = [];
    for (let x = new Date(fromD.getFullYear(), fromD.getMonth(), 1); x <= toD; x.setMonth(x.getMonth() + 1)) {
      months.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`);
    }
    const m = new Map(months.map(k => [k, 0]));
    for (const l of facetFiltered) { const k = dayKey(leadDate(l)).slice(0, 7); if (m.has(k)) m.set(k, (m.get(k) || 0) + 1); }
    return {
      labels: months.map(k => new Date(k + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })),
      values: months.map(k => m.get(k) || 0),
      caption: 'per month',
    };
  }, [facetFiltered, bounds]);

  // Top sources (fall back to cities when the sheet has no source column).
  const topGroups = useMemo(() => {
    const bySource = new Map<string, number>();
    const byCity = new Map<string, number>();
    for (const l of facetFiltered) {
      if (l.source) bySource.set(l.source, (bySource.get(l.source) || 0) + 1);
      if (l.city) byCity.set(l.city, (byCity.get(l.city) || 0) + 1);
    }
    const pick = bySource.size ? bySource : byCity;
    const label = bySource.size ? 'Leads by source' : 'Leads by city';
    const sorted = [...pick.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    return { label, labels: sorted.map(x => x[0]), values: sorted.map(x => x[1]) };
  }, [facetFiltered]);

  // Distinct "handled by" names in the current date range, for the filter dropdown.
  const handlers = useMemo(() => {
    const set = new Set<string>();
    for (const l of dateFiltered) if (l.status_updated_by_name) set.add(l.status_updated_by_name);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [dateFiltered]);

  const { role } = usePerms();
  // Business managers have Super-Admin parity on leads: see everything,
  // reassign, and download the sales report.
  const isAdmin = role === 'admin' || role === 'business';
  // Staff accounts feed the admin's reassign dropdown.
  const { data: panelUsersData } = useQuery({ queryKey: ['panel-users'], queryFn: AdminAPI.panelUsers, enabled: isAdmin, staleTime: 5 * 60_000 });
  const assignees = useMemo(() => {
    const set = new Set<string>(DEFAULT_ASSIGNEES);
    for (const l of leads) if (l.assigned_to_name) set.add(l.assigned_to_name);
    const users = Array.isArray(panelUsersData) ? panelUsersData : (panelUsersData as any)?.data || [];
    for (const u of users) if (u?.name && u.is_active !== false) set.add(u.name);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [leads, panelUsersData]);

  const filtered = useMemo(() => facetFiltered.filter(l => {
    if (statusFilter === 'due') return isDue(l);
    return statusFilter === 'all' || l.status === statusFilter;
  }), [facetFiltered, statusFilter]);

  // Excel-friendly CSV of the CURRENT view (date + status + search filters):
  // panel-managed fields first, then every sheet column verbatim.
  const downloadCsv = () => {
    const rawKeys: string[] = [];
    const parsedRaw = filtered.map(l => {
      try { return JSON.parse(l.raw || '{}') as Record<string, string>; } catch { return {}; }
    });
    for (const r of parsedRaw) for (const k of Object.keys(r)) if (!rawKeys.includes(k)) rawKeys.push(k);
    const cols = ['Panel Status', 'Assigned To', 'Follow-up Date', 'Follow-up Time', 'Panel Notes', 'Handled By', ...rawKeys];
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      cols.map(esc).join(','),
      ...filtered.map((l, i) => [
        statusMeta(l.status).label, l.assigned_to_name || '', l.follow_up_on || '', l.follow_up_time ? fmtTime12(l.follow_up_time) : '', l.notes || '', l.status_updated_by_name || '',
        ...rawKeys.map(k => parsedRaw[i][k] ?? ''),
      ].map(esc).join(',')),
    ];
    const range = bounds.from || bounds.to ? `_${bounds.from || 'start'}_to_${bounds.to || 'today'}` : '';
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `gkm-leads${range}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(a.href);
  };

  // Super-admin sales report (daily / weekly / monthly): what every sales
  // person did, from the backend activity log, as an Excel-friendly CSV.
  const downloadReport = async (period: 'day' | 'week' | 'month') => {
    const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    const now = new Date();
    const to = iso(now);
    let from = to;
    if (period === 'week') { const d = new Date(now); d.setDate(d.getDate() - 6); from = iso(d); }
    if (period === 'month') { from = `${to.slice(0, 7)}-01`; }
    try {
      // req() already unwraps the response's data envelope.
      const r = await AdminAPI.leadsReport(from, to) as {
        from: string; to: string;
        summary: { name: string; actions: number; updates: number; assigns: number; leads_worked: number; follow_ups_set: number; statuses: Record<string, number> }[];
        portfolio: Record<string, { total: number; statuses: Record<string, number> }>;
        activities: { at: string; user: string | null; action: string; old_status: string | null; new_status: string | null; follow_up_on: string | null; notes: string | null; lead: { id: number; name?: string; phone?: string; city?: string; service?: string; status?: string; assigned_to_name?: string } }[];
      };
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const statusLabel = (k: string) => STATUSES.find(s => s.key === k)?.label || k;
      const lines: string[] = [];
      lines.push(esc(`GKM sales report ${r.from} to ${r.to}`));
      lines.push('');
      lines.push(esc('ACTIVITY IN THIS PERIOD (every save counts)'));
      lines.push(['Sales person', 'Total actions', 'Lead updates', 'Assignments made', 'Leads worked', 'Follow-ups set', ...STATUSES.map(s => `Set to ${s.label}`)].map(esc).join(','));
      for (const p of r.summary) {
        lines.push([p.name, p.actions, p.updates, p.assigns, p.leads_worked, p.follow_ups_set, ...STATUSES.map(s => p.statuses[s.key] || 0)].map(esc).join(','));
      }
      if (r.summary.length === 0) lines.push(esc('No activity recorded in this period'));
      lines.push('');
      lines.push(esc('CURRENT LEADS PER SALES PERSON (right now, all time)'));
      lines.push(['Sales person', 'Total assigned', ...STATUSES.map(s => s.label)].map(esc).join(','));
      for (const [name, p] of Object.entries(r.portfolio)) {
        lines.push([name, p.total, ...STATUSES.map(s => p.statuses[s.key] || 0)].map(esc).join(','));
      }
      lines.push('');
      lines.push(esc('FULL ACTIVITY LOG'));
      lines.push(['Time', 'Sales person', 'Action', 'Lead', 'Phone', 'City', 'Interested in', 'Status before', 'Status after', 'Follow-up set', 'Notes'].map(esc).join(','));
      for (const a of r.activities) {
        lines.push([
          new Date(a.at).toLocaleString('en-IN'), a.user || '', a.action === 'assign' ? 'Reassigned' : 'Worked lead',
          a.lead?.name || `#${a.lead?.id}`, a.lead?.phone || '', a.lead?.city || '', a.lead?.service || '',
          a.old_status ? statusLabel(a.old_status) : '', a.new_status ? statusLabel(a.new_status) : '',
          a.follow_up_on || '', a.notes || '',
        ].map(esc).join(','));
      }
      const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const el = document.createElement('a');
      el.href = URL.createObjectURL(blob);
      el.download = `gkm-sales-report_${r.from}_to_${r.to}.csv`;
      document.body.appendChild(el); el.click(); el.remove();
      URL.revokeObjectURL(el.href);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not build the report');
    }
  };

  const openLead = (l: Lead) => { setSelected(l); setEditStatus(l.status); setEditNotes(l.notes || ''); setEditFollowUp(l.follow_up_on || ''); setEditFollowUpTime(l.follow_up_time ? l.follow_up_time.slice(0, 5) : ''); setEditAssigned(l.assigned_to_name || ''); };
  const rawFields = useMemo(() => {
    if (!selected?.raw) return [] as [string, string][];
    try { return Object.entries(JSON.parse(selected.raw)).filter(([, v]) => String(v).trim() !== '') as [string, string][]; } catch { return []; }
  }, [selected]);

  const card: React.CSSProperties = { background: '#fff', borderRadius: 20, border: '1px solid var(--border)', padding: 20 };

  if (checkinRequired) {
    return (
      <AdminLayout>
        <h1 className="page-title">Leads</h1>
        <div style={{ ...card, maxWidth: 560, marginTop: 16, textAlign: 'center', padding: '36px 28px' }}>
          <div style={{ fontSize: '2rem', marginBottom: 10 }}>⏰</div>
          <div style={{ fontWeight: 800, fontSize: '1.05rem', marginBottom: 8 }}>Check in to see your leads</div>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem', lineHeight: 1.6, marginBottom: 18 }}>
            Your leads unlock after you check in for the day — use the <strong>Check in</strong> button at the
            top of the panel. Heads up: leads not checked in on by <strong>11:30 AM</strong> are shared out
            to teammates who are in.
          </p>
          <button className="btn btn-primary" onClick={() => refetch()}>I&apos;ve checked in — show my leads</button>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
        <div>
          <h1 className="page-title">Leads</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: 4, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span>Live from the lead sheet — refreshes every 2 minutes.{' '}
              {sync?.at ? <>Last sync {fmtDT(new Date(sync.at).toISOString())}{sync.ok === false ? '' : ` · ${sync.total} rows`}.</> : null}</span>
            {connection && (
              <span style={{
                fontSize: '0.68rem', fontWeight: 700, borderRadius: 999, padding: '3px 10px', whiteSpace: 'nowrap',
                background: connection === 'private' ? '#dcfce7' : '#fef3c7',
                color: connection === 'private' ? '#15803d' : '#b45309',
              }}>{connection === 'private' ? '🔒 Private connection' : 'Link-shared sheet'}</span>
            )}
            {liveSheetUrl && <a href={liveSheetUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--forest)', fontWeight: 700 }}>Open sheet ↗</a>}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-outline" onClick={() => setShowConfig(s => !s)}>Sheet settings</button>
          <button className="btn btn-primary" onClick={() => syncMut.mutate()} disabled={syncMut.isPending || isFetching}>
            {syncMut.isPending ? 'Syncing…' : 'Sync now'}
          </button>
        </div>
      </div>

      {/* Sheet problem / settings */}
      {sync && sync.ok === false && (
        <div style={{ background: '#fef2f2', border: '1.5px solid #fecaca', color: '#991b1b', borderRadius: 14, padding: '14px 18px', fontSize: '0.85rem', fontWeight: 600, marginBottom: 16 }}>
          Couldn&apos;t read the sheet: {sync.error}
        </div>
      )}
      {showConfig && (
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={{ fontWeight: 700, marginBottom: 10 }}>How the panel reads the lead sheet</div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <button className={`btn btn-sm ${configMode === 'private' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setConfigMode('private')}>Private sheet (recommended)</button>
            <button className={`btn btn-sm ${configMode === 'link' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setConfigMode('link')}>Link-shared sheet</button>
          </div>

          {configMode === 'private' ? (
            <div style={{ fontSize: '0.82rem', lineHeight: 1.65, color: 'var(--text-2)' }}>
              <p style={{ marginBottom: 10 }}>
                The sheet stays <strong>fully private</strong> — no link sharing at all. A tiny script on the sheet
                hands the rows only to our server, which must present this secret token. One-time setup (~3 minutes):
              </p>
              <ol style={{ paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                <li>Open the lead sheet → <strong>Extensions → Apps Script</strong>.</li>
                <li>Delete whatever is in the editor and paste this, then save:
                  <pre style={{ background: '#0f172a', color: '#e2e8f0', borderRadius: 10, padding: 12, fontSize: '0.72rem', lineHeight: 1.5, overflowX: 'auto', margin: '8px 0', userSelect: 'all' }}>
{`const TOKEN = '${token}';
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.token !== TOKEN) return ContentService.createTextOutput('unauthorized');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheets()[0];
  if (p.gid) {
    const hit = ss.getSheets().filter(function (s) { return String(s.getSheetId()) === String(p.gid); });
    if (hit.length) sheet = hit[0];
  }
  return ContentService.createTextOutput(
    JSON.stringify({ values: sheet.getDataRange().getDisplayValues() })
  ).setMimeType(ContentService.MimeType.JSON);
}`}
                  </pre>
                </li>
                <li><strong>Deploy → New deployment → Web app</strong>, set <strong>Execute as: Me</strong> and <strong>Who has access: Anyone</strong>, click Deploy and authorise.</li>
                <li>Copy the Web App URL (ends in <code>/exec</code>) and paste it here:</li>
              </ol>
              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '10px 14px', fontSize: '0.76rem', color: '#92400e', marginBottom: 12 }}>
                <strong>Sheet already has a script?</strong> (e.g. the WhatsApp-bot bridge) — do NOT delete it. Add only the
                <code> doGet </code> function from above into the existing script (skip the <code>const TOKEN</code> line — it
                already has one), put that script&apos;s existing TOKEN value in the Access token box below, and re-deploy via
                <strong> Deploy → Manage deployments → ✎ → New version</strong> so the URL n8n uses stays the same.
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <input className="input" style={{ flex: 2, minWidth: 280 }} placeholder="https://script.google.com/macros/s/…/exec" value={webappUrl} onChange={e => setWebappUrl(e.target.value)} />
                <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder="Access token (TOKEN in the script)" value={token} onChange={e => { setToken(e.target.value); try { localStorage.setItem('gkm_leads_token', e.target.value); } catch {} }} />
                <button className="btn btn-primary" onClick={() => configMut.mutate({ webapp_url: webappUrl.trim(), token: token.trim() })} disabled={configMut.isPending || !webappUrl.trim() || token.trim().length < 8}>
                  {configMut.isPending ? 'Connecting…' : 'Connect privately'}
                </button>
              </div>
              <p style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 8 }}>
                Once connected, you can switch the sheet&apos;s sharing back to <strong>Restricted</strong>. "Anyone" on the
                deployment only means the script URL doesn&apos;t need a Google login — it still refuses anyone without the token,
                and the sheet itself is never shared.
              </p>
            </div>
          ) : (
            <div style={{ fontSize: '0.82rem', color: 'var(--text-2)' }}>
              <p style={{ marginBottom: 10 }}>
                Simplest option, but the sheet must be shared as <strong>Anyone with the link → Viewer</strong>, so anyone who
                ever gets the link can read it. Prefer the private option for lead data.
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <input className="input" style={{ flex: 1, minWidth: 280 }} placeholder={liveSheetUrl || 'https://docs.google.com/spreadsheets/d/…'} value={sheetUrl} onChange={e => setSheetUrl(e.target.value)} />
                <button className="btn btn-primary" onClick={() => configMut.mutate({ sheet_url: sheetUrl.trim() })} disabled={configMut.isPending || !sheetUrl.trim()}>Connect</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Date range filter — drives the KPIs, charts and table below */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        {([['all', 'All time'], ['today', 'Today'], ['7d', 'Last 7 days'], ['month', 'This month'], ['lastmonth', 'Last month'], ['custom', 'Custom']] as const).map(([k, label]) => (
          <button key={k} className={`btn btn-sm ${preset === k ? 'btn-primary' : 'btn-outline'}`} onClick={() => setPreset(k)}>{label}</button>
        ))}
        {preset === 'custom' && (
          <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="date" className="input" style={{ padding: '6px 10px', width: 150 }} value={fromDate} max={toDate || undefined} onChange={e => setFromDate(e.target.value)} />
            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>to</span>
            <input type="date" className="input" style={{ padding: '6px 10px', width: 150 }} value={toDate} min={fromDate || undefined} onChange={e => setToDate(e.target.value)} />
          </span>
        )}
        <button className="btn btn-sm btn-outline" style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }} onClick={downloadCsv} disabled={filtered.length === 0}>
          ⬇ Download CSV ({filtered.length})
        </button>
        {isAdmin && (
          <select
            className="input" style={{ width: 200, cursor: 'pointer', fontWeight: 600 }} value=""
            title="Download what each sales person did (from the activity log)"
            onChange={e => { const v = e.target.value as 'day' | 'week' | 'month' | ''; if (v) downloadReport(v); e.target.value = ''; }}>
            <option value="" disabled>⬇ Sales report…</option>
            <option value="day">Today (daily)</option>
            <option value="week">Last 7 days (weekly)</option>
            <option value="month">This month (monthly)</option>
          </select>
        )}
      </div>

      {/* KPI row — value in ink, identity carried by the dot, not the number */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 16 }}>
        {[
          { label: 'Total leads', value: counts.all, dot: '#03411a' },
          { label: 'New', value: counts.new, dot: '#2563eb' },
          { label: 'Contacted', value: counts.contacted, dot: '#b45309' },
          { label: 'Follow-ups due', value: followUpsDue, dot: '#7c3aed', alert: followUpsDue > 0 },
          { label: 'Booked', value: counts.booked, dot: '#15803d' },
          { label: 'Conversion', value: `${conversion}%`, dot: '#15803d', sub: `${converted} of ${counts.all || 0} booked or completed` },
        ].map((k: any) => (
          <div key={k.label} style={{ ...card, padding: '14px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <span style={{ width: 8, height: 8, borderRadius: 99, background: k.dot, flexShrink: 0 }} />
              <span style={{ fontSize: '0.67rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{k.label}</span>
            </div>
            <div style={{ fontSize: '1.65rem', fontWeight: 800, color: k.alert ? '#b91c1c' : 'var(--text)', marginTop: 4, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{k.value ?? 0}</div>
            {k.sub && <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 2 }}>{k.sub}</div>}
          </div>
        ))}
      </div>

      {/* Charts */}
      <style>{`
        .leads-charts { display: grid; grid-template-columns: 1fr; gap: 16px; margin-bottom: 16px; }
        @media (min-width: 1020px) { .leads-charts { grid-template-columns: 3fr 2fr; } }
      `}</style>
      <div className="leads-charts">
        {/* Daily volume — thin rounded bars, one hue, recessive grid */}
        <div style={{ ...card, minWidth: 0 }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 2 }}>Lead volume</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
            {preset === 'all' ? 'Last 30 days' : perDay.caption === 'per month' ? 'Monthly' : 'Daily'} · {perDay.values.reduce((s, v) => s + v, 0)} leads
          </div>
          <div style={{ height: 240 }}>
            <Bar
              data={{
                labels: perDay.labels,
                datasets: [{
                  data: perDay.values, backgroundColor: '#03411a',
                  borderRadius: { topLeft: 3, topRight: 3 }, borderSkipped: 'bottom' as const,
                  barPercentage: 0.62, categoryPercentage: 0.9, maxBarThickness: 18,
                }],
              }}
              options={{
                maintainAspectRatio: false,
                plugins: {
                  legend: { display: false },
                  tooltip: {
                    backgroundColor: '#1c1f1c', titleFont: { size: 11 }, bodyFont: { size: 12, weight: 'bold' as const },
                    padding: 10, cornerRadius: 8, displayColors: false,
                    callbacks: { label: (c: any) => `${c.parsed.y} lead${c.parsed.y === 1 ? '' : 's'}` },
                  },
                },
                scales: {
                  x: { grid: { display: false }, border: { color: 'rgba(0,0,0,0.08)' }, ticks: { maxTicksLimit: 7, maxRotation: 0, font: { size: 10 }, color: '#8a8f8a' } },
                  y: { beginAtZero: true, border: { display: false }, grid: { color: 'rgba(0,0,0,0.05)' }, ticks: { precision: 0, maxTicksLimit: 5, font: { size: 10 }, color: '#8a8f8a' } },
                },
              }}
            />
          </div>
        </div>

        {/* Pipeline — donut with centre total + HTML legend with counts */}
        <div style={{ ...card, minWidth: 0 }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 2 }}>Pipeline</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>Where every lead stands</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', width: 168, height: 168, flexShrink: 0, margin: '0 auto' }}>
              <Doughnut
                data={{
                  labels: STATUSES.filter(s => counts[s.key] > 0).map(s => s.label),
                  datasets: [{
                    data: STATUSES.filter(s => counts[s.key] > 0).map(s => counts[s.key]),
                    backgroundColor: STATUSES.filter(s => counts[s.key] > 0).map(s => s.color),
                    borderColor: '#fff', borderWidth: 2, hoverOffset: 4,
                  }],
                }}
                options={{
                  maintainAspectRatio: false, cutout: '70%',
                  plugins: {
                    legend: { display: false },
                    tooltip: {
                      backgroundColor: '#1c1f1c', padding: 10, cornerRadius: 8, displayColors: false,
                      callbacks: { label: (c: any) => `${c.label}: ${c.parsed} (${counts.all ? Math.round((c.parsed / counts.all) * 100) : 0}%)` },
                    },
                  },
                }}
              />
              <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--text)', lineHeight: 1 }}>{counts.all}</div>
                <div style={{ fontSize: '0.64rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginTop: 3 }}>Leads</div>
              </div>
            </div>
            <div style={{ flex: 1, minWidth: 150, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {STATUSES.map(s => (
                <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', opacity: counts[s.key] ? 1 : 0.4 }}>
                  <span style={{ width: 9, height: 9, borderRadius: 3, background: s.color, flexShrink: 0 }} />
                  <span style={{ flex: 1, color: 'var(--text-2)', fontWeight: 600 }}>{s.label}</span>
                  <span style={{ fontWeight: 700, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{counts[s.key] || 0}</span>
                  <span style={{ width: 38, textAlign: 'right', color: 'var(--text-muted)', fontSize: '0.72rem', fontVariantNumeric: 'tabular-nums' }}>
                    {counts.all ? Math.round(((counts[s.key] || 0) / counts.all) * 100) : 0}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Sources — thin horizontal bars, labels in ink, one hue */}
      {topGroups.labels.length > 0 && (
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 12 }}>{topGroups.label}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            {topGroups.labels.map((label, i) => {
              const max = Math.max(...topGroups.values, 1);
              const v = topGroups.values[i];
              return (
                <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ width: 150, fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'right' }}>{label}</span>
                  <div style={{ flex: 1, height: 14, background: 'rgba(0,0,0,0.04)', borderRadius: 4, overflow: 'hidden' }}>
                    <div style={{ width: `${Math.max((v / max) * 100, 2)}%`, height: '100%', background: '#03411a', borderRadius: 4, transition: 'width 0.4s ease' }} />
                  </div>
                  <span style={{ width: 34, fontSize: '0.8rem', fontWeight: 700, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{v}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filters */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        {[{ key: 'all', label: `All (${counts.all})` }, { key: 'due', label: `Follow-ups due (${followUpsDue})` }, ...STATUSES.map(s => ({ key: s.key, label: `${s.label} (${counts[s.key] || 0})` }))].map(t => (
          <button key={t.key} onClick={() => setStatusFilter(t.key)} className={`btn btn-sm ${statusFilter === t.key ? 'btn-primary' : 'btn-outline'}`}>{t.label}</button>
        ))}
        {isAdmin && (
          <select className="input" style={{ marginLeft: 'auto', width: 190, cursor: 'pointer' }} value={assigneeFilter} onChange={e => setAssigneeFilter(e.target.value)} title="Filter by assigned sales person">
            <option value="all">Assigned: everyone</option>
            <option value="none">Unassigned</option>
            {assignees.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        )}
        <select className="input" style={{ ...(isAdmin ? {} : { marginLeft: 'auto' }), width: 190, cursor: 'pointer' }} value={handlerFilter} onChange={e => setHandlerFilter(e.target.value)} title="Filter by who handled the lead">
          <option value="all">Handled by: anyone</option>
          <option value="none">Not handled yet</option>
          {handlers.map(h => <option key={h} value={h}>{h}</option>)}
          {handlerFilter !== 'all' && handlerFilter !== 'none' && !handlers.includes(handlerFilter) && <option value={handlerFilter}>{handlerFilter}</option>}
        </select>
        <input className="input" style={{ width: 240 }} placeholder="Search name / phone / city…" value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {/* Table */}
      <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: 'var(--bg-muted, #f6f7f6)', textAlign: 'left' }}>
                {['Date', 'Name', 'Phone', 'City', 'Interested in', 'Source', 'Status', 'Assigned to', 'Follow-up', 'Handled by', ''].map(h => (
                  <th key={h} style={{ padding: '11px 14px', fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={11} style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>Loading leads…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={11} style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>No leads match.</td></tr>
              ) : filtered.map(l => {
                const m = statusMeta(l.status);
                const due = isDue(l);
                return (
                  <tr key={l.id} onClick={() => openLead(l)} style={{ borderTop: '1px solid var(--border)', cursor: 'pointer' }}>
                    <td style={{ padding: '11px 14px', whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>{fmtDT(leadDate(l))}</td>
                    <td style={{ padding: '11px 14px', fontWeight: 700 }}>{l.name || '—'}</td>
                    <td style={{ padding: '11px 14px', whiteSpace: 'nowrap' }}>{l.phone || '—'}</td>
                    <td style={{ padding: '11px 14px' }}>{l.city || '—'}</td>
                    <td style={{ padding: '11px 14px', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.service || '—'}</td>
                    <td style={{ padding: '11px 14px' }}>{l.source || '—'}</td>
                    <td style={{ padding: '11px 14px' }}>
                      <span style={{ background: m.bg, color: m.color, fontWeight: 700, fontSize: '0.72rem', borderRadius: 999, padding: '4px 10px', whiteSpace: 'nowrap' }}>{m.label}</span>
                    </td>
                    <td style={{ padding: '11px 14px', whiteSpace: 'nowrap', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: l.assigned_to_name ? 600 : 500, color: l.assigned_to_name ? 'var(--text-2, #3f3f46)' : 'var(--text-muted)' }}
                      title={l.assigned_to_name ? `Assigned to ${l.assigned_to_name}${l.assigned_by_name ? ` by ${l.assigned_by_name}` : ' (auto)'}${l.assigned_at ? ` · ${fmtDT(l.assigned_at)}` : ''}` : 'Not assigned yet'}>
                      {l.assigned_to_name || '—'}
                    </td>
                    <td style={{ padding: '11px 14px', whiteSpace: 'nowrap', color: due ? '#b91c1c' : 'var(--text-muted)', fontWeight: due ? 800 : 500 }}>
                      {l.follow_up_on
                        ? `${new Date(l.follow_up_on + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}${l.follow_up_time ? ` · ${fmtTime12(l.follow_up_time)}` : ''}`
                        : '—'}{due ? ' · due' : ''}
                    </td>
                    <td style={{ padding: '11px 14px', whiteSpace: 'nowrap', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', color: l.status_updated_by_name ? 'var(--text-2, #3f3f46)' : 'var(--text-muted)', fontWeight: l.status_updated_by_name ? 600 : 500 }}
                      title={l.status_updated_by_name ? `Last action by ${l.status_updated_by_name}${l.status_updated_at ? ` · ${fmtDT(l.status_updated_at)}` : ''}` : undefined}>
                      {l.status_updated_by_name || '—'}
                    </td>
                    <td style={{ padding: '11px 14px', color: 'var(--text-muted)' }}>{l.notes ? '📝' : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Lead detail modal: fixed header, scrollable body, sticky footer */}
      {selected && (() => {
        const sm = statusMeta(selected.status);
        return (
          <div className="modal-overlay" onClick={() => setSelected(null)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <div onClick={e => e.stopPropagation()}
              style={{ background: '#fff', borderRadius: 20, width: 'min(600px, 100%)', maxHeight: 'min(88vh, 760px)', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 24px 70px rgba(0,0,0,0.28)' }}>

              {/* Header */}
              <div style={{ padding: '18px 22px 14px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <h2 style={{ fontWeight: 800, fontSize: '1.15rem', lineHeight: 1.2 }}>{selected.name || 'Lead'}</h2>
                    <span style={{ background: sm.bg, color: sm.color, fontWeight: 700, fontSize: '0.7rem', borderRadius: 999, padding: '3px 10px' }}>{sm.label}</span>
                  </div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem', marginTop: 4 }}>
                    {fmtDT(leadDate(selected))}{selected.city ? ` · ${selected.city}` : ''}
                    {selected.assigned_to_name
                      ? ` · assigned to ${selected.assigned_to_name}${selected.assigned_by_name ? ` by ${selected.assigned_by_name}` : ' (auto)'}${selected.assigned_at ? ` on ${fmtDT(selected.assigned_at)}` : ''}`
                      : ' · unassigned'}
                    {selected.status_updated_by_name ? ` · handled by ${selected.status_updated_by_name}${selected.status_updated_at ? ` (${fmtDT(selected.status_updated_at)})` : ''}` : ''}
                  </div>
                </div>
                {selected.phone && (
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <a href={`tel:+91${selected.phone}`} title={`Call ${selected.phone}`}
                      style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 13px', borderRadius: 999, border: '1.5px solid var(--border)', fontSize: '0.76rem', fontWeight: 700, color: 'var(--forest)', whiteSpace: 'nowrap' }}>
                      📞 {selected.phone}
                    </a>
                    <a href={`https://wa.me/91${selected.phone}`} target="_blank" rel="noopener noreferrer" title="Open WhatsApp chat"
                      style={{ display: 'flex', alignItems: 'center', padding: '7px 13px', borderRadius: 999, background: '#dcfce7', fontSize: '0.76rem', fontWeight: 700, color: '#15803d', whiteSpace: 'nowrap' }}>
                      WhatsApp
                    </a>
                  </div>
                )}
                <button onClick={() => setSelected(null)} aria-label="Close"
                  style={{ width: 32, height: 32, borderRadius: 10, border: '1px solid var(--border)', background: '#fff', cursor: 'pointer', fontSize: '0.9rem', color: 'var(--text-muted)', flexShrink: 0, lineHeight: 1 }}>✕</button>
              </div>

              {/* Scrollable body */}
              <div style={{ padding: '18px 22px', overflowY: 'auto', flex: 1, minHeight: 0 }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 8 }}>Status</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 18 }}>
                  {STATUSES.map(s => {
                    const active = editStatus === s.key;
                    return (
                      <button key={s.key}
                        onClick={() => setEditStatus(s.key)}
                        disabled={updateMut.isPending}
                        style={{
                          padding: '9px 6px', borderRadius: 11, cursor: 'pointer', fontWeight: 700, fontSize: '0.78rem',
                          fontFamily: 'inherit', transition: 'all 0.15s',
                          background: active ? s.color : '#fff',
                          color: active ? '#fff' : s.color,
                          border: `1.5px solid ${active ? s.color : 'var(--border)'}`,
                        }}>
                        {s.label}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 14, marginBottom: 18 }}>
                  {isAdmin && (
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-2)', marginBottom: 5 }}>Assigned to (admin only)</label>
                      <select className="input" style={{ cursor: 'pointer' }} value={editAssigned} onChange={e => setEditAssigned(e.target.value)}>
                        <option value="">Unassigned — auto-assign on next sync</option>
                        {assignees.map(a => <option key={a} value={a}>{a}</option>)}
                        {editAssigned && !assignees.includes(editAssigned) && <option value={editAssigned}>{editAssigned}</option>}
                      </select>
                    </div>
                  )}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-2)', marginBottom: 5 }}>Follow-up date</label>
                      <input type="date" className="input" value={editFollowUp} onChange={e => setEditFollowUp(e.target.value)} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-2)', marginBottom: 5 }}>Time (optional)</label>
                      <input type="time" className="input" value={editFollowUpTime} onChange={e => setEditFollowUpTime(e.target.value)} disabled={!editFollowUp} />
                    </div>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-2)', marginBottom: 5 }}>Notes</label>
                    <textarea className="input" rows={3} style={{ resize: 'vertical' }} value={editNotes} onChange={e => setEditNotes(e.target.value)} placeholder="Called at 4pm, asked to call back tomorrow…" />
                  </div>
                </div>

                {rawFields.length > 0 && (
                  <div style={{ background: 'var(--bg-muted, #f6f7f6)', borderRadius: 14, padding: '14px 16px' }}>
                    <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 6 }}>From the sheet</div>
                    {rawFields.map(([k, v], i) => (
                      <div key={k} style={{ display: 'flex', gap: 12, padding: '7px 0', borderTop: i === 0 ? 'none' : '1px dashed var(--border)', fontSize: '0.8rem', alignItems: 'baseline' }}>
                        <span style={{ width: 130, flexShrink: 0, color: 'var(--text-muted)', fontWeight: 600 }}>{k}</span>
                        {/^https?:\/\//.test(String(v)) ? (
                          <a href={String(v)} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, color: 'var(--forest)', wordBreak: 'break-all' }}>
                            {/maps\.google|google\.[a-z.]+\/maps/.test(String(v)) ? '📍 Open location in Maps' : String(v)}
                          </a>
                        ) : (
                          <span style={{ fontWeight: 600, wordBreak: 'break-word', color: 'var(--text)' }}>{String(v)}</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div style={{ padding: '14px 22px', borderTop: '1px solid var(--border)', display: 'flex', gap: 10, background: '#fff' }}>
                <button className="btn btn-ghost" onClick={() => setSelected(null)}>Close</button>
                <button className="btn btn-primary" style={{ flex: 1 }}
                  disabled={updateMut.isPending}
                  onClick={() => updateMut.mutate({ id: selected.id, body: { status: editStatus, notes: editNotes, follow_up_on: editFollowUp || null, follow_up_time: (editFollowUp && editFollowUpTime) || null, ...(isAdmin ? { assigned_to_name: editAssigned || null } : {}) } }, { onSuccess: () => toast.success('Saved') })}>
                  {updateMut.isPending ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </AdminLayout>
  );
}
