'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { OpsAPI, errCode, errData } from '@/lib/opsApi';
import { usePagePerms } from '@/lib/perms';

// ─── Policy field catalogue ──────────────────────────────────────────────────
// Every key mirrors the backend DEFAULT_POLICY (gardenerPolicy.service); the
// server keeps only known keys and validates them (non-negative numbers,
// non-empty strings, HH:MM, YYYY-MM-DD, *_pct ≤ 100).
//   paise → shown in ₹, stored in paise        num  → plain number
//   text  → free string (e.g. petrol mode)     time → HH:MM
//   date  → YYYY-MM-DD                         bool → 0/1 switch
// Optional: hint (help under the input), def (when the live config lacks the
// key), positiveInt (validated on save).
type Kind = 'paise' | 'num' | 'text' | 'time' | 'date' | 'bool';
type F = { path: string; label: string; kind: Kind; hint?: string; def?: any; positiveInt?: boolean };
const SECTIONS: { title: string; note?: string; fields: F[] }[] = [
  { title: 'Model A — Monthly Salaried', fields: [
    { path: 'salaried.salary_min_paise', label: 'Salary min (₹/month)', kind: 'paise' },
    { path: 'salaried.salary_max_paise', label: 'Salary max (₹/month)', kind: 'paise' },
    { path: 'salaried.compost_rate_pct', label: 'Compost commission %', kind: 'num' },
    { path: 'salaried.petrol', label: 'Petrol', kind: 'text', hint: 'e.g. provided_or_reimbursed' },
    { path: 'salaried.exit_notice_days', label: 'Exit notice (days)', kind: 'num' },
    { path: 'salaried.weekly_offs', label: 'Weekly offs', kind: 'text', hint: 'Comma list of mon..sun, or none. Paid in part-month salary.' },
    { path: 'salaried.holidays_paid', label: 'Company holidays paid', kind: 'bool' },
    { path: 'salaried.approved_leave_paid', label: 'Approved leave paid', kind: 'bool', hint: 'Off until HR/CA decides' },
  ]},
  { title: 'Model B — Commission-Based', fields: [
    { path: 'commission.job_share_pct', label: 'Share of booking cost %', kind: 'num' },
    { path: 'commission.partner_rate_pct', label: 'Partner products %', kind: 'num' },
    { path: 'commission.compost_rate_pct', label: 'Compost commission %', kind: 'num' },
    { path: 'commission.petrol', label: 'Petrol', kind: 'text', hint: 'none = not reimbursed' },
    { path: 'commission.exit_notice_days', label: 'Exit notice (days)', kind: 'num' },
  ]},
  { title: 'Model C — Day-Based', fields: [
    { path: 'day.day_rate_paise', label: 'Day rate (₹)', kind: 'paise' },
    { path: 'day.milestone_days', label: 'Milestone days', kind: 'num' },
    { path: 'day.milestone_payout_paise', label: 'Milestone payout (₹)', kind: 'paise' },
    { path: 'day.overtime_rate_paise_per_hour', label: 'Overtime ₹/hour after shift end', kind: 'paise' },
    { path: 'day.overtime_block_minutes', label: 'Overtime block (min)', kind: 'num' },
    { path: 'day.overtime_review_working_days', label: 'Overtime review within (working days)', kind: 'num' },
    { path: 'day.partial_rate_paise_per_hour', label: 'Early-leave ₹/hour', kind: 'paise' },
    { path: 'day.partial_cap_paise', label: 'Early-leave cap (₹)', kind: 'paise' },
    { path: 'day.shift_start', label: 'Shift start', kind: 'time' },
    { path: 'day.shift_end', label: 'Shift end', kind: 'time' },
    { path: 'day.expected_hours_min', label: 'Expected hours (min)', kind: 'num' },
    { path: 'day.expected_hours_max', label: 'Expected hours (max)', kind: 'num' },
    { path: 'day.checkin_grace_minutes', label: 'Check-in grace (min)', kind: 'num' },
    { path: 'day.change_notice_hours', label: 'Day-change notice (hours)', kind: 'num' },
    { path: 'day.compost_rate_pct', label: 'Compost commission %', kind: 'num' },
    { path: 'day.petrol', label: 'Petrol', kind: 'text', hint: 'e.g. reimbursed' },
    { path: 'day.exit_notice_days', label: 'Exit notice (days)', kind: 'num' },
  ]},
  { title: 'Registration Fee & Referral', fields: [
    { path: 'fees.registration_fee_paise', label: 'Registration fee (₹)', kind: 'paise' },
    { path: 'fees.instalments', label: 'Instalments allowed', kind: 'num' },
    { path: 'fees.instalment_amount_paise', label: 'Instalment amount (₹)', kind: 'paise' },
    { path: 'fees.kit_issue_days', label: 'Kit issue within (days)', kind: 'num', hint: 'Fee refundable if the kit is not issued in time' },
    { path: 'fees.referral_month1_paise', label: 'Referral after 1 month (₹)', kind: 'paise' },
    { path: 'fees.referral_month6_paise', label: 'Referral after 6 months (₹)', kind: 'paise' },
    { path: 'fees.referral_window_months', label: 'Referral window (months)', kind: 'num' },
    { path: 'fees.referral_m1_days', label: '"1 month" = days from first job', kind: 'num' },
    { path: 'fees.referral_m6_months', label: 'Successful months for the 2nd bonus', kind: 'num' },
    { path: 'fees.referral_exit_lookback_months', label: 'No referral of someone who exited within (months)', kind: 'num' },
  ]},
  { title: 'Petrol Reimbursement (Models A and C)', fields: [
    { path: 'petrol.rate_per_km_paise', label: 'Rate per km (₹)', kind: 'paise', hint: '0 = gardener states the amount' },
    { path: 'petrol.max_claim_paise', label: 'Max per claim (₹)', kind: 'paise', hint: '0 = no cap' },
  ]},
  { title: 'Dispatch — Waves & Ranking', note: 'Waves go to the nearest gardeners first (1-km bands, then rating, then longest wait); the last wave widens to the expanded radius.', fields: [
    { path: 'dispatch.wave_size', label: 'Gardeners per wave', kind: 'num' },
    { path: 'dispatch.waves', label: 'Waves before escalation', kind: 'num' },
    { path: 'dispatch.window_minutes_near', label: 'Accept window, near job (min)', kind: 'num' },
    { path: 'dispatch.window_minutes_far', label: 'Accept window, far job (min)', kind: 'num' },
    { path: 'dispatch.near_threshold_hours', label: '"Near" = starts within (hours)', kind: 'num' },
    { path: 'dispatch.radius_km', label: 'Radius (km)', kind: 'num' },
    { path: 'dispatch.expanded_radius_km', label: 'Expanded radius (km)', kind: 'num' },
    { path: 'dispatch.distance_band_km', label: 'Distance band (km)', kind: 'num' },
    { path: 'dispatch.live_location_fresh_minutes', label: 'Live location fresh for (min)', kind: 'num' },
    { path: 'dispatch.halfway_reminder', label: 'Remind at half the window', kind: 'bool' },
    { path: 'dispatch.new_gardener_rating', label: 'Rating used for new gardeners', kind: 'num' },
    { path: 'dispatch.daily_visit_capacity', label: 'Visits per gardener per day', kind: 'num', def: 6, positiveInt: true,
      hint: 'Used for the availability check customers see before paying' },
    { path: 'dispatch.lead_days', label: 'Subscription visits enter dispatch (days before)', kind: 'num' },
    { path: 'dispatch.travel_buffer_minutes', label: 'Travel buffer between jobs (min)', kind: 'num' },
    { path: 'dispatch.travel_buffer_same_society_minutes', label: 'Buffer, same society (min)', kind: 'num' },
    { path: 'dispatch.same_society_km', label: 'Same society within (km)', kind: 'num' },
  ]},
  { title: 'Dispatch — Alerts, Customer & Gardener No-shows', note: 'A gardener no-show is a conduct record and re-dispatch — never a pay deduction.', fields: [
    { path: 'dispatch.alert_after_minutes', label: 'Ops alert if unaccepted after (min)', kind: 'num' },
    { path: 'dispatch.urgent_alert_hours', label: 'Urgent alert: starts within (hours)', kind: 'num' },
    { path: 'dispatch.failed_offers_alert', label: 'Alert after failed offers', kind: 'num' },
    { path: 'dispatch.customer_wait_minutes', label: 'Customer wait at door (min)', kind: 'num' },
    { path: 'dispatch.customer_contact_attempts', label: 'Customer contact attempts', kind: 'num' },
    { path: 'dispatch.gardener_prompt_minutes', label: '"Job starts soon" prompt (min before)', kind: 'num' },
    { path: 'dispatch.no_travel_alert_minutes', label: 'Alert if travel not started (min)', kind: 'num' },
    { path: 'dispatch.no_show_grace_minutes', label: 'No-show grace after start (min)', kind: 'num' },
    { path: 'dispatch.no_show_auto_from', label: 'Auto no-show detection from', kind: 'date', hint: 'Visits before this IST date are never auto-flagged' },
    { path: 'dispatch.no_show_window_days', label: 'No-show counting window (days)', kind: 'num' },
    { path: 'dispatch.arrived_stuck_minutes', label: 'Alert: arrived, not started (min)', kind: 'num' },
  ]},
  { title: 'Onboarding, T&C & Grievances', note: 'E-sign stays off at launch (tick-only acceptance). Until the grace date, ACTIVE and legacy gardeners keep getting offers without the current T&C.', fields: [
    { path: 'onboarding.tnc_esign_required', label: 'T&C e-sign required', kind: 'bool', hint: 'On = scroll-to-end, 4 boxes and OTP (needs the new app)' },
    { path: 'onboarding.tnc_grace_until', label: 'T&C grace until (inclusive)', kind: 'date', hint: 'Set a past date to enforce immediately' },
    { path: 'onboarding.legacy_dispatch', label: 'Legacy gardeners get offers', kind: 'bool', hint: 'On = gardeners with no status get offers once they accept the current T&C' },
    { path: 'onboarding.strict_registration', label: 'Strict registration', kind: 'bool', hint: 'On = phone OTP and home pin required at sign-up' },
    { path: 'onboarding.grievance_ack_hours', label: 'Grievance acknowledge within (hours)', kind: 'num' },
    { path: 'onboarding.grievance_resolve_days', label: 'Grievance resolve within (days)', kind: 'num' },
  ]},
  { title: 'Rating & Penalties', fields: [
    { path: 'rating.window_days', label: 'Rating window (days)', kind: 'num' },
    { path: 'rating.min_ratings', label: 'Min reviews before penalty', kind: 'num' },
    { path: 'rating.warn_threshold', label: 'Warning below rating', kind: 'num' },
    { path: 'rating.low_threshold', label: 'Severe below rating', kind: 'num' },
    { path: 'rating.deduct_mid_pct', label: 'Deduction % (2nd month, mid band)', kind: 'num' },
    { path: 'rating.deduct_low_pct', label: 'Deduction % (2nd month, low band)', kind: 'num' },
    { path: 'rating.cap_pct', label: 'Deduction cap % per cycle', kind: 'num' },
    { path: 'rating.appeal_days', label: 'Appeal window (days)', kind: 'num' },
  ]},
  { title: 'Attendance', fields: [
    { path: 'attendance.checkin_flag_distance_m', label: 'Flag check-in further than (m)', kind: 'num' },
  ]},
  { title: 'Successful Month (referral milestones)', fields: [
    { path: 'monthly.paid_days_a', label: 'Model A: paid days', kind: 'num' },
    { path: 'monthly.successful_jobs_b', label: 'Model B: successful jobs', kind: 'num' },
    { path: 'monthly.successful_days_c', label: 'Model C: successful days', kind: 'num' },
  ]},
  { title: 'Payout Cycle (monthly) & TDS', note: 'TDS rates are set by the CA; 0 = off. Salary TDS applies to Model A statements, other-payments TDS to B and C (base excludes petrol).', fields: [
    { path: 'payout.claims_close_day', label: 'Claims close (day of month)', kind: 'num' },
    { path: 'payout.statement_day', label: 'Statement by (day)', kind: 'num' },
    { path: 'payout.payment_day', label: 'Payment by (day)', kind: 'num' },
    { path: 'payout.tds_salary_pct', label: 'TDS on salary %', kind: 'num' },
    { path: 'payout.tds_other_pct', label: 'TDS on other payments %', kind: 'num' },
  ]},
  { title: 'Model Switching', fields: [
    { path: 'switching.min_gap_months', label: 'Min gap between switches (months)', kind: 'num' },
    { path: 'switching.notice_days', label: 'Switch notice (days)', kind: 'num' },
  ]},
];

const getPath = (obj: any, path: string) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
const setPath = (obj: any, path: string, value: any) => {
  const keys = path.split('.');
  const out = { ...obj };
  let cur = out;
  for (let i = 0; i < keys.length - 1; i++) { cur[keys[i]] = { ...(cur[keys[i]] || {}) }; cur = cur[keys[i]]; }
  cur[keys[keys.length - 1]] = value;
  return out;
};
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const MODELS = [
  { value: '', label: '— none —' },
  { value: 'SALARIED', label: 'A · Salaried' },
  { value: 'COMMISSION', label: 'B · Commission' },
  { value: 'DAY_BASED', label: 'C · Day-based' },
];
const STATUSES = ['', 'PENDING', 'ACTIVE', 'SUSPENDED', 'EXITED'];
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const inr = (paise: number) => '₹' + Math.round((paise || 0) / 100).toLocaleString('en-IN');
const humanize = (s: string) => s.replace(/_/g, ' ');

export default function GardenerPolicyPage() {
  const qc = useQueryClient();
  const pp = usePagePerms('payroll');
  const [tab, setTab] = useState<'policy' | 'gardeners'>('policy');
  const [form, setForm] = useState<any>(null);          // display values (₹ for paise)
  const [rows, setRows] = useState<Record<number, any>>({});
  const [feeModal, setFeeModal] = useState<any>(null);
  const [feeForm, setFeeForm] = useState<any>({ entry_type: 'payment', method: 'cash' });
  // Activation gate: { gardener, body, missing, items } after a 409 ONBOARDING_INCOMPLETE.
  const [gate, setGate] = useState<any>(null);
  const [overrideReason, setOverrideReason] = useState('');

  const { data: policy } = useQuery({ queryKey: ['gardener-policy'], queryFn: AdminAPI.gardenerPolicy });
  const { data: engagements, isLoading: loadingEng } = useQuery({ queryKey: ['gardener-engagements'], queryFn: AdminAPI.gardenerEngagements });
  const { data: ledger } = useQuery({
    queryKey: ['gardener-fee', feeModal?.id],
    queryFn: () => AdminAPI.gardenerFeeLedger(feeModal.id),
    enabled: !!feeModal,
  });

  // Build the editable form from the live config: paise → rupees for display.
  useEffect(() => {
    if (!policy || form) return;
    let f: any = { tnc_version: policy.tnc_version };
    for (const s of SECTIONS) for (const fl of s.fields) {
      const v = getPath(policy, fl.path) ?? fl.def;
      f = setPath(f, fl.path, fl.kind === 'paise' ? (v ?? 0) / 100 : v);
    }
    setForm(f);
  }, [policy, form]);

  const saveMut = useMutation({
    mutationFn: () => {
      if (!String(form.tnc_version || '').trim()) throw new Error('T&C version is required');
      let patch: any = { tnc_version: String(form.tnc_version).trim() };
      for (const s of SECTIONS) for (const fl of s.fields) {
        const raw = getPath(form, fl.path);
        let v: any;
        if (fl.kind === 'text') {
          v = String(raw ?? '').trim();
          if (!v) throw new Error(`${fl.label} cannot be empty`);
        } else if (fl.kind === 'time') {
          v = String(raw ?? '');
          if (!TIME_RE.test(v)) throw new Error(`${fl.label} must be HH:MM`);
        } else if (fl.kind === 'date') {
          v = String(raw ?? '');
          if (!DATE_RE.test(v)) throw new Error(`${fl.label} must be a date`);
        } else if (fl.kind === 'bool') {
          v = Number(raw) ? 1 : 0;
        } else {
          const n = Number(raw);
          if (raw === '' || raw == null || !Number.isFinite(n)) throw new Error(`${fl.label} must be a number`);
          if (n < 0) throw new Error(`${fl.label} cannot be negative`);
          if (fl.path.endsWith('_pct') && n > 100) throw new Error(`${fl.label} cannot exceed 100`);
          if (fl.positiveInt && (!Number.isInteger(n) || n < 1)) throw new Error(`${fl.label} must be a whole number of at least 1`);
          v = fl.kind === 'paise' ? Math.round(n * 100) : n;
        }
        patch = setPath(patch, fl.path, v);
      }
      return AdminAPI.saveGardenerPolicy(patch);
    },
    onSuccess: (d: any) => {
      const tncChanged = policy && form && String(form.tnc_version).trim() !== policy.tnc_version;
      toast.success(`Policy saved — version ${d?.version ?? ''}${tncChanged ? ' · gardeners are asked to accept the new T&C' : ''}`);
      setForm(null); qc.invalidateQueries({ queryKey: ['gardener-policy'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const engMut = useMutation({
    mutationFn: ({ id, data }: any) => OpsAPI.updateEngagement(id, data),
    onSuccess: () => {
      toast.success('Gardener updated');
      setGate(null); setOverrideReason('');
      qc.invalidateQueries({ queryKey: ['gardener-engagements'] });
    },
    onError: (e: any, vars: any) => {
      if (errCode(e) === 'ONBOARDING_INCOMPLETE') {
        const d = errData(e) || {};
        setGate({ gardener: vars.gardener, body: vars.data, missing: d.missing || [], items: d.items || [], message: e.message });
        return;
      }
      toast.error(e.message);
    },
  });

  const feeMut = useMutation({
    mutationFn: () => AdminAPI.recordGardenerFee(feeModal.id, feeForm),
    onSuccess: () => {
      toast.success('Fee entry recorded');
      setFeeForm({ entry_type: 'payment', method: 'cash' });
      qc.invalidateQueries({ queryKey: ['gardener-fee', feeModal?.id] });
      qc.invalidateQueries({ queryKey: ['gardener-engagements'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const list = engagements?.gardeners || [];
  const feeRequired: number | undefined = engagements?.registration_fee_paise;
  const rowState = (g: any) => rows[g.id] ?? g;
  const setRow = (id: number, k: string, v: any) => setRows((p) => ({ ...p, [id]: { ...(p[id] ?? list.find((g: any) => g.id === id) ?? {}), [k]: v } }));

  const saveRow = (g: any) => {
    const r = rowState(g);
    const data: any = {
      engagement_model: r.engagement_model ?? null,
      engagement_status: r.engagement_status ?? null,
      monthly_salary_paise: r.monthly_salary_paise ?? null,
      available_days: r.available_days ?? null,
    };
    if (r.engagement_status !== g.engagement_status && ['SUSPENDED', 'EXITED'].includes(r.engagement_status)) {
      const reason = window.prompt(`Reason for setting ${g.name} to ${r.engagement_status} (min 5 characters, recorded):`);
      if (reason === null) return;
      if (reason.trim().length < 5) { toast.error('A reason of at least 5 characters is required'); return; }
      data.reason = reason.trim();
    }
    engMut.mutate({ id: g.id, data, gardener: g });
  };

  const renderInput = (fl: F) => {
    const v = getPath(form, fl.path);
    const on = (val: any) => setForm(setPath(form, fl.path, val));
    if (fl.kind === 'bool') {
      return (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', padding: '8px 0' }}>
          <input type="checkbox" checked={!!Number(v)} onChange={(e) => on(e.target.checked ? 1 : 0)} />
          {Number(v) ? 'On' : 'Off'}
        </label>
      );
    }
    if (fl.kind === 'text') return <input className="input" value={v ?? ''} onChange={(e) => on(e.target.value)} />;
    if (fl.kind === 'time') return <input type="time" className="input" value={v ?? ''} onChange={(e) => on(e.target.value)} />;
    if (fl.kind === 'date') return <input type="date" className="input" value={v ?? ''} onChange={(e) => on(e.target.value)} />;
    return (
      <input
        type="number" className="input" value={v ?? ''}
        min={fl.positiveInt ? 1 : 0} step={fl.positiveInt ? 1 : 'any'}
        onChange={(e) => on(e.target.value === '' ? '' : Number(e.target.value))}
      />
    );
  };

  return (
    <AdminLayout>
      <div style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="page-title" style={{ marginBottom: 4 }}>Gardener Policy</h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            Engagement models A/B/C, rates, dispatch, onboarding and payouts · config version {policy?.version ?? '…'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className={`btn ${tab === 'policy' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('policy')}>Rates & Rules</button>
          <button className={`btn ${tab === 'gardeners' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('gardeners')}>Gardeners</button>
        </div>
      </div>

      {tab === 'policy' && (
        !form ? <div className="skeleton" style={{ height: 200 }} /> : (
          <>
            <div className="card" style={{ padding: 20, marginBottom: 16 }}>
              <div className="form-group" style={{ maxWidth: 240, marginBottom: 0 }}>
                <label>T&C version</label>
                <input className="input" value={form.tnc_version || ''} onChange={(e) => setForm(setPath(form, 'tnc_version', e.target.value))} />
                <div style={{ fontSize: '0.68rem', color: 'var(--text-faint)', marginTop: 4 }}>
                  Changing it asks every gardener to accept the new T&C. Publish the document first on Gardener Onboarding → T&C.
                </div>
              </div>
            </div>
            {SECTIONS.map((s) => (
              <div key={s.title} className="card" style={{ padding: 20, marginBottom: 16 }}>
                <h3 style={{ marginBottom: s.note ? 4 : 14, fontSize: '0.95rem' }}>{s.title}</h3>
                {s.note && <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: 14 }}>{s.note}</p>}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 12 }}>
                  {s.fields.map((fl) => (
                    <div className="form-group" key={fl.path} style={{ marginBottom: 0 }}>
                      <label style={{ fontSize: '0.75rem' }}>{fl.label}</label>
                      {renderInput(fl)}
                      {fl.hint && <div style={{ fontSize: '0.68rem', color: 'var(--text-faint)', marginTop: 4, lineHeight: 1.35 }}>{fl.hint}</div>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 32 }}>
              <button className="btn btn-ghost" onClick={() => setForm(null)}>Reset</button>
              {pp.edit && <button className="btn btn-primary" disabled={saveMut.isPending} onClick={() => saveMut.mutate()}>
                {saveMut.isPending ? 'Saving…' : 'Save Policy (new version)'}
              </button>}
            </div>
          </>
        )
      )}

      {tab === 'gardeners' && (
        <>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
            Activating needs the onboarding checklist complete (current T&C, fee, verified documents, model, no identity flag). Suspending or exiting needs a reason.
            Full checklist, kit, refunds and exits are on <Link href="/gardener-onboarding" style={{ color: 'var(--forest)', fontWeight: 600 }}>Gardener Onboarding</Link>.
          </p>
          <div className="card" style={{ padding: 0, overflow: 'auto' }}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Gardener</th>
                  <th>Model</th>
                  <th>Status</th>
                  <th>Salary / Days</th>
                  <th>T&C</th>
                  <th>Reg. fee</th>
                  <th>Dispatch</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loadingEng ? (
                  Array(4).fill(0).map((_, i) => (
                    <tr key={i}>{Array(8).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 18, width: '80%' }} /></td>)}</tr>
                  ))
                ) : list.length === 0 ? (
                  <tr><td colSpan={8} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>No gardeners yet.</td></tr>
                ) : list.map((g: any) => {
                  const r = rowState(g);
                  const flagged = g.identity_review?.status === 'flagged';
                  return (
                    <tr key={g.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{g.name}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{g.phone}</div>
                        {flagged && <span className="badge badge-red" style={{ fontSize: '0.62rem' }}>Identity flagged</span>}
                      </td>
                      <td>
                        <select className="input" style={{ minWidth: 150 }} value={r.engagement_model || ''} onChange={(e) => setRow(g.id, 'engagement_model', e.target.value || null)}>
                          {MODELS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                        </select>
                      </td>
                      <td>
                        <select className="input" style={{ minWidth: 120 }} value={r.engagement_status || ''} onChange={(e) => setRow(g.id, 'engagement_status', e.target.value || null)}>
                          {STATUSES.map((s) => <option key={s} value={s}>{s || '—'}</option>)}
                        </select>
                      </td>
                      <td style={{ minWidth: 200 }}>
                        {r.engagement_model === 'SALARIED' && (
                          <input
                            type="number" className="input" placeholder="₹ / month" style={{ width: 130 }}
                            value={r.monthly_salary_paise != null ? r.monthly_salary_paise / 100 : ''}
                            onChange={(e) => setRow(g.id, 'monthly_salary_paise', e.target.value === '' ? null : Math.round(Number(e.target.value) * 100))}
                          />
                        )}
                        {r.engagement_model === 'DAY_BASED' && (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            {DAYS.map((d) => {
                              const sel = Array.isArray(r.available_days) && r.available_days.includes(d);
                              return (
                                <button
                                  key={d}
                                  className={`btn btn-sm ${sel ? 'btn-primary' : 'btn-ghost'}`}
                                  style={{ padding: '2px 8px', fontSize: '0.7rem' }}
                                  onClick={() => {
                                    const cur = Array.isArray(r.available_days) ? r.available_days : [];
                                    setRow(g.id, 'available_days', sel ? cur.filter((x: string) => x !== d) : [...cur, d]);
                                  }}
                                >{d}</button>
                              );
                            })}
                          </div>
                        )}
                        {(!r.engagement_model || r.engagement_model === 'COMMISSION') && <span style={{ color: 'var(--text-faint)', fontSize: '0.8rem' }}>—</span>}
                      </td>
                      <td>
                        {g.tnc_accepted_at
                          ? <span className={`badge ${g.tnc_current ? 'badge-forest' : 'badge-orange'}`} title={g.tnc_current ? 'Current version' : `Current is ${engagements?.tnc_version}`}>{g.tnc_version}{g.tnc_current ? '' : ' (old)'}</span>
                          : <span className="badge badge-gold">pending</span>}
                      </td>
                      <td>
                        <span className={`badge ${g.fee_status === 'paid' || g.fee_status === 'waived' ? 'badge-forest' : 'badge-gold'}`}>{g.fee_status || 'unpaid'}</span>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>{inr(g.fee_paid_paise)}{feeRequired != null ? ` / ${inr(feeRequired)}` : ''}</div>
                      </td>
                      <td>{g.dispatch_eligible ? <span className="badge badge-green">Eligible</span> : <span className="badge badge-gray">No offers</span>}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          {pp.edit && <button className="btn btn-sm btn-primary" style={{ padding: '6px 10px' }} disabled={engMut.isPending} onClick={() => saveRow(g)}>Save</button>}
                          <button className="btn btn-sm btn-ghost" style={{ padding: '6px 10px' }} onClick={() => { setFeeModal(g); setFeeForm({ entry_type: 'payment', method: 'cash' }); }}>Fee</button>
                          <Link className="btn btn-sm btn-ghost" style={{ padding: '6px 10px' }} href={`/gardener-onboarding?g=${g.id}`}>Checklist</Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {gate && (
        <div className="modal-overlay" onClick={() => setGate(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 500 }}>
            <div className="modal-header">
              <h3>Cannot activate {gate.gardener?.name} yet</h3>
              <button className="modal-close" aria-label="Close" onClick={() => setGate(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '0.84rem', marginBottom: 10 }}>The onboarding checklist is incomplete:</p>
              <ul style={{ fontSize: '0.84rem', marginBottom: 14, paddingLeft: 18 }}>
                {(gate.items?.length ? gate.items.map((i: any) => i.label_en || humanize(i.key)) : gate.missing.map(humanize)).map((l: string) => <li key={l}>{l}</li>)}
              </ul>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 12 }}>
                Complete these on <Link href={`/gardener-onboarding?g=${gate.gardener?.id}`} style={{ color: 'var(--forest)', fontWeight: 600 }}>Gardener Onboarding</Link>.
                Only the Super Admin can activate anyway; the override and what was missing are recorded.
              </p>
              <div className="form-group">
                <label>Override reason (Super Admin, min 10 characters)</label>
                <textarea className="input" rows={2} value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} />
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button className="btn btn-ghost" onClick={() => setGate(null)}>Cancel</button>
                {pp.edit && <button className="btn btn-primary" disabled={engMut.isPending || overrideReason.trim().length < 10}
                  onClick={() => engMut.mutate({ id: gate.gardener.id, gardener: gate.gardener, data: { ...gate.body, override: true, override_reason: overrideReason.trim() } })}>
                  {engMut.isPending ? 'Activating…' : 'Override and activate'}
                </button>}
              </div>
            </div>
          </div>
        </div>
      )}

      {feeModal && (
        <div className="modal-overlay">
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <div className="modal-header">
              <h3>Registration fee — {feeModal.name}</h3>
              <button className="modal-close" aria-label="Close" onClick={() => setFeeModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <div className="form-row">
                <div className="form-group">
                  <label>Entry type</label>
                  <select className="input" value={feeForm.entry_type} onChange={(e) => setFeeForm({ ...feeForm, entry_type: e.target.value })}>
                    <option value="payment">Payment</option>
                    <option value="refund">Refund</option>
                    <option value="waiver">Waiver</option>
                  </select>
                </div>
                {feeForm.entry_type !== 'waiver' && (
                  <div className="form-group">
                    <label>Amount (₹)</label>
                    <input type="number" className="input" value={feeForm.amount_rupees || ''} onChange={(e) => setFeeForm({ ...feeForm, amount_rupees: e.target.value })} />
                  </div>
                )}
                <div className="form-group">
                  <label>Method</label>
                  <select className="input" value={feeForm.method} onChange={(e) => setFeeForm({ ...feeForm, method: e.target.value })}>
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank">Bank</option>
                    <option value="razorpay">Razorpay</option>
                  </select>
                </div>
              </div>
              {feeForm.entry_type === 'refund' && (
                <p style={{ fontSize: '0.74rem', color: '#b45309', marginBottom: 10 }}>
                  Policy refunds (company rejected, withdrew before kit, kit late) go through Gardener Onboarding → Fee refunds, which checks eligibility.
                </p>
              )}
              <div className="form-row">
                <div className="form-group">
                  <label>Reference (optional)</label>
                  <input className="input" value={feeForm.reference || ''} onChange={(e) => setFeeForm({ ...feeForm, reference: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Instalment # (optional)</label>
                  <input type="number" className="input" value={feeForm.instalment_no || ''} onChange={(e) => setFeeForm({ ...feeForm, instalment_no: e.target.value })} />
                </div>
              </div>
              <div className="form-group">
                <label>Notes</label>
                <input className="input" value={feeForm.notes || ''} onChange={(e) => setFeeForm({ ...feeForm, notes: e.target.value })} />
              </div>
              {pp.edit && <button className="btn btn-primary" disabled={feeMut.isPending} onClick={() => feeMut.mutate()}>
                {feeMut.isPending ? 'Recording…' : 'Record entry'}
              </button>}

              <h4 style={{ margin: '18px 0 8px', fontSize: '0.85rem' }}>Ledger</h4>
              {(Array.isArray(ledger) ? ledger : []).length === 0 ? (
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No entries yet.</p>
              ) : (
                <table className="admin-table" style={{ fontSize: '0.8rem' }}>
                  <thead><tr><th>Date</th><th>Type</th><th>Amount</th><th>Method</th><th>By</th></tr></thead>
                  <tbody>
                    {(ledger as any[]).map((l: any) => (
                      <tr key={l.id}>
                        <td>{new Date(l.created_at).toLocaleDateString('en-IN')}</td>
                        <td>{l.entry_type}</td>
                        <td>{l.entry_type === 'waiver' ? '—' : inr(l.amount_paise)}</td>
                        <td>{l.method || '—'}</td>
                        <td>{l.recorded_by_name || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
