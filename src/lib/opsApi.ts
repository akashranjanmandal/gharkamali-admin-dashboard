// ─────────────────────────────────────────────────────────────────────────────
// Gardener & field-ops admin endpoints (wave 2): onboarding, T&C, fee refunds,
// exits, grievances, SOS, dispatch conduct (cancellations, no-shows, offer
// pauses, hearings), payroll approvals (overtime, petrol, day outcomes, pay
// events, misconduct, referral holds), visit-report ops (audit, lock, review,
// photo hide, summary/checklist edits), ops tasks, asset requests.
// Kept apart from api.ts so parallel branches don't collide on one file.
// ─────────────────────────────────────────────────────────────────────────────
import { req, qs } from './api';

const post = (path: string, body?: any) => req(path, { method: 'POST', body: JSON.stringify(body ?? {}) });
const patch = (path: string, body?: any) => req(path, { method: 'PATCH', body: JSON.stringify(body ?? {}) });
const put = (path: string, body?: any) => req(path, { method: 'PUT', body: JSON.stringify(body ?? {}) });

// Multipart helper: drops null/undefined/'' and appends File values as files.
export const toForm = (fields: Record<string, any>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === null || v === '') continue;
    f.append(k, v instanceof Blob ? v : String(v));
  }
  return f;
};

export const OpsAPI = {
  // ── Onboarding (per gardener) ─────────────────────────────────────────────
  onboarding: (gardenerId: number) => req(`/admin/gardeners/${gardenerId}/onboarding`),
  identityReview: (gardenerId: number, action: 'clear' | 'flag', note: string) =>
    post(`/admin/gardeners/${gardenerId}/identity-review`, { action, note }),
  recordKit: (gardenerId: number, b: { items?: { item: string; qty: number }[]; issued_at?: string; notes?: string }) =>
    post(`/admin/gardeners/${gardenerId}/kit`, b),
  requestFeeRefund: (gardenerId: number, b: { reason_code: string; note?: string }) =>
    post(`/admin/gardeners/${gardenerId}/fee-refunds`, b),
  initiateExit: (gardenerId: number, b: { exit_type: 'company_exit' | 'termination'; reason: string; hearing_notes?: string; exit_date?: string; waive_notice?: boolean }) =>
    post(`/admin/gardeners/${gardenerId}/exit`, b),
  // Engagement PATCH with the activation gate: 409 ONBOARDING_INCOMPLETE
  // (data.missing / data.items); `reason` for SUSPENDED/EXITED; Super Admin
  // `override` + `override_reason` (10+ chars).
  updateEngagement: (gardenerId: number, b: any) => patch(`/admin/gardeners/${gardenerId}/engagement`, b),

  onboardingSettings: () => req('/admin/gardener-onboarding/settings'),
  saveOnboardingSettings: (b: any) => put('/admin/gardener-onboarding/settings', b),

  // ── T&C documents ─────────────────────────────────────────────────────────
  terms: () => req('/admin/gardener-terms'),
  termsDoc: (version: string, lang: string) => req(`/admin/gardener-terms/${encodeURIComponent(version)}/${lang}`),
  saveTermsDoc: (version: string, lang: string, b: { title?: string; sections?: { heading: string; body: string }[]; from_default?: boolean }) =>
    put(`/admin/gardener-terms/${encodeURIComponent(version)}/${lang}`, b),
  publishTerms: (version: string) => post(`/admin/gardener-terms/${encodeURIComponent(version)}/publish`),

  // ── Fee refunds ───────────────────────────────────────────────────────────
  feeRefunds: (p?: { status?: string; gardener_id?: number }) => req(`/admin/gardener-fee-refunds${qs(p)}`),
  decideFeeRefund: (id: number, b: { action: 'approve' | 'reject'; note?: string; override_reason?: string; method?: string; reference?: string }) =>
    post(`/admin/gardener-fee-refunds/${id}/decide`, b),

  // ── Exits ─────────────────────────────────────────────────────────────────
  exits: (p?: { status?: string; settlement_status?: string; gardener_id?: number }) => req(`/admin/gardener-exits${qs(p)}`),
  updateExit: (id: number, b: { exit_date: string; waive_notice?: boolean; note?: string }) => patch(`/admin/gardener-exits/${id}`, b),
  cancelExit: (id: number, note?: string) => post(`/admin/gardener-exits/${id}/cancel`, note ? { note } : {}),
  settleExit: (id: number, b: { method?: string; reference?: string; note?: string }) => post(`/admin/gardener-exits/${id}/settle`, b),

  // ── Grievances & SOS ──────────────────────────────────────────────────────
  grievances: (p?: { status?: string; level?: string; category?: string; overdue?: string }) => req(`/admin/gardener-grievances${qs(p)}`),
  grievance: (id: number) => req(`/admin/gardener-grievances/${id}`),
  respondGrievance: (id: number, b: { status?: string; message?: string; resolution?: string; assigned_to?: number | null }) =>
    patch(`/admin/gardener-grievances/${id}`, b),
  sos: (p?: { status?: string }) => req(`/admin/gardener-sos${qs(p)}`),
  ackSos: (id: number) => post(`/admin/gardener-sos/${id}/acknowledge`),
  resolveSos: (id: number, note: string) => post(`/admin/gardener-sos/${id}/resolve`, { note }),

  // ── Dispatch conduct ──────────────────────────────────────────────────────
  cancellations: (month?: string) => req(`/admin/dispatch/cancellations${qs({ month })}`),
  reviewEmergency: (offerId: number, verified: boolean, note?: string) =>
    post(`/admin/dispatch/cancellations/${offerId}/emergency`, { verified, ...(note ? { note } : {}) }),
  pauseOffers: (gardenerId: number, reason: string) => post(`/admin/gardeners/${gardenerId}/offers-pause`, { reason }),
  clearOffersPause: (gardenerId: number, note?: string) => post(`/admin/gardeners/${gardenerId}/offers-pause/clear`, note ? { note } : {}),
  noShows: (p?: { gardener_id?: number; status?: string }) => req(`/admin/dispatch/no-shows${qs(p)}`),
  markGardenerNoShow: (bookingId: number, note?: string) => post(`/admin/bookings/${bookingId}/gardener-no-show`, note ? { note } : {}),
  excuseNoShow: (id: number, note?: string) => post(`/admin/dispatch/no-shows/${id}/excuse`, note ? { note } : {}),
  recordHearing: (gardenerId: number, outcome: 'reinstate' | 'terminate', note?: string) =>
    post(`/admin/gardeners/${gardenerId}/hearing`, { outcome, ...(note ? { note } : {}) }),

  // ── Payroll ───────────────────────────────────────────────────────────────
  statement: (id: number) => req(`/admin/payouts/statements/${id}`),
  overtime: (p?: { status?: string; gardener_id?: number; period?: string }) => req(`/admin/payouts/overtime${qs(p)}`),
  decideOvertime: (id: number, b: { decision: 'approve' | 'reject'; approved_minutes?: number; reason: string }) =>
    post(`/admin/payouts/overtime/${id}/decide`, b),
  petrol: (p?: { status?: string; gardener_id?: number; period?: string }) => req(`/admin/payouts/petrol${qs(p)}`),
  decidePetrol: (id: number, b: { decision: 'approve' | 'reject'; approved_paise?: number; reason?: string }) =>
    post(`/admin/payouts/petrol/${id}/decide`, b),
  payEvents: (p?: { kind?: string; gardener_id?: number; booking_id?: number }) => req(`/admin/payouts/pay-events${qs(p)}`),
  recordPayEvent: (b: any) => post('/admin/payouts/pay-events', b),
  dayOutcomes: (p?: { period?: string; gardener_id?: number; outcome?: string }) => req(`/admin/payouts/day-outcomes${qs(p)}`),
  overrideDay: (id: number, b: { outcome: 'successful' | 'partial' | 'clear'; worked_hours?: number; reason: string }) =>
    post(`/admin/payouts/day-outcomes/${id}/override`, b),
  misconduct: (p?: { gardener_id?: number; status?: string }) => req(`/admin/gardener-misconduct${qs(p)}`),
  recordMisconduct: (gardenerId: number, b: { incident_date: string; description: string; booking_id?: number; category?: string }) =>
    post(`/admin/gardeners/${gardenerId}/misconduct`, b),
  withdrawMisconduct: (id: number, reason: string) => post(`/admin/gardener-misconduct/${id}/withdraw`, { reason }),
  referrals: (status?: string) => req(`/admin/gardener-referrals${qs({ status })}`),
  resolveReferralHold: (id: number, action: 'release' | 'cancel', reason: string) =>
    post(`/admin/gardener-referrals/${id}/hold`, { action, reason }),

  // ── Visit-report ops (every edit needs a reason; all audited) ─────────────
  visits: (p?: Record<string, any>) => req(`/admin/visits${qs(p)}`),
  visitReport: (bookingId: number) => req(`/visits/${bookingId}/report`),
  visitAudit: (bookingId: number) => req(`/admin/visits/${bookingId}/audit`),
  visitTrail: (bookingId: number) => req(`/admin/visits/${bookingId}/trail`),
  reopenVisit: (bookingId: number, reason?: string) => post(`/admin/visits/${bookingId}/reopen-checklist`, reason ? { reason } : {}),
  lockVisit: (bookingId: number, reason?: string) => post(`/admin/visits/${bookingId}/lock`, reason ? { reason } : {}),
  markVisitReviewed: (bookingId: number, note?: string) => post(`/admin/visits/${bookingId}/review`, note ? { note } : {}),
  editVisitChecklist: (bookingId: number, b: { items: any[]; next_action?: string | null; next_action_date?: string | null; reason: string }) =>
    patch(`/admin/visits/${bookingId}/checklist`, b),
  editVisitSummary: (bookingId: number, b: any) => patch(`/admin/visits/${bookingId}/summary`, b),
  hideVisitPhoto: (bookingId: number, photoId: number, reason: string) => post(`/admin/visits/${bookingId}/photos/${photoId}/hide`, { reason }),
  unhideVisitPhoto: (bookingId: number, photoId: number, reason: string) => post(`/admin/visits/${bookingId}/photos/${photoId}/unhide`, { reason }),
  addVisitPhoto: (bookingId: number, form: FormData) => req(`/admin/visits/${bookingId}/photos`, { method: 'POST', body: form }),
  repeatIssues: (p?: { days?: number; min?: number }) => req(`/admin/visits/repeat-issues${qs(p)}`),

  // ── Ops tasks ─────────────────────────────────────────────────────────────
  opsTasks: (p?: { status?: string; type?: string; booking_id?: number }) => req(`/admin/ops-tasks${qs(p)}`),
  createOpsTask: (b: any) => post('/admin/ops-tasks', b),
  updateOpsTask: (id: number, b: { status?: string; assigned_to?: number | null; due_date?: string | null; resolution_note?: string }) =>
    patch(`/admin/ops-tasks/${id}`, b),

  // ── Customer requests ─────────────────────────────────────────────────────
  convertCustomerRequest: (id: number, b: { to: 'lead' | 'task'; note?: string; due_date?: string; assigned_to_name?: string }) =>
    post(`/admin/customer-requests/${id}/convert`, b),

  // ── Assets: requests and photo uploads (multipart) ────────────────────────
  assetRequests: (status?: string) => req(`/admin/assets/requests${qs({ status })}`),
  approveAssetRequest: (id: number, note?: string) => post(`/admin/assets/requests/${id}/approve`, note ? { note } : {}),
  rejectAssetRequest: (id: number, note: string) => post(`/admin/assets/requests/${id}/reject`, { note }),
  fulfilAssetRequest: (id: number, form: FormData) => req(`/admin/assets/requests/${id}/fulfil`, { method: 'POST', body: form }),
  createAssetForm: (form: FormData) => req('/admin/assets', { method: 'POST', body: form }),
  updateAssetForm: (id: number, form: FormData) => req(`/admin/assets/${id}`, { method: 'PATCH', body: form }),
  allocateAssetForm: (id: number, form: FormData) => req(`/admin/assets/${id}/allocate`, { method: 'POST', body: form }),
  returnAssetForm: (id: number, form: FormData) => req(`/admin/assets/${id}/return`, { method: 'POST', body: form }),
  replaceAssetForm: (id: number, form: FormData) => req(`/admin/assets/${id}/replace`, { method: 'POST', body: form }),

  // ── Field leads (moved off the shadowed /admin/leads) ─────────────────────
  fieldLeads: (p?: { status?: string }) => req(`/admin/field-leads${qs(p)}`),
  updateFieldLead: (id: number, status: 'approved' | 'rejected') => put(`/admin/field-leads/${id}`, { status }),
};

// Error helpers for the coded 409s this module's pages handle.
export const errCode = (e: any): string | undefined => e?.data?.code;
export const errData = (e: any): any => e?.data?.data;
