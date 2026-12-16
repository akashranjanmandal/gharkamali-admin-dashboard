'use client';
// One gardener's onboarding: the server checklist (T&C, fee, documents, model,
// identity, bank, kit), activation through the gate (Super Admin override with
// a reason), identity-review clear/flag, kit issue, fee-refund request, exit,
// and the status / consent history.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { OpsAPI, errCode, errData } from '@/lib/opsApi';
import { usePagePerms } from '@/lib/perms';
import { titleCase, inr, dt, dtT, Badge, Modal, Section, asList, todayIST } from './shared';

const REFUND_REASONS: Record<string, string> = {
  company_rejected: 'Company rejected the application',
  withdrew_before_kit: 'Gardener withdrew before the kit was issued',
  kit_not_issued_in_time: 'Kit not issued in time',
};

export default function GardenerChecklist({ gardenerId }: { gardenerId: number }) {
  const qc = useQueryClient();
  const pp = usePagePerms('staff');
  const canEngage = pp.can('payroll', 'edit'); // PATCH gardeners/:id/engagement → payroll (server route rule)
  const [gate, setGate] = useState<any>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [kitOpen, setKitOpen] = useState(false);
  const [kit, setKit] = useState<{ items: { item: string; qty: number }[]; issued_at: string; notes: string }>({ items: [], issued_at: '', notes: '' });
  const [refundOpen, setRefundOpen] = useState(false);
  const [refund, setRefund] = useState({ reason_code: 'company_rejected', note: '' });
  const [exitOpen, setExitOpen] = useState(false);
  const [exitForm, setExitForm] = useState({ exit_type: 'company_exit', reason: '', hearing_notes: '', exit_date: '', waive_notice: false });

  const { data, isLoading, error } = useQuery({ queryKey: ['gardener-onboarding', gardenerId], queryFn: () => OpsAPI.onboarding(gardenerId) });
  const { data: settings } = useQuery({ queryKey: ['gardener-onboarding-settings'], queryFn: OpsAPI.onboardingSettings, enabled: kitOpen });
  const c: any = data;
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['gardener-onboarding', gardenerId] });
    qc.invalidateQueries({ queryKey: ['gardener-engagements'] });
    qc.invalidateQueries({ queryKey: ['gardener-exits'] });
    qc.invalidateQueries({ queryKey: ['gardener-fee-refunds'] });
  };
  const onError = (e: any) => toast.error(e.message);

  const activateMut = useMutation({
    mutationFn: (body: any) => OpsAPI.updateEngagement(gardenerId, body),
    onSuccess: () => { toast.success('Gardener activated'); setGate(null); setOverrideReason(''); refresh(); },
    onError: (e: any, body: any) => {
      if (errCode(e) === 'ONBOARDING_INCOMPLETE') { setGate({ body, ...(errData(e) || {}) }); return; }
      toast.error(e.message);
    },
  });
  const statusMut = useMutation({
    mutationFn: ({ status, reason }: { status: string; reason: string }) => OpsAPI.updateEngagement(gardenerId, { engagement_status: status, reason }),
    onSuccess: () => { toast.success('Status updated'); refresh(); },
    onError,
  });
  const identityMut = useMutation({
    mutationFn: ({ action, note }: { action: 'clear' | 'flag'; note: string }) => OpsAPI.identityReview(gardenerId, action, note),
    onSuccess: () => { toast.success('Identity review saved'); refresh(); },
    onError,
  });
  const kitMut = useMutation({
    mutationFn: (list: { item: string; qty: number }[]) => {
      const items = list.filter((i) => i.item.trim()).map((i) => ({ item: i.item.trim(), qty: Math.max(1, Math.min(100, Math.round(Number(i.qty)) || 1)) }));
      if (!items.length) throw new Error('Add at least one kit item');
      return OpsAPI.recordKit(gardenerId, { items, ...(kit.issued_at ? { issued_at: kit.issued_at } : {}), ...(kit.notes.trim() ? { notes: kit.notes.trim() } : {}) });
    },
    onSuccess: () => { toast.success('Kit issue recorded — the gardener confirms receipt in the app'); setKitOpen(false); refresh(); },
    onError,
  });
  const refundMut = useMutation({
    mutationFn: () => OpsAPI.requestFeeRefund(gardenerId, { reason_code: refund.reason_code, ...(refund.note.trim() ? { note: refund.note.trim() } : {}) }),
    onSuccess: (r: any) => { toast.success(r?.eligible ? 'Refund request created (eligible under 6.2)' : `Refund request created — not eligible: ${r?.eligibility_note || ''}`); setRefundOpen(false); refresh(); },
    onError,
  });
  const exitMut = useMutation({
    mutationFn: () => {
      if (exitForm.reason.trim().length < 3) throw new Error('A reason is required');
      if (exitForm.exit_type === 'termination' && exitForm.hearing_notes.trim().length < 10) throw new Error('Termination needs hearing notes (10+ characters) — policy 11.3');
      return OpsAPI.initiateExit(gardenerId, {
        exit_type: exitForm.exit_type as any, reason: exitForm.reason.trim(),
        ...(exitForm.hearing_notes.trim() ? { hearing_notes: exitForm.hearing_notes.trim() } : {}),
        ...(exitForm.exit_date ? { exit_date: exitForm.exit_date } : {}),
        ...(exitForm.waive_notice ? { waive_notice: true } : {}),
      });
    },
    onSuccess: (x: any) => { toast.success(x?.status === 'exited' ? 'Gardener exited — settle the final dues on Exits' : `Exit scheduled for ${x?.exit_date}`); setExitOpen(false); refresh(); },
    onError,
  });

  if (isLoading) return <div className="skeleton" style={{ height: 200 }} />;
  if (error || !c) return <p style={{ color: 'var(--error)' }}>{(error as any)?.message || 'Could not load the checklist'}</p>;

  const items: any[] = asList(c.items);
  const idr = c.identity_review;
  const openExit = c.exit && ['scheduled', 'exited'].includes(c.exit.status) ? c.exit : null;

  const askStatus = (status: 'SUSPENDED' | 'PENDING') => {
    const reason = window.prompt(`Reason for setting ${status} (min 5 characters, recorded and shown in the history):`);
    if (reason === null) return;
    if (reason.trim().length < 5) { toast.error('A reason of at least 5 characters is required'); return; }
    statusMut.mutate({ status, reason: reason.trim() });
  };
  const askIdentity = (action: 'clear' | 'flag') => {
    const note = window.prompt(action === 'clear' ? 'Clear the duplicate-identity flag. Review note (min 5 characters):' : 'Flag this identity for review. Note (min 5 characters):');
    if (note === null) return;
    if (note.trim().length < 5) { toast.error('A review note of at least 5 characters is required'); return; }
    identityMut.mutate({ action, note: note.trim() });
  };
  const openKit = () => { setKit({ items: [], issued_at: '', notes: '' }); setKitOpen(true); };
  const kitItems = kit.items.length ? kit.items : asList((settings as any)?.kit_items).map((k: any) => ({ item: k.item, qty: k.qty }));

  return (
    <>
      <Section title="Status" right={
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {c.engagement_status !== 'ACTIVE' && c.engagement_status !== 'EXITED' && canEngage && (
            <button className="btn btn-sm btn-primary" disabled={activateMut.isPending} onClick={() => activateMut.mutate({ engagement_status: 'ACTIVE' })}>Activate</button>
          )}
          {c.engagement_status === 'ACTIVE' && canEngage && <button className="btn btn-sm btn-danger-ghost" disabled={statusMut.isPending} onClick={() => askStatus('SUSPENDED')}>Suspend</button>}
          {c.engagement_status === 'SUSPENDED' && <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>No-show suspensions are decided by hearing on Dispatch → No-shows.</span>}
          {c.engagement_status !== 'EXITED' && !openExit && pp.edit && <button className="btn btn-sm btn-outline" onClick={() => { setExitForm({ exit_type: 'company_exit', reason: '', hearing_notes: '', exit_date: '', waive_notice: false }); setExitOpen(true); }}>Start exit</button>}
        </div>
      }>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 12, fontSize: '0.84rem' }}>
          <div><div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>STATUS</div><Badge s={c.engagement_status} label={c.engagement_status || 'Legacy (none)'} /></div>
          <div><div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>MODEL</div>{titleCase(c.engagement_model?.toLowerCase()) || '—'}</div>
          <div><div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>T&C</div>{c.tnc_current ? <span className="badge badge-green">Current ({c.tnc_version_required})</span> : <span className="badge badge-orange">Needs {c.tnc_version_required}</span>}</div>
          <div><div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>T&C GRACE UNTIL</div>{dt(c.tnc_grace_until)}</div>
          <div><div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>JOB OFFERS</div>{c.dispatch_eligible ? <span className="badge badge-green">Eligible</span> : <span className="badge badge-gray">Not eligible</span>}</div>
          <div><div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>ACTIVATED</div>{dtT(c.activated_at)}</div>
          <div><div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>UPI</div>{c.upi_id || '—'}</div>
          <div><div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>LANGUAGE</div>{c.preferred_language || '—'}</div>
        </div>
        {openExit && (
          <p style={{ fontSize: '0.8rem', marginTop: 10, color: '#b45309' }}>
            Exit {openExit.status}: {titleCase(openExit.exit_type)}, last day {dt(openExit.exit_date)}. Manage it on the Exits tab.
          </p>
        )}
      </Section>

      <Section title={`Onboarding checklist${c.can_activate ? ' — complete' : ` — ${asList(c.missing).length} pending`}`}>
        <table className="admin-table" style={{ fontSize: '0.84rem' }}>
          <thead><tr><th>Item</th><th>Required</th><th>Done</th><th>Detail</th></tr></thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.key}>
                <td>{i.label_en || titleCase(i.key)}{i.label_hi && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{i.label_hi}</div>}</td>
                <td>{i.required ? 'Yes' : 'No'}</td>
                <td>{i.done ? <span className="badge badge-green">Done</span> : <span className={`badge ${i.required ? 'badge-red' : 'badge-gray'}`}>Pending</span>}</td>
                <td style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  {i.key === 'documents_verified' ? asList(i.data?.groups).map((g: any) => `${g.label_en || titleCase(g.key)}: ${g.status}${g.note ? ` (${g.note})` : ''}`).join(' · ') || '—'
                    : i.key === 'fee_paid' && i.data ? `${titleCase(i.data.fee_status || 'unpaid')} · ${inr(i.data.paid_paise)} of ${inr(i.data.required_paise)}`
                    : i.key === 'identity_review' && idr ? `${titleCase(idr.status)}${idr.note ? ` — ${idr.note}` : ''}`
                    : i.key === 'kit_issued' && c.kit ? `Issued ${dt(c.kit.issued_at)}${c.kit.acknowledged_at ? ', confirmed by gardener' : ', awaiting confirmation'}`
                    : i.key === 'tnc_accepted' && i.data ? (i.data.accepted_version ? `Accepted ${i.data.accepted_version}${i.data.reaccept_required ? ` — must accept ${i.data.current_version}` : ''}` : 'Not accepted')
                    : i.key === 'model_selected' && i.data?.engagement_model ? `${titleCase(i.data.engagement_model.toLowerCase())}${asList(i.data.available_days).length ? ` · ${i.data.available_days.join(', ')}` : ''}`
                    : i.key === 'bank_details' && i.data ? [i.data.has_bank && 'Bank', i.data.has_upi && 'UPI'].filter(Boolean).join(' + ') || 'None'
                    : i.key === 'home_location' && i.data?.pincode ? `Pin ${i.data.pincode}` : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="Identity review" right={
        <div style={{ display: 'flex', gap: 6 }}>
          {idr?.status === 'flagged' && pp.edit && <button className="btn btn-sm btn-primary" disabled={identityMut.isPending} onClick={() => askIdentity('clear')}>Clear flag</button>}
          {idr?.status !== 'flagged' && pp.edit && <button className="btn btn-sm btn-ghost" disabled={identityMut.isPending} onClick={() => askIdentity('flag')}>Flag</button>}
        </div>
      }>
        {!idr ? <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>No duplicate-identity matches found at registration.</p> : (
          <div style={{ fontSize: '0.82rem' }}>
            <Badge s={idr.status} /> {idr.note && <span style={{ color: 'var(--text-muted)' }}>{idr.note}</span>}
            {asList(idr.matches).length > 0 && (
              <div style={{ marginTop: 6 }}>Matches: {idr.matches.map((m: any) => `${titleCase(m.field)} = gardener #${m.gardener_id}`).join(' · ')}</div>
            )}
          </div>
        )}
      </Section>

      <Section title="Registration kit" right={!c.kit && pp.edit && <button className="btn btn-sm btn-primary" onClick={openKit}>Record kit issue</button>}>
        {!c.kit ? <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>Not issued yet. If the kit is not issued within the policy window the fee becomes refundable.</p> : (
          <div style={{ fontSize: '0.82rem' }}>
            Issued {dtT(c.kit.issued_at)} by {c.kit.issued_by_name || '—'} · {asList(c.kit.items).map((k: any) => `${k.item} ×${k.qty}`).join(', ')}
            <div style={{ marginTop: 4 }}>{c.kit.acknowledged_at ? <span className="badge badge-green">Gardener confirmed {dt(c.kit.acknowledged_at)}</span> : <span className="badge badge-gold">Awaiting gardener confirmation</span>}</div>
            {c.kit.notes && <div style={{ color: 'var(--text-muted)', marginTop: 4 }}>{c.kit.notes}</div>}
          </div>
        )}
      </Section>

      <Section title="Fee refunds" right={!asList(c.fee_refunds).some((r) => r.status === 'pending') && pp.edit && <button className="btn btn-sm btn-ghost" onClick={() => { setRefund({ reason_code: 'company_rejected', note: '' }); setRefundOpen(true); }}>Request refund</button>}>
        {asList(c.fee_refunds).length === 0 ? <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>None.</p> : (
          <table className="admin-table" style={{ fontSize: '0.8rem' }}>
            <thead><tr><th>#</th><th>Reason</th><th>Eligible</th><th>Amount</th><th>Status</th><th>Decision</th></tr></thead>
            <tbody>
              {c.fee_refunds.map((r: any) => (
                <tr key={r.id}>
                  <td>{r.id}</td><td>{REFUND_REASONS[r.reason_code] || r.reason_code}</td>
                  <td>{r.eligible ? 'Yes' : <span title={r.eligibility_note}>No</span>}</td>
                  <td>{inr(r.amount_paise)}</td><td><Badge s={r.status} /></td>
                  <td style={{ color: 'var(--text-muted)' }}>{r.decision_note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p style={{ fontSize: '0.72rem', color: 'var(--text-faint)', margin: '8px 0 0' }}>Decide requests on the Fee refunds tab.</p>
      </Section>

      <Section title="Status history">
        {asList(c.status_events).length === 0 ? <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>No changes recorded.</p> : (
          <table className="admin-table" style={{ fontSize: '0.8rem' }}>
            <thead><tr><th>When</th><th>Change</th><th>By</th><th>Reason</th></tr></thead>
            <tbody>
              {c.status_events.map((e: any) => (
                <tr key={e.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{dtT(e.created_at || e.createdAt)}</td>
                  <td>{e.from_status || '—'} → <strong>{e.to_status || '—'}</strong>{e.override && <span className="badge badge-red" style={{ marginLeft: 6 }}>Override</span>}</td>
                  <td>{e.actor_name || titleCase(e.source)}</td>
                  <td style={{ color: 'var(--text-muted)' }}>{e.reason || '—'}{asList(e.missing).length > 0 && <div style={{ fontSize: '0.7rem' }}>Missing: {e.missing.map(titleCase).join(', ')}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title="T&C acceptances">
        {asList(c.consents).length === 0 ? <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>None recorded.</p> : (
          <table className="admin-table" style={{ fontSize: '0.8rem' }}>
            <thead><tr><th>When</th><th>Version</th><th>Language</th><th>Model</th><th>E-sign</th></tr></thead>
            <tbody>
              {c.consents.map((x: any) => (
                <tr key={x.id}>
                  <td>{dtT(x.created_at || x.createdAt)}</td><td>{x.tnc_version}</td><td>{x.language || '—'}</td>
                  <td>{x.engagement_model || '—'}</td><td>{x.otp_verified_at ? 'OTP verified' : 'Tick only'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      {gate && (
        <Modal title="Cannot activate yet" onClose={() => setGate(null)}>
          <ul style={{ fontSize: '0.84rem', paddingLeft: 18, marginBottom: 12 }}>
            {(asList(gate.items).length ? gate.items.map((i: any) => i.label_en || titleCase(i.key)) : asList(gate.missing).map(titleCase)).map((l: string) => <li key={l}>{l}</li>)}
          </ul>
          <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 12 }}>Only the Super Admin can activate anyway. The override and the missing items are recorded.</p>
          <div className="form-group">
            <label>Override reason (min 10 characters)</label>
            <textarea className="input" rows={2} value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} />
          </div>
          {canEngage && <button className="btn btn-primary" disabled={activateMut.isPending || overrideReason.trim().length < 10}
            onClick={() => activateMut.mutate({ ...gate.body, override: true, override_reason: overrideReason.trim() })}>Override and activate</button>}
        </Modal>
      )}

      {kitOpen && (
        <Modal title="Record registration kit issue" onClose={() => setKitOpen(false)}>
          <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 10 }}>Defaults to the kit list in Settings. The gardener confirms receipt in the app.</p>
          {kitItems.map((k, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
              <input className="input" value={k.item} placeholder="Item" onChange={(e) => setKit({ ...kit, items: kitItems.map((x, j) => (j === i ? { ...x, item: e.target.value } : x)) })} />
              <input type="number" min={1} max={100} className="input" style={{ width: 80 }} value={k.qty} onChange={(e) => setKit({ ...kit, items: kitItems.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)) })} />
              <button className="btn btn-xs btn-danger-ghost" onClick={() => setKit({ ...kit, items: kitItems.filter((_, j) => j !== i) })}>✕</button>
            </div>
          ))}
          <button className="btn btn-xs btn-ghost" style={{ marginBottom: 10 }} onClick={() => setKit({ ...kit, items: [...kitItems, { item: '', qty: 1 }] })}>+ Add item</button>
          <div className="form-row">
            <div className="form-group"><label>Issued on (optional — now)</label><input type="date" className="input" max={todayIST()} value={kit.issued_at} onChange={(e) => setKit({ ...kit, items: kitItems, issued_at: e.target.value })} /></div>
          </div>
          <div className="form-group"><label>Notes</label><input className="input" value={kit.notes} onChange={(e) => setKit({ ...kit, items: kitItems, notes: e.target.value })} /></div>
          <button className="btn btn-primary" disabled={kitMut.isPending} onClick={() => kitMut.mutate(kitItems)}>{kitMut.isPending ? 'Saving…' : 'Record kit issue'}</button>
        </Modal>
      )}

      {refundOpen && (
        <Modal title="Request a registration-fee refund" onClose={() => setRefundOpen(false)}>
          <div className="form-group">
            <label>Reason (policy 6.2)</label>
            <select className="input" value={refund.reason_code} onChange={(e) => setRefund({ ...refund, reason_code: e.target.value })}>
              {Object.entries(REFUND_REASONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          <div className="form-group"><label>Note (optional)</label><textarea className="input" rows={2} value={refund.note} onChange={(e) => setRefund({ ...refund, note: e.target.value })} /></div>
          <p style={{ fontSize: '0.74rem', color: 'var(--text-faint)', marginBottom: 10 }}>The server checks eligibility; an ineligible request can only be approved by the Super Admin with a reason.</p>
          <button className="btn btn-primary" disabled={refundMut.isPending} onClick={() => refundMut.mutate()}>{refundMut.isPending ? 'Saving…' : 'Create request'}</button>
        </Modal>
      )}

      {exitOpen && (
        <Modal title="Start an exit" onClose={() => setExitOpen(false)} width={520}>
          <div className="form-group">
            <label>Type</label>
            <select className="input" value={exitForm.exit_type} onChange={(e) => setExitForm({ ...exitForm, exit_type: e.target.value })}>
              <option value="company_exit">Company exit (with notice)</option>
              <option value="termination">Termination for proven misconduct (after hearing)</option>
            </select>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-faint)', marginTop: 4 }}>Resignations are raised by the gardener in the app.</div>
          </div>
          <div className="form-group"><label>Reason (shown to the gardener)</label><textarea className="input" rows={2} value={exitForm.reason} onChange={(e) => setExitForm({ ...exitForm, reason: e.target.value })} /></div>
          {exitForm.exit_type === 'termination' && (
            <div className="form-group"><label>Hearing notes (required, 10+ characters)</label><textarea className="input" rows={3} value={exitForm.hearing_notes} onChange={(e) => setExitForm({ ...exitForm, hearing_notes: e.target.value })} /></div>
          )}
          <div className="form-row">
            <div className="form-group"><label>Last day (optional — end of notice; today for termination)</label><input type="date" className="input" min={todayIST()} value={exitForm.exit_date} onChange={(e) => setExitForm({ ...exitForm, exit_date: e.target.value })} /></div>
          </div>
          {exitForm.exit_type === 'company_exit' && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.84rem', marginBottom: 12 }}>
              <input type="checkbox" checked={exitForm.waive_notice} onChange={(e) => setExitForm({ ...exitForm, waive_notice: e.target.checked })} />
              Shorter notice agreed (allows a date inside the notice period)
            </label>
          )}
          <p style={{ fontSize: '0.74rem', color: 'var(--text-faint)', marginBottom: 10 }}>Open jobs after the last day are released. Final dues are settled once company tools are returned (no deductions for tools).</p>
          <button className="btn btn-primary" disabled={exitMut.isPending} onClick={() => exitMut.mutate()}>{exitMut.isPending ? 'Saving…' : 'Start exit'}</button>
        </Modal>
      )}
    </>
  );
}
