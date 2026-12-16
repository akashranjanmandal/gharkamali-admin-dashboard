'use client';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useRef, useEffect, useState } from 'react';
import { useAdmin } from '@/store/admin';
import { usePerms, moduleForPath, SUPER_ADMIN_PAGES, SELF_PAGES } from '@/lib/perms';

const icons: Record<string, JSX.Element> = {
  dashboard: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>,
  analytics: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>,
  bookings: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>,
  subscriptions: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="1 4 1 10 7 10"/><polyline points="23 20 23 14 17 14"/><path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15"/></svg>,
  complaints: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>,
  sla: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>,
  customers: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
  gardeners: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>,
  supervisors: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>,
  plans: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>,
  zones: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>,
  geofencing: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>,
  addons: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>,
  blogs: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>,
  rewards: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"/></svg>,
  id: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>,
  payments: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>,
  logout: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>,
  shop: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>,
  star: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>,
  wallet: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 10H18a2 2 0 0 0 0 4h4"/></svg>,
  settings: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
  bell: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>,
  coupon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z"/><line x1="13" y1="7" x2="13" y2="17" strokeDasharray="1 3"/></svg>,
  fieldops: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 13l2 2 4-4"/></svg>,
  camera: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>,
  tools: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>,
};

export const NAV = [
  { section: 'Overview', items: [
    { href: '/dashboard', icon: 'dashboard', label: 'Dashboard' },
    { href: '/analytics', icon: 'analytics', label: 'Analytics' },
    { href: '/approvals', icon: 'fieldops', label: 'Approvals' },
  ]},
  { section: 'Sales', items: [
    { href: '/leads', icon: 'customers', label: 'Leads' },
    { href: '/sales-performance', icon: 'analytics', label: 'Sales Performance' },
    { href: '/customers', icon: 'customers', label: 'Customers' },
    { href: '/coupons', icon: 'coupon', label: 'Coupons' },
  ]},
  { section: 'Bookings & Visits', items: [
    { href: '/bookings', icon: 'bookings', label: 'Bookings' },
    { href: '/dispatch', icon: 'sla', label: 'Dispatch' },
    { href: '/visits', icon: 'camera', label: 'Visit Monitor' },
    { href: '/customer-requests', icon: 'shop', label: 'Customer Requests' },
    { href: '/blocked-dates', icon: 'bookings', label: 'Blocked Dates' },
    { href: '/ops-tasks', icon: 'fieldops', label: 'Ops Tasks' },
    { href: '/field-ops', icon: 'fieldops', label: 'Field Ops' },
    { href: '/plant-history', icon: 'id', label: 'Plant IDs' },
  ]},
  { section: 'Subscriptions', items: [
    { href: '/subscriptions', icon: 'subscriptions', label: 'Subscriptions' },
    { href: '/renewals', icon: 'subscriptions', label: 'Plan Renewals' },
    { href: '/monthly-plans', icon: 'subscriptions', label: 'Monthly Plans' },
  ]},
  { section: 'Support', items: [
    { href: '/complaints', icon: 'id', label: 'Complaints' },
    { href: '/sla', icon: 'sla', label: 'SLA Monitor' },
    { href: '/reviews', icon: 'star', label: 'Reviews' },
  ]},
  { section: 'Gardeners & Team', items: [
    { href: '/gardeners', icon: 'gardeners', label: 'Gardeners' },
    { href: '/gardener-onboarding', icon: 'id', label: 'Gardener Onboarding' },
    { href: '/gardener-safety', icon: 'supervisors', label: 'Gardener SOS & Grievances' },
    { href: '/rating-appeals', icon: 'star', label: 'Rating Appeals' },
    { href: '/model-switches', icon: 'gardeners', label: 'Model Switches' },
    { href: '/assets', icon: 'tools', label: 'Tools & Assets' },
    { href: '/supervisors', icon: 'supervisors', label: 'Supervisors' },
    { href: '/staff-attendance', icon: 'sla', label: 'Staff Attendance' },
    { href: '/offer-letters', icon: 'id', label: 'Offer Letters' },
  ]},
  { section: 'Gardener Pay', items: [
    { href: '/payouts', icon: 'wallet', label: 'Gardener Payouts' },
    { href: '/gardener-policy', icon: 'plans', label: 'Gardener Policy' },
    { href: '/tips', icon: 'payments', label: 'Tip Management' },
    { href: '/rewards', icon: 'rewards', label: 'Rewards' },
    { href: '/withdrawals', icon: 'wallet', label: 'Legacy Withdrawals' },
  ]},
  { section: 'Shop', items: [
    { href: '/shop-orders', icon: 'payments', label: 'Shop Orders' },
    { href: '/shop-products', icon: 'shop', label: 'Products' },
    { href: '/shop-categories', icon: 'zones', label: 'Categories' },
  ]},
  { section: 'Finance', items: [
    { href: '/payments', icon: 'payments', label: 'Transactions' },
    { href: '/create-invoice', icon: 'payments', label: 'Create Invoice' },
    { href: '/manual-invoices', icon: 'payments', label: 'Invoice History' },
    { href: '/wallet', icon: 'wallet', label: 'Wallet & Cashback' },
    { href: '/expenses', icon: 'payments', label: 'Expenses & Bills' },
  ]},
  { section: 'Pricing & Zones', items: [
    { href: '/plans', icon: 'plans', label: 'Plans' },
    { href: '/monthly-matrix', icon: 'plans', label: 'Monthly Pricing' },
    { href: '/addons', icon: 'addons', label: 'Add-Ons' },
    { href: '/surcharges', icon: 'payments', label: 'Surcharges' },
    { href: '/geofencing', icon: 'geofencing', label: 'Geofencing' },
    { href: '/zone-pincodes', icon: 'zones', label: 'Zone Pincodes' },
    { href: '/hsn-master', icon: 'plans', label: 'HSN / SAC Master' },
  ]},
  { section: 'Marketing', items: [
    { href: '/banners', icon: 'shop', label: 'Banners' },
    { href: '/notifications', icon: 'bell', label: 'Broadcasts' },
    { href: '/taglines', icon: 'shop', label: 'Taglines' },
    { href: '/blogs', icon: 'blogs', label: 'Blogs' },
    { href: '/city-pages', icon: 'zones', label: 'City SEO' },
    { href: '/faqs', icon: 'bookings', label: 'FAQs' },
  ]},
  { section: 'System', items: [
    { href: '/team', icon: 'supervisors', label: 'Team & Roles' },
    { href: '/audit', icon: 'sla', label: 'Audit Logs' },
    { href: '/settings', icon: 'settings', label: 'Settings' },
  ]},
];

// The menu as this role sees it. The backend enforces the same map on every
// API call; this is just UI.
export function useNav() {
  const { canView, canExport, role } = usePerms();
  return NAV.map(group => ({
    ...group,
    // Role-gated pages: Team & Roles and the pricing master pages are
    // Super Admin only (SUPER_ADMIN_PAGES); Approvals is self-service
    // (it lists what you may decide or raised yourself);
    // Sales Performance is Super Admin + Business Manager + any role
    // granted export on leads, e.g. HR (sales people have the leads
    // module but must not see each other's numbers).
    items: group.items.filter(item => {
      if (SUPER_ADMIN_PAGES.includes(item.href)) return role === 'admin';
      if (SELF_PAGES.includes(item.href)) return true;
      if (item.href === '/sales-performance') return role === 'admin' || role === 'business' || (role !== 'sales' && canExport('leads'));
      return canView(moduleForPath(item.href));
    }),
  })).filter(group => group.items.length > 0);
}

const SCROLL_KEY = 'gkm_sidebar_scroll';
const GROUPS_KEY = 'gkm_sidebar_groups';   // sections the user opened / closed by hand

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export default function Sidebar({ open, onClose }: { open?: boolean; onClose?: () => void }) {
  const pathname = usePathname();
  const { user, logout } = useAdmin();
  const groups = useNav();
  const navRef = useRef<HTMLElement>(null);
  // Overview and the section you are in start open; a click on a section header wins.
  const [toggled, setToggled] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(sessionStorage.getItem(GROUPS_KEY) || '{}'); } catch { return {}; }
  });
  const toggle = (section: string, open: boolean) => setToggled(t => {
    const next = { ...t, [section]: open };
    sessionStorage.setItem(GROUPS_KEY, JSON.stringify(next));
    return next;
  });

  // Restore scroll on mount (AdminLayout is per-page so it remounts on nav).
  // Using sessionStorage survives remount; useRef does not.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const saved = sessionStorage.getItem(SCROLL_KEY);
    if (saved) nav.scrollTop = parseInt(saved, 10) || 0;
    nav.querySelector('.sidebar-link.active')?.scrollIntoView({ block: 'nearest' });
    const save = () => sessionStorage.setItem(SCROLL_KEY, String(nav.scrollTop));
    nav.addEventListener('scroll', save, { passive: true });
    return () => nav.removeEventListener('scroll', save);
  }, [pathname]);

  return (
    <aside className={`admin-sidebar${open ? ' open' : ''}`}>
      {/* Logo */}
      <div className="sidebar-logo">
        <div className="sidebar-logo-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#edcf87" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/>
            <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>
          </svg>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="sidebar-logo-text">GKM Admin</div>
          <div style={{ fontSize: '0.62rem', color: 'var(--text-faint)', fontWeight: 500 }}>GharKaMali</div>
        </div>
        {onClose && (
          <button onClick={onClose} className="sidebar-close-btn" aria-label="Close menu" style={{ marginLeft: 'auto' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        )}
      </div>

      {/* Nav — only the sections this role's permissions allow (RBAC). The
          backend enforces the same map on every API call; this is just UI. */}
      <nav ref={navRef} className="sidebar-nav" aria-label="Main">
        {groups.map(group => {
          const open = toggled[group.section] ?? (group.section === 'Overview' || group.items.some(i => isActive(pathname, i.href)));
          return (
          <div key={group.section}>
            <button type="button" className="sidebar-section" aria-expanded={open} onClick={() => toggle(group.section, !open)}>
              {group.section}
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
            {open && group.items.map(item => {
              const active = isActive(pathname, item.href);
              return (
                <Link key={item.href} href={item.href} className={`sidebar-link ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} onClick={onClose}>
                  <span className="sidebar-icon">{icons[item.icon]}</span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
          );
        })}
      </nav>

      {/* User */}
      <div className="sidebar-user">
        <Link href="/account" onClick={onClose} title="My account and security" aria-current={pathname === '/account' ? 'page' : undefined}>
          <span className="sidebar-avatar">{(user?.name ?? 'A').charAt(0).toUpperCase()}</span>
          <span style={{ minWidth: 0 }}>
            <strong>{user?.name ?? 'Admin'}</strong>
            <small>{user?.role ?? 'admin'}</small>
          </span>
        </Link>
        <button type="button" onClick={logout} aria-label="Sign out" title="Sign out">{icons.logout}</button>
      </div>
      <div className="sidebar-credit">Developed by Gobt</div>
    </aside>
  );
}
