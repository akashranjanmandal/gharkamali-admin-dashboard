// ─────────────────────────────────────────────────────────────────────────────
// Admin API for the Dec 2026 security + pricing contracts (backend `integrate`):
// account lifecycle, 2FA, roles, approvals (maker-checker), expenses, export
// audit, pincode→zone map, HSN/SAC master and booking-specific surcharges.
// Kept apart from api.ts so parallel branches don't collide on one object.
// ─────────────────────────────────────────────────────────────────────────────
import { req, qs } from './api';

const json = (b: any) => JSON.stringify(b ?? {});

// ── Invite links (public, no token) ──────────────────────────────────────────
export const InviteAPI = {
  info: (token: string) => req(`/auth/invite/${encodeURIComponent(token)}`, { auth: false }),
  accept: (token: string, password: string) =>
    req('/auth/accept-invite', { method: 'POST', auth: false, body: json({ token, password }) }),
};

// ── Self-service: own password, 2FA, login history ──────────────────────────
export const MeAPI = {
  // Returns { token } — every other session is signed out.
  changePassword: (current_password: string, new_password: string) =>
    req('/admin/me/password', { method: 'POST', body: json({ current_password, new_password }) }),
  twoFactor: () => req('/admin/me/2fa'),
  // { secret, otpauth_url } — not active until verify succeeds.
  enroll2fa: () => req('/admin/me/2fa/enroll', { method: 'POST', body: '{}' }),
  // { enabled: true, token }
  verify2fa: (code: string) => req('/admin/me/2fa/verify', { method: 'POST', body: json({ code }) }),
  // Confirm with a current code OR the password. { enabled: false, token }
  disable2fa: (b: { code?: string; password?: string }) => req('/admin/me/2fa/disable', { method: 'POST', body: json(b) }),
  logins: (limit = 50) => req(`/admin/me/logins${qs({ limit })}`),
};

// ── Account lifecycle + custom roles (Super Admin) ──────────────────────────
export const AccountsAPI = {
  // Creates the account with no password; returns { user, invite_url, invite_token, expires_at }.
  invite: (b: { name: string; phone: string; email?: string; role: string }) =>
    req('/admin/panel-users/invite', { method: 'POST', body: json(b) }),
  reinvite: (id: number) => req(`/admin/panel-users/${id}/invite`, { method: 'POST', body: '{}' }),
  suspend: (id: number, reason: string) => req(`/admin/panel-users/${id}/suspend`, { method: 'POST', body: json({ reason }) }),
  unsuspend: (id: number) => req(`/admin/panel-users/${id}/unsuspend`, { method: 'POST', body: '{}' }),
  reset2fa: (id: number) => req(`/admin/panel-users/${id}/2fa/reset`, { method: 'POST', body: '{}' }),
  logins: (id: number, limit = 100) => req(`/admin/panel-users/${id}/logins${qs({ limit })}`),
  roles: () => req('/admin/roles'),
  createRole: (b: { key: string; label: string; description?: string; permissions?: Record<string, string[]> }) =>
    req('/admin/roles', { method: 'POST', body: json(b) }),
  updateRole: (key: string, b: { label?: string; description?: string | null; is_active?: boolean }) =>
    req(`/admin/roles/${encodeURIComponent(key)}`, { method: 'PATCH', body: json(b) }),
};

// ── Maker-checker approvals ─────────────────────────────────────────────────
export type ApprovalThresholds = { wallet_credit_paise: number | null; payout_adjustment_paise: number | null; coupon_percent: number | null };
export const ApprovalsAPI = {
  // status: pending (default) | approved | rejected | failed | cancelled | all.
  // Rows carry can_decide (you hold <module>:approve and did not raise it).
  list: (status = 'pending') => req(`/admin/approvals${qs({ status })}`),
  approve: (id: number, note?: string) => req(`/admin/approvals/${id}/approve`, { method: 'POST', body: json({ note }) }),
  reject: (id: number, note: string) => req(`/admin/approvals/${id}/reject`, { method: 'POST', body: json({ note }) }),
  cancel: (id: number) => req(`/admin/approvals/${id}/cancel`, { method: 'POST', body: '{}' }),
  // settings module (view / edit). null = no approval needed.
  thresholds: () => req<ApprovalThresholds>('/admin/approval-thresholds'),
  saveThresholds: (b: ApprovalThresholds) => req<ApprovalThresholds>('/admin/approval-thresholds', { method: 'PUT', body: json(b) }),
};

// ── Expenses & vendor bills (draft → submitted → approved/rejected → paid) ──
export const ExpensesAPI = {
  list: (p?: { status?: string; category?: string; from?: string; to?: string }) => req(`/admin/expenses${qs(p)}`),
  create: (b: any) => req('/admin/expenses', { method: 'POST', body: json(b) }),
  update: (id: number, b: any) => req(`/admin/expenses/${id}`, { method: 'PATCH', body: json(b) }),
  remove: (id: number) => req(`/admin/expenses/${id}`, { method: 'DELETE' }),
  // Raises an approval request; a different user with expenses:approve decides.
  submit: (id: number, note?: string) => req(`/admin/expenses/${id}/submit`, { method: 'POST', body: json({ note }) }),
  pay: (id: number, payment_reference: string) => req(`/admin/expenses/${id}/pay`, { method: 'POST', body: json({ payment_reference }) }),
};

// ── Export audit: call BEFORE building a client-side file (403 = don't). ────
export const ExportsAPI = {
  log: (b: { module: string; filters?: any; row_count?: number; format?: string; label?: string }) =>
    req('/admin/exports/log', { method: 'POST', body: json(b) }),
};

// ── Pricing masters ─────────────────────────────────────────────────────────
export const PricingAPI = {
  // Pincode / locality → zone map.
  zonePincodes: (p?: { geofence_id?: number | string; pincode?: string }) => req(`/admin/zone-pincodes${qs(p)}`),
  // Single: { geofence_id, pincode, locality? }; bulk: { geofence_id, pincodes: [...], locality? }
  addZonePincodes: (b: { geofence_id: number; pincode?: string; pincodes?: string[]; locality?: string | null }) =>
    req('/admin/zone-pincodes', { method: 'POST', body: json(b) }),
  updateZonePincode: (id: number, b: { geofence_id?: number; locality?: string | null; is_active?: boolean }) =>
    req(`/admin/zone-pincodes/${id}`, { method: 'PUT', body: json(b) }),
  deleteZonePincode: (id: number) => req(`/admin/zone-pincodes/${id}`, { method: 'DELETE' }),

  // GST / HSN / SAC master. DELETE deactivates (codes stay on record).
  // Whole body: { data: rows, meta: { applies_to_keys, service_types } }.
  hsnMaster: () => req<{ data: any[]; meta?: { applies_to_keys?: string[]; service_types?: string[] } }>('/admin/hsn-master', { raw: true }),
  createHsn: (b: any) => req('/admin/hsn-master', { method: 'POST', body: json(b) }),
  updateHsn: (id: number, b: any) => req(`/admin/hsn-master/${id}`, { method: 'PUT', body: json(b) }),
  deactivateHsn: (id: number) => req(`/admin/hsn-master/${id}`, { method: 'DELETE' }),
  unmappedProducts: () => req<any[]>('/admin/hsn-master/unmapped-products'),

  // Booking-specific surcharges: each change is a price revision the customer
  // must accept before paying. Returns the booking's surcharge state.
  bookingSurcharges: (bookingId: number) => req(`/admin/bookings/${bookingId}/surcharges`),
  addBookingSurcharge: (bookingId: number, b: { name: string; reason?: string; type: 'fixed' | 'percentage'; value: number }) =>
    req(`/admin/bookings/${bookingId}/surcharges`, { method: 'POST', body: json(b) }),
  overrideBookingSurcharge: (bookingId: number, key: string, b: { name?: string; reason?: string; type?: 'fixed' | 'percentage'; value?: number }) =>
    req(`/admin/bookings/${bookingId}/surcharges/${encodeURIComponent(key)}`, { method: 'PUT', body: json(b) }),
  removeBookingSurcharge: (bookingId: number, key: string) =>
    req(`/admin/bookings/${bookingId}/surcharges/${encodeURIComponent(key)}`, { method: 'DELETE' }),

  // Server quote — the same engine checkout uses. { custom_quote: true, max_plants } above the table.
  quote: (b: { geofence_id: number; plant_count: number; vermicompost_kg?: number; scheduled_date?: string; addons?: { addon_id: number; quantity: number }[]; coupon_code?: string }) =>
    req('/pricing/one-time/quote', { method: 'POST', body: json(b) }),
};
