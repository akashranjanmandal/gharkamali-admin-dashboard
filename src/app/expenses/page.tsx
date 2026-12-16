'use client';
// Expenses & vendor bills: draft → submitted (approval request) → approved /
// rejected → paid. Amounts and GST are typed from the bill; the server adds
// them up. Submitting raises a request that a different person with expenses
// approve rights decides on the Approvals page.
import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import Link from 'next/link';
import AdminLayout from '@/components/AdminLayout';
import { ExpensesAPI } from '@/lib/commerceApi';
import { usePagePerms } from '@/lib/perms';

const inr = (paise: any) => `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
const STATUS_BADGE: Record<string, string> = { draft: 'badge-gray', submitted: 'badge-yellow', approved: 'badge-blue', rejected: 'badge-red', paid: 'badge-green' };
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;
type Form = { id?: number; kind: 'expense' | 'vendor_bill'; expense_date: string; vendor: string; bill_number: string; category: string; description: string; vendor_gstin: string; attachment_url: string; amount: string; gst: string };
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const EMPTY = (): Form => ({ kind: 'expense', expense_date: today(), vendor: '', bill_number: '', category: '', description: '', vendor_gstin: '', attachment_url: '', amount: '', gst: '' });

export default function ExpensesPage() {
  const qc = useQueryClient();
  const pp = usePagePerms('expenses');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [payRow, setPayRow] = useState<any>(null);
  const [payRef, setPayRef] = useState('');

  const params = { status: status || undefined, category: category || undefined, from: from || undefined, to: to || undefined };
  const { data, isLoading } = useQuery({ queryKey: ['expenses', params], queryFn: () => ExpensesAPI.list(params) });
  const rows: any[] = (data as any)?.expenses || [];
  const totals: any = (data as any)?.totals_approved || {};
  const categories = useMemo(() => Array.from(new Set(rows.map((r) => r.category).filter(Boolean))).sort(), [rows]);
  const refresh = () => qc.invalidateQueries({ queryKey: ['expenses'] });

  const saveMut = useMutation({
    mutationFn: () => {
      const f = form!;
      const b = {
        kind: f.kind, expense_date: f.expense_date, vendor: f.vendor, bill_number: f.bill_number, category: f.category.trim(),
        description: f.description, vendor_gstin: f.vendor_gstin.toUpperCase(), attachment_url: f.attachment_url,
        amount_paise: Math.round(Number(f.amount) * 100), gst_paise: Math.round(Number(f.gst || 0) * 100),
      };
      return f.id ? ExpensesAPI.update(f.id, b) : ExpensesAPI.create(b);
    },
    onSuccess: () => { toast.success('Saved as draft'); setForm(null); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const submitMut = useMutation({
    mutationFn: (r: any) => ExpensesAPI.submit(r.id, window.prompt('Note for the approver (optional)') || undefined),
    onSuccess: (r: any) => { toast.success(r?.message || 'Submitted for approval'); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const delMut = useMutation({
    mutationFn: (id: number) => ExpensesAPI.remove(id),
    onSuccess: () => { toast.success('Draft deleted'); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const payMut = useMutation({
    mutationFn: () => ExpensesAPI.pay(payRow.id, payRef.trim()),
    onSuccess: () => { toast.success('Marked paid'); setPayRow(null); setPayRef(''); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });

  const edit = (r: any) => setForm({
    id: r.id, kind: r.kind || 'expense', expense_date: String(r.expense_date || '').slice(0, 10), vendor: r.vendor || '', bill_number: r.bill_number || '',
    category: r.category || '', description: r.description || '', vendor_gstin: r.vendor_gstin || '', attachment_url: r.attachment_url || '',
    amount: String(Number(r.amount_paise) / 100), gst: String(Number(r.gst_paise || 0) / 100),
  });
  const formError = form && (
    !form.category.trim() ? 'Category is required'
      : !(Number(form.amount) > 0) ? 'Amount must be more than ₹0'
        : Number(form.gst) < 0 ? 'GST cannot be negative'
          : form.vendor_gstin && !GSTIN_RE.test(form.vendor_gstin.toUpperCase()) ? 'Vendor GSTIN looks wrong (15 characters)'
            : null);

  return (
    <AdminLayout>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18, gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">Expenses & vendor bills</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: 4 }}>
            Every bill needs a second person&apos;s approval (<Link href="/approvals" style={{ color: 'var(--forest)' }}>Approvals</Link>) before it can be paid.
          </p>
        </div>
        {pp.create && <button className="btn btn-primary" onClick={() => setForm(EMPTY())}>+ New expense / bill</button>}
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <div className="card" style={{ padding: '12px 16px' }}><div style={{ fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)' }}>APPROVED + PAID (FILTERED)</div><div style={{ fontWeight: 600, fontSize: '1.15rem', color: 'var(--forest)' }}>{inr(totals.total_paise)}</div><div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{inr(totals.amount_paise)} + GST {inr(totals.gst_paise)}</div></div>
      </div>

      <div className="card" style={{ padding: 12, marginBottom: 14, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 150 }}>
          <option value="">All statuses</option>{Object.keys(STATUS_BADGE).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <input className="input" list="exp-cats" placeholder="Category" value={category} onChange={(e) => setCategory(e.target.value)} style={{ width: 170 }} />
        <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 150 }} />
        <span style={{ color: 'var(--text-muted)' }}>to</span>
        <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 150 }} />
        <datalist id="exp-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="admin-table">
            <thead><tr><th>Date</th><th>Kind</th><th>Vendor / bill</th><th>Category</th><th>Amount</th><th>GST</th><th>Total</th><th>Status</th><th>By</th><th></th></tr></thead>
            <tbody>
              {isLoading ? <tr><td colSpan={10}><div className="skeleton skel-text" style={{ width: '100%' }} /></td></tr> :
                !rows.length ? <tr><td colSpan={10} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>No expenses</td></tr> :
                rows.map((r: any) => (
                  <tr key={r.id}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>{String(r.expense_date).slice(0, 10)}</td>
                    <td style={{ fontSize: '0.75rem' }}>{r.kind === 'vendor_bill' ? 'Vendor bill' : 'Expense'}</td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{r.vendor || '—'}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{[r.bill_number, r.vendor_gstin].filter(Boolean).join(' · ')}</div>
                      {r.description && <div style={{ fontSize: '0.7rem', color: 'var(--text-2)' }}>{r.description}</div>}
                      {r.attachment_url && <a href={r.attachment_url} target="_blank" rel="noreferrer" style={{ fontSize: '0.7rem', color: 'var(--forest)' }}>Bill copy</a>}
                    </td>
                    <td style={{ fontSize: '0.8rem' }}>{r.category}</td>
                    <td>{inr(r.amount_paise)}</td>
                    <td>{inr(r.gst_paise)}</td>
                    <td style={{ fontWeight: 600 }}>{inr(r.total_paise)}</td>
                    <td>
                      <span className={`badge badge-sm ${STATUS_BADGE[r.status] || 'badge-gray'}`}>{r.status}</span>
                      {r.payment_reference && <div style={{ fontSize: '0.68rem', fontFamily: 'monospace', color: 'var(--text-muted)' }}>{r.payment_reference}</div>}
                    </td>
                    <td style={{ fontSize: '0.72rem' }}>{r.created_by_name || '—'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {['draft', 'rejected'].includes(r.status) && pp.edit && <button className="btn btn-xs btn-ghost" onClick={() => edit(r)}>Edit</button>}
                      {['draft', 'rejected'].includes(r.status) && (pp.create || pp.edit) && <button className="btn btn-xs btn-outline" disabled={submitMut.isPending} onClick={() => submitMut.mutate(r)}>Submit</button>}
                      {r.status === 'draft' && pp.del && <button className="btn btn-xs btn-ghost" style={{ color: 'var(--error)' }} onClick={() => window.confirm('Delete this draft?') && delMut.mutate(r.id)}>Delete</button>}
                      {r.status === 'approved' && pp.edit && <button className="btn btn-xs btn-primary" onClick={() => { setPayRow(r); setPayRef(''); }}>Mark paid</button>}
                      {r.status === 'submitted' && <Link href="/approvals" className="btn btn-xs btn-ghost">Awaiting approval</Link>}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {form && (
        <div className="modal-overlay" onClick={() => setForm(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 620 }}>
            <div className="modal-header"><h3>{form.id ? 'Edit expense' : 'New expense / vendor bill'}</h3><button className="modal-close" aria-label="Close" onClick={() => setForm(null)}>✕</button></div>
            <div className="modal-body">
              <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                {(['expense', 'vendor_bill'] as const).map((k) => <button key={k} className={`btn btn-sm ${form.kind === k ? 'btn-primary' : 'btn-outline'}`} onClick={() => setForm({ ...form, kind: k })}>{k === 'expense' ? 'Expense' : 'Vendor bill'}</button>)}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="form-group"><label>Date *</label><input className="input" type="date" value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} /></div>
                <div className="form-group"><label>Category *</label><input className="input" list="exp-cats" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="e.g. Fuel, Tools, Rent" /></div>
                <div className="form-group"><label>Vendor</label><input className="input" value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} /></div>
                <div className="form-group"><label>Bill number</label><input className="input" value={form.bill_number} onChange={(e) => setForm({ ...form, bill_number: e.target.value })} /></div>
                <div className="form-group"><label>Amount before GST (₹) *</label><input className="input" type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
                <div className="form-group"><label>GST on the bill (₹)</label><input className="input" type="number" min="0" step="0.01" value={form.gst} onChange={(e) => setForm({ ...form, gst: e.target.value })} /></div>
                <div className="form-group"><label>Vendor GSTIN</label><input className="input" value={form.vendor_gstin} onChange={(e) => setForm({ ...form, vendor_gstin: e.target.value.toUpperCase() })} maxLength={15} style={{ fontFamily: 'monospace' }} /></div>
                <div className="form-group"><label>Bill copy link</label><input className="input" value={form.attachment_url} onChange={(e) => setForm({ ...form, attachment_url: e.target.value })} placeholder="https://…" /></div>
              </div>
              <div className="form-group"><label>Description</label><textarea className="input" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
              {formError && <p style={{ color: 'var(--error)', fontSize: '0.78rem' }}>{formError}</p>}
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={!!formError || saveMut.isPending} onClick={() => saveMut.mutate()}>{saveMut.isPending ? 'Saving…' : 'Save draft'}</button>
            </div>
          </div>
        </div>
      )}

      {payRow && (
        <div className="modal-overlay" onClick={() => setPayRow(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <div className="modal-header"><h3>Mark paid — {inr(payRow.total_paise)}</h3><button className="modal-close" aria-label="Close" onClick={() => setPayRow(null)}>✕</button></div>
            <div className="modal-body">
              <div className="form-group"><label>Payment reference (UTR / UPI id / cheque no.) *</label><input className="input" value={payRef} onChange={(e) => setPayRef(e.target.value)} style={{ fontFamily: 'monospace' }} /></div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setPayRow(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={!payRef.trim() || payMut.isPending} onClick={() => payMut.mutate()}>{payMut.isPending ? 'Saving…' : 'Mark paid'}</button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
