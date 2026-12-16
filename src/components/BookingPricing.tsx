'use client';
// Booking-detail money sections, shared by the bookings list modal and the
// /bookings/[id] page. Everything here is what the server stored or returned:
//   • BookingPricing   — v2 pricing_snapshot lines (per-line HSN + GST, coupon
//                        before GST) or, for older bookings, the stored amounts
//                        without any tax math; add-on and product lines.
//   • BookingSurcharges — booking-specific surcharges (add / override / remove)
//                        and the price-revision state the customer must accept.
//   • VisitExtras      — paid visit extras (extra plants / time), read-only.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { PricingAPI } from '@/lib/commerceApi';

const rs = (n: any) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const parse = (v: any) => {
  if (typeof v !== 'string') return v ?? null;
  try { return JSON.parse(v); } catch { return null; }
};
const fmtDT = (v?: string | null) => {
  if (!v) return '—';
  const d = new Date(String(v).replace(' ', 'T'));
  return isNaN(d.getTime()) ? String(v) : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const H = ({ children }: { children: React.ReactNode }) => (
  <h4 style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', margin: '24px 0 10px', letterSpacing: 1 }}>{children}</h4>
);
const humanize = (s?: string | null) => (s ? s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—');

export const BOOKING_STATUS_BADGE = (s?: string) =>
  s === 'completed' ? 'badge-green'
    : s === 'cancelled' || s === 'failed' ? 'badge-red'
      : s === 'customer_no_show' ? 'badge-yellow'
        : s === 'pending' ? 'badge-yellow' : 'badge-blue';
export const bookingStatusLabel = (s?: string) => (s === 'customer_no_show' ? 'customer no-show' : String(s || '').replace(/_/g, ' '));
export const CLOSED_BOOKING_STATUSES = ['completed', 'cancelled', 'failed', 'customer_no_show'];

// ── Pricing ─────────────────────────────────────────────────────────────────
export function BookingPricing({ booking: b }: { booking: any }) {
  const snap = parse(b.pricing_snapshot);
  const v2 = snap && snap.version === 2 && Array.isArray(snap.lines);
  const addons: any[] = Array.isArray(b.addons) ? b.addons : [];
  const products: any[] = Array.isArray(b.products) ? b.products : [];
  const legacySurcharges: any[] = parse(b.surcharge_details) || [];

  return (
    <div>
      <H>Pricing</H>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10, fontSize: '0.78rem' }}>
        {b.service_type && <span className="badge badge-outline">Service: {humanize(b.service_type)}</span>}
        {b.booking_type && <span className="badge badge-outline">{b.booking_type === 'ondemand' ? 'One-time visit' : b.booking_type}</span>}
        {b.coupon_code && <span className="badge badge-blue">Coupon {b.coupon_code}{Number(b.discount_amount) > 0 ? ` −${rs(b.discount_amount)}` : ''}</span>}
        {b.coupon_code && <span className="badge badge-gray">{b.coupon_pre_tax ? 'Coupon applied before GST' : 'Coupon applied on the GST-inclusive total (older booking)'}</span>}
        {b.payment_status && <span className={`badge ${b.payment_status === 'paid' ? 'badge-green' : 'badge-yellow'}`}>Payment: {b.payment_status}</span>}
      </div>

      {v2 ? (
        <div className="table-wrap">
          <table className="admin-table" style={{ fontSize: '0.78rem' }}>
            <thead><tr><th>Item</th><th>HSN/SAC</th><th>Qty</th><th>Unit price</th><th>Amount</th><th>Discount</th><th>Taxable</th><th>GST</th><th>Total</th></tr></thead>
            <tbody>
              {snap.lines.map((l: any, i: number) => (
                <tr key={i}>
                  <td style={{ fontWeight: 600 }}>{l.description}</td>
                  <td style={{ fontFamily: 'monospace' }}>{l.hsn || '—'}</td>
                  <td>{l.qty} {l.unit || ''}</td>
                  <td>{rs(l.unit_price)}</td>
                  <td>{rs(l.gross)}</td>
                  <td>{Number(l.discount) > 0 ? `−${rs(l.discount)}` : '—'}</td>
                  <td>{rs(l.taxable)}</td>
                  <td>{Number(l.gst_rate)}% · {rs(l.gst)}</td>
                  <td style={{ fontWeight: 700 }}>{rs(l.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ display: 'grid', gridTemplateColumns: 'auto auto', justifyContent: 'end', gap: '4px 24px', padding: '10px 4px', fontSize: '0.82rem' }}>
            <span style={{ color: 'var(--text-muted)' }}>Subtotal</span><span style={{ textAlign: 'right' }}>{rs(snap.subtotal)}</span>
            {Number(snap.discount) > 0 && <><span style={{ color: 'var(--text-muted)' }}>Coupon discount (before GST)</span><span style={{ textAlign: 'right' }}>−{rs(snap.discount)}</span></>}
            <span style={{ color: 'var(--text-muted)' }}>Taxable value</span><span style={{ textAlign: 'right' }}>{rs(snap.taxable_total)}</span>
            <span style={{ color: 'var(--text-muted)' }}>GST</span><span style={{ textAlign: 'right' }}>{rs(snap.gst_amount)}</span>
            <span style={{ fontWeight: 800 }}>Total</span><span style={{ textAlign: 'right', fontWeight: 800, color: 'var(--forest)' }}>{rs(snap.total)}</span>
            {Math.abs(Number(snap.total) - Number(b.total_amount)) > 0.5 && (
              <><span style={{ color: '#b45309' }}>Booking total now (incl. paid extras / revisions)</span><span style={{ textAlign: 'right', color: '#b45309', fontWeight: 700 }}>{rs(b.total_amount)}</span></>
            )}
          </div>
        </div>
      ) : (
        <div style={{ background: 'var(--bg)', borderRadius: 12, padding: 12, fontSize: '0.82rem' }}>
          <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: 8 }}>
            Priced before December 2026. These are the stored amounts; the invoice PDF shows the tax split.
          </p>
          {Number(b.base_amount) > 0 && <Row k={`Gardening service${b.plant_count ? ` (${b.plant_count} plants)` : ''}`} v={rs(b.base_amount)} />}
          {Number(b.vermicompost_amount) > 0 && <Row k={`Vermicompost (${b.vermicompost_kg} kg)`} v={rs(b.vermicompost_amount)} />}
          {legacySurcharges.map((s: any, i: number) => <Row key={i} k={`Surcharge: ${s.name}`} v={rs(s.amount)} />)}
          {Number(b.discount_amount) > 0 && <Row k={`Discount${b.coupon_code ? ` (${b.coupon_code})` : ''}`} v={`−${rs(b.discount_amount)}`} />}
          <Row k={<strong>Total charged</strong>} v={<strong style={{ color: 'var(--forest)' }}>{rs(b.total_amount)}</strong>} />
        </div>
      )}

      {addons.length > 0 && (
        <>
          <H>Add-ons</H>
          <div className="table-wrap">
            <table className="admin-table" style={{ fontSize: '0.8rem' }}>
              <thead><tr><th>Add-on</th><th>Qty</th><th>Unit price</th><th>Line total</th></tr></thead>
              <tbody>
                {addons.map((a: any, i: number) => (
                  <tr key={a.id ?? i}>
                    <td style={{ fontWeight: 600 }}>{a.addon?.name || a.name || 'Add-on'}{a.addon?.service_key ? <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}> · {a.addon.service_key}</span> : null}</td>
                    <td>{a.quantity ?? 1} {a.addon?.unit || ''}</td>
                    <td>{rs(a.unit_price ?? a.price)}</td>
                    <td style={{ fontWeight: 700 }}>{rs(a.line_total ?? Number(a.price) * (Number(a.quantity) || 1))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {products.length > 0 && (
        <>
          <H>Store products</H>
          <div className="table-wrap">
            <table className="admin-table" style={{ fontSize: '0.8rem' }}>
              <thead><tr><th>Product</th><th>HSN</th><th>Qty</th><th>Unit price</th><th>GST</th><th>Line total</th><th>Stock</th></tr></thead>
              <tbody>
                {products.map((p: any, i: number) => (
                  <tr key={p.id ?? i}>
                    <td style={{ fontWeight: 600 }}>{p.name}</td>
                    <td style={{ fontFamily: 'monospace' }}>{p.hsn_code || p.hsn || '—'}</td>
                    <td>{p.quantity}</td>
                    <td>{rs(p.unit_price)}</td>
                    <td>{p.gst_rate != null ? `${Number(p.gst_rate)}%` : '—'}</td>
                    <td style={{ fontWeight: 700 }}>{rs(p.line_total)}</td>
                    <td><span className={`badge badge-sm ${p.stock_state === 'committed' ? 'badge-green' : p.stock_state === 'short' ? 'badge-red' : 'badge-gray'}`}>{p.stock_state || '—'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Row({ k, v }: { k: React.ReactNode; v: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '4px 0', borderBottom: '1px dashed var(--border)' }}>
      <span>{k}</span><span>{v}</span>
    </div>
  );
}

// ── Booking-specific surcharges + price revision ────────────────────────────
const REV_BADGE: Record<string, string> = { pending: 'badge-yellow', accepted: 'badge-green', declined: 'badge-red', superseded: 'badge-gray' };

export function BookingSurcharges({ bookingId, canEdit }: { bookingId: number; canEdit: boolean }) {
  const qc = useQueryClient();
  const { data, refetch } = useQuery({ queryKey: ['booking-surcharges', bookingId], queryFn: () => PricingAPI.bookingSurcharges(bookingId) });
  const st: any = data;
  const [form, setForm] = useState<{ key?: string; name: string; reason: string; type: 'fixed' | 'percentage'; value: string } | null>(null);

  const done = (r: any) => {
    toast.success(r?.message || 'Saved. The customer must accept the revised total before paying.');
    setForm(null);
    refetch();
    qc.invalidateQueries({ queryKey: ['admin-booking-detail', bookingId] });
    qc.invalidateQueries({ queryKey: ['admin-booking-page', bookingId] });
  };
  const saveMut = useMutation({
    mutationFn: () => {
      const b = { name: form!.name.trim(), reason: form!.reason.trim() || undefined, type: form!.type, value: Number(form!.value) };
      return form!.key ? PricingAPI.overrideBookingSurcharge(bookingId, form!.key, b) : PricingAPI.addBookingSurcharge(bookingId, b);
    },
    onSuccess: done,
    onError: (e: any) => toast.error(e.message),
  });
  const removeMut = useMutation({
    mutationFn: (key: string) => PricingAPI.removeBookingSurcharge(bookingId, key),
    onSuccess: done,
    onError: (e: any) => toast.error(e.message),
  });

  if (!st) return null;
  const rev = st.price_revision;
  const pending = rev?.status === 'pending';
  // Edits stack on a pending revision, so act on its surcharge list.
  const list: any[] = (pending ? rev.surcharges_after : st.surcharges) || [];
  const editable = canEdit && st.editable;
  if (!list.length && !rev && !editable) return null;

  return (
    <div>
      <H>Surcharges on this booking</H>
      {rev && (
        <div style={{ padding: 12, borderRadius: 12, marginBottom: 10, background: pending ? 'rgba(217,119,6,0.07)' : 'var(--bg)', border: pending ? '1px solid rgba(217,119,6,0.3)' : 'none', fontSize: '0.8rem' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <strong>Price revision</strong>
            <span className={`badge badge-sm ${REV_BADGE[rev.status] || 'badge-gray'}`}>{rev.status}</span>
            <span>{rs(rev.before_total)} → <strong>{rs(rev.after_total)}</strong></span>
            {pending && <span style={{ color: '#92400e' }}>Waiting for the customer to accept before paying.</span>}
          </div>
          {(rev.changes || []).map((c: any, i: number) => (
            <div key={i} style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 3 }}>{fmtDT(c.at)} · {c.note}</div>
          ))}
          {rev.accepted_at && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 3 }}>Accepted {fmtDT(rev.accepted_at)}</div>}
          {rev.declined_at && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 3 }}>Declined {fmtDT(rev.declined_at)}</div>}
        </div>
      )}
      {list.length > 0 && (
        <div className="table-wrap">
          <table className="admin-table" style={{ fontSize: '0.8rem' }}>
            <thead><tr><th>Surcharge</th><th>Basis</th><th>Amount</th><th>Source</th>{editable && <th></th>}</tr></thead>
            <tbody>
              {list.map((s: any) => (
                <tr key={s.key || s.id || s.name}>
                  <td style={{ fontWeight: 600 }}>{s.name}{s.reason && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 400 }}>{s.reason}</div>}</td>
                  <td>{s.type === 'percentage' ? `${Number(s.value)}% of service` : 'Fixed'}</td>
                  <td style={{ fontWeight: 700 }}>{rs(s.amount)}</td>
                  <td style={{ fontSize: '0.72rem' }}>{String(s.key || '').startsWith('booking:') ? 'This booking' : 'Zone rule'}{s.overridden ? ' (changed)' : ''}</td>
                  {editable && (
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {s.key && <button className="btn btn-xs btn-ghost" onClick={() => setForm({ key: s.key, name: s.name || '', reason: s.reason || '', type: s.type || 'fixed', value: String(s.value ?? '') })}>Change</button>}
                      {s.key && <button className="btn btn-xs btn-ghost" style={{ color: 'var(--error)' }} disabled={removeMut.isPending}
                        onClick={() => window.confirm(`Remove "${s.name}" from this booking? The customer must accept the new total.`) && removeMut.mutate(s.key)}>Remove</button>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!st.editable && st.not_editable_reason && canEdit && (
        <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 6 }}>{st.not_editable_reason}</p>
      )}
      {editable && !form && (
        <button className="btn btn-sm btn-outline" style={{ marginTop: 8 }} onClick={() => setForm({ name: '', reason: '', type: 'fixed', value: '' })}>+ Add surcharge</button>
      )}
      {editable && form && (
        <div style={{ marginTop: 10, padding: 12, border: '1.5px solid var(--border)', borderRadius: 12 }}>
          <div style={{ fontWeight: 700, fontSize: '0.82rem', marginBottom: 8 }}>{form.key ? 'Change surcharge' : 'Add a surcharge to this booking'}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 2fr 1fr 1fr', gap: 8 }}>
            <input className="input" placeholder="Name (e.g. Difficult access)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input className="input" placeholder="Reason shown to the customer" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as any })}>
              <option value="fixed">₹ fixed</option><option value="percentage">% of service</option>
            </select>
            <input className="input" type="number" min="0" step="0.01" placeholder={form.type === 'percentage' ? '%' : '₹'} value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
          </div>
          <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', margin: '6px 0' }}>
            Amounts are before GST. The customer is notified and must accept the new total before paying.
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button className="btn btn-sm btn-ghost" onClick={() => setForm(null)}>Cancel</button>
            <button className="btn btn-sm btn-primary" disabled={!form.name.trim() || !(Number(form.value) > 0) || saveMut.isPending} onClick={() => saveMut.mutate()}>
              {saveMut.isPending ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Visit extras (read-only) ────────────────────────────────────────────────
const EXTRA_BADGE: Record<string, string> = {
  requested: 'badge-yellow', pending_payment: 'badge-blue', paid: 'badge-green',
  declined: 'badge-red', expired: 'badge-gray', cancelled: 'badge-gray',
};
export function VisitExtras({ extras }: { extras?: any[] }) {
  if (!Array.isArray(extras) || !extras.length) return null;
  return (
    <div>
      <H>Visit extras</H>
      <div className="table-wrap">
        <table className="admin-table" style={{ fontSize: '0.8rem' }}>
          <thead><tr><th>Requested by</th><th>Plants</th><th>Minutes</th><th>Amount</th><th>Status</th><th>Paid at</th><th>Note</th></tr></thead>
          <tbody>
            {extras.map((x: any) => (
              <tr key={x.id}>
                <td>
                  <span className="badge badge-sm badge-outline">{x.requested_by_role || '—'}</span>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{x.requester?.name || (x.requested_by ? `user #${x.requested_by}` : '')} · {fmtDT(x.created_at || x.createdAt)}</div>
                </td>
                <td>{Number(x.extra_plants) || 0}</td>
                <td>{Number(x.minutes) || 0}</td>
                <td style={{ fontWeight: 700 }}>{rs(x.total_amount)}{Number(x.gst_amount) > 0 && <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 400 }}>incl. GST {rs(x.gst_amount)}</div>}</td>
                <td><span className={`badge badge-sm ${EXTRA_BADGE[x.status] || 'badge-gray'}`}>{String(x.status || '').replace(/_/g, ' ')}</span></td>
                <td style={{ whiteSpace: 'nowrap' }}>{fmtDT(x.paid_at)}</td>
                <td style={{ fontSize: '0.75rem', maxWidth: 220 }}>{x.note || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
