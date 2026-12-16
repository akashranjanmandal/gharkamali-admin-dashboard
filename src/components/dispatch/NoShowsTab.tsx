'use client';
// Gardener no-shows (founder decision 7): a conduct breach, never a money
// deduction. Each counted no-show in the rolling window escalates
// warning → offers paused → suspended; a suspended gardener gets a hearing
// (reinstate or terminate). Ops can excuse a no-show or mark one by booking.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { OpsAPI } from '@/lib/opsApi';
import { usePagePerms } from '@/lib/perms';

const fmtDT = (v: any) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const ACTION_BADGE: Record<string, string> = { warning: 'badge-gold', offers_paused: 'badge-orange', suspended: 'badge-red' };
const titleCase = (s?: string | null) => (s || '').split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

export default function NoShowsTab() {
  const qc = useQueryClient();
  // Excuse (POST dispatch/no-shows/:id/excuse) → dispatch:edit; mark no-show
  // (POST bookings/:id/gardener-no-show) → bookings:edit; hearing (POST gardeners/:id/hearing) → staff:edit.
  const pp = usePagePerms('dispatch');
  const canMark = pp.can('bookings', 'edit');
  const canHearing = pp.can('staff', 'edit');
  const [status, setStatus] = useState('counted');
  const [bookingId, setBookingId] = useState('');
  const [note, setNote] = useState('');

  const { data, isLoading } = useQuery({ queryKey: ['dispatch-no-shows', status], queryFn: () => OpsAPI.noShows({ status: status || undefined }) });
  const rows: any[] = Array.isArray(data) ? data : [];
  const refresh = () => { qc.invalidateQueries({ queryKey: ['dispatch-no-shows'] }); qc.invalidateQueries({ queryKey: ['admin-dispatch'] }); };
  const onError = (e: any) => toast.error(e.message);

  const markMut = useMutation({
    mutationFn: () => {
      if (!bookingId) throw new Error('Booking ID is required');
      return OpsAPI.markGardenerNoShow(Number(bookingId), note.trim() || undefined);
    },
    onSuccess: (r: any) => { toast.success(`No-show recorded; job re-dispatched${r?.action ? ` — ${titleCase(r.action)}` : ''}`); setBookingId(''); setNote(''); refresh(); },
    onError,
  });
  const excuseMut = useMutation({
    mutationFn: ({ id, n }: { id: number; n?: string }) => OpsAPI.excuseNoShow(id, n),
    onSuccess: () => { toast.success('No-show excused — it no longer counts'); refresh(); },
    onError,
  });
  const hearingMut = useMutation({
    mutationFn: ({ gid, outcome, n }: { gid: number; outcome: 'reinstate' | 'terminate'; n?: string }) => OpsAPI.recordHearing(gid, outcome, n),
    onSuccess: () => { toast.success('Hearing outcome recorded'); refresh(); },
    onError,
  });

  const hearing = (r: any, outcome: 'reinstate' | 'terminate') => {
    const msg = outcome === 'reinstate'
      ? `Reinstate ${r.gardener?.name}? They get job offers again.\nHearing note (optional):`
      : `Terminate ${r.gardener?.name}'s engagement after the hearing? Offers are withdrawn and the account is closed.\nHearing note (optional):`;
    const n = window.prompt(msg);
    if (n === null) return;
    hearingMut.mutate({ gid: r.gardener?.id || r.gardener_id, outcome, n: n.trim() || undefined });
  };

  return (
    <>
      <div className="card" style={{ padding: 16, marginBottom: 16, display: 'flex', gap: 14, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Status</label>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="counted">Counted</option><option value="excused">Excused</option><option value="">All</option>
          </select>
        </div>
        {canMark && <>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Mark no-show on booking ID</label>
          <input type="number" className="input" style={{ width: 140 }} value={bookingId} onChange={(e) => setBookingId(e.target.value)} />
        </div>
        <div className="form-group" style={{ marginBottom: 0, flex: 1, minWidth: 200 }}>
          <label style={{ fontSize: '0.75rem' }}>Note (optional)</label>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <button className="btn btn-sm btn-danger-ghost" disabled={markMut.isPending} onClick={() => {
          if (confirm(`Record a gardener no-show on booking #${bookingId}? The job is re-dispatched and the conduct step applies (no money is deducted).`)) markMut.mutate();
        }}>Mark no-show</button>
        </>}
      </div>
      <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 12 }}>
        Only an assigned or en-route booking can be marked. A no-show is a conduct breach — it never reduces pay.
      </p>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead><tr><th>Gardener</th><th>Booking</th><th>Due start</th><th>Detected</th><th>Status</th><th>Step</th><th>Hearing</th><th>Note</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={9} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={9} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>No no-shows for this filter.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id}>
                <td><div style={{ fontWeight: 600 }}>{r.gardener?.name || `#${r.gardener_id}`}</div><div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{r.gardener?.phone}</div></td>
                <td style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.8rem' }}>{r.booking?.booking_number || `#${r.booking_id}`}</td>
                <td style={{ fontSize: '0.8rem' }}>{fmtDT(r.scheduled_start)}</td>
                <td style={{ fontSize: '0.8rem' }}>{titleCase(r.detected_by)}<div style={{ color: 'var(--text-muted)' }}>{fmtDT(r.created_at)}</div></td>
                <td><span className={`badge ${r.status === 'counted' ? 'badge-red' : 'badge-gray'}`}>{titleCase(r.status)}</span></td>
                <td>{r.action ? <span className={`badge ${ACTION_BADGE[r.action] || 'badge-gray'}`}>{titleCase(r.action)}</span> : '—'}</td>
                <td style={{ fontSize: '0.78rem' }}>{r.hearing_outcome ? <span className={`badge ${r.hearing_outcome === 'reinstated' ? 'badge-green' : 'badge-red'}`}>{titleCase(r.hearing_outcome)}</span> : '—'}</td>
                <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)', maxWidth: 220 }}>{[r.note, r.review_note].filter(Boolean).join(' · ') || '—'}</td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                    {r.status === 'counted' && pp.edit && (
                      <button className="btn btn-xs btn-outline" disabled={excuseMut.isPending} onClick={() => {
                        const n = window.prompt('Excuse this no-show (it stops counting). Note (optional):');
                        if (n !== null) excuseMut.mutate({ id: r.id, n: n.trim() || undefined });
                      }}>Excuse</button>
                    )}
                    {r.action === 'suspended' && !r.hearing_outcome && canHearing && (
                      <>
                        <button className="btn btn-xs btn-primary" disabled={hearingMut.isPending} onClick={() => hearing(r, 'reinstate')}>Reinstate</button>
                        <button className="btn btn-xs btn-danger-ghost" disabled={hearingMut.isPending} onClick={() => hearing(r, 'terminate')}>Terminate</button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
