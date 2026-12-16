'use client';
// Ops tasks: the follow-up queue raised by the system (low ratings, visit
// disputes/reviews, missing checkouts, converted customer requests) or by ops.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import VisitReportModal from '@/components/visits/VisitReportModal';
import { OpsAPI } from '@/lib/opsApi';
import { usePagePerms } from '@/lib/perms';
import { OPS_TASK_TYPES, OPS_TASK_STATUSES, titleCase, dt, fmtIST } from '@/components/visits/shared';

const STATUS_CLS: Record<string, string> = { open: 'badge-gold', in_progress: 'badge-blue', done: 'badge-green', cancelled: 'badge-gray' };
const blank = { type: 'other', title: '', description: '', due_date: '', booking_id: '' };
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

export default function OpsTasksPage() {
  const qc = useQueryClient();
  const pp = usePagePerms('operations');
  const [status, setStatus] = useState('open,in_progress');
  const [type, setType] = useState('');
  const [viewer, setViewer] = useState<any>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const [edit, setEdit] = useState<any>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['ops-tasks', status, type],
    queryFn: () => OpsAPI.opsTasks({ status: status || undefined, type: type || undefined }),
  });
  const rows: any[] = Array.isArray(data) ? data : [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['ops-tasks'] });

  const createMut = useMutation({
    mutationFn: () => {
      if (!form.title.trim()) throw new Error('Title is required');
      return OpsAPI.createOpsTask({
        type: form.type, title: form.title.trim(),
        ...(form.description.trim() ? { description: form.description.trim() } : {}),
        ...(form.due_date ? { due_date: form.due_date } : {}),
        ...(form.booking_id ? { booking_id: Number(form.booking_id) } : {}),
      });
    },
    onSuccess: () => { toast.success('Task created'); setCreateOpen(false); setForm(blank); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const updMut = useMutation({
    mutationFn: ({ id, body }: { id: number; body: any }) => OpsAPI.updateOpsTask(id, body),
    onSuccess: () => { toast.success('Task updated'); setEdit(null); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <AdminLayout>
      <div style={{ marginBottom: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="page-title" style={{ marginBottom: 4 }}>Ops Tasks</h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Follow-ups from low ratings, disputed or flagged visits, missing checkouts and customer requests.</p>
        </div>
        {pp.create && <button className="btn btn-primary" onClick={() => { setForm(blank); setCreateOpen(true); }}>New task</button>}
      </div>

      <div className="card" style={{ padding: 16, marginBottom: 16, display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Status</label>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="open,in_progress">Open + in progress</option>
            <option value="">All</option>
            {OPS_TASK_STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
          </select>
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Type</label>
          <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All</option>
            {OPS_TASK_TYPES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}
          </select>
        </div>
        <span className="badge badge-gray" style={{ padding: '8px 14px' }}>{rows.length} task{rows.length === 1 ? '' : 's'}</span>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead><tr><th>#</th><th>Type</th><th>Task</th><th>Booking</th><th>Customer</th><th>Gardener</th><th>Due</th><th>Status</th><th>Created</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>
            {isLoading ? (
              Array(4).fill(0).map((_, i) => <tr key={i}>{Array(10).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 18, width: '80%' }} /></td>)}</tr>)
            ) : rows.length === 0 ? (
              <tr><td colSpan={10} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>No tasks for this filter.</td></tr>
            ) : rows.map((t) => {
              const overdue = t.due_date && String(t.due_date).slice(0, 10) < today() && !['done', 'cancelled'].includes(t.status);
              return (
                <tr key={t.id}>
                  <td style={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>{t.id}</td>
                  <td><span className="badge badge-outline">{titleCase(t.type)}</span></td>
                  <td style={{ maxWidth: 320 }}>
                    <div style={{ fontWeight: 600 }}>{t.title}</div>
                    {t.description && <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', whiteSpace: 'pre-line' }}>{t.description}</div>}
                    {t.resolution_note && <div style={{ fontSize: '0.74rem', color: 'var(--forest)', marginTop: 2 }}>Resolution: {t.resolution_note}</div>}
                  </td>
                  <td>
                    {t.booking ? (
                      <button className="btn btn-xs btn-ghost" style={{ fontFamily: 'monospace' }} onClick={() => setViewer({ id: t.booking.id, booking_number: t.booking.booking_number, customer: t.customer, gardener: t.gardener })}>
                        {t.booking.booking_number}
                      </button>
                    ) : '—'}
                  </td>
                  <td style={{ fontSize: '0.8rem' }}>{t.customer ? <>{t.customer.name}<div style={{ color: 'var(--text-muted)' }}>{t.customer.phone}</div></> : '—'}</td>
                  <td style={{ fontSize: '0.8rem' }}>{t.gardener ? <>{t.gardener.name}<div style={{ color: 'var(--text-muted)' }}>{t.gardener.phone}</div></> : '—'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{t.due_date ? dt(t.due_date) : '—'}{overdue && <div><span className="badge badge-red" style={{ fontSize: '0.62rem' }}>Overdue</span></div>}</td>
                  <td><span className={`badge ${STATUS_CLS[t.status] || 'badge-gray'}`}>{titleCase(t.status)}</span></td>
                  <td style={{ fontSize: '0.75rem', whiteSpace: 'nowrap' }}>{fmtIST(t.created_at || t.createdAt)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      {t.status === 'open' && pp.edit && <button className="btn btn-xs btn-ghost" disabled={updMut.isPending} onClick={() => updMut.mutate({ id: t.id, body: { status: 'in_progress' } })}>Start</button>}
                      {pp.edit && <button className="btn btn-xs btn-outline" onClick={() => setEdit({ id: t.id, title: t.title, status: t.status, due_date: t.due_date ? String(t.due_date).slice(0, 10) : '', resolution_note: t.resolution_note || '' })}>Update</button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {createOpen && pp.create && (
        <div className="modal-overlay" onClick={() => setCreateOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 500 }}>
            <div className="modal-header"><h3>New ops task</h3><button className="modal-close" aria-label="Close" onClick={() => setCreateOpen(false)}>✕</button></div>
            <div className="modal-body">
              <div className="form-row">
                <div className="form-group">
                  <label>Type</label>
                  <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                    {OPS_TASK_TYPES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}
                  </select>
                </div>
                <div className="form-group"><label>Due date</label><input type="date" className="input" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></div>
              </div>
              <div className="form-group"><label>Title</label><input className="input" value={form.title} maxLength={200} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
              <div className="form-group"><label>Description</label><textarea className="input" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
              <div className="form-group"><label>Booking ID (optional)</label><input type="number" className="input" value={form.booking_id} onChange={(e) => setForm({ ...form, booking_id: e.target.value })} /></div>
              <button className="btn btn-primary" disabled={createMut.isPending} onClick={() => createMut.mutate()}>{createMut.isPending ? 'Creating…' : 'Create task'}</button>
            </div>
          </div>
        </div>
      )}

      {edit && pp.edit && (
        <div className="modal-overlay" onClick={() => setEdit(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="modal-header"><h3>Update task #{edit.id}</h3><button className="modal-close" aria-label="Close" onClick={() => setEdit(null)}>✕</button></div>
            <div className="modal-body">
              <p style={{ fontSize: '0.84rem', marginBottom: 12, fontWeight: 600 }}>{edit.title}</p>
              <div className="form-row">
                <div className="form-group">
                  <label>Status</label>
                  <select className="input" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>
                    {OPS_TASK_STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
                  </select>
                </div>
                <div className="form-group"><label>Due date</label><input type="date" className="input" value={edit.due_date} onChange={(e) => setEdit({ ...edit, due_date: e.target.value })} /></div>
              </div>
              <div className="form-group">
                <label>Resolution note{['done', 'cancelled'].includes(edit.status) ? ' (required to close)' : ''}</label>
                <textarea className="input" rows={3} value={edit.resolution_note} onChange={(e) => setEdit({ ...edit, resolution_note: e.target.value })} />
              </div>
              <button className="btn btn-primary" disabled={updMut.isPending} onClick={() => {
                if (['done', 'cancelled'].includes(edit.status) && !edit.resolution_note.trim()) { toast.error('Add a resolution note to close the task'); return; }
                updMut.mutate({ id: edit.id, body: { status: edit.status, due_date: edit.due_date || null, resolution_note: edit.resolution_note.trim() } });
              }}>{updMut.isPending ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}

      {viewer && <VisitReportModal visit={viewer} onClose={() => setViewer(null)} />}
    </AdminLayout>
  );
}
