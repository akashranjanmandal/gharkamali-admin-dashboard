// GKM API — All endpoints verified against swagger.json v2.1.0
// Prod: https://gkm.gobt.in/api

export const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'https://gkm.gobt.in/api';

export const getToken = () =>
  typeof window !== 'undefined' ? localStorage.getItem('gkm_admin_token') : null;

export class ApiError extends Error {
  constructor(public message: string, public status: number, public data?: any) {
    super(message);
  }
}

// A revoked panel session (password change, suspension, role change, 2FA
// change…) answers 401 SESSION_INVALID: drop the stored token and go to login.
function endRevokedSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('gkm_admin_token');
  localStorage.removeItem('gkm_admin_user');
  if (!['/login', '/accept-invite'].includes(window.location.pathname)) window.location.href = '/login?expired=1';
}

// raw: return the whole JSON body (e.g. { data, meta }) instead of json.data.
export async function req<T = any>(path: string, opts: RequestInit & { auth?: boolean; raw?: boolean } = {}): Promise<T> {
  const { auth = true, raw = false, ...rest } = opts;
  const headers: Record<string, string> = { ...(rest.headers as any) };
  if (auth) { const t = getToken(); if (t) headers['Authorization'] = `Bearer ${t}`; }
  if (!(rest.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API_BASE}${path}`, { ...rest, headers });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (auth && res.status === 401 && json?.code === 'SESSION_INVALID') endRevokedSession();
    throw new ApiError(json?.message || `Error ${res.status}`, res.status, json);
  }
  // Maker-checker: an action above its approval threshold is parked (202) as
  // an approval request instead of running. Callers check `pending_approval`.
  if (res.status === 202 && json?.pending_approval) {
    return { ...(json.data || {}), pending_approval: true, message: json.message } as T;
  }
  if (raw) return json as T;
  return (json?.data ?? json) as T;
}

// Download an authenticated binary file (e.g. a PDF invoice) and trigger a
// browser "Save as" with the server-provided filename. Throws ApiError on failure.
export async function downloadFile(path: string, fallbackName = 'download'): Promise<void> {
  const headers: Record<string, string> = {};
  const t = getToken();
  if (t) headers['Authorization'] = `Bearer ${t}`;
  const res = await fetch(`${API_BASE}${path}`, { headers });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new ApiError(json?.message || `Error ${res.status}`, res.status, json);
  }
  // Prefer the filename from Content-Disposition; fall back to a sensible default.
  const cd = res.headers.get('Content-Disposition') || '';
  const m = cd.match(/filename="?([^"]+)"?/i);
  const filename = m ? m[1] : fallbackName;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const qs = (p?: Record<string, any>) => {
  if (!p) return '';
  const s = Object.entries(p).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return s ? `?${s}` : '';
};

// ─── AUTH ─────────────────────────────────────────────────────────────────────
export const sendOtp = (phone: string) =>
  req('/auth/send-otp', { method: 'POST', auth: false, body: JSON.stringify({ phone }) });

export const verifyOtp = (phone: string, otp: string, name?: string) =>
  req('/auth/verify-otp', { method: 'POST', auth: false, body: JSON.stringify({ phone, otp, ...(name ? { name } : {}) }) });

// 401 TOTP_REQUIRED / TOTP_INVALID → resend with the authenticator `totp`
// code; 401 ACCOUNT_SUSPENDED → suspended by the Super Admin.
export const adminLogin = (phone: string, password: string, totp?: string) =>
  req('/auth/admin-login', { method: 'POST', auth: false, body: JSON.stringify({ phone, password, ...(totp ? { totp } : {}) }) });

// Gardener login is OTP-based, NOT password-based
export const gardenerOtpLogin = (phone: string, otp: string) =>
  req('/auth/gardener-login', { method: 'POST', auth: false, body: JSON.stringify({ phone, otp }) });

export const gardenerRegister = (form: FormData) =>
  req('/auth/gardener-register', { method: 'POST', auth: false, body: form });

export const getProfile = () => req('/auth/profile');

// Profile update is multipart/form-data
export const updateProfile = (form: FormData) =>
  req('/auth/profile', { method: 'PUT', body: form });

// ─── ZONES ────────────────────────────────────────────────────────────────────
export const getZones = () => req('/zones', { auth: false });

// Serviceability check: GET not POST, under /payments/ path
export const checkServiceability = (lat: number, lng: number) =>
  req(`/payments/check-serviceability?latitude=${lat}&longitude=${lng}`, { auth: false });

// ─── PLANS & ADDONS ───────────────────────────────────────────────────────────
export const getPlans = () => req('/plans', { auth: false });
export const getAddons = () => req('/addons', { auth: false });

// ─── BOOKINGS (customer) ──────────────────────────────────────────────────────
export const createBooking = (b: {
  zone_id: number; scheduled_date: string; scheduled_time?: string;
  service_address: string; service_latitude: number; service_longitude: number;
  plant_count?: number; preferred_gardener_id?: number; customer_notes?: string;
}) => req('/bookings', { method: 'POST', body: JSON.stringify(b) });

export const getMyBookings = (p?: { status?: string; page?: number; limit?: number }) =>
  req(`/bookings/my${qs(p)}`);

export const getBooking = (id: number) => req(`/bookings/${id}`);

// Cancel = POST /bookings/cancel with body, NOT DELETE
export const cancelBooking = (booking_id: number, reason?: string) =>
  req('/bookings/cancel', { method: 'POST', body: JSON.stringify({ booking_id, ...(reason ? { reason } : {}) }) });

// Rate = POST /bookings/rate with body
export const rateBooking = (booking_id: number, rating: number, review?: string) =>
  req('/bookings/rate', { method: 'POST', body: JSON.stringify({ booking_id, rating, ...(review ? { review } : {}) }) });

export const trackBooking = (booking_id: number) =>
  req(`/bookings/track/${booking_id}`);

// Reschedule = POST /payments/reschedule
export const rescheduleBooking = (booking_id: number, new_date: string, new_time?: string) =>
  req('/payments/reschedule', { method: 'POST', body: JSON.stringify({ booking_id, new_date, ...(new_time ? { new_time } : {}) }) });

export const addBookingAddons = (id: number, addon_ids: { addon_id: number; quantity: number }[]) =>
  req(`/bookings/${id}/addons`, { method: 'POST', body: JSON.stringify({ addon_ids }) });

// ─── SUBSCRIPTIONS ────────────────────────────────────────────────────────────
export const createSubscription = (b: any) =>
  req('/subscriptions', { method: 'POST', body: JSON.stringify(b) });

export const getMySubscriptions = () => req('/subscriptions/my');

export const cancelSubscription = (id: number) =>
  req(`/subscriptions/${id}/cancel`, { method: 'PUT' }); // PUT not POST

export const pauseSubscription = (id: number) =>
  req(`/subscriptions/${id}/pause`, { method: 'PATCH' }); // PATCH not POST

export const resumeSubscription = (id: number) =>
  req(`/subscriptions/${id}/resume`, { method: 'PATCH' }); // PATCH not POST

// ─── PAYMENTS ─────────────────────────────────────────────────────────────────
export const initiatePayment = (b: any) =>
  req('/payments/initiate', { method: 'POST', body: JSON.stringify(b) });

export const getPayments = (page?: number, limit?: number) =>
  req(`/payments/my${qs({ page, limit })}`);

export const walletTopup = (amount: number) =>
  req('/payments/wallet-topup', { method: 'POST', body: JSON.stringify({ amount }) });

// ─── PLANTOPEDIA ──────────────────────────────────────────────────────────────
export const identifyPlant = (form: FormData) =>
  req('/plants/identify', { method: 'POST', body: form });

export const getPlantHistory = () => req('/plants/history');

// ─── BLOGS ────────────────────────────────────────────────────────────────────
export const getBlogs = (p?: any) => req(`/blogs${qs(p)}`, { auth: false });
export const getBlog = (slug: string) => req(`/blogs/${slug}`, { auth: false });

// ─── SHOP ─────────────────────────────────────────────────────────────────────
export const getShopCategories = () => req('/shop/categories', { auth: false });
export const getShopProducts = (p?: any) => req(`/shop/products${qs(p)}`, { auth: false });
export const getProductDetail = (id: number) => req(`/shop/products/${id}`, { auth: false });
export const createOrder = (b: any) => req('/shop/orders', { method: 'POST', body: JSON.stringify(b) });
export const getMyOrders = () => req('/shop/orders/my');

// ─── CITIES ───────────────────────────────────────────────────────────────────
export const getCities = () => req('/cities', { auth: false });
export const getCity = (slug: string) => req(`/cities/${slug}`, { auth: false });

// ─── NOTIFICATIONS ────────────────────────────────────────────────────────────
export const getNotifications = () => req('/notifications');
export const markRead = (id: number) => req(`/notifications/${id}/read`, { method: 'PUT' });
export const markAllRead = () => req('/notifications/read-all', { method: 'PUT' });

// ─── COMPLAINTS ───────────────────────────────────────────────────────────────
// type is required (not optional), no "subject" field in swagger
export const createComplaint = (b: {
  type: 'service_quality' | 'late_arrival' | 'no_show' | 'rude_behavior' | 'billing' | 'damage' | 'other';
  description: string;
  booking_id?: number;
  priority?: 'low' | 'medium' | 'high';
}) => req('/complaints', { method: 'POST', body: JSON.stringify(b) });

export const getMyComplaints = () => req('/complaints/my');

// ─── GARDENER ─────────────────────────────────────────────────────────────────
export const getGardenerProfile = () => req('/gardener/profile');
export const updateGardenerProfile = (b: any) =>
  req('/gardener/profile', { method: 'PUT', body: JSON.stringify(b) });

// PATCH not PUT
export const setAvailability = (is_available: boolean) =>
  req('/gardener/availability', { method: 'PATCH', body: JSON.stringify({ is_available }) });

export const getGardenerJobs = (p?: any) =>
  req(`/bookings/gardener/jobs${qs(p)}`);

export const getGardenerEarnings = (period?: 'daily' | 'weekly' | 'monthly') =>
  req(`/bookings/gardener/earnings${qs({ period })}`);

// Gardener verifies customer OTP to start visit
export const verifyVisitOtp = (booking_id: number, otp: string) =>
  req('/bookings/verify-otp', { method: 'POST', body: JSON.stringify({ booking_id, otp }) });

// Status update is multipart/form-data PUT to /bookings/status
export const updateBookingStatus = (form: FormData) =>
  req('/bookings/status', { method: 'PUT', body: form });

// POST /bookings/location
export const updateLocation = (latitude: number, longitude: number, booking_id?: number) =>
  req('/bookings/location', {
    method: 'POST',
    body: JSON.stringify({ latitude, longitude, ...(booking_id ? { booking_id } : {}) }),
  });

export const getGardenerRewards = (p?: any) =>
  req(`/gardener/rewards${qs(p)}`);

// ─── ADMIN ────────────────────────────────────────────────────────────────────
export const AdminAPI = {
  dashboard: () => req('/admin/dashboard'),
  analytics: (p?: any) => req(`/admin/analytics${qs(p)}`),
  // Drill-down: orders behind one "Shop Orders by Zone/City" aggregate row
  zoneOrders: (p: any) => req(`/admin/analytics/zone-orders${qs(p)}`),
  utilization: (p?: any) => req(`/admin/utilization${qs(p)}`),

  gardeners: (p?: any) => req(`/admin/gardeners${qs(p)}`),
  gardenerDetail: (id: number) => req(`/admin/gardeners/${id}`),
  updateGardener: (id: number, b: any) => req(`/admin/gardeners/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  approveGardener: (id: number, approved: boolean) =>
    req(approved ? '/admin/gardeners/approve' : '/admin/gardeners/reject', {
      method: 'POST', body: JSON.stringify({ user_id: id })
    }),
  deleteGardener: (id: number) => req(`/admin/gardeners/${id}`, { method: 'DELETE' }),
  gardenerDocuments: (id: number) => req(`/admin/gardeners/${id}/documents`),
  updateDocumentStatus: (gardenerId: number, docId: number, status: 'verified' | 'rejected' | 'pending', admin_notes?: string) =>
    req(`/admin/gardeners/${gardenerId}/documents/${docId}`, { method: 'PATCH', body: JSON.stringify({ status, ...(admin_notes ? { admin_notes } : {}) }) }),

  geofences: () => req('/admin/geofence'),
  createGeofence: (b: any) => req('/admin/geofence', { method: 'POST', body: JSON.stringify(b) }),
  updateGeofence: (id: number, b: any) => req(`/admin/geofence/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  deleteGeofence: (id: number) => req(`/admin/geofence/${id}`, { method: 'DELETE' }),

  customers: (p?: any) => req(`/admin/customers${qs(p)}`),
  customerDetail: (id: number) => req(`/admin/customers/${id}`),

  bookings: (p?: any) => req(`/admin/bookings${qs(p)}`),
  bookingDetail: (id: number) => req(`/admin/bookings/${id}`),
  // Downloadable PDF tax invoices
  downloadBookingInvoice: (id: number) => downloadFile(`/admin/bookings/${id}/invoice`, `invoice-booking-${id}.pdf`),
  downloadSubscriptionInvoice: (id: number) => downloadFile(`/admin/subscriptions/${id}/invoice`, `invoice-sub-${id}.pdf`),
  downloadOrderInvoice: (id: number) => downloadFile(`/admin/shop/orders/${id}/invoice`, `invoice-order-${id}.pdf`),
  checkGardenerAvailability: (date: string, gardener_id?: number, geofence_id?: number) =>
    req(`/bookings/check-availability${qs({ date, gardener_id, geofence_id })}`),
  reassignBooking: (id: number, gardener_id: number, reason?: string) =>
    req(`/admin/bookings/${id}/reassign`, {
      method: 'PATCH',
      body: JSON.stringify({ gardener_id, ...(reason ? { reason } : {}) }),
    }),
  // Wave dispatch monitor (live offer waves on unassigned on-demand bookings)
  dispatchMonitor: () => req('/admin/dispatch'),
  restartDispatch: (bookingId: number) => req(`/admin/dispatch/${bookingId}/restart`, { method: 'POST' }),
  // Monthly-plan auto-renewals (wallet first, Razorpay autopay backup)
  renewals: (status?: string) => req(`/admin/renewals${qs({ status })}`),
  runRenewals: () => req('/admin/renewals/run', { method: 'POST' }),
  downloadRenewalInvoice: (id: number) => downloadFile(`/admin/renewals/${id}/invoice`, `invoice-renewal-${id}.pdf`),
  // Admin correction of a wrong status (can reopen closed bookings) — logged.
  correctBookingStatus: (id: number, status: string, reason?: string) =>
    req(`/admin/bookings/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...(reason ? { reason } : {}) }),
    }),

  subscriptions: (p?: any) => req(`/admin/subscriptions${qs(p)}`),

  zones: () => req('/admin/zones'),
  createZone: (b: any) => req('/admin/zones', { method: 'POST', body: JSON.stringify(b) }),
  updateZone: (id: number, b: any) => req(`/admin/zones/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  deleteZone: (id: number) => req(`/admin/zones/${id}`, { method: 'DELETE' }),

  plans: () => req('/admin/plans'),
  createPlan: (b: any) => req('/admin/plans', { method: 'POST', body: JSON.stringify(b) }),

  // Manual invoice / booking (admin-created, offline customers)
  createManualInvoice: (b: any) => req('/admin/manual-invoice', { method: 'POST', body: JSON.stringify(b) }),
  manualInvoices: (p?: any) => req(`/admin/manual-invoices${qs(p)}`),
  downloadManualInvoice: (id: number) => downloadFile(`/admin/manual-invoices/${id}/invoice`, `invoice-${id}.pdf`),
  // Invoices are never deleted: void keeps the number and drops it from totals.
  voidManualInvoice: (id: number, reason: string) =>
    req(`/admin/manual-invoices/${id}/void`, { method: 'POST', body: JSON.stringify({ reason }) }),
  // Corrections only (name/address/date/tax split) — amounts stay frozen.
  updateManualInvoice: (id: number, b: any) => req(`/admin/manual-invoices/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  updatePlan: (id: number, b: any) => req(`/admin/plans/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  setPlanActive: (id: number, active: boolean) => req(`/admin/plans/${id}/active`, { method: 'PATCH', body: JSON.stringify({ is_active: active }) }),
  deletePlan: (id: number) => req(`/admin/plans/${id}`, { method: 'DELETE' }),

  // Monthly 3-step matrix pricing (plants × visits)
  monthlyMatrix: () => req('/admin/pricing/monthly-matrix'),
  saveMonthlyMatrix: (data: any) => req('/admin/pricing/monthly-matrix', { method: 'PUT', body: JSON.stringify(data) }),

  addons: () => req('/admin/addons'),
  // Online tip management (gateway-verified tips + audited payouts)
  // Filters: from_date, to_date, date_field (created|verified), status (comma
  // list), payout_status (pending|in_payout|paid), gardener_id, customer_id,
  // booking_id, booking_number, geofence_id, city, needs_review, reference, search
  tipSummary: (p?: any) => req(`/admin/tips/summary${qs(p)}`),
  tips: (p?: any) => req(`/admin/tips${qs(p)}`),
  tipDetail: (id: number) => req(`/admin/tips/${id}`),
  // Real Razorpay refund (only before payout — D9). skip_gateway +
  // refund_reference records a refund already made in the Razorpay dashboard.
  refundTip: (id: number, b: { reason: string; skip_gateway?: boolean; refund_reference?: string }) =>
    req(`/admin/tips/${id}/refund`, { method: 'POST', body: JSON.stringify(b) }),
  tipReport: (p?: any) => req(`/admin/reports/tips${qs(p)}`),
  // CSV: type = register | reconciliation | gardeners | payouts (same filters)
  downloadTipExport: (type: string, p?: any) =>
    downloadFile(`/admin/reports/tips/export${qs({ ...(p || {}), type })}`, `tips-${type}.csv`),
  // Legacy ad-hoc tip payout batches (read + finish existing ones). Tips now
  // go on the monthly statement, so new batches are refused by the server.
  tipPayouts: (p?: any) => req(`/admin/payouts${qs(p)}`),
  approveTipPayout: (id: number) => req(`/admin/payouts/${id}/approve`, { method: 'POST', body: '{}' }),
  confirmTipPayoutPaid: (id: number, b: any) => req(`/admin/payouts/${id}/confirm-paid`, { method: 'POST', body: JSON.stringify(b) }),
  cancelTipPayout: (id: number) => req(`/admin/payouts/${id}/cancel`, { method: 'POST', body: '{}' }),
  tipConfig: () => req('/admin/tips/config'),
  saveTipConfig: (b: any) => req('/admin/tips/config', { method: 'PUT', body: JSON.stringify(b) }),
  // Customer wallet — cashback programme (ledger lives on the backend)
  walletSummary: () => req('/admin/wallet/summary'),
  walletConfig: () => req('/admin/wallet/config'),
  saveWalletConfig: (b: any) => req('/admin/wallet/config', { method: 'PUT', body: JSON.stringify(b) }),
  walletCredit: (b: { user_id: number; amount: number; note: string; validity_days?: number | null }) =>
    req('/admin/wallet/credit', { method: 'POST', body: JSON.stringify(b) }),
  // RBAC: roles, permissions, panel users, audit logs
  rbacMe: () => req('/admin/rbac/me'),
  rbacConfig: () => req('/admin/rbac/config'),
  saveRbacConfig: (matrix: any) => req('/admin/rbac/config', { method: 'PUT', body: JSON.stringify({ matrix }) }),
  panelUsers: () => req('/admin/panel-users'),
  createPanelUser: (b: { name: string; phone: string; email?: string; password: string; role: string }) =>
    req('/admin/panel-users', { method: 'POST', body: JSON.stringify(b) }),
  updatePanelUser: (id: number, b: any) => req(`/admin/panel-users/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  // Filters: module (auth = login history), actor_id, action, outcome,
  // entity_type, entity_id, from, to (IST dates), limit (≤500)
  auditLogs: (params?: { module?: string; actor_id?: number; action?: string; outcome?: string; entity_type?: string; entity_id?: string; from?: string; to?: string; limit?: number }) =>
    req(`/admin/audit-logs${qs(params)}`),
  // Leads synced live from the marketing Google Sheet
  leads: () => req('/admin/leads'),
  syncLeads: () => req('/admin/leads?sync=1'),
  updateLead: (id: number, b: { status?: string; notes?: string; follow_up_on?: string | null; follow_up_time?: string | null; assigned_to_name?: string | null }) =>
    req(`/admin/leads/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  leadsReport: (from: string, to: string) => req(`/admin/leads/report?from=${from}&to=${to}`),

  // Staff attendance — self check-in/out (any panel role) + management view
  // (admin & business manager only).
  myAttendance: () => req('/admin/staff-attendance/me'),
  checkIn: () => req('/admin/staff-attendance/check-in', { method: 'POST' }),
  checkOut: () => req('/admin/staff-attendance/check-out', { method: 'POST' }),
  staffAttendance: (from: string, to: string) => req(`/admin/staff-attendance?from=${from}&to=${to}`),
  addStaffAttendance: (b: { user_id: number; work_date: string; check_in?: string | null; check_out?: string | null; note?: string | null }) =>
    req('/admin/staff-attendance', { method: 'POST', body: JSON.stringify(b) }),
  updateStaffAttendance: (id: number, b: { check_in?: string | null; check_out?: string | null; note?: string | null }) =>
    req(`/admin/staff-attendance/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),

  // Offer letters (HR): list the 4 templates, download a filled-in PDF.
  offerLetterTemplates: () => req('/admin/offer-letters/templates'),
  downloadOfferLetter: (p: Record<string, any>) =>
    downloadFile(`/admin/offer-letters/download${qs(p)}`, 'offer-letter.pdf'),
  saveLeadsConfig: (cfg: { sheet_url?: string; webapp_url?: string; token?: string }) =>
    req('/admin/leads/config', { method: 'PUT', body: JSON.stringify(cfg) }),
  // Offline monthly plans managed by ops (ex-Excel sheet)
  manualPlans: () => req('/admin/manual-plans'),
  createManualPlan: (b: any) => req('/admin/manual-plans', { method: 'POST', body: JSON.stringify(b) }),
  updateManualPlan: (id: number, b: any) => req(`/admin/manual-plans/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  deleteManualPlan: (id: number) => req(`/admin/manual-plans/${id}`, { method: 'DELETE' }),
  addPlanVisit: (id: number, b: { visited_on: string; note?: string }) =>
    req(`/admin/manual-plans/${id}/visits`, { method: 'POST', body: JSON.stringify(b) }),
  deletePlanVisit: (id: number, visitId: number) =>
    req(`/admin/manual-plans/${id}/visits/${visitId}`, { method: 'DELETE' }),
  // Days on which new customer bookings are closed (holidays / capacity freezes)
  blockedDates: () => req('/admin/blocked-dates'),
  saveBlockedDates: (dates: { date: string; reason?: string }[]) =>
    req('/admin/blocked-dates', { method: 'PUT', body: JSON.stringify({ dates }) }),
  // One-time service pricing per zone: the plant-count slab table (D1;
  // null/default = the approved default table) and vermicompost prices.
  // `copied_from_zone_id` alone copies the source zone's whole table;
  // `reset_to_default` goes back to the default slab table.
  oneTimePricingZones: () => req('/admin/pricing/one-time/zones'),
  saveZonePricing: (id: number, b: { slabs?: { min: number; max: number; price: number }[]; vermicompost?: { kg: number; price: number }[]; copied_from_zone_id?: number | null; reset_to_default?: boolean }) =>
    req(`/admin/pricing/one-time/zones/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  applyVermicompostAll: (vermicompost: any[], zone_ids?: number[]) =>
    req('/admin/pricing/one-time/vermicompost/apply-all', { method: 'POST', body: JSON.stringify({ vermicompost, zone_ids }) }),
  pricingAudit: (p?: { entity_type?: string; entity_id?: number; zone_id?: number; limit?: number }) => req(`/admin/pricing/audit${qs(p)}`),
  // Public pricing config for one zone (same payload the website/app use)
  oneTimePricing: (geofence_id: number) => req(`/pricing/one-time${qs({ geofence_id })}`),
  // One-time service surcharges (admin rules applied automatically at checkout)
  surcharges: () => req('/admin/surcharges'),
  createSurcharge: (b: any) => req('/admin/surcharges', { method: 'POST', body: JSON.stringify(b) }),
  updateSurcharge: (id: number, b: any) => req(`/admin/surcharges/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  deleteSurcharge: (id: number) => req(`/admin/surcharges/${id}`, { method: 'DELETE' }),
  createAddon: (b: any) => req('/admin/addons', { method: 'POST', body: JSON.stringify(b) }),
  updateAddon: (id: number, b: any) => req(`/admin/addons/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  deleteAddon: (id: number) => req(`/admin/addons/${id}`, { method: 'DELETE' }),

  coupons: () => req('/admin/coupons'),
  createCoupon: (b: any) => req('/admin/coupons', { method: 'POST', body: JSON.stringify(b) }),
  updateCoupon: (id: number, b: any) => req(`/admin/coupons/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  deleteCoupon: (id: number) => req(`/admin/coupons/${id}`, { method: 'DELETE' }),

  supervisors: () => req('/admin/supervisors'),
  createSupervisor: (b: any) => req('/admin/supervisors', { method: 'POST', body: JSON.stringify(b) }),
  updateSupervisor: (id: number, b: any) => req(`/admin/supervisors/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  deleteSupervisor: (id: number) => req(`/admin/supervisors/${id}`, { method: 'DELETE' }),

  faqs: () => req('/admin/faqs'),
  createFaq: (b: any) => req('/admin/faqs', { method: 'POST', body: JSON.stringify(b) }),
  updateFaq: (id: number, b: any) => req(`/admin/faqs/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  deleteFaq: (id: number) => req(`/admin/faqs/${id}`, { method: 'DELETE' }),

  rewards: (p?: any) => req(`/admin/rewards${qs(p)}`),
  createReward: (b: any) => req('/admin/rewards', { method: 'POST', body: JSON.stringify(b) }),

  assignGardenerZone: (gardener_id: number, geofence_ids: number[]) => req(`/admin/gardeners/${gardener_id}/zones`, { method: 'POST', body: JSON.stringify({ geofence_ids }) }),

  slaConfig: () => req('/admin/sla/config'),
  updateSlaConfig: (b: any) => req('/admin/sla/config', { method: 'PUT', body: JSON.stringify(b) }),
  slaBreaches: (p?: any) => req(`/admin/sla/breaches${qs(p)}`),
  resolveBreach: (id: number) => req(`/admin/sla/breaches/${id}/resolve`, { method: 'PUT' }),

  blogs: (p?: any) => req(`/admin/blogs${qs(p)}`),
  getBlogCategories: () => req('/blogs/categories', { auth: false }),
  createBlog: (form: FormData) => req('/admin/blogs', { method: 'POST', body: form }),
  updateBlog: (id: number, form: FormData) => req(`/admin/blogs/${id}`, { method: 'PUT', body: form }),
  deleteBlog: (id: number) => req(`/admin/blogs/${id}`, { method: 'DELETE' }),

  // Complaints / Ticketing
  complaints: (p?: any) => req(`/complaints${qs(p)}`),
  complaintDetail: (id: number) => req(`/complaints/${id}`),
  updateComplaint: (id: number, b: any) => req(`/complaints/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  complaintStats: () => req('/complaints/stats'),
  addComplaintComment: (id: number, form: FormData) => req(`/complaints/${id}/comments`, { method: 'POST', body: form }),
  complaintDepartments: () => req('/complaints/departments'),
  createComplaintDepartment: (b: any) => req('/admin/complaints/departments', { method: 'POST', body: JSON.stringify(b) }),
  updateComplaintDepartment: (id: number, b: any) => req(`/admin/complaints/departments/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  deleteComplaintDepartment: (id: number) => req(`/admin/complaints/departments/${id}`, { method: 'DELETE' }),
  complaintAssignees: () => req('/admin/complaints/assignees'),

  // City SEO
  cityPages: () => req('/cities'),
  upsertCityPage: (b: any) => req('/admin/cities', { method: 'POST', body: JSON.stringify(b) }),

  // Logs & Audits
  allPayments: (p?: any) => req(`/admin/payments${qs(p)}`),
  plantIdentifications: (p?: any) => req(`/admin/plants/history${qs(p)}`),

  supervisorDashboard: () => req('/supervisor/dashboard'),

  supervisorGardeners: () => req('/supervisor/gardeners'),
  gardenerPerformance: (id: number, period?: string) =>
    req(`/supervisor/gardeners/${id}/performance${qs({ period })}`),

  priceHikeSchedules: () => req('/admin/price-hike/schedules'),
  triggerPriceHike: (b: any) => req('/admin/price-hike', { method: 'POST', body: JSON.stringify(b) }),

  // Shop Management
  shopCategories: () => req('/admin/shop/categories'),
  createShopCategory: (form: FormData) => req('/admin/shop/categories', { method: 'POST', body: form }),
  updateShopCategory: (id: number, form: FormData) => req(`/admin/shop/categories/${id}`, { method: 'PUT', body: form }),
  deleteShopCategory: (id: number) => req(`/admin/shop/categories/${id}`, { method: 'DELETE' }),

  shopProducts: () => req('/admin/shop/products'),
  createShopProduct: (form: FormData) => req('/admin/shop/products', { method: 'POST', body: form }),
  updateShopProduct: (id: number, form: FormData) => req(`/admin/shop/products/${id}`, { method: 'PUT', body: form }),
  deleteShopProduct: (id: number) => req(`/admin/shop/products/${id}`, { method: 'DELETE' }),
  bulkImportProducts: (products: any[]) => req('/admin/shop/products/bulk-import', { method: 'POST', body: JSON.stringify({ products }) }),

  shopOrders: (p?: any) => req(`/admin/shop/orders${qs(p)}`),
  updateOrderStatus: (id: number, status: string) => req(`/admin/shop/orders/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }),

  // Gardener policy (engagement models A/B/C, rates, fee ledger)
  gardenerPolicy: () => req('/admin/gardener-policy'),
  saveGardenerPolicy: (data: any) => req('/admin/gardener-policy', { method: 'PUT', body: JSON.stringify(data) }),
  gardenerEngagements: () => req('/admin/gardener-policy/engagements'),
  updateGardenerEngagement: (id: number, data: any) => req(`/admin/gardeners/${id}/engagement`, { method: 'PATCH', body: JSON.stringify(data) }),
  gardenerFeeLedger: (id: number) => req(`/admin/gardeners/${id}/fee`),
  recordGardenerFee: (id: number, data: any) => req(`/admin/gardeners/${id}/fee`, { method: 'POST', body: JSON.stringify(data) }),

  // Gardener earnings & monthly payout statements (policy v1.1 pay models)
  payoutStatements: (period?: string, status?: string) => req(`/admin/payouts/statements${qs({ period, status })}`),
  generateStatements: (period?: string) => req('/admin/payouts/generate', { method: 'POST', body: JSON.stringify(period ? { period } : {}) }),
  markStatementPaid: (id: number, reference?: string) => req(`/admin/payouts/statements/${id}/pay`, { method: 'PATCH', body: JSON.stringify(reference ? { reference } : {}) }),
  gardenerMonthEarnings: (id: number, period?: string) => req(`/admin/payouts/gardeners/${id}/earnings${qs({ period })}`),
  addPayoutAdjustment: (id: number, data: any) => req(`/admin/payouts/gardeners/${id}/adjustment`, { method: 'POST', body: JSON.stringify(data) }),
  gardenerReferrals: () => req('/admin/gardener-referrals'),
  createGardenerReferral: (data: any) => req('/admin/gardener-referrals', { method: 'POST', body: JSON.stringify(data) }),
  cancelGardenerReferral: (id: number, reason?: string) => req(`/admin/gardener-referrals/${id}`, { method: 'DELETE', body: JSON.stringify(reason ? { reason } : {}) }),

  // Rating appeals & warnings (policy v1.1 §8.3) — an uninvolved reviewer decides
  ratingAppeals: (p?: { status?: string; kind?: string; overdue?: boolean }) =>
    req(`/admin/rating-appeals${qs({ status: p?.status, kind: p?.kind, overdue: p?.overdue ? 'true' : undefined })}`),
  ratingAppeal: (id: number) => req(`/admin/rating-appeals/${id}`),
  decideRatingAppeal: (id: number, decision: 'upheld' | 'rejected', reason: string) =>
    req(`/admin/rating-appeals/${id}/decide`, { method: 'POST', body: JSON.stringify({ decision, reason }) }),
  ratingWarnings: (active = true) => req(`/admin/rating-warnings${qs({ active: active ? 'true' : undefined })}`),

  // Engagement model switch requests (policy v1.1 §10) — every request needs ops approval
  modelSwitches: (status?: string) => req(`/admin/model-switches${qs({ status })}`),
  approveModelSwitch: (id: number, data: { reason?: string; vacancy_confirmed?: boolean; monthly_salary_paise?: number; effective_date?: string }) =>
    req(`/admin/model-switches/${id}/approve`, { method: 'POST', body: JSON.stringify(data) }),
  rejectModelSwitch: (id: number, reason: string) =>
    req(`/admin/model-switches/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) }),

  // App banners (home-screen advertisements)
  banners: () => req('/admin/banners'),
  createBanner: (form: FormData) => req('/admin/banners', { method: 'POST', body: form }),
  updateBanner: (id: number, form: FormData) => req(`/admin/banners/${id}`, { method: 'PUT', body: form }),
  deleteBanner: (id: number) => req(`/admin/banners/${id}`, { method: 'DELETE' }),

  // Taglines
  taglines: () => req('/admin/taglines'),
  createTagline: (form: FormData) => req('/admin/taglines', { method: 'POST', body: form }),
  updateTagline: (id: number, form: FormData) => req(`/admin/taglines/${id}`, { method: 'PUT', body: form }),
  deleteTagline: (id: number) => req(`/admin/taglines/${id}`, { method: 'DELETE' }),

  // Tags
  tags: () => req('/admin/tags'),
  createTag: (b: any) => req('/admin/tags', { method: 'POST', body: JSON.stringify(b) }),
  updateTag: (id: number, b: any) => req(`/admin/tags/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  deleteTag: (id: number) => req(`/admin/tags/${id}`, { method: 'DELETE' }),

  // Booking Logs
  bookingLogs: (bookingId: number) => req(`/admin/bookings/${bookingId}/logs`),

  // Reviews Management
  reviews: (p?: any) => req(`/admin/reviews${qs(p)}`),
  updateReview: (id: number, b: any) => req(`/admin/reviews/${id}`, { method: 'PUT', body: JSON.stringify(b) }),

  // Withdrawals
  withdrawals: (p?: any) => req(`/admin/withdrawals${qs(p)}`),
  updateWithdrawal: (id: number, b: any) => req(`/admin/withdrawals/${id}`, { method: 'PUT', body: JSON.stringify(b) }),

  // Global Search
  search: (q: string) => req(`/admin/search?q=${encodeURIComponent(q)}`),

  // Export Reports
  exportReport: (type: string, format?: string) => `${API_BASE}/admin/reports/export?type=${type}&format=${format || 'csv'}&token=${getToken()}`,

  // Contact Messages
  contacts: (p?: any) => req(`/admin/contacts${qs(p)}`),

  // System Settings
  settings: () => req('/admin/settings'),
  updateSetting: (key: string, value: string) => req(`/admin/settings/${key}`, { method: 'PUT', body: JSON.stringify({ value }) }),

  sendBroadcast: (b: { title: string; body: string; type: string; geofence_id?: number; target_role?: string }) =>
    req('/admin/notifications/broadcast', { method: 'POST', body: JSON.stringify(b) }),

  // Order Tracking
  updateOrderTracking: (id: number, b: any) => req(`/admin/shop/orders/${id}/tracking`, { method: 'PUT', body: JSON.stringify(b) }),

  // Product Zone Pricing
  productZonePrices: () => req('/admin/product-zone-prices'),
  upsertProductZonePrice: (b: any) => req('/admin/product-zone-prices', { method: 'POST', body: JSON.stringify(b) }),
  deleteProductZonePrice: (id: number) => req(`/admin/product-zone-prices/${id}`, { method: 'DELETE' }),

  // Supervisor-Gardener Assignment
  assignGardenersToSupervisor: (supervisorId: number, gardener_ids: number[]) =>
    req(`/admin/supervisors/${supervisorId}/gardeners`, { method: 'POST', body: JSON.stringify({ gardener_ids }) }),
  removeGardenerFromSupervisor: (supervisorId: number, gardenerId: number) =>
    req(`/admin/supervisors/${supervisorId}/gardeners/${gardenerId}`, { method: 'DELETE' }),

  // Gardener Zones
  gardenerZones: (id: number) => req(`/admin/gardeners/${id}/zones`),
  removeGardenerZone: (id: number, geofence_id: number) =>
    req(`/admin/gardeners/${id}/zones/${geofence_id}`, { method: 'DELETE' }),

  // Toggle gardener active status
  toggleGardener: (id: number) => req(`/admin/gardeners/${id}/toggle`, { method: 'PATCH' }),

  // Operations kill-switch — pause/resume all customer bookings & orders.
  // GET is public; PUT is admin-only (supervisors get a 403).
  getOperationsStatus: () => req('/operations-status'),
  setOperationsStatus: (b: { paused: boolean; message?: string }) =>
    req('/admin/operations-status', { method: 'PUT', body: JSON.stringify(b) }),

  // ─── Field Ops (gardener field-service) ─────────────────────────────────────
  // Sales leads captured by gardeners on-site
  fieldLeads: (p?: { status?: 'pending' | 'approved' | 'rejected' }) =>
    req(`/admin/leads${qs(p)}`),
  updateFieldLead: (id: number, status: 'approved' | 'rejected') =>
    req(`/admin/leads/${id}`, { method: 'PUT', body: JSON.stringify({ status }) }),

  // On-site escalations raised by gardeners
  escalations: (p?: { status?: 'open' | 'resolved' }) =>
    req(`/admin/escalations${qs(p)}`),
  resolveEscalation: (id: number) =>
    req(`/admin/escalations/${id}/resolve`, { method: 'PUT' }),

  // Daily attendance (supervisors are auto-scoped to their team server-side)
  attendance: (date: string) => req(`/admin/attendance${qs({ date })}`),

  // Gardener leave requests
  leaves: (p?: { status?: string }) => req(`/admin/leaves${qs(p)}`),
  updateLeave: (id: number, status: 'approved' | 'rejected') =>
    req(`/admin/leaves/${id}`, { method: 'PUT', body: JSON.stringify({ status }) }),

  // Visit checklist templates per service type
  checklistTemplates: () => req('/admin/checklist-templates'),
  updateChecklistTemplate: (service_type: 'ondemand' | 'subscription', items: { key: string; label: string; required: boolean }[]) =>
    req(`/admin/checklist-templates/${service_type}`, { method: 'PUT', body: JSON.stringify({ items }) }),

  // Full visit report for a booking (photos, health reports, materials, lead)
  visitReport: (bookingId: number) => req(`/admin/visits/${bookingId}/report`),

  // ── Visit monitor (checklist responses + digital proof of service) ──────────
  adminVisits: (p?: { date_from?: string; date_to?: string; gardener_id?: string | number; status?: string; missing?: string }) =>
    req(`/admin/visits${qs(p)}`),
  // Unified full report (visit-report module — checklist, photos, materials, requests)
  visitFullReport: (bookingId: number) => req(`/visits/${bookingId}/report`),
  reopenChecklist: (bookingId: number) =>
    req(`/admin/visits/${bookingId}/reopen-checklist`, { method: 'POST', body: '{}' }),

  // ── Customer requests (requested → acknowledged → quoted → approved/rejected → completed)
  customerRequests: (p?: { status?: string; category?: string }) => req(`/admin/customer-requests${qs(p)}`),
  updateCustomerRequest: (id: number, b: { status?: string; quote_amount_paise?: number; admin_notes?: string }) =>
    req(`/admin/customer-requests/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),

  // ── Tools & assets (asset master + allocation lifecycle + maintenance) ───────
  assetsDashboard: () => req('/admin/assets/dashboard'),
  assets: (p?: { status?: string; category?: string; q?: string; gardener_id?: string | number }) =>
    req(`/admin/assets${qs(p)}`),
  createAsset: (b: any) => req('/admin/assets', { method: 'POST', body: JSON.stringify(b) }),
  updateAsset: (id: number, b: any) => req(`/admin/assets/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  assetHistory: (id: number) => req(`/admin/assets/${id}/history`),
  allocateAsset: (id: number, b: any) => req(`/admin/assets/${id}/allocate`, { method: 'POST', body: JSON.stringify(b) }),
  returnAsset: (id: number, b: any) => req(`/admin/assets/${id}/return`, { method: 'POST', body: JSON.stringify(b) }),
  transferAsset: (id: number, b: any) => req(`/admin/assets/${id}/transfer`, { method: 'POST', body: JSON.stringify(b) }),
  recordAssetMaintenance: (id: number, b: any) => req(`/admin/assets/${id}/maintenance`, { method: 'POST', body: JSON.stringify(b) }),
  gardenerAssets: (gardenerId: number) => req(`/admin/gardeners/${gardenerId}/assets`),
};

// ─── SUPERVISOR PORTAL ────────────────────────────────────────────────────────
// All endpoints scoped server-side to gardeners assigned to the logged-in supervisor.
export const SupervisorAPI = {
  dashboard: () => req('/supervisor/dashboard'),
  gardeners: (p?: any) => req(`/supervisor/gardeners${qs(p)}`),
  unassignedGardeners: () => req('/supervisor/gardeners/unassigned'),
  gardenerDetail: (id: number) => req(`/supervisor/gardeners/${id}`),
  updateGardener: (id: number, b: any) =>
    req(`/supervisor/gardeners/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  approveGardener: (id: number) =>
    req(`/supervisor/gardeners/${id}/approve`, { method: 'POST' }),
  rejectGardener: (id: number) =>
    req(`/supervisor/gardeners/${id}/reject`, { method: 'POST' }),
  toggleGardener: (id: number, is_active: boolean) =>
    req(`/supervisor/gardeners/${id}/toggle`, { method: 'POST', body: JSON.stringify({ is_active }) }),
  assignGardener: (id: number) =>
    req(`/supervisor/gardeners/${id}/assign`, { method: 'POST' }),
  unassignGardener: (id: number) =>
    req(`/supervisor/gardeners/${id}/unassign`, { method: 'POST' }),
  assignZones: (id: number, geofence_ids: number[]) =>
    req(`/supervisor/gardeners/${id}/zones`, { method: 'POST', body: JSON.stringify({ geofence_ids }) }),
  bookings: (p?: any) => req(`/supervisor/bookings${qs(p)}`),
  rewards: () => req('/supervisor/rewards'),
  giveReward: (b: { gardener_id: number; type: 'reward' | 'penalty'; amount: number; reason?: string }) =>
    req('/supervisor/rewards', { method: 'POST', body: JSON.stringify(b) }),
  complaints: () => req('/supervisor/complaints'),
  updateComplaint: (id: number, b: any) =>
    req(`/complaints/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
  // Public geofences are reachable without admin role
  geofences: () => req('/geofences', { auth: false }),
};

// ─── PUBLIC APIs ──────────────────────────────────────────────────────────────
// Standard service-detail content (single source shared with website + apps).
// Used by Create Invoice to list Green Makeover services.
export const getServiceDetails = () => req('/service-details', { auth: false });
export const getPublicReviews = (p?: any) => req(`/reviews${qs(p)}`, { auth: false });
export const getSocialProof = () => req('/social-proof', { auth: false });
export const getPublicFaqs = () => req('/faqs', { auth: false });
export const submitContact = (b: { name: string; email?: string; phone?: string; message: string }) =>
  req('/contact', { method: 'POST', auth: false, body: JSON.stringify(b) });
export const getSetting = (key: string) => req(`/settings/${key}`, { auth: false });

// Review (customer)
export const submitReview = (bookingId: number, rating: number, comment?: string) =>
  req(`/bookings/${bookingId}/review`, { method: 'POST', body: JSON.stringify({ rating, comment }) });
