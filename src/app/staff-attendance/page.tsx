'use client';
// Staff Attendance — Super Admin + Business Manager only (team_attendance
// module; AdminLayout blocks other roles). Everyone else only has the
// check-in/out pill in the header.
import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { usePagePerms } from '@/lib/perms';

type Row = {
  id: number; user_id: number; user_name: string | null; user_role: string | null;
  work_date: string; check_in: string | null; check_out: string | null;
  note: string | null; edited_by_name: string | null;
};
type PanelUser = { id: number; name: string | null; role: string };

const ROLE_LABEL: Record<string, string> = {
  admin: 'Super Admin', business: 'Business Manager', supervisor: 'Operations', accounts: 'Accounting', sales: 'Sales', hr: 'HR',
};

const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
const fmtT = (v?: string | null) => (v ? new Date(v).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—');
const fmtD = (v: string) => new Date(`${v}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', weekday: 'short' });
const hoursBetween = (a?: string | null, b?: string | null) => {
  if (!a || !b) return null;
  const ms = new Date(b).getTime() - new Date(a).getTime();
  if (!(ms > 0)) return null;
  const h = Math.floor(ms / 3_600_000), m = Math.round((ms % 3_600_000) / 60_000);
  return `${h}h ${String(m).padStart(2, '0')}m`;
};
// ISO datetime → value for <input type="datetime-local"> (local clock).
const toLocalInput = (v?: string | null) => {
  if (!v) return '';
  const d = new Date(v);
  return `${iso(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export default function StaffAttendancePage() {
  const qc = useQueryClient();
  const pp = usePagePerms('team_attendance');
  const todayStr = iso(new Date());
  const [preset, setPreset] = useState<'today' | '7d' | 'month' | 'custom'>('today');
  const [fromCustom, setFromCustom] = useState(todayStr);
  const [toCustom, setToCustom] = useState(todayStr);
  const [person, setPerson] = useState('all');
  const [editing, setEditing] = useState<Row | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<{ user_id?: number; work_date: string; check_in: string; check_out: string; note: string }>({ work_date: todayStr, check_in: '', check_out: '', note: '' });

  const { from, to } = useMemo(() => {
    const now = new Date();
    if (preset === '7d') { const d = new Date(now); d.setDate(d.getDate() - 6); return { from: iso(d), to: todayStr }; }
    if (preset === 'month') return { from: `${todayStr.slice(0, 7)}-01`, to: todayStr };
    if (preset === 'custom') return { from: fromCustom || todayStr, to: toCustom || todayStr };
    return { from: todayStr, to: todayStr };
  }, [preset, fromCustom, toCustom, todayStr]);

  const { data, isLoading } = useQuery({
    queryKey: ['staff-attendance', from, to],
    queryFn: () => AdminAPI.staffAttendance(from, to),
    refetchInterval: 60_000,
  });
  const rows: Row[] = (data as any)?.rows || [];
  const users: PanelUser[] = (data as any)?.users || [];
  const serverToday: string = (data as any)?.today || todayStr;

  const filtered = useMemo(
    () => rows.filter(r => person === 'all' || r.user_name === person),
    [rows, person],
  );

  const todayRows = rows.filter(r => r.work_date === serverToday);
  const inToday = todayRows.filter(r => r.check_in);
  const rangeIncludesToday = from <= serverToday && serverToday <= to;
  const absentToday = rangeIncludesToday
    ? users.filter(u => !todayRows.some(r => r.user_id === u.id && r.check_in))
    : [];

  const saveMut = useMutation({
    mutationFn: (p: { id?: number; body: any }) =>
      p.id ? AdminAPI.updateStaffAttendance(p.id, p.body) : AdminAPI.addStaffAttendance(p.body),
    onSuccess: () => { toast.success('Saved'); setEditing(null); setAdding(false); qc.invalidateQueries({ queryKey: ['staff-attendance'] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const openEdit = (r: Row) => {
    setEditing(r);
    setForm({ user_id: r.user_id, work_date: r.work_date, check_in: toLocalInput(r.check_in), check_out: toLocalInput(r.check_out), note: r.note || '' });
  };
  const openAdd = () => {
    setAdding(true);
    setForm({ user_id: users[0]?.id, work_date: todayStr, check_in: '', check_out: '', note: '' });
  };
  const submit = () => {
    const body: any = {
      check_in: form.check_in ? new Date(form.check_in).toISOString() : null,
      check_out: form.check_out ? new Date(form.check_out).toISOString() : null,
      note: form.note.trim() || null,
    };
    if (editing) return saveMut.mutate({ id: editing.id, body });
    if (!form.user_id) return toast.error('Pick a staff member');
    saveMut.mutate({ body: { ...body, user_id: form.user_id, work_date: form.work_date } });
  };

  const downloadCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      ['Date', 'Staff', 'Role', 'Check in', 'Check out', 'Hours', 'Note', 'Corrected by'].map(esc).join(','),
      ...filtered.map(r => [
        r.work_date, r.user_name || '', ROLE_LABEL[r.user_role || ''] || r.user_role || '',
        fmtT(r.check_in), fmtT(r.check_out), hoursBetween(r.check_in, r.check_out) || '',
        r.note || '', r.edited_by_name || '',
      ].map(esc).join(',')),
    ];
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `gkm-staff-attendance_${from}_to_${to}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(a.href);
  };

  const card: React.CSSProperties = { background: '#fff', borderRadius: 20, border: '1px solid var(--border)' };
  const modalOpen = editing || adding;

  return (
    <AdminLayout>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
        <div>
          <h1 className="page-title">Staff Attendance</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: 4 }}>
            Check-ins from the panel header, one entry per person per day. You can correct an entry or add one for someone who forgot.
          </p>
        </div>
        {pp.create && <button className="btn btn-primary" onClick={openAdd}>+ Add entry</button>}
      </div>

      {/* Range + filters */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        {([['today', 'Today'], ['7d', 'Last 7 days'], ['month', 'This month'], ['custom', 'Custom']] as const).map(([k, label]) => (
          <button key={k} className={`btn btn-sm ${preset === k ? 'btn-primary' : 'btn-outline'}`} onClick={() => setPreset(k)}>{label}</button>
        ))}
        {preset === 'custom' && (
          <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="date" className="input" style={{ padding: '6px 10px', width: 150 }} value={fromCustom} max={toCustom || undefined} onChange={e => setFromCustom(e.target.value)} />
            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>to</span>
            <input type="date" className="input" style={{ padding: '6px 10px', width: 150 }} value={toCustom} min={fromCustom || undefined} onChange={e => setToCustom(e.target.value)} />
          </span>
        )}
        <select className="input" style={{ marginLeft: 'auto', width: 200, cursor: 'pointer' }} value={person} onChange={e => setPerson(e.target.value)}>
          <option value="all">Everyone</option>
          {users.map(u => u.name && <option key={u.id} value={u.name}>{u.name}</option>)}
        </select>
        {pp.export && <button className="btn btn-sm btn-outline" onClick={downloadCsv} disabled={filtered.length === 0}>⬇ Download CSV</button>}
      </div>

      {/* Today at a glance */}
      {rangeIncludesToday && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginBottom: 14 }}>
          {[
            { label: 'Checked in today', value: inToday.length, color: '#15803d' },
            { label: 'Not in yet', value: absentToday.length, color: absentToday.length ? '#b45309' : 'var(--text-muted)' },
            { label: 'Checked out', value: todayRows.filter(r => r.check_out).length, color: 'var(--text)' },
          ].map(k => (
            <div key={k.label} style={{ ...card, padding: '14px 18px' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>{k.label}</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: k.color, marginTop: 2 }}>{k.value}</div>
            </div>
          ))}
        </div>
      )}
      {rangeIncludesToday && absentToday.length > 0 && (
        <div style={{ ...card, padding: '12px 18px', marginBottom: 14, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#b45309' }}>Not checked in today:</span>
          {absentToday.map(u => (
            <span key={u.id} style={{ fontSize: '0.75rem', fontWeight: 600, padding: '3px 10px', borderRadius: 999, background: '#fef3c7', color: '#b45309' }}>
              {u.name || `#${u.id}`} · {ROLE_LABEL[u.role] || u.role}
            </span>
          ))}
        </div>
      )}

      {/* Table */}
      <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: 'var(--bg-muted, #f6f7f6)', textAlign: 'left' }}>
                {['Date', 'Staff', 'Role', 'Check in', 'Check out', 'Hours', 'Note', ''].map(h => (
                  <th key={h} style={{ padding: '11px 14px', fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={8} style={{ padding: 30, textAlign: 'center', color: 'var(--text-muted)' }}>Loading…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={8} style={{ padding: 30, textAlign: 'center', color: 'var(--text-muted)' }}>No attendance entries in this range.</td></tr>
              ) : filtered.map(r => (
                <tr key={r.id} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>{fmtD(r.work_date)}</td>
                  <td style={{ padding: '10px 14px', fontWeight: 600 }}>{r.user_name || `#${r.user_id}`}</td>
                  <td style={{ padding: '10px 14px', color: 'var(--text-muted)' }}>{ROLE_LABEL[r.user_role || ''] || r.user_role || '—'}</td>
                  <td style={{ padding: '10px 14px' }}>{fmtT(r.check_in)}</td>
                  <td style={{ padding: '10px 14px' }}>{r.check_in && !r.check_out && r.work_date === serverToday
                    ? <span style={{ color: '#b45309', fontWeight: 700 }}>still in</span> : fmtT(r.check_out)}</td>
                  <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>{hoursBetween(r.check_in, r.check_out) || '—'}</td>
                  <td style={{ padding: '10px 14px', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.note || undefined}>
                    {r.note || ''}{r.edited_by_name && <span style={{ marginLeft: 6, fontSize: '0.68rem', color: 'var(--text-muted)' }} title={`Corrected by ${r.edited_by_name}`}>✎ {r.edited_by_name}</span>}
                  </td>
                  <td style={{ padding: '10px 14px', textAlign: 'right' }}>
                    {pp.edit && <button className="btn btn-sm btn-outline" onClick={() => openEdit(r)}>Edit</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit / Add modal */}
      {modalOpen && (
        <div className="modal-overlay" onClick={() => { setEditing(null); setAdding(false); }}>
          <div className="modal-box" onClick={e => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h3>{editing ? `${editing.user_name || 'Entry'} · ${fmtD(editing.work_date)}` : 'Add attendance entry'}</h3>
              <button className="modal-close" onClick={() => { setEditing(null); setAdding(false); }}>✕</button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {adding && (
                <>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>Staff member</label>
                    <select className="input" value={form.user_id ?? ''} onChange={e => setForm(f => ({ ...f, user_id: +e.target.value }))}>
                      {users.map(u => <option key={u.id} value={u.id}>{u.name || `#${u.id}`} · {ROLE_LABEL[u.role] || u.role}</option>)}
                    </select>
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>Date</label>
                    <input type="date" className="input" value={form.work_date} max={todayStr} onChange={e => setForm(f => ({ ...f, work_date: e.target.value }))} />
                  </div>
                </>
              )}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Check in</label>
                <input type="datetime-local" className="input" value={form.check_in} onChange={e => setForm(f => ({ ...f, check_in: e.target.value }))} />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Check out (leave empty if still in / absent)</label>
                <input type="datetime-local" className="input" value={form.check_out} onChange={e => setForm(f => ({ ...f, check_out: e.target.value }))} />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Note</label>
                <input className="input" placeholder="e.g. forgot to check in, on field visit…" value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} />
              </div>
              <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', margin: 0 }}>
                Corrections are stamped with your name so everyone can see the entry was edited.
              </p>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => { setEditing(null); setAdding(false); }}>Cancel</button>
              <button className="btn btn-primary" onClick={submit} disabled={saveMut.isPending}>{saveMut.isPending ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
