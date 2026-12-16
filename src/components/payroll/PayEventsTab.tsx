'use client';
// Pay events (policy 4.4 reversals, 4.2.2 partner/compost sales). Ops records
// the business event; the server works out the ledger effect for the
// gardener's model on that date (often none) and shows it back.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { OpsAPI } from '@/lib/opsApi';
import { inr, day, titleCase, Who, Modal, FilterBar, Field, EmptyRow, asList, useGardenerOptions, GardenerSelect, MODEL_LABELS } from './shared';
import { usePagePerms } from '@/lib/perms';

const KINDS: Record<string, string> = {
  refund: 'Customer refund (completed booking)',
  no_show_charge: 'Customer no-show charge (failed visit)',
  compost_return: 'Compost returned',
  partner_sale: 'Partner product sale',
  compost_sale: 'Compost sale (off-booking)',
};
const BOOKING_KINDS = ['refund', 'no_show_charge'];
const SALE_KINDS = ['partner_sale', 'compost_sale'];
const blank = { kind: 'refund', booking_id: '', gardener_id: '', sale_event_id: '', rupees: '', event_date: '', product_name: '', reference: '', reason: '', company_error: false };

export default function PayEventsTab() {
  const qc = useQueryClient();
  // POST payouts/pay-events → payroll:create.
  const pp = usePagePerms('payroll');
  const [kind, setKind] = useState('');
  const [gardenerId, setGardenerId] = useState('');
  const [modal, setModal] = useState(false);
  const [f, setF] = useState<any>(blank);
  const gardeners = useGardenerOptions();

  const { data, isLoading } = useQuery({
    queryKey: ['payout-events', kind, gardenerId],
    queryFn: () => OpsAPI.payEvents({ kind: kind || undefined, gardener_id: gardenerId ? Number(gardenerId) : undefined }),
  });
  const rows = asList(data);

  const mut = useMutation({
    mutationFn: () => {
      const n = Number(f.rupees);
      if (!Number.isFinite(n) || n <= 0) throw new Error('Value must be a positive ₹ amount');
      const b: any = { kind: f.kind, value_paise: Math.round(n * 100) };
      if (BOOKING_KINDS.includes(f.kind) || (f.kind === 'compost_return' && f.booking_id)) {
        if (!f.booking_id) throw new Error('Booking ID is required');
        b.booking_id = Number(f.booking_id);
      } else if (f.kind === 'compost_return') {
        if (!f.sale_event_id) throw new Error('Give the booking ID or the compost sale event ID');
        b.sale_event_id = Number(f.sale_event_id);
      } else {
        if (!f.gardener_id) throw new Error('Pick the gardener');
        b.gardener_id = Number(f.gardener_id);
      }
      if (!SALE_KINDS.includes(f.kind) && f.reason.trim().length < 3) throw new Error('A reason is required');
      if (f.reason.trim()) b.reason = f.reason.trim();
      if (f.event_date) b.event_date = f.event_date;
      if (f.product_name.trim()) b.product_name = f.product_name.trim();
      if (f.reference.trim()) b.reference = f.reference.trim();
      if (f.kind === 'refund') b.company_error = !!f.company_error;
      return OpsAPI.recordPayEvent(b);
    },
    onSuccess: (ev: any) => {
      toast.success(ev?.earning_paise ? `Recorded — ledger ${ev.earning_paise > 0 ? '+' : ''}${inr(ev.earning_paise)}` : 'Recorded (no pay effect for this model/case)');
      setModal(false); setF(blank);
      qc.invalidateQueries({ queryKey: ['payout-events'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <>
      <FilterBar>
        <Field label="Kind">
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All</option>
            {Object.keys(KINDS).map((k) => <option key={k} value={k}>{titleCase(k)}</option>)}
          </select>
        </Field>
        <Field label="Gardener"><GardenerSelect value={gardenerId} onChange={setGardenerId} options={gardeners} allLabel="All gardeners" /></Field>
        <span style={{ flex: 1 }} />
        {pp.create && <button className="btn btn-primary" onClick={() => { setF(blank); setModal(true); }}>Record pay event</button>}
      </FilterBar>
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead>
            <tr><th>#</th><th>Date</th><th>Gardener</th><th>Kind</th><th>Booking / ref</th><th style={{ textAlign: 'right' }}>Value</th><th>Model</th><th style={{ textAlign: 'right' }}>Ledger effect</th><th>Reason</th><th>By</th></tr>
          </thead>
          <tbody>
            {isLoading || rows.length === 0 ? <EmptyRow cols={10} loading={isLoading} text="No pay events recorded." /> : rows.map((r) => (
              <tr key={r.id}>
                <td style={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>{r.id}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{day(r.event_date)}</td>
                <td><Who g={r.gardener} id={r.gardener_id} /></td>
                <td>{titleCase(r.kind)}{r.company_error && <div><span className="badge badge-blue" style={{ fontSize: '0.62rem' }}>Company error</span></div>}</td>
                <td style={{ fontSize: '0.78rem' }}>
                  {r.booking?.booking_number || (r.sale_event_id ? `Sale #${r.sale_event_id}` : '—')}
                  {(r.product_name || r.reference) && <div style={{ color: 'var(--text-muted)' }}>{[r.product_name, r.reference].filter(Boolean).join(' · ')}</div>}
                </td>
                <td style={{ textAlign: 'right' }}>{inr(r.value_paise)}</td>
                <td style={{ fontSize: '0.75rem' }}>{MODEL_LABELS[r.engagement_model] || r.engagement_model || '—'}</td>
                <td style={{ textAlign: 'right', fontWeight: 600, color: r.earning_paise < 0 ? 'var(--error)' : undefined }}>{r.earning_paise ? inr(r.earning_paise) : '—'}</td>
                <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)', maxWidth: 220 }}>{r.reason || '—'}</td>
                <td style={{ fontSize: '0.75rem' }}>{r.created_by_name || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <Modal title="Record pay event" onClose={() => setModal(false)} width={520}>
          <div className="form-group">
            <label>Kind</label>
            <select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              {Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          {(BOOKING_KINDS.includes(f.kind) || f.kind === 'compost_return') && (
            <div className="form-row">
              <div className="form-group">
                <label>Booking ID{f.kind === 'compost_return' ? ' (if on a booking)' : ''}</label>
                <input type="number" className="input" value={f.booking_id} onChange={(e) => setF({ ...f, booking_id: e.target.value })} />
              </div>
              {f.kind === 'compost_return' && (
                <div className="form-group">
                  <label>or compost sale event #</label>
                  <input type="number" className="input" value={f.sale_event_id} onChange={(e) => setF({ ...f, sale_event_id: e.target.value })} />
                </div>
              )}
            </div>
          )}
          {SALE_KINDS.includes(f.kind) && (
            <div className="form-group"><label>Gardener</label><GardenerSelect value={f.gardener_id} onChange={(v) => setF({ ...f, gardener_id: v })} options={gardeners} /></div>
          )}
          <div className="form-row">
            <div className="form-group">
              <label>{f.kind === 'refund' ? 'Refunded value ₹ (pre-GST)' : f.kind === 'no_show_charge' ? 'Collected ₹' : f.kind === 'compost_return' ? 'Returned value ₹' : 'Sale value ₹ (pre-GST)'}</label>
              <input type="number" min={0} step="0.01" className="input" value={f.rupees} onChange={(e) => setF({ ...f, rupees: e.target.value })} />
            </div>
            <div className="form-group">
              <label>Event date (optional — today)</label>
              <input type="date" className="input" value={f.event_date} onChange={(e) => setF({ ...f, event_date: e.target.value })} />
            </div>
          </div>
          {SALE_KINDS.includes(f.kind) && (
            <div className="form-row">
              <div className="form-group"><label>Product</label><input className="input" value={f.product_name} onChange={(e) => setF({ ...f, product_name: e.target.value })} /></div>
              <div className="form-group"><label>Reference</label><input className="input" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></div>
            </div>
          )}
          <div className="form-group">
            <label>Reason{SALE_KINDS.includes(f.kind) ? ' / notes (optional)' : ' (required — the gardener sees it)'}</label>
            <input className="input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          </div>
          {f.kind === 'refund' && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.84rem', marginBottom: 12 }}>
              <input type="checkbox" checked={f.company_error} onChange={(e) => setF({ ...f, company_error: e.target.checked })} />
              Company error — no recovery from the gardener
            </label>
          )}
          <p style={{ fontSize: '0.72rem', color: 'var(--text-faint)', marginBottom: 10 }}>The server applies the policy rates for the gardener&apos;s model on that date; many cases have no pay effect.</p>
          <button className="btn btn-primary" disabled={mut.isPending} onClick={() => mut.mutate()}>{mut.isPending ? 'Recording…' : 'Record'}</button>
        </Modal>
      )}
    </>
  );
}
