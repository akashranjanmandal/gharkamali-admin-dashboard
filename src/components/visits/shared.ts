// Shared display helpers for the visit-report admin screens.

export const STATUS_BADGE: Record<string, string> = {
  pending: 'badge-gray', assigned: 'badge-blue', en_route: 'badge-blue', arrived: 'badge-blue',
  in_progress: 'badge-gold', completed: 'badge-green', cancelled: 'badge-red', failed: 'badge-red',
  customer_no_show: 'badge-orange',
};

// Checklist item answers (server CHECK_STATUSES).
export const CHECK_STATUSES = ['done', 'no', 'not_required', 'recommended'] as const;
export const CHECK_BADGE: Record<string, { cls: string; label: string }> = {
  done: { cls: 'badge-green', label: 'Done' },
  not_required: { cls: 'badge-gray', label: 'Not required' },
  no: { cls: 'badge-red', label: 'No' },
  recommended: { cls: 'badge-gold', label: 'Recommended' },
};

// visitQuality.service PLANT_HEALTH_CATEGORIES / LABELS.
export const PLANT_HEALTH_LABELS: Record<string, string> = {
  excellent: 'Excellent', good: 'Good', needs_attention: 'Needs Attention',
  pest_disease_suspected: 'Pest/Disease Suspected', critical: 'Critical', not_assessable: 'Not Assessable',
};
export const PLANT_HEALTH_CATEGORIES = Object.keys(PLANT_HEALTH_LABELS);

export const OPS_TASK_TYPES = ['low_rating', 'customer_request', 'follow_up', 'visit_dispute', 'visit_review', 'missing_checkout', 'other'];
export const OPS_TASK_STATUSES = ['open', 'in_progress', 'done', 'cancelled'];

export const titleCase = (s?: string | null) => (s || '').split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
export const inr = (paise: number) => '₹' + ((paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const dt = (v?: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtT = (v: any) => (v ? new Date(v).toLocaleTimeString('en-IN', { timeStyle: 'short' }) : '—');
export const fmtTime = (t?: string) => (t ? t.slice(0, 5) : '');
export const fmtIST = (v?: string | null) => (v
  ? new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST'
  : '—');
