'use client';
// Day-based (Model C) day outcomes (policy 4.3.4): the server decides each day
// from attendance and jobs. Ops can approve a late arrival / early leave as a
// successful day, pay worked hours as a partial day, or clear an override —
// always with a reason. Days already on an issued statement are locked (409).
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { OpsAPI } from '@/lib/opsApi';
import { inr, day, titleCase, Badge, Who, Modal, FilterBar, Field, EmptyRow, asList, thisMonth, useGardenerOptions, GardenerSelect } from './shared';
import { usePagePerms } from '@/lib/perms';

const OUTCOMES = ['successful', 'partial', 'open', 'needs_review', 'absent'];
const yesNo = (v: boolean) => <span style={{ color: v ? 'var(--forest)' : 'var(--error)', fontWeight: 600 }}>{v ? 'Yes' : 'No'}</span>;

export default function DayOutcomesTab() {
  const qc = useQueryClient();
  // POST payouts/day-outcomes/:id/override → payroll:edit (no approve suffix).
  const pp = usePagePerms('payroll');
  const [period, setPeriod] = useState(thisMonth());
  const [outcome, setOutcome] = useState('needs_review');
  const [gardenerId, setGardenerId] = useState('');
  const [modal, setModal] = useState<any>(null);
  const [form, setForm] = useState({ outcome: 'successful', hours: '', reason: '' });
  const gardeners = useGardenerOptions();

  const { data, isLoading } = useQuery({
    queryKey: ['payout-days', period, outcome, gardenerId],
    queryFn: () => OpsAPI.dayOutcomes({ period: period || undefined, outcome: outcome || undefined, gardener_id: gardenerId ? Number(gardenerId) : undefined }),
  });
  const rows = asList(data);

  const mut = useMutation({
    mutationFn: () => {
      if (form.reason.trim().length < 3) throw new Error('A reason is required');
      const b: any = { outcome: form.outcome, reason: form.reason.trim() };
      if (form.outcome === 'partial' && form.hours !== '') b.worked_hours = Number(form.hours);
      return OpsAPI.overrideDay(modal.id, b);
    },
    onSuccess: (r: any) => {
      toast.success(`Day is now ${titleCase(r?.outcome) || 'updated'}${r?.amount_paise ? ` — ${inr(r.amount_paise)}` : ''}`);
      setModal(null);
      qc.invalidateQueries({ queryKey: ['payout-days'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <>
      <FilterBar>
        <Field label="Month"><input type="month" className="input" value={period} max={thisMonth()} onChange={(e) => setPeriod(e.target.value)} /></Field>
        <Field label="Outcome">
          <select className="input" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
            <option value="">All</option>
            {OUTCOMES.map((o) => <option key={o} value={o}>{titleCase(o)}</option>)}
          </select>
        </Field>
        <Field label="Gardener"><GardenerSelect value={gardenerId} onChange={setGardenerId} options={gardeners.filter((g) => g.engagement_model === 'DAY_BASED')} allLabel="All day-based" /></Field>
        <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', flex: 1, minWidth: 240, margin: 0 }}>
          A successful day needs the day selected, on-time check-in, staying the full shift, assigned jobs done and no upheld misconduct.
        </p>
      </FilterBar>
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead>
            <tr><th>Gardener</th><th>Date</th><th>Selected</th><th>On time</th><th>Full shift</th><th>Jobs</th><th>Worked</th><th>Outcome</th><th style={{ textAlign: 'right' }}>Pay</th><th>Override</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
          </thead>
          <tbody>
            {isLoading || rows.length === 0 ? <EmptyRow cols={11} loading={isLoading} text="No days for this filter." /> : rows.map((r) => (
              <tr key={r.id}>
                <td><Who g={r.gardener} id={r.gardener_id} /></td>
                <td style={{ whiteSpace: 'nowrap' }}>{day(r.date)}</td>
                <td>{yesNo(r.selected)}</td>
                <td>{yesNo(r.on_time)}</td>
                <td>{yesNo(r.stayed_full)}</td>
                <td>{r.jobs_done}/{r.jobs_assigned}</td>
                <td>{r.worked_minutes != null ? `${Math.floor(r.worked_minutes / 60)}h ${r.worked_minutes % 60}m` : '—'}</td>
                <td>
                  <Badge s={r.outcome} />
                  {r.reason && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{titleCase(r.reason)}</div>}
                  {r.misconduct && <div><span className="badge badge-red" style={{ fontSize: '0.62rem' }}>Misconduct</span></div>}
                </td>
                <td style={{ textAlign: 'right' }}>{r.amount_paise ? inr(r.amount_paise) : '—'}</td>
                <td style={{ fontSize: '0.75rem', maxWidth: 200 }}>
                  {r.ops_override ? <><strong>{titleCase(r.ops_override)}</strong>{r.override_hours != null && ` · ${Number(r.override_hours)}h`}<div style={{ color: 'var(--text-muted)' }}>{r.override_reason}</div></> : '—'}
                </td>
                <td style={{ textAlign: 'right' }}>
                  {pp.edit && <button className="btn btn-sm btn-ghost" style={{ padding: '6px 10px' }} onClick={() => { setModal(r); setForm({ outcome: r.selected ? 'successful' : 'partial', hours: '', reason: '' }); }}>Decide</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <Modal title={`Decide day — ${modal.gardener?.name || `#${modal.gardener_id}`}, ${day(modal.date)}`} onClose={() => setModal(null)}>
          <div className="form-group">
            <label>Decision</label>
            <select className="input" value={form.outcome} onChange={(e) => setForm({ ...form, outcome: e.target.value })}>
              <option value="successful" disabled={!modal.selected}>Successful day (approve late / early leave){!modal.selected ? ' — day not selected' : ''}</option>
              <option value="partial">Partial day (pay worked hours)</option>
              <option value="clear" disabled={!modal.ops_override}>Clear override (back to the automatic outcome)</option>
            </select>
          </div>
          {form.outcome === 'partial' && (
            <div className="form-group">
              <label>Worked hours (optional — defaults to the attendance record)</label>
              <input type="number" min={0} max={24} step="0.25" className="input" value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} />
            </div>
          )}
          <div className="form-group">
            <label>Reason (required — the gardener sees it)</label>
            <input className="input" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </div>
          <button className="btn btn-primary" disabled={mut.isPending} onClick={() => mut.mutate()}>{mut.isPending ? 'Saving…' : 'Save decision'}</button>
        </Modal>
      )}
    </>
  );
}
