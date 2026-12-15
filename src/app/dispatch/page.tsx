'use client';
// Live wave-dispatch monitor: every booking currently being offered to
// gardeners (queued / offering / unassigned) plus ones resolved in the last
// 24 h, with the full offer trail per booking. Auto-refreshes every 15 s.
import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';

const STATE_BADGE: Record<string, { cls: string; label: string }> = {
  offering: { cls: 'badge-blue', label: 'Offering' },
  queued: { cls: 'badge-gray', label: 'Queued' },
  unassigned: { cls: 'badge-red', label: 'Unassigned' },
  assigned: { cls: 'badge-green', label: 'Assigned' },
  manual: { cls: 'badge-green', label: 'Manual' },
};

const OFFER_BADGE: Record<string, string> = {
  offered: 'badge-blue', accepted: 'badge-green', declined: 'badge-orange',
  expired: 'badge-gray', revoked: 'badge-gray', cancelled: 'badge-red',
};

const fmtDT = (v: any) => v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const fmtT = (v: any) => v ? new Date(v).toLocaleTimeString('en-IN', { timeStyle: 'short' }) : '—';
const fmtTime = (t?: string) => t ? t.slice(0, 5) : '—';

function countdown(expiresAt: any): string {
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return 'expired';
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
  return `${m}m ${s.toString().padStart(2, '0')}s left`;
}

// Current round = max round; current wave = max wave within that round.
function roundWave(offers: any[]): { round: number; wave: number } {
  if (!offers?.length) return { round: 0, wave: 0 };
  const round = Math.max(...offers.map(o => o.round || 1));
  const wave = Math.max(...offers.filter(o => (o.round || 1) === round).map(o => o.wave || 1));
  return { round, wave };
}

export default function DispatchMonitorPage() {
  const qc = useQueryClient();
  const [expanded, setExpanded] = useState<number | null>(null);
  const [assignModal, setAssignModal] = useState<any>(null);
  const [gardenerId, setGardenerId] = useState('');
  const [reason, setReason] = useState('');

  const { data, isLoading, dataUpdatedAt } = useQuery({
    queryKey: ['admin-dispatch'],
    queryFn: AdminAPI.dispatchMonitor,
    refetchInterval: 15000,
  });

  const restartMut = useMutation({
    mutationFn: (id: number) => AdminAPI.restartDispatch(id),
    onSuccess: (r: any) => { toast.success(r?.message || 'Dispatch restarted'); qc.invalidateQueries({ queryKey: ['admin-dispatch'] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const assignMut = useMutation({
    mutationFn: () => AdminAPI.reassignBooking(assignModal.id, parseInt(gardenerId), reason || 'Manual assignment from dispatch monitor'),
    onSuccess: () => { toast.success('Gardener assigned'); setAssignModal(null); setGardenerId(''); setReason(''); qc.invalidateQueries({ queryKey: ['admin-dispatch'] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const { data: gardenersRaw } = useQuery({
    queryKey: ['admin-gardeners-list'],
    queryFn: () => AdminAPI.gardeners({ status: 'active', limit: 100 }),
    enabled: !!assignModal,
  });
  const rawGard: any = gardenersRaw;
  const gardeners: any[] = Array.isArray(rawGard?.gardeners) ? rawGard.gardeners : Array.isArray(rawGard) ? rawGard : (rawGard as any)?.data ?? [];

  const bookings: any[] = Array.isArray(data) ? data : (data as any)?.data ?? [];
  const counts = useMemo(() => {
    const c = { offering: 0, queued: 0, unassigned: 0, resolved: 0 };
    for (const b of bookings) {
      if (b.dispatch_state === 'offering') c.offering++;
      else if (b.dispatch_state === 'queued') c.queued++;
      else if (b.dispatch_state === 'unassigned') c.unassigned++;
      else c.resolved++;
    }
    return c;
  }, [bookings]);

  const openOffers = (b: any) => (b.dispatchOffers || []).filter((o: any) => o.status === 'offered').length;
  const canRestart = (b: any) => b.status === 'pending' && !b.gardener_id &&
    (b.dispatch_state === 'unassigned' || (b.dispatch_state === 'offering' && openOffers(b) === 0) || b.dispatch_state === 'queued');

  const chip = (label: string, n: number, color: string) => (
    <div className="card" style={{ padding: '12px 20px', display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ width: 10, height: 10, borderRadius: 99, background: color, display: 'inline-block' }} />
      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>{label}</span>
      <span style={{ fontWeight: 800, fontSize: '1.1rem' }}>{n}</span>
    </div>
  );

  return (
    <AdminLayout>
      <div style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="page-title" style={{ marginBottom: 4 }}>Dispatch Monitor</h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            Live job offers going out to gardeners in waves. Auto-refreshes every 15 s
            {dataUpdatedAt ? ` · updated ${fmtT(dataUpdatedAt)}` : ''}.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          {chip('Offering', counts.offering, '#2563eb')}
          {chip('Queued', counts.queued, '#9ca3af')}
          {chip('Unassigned', counts.unassigned, '#dc2626')}
          {chip('Resolved 24h', counts.resolved, '#16a34a')}
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Booking</th>
              <th>Customer</th>
              <th>Scheduled</th>
              <th>Area</th>
              <th>State</th>
              <th>Round / Wave</th>
              <th>Open Offers</th>
              <th>Started</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={9} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>Loading…</td></tr>
            ) : bookings.length === 0 ? (
              <tr><td colSpan={9} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                Nothing in dispatch right now — new unassigned bookings appear here automatically.
              </td></tr>
            ) : bookings.map((b: any) => {
              const rw = roundWave(b.dispatchOffers);
              const badge = STATE_BADGE[b.dispatch_state] || { cls: 'badge-gray', label: b.dispatch_state || '—' };
              const isOpen = expanded === b.id;
              return (
                <>
                  <tr key={b.id} onClick={() => setExpanded(isOpen ? null : b.id)} style={{ cursor: 'pointer' }}>
                    <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{b.booking_number}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{b.customer?.name || '—'}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{b.customer?.phone}</div>
                    </td>
                    <td>
                      {b.scheduled_date ? new Date(b.scheduled_date).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—'}
                      <span style={{ color: 'var(--gold-deep)' }}> {fmtTime(b.scheduled_time)}</span>
                    </td>
                    <td style={{ maxWidth: 220, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={b.service_address}>
                      {b.service_address || '—'}
                    </td>
                    <td>
                      <span className={`badge ${badge.cls}`}>{badge.label}</span>
                      {b.gardener?.name && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4 }}>→ {b.gardener.name}</div>}
                    </td>
                    <td>{rw.round > 0 ? `R${rw.round} · W${rw.wave}` : '—'}</td>
                    <td style={{ fontWeight: 700 }}>{openOffers(b)}</td>
                    <td style={{ fontSize: '0.78rem' }}>{fmtDT(b.dispatch_started_at)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {canRestart(b) && (
                        <button
                          className="btn btn-xs btn-outline"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (confirm(`Restart dispatch for ${b.booking_number}? A fresh round of offers goes out.`)) restartMut.mutate(b.id);
                          }}
                          disabled={restartMut.isPending}
                          style={{ marginRight: 8 }}
                        >Restart</button>
                      )}
                      {b.status === 'pending' && !b.gardener_id && (
                        <button className="btn btn-xs btn-primary" onClick={(e) => { e.stopPropagation(); setAssignModal(b); }}>Assign</button>
                      )}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr key={`${b.id}-trail`}>
                      <td colSpan={9} style={{ background: 'var(--bg)', padding: '12px 24px' }}>
                        {(b.dispatchOffers || []).length === 0 ? (
                          <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>No offers sent yet.</div>
                        ) : (
                          <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse' }}>
                            <thead>
                              <tr style={{ textAlign: 'left', color: 'var(--text-muted)' }}>
                                <th style={{ padding: '4px 8px' }}>Gardener</th>
                                <th style={{ padding: '4px 8px' }}>Round · Wave</th>
                                <th style={{ padding: '4px 8px' }}>Status</th>
                                <th style={{ padding: '4px 8px' }}>Distance</th>
                                <th style={{ padding: '4px 8px' }}>Score</th>
                                <th style={{ padding: '4px 8px' }}>Offered</th>
                                <th style={{ padding: '4px 8px' }}>Responded / Expiry</th>
                              </tr>
                            </thead>
                            <tbody>
                              {[...b.dispatchOffers]
                                .sort((a: any, y: any) => (y.round - a.round) || (y.wave - a.wave) || ((a.score ?? 0) < (y.score ?? 0) ? 1 : -1))
                                .map((o: any) => (
                                  <tr key={o.id} style={{ borderTop: '1px solid var(--border)' }}>
                                    <td style={{ padding: '6px 8px', fontWeight: 600 }}>
                                      {o.gardener?.name || `#${o.gardener_id}`}
                                      <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}> {o.gardener?.phone}</span>
                                    </td>
                                    <td style={{ padding: '6px 8px' }}>R{o.round} · W{o.wave}</td>
                                    <td style={{ padding: '6px 8px' }}><span className={`badge ${OFFER_BADGE[o.status] || 'badge-gray'}`}>{o.status}</span></td>
                                    <td style={{ padding: '6px 8px' }}>{o.distance_km != null ? `${Number(o.distance_km).toFixed(1)} km` : '—'}</td>
                                    <td style={{ padding: '6px 8px' }}>{o.score != null ? Number(o.score).toFixed(3) : '—'}</td>
                                    <td style={{ padding: '6px 8px' }}>{fmtT(o.offered_at)}</td>
                                    <td style={{ padding: '6px 8px' }}>
                                      {o.status === 'offered'
                                        ? <span style={{ color: '#1e3a8a', fontWeight: 700 }}>{countdown(o.expires_at)}</span>
                                        : fmtT(o.responded_at)}
                                    </td>
                                  </tr>
                                ))}
                            </tbody>
                          </table>
                        )}
                      </td>
                    </tr>
                  )}
                </>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Manual assign modal */}
      {assignModal && (
        <div className="modal-overlay" onClick={() => setAssignModal(null)}>
          <div className="modal-box" onClick={e => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h3>Assign {assignModal.booking_number} manually</h3>
              <button className="modal-close" onClick={() => setAssignModal(null)}>×</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 16 }}>
                Any open offers are pulled back from gardener apps the moment you assign.
              </p>
              <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: 6 }}>Gardener</label>
              <select className="input" value={gardenerId} onChange={e => setGardenerId(e.target.value)} style={{ width: '100%', marginBottom: 14 }}>
                <option value="">Select a gardener…</option>
                {gardeners.map((g: any) => {
                  const u = g.user || g;
                  return <option key={u.id} value={u.id}>{u.name} {u.phone ? `(${u.phone})` : ''}</option>;
                })}
              </select>
              <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: 6 }}>Reason (optional)</label>
              <input className="input" value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. No acceptance after escalation" style={{ width: '100%', marginBottom: 20 }} />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button className="btn btn-outline" onClick={() => setAssignModal(null)}>Cancel</button>
                <button className="btn btn-primary" disabled={!gardenerId || assignMut.isPending} onClick={() => assignMut.mutate()}>
                  {assignMut.isPending ? 'Assigning…' : 'Assign Gardener'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
