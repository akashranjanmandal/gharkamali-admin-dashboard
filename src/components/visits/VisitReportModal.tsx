'use client';
// Admin visit report: the full report (staff view — hidden photos, GPS flags,
// review state) plus the ops overrides. Every edit carries a reason and is
// written to the visit audit trail server-side.
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { OpsAPI } from '@/lib/opsApi';
import { usePagePerms } from '@/lib/perms';
import { gardenerNotesOf } from '@/lib/gardenerNotes';
import {
  STATUS_BADGE, CHECK_BADGE, CHECK_STATUSES, PLANT_HEALTH_LABELS, PLANT_HEALTH_CATEGORIES, OPS_TASK_TYPES,
  titleCase, inr, dt, fmtT, fmtTime, fmtIST,
} from './shared';

// The report may carry the parsed note fields at the top level or on `booking`.
const reportNotesSource = (rep: any) => ({
  gardener_notes: rep?.booking?.gardener_notes ?? rep?.gardener_notes,
  gardener_note_text: rep?.gardener_note_text !== undefined ? rep.gardener_note_text : rep?.booking?.gardener_note_text,
  completed_tasks: rep?.completed_tasks ?? rep?.booking?.completed_tasks,
});

const label = (t: string) => <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>{t}</div>;
const askReason = (msg: string): string | null => {
  const r = window.prompt(msg);
  if (r === null) return null;
  if (!r.trim()) { toast.error('A reason is required'); return null; }
  return r.trim();
};

function PhotoStrip({ title, photos, onToggle, busy }: { title: string; photos: any[]; onToggle?: (p: any) => void; busy: boolean }) {
  if (!photos?.length) return null;
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
        {title} ({photos.length})
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {photos.map((p: any) => (
          <div key={p.id} style={{ width: 96, textAlign: 'center' }}>
            <a href={p.url} target="_blank" rel="noopener noreferrer"
              title={[p.caption, p.taken_at ? `Taken ${fmtT(p.taken_at)}` : null, p.capture_source ? `Source: ${p.capture_source}` : null, p.hidden ? `Hidden: ${p.hidden_reason || ''}` : null].filter(Boolean).join('\n')}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`${title} photo`} style={{ width: 92, height: 92, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--border)', opacity: p.hidden ? 0.35 : 1, filter: p.hidden ? 'grayscale(1)' : undefined }} />
            </a>
            {p.capture_source === 'gallery' && <div className="badge badge-orange" style={{ fontSize: '0.6rem', marginTop: 2 }}>Gallery</div>}
            {onToggle && <button className="btn btn-xs btn-ghost" style={{ marginTop: 2, fontSize: '0.68rem' }} disabled={busy} onClick={() => onToggle(p)}>
              {p.hidden ? 'Unhide' : 'Hide'}
            </button>}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function VisitReportModal({ visit, onClose }: { visit: any; onClose: () => void }) {
  const qc = useQueryClient();
  const pp = usePagePerms('operations');
  const bookingId: number = visit.id;
  const [view, setView] = useState<'report' | 'audit' | 'gps'>('report');
  const [editChecklist, setEditChecklist] = useState(false);
  const [clItems, setClItems] = useState<any[]>([]);
  const [clReason, setClReason] = useState('');
  const [summaryForm, setSummaryForm] = useState<any>(null);
  const [taskForm, setTaskForm] = useState<any>(null);

  const { data: report, isLoading } = useQuery({
    queryKey: ['visit-report', bookingId],
    queryFn: () => OpsAPI.visitReport(bookingId),
  });
  const { data: audit, isLoading: auditLoading } = useQuery({
    queryKey: ['visit-audit', bookingId],
    queryFn: () => OpsAPI.visitAudit(bookingId),
    enabled: view === 'audit',
  });
  const { data: trail, isLoading: trailLoading } = useQuery({
    queryKey: ['visit-trail', bookingId],
    queryFn: () => OpsAPI.visitTrail(bookingId),
    enabled: view === 'gps',
  });
  const rep: any = report;

  useEffect(() => { if (rep?.checklist?.items) setClItems(rep.checklist.items.map((i: any) => ({ ...i }))); }, [rep]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['visit-report', bookingId] });
    qc.invalidateQueries({ queryKey: ['visit-audit', bookingId] });
    qc.invalidateQueries({ queryKey: ['admin-visits'] });
  };
  const act = useMutation({
    mutationFn: (fn: () => Promise<any>) => fn(),
    onSuccess: (r: any) => { toast.success(r?.message || 'Saved'); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const run = (fn: () => Promise<any>, msg: string) => act.mutate(() => fn().then((r) => ({ ...(r || {}), message: msg })));

  const summary = rep?.summary || {};
  const locked = !!rep?.locked;
  const completed = rep?.booking?.status === 'completed';

  const togglePhoto = (p: any) => {
    const reason = askReason(p.hidden ? 'Restore this photo to the customer report. Reason:' : 'Hide this photo from the customer report. Reason:');
    if (!reason) return;
    run(() => (p.hidden ? OpsAPI.unhideVisitPhoto(bookingId, p.id, reason) : OpsAPI.hideVisitPhoto(bookingId, p.id, reason)),
      p.hidden ? 'Photo restored' : 'Photo hidden from the customer report');
  };

  const saveChecklist = () => {
    if (!clReason.trim()) { toast.error('A reason is required for every report edit'); return; }
    const items = clItems.map((i) => ({ key: i.key, label: i.label, status: i.status, ...(i.note ? { note: i.note } : {}), ...(i.details ? { details: i.details } : {}) }));
    act.mutate(() => OpsAPI.editVisitChecklist(bookingId, { items, reason: clReason.trim() }).then(() => ({ message: 'Checklist updated' })), {
      onSuccess: () => { setEditChecklist(false); setClReason(''); },
    });
  };

  const openSummary = () => setSummaryForm({
    plant_health_category: summary.plant_health_category || '',
    plant_health_note: summary.plant_health_note || '',
    follow_up_required: !!summary.follow_up_required,
    follow_up_reason: summary.follow_up_reason || '',
    follow_up_date: summary.follow_up_date ? String(summary.follow_up_date).slice(0, 10) : '',
    needs_review: !!summary.needs_review,
    gardener_notes: gardenerNotesOf(reportNotesSource(rep)).notes || '',
    reason: '',
  });
  const saveSummary = () => {
    const f = summaryForm;
    if (!f.reason.trim()) { toast.error('A reason is required for every report edit'); return; }
    if (f.follow_up_required && !f.follow_up_reason.trim()) { toast.error('Give a follow-up reason'); return; }
    const body: any = {
      plant_health_category: f.plant_health_category || null,
      plant_health_note: f.plant_health_note,
      follow_up_required: f.follow_up_required,
      follow_up_reason: f.follow_up_reason,
      follow_up_date: f.follow_up_date || null,
      needs_review: f.needs_review,
      gardener_notes: f.gardener_notes,
      reason: f.reason.trim(),
    };
    act.mutate(() => OpsAPI.editVisitSummary(bookingId, body).then(() => ({ message: 'Report updated' })), { onSuccess: () => setSummaryForm(null) });
  };

  const openTask = () => setTaskForm({
    type: summary.needs_review ? 'visit_review' : summary.follow_up_required ? 'follow_up' : 'other',
    title: `Visit ${visit.booking_number}: `, description: '', due_date: '',
  });
  const saveTask = () => {
    if (!taskForm.title.trim()) { toast.error('Title is required'); return; }
    act.mutate(() => OpsAPI.createOpsTask({
      type: taskForm.type, title: taskForm.title.trim(), description: taskForm.description.trim() || undefined,
      due_date: taskForm.due_date || undefined, booking_id: bookingId,
      customer_id: rep?.booking?.customer?.id || visit.customer?.id || undefined,
      gardener_id: rep?.booking?.gardener?.id || visit.gardener?.id || undefined,
    }).then(() => ({ message: 'Ops task created' })), { onSuccess: () => setTaskForm(null) });
  };

  const pest = rep?.pest_control;
  const busy = act.isPending;
  const au: any = audit;
  const tr: any = trail;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 860, width: '95%', maxHeight: '90vh', overflow: 'auto' }}>
        <div className="modal-header">
          <h3>Visit report — {visit.booking_number}</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          {/* Actions + view switch */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
            {(['report', 'audit', 'gps'] as const).map((v) => (
              <button key={v} className={`btn btn-sm ${view === v ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setView(v)}>
                {v === 'report' ? 'Report' : v === 'audit' ? 'Audit trail' : 'GPS trail'}
              </button>
            ))}
            <span style={{ flex: 1 }} />
            {rep && (
              <>
                {rep.report_status && <span className="badge badge-outline">{titleCase(rep.report_status)}</span>}
                {locked ? <span className="badge badge-gray">Locked</span> : completed ? <span className="badge badge-gold">Reopened</span> : null}
                {summary.needs_review && pp.edit && (
                  <button className="btn btn-xs btn-primary" disabled={busy} onClick={() => {
                    const note = window.prompt('Mark this visit as reviewed. Note (optional):');
                    if (note === null) return;
                    run(() => OpsAPI.markVisitReviewed(bookingId, note.trim() || undefined), 'Marked as reviewed');
                  }}>Mark reviewed</button>
                )}
                {locked && pp.edit && (
                  <button className="btn btn-xs btn-outline" disabled={busy} onClick={() => {
                    const r = askReason('Reopen this report so the gardener can edit it again. Reason:');
                    if (r) run(() => OpsAPI.reopenVisit(bookingId, r), 'Report reopened for gardener edits');
                  }}>Reopen</button>
                )}
                {!locked && completed && pp.edit && (
                  <button className="btn btn-xs btn-outline" disabled={busy} onClick={() => {
                    const r = askReason('Lock this report again. Reason:');
                    if (r) run(() => OpsAPI.lockVisit(bookingId, r), 'Report locked');
                  }}>Lock</button>
                )}
                {pp.edit && <button className="btn btn-xs btn-outline" onClick={openSummary}>Edit summary</button>}
                {pp.create && <button className="btn btn-xs btn-outline" onClick={openTask}>Create ops task</button>}
              </>
            )}
          </div>

          {/* Edit summary form */}
          {summaryForm && (
            <div className="card" style={{ padding: 14, marginBottom: 16, background: 'var(--bg)' }}>
              <h4 style={{ fontSize: '0.85rem', marginBottom: 10 }}>Edit report summary</h4>
              <div className="form-row">
                <div className="form-group">
                  <label>Overall plant health</label>
                  <select className="input" value={summaryForm.plant_health_category} onChange={(e) => setSummaryForm({ ...summaryForm, plant_health_category: e.target.value })}>
                    <option value="">— not set —</option>
                    {PLANT_HEALTH_CATEGORIES.map((c) => <option key={c} value={c}>{PLANT_HEALTH_LABELS[c]}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Plant health note</label>
                  <input className="input" value={summaryForm.plant_health_note} onChange={(e) => setSummaryForm({ ...summaryForm, plant_health_note: e.target.value })} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input type="checkbox" checked={summaryForm.follow_up_required} onChange={(e) => setSummaryForm({ ...summaryForm, follow_up_required: e.target.checked })} />
                    Follow-up required
                  </label>
                  {summaryForm.follow_up_required && (
                    <input className="input" placeholder="Follow-up reason" value={summaryForm.follow_up_reason} onChange={(e) => setSummaryForm({ ...summaryForm, follow_up_reason: e.target.value })} />
                  )}
                </div>
                <div className="form-group">
                  <label>Follow-up date</label>
                  <input type="date" className="input" value={summaryForm.follow_up_date} onChange={(e) => setSummaryForm({ ...summaryForm, follow_up_date: e.target.value })} />
                </div>
                <div className="form-group">
                  <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input type="checkbox" checked={summaryForm.needs_review} onChange={(e) => setSummaryForm({ ...summaryForm, needs_review: e.target.checked })} />
                    Needs review
                  </label>
                </div>
              </div>
              <div className="form-group">
                <label>Gardener note (shown on the customer report)</label>
                <textarea className="input" rows={3} value={summaryForm.gardener_notes} onChange={(e) => setSummaryForm({ ...summaryForm, gardener_notes: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Reason for this edit (required, audited)</label>
                <input className="input" value={summaryForm.reason} onChange={(e) => setSummaryForm({ ...summaryForm, reason: e.target.value })} />
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button className="btn btn-sm btn-ghost" onClick={() => setSummaryForm(null)}>Cancel</button>
                <button className="btn btn-sm btn-primary" disabled={busy} onClick={saveSummary}>{busy ? 'Saving…' : 'Save summary'}</button>
              </div>
            </div>
          )}

          {/* Create ops task form */}
          {taskForm && (
            <div className="card" style={{ padding: 14, marginBottom: 16, background: 'var(--bg)' }}>
              <h4 style={{ fontSize: '0.85rem', marginBottom: 10 }}>New ops task for this visit</h4>
              <div className="form-row">
                <div className="form-group">
                  <label>Type</label>
                  <select className="input" value={taskForm.type} onChange={(e) => setTaskForm({ ...taskForm, type: e.target.value })}>
                    {OPS_TASK_TYPES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Due date</label>
                  <input type="date" className="input" value={taskForm.due_date} onChange={(e) => setTaskForm({ ...taskForm, due_date: e.target.value })} />
                </div>
              </div>
              <div className="form-group">
                <label>Title</label>
                <input className="input" value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Description</label>
                <textarea className="input" rows={2} value={taskForm.description} onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })} />
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button className="btn btn-sm btn-ghost" onClick={() => setTaskForm(null)}>Cancel</button>
                <button className="btn btn-sm btn-primary" disabled={busy} onClick={saveTask}>{busy ? 'Creating…' : 'Create task'}</button>
              </div>
            </div>
          )}

          {view === 'audit' && (
            auditLoading ? <div className="skeleton" style={{ height: 120 }} /> : (
              <>
                <h4 style={{ fontSize: '0.85rem', marginBottom: 8 }}>Edit trail</h4>
                {(au?.audits || []).length === 0 ? (
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 18 }}>No admin edits on this report.</p>
                ) : (
                  <table className="admin-table" style={{ fontSize: '0.8rem', marginBottom: 18 }}>
                    <thead><tr><th>When</th><th>By</th><th>What</th><th>Action</th><th>Reason</th></tr></thead>
                    <tbody>
                      {au.audits.map((a: any) => (
                        <tr key={a.id}>
                          <td style={{ whiteSpace: 'nowrap' }}>{fmtIST(a.created_at || a.createdAt)}</td>
                          <td>{a.actor_name || `#${a.actor_id || '—'}`}<div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{a.actor_role}</div></td>
                          <td>{titleCase(a.entity)}{a.entity_id ? ` #${a.entity_id}` : ''}</td>
                          <td><span className="badge badge-outline">{titleCase(a.action)}</span></td>
                          <td style={{ color: 'var(--text-muted)', maxWidth: 260 }}>{a.reason || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <h4 style={{ fontSize: '0.85rem', marginBottom: 8 }}>Checklist versions</h4>
                {(au?.checklist_versions || []).length === 0 ? (
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>No checklist saved yet.</p>
                ) : (
                  <table className="admin-table" style={{ fontSize: '0.8rem' }}>
                    <thead><tr><th>Version</th><th>Saved</th><th>By</th><th>Answers</th><th>Reason</th></tr></thead>
                    <tbody>
                      {au.checklist_versions.map((v: any) => (
                        <tr key={v.id}>
                          <td style={{ fontWeight: 700 }}>v{v.version}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>{fmtIST(v.created_at || v.createdAt)}</td>
                          <td>{titleCase(v.saved_role) || '—'}</td>
                          <td style={{ fontSize: '0.74rem' }}>
                            {(Array.isArray(v.items) ? v.items : []).map((i: any) => `${i.label || titleCase(i.key)}: ${CHECK_BADGE[i.status]?.label || i.status}`).join(' · ') || '—'}
                          </td>
                          <td style={{ color: 'var(--text-muted)' }}>{v.reason || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            )
          )}

          {view === 'gps' && (
            trailLoading || !tr ? <div className="skeleton" style={{ height: 120 }} /> : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12, marginBottom: 16 }}>
                  <div>{label('TRAVEL KM')}<div style={{ fontWeight: 700 }}>{tr.travel_km != null ? `${tr.travel_km} km` : '—'}</div></div>
                  <div>{label('KM DURING SERVICE')}<div style={{ fontWeight: 700 }}>{tr.service_km != null ? `${tr.service_km} km` : '—'}</div></div>
                  <div>{label('MAX SPEED')}<div style={{ fontWeight: 700 }}>{tr.max_speed_kmh != null ? `${tr.max_speed_kmh} km/h` : '—'}</div></div>
                  <div>{label('GPS STATUS')}<div style={{ fontWeight: 700 }}>{titleCase(tr.gps_status) || '—'}</div></div>
                  <div>{label('POINTS')}<div style={{ fontWeight: 700 }}>{(tr.points || []).length}</div></div>
                </div>
                {(tr.flags || []).length > 0 && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
                    {tr.flags.map((f: string) => <span key={f} className="badge badge-orange">{titleCase(f)}</span>)}
                  </div>
                )}
                <h4 style={{ fontSize: '0.85rem', marginBottom: 8 }}>Timeline</h4>
                <table className="admin-table" style={{ fontSize: '0.8rem', marginBottom: 16 }}>
                  <thead><tr><th>Step</th><th>Time</th><th>Location</th></tr></thead>
                  <tbody>
                    {[
                      ['En route', tr.timeline?.en_route_at, null],
                      ['Arrived', tr.timeline?.arrived_at, tr.markers?.arrival],
                      ['Visit started', tr.timeline?.started_at, tr.markers?.visit_start],
                      ['Completed', tr.timeline?.completed_at, tr.markers?.visit_end],
                    ].map(([name, at, m]: any) => (
                      <tr key={name}>
                        <td>{name}</td>
                        <td>{fmtIST(at)}</td>
                        <td style={{ fontSize: '0.75rem' }}>
                          {m ? (
                            <a href={`https://maps.google.com/?q=${m.latitude},${m.longitude}`} target="_blank" rel="noopener noreferrer">
                              {Number(m.latitude).toFixed(5)}, {Number(m.longitude).toFixed(5)}
                            </a>
                          ) : '—'}
                          {m?.distance_m != null && <span style={{ color: 'var(--text-muted)' }}> · {Math.round(m.distance_m)} m from address</span>}
                          {m?.accuracy_m != null && <span style={{ color: 'var(--text-muted)' }}> · ±{Math.round(m.accuracy_m)} m</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {(tr.gps_events || []).length > 0 && (
                  <>
                    <h4 style={{ fontSize: '0.85rem', marginBottom: 8 }}>GPS events</h4>
                    <table className="admin-table" style={{ fontSize: '0.8rem' }}>
                      <thead><tr><th>When</th><th>Event</th></tr></thead>
                      <tbody>
                        {tr.gps_events.map((ev: any, i: number) => (
                          <tr key={i}><td>{fmtIST(ev.at)}</td><td>{titleCase(ev.status || ev.type || ev.event || JSON.stringify(ev))}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </>
            )
          )}

          {view === 'report' && (isLoading || !rep ? (
            <div className="skeleton" style={{ height: 120 }} />
          ) : (
            <>
              {/* Booking summary */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12, marginBottom: 18 }}>
                <div>{label('CUSTOMER')}<div style={{ fontWeight: 600 }}>{rep.booking?.customer?.name || '—'}</div></div>
                <div>{label('GARDENER')}<div style={{ fontWeight: 600 }}>{rep.booking?.gardener?.name || '—'}</div></div>
                <div>{label('STATUS')}<span className={`badge ${STATUS_BADGE[rep.booking?.status] || 'badge-gray'}`}>{titleCase(rep.booking?.status)}</span></div>
                <div>{label('SCHEDULED')}<div>{dt(rep.booking?.scheduled_date)} {fmtTime(rep.booking?.scheduled_time)}</div></div>
                <div>{label('STARTED')}<div>{fmtIST(rep.booking?.started_at)}</div></div>
                <div>{label('COMPLETED')}<div>{fmtIST(rep.booking?.completed_at)}</div></div>
                <div>{label('DURATION')}<div>{rep.duration_minutes != null ? `${rep.duration_minutes} min` : '—'}</div></div>
                <div>{label('TRAVEL')}<div>{rep.travel_km != null ? `${rep.travel_km} km` : '—'}</div></div>
                <div>{label('PLANT HEALTH')}<div style={{ fontWeight: 600 }}>{summary.plant_health_label || (rep.overall_plant_health ? PLANT_HEALTH_LABELS[rep.overall_plant_health] : '—')}</div></div>
              </div>
              <div style={{ marginBottom: 18 }}>
                {label('ADDRESS')}
                <div style={{ fontSize: '0.84rem' }}>{rep.booking?.service_address || '—'}</div>
              </div>

              {/* Review / follow-up / customer confirmation */}
              {(summary.needs_review || summary.follow_up_required || summary.customer_confirmation || summary.plant_health_note || (summary.flags || []).length > 0) && (
                <div className="card" style={{ padding: 12, marginBottom: 18, background: 'var(--bg)', display: 'grid', gap: 8 }}>
                  {summary.needs_review && (
                    <div><span className="badge badge-red">Needs review</span>
                      {(summary.review_reasons || []).length > 0 && <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}> {summary.review_reasons.map(titleCase).join(', ')}</span>}
                    </div>
                  )}
                  {summary.reviewed_at && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Reviewed {fmtIST(summary.reviewed_at)}{summary.review_note ? ` — ${summary.review_note}` : ''}</div>}
                  {summary.follow_up_required && (
                    <div style={{ fontSize: '0.82rem' }}><span className="badge badge-gold">Follow-up</span> {summary.follow_up_reason || ''}{summary.follow_up_date ? ` · by ${dt(summary.follow_up_date)}` : ''}</div>
                  )}
                  {summary.plant_health_note && <div style={{ fontSize: '0.82rem' }}><strong>Plant health note:</strong> {summary.plant_health_note}</div>}
                  {summary.customer_confirmation && (
                    <div style={{ fontSize: '0.82rem' }}>
                      <span className={`badge ${summary.customer_confirmation === 'disputed' ? 'badge-red' : 'badge-green'}`}>Customer {summary.customer_confirmation}</span>
                      {summary.customer_confirmation_note ? ` “${summary.customer_confirmation_note}”` : ''}
                    </div>
                  )}
                  {(summary.flags || []).length > 0 && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {summary.flags.map((f: string) => <span key={f} className="badge badge-orange">{titleCase(f)}</span>)}
                    </div>
                  )}
                </div>
              )}

              {(rep.booking?.rating != null || rep.booking?.review) && (
                <div className="card" style={{ padding: 12, marginBottom: 18, background: 'var(--bg)' }}>
                  {label('CUSTOMER RATING')}
                  <div style={{ fontWeight: 700 }}>{rep.booking?.rating != null ? `${rep.booking.rating} / 5` : '—'}</div>
                  {rep.booking?.review && <div style={{ fontSize: '0.84rem', marginTop: 4 }}>&ldquo;{rep.booking.review}&rdquo;</div>}
                  {Array.isArray(rep.booking?.rating_tags) && rep.booking.rating_tags.length > 0 && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                      {rep.booking.rating_tags.map((t: string) => <span key={t} className="badge badge-outline">{titleCase(t)}</span>)}
                    </div>
                  )}
                </div>
              )}

              {/* Notes */}
              {(() => {
                const { tasks, notes } = gardenerNotesOf(reportNotesSource(rep));
                const customerNotes = typeof rep.booking?.customer_notes === 'string' ? rep.booking.customer_notes.trim() : '';
                const showTasks = tasks.length > 0 && !(rep.checklist?.items?.length > 0);
                return (
                  <div style={{ marginBottom: 18 }}>
                    <h4 style={{ fontSize: '0.85rem', marginBottom: 8 }}>Notes</h4>
                    <div className="card" style={{ padding: 12, background: 'var(--bg)', display: 'grid', gap: 10 }}>
                      <div>
                        {label('GARDENER NOTE')}
                        <div style={{ fontSize: '0.84rem', whiteSpace: 'pre-line', color: notes ? undefined : 'var(--text-faint)' }}>{notes || '—'}</div>
                      </div>
                      {showTasks && (
                        <div>
                          {label('TASKS MARKED DONE')}
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {tasks.map((t, i) => <span key={i} className="badge badge-green">{t}</span>)}
                          </div>
                        </div>
                      )}
                      <div>
                        {label('CUSTOMER NOTES')}
                        <div style={{ fontSize: '0.84rem', whiteSpace: 'pre-line', color: customerNotes ? undefined : 'var(--text-faint)' }}>{customerNotes || '—'}</div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Checklist */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <h4 style={{ fontSize: '0.85rem', margin: 0 }}>Checklist</h4>
                {rep.checklist && !editChecklist && pp.edit && (
                  <button className="btn btn-xs btn-outline" onClick={() => setEditChecklist(true)}>Edit answers</button>
                )}
              </div>
              {!rep.checklist ? (
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 18 }}>No checklist submitted for this visit.</p>
              ) : (
                <div style={{ marginBottom: 18 }}>
                  <table className="admin-table" style={{ fontSize: '0.82rem' }}>
                    <thead><tr><th>Item</th><th>Status</th><th>Details</th><th>Note</th></tr></thead>
                    <tbody>
                      {(editChecklist ? clItems : rep.checklist.items || []).map((it: any, idx: number) => {
                        const cb = CHECK_BADGE[it.status] || { cls: 'badge-gray', label: it.status };
                        const d = it.details;
                        return (
                          <tr key={it.key}>
                            <td>{it.label || titleCase(it.key)}</td>
                            <td>
                              {editChecklist ? (
                                <select className="input" style={{ minWidth: 130 }} value={it.status}
                                  onChange={(e) => setClItems((prev) => prev.map((x, i) => (i === idx ? { ...x, status: e.target.value } : x)))}>
                                  {CHECK_STATUSES.map((s) => <option key={s} value={s}>{CHECK_BADGE[s].label}</option>)}
                                </select>
                              ) : <span className={`badge ${cb.cls}`}>{cb.label}</span>}
                            </td>
                            <td style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                              {d ? [d.material, d.quantity && `${d.quantity}${d.unit ? ' ' + d.unit : ''}`, d.area_treated, d.next_due_date && `next ${dt(d.next_due_date)}`].filter(Boolean).join(' · ') || '—' : '—'}
                            </td>
                            <td style={{ color: 'var(--text-muted)' }}>{it.note || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {editChecklist && (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
                      <input className="input" style={{ flex: 1, minWidth: 220 }} placeholder="Reason for this edit (required, audited)" value={clReason} onChange={(e) => setClReason(e.target.value)} />
                      <button className="btn btn-sm btn-ghost" onClick={() => { setEditChecklist(false); setClItems(rep.checklist.items.map((i: any) => ({ ...i }))); setClReason(''); }}>Cancel</button>
                      <button className="btn btn-sm btn-primary" disabled={busy} onClick={saveChecklist}>{busy ? 'Saving…' : 'Save checklist'}</button>
                    </div>
                  )}
                  {(rep.checklist.next_action || rep.checklist.next_action_date) && (
                    <p style={{ fontSize: '0.82rem', marginTop: 8 }}>
                      <strong>Next action:</strong> {rep.checklist.next_action || '—'}
                      {rep.checklist.next_action_date ? ` · ${dt(rep.checklist.next_action_date)}` : ''}
                    </p>
                  )}
                </div>
              )}

              {/* Pest control (ruling D4) */}
              {pest && (
                <div style={{ marginBottom: 18 }}>
                  <h4 style={{ fontSize: '0.85rem', marginBottom: 4 }}>Pest control</h4>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: 8 }}>
                    A pest inspection is part of every visit at no charge. Treatment is a paid add-on, also sold as a standalone service.
                  </p>
                  <div className="card" style={{ padding: 12, background: 'var(--bg)', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 10 }}>
                    <div>{label('INSPECTION')}
                      {pest.inspection ? <span className={`badge ${CHECK_BADGE[pest.inspection.status]?.cls || 'badge-gray'}`}>{CHECK_BADGE[pest.inspection.status]?.label || pest.inspection.status}</span>
                        : <span className="badge badge-red">Not reported</span>}
                      {pest.inspection?.note && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{pest.inspection.note}</div>}
                    </div>
                    <div>{label('PESTS FOUND')}<span className={`badge ${pest.pests_found ? 'badge-orange' : 'badge-gray'}`}>{pest.pests_found ? 'Yes' : 'No'}</span></div>
                    <div>{label('TREATMENT PAID')}
                      <span className={`badge ${pest.treatment_paid ? 'badge-blue' : 'badge-gray'}`}>{pest.treatment_paid ? (pest.treatment_source === 'service' ? 'Standalone service' : 'Add-on') : 'No'}</span>
                    </div>
                    <div>{label('TREATMENT')}
                      {pest.treatment ? <span className={`badge ${CHECK_BADGE[pest.treatment.status]?.cls || 'badge-gray'}`}>{CHECK_BADGE[pest.treatment.status]?.label || pest.treatment.status}</span> : <span style={{ color: 'var(--text-faint)' }}>—</span>}
                    </div>
                  </div>
                  {pest.recommend_treatment && (
                    <p style={{ fontSize: '0.78rem', color: 'var(--gold-deep)', marginTop: 6 }}>
                      Pests were found and no treatment was paid for — ops can offer the paid treatment add-on to the customer.
                    </p>
                  )}
                  {pest.treatment_paid && !pest.treatment_done && completed && (
                    <p style={{ fontSize: '0.78rem', color: 'var(--error)', marginTop: 6 }}>The customer paid for treatment but it is not marked done.</p>
                  )}
                </div>
              )}

              {/* Plant health reports */}
              {Array.isArray(rep.plant_health) && rep.plant_health.length > 0 && (
                <div style={{ marginBottom: 18 }}>
                  <h4 style={{ fontSize: '0.85rem', marginBottom: 8 }}>Plant health reports</h4>
                  {rep.plant_health.map((h: any) => (
                    <div key={h.id} className="card" style={{ padding: 10, marginBottom: 8, background: 'var(--bg)' }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                        {(Array.isArray(h.conditions) ? h.conditions : []).map((c: string) => (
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
                    <thead><tr><th>Item</th><th>Quantity</th><th>Type</th><th>Area</th><th>Next due</th></tr></thead>
                    <tbody>
                      {rep.materials.map((m: any) => (
                        <tr key={m.id}>
                          <td>{m.item}</td>
                          <td>{m.quantity || '—'} {m.unit || ''}</td>
                          <td>{m.material_type ? titleCase(m.material_type) : '—'}</td>
                          <td>{m.area_treated || '—'}</td>
                          <td>{m.next_due_date ? dt(m.next_due_date) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Photos (hidden ones greyed out — they never reach the customer) */}
              <h4 style={{ fontSize: '0.85rem', marginBottom: 8 }}>Photos</h4>
              {(!rep.photos || (!rep.photos.before?.length && !rep.photos.after?.length && !rep.photos.other?.length)) ? (
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 18 }}>No photos uploaded.</p>
              ) : (
                <div style={{ marginBottom: 18 }}>
                  <PhotoStrip title="Before" photos={rep.photos.before} onToggle={pp.edit ? togglePhoto : undefined} busy={busy} />
                  <PhotoStrip title="After" photos={rep.photos.after} onToggle={pp.edit ? togglePhoto : undefined} busy={busy} />
                  <PhotoStrip title="Other" photos={rep.photos.other} onToggle={pp.edit ? togglePhoto : undefined} busy={busy} />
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
          ))}
        </div>
      </div>
    </div>
  );
}
