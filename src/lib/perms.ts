'use client';
// ─────────────────────────────────────────────────────────────────────────────
// RBAC on the dashboard side. The backend is the real gatekeeper (every
// /admin route runs through the RBAC guard); this only decides what the UI
// shows: which sidebar entries render, which pages display "no access", which
// create / edit / delete / approve / export buttons appear, and where each
// role lands after login.
//
// MODULES / ACTIONS mirror GharKaMali_Backend src/services/rbac.service.js
// (branch `integrate`). Keep the two lists identical.
//
// The effective permission map comes from GET /admin/rbac/me, which the
// backend computes per user:
//   admin       → every module, every action
//   business    → every module, every action, EXCEPT `users`, which is
//                 view-only (accounts, roles and permissions stay Super Admin)
//   supervisor  → the fixed SUPERVISOR_MODULES set; records are scoped to
//                 their own team server-side
//   accounts / sales / hr / custom roles → the editable matrix (default-deny)
// `manage` is the legacy umbrella for every write action; the backend already
// expands it, so a role holding manage also lists create/edit/delete/approve.
// ─────────────────────────────────────────────────────────────────────────────
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { AdminAPI } from './api';

export const ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export', 'manage'] as const;
export type Action = typeof ACTIONS[number];
export const WRITE_ACTIONS: Action[] = ['create', 'edit', 'delete', 'approve'];

// Module catalog (same keys, same order as the backend).
export const MODULES = [
  { key: 'dashboard', label: 'Dashboard & Search' },
  { key: 'analytics', label: 'Analytics & Reports' },
  { key: 'leads', label: 'Leads' },
  { key: 'bookings', label: 'Bookings' },
  { key: 'dispatch', label: 'Dispatch, Status & Reassignment' },
  { key: 'operations', label: 'Field Ops (visits, assets, requests)' },
  { key: 'field_attendance', label: 'Gardener Attendance & Leaves' },
  { key: 'subscriptions', label: 'Subscriptions' },
  { key: 'customers', label: 'Customers & Plant History' },
  { key: 'staff', label: 'Gardeners & Supervisors' },
  { key: 'staff_sensitive', label: 'Gardener bank, ID & salary details' },
  { key: 'payroll', label: 'Payroll (policy, payouts, referrals, model switches)' },
  { key: 'payouts', label: 'Tips, Rewards & Withdrawals' },
  { key: 'payments', label: 'Payments & Transactions' },
  { key: 'invoices', label: 'Invoices' },
  { key: 'wallet', label: 'Wallet & Cashback' },
  { key: 'expenses', label: 'Expenses & Vendor Bills' },
  { key: 'shop', label: 'Shop' },
  { key: 'pricing', label: 'Pricing, Plans & Zones' },
  { key: 'marketing', label: 'Content & Marketing' },
  { key: 'support', label: 'Complaints & SLA' },
  { key: 'team_attendance', label: 'Staff Attendance' },
  { key: 'offer_letters', label: 'Offer Letters (HR)' },
  { key: 'settings', label: 'System Settings' },
  { key: 'users', label: 'Team, Roles & Permissions' },
  { key: 'audit', label: 'Audit Logs' },
] as const;
export type ModuleKey = typeof MODULES[number]['key'];
export const moduleLabel = (key?: string | null) => MODULES.find((m) => m.key === key)?.label || key || '';

// What a supervisor's role reaches (backend SUPERVISOR_MODULES). Informational:
// the live answer for a signed-in supervisor still comes from /admin/rbac/me.
export const SUPERVISOR_MODULES: Partial<Record<ModuleKey, Action[]>> = {
  dashboard: [...ACTIONS], bookings: ['view', 'export'], dispatch: [...ACTIONS], operations: [...ACTIONS],
  field_attendance: [...ACTIONS], staff: ['view', 'create', 'edit', 'export'], customers: ['view'],
  support: ['view', 'create', 'edit'], shop: ['view', 'edit'], subscriptions: [...ACTIONS], pricing: ['view'],
};

// Dashboard page → backend RBAC module (the module that owns the page's API
// prefix in rbac.service.js). Pages missing here are left to the backend.
export const PAGE_MODULE: Record<string, ModuleKey> = {
  '/dashboard': 'dashboard', '/analytics': 'analytics', '/leads': 'leads',
  '/sales-performance': 'leads',
  '/bookings': 'bookings', '/dispatch': 'dispatch', '/blocked-dates': 'pricing', '/field-ops': 'operations',
  // Visit-report module pages: /admin/visits, /admin/customer-requests and
  // /admin/assets belong to 'operations'.
  '/visits': 'operations', '/customer-requests': 'operations', '/assets': 'operations',
  '/ops-tasks': 'operations', '/gardener-safety': 'operations', '/gardener-onboarding': 'staff',
  '/create-invoice': 'invoices', '/manual-invoices': 'invoices',
  '/tips': 'payouts', '/rewards': 'payouts', '/withdrawals': 'payouts',
  '/wallet': 'wallet', '/payments': 'payments',
  '/expenses': 'expenses',
  // /admin/renewals and /admin/manual-plans belong to 'subscriptions'.
  '/subscriptions': 'subscriptions', '/renewals': 'subscriptions', '/monthly-plans': 'subscriptions',
  '/customers': 'customers', '/plant-history': 'customers',
  '/gardeners': 'staff', '/supervisors': 'staff', '/rating-appeals': 'staff',
  // Pay-sensitive pages moved out of 'staff' into 'payroll' (RBAC v2).
  '/gardener-policy': 'payroll', '/payouts': 'payroll', '/model-switches': 'payroll',
  '/plans': 'pricing', '/surge-pricing': 'pricing', '/monthly-matrix': 'pricing', '/geofencing': 'pricing', '/surcharges': 'pricing',
  '/addons': 'pricing', '/coupons': 'pricing', '/zone-pincodes': 'pricing', '/hsn-master': 'pricing',
  '/reviews': 'marketing', '/blogs': 'marketing', '/city-pages': 'marketing',
  '/faqs': 'marketing', '/taglines': 'marketing', '/banners': 'marketing', '/notifications': 'marketing',
  '/tags': 'marketing', '/contacts': 'marketing',
  '/complaints': 'support', '/sla': 'support',
  '/staff-attendance': 'team_attendance',
  '/offer-letters': 'offer_letters',
  '/shop-products': 'shop', '/shop-categories': 'shop', '/shop-orders': 'shop',
  '/settings': 'settings', '/team': 'users', '/audit': 'audit',
};

// Pages only the Super Admin sees, whatever the matrix says: the backend
// guards their mutations with a hard role check (superAdminOnly) or, for the
// pricing master pages, has not mapped their /admin prefix into any RBAC
// module yet (zone-pincodes, hsn-master → only role admin gets through).
export const SUPER_ADMIN_PAGES = ['/team', '/zone-pincodes', '/hsn-master'];

// Pages every signed-in staff member may open (self-service; the handlers
// enforce their own rules — e.g. approvals lists only what you may decide or
// raised yourself).
export const SELF_PAGES = ['/account', '/approvals'];

// Admin pages a supervisor may open. The backend filters each list to the
// supervisor's own team / zones (scope.service). They render inside the
// supervisor portal chrome (SupervisorLayout), not the admin sidebar.
export const SUPERVISOR_PAGES = [
  '/bookings', '/dispatch', '/visits', '/customer-requests', '/assets', '/field-ops',
  '/complaints', '/sla', '/monthly-plans', '/account',
];

export const basePath = (pathname: string) => '/' + ((pathname || '').split('/').filter(Boolean)[0] || '');

export const moduleForPath = (pathname: string): ModuleKey | null => PAGE_MODULE[basePath(pathname)] || null;

export const isSupervisorPage = (pathname: string) => SUPERVISOR_PAGES.includes(basePath(pathname));

// Where each role starts after login (custom roles → dashboard).
export const ROLE_LANDING: Record<string, string> = {
  admin: '/dashboard',
  business: '/dashboard',
  accounts: '/payments',
  sales: '/leads',
  hr: '/staff-attendance',
  supervisor: '/supervisor/dashboard',
};
export const landingFor = (role?: string | null) => ROLE_LANDING[role || ''] || '/dashboard';

// Roles that never use the panel.
export const NON_STAFF_ROLES = ['customer', 'gardener'];

export function usePerms() {
  const { data, isLoading } = useQuery({
    queryKey: ['rbac-me'],
    queryFn: AdminAPI.rbacMe,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const role: string | undefined = (data as any)?.role;
  const modules: Record<string, string[]> | null = (data as any)?.modules || null;
  const has = (module: string | null | undefined, action: Action) =>
    !!module && !!modules && (modules[module] || []).includes(action);
  return {
    loaded: !isLoading && !!modules,
    role,
    modules,
    isSuperAdmin: role === 'admin',
    // Page visibility. Unmapped page → leave to the backend; while loading,
    // don't flash "no access". An export-only grant (e.g. HR on leads = the
    // performance report only) must NOT open the module's pages.
    canView: (module: string | null) => {
      if (!module) return true;
      if (!modules) return true;
      return (modules[module] || []).includes('view');
    },
    // Buttons: hidden until permissions are known.
    can: (module: string | null | undefined, action: Action) => has(module, action),
    canCreate: (module: string | null | undefined) => has(module, 'create'),
    canEdit: (module: string | null | undefined) => has(module, 'edit'),
    canDelete: (module: string | null | undefined) => has(module, 'delete'),
    canApprove: (module: string | null | undefined) => has(module, 'approve'),
    canExport: (module: string | null | undefined) => has(module, 'export'),
    // Any write action on the module (create, edit, delete or approve). Use
    // the precise helpers above when the button maps to one action.
    canManage: (module: string | null | undefined) =>
      has(module, 'manage') || WRITE_ACTIONS.some((a) => has(module, a)),
  };
}

// Permissions for the page you are on, resolved from the URL (or an explicit
// module). `create`/`edit`/`del`/`approve`/`export` are ready for JSX:
//   const pp = usePagePerms();  …  {pp.create && <button>+ Add</button>}
export function usePagePerms(moduleOverride?: ModuleKey) {
  const pathname = usePathname();
  const p = usePerms();
  const mod = moduleOverride || moduleForPath(pathname || '');
  // Unmapped pages are Super Admin territory on the backend (no module = 403
  // for everyone else), so only admin gets write buttons there.
  const unmapped = !mod;
  const w = (a: Action) => (unmapped ? p.isSuperAdmin : p.can(mod as ModuleKey, a));
  return {
    ...p,
    module: mod,
    create: w('create'),
    edit: w('edit'),
    del: w('delete'),
    approve: w('approve'),
    export: w('export'),
    anyWrite: unmapped ? p.isSuperAdmin : p.canManage(mod as ModuleKey),
  };
}
