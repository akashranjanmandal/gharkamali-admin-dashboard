'use client';
// Shared helpers for the gardener onboarding / safety screens.
import { ReactNode } from 'react';

export const titleCase = (s?: string | null) => (s || '').split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
export const inr = (paise?: number | null) => '₹' + ((paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const dt = (v?: string | null) => (v ? new Date(String(v).length === 10 ? `${v}T00:00:00` : v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const dtT = (v?: string | null) => (v ? new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—');

export const BADGE: Record<string, string> = {
  pending: 'badge-gold', approved: 'badge-green', rejected: 'badge-red',
  scheduled: 'badge-blue', exited: 'badge-orange', settled: 'badge-green', cancelled: 'badge-gray', blocked: 'badge-red',
  open: 'badge-red', acknowledged: 'badge-gold', in_progress: 'badge-blue', resolved: 'badge-green', closed: 'badge-gray',
  draft: 'badge-gold', published: 'badge-green', flagged: 'badge-red', cleared: 'badge-green',
  ACTIVE: 'badge-green', PENDING: 'badge-gold', SUSPENDED: 'badge-red', EXITED: 'badge-gray',
};
export const Badge = ({ s, label }: { s?: string | null; label?: string }) => (
  <span className={`badge ${BADGE[s || ''] || 'badge-gray'}`}>{label || titleCase(s) || '—'}</span>
);

export function Modal({ title, onClose, children, width = 480 }: { title: string; onClose: () => void; children: ReactNode; width?: number }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: width, width: '95%', maxHeight: '90vh', overflow: 'auto' }}>
        <div className="modal-header"><h3>{title}</h3><button className="modal-close" aria-label="Close" onClick={onClose}>✕</button></div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export const Section = ({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) => (
  <div className="card" style={{ padding: 16, marginBottom: 16 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
      <h4 style={{ fontSize: '0.88rem', margin: 0 }}>{title}</h4>
      <span style={{ flex: 1 }} />
      {right}
    </div>
    {children}
  </div>
);

export const asList = (d: any): any[] => (Array.isArray(d) ? d : []);
export const todayIST = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
