'use client';
import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { usePagePerms } from '@/lib/perms';

type Visit = { id: number; visited_on: string; note?: string | null };
type Plan = {
  id: number; customer_name: string; phone?: string; address?: string; city?: string;
  plan_label?: string; visits_per_month?: number; price?: string | number;
  payment_note?: string; gardener_name?: string; compost?: string; compost_note?: string;
  preferred_day?: string; plan_start?: string; next_visit_on?: string; next_visit_note?: string;
  renew_on?: string; status: string; remark?: string; feedback?: string;
  visits?: Visit[];
};

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const monthKey = (s: string) => String(s).slice(0, 7);
const fmtDate = (v?: string | null) => {
  if (!v) return '—';
  const d = new Date(v + 'T00:00:00');
  return isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
};
const fmtMonth = (ym: string) => {
  const d = new Date(ym + '-01T00:00:00');
  return isNaN(d.getTime()) ? ym : d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};
// days until a date; negative = overdue
const daysUntil = (v?: string | null) => {
  if (!v) return null;
  const d = new Date(v + 'T00:00:00');
  if (isNaN(d.getTime())) return null;
  const t = new Date(todayStr() + 'T00:00:00');
  return Math.round((d.getTime() - t.getTime()) / 86400000);
};

const visitsThisMonth = (p: Plan) => (p.visits || []).filter(v => monthKey(v.visited_on) === monthKey(todayStr())).length;
const renewalDue = (p: Plan) => {
  const d = daysUntil(p.renew_on);
  return p.status === 'active' && d !== null && d <= 7;
};

const EMPTY: Partial<Plan> = { status: 'active' };

export default function MonthlyPlansPage() {
  const qc = useQueryClient();
  const pp = usePagePerms('subscriptions');
  const { data, isLoading } = useQuery({ queryKey: ['manual-plans'], queryFn: AdminAPI.manualPlans, refetchInterval: 60000 });
  const plans: Plan[] = useMemo(() => (Array.isArray(data) ? data : (data as any)?.data || []), [data]);

  const [tab, setTab] = useState<'active' | 'renewal' | 'inactive' | 'all'>('active');
  const [search, setSearch] = useState('');
  const [gardenerFilter, setGardenerFilter] = useState('all');
  const [selected, setSelected] = useState<Plan | null>(null);
  const [form, setForm] = useState<Partial<Plan>>(EMPTY);
  const [isNew, setIsNew] = useState(false);
  const [newVisitDate, setNewVisitDate] = useState(todayStr());
  const [newVisitNote, setNewVisitNote] = useState('');

  const refresh = () => qc.invalidateQueries({ queryKey: ['manual-plans'] });
  const saveMut = useMutation({
    mutationFn: (p: { id?: number; body: any }) => (p.id ? AdminAPI.updateManualPlan(p.id, p.body) : AdminAPI.createManualPlan(p.body)),
    onSuccess: (plan: any) => {
      refresh(); toast.success('Saved');
      if (plan?.id) { setIsNew(false); setSelected(prev => (prev ? { ...prev, ...plan } : { ...(plan as Plan), visits: [] })); }
    },
    onError: (e: any) => toast.error(e.message),
  });
  const deleteMut = useMutation({
    mutationFn: (id: number) => AdminAPI.deleteManualPlan(id),
    onSuccess: () => { refresh(); setSelected(null); toast.success('Plan deleted'); },
    onError: (e: any) => toast.error(e.message),
  });
  const visitMut = useMutation({
    mutationFn: (p: { id: number; visited_on: string; note?: string }) => AdminAPI.addPlanVisit(p.id, { visited_on: p.visited_on, note: p.note }),
    onSuccess: (v: any) => {
      refresh(); setNewVisitNote('');
      setSelected(prev => (prev ? { ...prev, visits: [...(prev.visits || []), v].sort((a, b) => a.visited_on.localeCompare(b.visited_on)) } : prev));
      toast.success('Visit recorded');
    },
    onError: (e: any) => toast.error(e.message),
  });
  const visitDelMut = useMutation({
    mutationFn: (p: { id: number; visitId: number }) => AdminAPI.deletePlanVisit(p.id, p.visitId),
    onSuccess: (_r, p) => {
      refresh();
      setSelected(prev => (prev ? { ...prev, visits: (prev.visits || []).filter(v => v.id !== p.visitId) } : prev));
    },
    onError: (e: any) => toast.error(e.message),
  });

  const gardeners = useMemo(() => {
    const set = new Set<string>();
    for (const p of plans) if (p.gardener_name) set.add(p.gardener_name.trim());
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [plans]);

  const counts = useMemo(() => ({
    active: plans.filter(p => p.status === 'active').length,
    inactive: plans.filter(p => p.status !== 'active').length,
    renewal: plans.filter(renewalDue).length,
    visitsMonth: plans.reduce((n, p) => n + visitsThisMonth(p), 0),
    noNext: plans.filter(p => p.status === 'active' && !p.next_visit_on).length,
  }), [plans]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plans.filter(p => {
      if (tab === 'active' && p.status !== 'active') return false;
      if (tab === 'inactive' && p.status === 'active') return false;
      if (tab === 'renewal' && !renewalDue(p)) return false;
      if (gardenerFilter !== 'all' && (p.gardener_name || '').trim() !== gardenerFilter) return false;
      if (!q) return true;
      return [p.customer_name, p.phone, p.address, p.city, p.gardener_name, p.remark].some(v => String(v || '').toLowerCase().includes(q));
    }).sort((a, b) => {
      // Soonest next visit first, then renewal urgency, then name
      const an = a.next_visit_on || '9999', bn = b.next_visit_on || '9999';
      if (an !== bn) return an.localeCompare(bn);
      return a.customer_name.localeCompare(b.customer_name);
    });
  }, [plans, tab, search, gardenerFilter]);

  const openPlan = (p: Plan) => { setSelected(p); setForm({ ...p }); setIsNew(false); setNewVisitDate(todayStr()); setNewVisitNote(''); };
  const openNew = () => { setSelected({ id: 0, customer_name: '', status: 'active', visits: [] }); setForm({ ...EMPTY }); setIsNew(true); };
  const set = (k: keyof Plan, v: any) => setForm(f => ({ ...f, [k]: v }));

  const savePlan = () => {
    if (!String(form.customer_name || '').trim()) { toast.error('Customer name is required'); return; }
    const body: any = { ...form };
    delete body.id; delete body.visits;
    if (body.visits_per_month !== undefined && body.visits_per_month !== null && body.visits_per_month !== '') body.visits_per_month = Number(body.visits_per_month) || null;
    saveMut.mutate({ id: isNew ? undefined : selected?.id, body });
  };

  // Visit history grouped by month, newest month first
  const visitGroups = useMemo(() => {
    const map = new Map<string, Visit[]>();
    for (const v of selected?.visits || []) {
      const k = monthKey(v.visited_on);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(v);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [selected]);

  const card: React.CSSProperties = { background: '#fff', borderRadius: 20, border: '1px solid var(--border)', padding: 20 };
  const label: React.CSSProperties = { display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-2)', marginBottom: 5 };

  return (
    <AdminLayout>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 800 }}>Monthly Plans</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: 2 }}>
            Offline monthly customers — visits, next dates and renewals, managed by the team.
          </p>
        </div>
        {pp.create && <button className="btn btn-primary" onClick={openNew}>+ Add plan</button>}
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 16 }}>
        {[
          { label: 'Active plans', value: counts.active, dot: '#15803d' },
          { label: 'Renewals due (7 days)', value: counts.renewal, dot: '#b91c1c', alert: counts.renewal > 0 },
          { label: 'Visits this month', value: counts.visitsMonth, dot: '#03411a' },
          { label: 'No next visit set', value: counts.noNext, dot: '#b45309', alert: counts.noNext > 0 },
          { label: 'Inactive', value: counts.inactive, dot: '#52525b' },
        ].map(k => (
          <div key={k.label} style={{ ...card, padding: '14px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
              <span style={{ width: 8, height: 8, borderRadius: 99, background: k.dot, flexShrink: 0 }} />{k.label}
            </div>
            <div style={{ fontSize: '1.7rem', fontWeight: 800, marginTop: 4, color: (k as any).alert ? '#b91c1c' : 'var(--text)' }}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        {[
          { key: 'active', label: `Active (${counts.active})` },
          { key: 'renewal', label: `Renewal due (${counts.renewal})` },
          { key: 'inactive', label: `Inactive (${counts.inactive})` },
          { key: 'all', label: `All (${plans.length})` },
        ].map(t => (
          <button key={t.key} onClick={() => setTab(t.key as any)} className={`btn btn-sm ${tab === t.key ? 'btn-primary' : 'btn-outline'}`}>{t.label}</button>
        ))}
        <select className="input" style={{ marginLeft: 'auto', width: 180, cursor: 'pointer' }} value={gardenerFilter} onChange={e => setGardenerFilter(e.target.value)} title="Filter by gardener">
          <option value="all">Gardener: all</option>
          {gardeners.map(g => <option key={g} value={g}>{g}</option>)}
        </select>
        <input className="input" style={{ width: 230 }} placeholder="Search name / phone / area…" value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {/* Table */}
      <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: 'var(--bg-muted, #f6f7f6)', textAlign: 'left' }}>
                {['Customer', 'Phone', 'Address', 'City', 'Gardener', 'Plan', 'This month', 'Next visit', 'Renewal', 'Status'].map(h => (
                  <th key={h} style={{ padding: '11px 14px', fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={10} style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>Loading plans…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={10} style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>No plans match.</td></tr>
              ) : filtered.map(p => {
                const done = visitsThisMonth(p);
                const total = p.visits_per_month || 0;
                const renewDays = daysUntil(p.renew_on);
                const renewSoon = renewalDue(p);
                const nextDays = daysUntil(p.next_visit_on);
                return (
                  <tr key={p.id} onClick={() => openPlan(p)} style={{ borderTop: '1px solid var(--border)', cursor: 'pointer', opacity: p.status === 'active' ? 1 : 0.55 }}>
                    <td style={{ padding: '11px 14px', fontWeight: 700 }}>{p.customer_name}</td>
                    <td style={{ padding: '11px 14px', whiteSpace: 'nowrap' }}>{p.phone || '—'}</td>
                    <td style={{ padding: '11px 14px', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={p.address || ''}>{p.address || '—'}</td>
                    <td style={{ padding: '11px 14px' }}>{p.city || '—'}</td>
                    <td style={{ padding: '11px 14px' }}>{p.gardener_name || '—'}</td>
                    <td style={{ padding: '11px 14px', whiteSpace: 'nowrap' }}>
                      {p.plan_label || (total ? `${total}/mo` : '—')}{p.price ? ` · ₹${Number(p.price).toLocaleString('en-IN')}` : ''}
                    </td>
                    <td style={{ padding: '11px 14px', whiteSpace: 'nowrap' }}>
                      <span style={{ fontWeight: 800, color: total && done >= total ? '#15803d' : 'var(--text)' }}>{done}</span>
                      <span style={{ color: 'var(--text-muted)' }}>{total ? ` / ${total}` : ''} visits</span>
                    </td>
                    <td style={{ padding: '11px 14px', whiteSpace: 'nowrap', color: nextDays !== null && nextDays < 0 ? '#b91c1c' : 'var(--text)', fontWeight: nextDays !== null && nextDays <= 1 ? 700 : 500 }}>
                      {p.next_visit_on ? fmtDate(p.next_visit_on) : (p.next_visit_note || '—')}
                      {nextDays === 0 ? ' · today' : nextDays === 1 ? ' · tmrw' : nextDays !== null && nextDays < 0 ? ' · missed?' : ''}
                    </td>
                    <td style={{ padding: '11px 14px', whiteSpace: 'nowrap' }}>
                      {p.renew_on ? (
                        <span style={{
                          background: renewDays !== null && renewDays < 0 ? '#fee2e2' : renewSoon ? '#fef3c7' : 'transparent',
                          color: renewDays !== null && renewDays < 0 ? '#b91c1c' : renewSoon ? '#b45309' : 'var(--text-muted)',
                          fontWeight: renewSoon || (renewDays !== null && renewDays < 0) ? 700 : 500,
                          borderRadius: 999, padding: renewSoon || (renewDays !== null && renewDays < 0) ? '3px 9px' : 0,
                        }}>
                          {fmtDate(p.renew_on)}{renewDays !== null && renewDays < 0 ? ' · overdue' : renewDays !== null && renewDays <= 7 ? ` · ${renewDays}d` : ''}
                        </span>
                      ) : '—'}
                    </td>
                    <td style={{ padding: '11px 14px' }}>
                      <span style={{
                        background: p.status === 'active' ? '#dcfce7' : '#e4e4e7',
                        color: p.status === 'active' ? '#15803d' : '#52525b',
                        fontWeight: 700, fontSize: '0.72rem', borderRadius: 999, padding: '4px 10px',
                      }}>{p.status === 'active' ? 'Active' : 'Inactive'}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Plan modal */}
      {selected && (
        <div className="modal-overlay" onClick={() => setSelected(null)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()}
            style={{ background: '#fff', borderRadius: 20, width: 'min(680px, 100%)', maxHeight: 'min(90vh, 820px)', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 24px 70px rgba(0,0,0,0.28)' }}>

            {/* Header */}
            <div style={{ padding: '18px 22px 14px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h2 style={{ fontWeight: 800, fontSize: '1.15rem', lineHeight: 1.2 }}>{isNew ? 'New monthly plan' : selected.customer_name}</h2>
                {!isNew && (
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem', marginTop: 4 }}>
                    {(selected.visits || []).length} visits recorded{selected.plan_start ? ` · since ${fmtDate(selected.plan_start)}` : ''}
                  </div>
                )}
              </div>
              {!isNew && selected.phone && (
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <a href={`tel:+91${selected.phone}`} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 13px', borderRadius: 999, border: '1.5px solid var(--border)', fontSize: '0.76rem', fontWeight: 700, color: 'var(--forest)', whiteSpace: 'nowrap' }}>📞 {selected.phone}</a>
                  <a href={`https://wa.me/91${selected.phone}`} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', padding: '7px 13px', borderRadius: 999, background: '#dcfce7', fontSize: '0.76rem', fontWeight: 700, color: '#15803d', whiteSpace: 'nowrap' }}>WhatsApp</a>
                </div>
              )}
              <button onClick={() => setSelected(null)} aria-label="Close"
                style={{ width: 32, height: 32, borderRadius: 10, border: '1px solid var(--border)', background: '#fff', cursor: 'pointer', fontSize: '0.9rem', color: 'var(--text-muted)', flexShrink: 0, lineHeight: 1 }}>✕</button>
            </div>

            {/* Body */}
            <div style={{ padding: '18px 22px', overflowY: 'auto', flex: 1, minHeight: 0 }}>
              {/* Record a visit — first thing the team needs day-to-day */}
              {!isNew && pp.edit && (
                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 14, padding: '14px 16px', marginBottom: 18 }}>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#15803d', marginBottom: 8 }}>Record a visit</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input type="date" className="input" style={{ width: 160 }} value={newVisitDate} onChange={e => setNewVisitDate(e.target.value)} />
                    <input className="input" style={{ flex: 1, minWidth: 160 }} placeholder="Note (optional)" value={newVisitNote} onChange={e => setNewVisitNote(e.target.value)} />
                    <button className="btn btn-primary" disabled={visitMut.isPending || !newVisitDate}
                      onClick={() => visitMut.mutate({ id: selected.id, visited_on: newVisitDate, note: newVisitNote.trim() || undefined })}>
                      {visitMut.isPending ? 'Saving…' : 'Gardener went ✓'}
                    </button>
                  </div>
                </div>
              )}

              {/* Plan details */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={label}>Customer name *</label>
                  <input className="input" value={form.customer_name || ''} onChange={e => set('customer_name', e.target.value)} />
                </div>
                <div>
                  <label style={label}>Phone</label>
                  <input className="input" value={form.phone || ''} onChange={e => set('phone', e.target.value)} />
                </div>
                <div>
                  <label style={label}>City</label>
                  <input className="input" value={form.city || ''} onChange={e => set('city', e.target.value)} />
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={label}>Address / location</label>
                  <input className="input" value={form.address || ''} onChange={e => set('address', e.target.value)} />
                </div>
                <div>
                  <label style={label}>Visits per month</label>
                  <input className="input" type="number" min={0} value={form.visits_per_month ?? ''} onChange={e => set('visits_per_month', e.target.value)} />
                </div>
                <div>
                  <label style={label}>Plan label (e.g. 4+1)</label>
                  <input className="input" value={form.plan_label || ''} onChange={e => set('plan_label', e.target.value)} />
                </div>
                <div>
                  <label style={label}>Monthly price (₹)</label>
                  <input className="input" type="number" min={0} value={form.price ?? ''} onChange={e => set('price', e.target.value)} />
                </div>
                <div>
                  <label style={label}>Payment note</label>
                  <input className="input" placeholder="full payment / every visit ₹500…" value={form.payment_note || ''} onChange={e => set('payment_note', e.target.value)} />
                </div>
                <div>
                  <label style={label}>Gardener</label>
                  <input className="input" list="mp-gardeners" value={form.gardener_name || ''} onChange={e => set('gardener_name', e.target.value)} />
                  <datalist id="mp-gardeners">{gardeners.map(g => <option key={g} value={g} />)}</datalist>
                </div>
                <div>
                  <label style={label}>Preferred day</label>
                  <input className="input" placeholder="Wednesday" value={form.preferred_day || ''} onChange={e => set('preferred_day', e.target.value)} />
                </div>
                <div>
                  <label style={label}>Compost given</label>
                  <input className="input" placeholder="10KG" value={form.compost || ''} onChange={e => set('compost', e.target.value)} />
                </div>
                <div>
                  <label style={label}>Compost note</label>
                  <input className="input" placeholder="used on 7 Oct…" value={form.compost_note || ''} onChange={e => set('compost_note', e.target.value)} />
                </div>
                <div>
                  <label style={label}>Plan start</label>
                  <input type="date" className="input" value={form.plan_start || ''} onChange={e => set('plan_start', e.target.value)} />
                </div>
                <div>
                  <label style={label}>Status</label>
                  <select className="input" value={form.status || 'active'} onChange={e => set('status', e.target.value)} style={{ cursor: 'pointer' }}>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
                <div>
                  <label style={label}>Next visit date</label>
                  <input type="date" className="input" value={form.next_visit_on || ''} onChange={e => set('next_visit_on', e.target.value)} />
                </div>
                <div>
                  <label style={label}>Next visit note</label>
                  <input className="input" placeholder="customer will call…" value={form.next_visit_note || ''} onChange={e => set('next_visit_note', e.target.value)} />
                </div>
                <div>
                  <label style={label}>Plan renew date</label>
                  <input type="date" className="input" value={form.renew_on || ''} onChange={e => set('renew_on', e.target.value)} />
                </div>
                <div>
                  <label style={label}>Remark</label>
                  <input className="input" value={form.remark || ''} onChange={e => set('remark', e.target.value)} />
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={label}>Feedback</label>
                  <textarea className="input" rows={2} style={{ resize: 'vertical' }} value={form.feedback || ''} onChange={e => set('feedback', e.target.value)} />
                </div>
              </div>

              {/* Visit history */}
              {!isNew && (
                <div style={{ background: 'var(--bg-muted, #f6f7f6)', borderRadius: 14, padding: '14px 16px' }}>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 8 }}>
                    Visit history {selected.visits?.length ? `(${selected.visits.length})` : ''}
                  </div>
                  {visitGroups.length === 0 ? (
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>No visits recorded yet.</div>
                  ) : visitGroups.map(([ym, vs]) => (
                    <div key={ym} style={{ marginBottom: 10 }}>
                      <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-2)', marginBottom: 5 }}>
                        {fmtMonth(ym)} <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>· {vs.length} visit{vs.length > 1 ? 's' : ''}{selected.visits_per_month ? ` of ${selected.visits_per_month}` : ''}</span>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {vs.map(v => (
                          <span key={v.id} title={v.note || ''} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#fff', border: '1px solid var(--border)', borderRadius: 999, padding: '4px 6px 4px 11px', fontSize: '0.78rem', fontWeight: 600 }}>
                            {fmtDate(v.visited_on)}{v.note ? ' *' : ''}
                            {pp.del && <button onClick={() => visitDelMut.mutate({ id: selected.id, visitId: v.id })} title="Remove this visit"
                              style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '0.72rem', padding: '0 4px', lineHeight: 1 }}>✕</button>}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div style={{ padding: '14px 22px', borderTop: '1px solid var(--border)', display: 'flex', gap: 10, background: '#fff', alignItems: 'center' }}>
              {!isNew && pp.del && (
                <button className="btn btn-ghost" style={{ color: '#b91c1c' }}
                  onClick={() => { if (confirm(`Delete ${selected.customer_name}'s plan and all its visit history?`)) deleteMut.mutate(selected.id); }}>
                  Delete
                </button>
              )}
              <button className="btn btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => setSelected(null)}>Close</button>
              {(isNew ? pp.create : pp.edit) && <button className="btn btn-primary" disabled={saveMut.isPending} onClick={savePlan}>
                {saveMut.isPending ? 'Saving…' : isNew ? 'Create plan' : 'Save'}
              </button>}
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
