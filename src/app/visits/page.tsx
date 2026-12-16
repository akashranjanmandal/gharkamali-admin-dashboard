'use client';
// Visit Monitor: every visit with its digital proof of service — photos,
// checklist, duration, travel KM and GPS quality — flagged where something is
// missing or abnormal. Row click opens the full visit report, where ops can
// review, lock/reopen and override it (every edit needs a reason and is audited).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI, API_BASE, ApiError, getToken, qs } from '@/lib/api';
import VisitReportModal from '@/components/visits/VisitReportModal';
import { STATUS_BADGE, titleCase, dt, fmtTime, PLANT_HEALTH_LABELS } from '@/components/visits/shared';

const BOOKING_STATUSES = ['pending', 'assigned', 'en_route', 'arrived', 'in_progress', 'completed', 'customer_no_show', 'cancelled', 'failed'];

// GET /admin/visits returns { data: rows, meta: { km_threshold, duration_limits } };
// the shared req() keeps only `data`, so this reads the envelope itself.
async function fetchVisits(p: Record<string, any>): Promise<{ rows: any[]; meta: any }> {
  const t = getToken();
  const res = await fetch(`${API_BASE}/admin/visits${qs(p)}`, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json?.message || `Error ${res.status}`, res.status, json);
  return { rows: Array.isArray(json?.data) ? json.data : [], meta: json?.meta || {} };
}

const GPS_FLAG_LABELS: Record<string, string> = {
  gps_unavailable: 'GPS unavailable', high_speed: 'High speed', gps_stale: 'GPS stale',
  long_idle: 'Long idle', mock_location: 'Mock location', gps_off: 'GPS off', weak_accuracy: 'Weak accuracy',
};

function flagBadges(b: any) {
  const f = b.flags || {};
  const gps: string[] = Array.isArray(f.gps) ? f.gps : [];
  const out: JSX.Element[] = [];
  if (f.missing_photos) out.push(<span key="p" className="badge badge-red">No photos</span>);
  if (f.missing_checklist) out.push(<span key="c" className="badge badge-red">No checklist</span>);
  if (f.missing_required_items) out.push(<span key="r" className="badge badge-red">Items missing</span>);
  if (f.abnormal_duration) out.push(<span key="d" className="badge badge-orange">Duration</span>);
  if (f.abnormal_km) out.push(<span key="k" className="badge badge-orange">KM</span>);
  for (const g of gps) out.push(<span key={g} className="badge badge-orange">{GPS_FLAG_LABELS[g] || titleCase(g)}</span>);
  return out.length ? <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>{out}</div> : <span style={{ color: 'var(--text-faint)' }}>—</span>;
}

export default function VisitsMonitorPage() {
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [gardenerId, setGardenerId] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [locality, setLocality] = useState('');
  const [missing, setMissing] = useState<'' | 'photos' | 'checklist'>('');
  const [abnormal, setAbnormal] = useState<'' | 'duration' | 'km' | 'gps' | 'any'>('');
  const [needsReview, setNeedsReview] = useState(false);
  const [followUp, setFollowUp] = useState(false);
  const [viewer, setViewer] = useState<any>(null); // the clicked row

  const filters = {
    date_from: dateFrom || undefined, date_to: dateTo || undefined,
    gardener_id: gardenerId || undefined, status: status || undefined, missing: missing || undefined,
    q: q.trim() || undefined, locality: locality.trim() || undefined, abnormal: abnormal || undefined,
    needs_review: needsReview ? '1' : undefined, follow_up: followUp ? '1' : undefined,
  };
  const { data, isLoading } = useQuery({
    queryKey: ['admin-visits', filters],
    queryFn: () => fetchVisits(filters),
  });
  const rows: any[] = data?.rows ?? [];
  const meta: any = data?.meta ?? {};

  const { data: gardenersRaw } = useQuery({
    queryKey: ['admin-gardeners-list'],
    queryFn: () => AdminAPI.gardeners({ status: 'active', limit: 100 }),
  });
  const rawGard: any = gardenersRaw;
  const gardeners: any[] = Array.isArray(rawGard?.gardeners) ? rawGard.gardeners : Array.isArray(rawGard) ? rawGard : (rawGard as any)?.data ?? [];

  const toggle = (on: boolean, cls = 'btn-primary') => `btn btn-sm ${on ? cls : 'btn-outline'}`;

  return (
    <AdminLayout>
      <div style={{ marginBottom: 24 }}>
        <h1 className="page-title" style={{ marginBottom: 4 }}>Visit Monitor</h1>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          Digital proof of service per visit — photos, checklist, duration, travel and GPS. Red flags mean a completed visit is missing its evidence; amber flags are outside the limits.
          {meta.km_threshold != null && <> Travel above <strong>{meta.km_threshold} km</strong> is flagged.</>}
          {meta.duration_limits && <> Duration outside <strong>{meta.duration_limits.min}–{meta.duration_limits.max} min</strong> is flagged.</>}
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
          <label style={{ fontSize: '0.75rem' }}>Customer (name / phone)</label>
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" style={{ width: 160 }} />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Locality</label>
          <input className="input" value={locality} onChange={(e) => setLocality(e.target.value)} placeholder="e.g. Sector 50" style={{ width: 140 }} />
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
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Abnormal</label>
          <select className="input" value={abnormal} onChange={(e) => setAbnormal(e.target.value as any)}>
            <option value="">—</option>
            <option value="any">Any</option>
            <option value="duration">Duration</option>
            <option value="km">Travel KM</option>
            <option value="gps">GPS</option>
          </select>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className={toggle(missing === 'photos')} onClick={() => setMissing(missing === 'photos' ? '' : 'photos')}>Missing photos</button>
          <button className={toggle(missing === 'checklist')} onClick={() => setMissing(missing === 'checklist' ? '' : 'checklist')}>Missing checklist</button>
          <button className={toggle(needsReview)} onClick={() => setNeedsReview(!needsReview)}>Needs review</button>
          <button className={toggle(followUp)} onClick={() => setFollowUp(!followUp)}>Follow-up</button>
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
              <th>Travel</th>
              <th>Plant health</th>
              <th>Review</th>
              <th>Flags</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              Array(5).fill(0).map((_, i) => (
                <tr key={i}>{Array(12).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 18, width: '80%' }} /></td>)}</tr>
              ))
            ) : rows.length === 0 ? (
              <tr><td colSpan={12} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                No visits match these filters.
              </td></tr>
            ) : rows.map((b: any) => {
              const cl = b.checklist || {};
              const missingReq: string[] = cl.required_missing || [];
              return (
                <tr key={b.id} onClick={() => setViewer(b)} style={{ cursor: 'pointer' }}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{b.booking_number}</td>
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
                  <td style={{ fontWeight: 600 }}>{b.photos?.before ?? 0} / {b.photos?.after ?? 0}</td>
                  <td>
                    {b.has_checklist ? (
                      <div>
                        <span className={`badge ${missingReq.length ? 'badge-orange' : 'badge-green'}`}>
                          {cl.answered ?? 0} answered{cl.required ? ` · ${cl.required - missingReq.length}/${cl.required} req.` : ''}
                        </span>
                        {b.checklistResponse?.locked && <span className="badge badge-gray" style={{ marginLeft: 4 }}>locked</span>}
                        {missingReq.length > 0 && (
                          <div style={{ fontSize: '0.7rem', color: 'var(--error)', marginTop: 3 }} title={missingReq.join(', ')}>
                            Missing: {missingReq.slice(0, 3).map(titleCase).join(', ')}{missingReq.length > 3 ? '…' : ''}
                          </div>
                        )}
                      </div>
                    ) : <span style={{ color: 'var(--text-faint)' }}>—</span>}
                  </td>
                  <td style={{ color: b.flags?.abnormal_duration ? 'var(--error)' : undefined, fontWeight: b.flags?.abnormal_duration ? 700 : undefined }}>
                    {b.duration_minutes != null ? `${b.duration_minutes} min` : <span style={{ color: 'var(--text-faint)' }}>—</span>}
                  </td>
                  <td style={{ color: b.flags?.abnormal_km ? 'var(--error)' : undefined, fontWeight: b.flags?.abnormal_km ? 700 : undefined }}>
                    {b.travel_km != null ? `${Number(b.travel_km).toFixed(1)} km` : <span style={{ color: 'var(--text-faint)' }}>—</span>}
                  </td>
                  <td style={{ fontSize: '0.78rem' }}>
                    {b.plant_health_category ? PLANT_HEALTH_LABELS[b.plant_health_category] || titleCase(b.plant_health_category) : <span style={{ color: 'var(--text-faint)' }}>—</span>}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {b.needs_review && <span className="badge badge-red" title={(b.review_reasons || []).map(titleCase).join(', ')}>Needs review</span>}
                      {b.follow_up_required && <span className="badge badge-gold">Follow-up</span>}
                      {b.customer_confirmation === 'disputed' && <span className="badge badge-red">Disputed</span>}
                      {!b.needs_review && !b.follow_up_required && b.customer_confirmation !== 'disputed' && <span style={{ color: 'var(--text-faint)' }}>—</span>}
                    </div>
                  </td>
                  <td>{flagBadges(b)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {viewer && <VisitReportModal visit={viewer} onClose={() => setViewer(null)} />}
    </AdminLayout>
  );
}
