'use client';
// Gardener cancellations of accepted jobs, by month. A claimed emergency can
// be verified (the cancellation stops counting) or rejected. Repeated
// cancellations pause a gardener's job offers; ops can pause or resume.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { OpsAPI } from '@/lib/opsApi';
import { usePagePerms } from '@/lib/perms';

const fmtDT = (v: any) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const fmtDate = (v: any) => (v ? new Date(v).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—');
const thisMonth = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 7);
const EMERGENCY_BADGE: Record<string, string> = { claimed: 'badge-gold', verified: 'badge-green', rejected: 'badge-red' };

export default function CancellationsTab() {
  const qc = useQueryClient();
  // Emergency review (POST dispatch/cancellations/:id/emergency) → dispatch:edit;
  // offers pause/resume (POST gardeners/:id/offers-pause…) → staff:edit.
  const pp = usePagePerms('dispatch');
  const canPause = pp.can('staff', 'edit');
  const [month, setMonth] = useState(thisMonth());
  const [pauseId, setPauseId] = useState('');
  const [pauseReason, setPauseReason] = useState('');

  const { data, isLoading } = useQuery({ queryKey: ['dispatch-cancellations', month], queryFn: () => OpsAPI.cancellations(month || undefined) });
  const d: any = data || {};
  const rows: any[] = d.cancellations || [];
  const paused: any[] = d.paused_gardeners || [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['dispatch-cancellations'] });
  const onError = (e: any) => toast.error(e.message);

  const reviewMut = useMutation({
    mutationFn: ({ id, verified, note }: { id: number; verified: boolean; note?: string }) => OpsAPI.reviewEmergency(id, verified, note),
    onSuccess: (_r, v) => { toast.success(v.verified ? 'Emergency verified — this cancellation no longer counts' : 'Emergency rejected — the cancellation counts'); refresh(); },
    onError,
  });
  const clearMut = useMutation({
    mutationFn: ({ id, note }: { id: number; note?: string }) => OpsAPI.clearOffersPause(id, note),
    onSuccess: () => { toast.success('Offers resumed'); refresh(); },
    onError,
  });
  const pauseMut = useMutation({
    mutationFn: () => {
      if (!pauseId) throw new Error('Gardener ID is required');
      if (!pauseReason.trim()) throw new Error('A reason is required');
      return OpsAPI.pauseOffers(Number(pauseId), pauseReason.trim());
    },
    onSuccess: () => { toast.success('Job offers paused'); setPauseId(''); setPauseReason(''); refresh(); },
    onError,
  });

  const review = (r: any, verified: boolean) => {
    const note = window.prompt(verified ? 'Verify this emergency (the cancellation stops counting). Note (optional):' : 'Reject this emergency claim (the cancellation counts). Note (optional):');
    if (note === null) return;
    reviewMut.mutate({ id: r.offer_id, verified, note: note.trim() || undefined });
  };

  return (
    <>
      <div className="card" style={{ padding: 16, marginBottom: 16, display: 'flex', gap: 14, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Month</label>
          <input type="month" className="input" value={month} max={thisMonth()} onChange={(e) => setMonth(e.target.value)} />
        </div>
        <span className="badge badge-gray" style={{ padding: '8px 14px' }}>{rows.length} cancellation{rows.length === 1 ? '' : 's'}</span>
        <span className="badge badge-red" style={{ padding: '8px 14px' }}>{rows.filter((r) => r.counts).length} counting</span>
        <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', flex: 1, minWidth: 240, margin: 0 }}>
          There are no cancellation fees. Cancellations that count can pause a gardener&apos;s job offers; a verified emergency does not count.
        </p>
      </div>

      <div className="card" style={{ padding: 16, marginBottom: 16 }}>
        <h4 style={{ fontSize: '0.85rem', marginBottom: 10 }}>Gardeners with offers paused ({paused.length})</h4>
        {paused.length === 0 ? <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>Nobody is paused.</p> : (
          <table className="admin-table" style={{ fontSize: '0.82rem', marginBottom: 12 }}>
            <thead><tr><th>Gardener</th><th>Paused</th><th>Reason</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
            <tbody>
              {paused.map((p) => (
                <tr key={p.gardener_id}>
                  <td style={{ fontWeight: 600 }}>{p.name || `#${p.gardener_id}`}<div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 400 }}>#{p.gardener_id} · {p.phone}</div></td>
                  <td>{fmtDT(p.paused_at)}</td>
                  <td style={{ color: 'var(--text-muted)' }}>{p.reason || '—'}</td>
                  <td style={{ textAlign: 'right' }}>
                    {canPause && <button className="btn btn-xs btn-primary" disabled={clearMut.isPending} onClick={() => {
                      const note = window.prompt(`Resume job offers for ${p.name}? Note (optional):`);
                      if (note !== null) clearMut.mutate({ id: p.gardener_id, note: note.trim() || undefined });
                    }}>Resume offers</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {canPause && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label style={{ fontSize: '0.72rem' }}>Pause a gardener (ID)</label>
            <input type="number" className="input" style={{ width: 130 }} value={pauseId} onChange={(e) => setPauseId(e.target.value)} />
          </div>
          <div className="form-group" style={{ marginBottom: 0, flex: 1, minWidth: 220 }}>
            <label style={{ fontSize: '0.72rem' }}>Reason (required)</label>
            <input className="input" value={pauseReason} onChange={(e) => setPauseReason(e.target.value)} />
          </div>
          <button className="btn btn-sm btn-outline" disabled={pauseMut.isPending} onClick={() => pauseMut.mutate()}>Pause offers</button>
        </div>}
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead><tr><th>Gardener</th><th>Booking</th><th>Cancelled</th><th>Reason</th><th>Emergency</th><th>Counts</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>No gardener cancellations this month.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.offer_id}>
                <td><div style={{ fontWeight: 600 }}>{r.gardener?.name || '—'}</div><div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{r.gardener?.phone}</div></td>
                <td style={{ fontSize: '0.8rem' }}><span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{r.booking?.booking_number}</span><div style={{ color: 'var(--text-muted)' }}>{fmtDate(r.booking?.scheduled_date)} {r.booking?.scheduled_time?.slice(0, 5)}</div></td>
                <td style={{ fontSize: '0.8rem' }}>{fmtDT(r.cancelled_at)}</td>
                <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)', maxWidth: 240 }}>{r.reason || '—'}</td>
                <td>
                  {r.emergency_status ? <span className={`badge ${EMERGENCY_BADGE[r.emergency_status] || 'badge-gray'}`}>{r.emergency_status}</span> : '—'}
                  {r.emergency_note && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{r.emergency_note}</div>}
                </td>
                <td>{r.exempt ? <span className="badge badge-gray">Exempt</span> : r.counts ? <span className="badge badge-red">Counts</span> : <span className="badge badge-green">No</span>}</td>
                <td style={{ textAlign: 'right' }}>
                  {r.emergency_status === 'claimed' && pp.edit && (
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <button className="btn btn-xs btn-primary" disabled={reviewMut.isPending} onClick={() => review(r, true)}>Verify</button>
                      <button className="btn btn-xs btn-danger-ghost" disabled={reviewMut.isPending} onClick={() => review(r, false)}>Reject</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
