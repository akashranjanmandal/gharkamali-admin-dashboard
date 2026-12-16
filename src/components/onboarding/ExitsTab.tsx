'use client';
// Gardener exits (policy 6.3/6.4): scheduled → exited (on the exit date, jobs
// after it are released) → settled. Settlement is blocked while any company
// tool is still issued — policy 6.4 allows no deduction for unreturned tools,
// so ops records the return (or writes it off) on the Assets page.
import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { OpsAPI, errData } from '@/lib/opsApi';
import { usePagePerms } from '@/lib/perms';
import { inr, dt, dtT, titleCase, Badge, Modal, asList, todayIST } from './shared';

type ModalState = { kind: 'date' | 'cancel' | 'settle' | 'view'; row: any } | null;

export default function ExitsTab() {
  const qc = useQueryClient();
  const pp = usePagePerms('staff');
  const [status, setStatus] = useState('');
  const [settlement, setSettlement] = useState('');
  const [modal, setModal] = useState<ModalState>(null);
  const [f, setF] = useState({ exit_date: '', waive_notice: false, note: '', method: 'bank', reference: '' });
  const [blocked, setBlocked] = useState<any[] | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['gardener-exits', status, settlement],
    queryFn: () => OpsAPI.exits({ status: status || undefined, settlement_status: settlement || undefined }),
  });
  const rows = asList(data);

  const done = (msg: string) => {
    toast.success(msg); setModal(null); setBlocked(null);
    qc.invalidateQueries({ queryKey: ['gardener-exits'] });
    qc.invalidateQueries({ queryKey: ['gardener-onboarding'] });
    qc.invalidateQueries({ queryKey: ['gardener-engagements'] });
  };
  const onError = (e: any) => toast.error(e.message);

  const dateMut = useMutation({
    mutationFn: () => {
      if (!f.exit_date) throw new Error('Pick an exit date');
      if (f.waive_notice && f.note.trim().length < 5) throw new Error('A note (5+ characters) is required to shorten the notice');
      return OpsAPI.updateExit(modal!.row.id, { exit_date: f.exit_date, ...(f.waive_notice ? { waive_notice: true } : {}), ...(f.note.trim() ? { note: f.note.trim() } : {}) });
    },
    onSuccess: (r: any) => done(r?.status === 'exited' ? 'Exit applied today' : 'Exit date updated'),
    onError,
  });
  const cancelMut = useMutation({
    mutationFn: () => OpsAPI.cancelExit(modal!.row.id, f.note.trim() || undefined),
    onSuccess: () => done('Exit cancelled'),
    onError,
  });
  const settleMut = useMutation({
    mutationFn: () => OpsAPI.settleExit(modal!.row.id, { method: f.method, ...(f.reference.trim() ? { reference: f.reference.trim() } : {}), ...(f.note.trim() ? { note: f.note.trim() } : {}) }),
    onSuccess: (r: any) => done(`Settled — total ${inr(r?.settlement_total_paise)}`),
    onError: (e: any) => {
      const assets = errData(e)?.outstanding_assets;
      if (Array.isArray(assets) && assets.length) { setBlocked(assets); qc.invalidateQueries({ queryKey: ['gardener-exits'] }); }
      toast.error(e.message);
    },
  });

  const openModal = (kind: NonNullable<ModalState>['kind'], row: any) => {
    setModal({ kind, row }); setBlocked(null);
    setF({ exit_date: row.exit_date || todayIST(), waive_notice: false, note: '', method: 'bank', reference: '' });
  };

  const s = modal?.row?.settlement;

  return (
    <>
      <div className="card" style={{ padding: 16, marginBottom: 16, display: 'flex', gap: 14, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Status</label>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option><option value="scheduled">Scheduled</option><option value="exited">Exited</option><option value="settled">Settled</option><option value="cancelled">Cancelled</option>
          </select>
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Settlement</label>
          <select className="input" value={settlement} onChange={(e) => setSettlement(e.target.value)}>
            <option value="">All</option><option value="pending">Pending</option><option value="blocked">Blocked (tools out)</option><option value="settled">Settled</option>
          </select>
        </div>
        <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0, flex: 1, minWidth: 240 }}>
          Start a company exit or termination from a gardener&apos;s checklist. Gardeners resign in the app.
        </p>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead><tr><th>#</th><th>Gardener</th><th>Type</th><th>Requested</th><th>Exit date</th><th>Status</th><th>Settlement</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={8} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>No exits for this filter.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id}>
                <td>{r.id}</td>
                <td><div style={{ fontWeight: 600 }}>{r.gardener?.name || `#${r.gardener_id}`}</div><div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{r.gardener?.phone}</div></td>
                <td>{titleCase(r.exit_type)}{r.reason && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', maxWidth: 220 }}>{r.reason}</div>}</td>
                <td style={{ fontSize: '0.78rem' }}>{dtT(r.requested_at)}</td>
                <td style={{ fontSize: '0.78rem' }}>{dt(r.exit_date)}<div style={{ color: 'var(--text-muted)' }}>{r.notice_days} days notice{r.notice_waived ? ' · waived' : ''}</div></td>
                <td><Badge s={r.status} />{asList(r.jobs_released).length > 0 && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{asList(r.jobs_released).length} jobs released</div>}</td>
                <td>
                  <Badge s={r.settlement_status} />
                  {r.settlement_status === 'blocked' && <div style={{ fontSize: '0.7rem', color: '#b91c1c', maxWidth: 200 }}>{r.settlement_block_reason}</div>}
                  {r.status === 'settled' && <div style={{ fontSize: '0.74rem', fontWeight: 600 }}>{inr(r.settlement_total_paise)}</div>}
                </td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                    <button className="btn btn-xs btn-ghost" onClick={() => openModal('view', r)}>View</button>
                    {r.status === 'scheduled' && pp.edit && <button className="btn btn-xs btn-outline" onClick={() => openModal('date', r)}>Change date</button>}
                    {r.status === 'scheduled' && pp.edit && <button className="btn btn-xs btn-danger-ghost" onClick={() => openModal('cancel', r)}>Cancel</button>}
                    {r.status === 'exited' && pp.edit && <button className="btn btn-xs btn-primary" onClick={() => openModal('settle', r)}>Settle</button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal?.kind === 'date' && (
        <Modal title={`Change exit date — ${modal.row.gardener?.name || ''}`} onClose={() => setModal(null)}>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
            Notice is {modal.row.notice_days} days from {dt(String(modal.row.requested_at || '').slice(0, 10))}. A date today applies the exit immediately.
          </p>
          <div className="form-group"><label>Exit date</label><input type="date" className="input" min={todayIST()} value={f.exit_date} onChange={(e) => setF({ ...f, exit_date: e.target.value })} /></div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', marginBottom: 10 }}>
            <input type="checkbox" checked={f.waive_notice} onChange={(e) => setF({ ...f, waive_notice: e.target.checked })} /> Shorten the notice period
          </label>
          <div className="form-group"><label>Note{f.waive_notice ? ' (required, 5+ characters)' : ' (optional)'}</label><textarea className="input" rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
          <button className="btn btn-primary" disabled={dateMut.isPending} onClick={() => dateMut.mutate()}>{dateMut.isPending ? 'Saving…' : 'Update date'}</button>
        </Modal>
      )}

      {modal?.kind === 'cancel' && (
        <Modal title={`Cancel exit — ${modal.row.gardener?.name || ''}`} onClose={() => setModal(null)}>
          <p style={{ fontSize: '0.84rem', marginBottom: 12 }}>The gardener stays on their current engagement status and is notified.</p>
          <div className="form-group"><label>Note (optional)</label><textarea className="input" rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
          <button className="btn btn-danger" disabled={cancelMut.isPending} onClick={() => cancelMut.mutate()}>{cancelMut.isPending ? 'Cancelling…' : 'Cancel exit'}</button>
        </Modal>
      )}

      {modal?.kind === 'settle' && (
        <Modal title={`Final settlement — ${modal.row.gardener?.name || ''}`} onClose={() => setModal(null)}>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
            Totals the partial-month earnings, any unpaid issued statements, and a registration-fee refund if policy 6.2 allows it. The amount is paid through the monthly payout cycle.
          </p>
          {blocked && (
            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: 10, marginBottom: 12, fontSize: '0.8rem' }}>
              <strong>Blocked: these company tools are still issued.</strong> Policy 6.4 allows no deduction, so record each return (or mark it missing) first.
              <ul style={{ margin: '6px 0 6px 18px' }}>{blocked.map((a: any) => <li key={a.allocation_id || a.asset_code}>{a.asset_code} — {a.name}{a.issued_at ? ` (issued ${dt(String(a.issued_at).slice(0, 10))})` : ''}</li>)}</ul>
              <Link href="/assets" className="btn btn-xs btn-outline">Open Assets</Link>
            </div>
          )}
          <div className="form-row">
            <div className="form-group">
              <label>Fee refund paid by</label>
              <select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
                <option value="bank">Bank</option><option value="upi">UPI</option><option value="cash">Cash</option>
              </select>
            </div>
            <div className="form-group"><label>Reference (optional)</label><input className="input" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></div>
          </div>
          <div className="form-group"><label>Note (optional)</label><textarea className="input" rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
          <button className="btn btn-primary" disabled={settleMut.isPending} onClick={() => settleMut.mutate()}>{settleMut.isPending ? 'Settling…' : 'Settle'}</button>
        </Modal>
      )}

      {modal?.kind === 'view' && (
        <Modal title={`Exit #${modal.row.id} — ${modal.row.gardener?.name || ''}`} onClose={() => setModal(null)} width={620}>
          <div style={{ fontSize: '0.82rem', display: 'grid', gridTemplateColumns: '140px 1fr', gap: '4px 10px', marginBottom: 12 }}>
            <span style={{ color: 'var(--text-muted)' }}>Type</span><span>{titleCase(modal.row.exit_type)}</span>
            <span style={{ color: 'var(--text-muted)' }}>Reason</span><span>{modal.row.reason || '—'}</span>
            {modal.row.hearing_notes && (<><span style={{ color: 'var(--text-muted)' }}>Hearing notes</span><span style={{ whiteSpace: 'pre-wrap' }}>{modal.row.hearing_notes}</span></>)}
            <span style={{ color: 'var(--text-muted)' }}>Exit date</span><span>{dt(modal.row.exit_date)} ({modal.row.notice_days} days notice{modal.row.notice_waived ? ', waived' : ''})</span>
            <span style={{ color: 'var(--text-muted)' }}>Status</span><span><Badge s={modal.row.status} /> <Badge s={modal.row.settlement_status} /></span>
          </div>
          {asList(modal.row.jobs_released).length > 0 && (
            <div style={{ fontSize: '0.8rem', marginBottom: 10 }}>
              <strong>Jobs released on exit:</strong>
              <ul style={{ margin: '4px 0 0 18px' }}>
                {modal.row.jobs_released.map((j: any) => (
                  <li key={j.booking_id}>{j.booking_number || `#${j.booking_id}`} · {dt(j.scheduled_date)} · <span style={{ color: j.action === 'redispatched' ? 'inherit' : '#b91c1c' }}>{titleCase(j.action)}</span></li>
                ))}
              </ul>
            </div>
          )}
          {asList(modal.row.outstanding_assets).length > 0 && (
            <p style={{ fontSize: '0.8rem', color: '#b91c1c' }}>Tools not returned: {modal.row.outstanding_assets.map((a: any) => `${a.asset_code} ${a.name}`).join(', ')}</p>
          )}
          {s && (
            <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 10, marginBottom: 12, fontSize: '0.8rem' }}>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>Settlement {inr(s.total_paise)}</div>
              {s.final_statement && <div>Final statement #{s.final_statement.id} ({s.final_statement.period}): {inr(s.final_statement.net_paise)}</div>}
              {s.pending_earnings && <div>Earnings not yet on a statement: {inr(s.pending_earnings.total_paise)} <span style={{ color: 'var(--text-muted)' }}>— {s.pending_earnings.note}</span></div>}
              {asList(s.unpaid_statements).map((u: any) => <div key={u.id}>Unpaid statement #{u.id} ({u.period}): {inr(u.net_paise)}</div>)}
              <div>Fee refund: {inr(s.fee_refund?.amount_paise)} <span style={{ color: 'var(--text-muted)' }}>— {s.fee_refund?.note}</span></div>
              {s.note && <div style={{ color: 'var(--text-muted)' }}>Note: {s.note}</div>}
            </div>
          )}
          <table className="admin-table" style={{ fontSize: '0.78rem' }}>
            <thead><tr><th>When</th><th>Event</th><th>By</th><th>Note</th></tr></thead>
            <tbody>
              {asList(modal.row.history).map((h: any, i: number) => (
                <tr key={i}><td>{dtT(h.at)}</td><td>{titleCase(h.action)}</td><td>{h.by ? `${titleCase(h.role)} #${h.by}` : titleCase(h.role) || '—'}</td><td>{h.note || '—'}</td></tr>
              ))}
            </tbody>
          </table>
        </Modal>
      )}
    </>
  );
}
