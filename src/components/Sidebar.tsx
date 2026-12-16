'use client';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useRef, useEffect } from 'react';
import { useAdmin } from '@/store/admin';
import { usePerms, moduleForPath, SUPER_ADMIN_PAGES, SELF_PAGES } from '@/lib/perms';

// Premium SVG Icons - no emojis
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

const NAV = [
  { section: 'Overview', items: [
    { href: '/dashboard', icon: 'dashboard', label: 'Dashboard' },
    { href: '/analytics', icon: 'analytics', label: 'Analytics' },
    { href: '/leads', icon: 'customers', label: 'Leads' },
    { href: '/sales-performance', icon: 'analytics', label: 'Sales Performance' },
  ]},
  { section: 'Operations', items: [
    { href: '/bookings', icon: 'bookings', label: 'Bookings' },
    { href: '/dispatch', icon: 'sla', label: 'Dispatch' },
    { href: '/visits', icon: 'camera', label: 'Visit Monitor' },
    { href: '/customer-requests', icon: 'shop', label: 'Customer Requests' },
    { href: '/blocked-dates', icon: 'bookings', label: 'Blocked Dates' },
    { href: '/field-ops', icon: 'fieldops', label: 'Field Ops' },
    { href: '/assets', icon: 'tools', label: 'Tools & Assets' },
    { href: '/ops-tasks', icon: 'fieldops', label: 'Ops Tasks' },
    { href: '/gardener-safety', icon: 'supervisors', label: 'Gardener SOS & Grievances' },
    { href: '/create-invoice', icon: 'payments', label: 'Create Invoice' },
    { href: '/manual-invoices', icon: 'payments', label: 'Invoice History' },
    { href: '/tips', icon: 'payments', label: 'Tip Management' },
    { href: '/wallet', icon: 'wallet', label: 'Wallet & Cashback' },
    { href: '/subscriptions', icon: 'subscriptions', label: 'Subscriptions' },
    { href: '/renewals', icon: 'subscriptions', label: 'Plan Renewals' },
    { href: '/monthly-plans', icon: 'subscriptions', label: 'Monthly Plans' },
    { href: '/reviews', icon: 'star', label: 'Reviews' },
    { href: '/blogs', icon: 'blogs', label: 'Blogs' },
    { href: '/city-pages', icon: 'zones', label: 'City SEO' },
    { href: '/plant-history', icon: 'id', label: 'Plant IDs' },
    { href: '/payments', icon: 'payments', label: 'Transactions' },
    { href: '/complaints', icon: 'id', label: 'Complaints' },
    { href: '/sla', icon: 'sla', label: 'SLA Monitor' },
  ]},
  { section: 'People', items: [
    { href: '/customers', icon: 'customers', label: 'Customers' },
    { href: '/gardeners', icon: 'gardeners', label: 'Gardeners' },
    { href: '/gardener-onboarding', icon: 'id', label: 'Gardener Onboarding' },
    { href: '/gardener-policy', icon: 'plans', label: 'Gardener Policy' },
    { href: '/payouts', icon: 'wallet', label: 'Gardener Payouts' },
    { href: '/rating-appeals', icon: 'star', label: 'Rating Appeals' },
    { href: '/model-switches', icon: 'gardeners', label: 'Model Switches' },
    { href: '/supervisors', icon: 'supervisors', label: 'Supervisors' },
    { href: '/staff-attendance', icon: 'sla', label: 'Staff Attendance' },
    { href: '/offer-letters', icon: 'id', label: 'Offer Letters' },
  ]},
  { section: 'Catalog', items: [
    { href: '/plans', icon: 'plans', label: 'Plans' },
    { href: '/monthly-matrix', icon: 'plans', label: 'Monthly Pricing' },
    { href: '/geofencing', icon: 'geofencing', label: 'Geofencing' },
    { href: '/surcharges', icon: 'payments', label: 'Surcharges' },
    { href: '/addons', icon: 'addons', label: 'Add-Ons' },
    { href: '/zone-pincodes', icon: 'zones', label: 'Zone Pincodes' },
    { href: '/hsn-master', icon: 'plans', label: 'HSN / SAC Master' },
    { href: '/blogs', icon: 'blogs', label: 'Blogs' },
    { href: '/faqs', icon: 'bookings', label: 'FAQs' },
    { href: '/taglines', icon: 'shop', label: 'Taglines' },
    { href: '/banners', icon: 'shop', label: 'App Banners' },
  ]},

  { section: 'Finance', items: [
    { href: '/rewards', icon: 'rewards', label: 'Rewards' },
    { href: '/withdrawals', icon: 'wallet', label: 'Legacy Withdrawals' },
    { href: '/expenses', icon: 'payments', label: 'Expenses & Bills' },
    { href: '/approvals', icon: 'fieldops', label: 'Approvals' },
  ]},
  { section: 'Marketplace', items: [
    { href: '/shop-products', icon: 'shop', label: 'Products' },
    { href: '/shop-categories', icon: 'zones', label: 'Categories' },
    { href: '/shop-orders', icon: 'payments', label: 'Shop Orders' },
    { href: '/coupons', icon: 'coupon', label: 'Coupons' },
  ]},
  { section: 'System', items: [
    { href: '/notifications', icon: 'bell', label: 'Broadcasts' },
    { href: '/team', icon: 'supervisors', label: 'Team & Roles' },
    { href: '/audit', icon: 'sla', label: 'Audit Logs' },
    { href: '/settings', icon: 'settings', label: 'Settings' },
  ]},
];

const SCROLL_KEY = 'gkm_sidebar_scroll';

export default function Sidebar({ open, onClose }: { open?: boolean; onClose?: () => void }) {
  const pathname = usePathname();
  const { user, logout } = useAdmin();
  const { canView, canExport, role } = usePerms();
  const navRef = useRef<HTMLElement>(null);

  // Restore scroll on mount (AdminLayout is per-page so it remounts on nav).
  // Using sessionStorage survives remount; useRef does not.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const saved = sessionStorage.getItem(SCROLL_KEY);
    if (saved) nav.scrollTop = parseInt(saved, 10) || 0;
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
          <div style={{ fontSize: '0.62rem', color: 'var(--text-faint)', fontWeight: 500, letterSpacing: '0.04em' }}>GharKaMali</div>
        </div>
        {onClose && (
          <button onClick={onClose} className="sidebar-close-btn" aria-label="Close menu" style={{ marginLeft: 'auto' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        )}
      </div>

      {/* Nav — only the sections this role's permissions allow (RBAC). The
          backend enforces the same map on every API call; this is just UI. */}
      <nav ref={navRef} className="sidebar-nav">
        {NAV.map(group => ({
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
        })).filter(group => group.items.length > 0).map(group => (
          <div key={group.section}>
            <div className="sidebar-section">{group.section}</div>
            {group.items.map(item => {
              const active = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));
              return (
                <Link key={item.href} href={item.href} className={`sidebar-link ${active ? 'active' : ''}`} onClick={onClose}>
                  <span className="sidebar-icon">{icons[item.icon]}</span>
                  <span>{item.label}</span>
                  {active && <span style={{ marginLeft: 'auto', width: 6, height: 6, borderRadius: '50%', background: 'var(--gold)', flexShrink: 0 }} />}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* User */}
      <div style={{ padding: '14px 16px', borderTop: '1px solid var(--border)', marginTop: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'linear-gradient(135deg, var(--forest), var(--forest-hover))', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, fontSize: '0.9rem', flexShrink: 0, border: '2px solid var(--border)' }}>{user?.name?.[0]?.toUpperCase() ?? 'A'}</div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: '0.82rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text)' }}>{user?.name ?? 'Admin'}</div>
            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'capitalize' }}>{user?.role ?? 'admin'}</div>
          </div>
        </div>
        <Link href="/account" onClick={onClose} className={`sidebar-link ${pathname === '/account' ? 'active' : ''}`} style={{ marginBottom: 8 }}>
          <span className="sidebar-icon">{icons.settings}</span>
          <span>My account &amp; security</span>
        </Link>
        <button onClick={logout}
          style={{ width: '100%', padding: '8px 12px', borderRadius: 10, background: 'rgba(220,38,38,0.06)', color: 'var(--error)', border: '1px solid rgba(220,38,38,0.12)', fontFamily: 'var(--font)', fontWeight: 600, fontSize: '0.78rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, transition: 'all 0.2s' }}
          onMouseEnter={e => { (e.currentTarget as any).style.background = 'rgba(220,38,38,0.12)'; }}
          onMouseLeave={e => { (e.currentTarget as any).style.background = 'rgba(220,38,38,0.06)'; }}>
          {icons.logout}
          Sign Out
        </button>
        <div style={{ textAlign: 'center', marginTop: 12, fontSize: '0.62rem', color: 'var(--text-faint)' }}>Developed by <strong style={{ color: 'var(--text-muted)' }}>Gobt</strong></div>
      </div>
    </aside>
  );
}
