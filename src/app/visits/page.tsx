'use client';
// Visit Monitor: every visit with its digital proof of service — photo counts,
// checklist submission and duration — flagged where something is missing.
// Row click opens the full visit report (checklist, photos, materials, requests).
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { gardenerNotesOf } from '@/lib/gardenerNotes';

const BOOKING_STATUSES = ['pending', 'assigned', 'en_route', 'arrived', 'in_progress', 'completed', 'cancelled', 'failed'];

const STATUS_BADGE: Record<string, string> = {
  pending: 'badge-gray', assigned: 'badge-blue', en_route: 'badge-blue', arrived: 'badge-blue',
  in_progress: 'badge-gold', completed: 'badge-green', cancelled: 'badge-red', failed: 'badge-red',
};

const CHECK_BADGE: Record<string, { cls: string; label: string }> = {
  done: { cls: 'badge-green', label: 'Done' },
  not_required: { cls: 'badge-gray', label: 'Not required' },
  no: { cls: 'badge-red', label: 'No' },
};

const inr = (paise: number) => '₹' + ((paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const dt = (v?: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fmtT = (v: any) => (v ? new Date(v).toLocaleTimeString('en-IN', { timeStyle: 'short' }) : '—');
const fmtTime = (t?: string) => (t ? t.slice(0, 5) : '');
const fmtIST = (v?: string | null) => (v
  ? new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST'
  : '—');

// The report may carry the parsed note fields at the top level or on `booking`;
// gardenerNotesOf falls back to parsing gardener_notes when neither is present.
const reportNotesSource = (rep: any) => ({
  gardener_notes: rep?.booking?.gardener_notes ?? rep?.gardener_notes,
  gardener_note_text: rep?.gardener_note_text !== undefined ? rep.gardener_note_text : rep?.booking?.gardener_note_text,
  completed_tasks: rep?.completed_tasks ?? rep?.booking?.completed_tasks,
});
const titleCase = (s?: string) => (s || '').split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

function flagBadges(flags: any) {
  if (!flags) return null;
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      {flags.missing_photos && <span className="badge badge-red">No photos</span>}
      {flags.missing_checklist && <span className="badge badge-red">No checklist</span>}
      {flags.abnormal_duration && <span className="badge badge-orange">Duration</span>}
      {!flags.missing_photos && !flags.missing_checklist && !flags.abnormal_duration && (
        <span style={{ color: 'var(--text-faint)' }}>—</span>
      )}
    </div>
  );
}

function PhotoStrip({ title, photos }: { title: string; photos: any[] }) {
  if (!photos?.length) return null;
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
        {title} ({photos.length})
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {photos.map((p: any) => (
          <a key={p.id} href={p.url} target="_blank" rel="noopener noreferrer" title={p.taken_at ? `Taken ${fmtT(p.taken_at)}` : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={`${title} photo`} style={{ width: 92, height: 92, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--border)' }} />
          </a>
        ))}
      </div>
    </div>
  );
}

export default function VisitsMonitorPage() {
  const qc = useQueryClient();
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [gardenerId, setGardenerId] = useState('');
  const [status, setStatus] = useState('');
  const [missing, setMissing] = useState<'' | 'photos' | 'checklist'>('');
  const [viewer, setViewer] = useState<any>(null); // the clicked row

  const filters = {
    date_from: dateFrom || undefined, date_to: dateTo || undefined,
    gardener_id: gardenerId || undefined, status: status || undefined, missing: missing || undefined,
  };
  const { data, isLoading } = useQuery({
    queryKey: ['admin-visits', dateFrom, dateTo, gardenerId, status, missing],
    queryFn: () => AdminAPI.adminVisits(filters),
  });
  const rows: any[] = Array.isArray(data) ? data : (data as any)?.data ?? [];

  const { data: gardenersRaw } = useQuery({
    queryKey: ['admin-gardeners-list'],
    queryFn: () => AdminAPI.gardeners({ status: 'active', limit: 100 }),
  });
  const rawGard: any = gardenersRaw;
  const gardeners: any[] = Array.isArray(rawGard?.gardeners) ? rawGard.gardeners : Array.isArray(rawGard) ? rawGard : (rawGard as any)?.data ?? [];

  const { data: report, isLoading: reportLoading } = useQuery({
    queryKey: ['visit-report', viewer?.id],
    queryFn: () => AdminAPI.visitFullReport(viewer!.id),
    enabled: !!viewer,
  });

  const reopenMut = useMutation({
    mutationFn: (bookingId: number) => AdminAPI.reopenChecklist(bookingId),
    onSuccess: (r: any) => {
      toast.success(r?.message || 'Checklist reopened');
      qc.invalidateQueries({ queryKey: ['visit-report'] });
      qc.invalidateQueries({ queryKey: ['admin-visits'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const rep: any = report;

  return (
    <AdminLayout>
      <div style={{ marginBottom: 24 }}>
        <h1 className="page-title" style={{ marginBottom: 4 }}>Visit Monitor</h1>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          Digital proof of service per visit — photos, checklist and duration. Red flags mean a completed visit is missing its evidence.
        </p>
      </div>

      {/* Filter bar */}
      <div className="card" style={{ padding: 16, marginBottom: 16, display: 'flex', alignItems: 'flex-end', gap: 14, flexWrap: 'wrap' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>From</label>
          <input type="date" className="input" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>To</label>
          <input type="date" className="input" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Gardener</label>
          <select className="input" value={gardenerId} onChange={(e) => setGardenerId(e.target.value)}>
            <option value="">All</option>
            {gardeners.map((g: any) => {
              const u = g.user || g;
              return <option key={u.id} value={u.id}>{u.name}</option>;
            })}
          </select>
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Status</label>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            {BOOKING_STATUSES.map(s => <option key={s} value={s}>{titleCase(s)}</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className={`btn btn-sm ${missing === 'photos' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setMissing(missing === 'photos' ? '' : 'photos')}>Missing photos</button>
          <button className={`btn btn-sm ${missing === 'checklist' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setMissing(missing === 'checklist' ? '' : 'checklist')}>Missing checklist</button>
        </div>
        <span className="badge badge-gray" style={{ padding: '8px 14px', marginLeft: 'auto' }}>
          {rows.length} visit{rows.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Booking</th>
              <th>Customer</th>
              <th>Gardener</th>
              <th>Scheduled</th>
              <th>Status</th>
              <th>Photos (B/A)</th>
              <th>Checklist</th>
              <th>Duration</th>
              <th>Flags</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              Array(5).fill(0).map((_, i) => (
                <tr key={i}>{Array(9).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 18, width: '80%' }} /></td>)}</tr>
              ))
            ) : rows.length === 0 ? (
              <tr><td colSpan={9} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                No visits match these filters.
              </td></tr>
            ) : rows.map((b: any) => (
              <tr key={b.id} onClick={() => setViewer(b)} style={{ cursor: 'pointer' }}>
                <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{b.booking_number}</td>
                <td>
                  <div style={{ fontWeight: 600 }}>{b.customer?.name || '—'}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{b.customer?.phone}</div>
                </td>
                <td>
                  <div style={{ fontWeight: 600 }}>{b.gardener?.name || <span style={{ color: 'var(--text-faint)' }}>—</span>}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{b.gardener?.phone}</div>
                </td>
                <td>
                  {dt(b.scheduled_date)}
                  <span style={{ color: 'var(--gold-deep)' }}> {fmtTime(b.scheduled_time)}</span>
                </td>
                <td><span className={`badge ${STATUS_BADGE[b.status] || 'badge-gray'}`}>{titleCase(b.status)}</span></td>
                <td style={{ fontWeight: 700 }}>
                  {b.photos?.before ?? 0} / {b.photos?.after ?? 0}
                </td>
                <td>
                  {b.has_checklist
                    ? <span className="badge badge-green">Submitted{b.checklistResponse?.locked ? ' · locked' : ''}</span>
                    : <span style={{ color: 'var(--text-faint)' }}>—</span>}
                </td>
                <td>{b.duration_minutes != null ? `${b.duration_minutes} min` : <span style={{ color: 'var(--text-faint)' }}>—</span>}</td>
                <td>{flagBadges(b.flags)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Report viewer */}
      {viewer && (
        <div className="modal-overlay" onClick={() => setViewer(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 780, width: '94%', maxHeight: '88vh', overflow: 'auto' }}>
            <div className="modal-header">
              <h3>Visit report — {viewer.booking_number}</h3>
              <button className="modal-close" onClick={() => setViewer(null)}>✕</button>
            </div>
            <div className="modal-body">
              {reportLoading || !rep ? (
                <div className="skeleton" style={{ height: 120 }} />
              ) : (
                <>
                  {/* Booking summary */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12, marginBottom: 18 }}>
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>CUSTOMER</div>
                      <div style={{ fontWeight: 600 }}>{rep.booking?.customer?.name || '—'}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>GARDENER</div>
                      <div style={{ fontWeight: 600 }}>{rep.booking?.gardener?.name || '—'}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>STATUS</div>
                      <span className={`badge ${STATUS_BADGE[rep.booking?.status] || 'badge-gray'}`}>{titleCase(rep.booking?.status)}</span>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>SCHEDULED</div>
                      <div>{dt(rep.booking?.scheduled_date)} {fmtTime(rep.booking?.scheduled_time)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>STARTED</div>
                      <div>{fmtIST(rep.booking?.started_at)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>COMPLETED</div>
                      <div>{fmtIST(rep.booking?.completed_at)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>DURATION</div>
                      <div>{rep.duration_minutes != null ? `${rep.duration_minutes} min` : '—'}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>TRAVEL</div>
                      <div>{rep.travel_km != null ? `${rep.travel_km} km` : '—'}</div>
                    </div>
                  </div>
                  <div style={{ marginBottom: 18 }}>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>ADDRESS</div>
                    <div style={{ fontSize: '0.84rem' }}>{rep.booking?.service_address || '—'}</div>
                  </div>
                  {(rep.booking?.rating != null || rep.booking?.review) && (
                    <div className="card" style={{ padding: 12, marginBottom: 18, background: 'var(--bg)' }}>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, marginBottom: 4 }}>CUSTOMER RATING</div>
                      <div style={{ fontWeight: 700 }}>{rep.booking?.rating != null ? `${rep.booking.rating} / 5` : '—'}</div>
                      {rep.booking?.review && <div style={{ fontSize: '0.84rem', marginTop: 4 }}>&ldquo;{rep.booking.review}&rdquo;</div>}
                      {Array.isArray(rep.booking?.rating_tags) && rep.booking.rating_tags.length > 0 && (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                          {rep.booking.rating_tags.map((t: string) => <span key={t} className="badge badge-outline">{titleCase(t)}</span>)}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Notes — gardener's note (parsed, never raw JSON) and the customer's booking notes */}
                  {(() => {
                    const { tasks, notes } = gardenerNotesOf(reportNotesSource(rep));
                    const customerNotes = typeof rep.booking?.customer_notes === 'string' ? rep.booking.customer_notes.trim() : '';
                    // completed_tasks come from the gardener app's quick checklist; only list
                    // them when the structured checklist below has nothing to show.
                    const showTasks = tasks.length > 0 && !(rep.checklist?.items?.length > 0);
                    return (
                      <div style={{ marginBottom: 18 }}>
                        <h4 style={{ fontSize: '0.85rem', marginBottom: 8 }}>Notes</h4>
                        <div className="card" style={{ padding: 12, background: 'var(--bg)', display: 'grid', gap: 10 }}>
                          <div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, marginBottom: 2 }}>GARDENER NOTE</div>
                            <div style={{ fontSize: '0.84rem', whiteSpace: 'pre-line', color: notes ? undefined : 'var(--text-faint)' }}>{notes || '—'}</div>
                          </div>
                          {showTasks && (
                            <div>
                              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, marginBottom: 4 }}>TASKS MARKED DONE</div>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                {tasks.map((t, i) => <span key={i} className="badge badge-green">{t}</span>)}
                              </div>
                            </div>
                          )}
                          <div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, marginBottom: 2 }}>CUSTOMER NOTES</div>
                            <div style={{ fontSize: '0.84rem', whiteSpace: 'pre-line', color: customerNotes ? undefined : 'var(--text-faint)' }}>{customerNotes || '—'}</div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Checklist */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                    <h4 style={{ fontSize: '0.85rem', margin: 0 }}>Checklist</h4>
                    {rep.checklist?.locked && (
                      <>
                        <span className="badge badge-gray">Locked</span>
                        <button className="btn btn-xs btn-outline" disabled={reopenMut.isPending}
                          onClick={() => {
                            if (confirm('Reopen this checklist so the gardener can edit it again?')) reopenMut.mutate(viewer.id);
                          }}>
                          {reopenMut.isPending ? 'Reopening…' : 'Reopen Checklist'}
                        </button>
                      </>
                    )}
                  </div>
                  {!rep.checklist ? (
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 18 }}>No checklist submitted for this visit.</p>
                  ) : (
                    <div style={{ marginBottom: 18 }}>
                      <table className="admin-table" style={{ fontSize: '0.82rem' }}>
                        <thead><tr><th>Item</th><th>Status</th><th>Note</th></tr></thead>
                        <tbody>
                          {(rep.checklist.items || []).map((it: any) => {
                            const cb = CHECK_BADGE[it.status] || { cls: 'badge-gray', label: it.status };
                            return (
                              <tr key={it.key}>
                                <td>{it.label || titleCase(it.key)}</td>
                                <td><span className={`badge ${cb.cls}`}>{cb.label}</span></td>
                                <td style={{ color: 'var(--text-muted)' }}>{it.note || '—'}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      {(rep.checklist.next_action || rep.checklist.next_action_date) && (
                        <p style={{ fontSize: '0.82rem', marginTop: 8 }}>
                          <strong>Next action:</strong> {rep.checklist.next_action || '—'}
                          {rep.checklist.next_action_date ? ` · ${dt(rep.checklist.next_action_date)}` : ''}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Plant health */}
                  {Array.isArray(rep.plant_health) && rep.plant_health.length > 0 && (
                    <div style={{ marginBottom: 18 }}>
                      <h4 style={{ fontSize: '0.85rem', marginBottom: 8 }}>Plant health</h4>
                      {rep.plant_health.map((h: any) => (
                        <div key={h.id} className="card" style={{ padding: 10, marginBottom: 8, background: 'var(--bg)' }}>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                            {(h.conditions || []).map((c: string) => (
                              <span key={c} className={`badge ${c === 'healthy' ? 'badge-green' : 'badge-orange'}`}>{titleCase(c)}</span>
                            ))}
                          </div>
                          {h.remarks && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{h.remarks}</div>}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Materials */}
                  {Array.isArray(rep.materials) && rep.materials.length > 0 && (
                    <div style={{ marginBottom: 18 }}>
                      <h4 style={{ fontSize: '0.85rem', marginBottom: 8 }}>Materials used</h4>
                      <table className="admin-table" style={{ fontSize: '0.82rem' }}>
                        <thead><tr><th>Item</th><th>Quantity</th><th>Type</th><th>Next due</th></tr></thead>
                        <tbody>
                          {rep.materials.map((m: any) => (
                            <tr key={m.id}>
                              <td>{m.item}</td>
                              <td>{m.quantity || '—'} {m.unit || ''}</td>
                              <td>{m.material_type ? titleCase(m.material_type) : '—'}</td>
                              <td>{m.next_due_date ? dt(m.next_due_date) : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Photos */}
                  <h4 style={{ fontSize: '0.85rem', marginBottom: 8 }}>Photos</h4>
                  {(!rep.photos || (!rep.photos.before?.length && !rep.photos.after?.length && !rep.photos.other?.length)) ? (
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 18 }}>No photos uploaded.</p>
                  ) : (
                    <div style={{ marginBottom: 18 }}>
                      <PhotoStrip title="Before" photos={rep.photos.before} />
                      <PhotoStrip title="After" photos={rep.photos.after} />
                      <PhotoStrip title="Other" photos={rep.photos.other} />
                    </div>
                  )}

                  {/* Customer requests raised on this visit */}
                  {Array.isArray(rep.customer_requests) && rep.customer_requests.length > 0 && (
                    <div>
                      <h4 style={{ fontSize: '0.85rem', marginBottom: 8 }}>Customer requests on this visit</h4>
                      <table className="admin-table" style={{ fontSize: '0.82rem' }}>
                        <thead><tr><th>Category</th><th>Details</th><th>Status</th><th>Quote</th></tr></thead>
                        <tbody>
                          {rep.customer_requests.map((r: any) => (
                            <tr key={r.id}>
                              <td>{titleCase(r.category)}</td>
                              <td style={{ color: 'var(--text-muted)', maxWidth: 260 }}>{r.details || '—'}</td>
                              <td><span className="badge badge-outline">{titleCase(r.status)}</span></td>
                              <td>{r.quote_amount_paise ? inr(r.quote_amount_paise) : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
