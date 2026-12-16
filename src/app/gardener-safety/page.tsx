'use client';
// Gardener grievances (policy 11.6: ops → grievance officer → legal forum,
// with acknowledge/resolve deadlines from Gardener Policy) and SOS alerts.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { OpsAPI } from '@/lib/opsApi';
import { usePagePerms } from '@/lib/perms';
import { dtT, titleCase, Badge, Modal, asList } from '@/components/onboarding/shared';

const CATEGORIES = ['payment', 'jobs_dispatch', 'rating_deduction', 'customer_misbehaviour', 'harassment', 'unsafe_situation', 'supervisor_ops', 'kit_tools', 'app_technical', 'other'];
const URGENT = ['harassment', 'unsafe_situation'];
const isPast = (v?: string | null) => !!v && new Date(v).getTime() < Date.now();
const openState = (s: string) => ['open', 'acknowledged', 'in_progress'].includes(s);

function GrievancesTab() {
  const qc = useQueryClient();
  const pp = usePagePerms('operations');
  const [filters, setFilters] = useState({ status: '', level: '', category: '', overdue: false });
  const [openId, setOpenId] = useState<number | null>(null);
  const [f, setF] = useState({ message: '', status: '', resolution: '' });

  const { data, isLoading } = useQuery({
    queryKey: ['gardener-grievances', filters],
    queryFn: () => OpsAPI.grievances({
      status: filters.overdue ? undefined : filters.status || undefined,
      level: filters.level || undefined, category: filters.category || undefined,
      overdue: filters.overdue ? 'true' : undefined,
    }),
    refetchInterval: 60000,
  });
  const rows = asList(data);

  const { data: detail } = useQuery({ queryKey: ['gardener-grievance', openId], queryFn: () => OpsAPI.grievance(openId!), enabled: !!openId });
  const g: any = detail || rows.find((r) => r.id === openId);

  const mut = useMutation({
    mutationFn: () => {
      const body: any = {};
      if (f.message.trim()) body.message = f.message.trim();
      if (f.status) body.status = f.status;
      if (f.resolution.trim() !== (g?.resolution || '')) body.resolution = f.resolution.trim();
      if (['resolved', 'closed'].includes(f.status) && !f.resolution.trim()) throw new Error('A resolution is required to resolve or close');
      if (!Object.keys(body).length) throw new Error('Write a reply, change the status or edit the resolution');
      return OpsAPI.respondGrievance(openId!, body);
    },
    onSuccess: () => {
      toast.success('Grievance updated — the gardener is notified');
      setF({ message: '', status: '', resolution: f.resolution });
      qc.invalidateQueries({ queryKey: ['gardener-grievances'] });
      qc.invalidateQueries({ queryKey: ['gardener-grievance', openId] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const open = (r: any) => { setOpenId(r.id); setF({ message: '', status: '', resolution: r.resolution || '' }); };

  return (
    <>
      <div className="card" style={{ padding: 16, marginBottom: 16, display: 'flex', gap: 14, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Status</label>
          <select className="input" value={filters.status} disabled={filters.overdue} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
            <option value="">All</option>
            {['open', 'acknowledged', 'in_progress', 'resolved', 'closed'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
          </select>
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Level</label>
          <select className="input" value={filters.level} onChange={(e) => setFilters({ ...filters, level: e.target.value })}>
            <option value="">All</option><option value="ops">Ops</option><option value="grievance_officer">Grievance officer</option>
          </select>
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Category</label>
          <select className="input" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
            <option value="">All</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}
          </select>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', paddingBottom: 8 }}>
          <input type="checkbox" checked={filters.overdue} onChange={(e) => setFilters({ ...filters, overdue: e.target.checked })} /> Overdue only
        </label>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead><tr><th>Ticket</th><th>Gardener</th><th>Category</th><th>Subject</th><th>Level</th><th>Status</th><th>Acknowledge by</th><th>Resolve by</th><th /></tr></thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={9} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={9} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>No grievances for this filter.</td></tr>
            ) : rows.map((r) => {
              const ackLate = !r.acknowledged_at && openState(r.status) && isPast(r.ack_due_at);
              const resLate = openState(r.status) && isPast(r.resolve_due_at);
              return (
                <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => open(r)}>
                  <td style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{r.ticket_no}</td>
                  <td><div style={{ fontWeight: 600 }}>{r.gardener?.name || `#${r.gardener_id}`}</div><div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{r.gardener?.phone}</div></td>
                  <td><span className={`badge ${URGENT.includes(r.category) ? 'badge-red' : 'badge-gray'}`}>{titleCase(r.category)}</span></td>
                  <td style={{ maxWidth: 260 }}>{r.subject}</td>
                  <td>{r.level === 'grievance_officer' ? <span className="badge badge-orange">Grievance officer</span> : <span className="badge badge-blue">Ops</span>}</td>
                  <td><Badge s={r.status} /></td>
                  <td style={{ fontSize: '0.76rem', color: ackLate ? '#b91c1c' : undefined, fontWeight: ackLate ? 700 : undefined }}>{r.acknowledged_at ? `Done ${dtT(r.acknowledged_at)}` : dtT(r.ack_due_at)}</td>
                  <td style={{ fontSize: '0.76rem', color: resLate ? '#b91c1c' : undefined, fontWeight: resLate ? 700 : undefined }}>{dtT(r.resolve_due_at)}</td>
                  <td><button className="btn btn-xs btn-ghost">Open</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {openId && g && (
        <Modal title={`${g.ticket_no} — ${g.subject || ''}`} onClose={() => setOpenId(null)} width={680}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
            <Badge s={g.status} />
            <span className={`badge ${URGENT.includes(g.category) ? 'badge-red' : 'badge-gray'}`}>{titleCase(g.category)}</span>
            <span className="badge badge-blue">{g.level === 'grievance_officer' ? 'Grievance officer' : 'Ops'}</span>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{g.gardener?.name} · {g.gardener?.phone}</span>
          </div>
          {g.booking_id && <p style={{ fontSize: '0.78rem', marginBottom: 8 }}>Booking #{g.booking_id}</p>}
          <div style={{ background: 'var(--bg-subtle, #f8fafc)', borderRadius: 8, padding: 10, fontSize: '0.84rem', whiteSpace: 'pre-wrap', marginBottom: 12 }}>{g.description}</div>
          <div style={{ maxHeight: 260, overflow: 'auto', marginBottom: 12 }}>
            {asList(g.messages).map((m: any, i: number) => {
              const mine = m.role !== 'gardener';
              return (
                <div key={i} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start', marginBottom: 6 }}>
                  <div style={{ maxWidth: '80%', background: mine ? '#ecfdf5' : '#f1f5f9', borderRadius: 8, padding: '6px 10px', fontSize: '0.82rem' }}>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginBottom: 2 }}>{m.name || titleCase(m.role)} · {dtT(m.at)}</div>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{m.message}</div>
                  </div>
                </div>
              );
            })}
          </div>
          {pp.edit && <>
          <div className="form-group"><label>Reply to the gardener</label><textarea className="input" rows={3} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></div>
          <div className="form-row">
            <div className="form-group">
              <label>Change status</label>
              <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                <option value="">— keep {titleCase(g.status)} —</option>
                {['acknowledged', 'in_progress', 'resolved', 'closed'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
              </select>
            </div>
          </div>
          <div className="form-group"><label>Resolution{['resolved', 'closed'].includes(f.status) ? ' (required)' : ''}</label><textarea className="input" rows={2} value={f.resolution} onChange={(e) => setF({ ...f, resolution: e.target.value })} /></div>
          <button className="btn btn-primary" disabled={mut.isPending} onClick={() => mut.mutate()}>{mut.isPending ? 'Saving…' : 'Send update'}</button>
          </>}
        </Modal>
      )}
    </>
  );
}

function SosTab() {
  const qc = useQueryClient();
  const pp = usePagePerms('operations');
  const [status, setStatus] = useState('');
  const [resolve, setResolve] = useState<any>(null);
  const [note, setNote] = useState('');

  const { data, isLoading } = useQuery({ queryKey: ['gardener-sos', status], queryFn: () => OpsAPI.sos({ status: status || undefined }), refetchInterval: 20000 });
  const rows = asList(data);
  const refresh = () => qc.invalidateQueries({ queryKey: ['gardener-sos'] });

  const ackMut = useMutation({ mutationFn: (id: number) => OpsAPI.ackSos(id), onSuccess: () => { toast.success('Acknowledged — the gardener is told ops is on it'); refresh(); }, onError: (e: any) => toast.error(e.message) });
  const resMut = useMutation({
    mutationFn: () => { if (note.trim().length < 3) throw new Error('A resolution note is required'); return OpsAPI.resolveSos(resolve.id, note.trim()); },
    onSuccess: () => { toast.success('SOS resolved'); setResolve(null); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <>
      <div className="card" style={{ padding: 16, marginBottom: 16, display: 'flex', gap: 14, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Status</label>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option><option value="open">Open</option><option value="acknowledged">Acknowledged</option><option value="resolved">Resolved</option>
          </select>
        </div>
        <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0, flex: 1, minWidth: 240 }}>Refreshes every 20 seconds. Call the gardener first, then acknowledge so the app tells them help is coming.</p>
      </div>
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead><tr><th>#</th><th>Raised</th><th>Gardener</th><th>Booking</th><th>Location</th><th>Note</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={8} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>No SOS alerts.</td></tr>
            ) : rows.map((a) => (
              <tr key={a.id} style={a.status === 'open' ? { background: '#fef2f2' } : undefined}>
                <td>{a.id}</td>
                <td style={{ fontSize: '0.78rem' }}>{dtT(a.created_at || a.createdAt)}</td>
                <td><div style={{ fontWeight: 600 }}>{a.gardener?.name || `#${a.gardener_id}`}</div>{a.gardener?.phone && <a href={`tel:${a.gardener.phone}`} style={{ fontSize: '0.74rem' }}>{a.gardener.phone}</a>}</td>
                <td>{a.booking_id ? `#${a.booking_id}` : '—'}</td>
                <td style={{ fontSize: '0.76rem' }}>
                  {a.latitude != null && a.longitude != null ? (
                    <a href={`https://www.google.com/maps?q=${a.latitude},${a.longitude}`} target="_blank" rel="noreferrer">Open map</a>
                  ) : '—'}
                  {a.accuracy_m != null && <div style={{ color: 'var(--text-muted)' }}>±{Math.round(a.accuracy_m)} m</div>}
                </td>
                <td style={{ fontSize: '0.78rem', maxWidth: 240 }}>{a.note || '—'}{a.resolution_note && <div style={{ color: 'var(--text-muted)' }}>Resolved: {a.resolution_note}</div>}</td>
                <td><Badge s={a.status} /></td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    {a.status === 'open' && pp.edit && <button className="btn btn-xs btn-primary" disabled={ackMut.isPending} onClick={() => ackMut.mutate(a.id)}>Acknowledge</button>}
                    {a.status !== 'resolved' && pp.edit && <button className="btn btn-xs btn-outline" onClick={() => { setResolve(a); setNote(''); }}>Resolve</button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {resolve && (
        <Modal title={`Resolve SOS #${resolve.id} — ${resolve.gardener?.name || ''}`} onClose={() => setResolve(null)}>
          <div className="form-group"><label>What happened and what was done</label><textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <button className="btn btn-primary" disabled={resMut.isPending} onClick={() => resMut.mutate()}>{resMut.isPending ? 'Saving…' : 'Resolve'}</button>
        </Modal>
      )}
    </>
  );
}

export default function GardenerSafetyPage() {
  const [tab, setTab] = useState<'grievances' | 'sos'>('sos');
  const { data: openSos } = useQuery({ queryKey: ['gardener-sos', 'open'], queryFn: () => OpsAPI.sos({ status: 'open' }), refetchInterval: 20000 });
  const openCount = asList(openSos).length;
  return (
    <AdminLayout>
      <div style={{ marginBottom: 20 }}>
        <h1 className="page-title" style={{ marginBottom: 4 }}>Gardener Safety &amp; Grievances</h1>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>SOS alerts and grievances raised in the gardener app. Deadlines come from the Onboarding keys on Gardener Policy.</p>
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <button className={`btn btn-sm ${tab === 'sos' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('sos')}>SOS{openCount ? ` (${openCount} open)` : ''}</button>
        <button className={`btn btn-sm ${tab === 'grievances' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('grievances')}>Grievances</button>
      </div>
      {tab === 'sos' ? <SosTab /> : <GrievancesTab />}
    </AdminLayout>
  );
}
