'use client';
// Customer Requests: add-on work raised by customers (or gardeners on their
// behalf) with a quote workflow — requested → acknowledged → quoted →
// approved/rejected (customer decides in the app) → completed.
import { Fragment, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { usePagePerms } from '@/lib/perms';
import { OpsAPI } from '@/lib/opsApi';

const CATEGORIES = ['flowers', 'pots_planters', 'plant_stands', 'new_plants', 'soil_compost',
  'repotting', 'pest_control', 'garden_lawn_work', 'balcony_terrace_setup', 'other'];
const STATUSES = ['requested', 'acknowledged', 'quoted', 'approved', 'completed', 'rejected'];

const STATUS_BADGE: Record<string, string> = {
  requested: 'badge-blue', acknowledged: 'badge-gold', quoted: 'badge-orange',
  approved: 'badge-forest', completed: 'badge-green', rejected: 'badge-red',
};

const titleCase = (s?: string) => (s || '').split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const inr = (paise: number) => '₹' + ((paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const dt = (v?: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const dtT = (v?: string | null) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export default function CustomerRequestsPage() {
  const qc = useQueryClient();
  // Every action (acknowledge / quote / complete / reject) is PATCH → edit.
  const pp = usePagePerms('operations');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [expanded, setExpanded] = useState<number | null>(null);
  const [quoteModal, setQuoteModal] = useState<any>(null); // the request being quoted
  const [quoteRupees, setQuoteRupees] = useState('');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [convertModal, setConvertModal] = useState<{ r: any; to: 'lead' | 'task' } | null>(null);
  const [convForm, setConvForm] = useState({ note: '', due_date: '', assigned_to_name: '' });

  const { data, isLoading } = useQuery({
    queryKey: ['customer-requests', status, category],
    queryFn: () => AdminAPI.customerRequests({ status: status || undefined, category: category || undefined }),
  });
  const rows: any[] = Array.isArray(data) ? data : (data as any)?.data ?? [];

  const updateMut = useMutation({
    mutationFn: ({ id, body }: { id: number; body: any }) => AdminAPI.updateCustomerRequest(id, body),
    onSuccess: (r: any) => {
      toast.success(r?.message || 'Request updated');
      setQuoteModal(null); setQuoteRupees(''); setQuoteNotes('');
      qc.invalidateQueries({ queryKey: ['customer-requests'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  // Hand the request to sales (lead) or ops (task); each target once only.
  const convertMut = useMutation({
    mutationFn: () => OpsAPI.convertCustomerRequest(convertModal!.r.id, {
      to: convertModal!.to,
      ...(convForm.note.trim() ? { note: convForm.note.trim() } : {}),
      ...(convertModal!.to === 'task' && convForm.due_date ? { due_date: convForm.due_date } : {}),
      ...(convertModal!.to === 'lead' && convForm.assigned_to_name.trim() ? { assigned_to_name: convForm.assigned_to_name.trim() } : {}),
    }),
    onSuccess: (d: any) => {
      toast.success(d?.lead ? `Converted to lead #${d.lead.id}` : d?.task ? `Converted to task #${d.task.id}` : 'Converted');
      setConvertModal(null);
      qc.invalidateQueries({ queryKey: ['customer-requests'] });
    },
    onError: (e: any) => toast.error(e.message),
  });
  const openConvert = (r: any, to: 'lead' | 'task') => { setConvertModal({ r, to }); setConvForm({ note: '', due_date: '', assigned_to_name: '' }); };

  const act = (r: any, newStatus: string, confirmMsg: string, extra: any = {}) => {
    if (!confirm(confirmMsg)) return;
    updateMut.mutate({ id: r.id, body: { status: newStatus, ...extra } });
  };

  const reject = (r: any) => {
    const note = window.prompt(`Reject request #${r.id} (${titleCase(r.category)})? The customer is notified.\nReason (optional, saved as admin notes):`);
    if (note === null) return;
    updateMut.mutate({ id: r.id, body: { status: 'rejected', ...(note.trim() ? { admin_notes: note.trim() } : {}) } });
  };

  const submitQuote = () => {
    const n = Number(quoteRupees);
    if (!Number.isFinite(n) || n <= 0) { toast.error('Enter a quote amount in ₹ (greater than 0)'); return; }
    updateMut.mutate({
      id: quoteModal.id,
      body: {
        status: 'quoted',
        quote_amount_paise: Math.round(n * 100),
        ...(quoteNotes.trim() ? { admin_notes: quoteNotes.trim() } : {}),
      },
    });
  };

  const actions = (r: any) => {
    const btns: JSX.Element[] = [];
    if (!pp.edit) return btns;
    if (r.status === 'requested') {
      btns.push(
        <button key="ack" className="btn btn-xs btn-outline" disabled={updateMut.isPending}
          onClick={(e) => { e.stopPropagation(); act(r, 'acknowledged', `Acknowledge request #${r.id}? The customer is told you're working on it.`); }}>
          Acknowledge
        </button>
      );
    }
    if (['requested', 'acknowledged'].includes(r.status)) {
      btns.push(
        <button key="quote" className="btn btn-xs btn-primary" disabled={updateMut.isPending}
          onClick={(e) => { e.stopPropagation(); setQuoteModal(r); setQuoteRupees(r.quote_amount_paise ? String(r.quote_amount_paise / 100) : ''); setQuoteNotes(''); }}>
          Quote
        </button>
      );
    }
    if (r.status === 'approved') {
      btns.push(
        <button key="done" className="btn btn-xs btn-primary" disabled={updateMut.isPending}
          onClick={(e) => { e.stopPropagation(); act(r, 'completed', `Mark request #${r.id} completed? The customer is notified.`); }}>
          Mark Completed
        </button>
      );
    }
    if (!r.lead_id) {
      btns.push(
        <button key="lead" className="btn btn-xs btn-ghost" onClick={(e) => { e.stopPropagation(); openConvert(r, 'lead'); }}>To lead</button>
      );
    }
    if (!r.task_id) {
      btns.push(
        <button key="task" className="btn btn-xs btn-ghost" onClick={(e) => { e.stopPropagation(); openConvert(r, 'task'); }}>To task</button>
      );
    }
    if (!['completed', 'rejected'].includes(r.status)) {
      btns.push(
        <button key="rej" className="btn btn-xs btn-danger-ghost" disabled={updateMut.isPending}
          onClick={(e) => { e.stopPropagation(); reject(r); }}>
          Reject
        </button>
      );
    }
    return btns;
  };

  return (
    <AdminLayout>
      <div style={{ marginBottom: 24 }}>
        <h1 className="page-title" style={{ marginBottom: 4 }}>Customer Requests</h1>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          Add-on work requested by customers. Quote it here; the customer approves or rejects the quote in their app.
        </p>
      </div>

      <div className="card" style={{ padding: 16, marginBottom: 16, display: 'flex', alignItems: 'flex-end', gap: 14, flexWrap: 'wrap' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Status</label>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            {STATUSES.map(s => <option key={s} value={s}>{titleCase(s)}</option>)}
          </select>
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Category</label>
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All</option>
            {CATEGORIES.map(c => <option key={c} value={c}>{titleCase(c)}</option>)}
          </select>
        </div>
        <span className="badge badge-gray" style={{ padding: '8px 14px', marginLeft: 'auto' }}>
          {rows.length} request{rows.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Booking</th>
              <th>Category</th>
              <th>Details</th>
              <th>Quote</th>
              <th>Status</th>
              <th>Raised</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              Array(4).fill(0).map((_, i) => (
                <tr key={i}>{Array(8).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 18, width: '80%' }} /></td>)}</tr>
              ))
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                No customer requests{status || category ? ' match these filters' : ' yet'}.
              </td></tr>
            ) : rows.map((r: any) => (
              <Fragment key={r.id}>
                <tr onClick={() => setExpanded(expanded === r.id ? null : r.id)} style={{ cursor: 'pointer' }}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{r.customer?.name || `#${r.customer_id}`}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{r.customer?.phone}</div>
                  </td>
                  <td>
                    {r.booking
                      ? <>
                          <div style={{ fontFamily: 'monospace', fontWeight: 600 }}>{r.booking.booking_number}</div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{dt(r.booking.scheduled_date)}</div>
                        </>
                      : <span style={{ color: 'var(--text-faint)' }}>—</span>}
                  </td>
                  <td><span className="badge badge-outline">{titleCase(r.category)}</span></td>
                  <td style={{ maxWidth: 240, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--text-muted)' }} title={r.details}>
                    {r.details || '—'}
                  </td>
                  <td style={{ fontWeight: 600 }}>{r.quote_amount_paise ? inr(r.quote_amount_paise) : <span style={{ color: 'var(--text-faint)' }}>—</span>}</td>
                  <td>
                    <span className={`badge ${STATUS_BADGE[r.status] || 'badge-gray'}`}>{titleCase(r.status)}</span>
                    {(r.lead_id || r.task_id) && (
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 2 }}>
                        {[r.lead_id && `Lead #${r.lead_id}`, r.task_id && `Task #${r.task_id}`].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </td>
                  <td style={{ fontSize: '0.78rem' }}>{dt(r.created_at)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>{actions(r)}</div>
                  </td>
                </tr>
                {expanded === r.id && (
                  <tr>
                    <td colSpan={8} style={{ background: 'var(--bg)', padding: '14px 24px' }}>
                      <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                        <div style={{ minWidth: 260, flex: 1 }}>
                          <h4 style={{ fontSize: '0.8rem', marginBottom: 6 }}>Details</h4>
                          <p style={{ fontSize: '0.82rem', whiteSpace: 'pre-wrap', marginBottom: 10 }}>{r.details || '—'}</p>
                          {r.admin_notes && (
                            <>
                              <h4 style={{ fontSize: '0.8rem', marginBottom: 6 }}>Admin notes</h4>
                              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{r.admin_notes}</p>
                            </>
                          )}
                          {r.created_role === 'gardener' && (
                            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 8 }}>
                              Raised by the gardener on the customer&apos;s behalf.
                            </p>
                          )}
                        </div>
                        <div style={{ minWidth: 260 }}>
                          <h4 style={{ fontSize: '0.8rem', marginBottom: 8 }}>Status history</h4>
                          {Array.isArray(r.status_history) && r.status_history.length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                              {r.status_history.map((h: any, i: number) => (
                                <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                                    <span style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--forest)', marginTop: 5, flexShrink: 0 }} />
                                    {i < r.status_history.length - 1 && <span style={{ width: 2, flex: 1, minHeight: 18, background: 'var(--border)' }} />}
                                  </div>
                                  <div style={{ paddingBottom: 10 }}>
                                    <span className={`badge ${STATUS_BADGE[h.status] || 'badge-gray'}`}>{titleCase(h.status)}</span>
                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>{dtT(h.at)}</div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No history recorded.</p>}
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {/* Quote modal */}
      {quoteModal && (
        <div className="modal-overlay" onClick={() => setQuoteModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h3>Quote — {titleCase(quoteModal.category)} for {quoteModal.customer?.name || `#${quoteModal.customer_id}`}</h3>
              <button className="modal-close" aria-label="Close" onClick={() => setQuoteModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 14 }}>
                The customer sees this quote in their app and approves or rejects it there.
              </p>
              <div className="form-group">
                <label>Quote amount (₹)</label>
                <input type="number" min="1" className="input" value={quoteRupees} onChange={(e) => setQuoteRupees(e.target.value)} placeholder="e.g. 750" />
              </div>
              <div className="form-group">
                <label>Admin notes (optional)</label>
                <input className="input" value={quoteNotes} onChange={(e) => setQuoteNotes(e.target.value)} placeholder="Internal note about this quote" />
              </div>
              <button className="btn btn-primary" disabled={updateMut.isPending} onClick={submitQuote}>
                {updateMut.isPending ? 'Sending…' : 'Send quote'}
              </button>
            </div>
          </div>
        </div>
      )}

      {convertModal && (
        <div className="modal-overlay" onClick={() => setConvertModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h3>Convert request #{convertModal.r.id} to {convertModal.to === 'lead' ? 'a sales lead' : 'an ops task'}</h3>
              <button className="modal-close" aria-label="Close" onClick={() => setConvertModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 14 }}>
                {convertModal.to === 'lead'
                  ? 'Creates a lead in Leads with the customer’s contact and these details. Unassigned leads go through the normal assignment.'
                  : 'Creates a customer-request task in Ops Tasks linked to this booking and customer.'}
              </p>
              <div className="form-group">
                <label>Note (optional)</label>
                <textarea className="input" rows={2} value={convForm.note} onChange={(e) => setConvForm({ ...convForm, note: e.target.value })} />
              </div>
              {convertModal.to === 'task' ? (
                <div className="form-group">
                  <label>Due date (optional)</label>
                  <input type="date" className="input" value={convForm.due_date} onChange={(e) => setConvForm({ ...convForm, due_date: e.target.value })} />
                </div>
              ) : (
                <div className="form-group">
                  <label>Assign to (optional — sales person&apos;s name)</label>
                  <input className="input" value={convForm.assigned_to_name} onChange={(e) => setConvForm({ ...convForm, assigned_to_name: e.target.value })} />
                </div>
              )}
              <button className="btn btn-primary" disabled={convertMut.isPending} onClick={() => convertMut.mutate()}>
                {convertMut.isPending ? 'Converting…' : 'Convert'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
