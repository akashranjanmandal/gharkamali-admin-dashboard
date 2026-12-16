'use client';
// Shared bits for the Gardener Payouts tabs (statements, approvals, pay events,
// misconduct, referrals). Money is always the server's paise; nothing here
// computes pay.
import { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AdminAPI } from '@/lib/api';

// Readable labels for the earnings ledger entry types (statement lines carry
// their own server label; these are for raw ledger entries).
export const ENTRY_LABELS: Record<string, string> = {
  job_share: 'Job share',
  no_show_share: 'Customer no-show share',
  partner_commission: 'Partner products',
  compost_commission: 'Compost commission',
  day_pay: 'Successful days',
  partial_day: 'Partial day',
  overtime: 'Overtime (approved)',
  milestone_bonus: 'Milestone bonus',
  petrol: 'Petrol reimbursement',
  referral_m1: 'Referral (month 1)',
  referral_m6: 'Referral (month 6)',
  salary: 'Salary',
  tip: 'Customer tips',
  tip_reversal: 'Tip refund',
  rating_deduction: 'Rating deduction',
  refund_reversal: 'Refund reversal',
  compost_reversal: 'Compost return',
  carry_forward: 'Balance brought forward',
  tds: 'TDS',
  adjustment: 'Adjustment',
};
export const entryLabel = (t: string) => ENTRY_LABELS[t] || t;

export const MODEL_LABELS: Record<string, string> = { SALARIED: 'A · Salaried', COMMISSION: 'B · Commission', DAY_BASED: 'C · Day-based' };

// Signed paise → ₹ string with paise precision only when needed.
export const inr = (paise?: number | null) => {
  const r = (paise || 0) / 100;
  return (r < 0 ? '−₹' : '₹') + Math.abs(r).toLocaleString('en-IN', { maximumFractionDigits: 2 });
};

export const dt = (v?: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const dtT = (v?: string | null) => (v ? new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—');
// DATEONLY strings stay as-is (no timezone shift).
export const day = (v?: string | null) => (v ? new Date(String(v).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', weekday: 'short' }) : '—');
export const titleCase = (s?: string | null) => (s || '').split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

// Current IST month as 'YYYY-MM' (claims and day outcomes are worked in it).
export const thisMonth = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 7);
// Previous IST month — statements are issued for the month gone by.
export const prevMonth = () => {
  const d = new Date(Date.now() + 330 * 60000);
  const y = d.getUTCFullYear(), m = d.getUTCMonth();
  return m === 0 ? `${y - 1}-12` : `${y}-${String(m).padStart(2, '0')}`;
};

export const STATUS_BADGE: Record<string, string> = {
  pending: 'badge-gold', approved: 'badge-forest', rejected: 'badge-red',
  issued: 'badge-gold', paid: 'badge-forest',
  active: 'badge-blue', held: 'badge-orange', completed: 'badge-forest', cancelled: 'badge-red',
  upheld: 'badge-red', withdrawn: 'badge-gray',
  successful: 'badge-forest', partial: 'badge-gold', open: 'badge-gray', needs_review: 'badge-orange', absent: 'badge-red',
};
export const Badge = ({ s }: { s?: string | null }) => <span className={`badge ${STATUS_BADGE[s || ''] || 'badge-gray'}`}>{titleCase(s) || '—'}</span>;

export function Who({ g, id }: { g?: any; id?: number }) {
  return (
    <>
      <div style={{ fontWeight: 600 }}>{g?.name || (id ? `#${id}` : '—')}</div>
      {g?.phone && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{g.phone}</div>}
    </>
  );
}

export function Modal({ title, onClose, children, width = 460 }: { title: string; onClose: () => void; children: ReactNode; width?: number }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: width }}>
        <div className="modal-header">
          <h3>{title}</h3>
          <button className="modal-close" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="card" style={{ padding: 16, marginBottom: 16, display: 'flex', alignItems: 'flex-end', gap: 14, flexWrap: 'wrap' }}>{children}</div>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="form-group" style={{ marginBottom: 0 }}>
      <label style={{ fontSize: '0.75rem' }}>{label}</label>
      {children}
    </div>
  );
}

export function EmptyRow({ cols, text, loading }: { cols: number; text: string; loading?: boolean }) {
  if (loading) {
    return <>{Array(3).fill(0).map((_, i) => (
      <tr key={i}>{Array(cols).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 18, width: '80%' }} /></td>)}</tr>
    ))}</>;
  }
  return <tr><td colSpan={cols} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>{text}</td></tr>;
}

// All gardeners (unpaginated) for pickers — same source the policy page uses.
export function useGardenerOptions(enabled = true) {
  const { data } = useQuery({ queryKey: ['gardener-engagements'], queryFn: AdminAPI.gardenerEngagements, enabled });
  return ((data as any)?.gardeners || []) as any[];
}

export function GardenerSelect({ value, onChange, options, allLabel = '— pick gardener —', exclude }: {
  value: string; onChange: (v: string) => void; options: any[]; allLabel?: string; exclude?: string;
}) {
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{allLabel}</option>
      {options.filter((g) => String(g.id) !== exclude).map((g) => <option key={g.id} value={g.id}>{g.name} ({g.phone})</option>)}
    </select>
  );
}

export const asList = (d: any): any[] => (Array.isArray(d) ? d : []);
