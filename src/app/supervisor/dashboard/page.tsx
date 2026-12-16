'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import SupervisorLayout from '@/components/SupervisorLayout';
import { SupervisorAPI } from '@/lib/api';

const Stat = ({ label, value }: { label: string; value: any }) => <div className="stat-cell"><span>{label}</span><strong>{value ?? '—'}</strong></div>;

function StatusBadge({ s }: { s: string }) {
  const m: Record<string, string> = { pending: 'badge-yellow', assigned: 'badge-blue', in_progress: 'badge-orange', completed: 'badge-green', cancelled: 'badge-gray', failed: 'badge-red' };
  return <span className={`badge ${m[s] || 'badge-gray'}`}>{s?.replace(/_/g, ' ')}</span>;
}

export default function SupervisorDashboardPage() {
  const { data, isLoading } = useQuery({ queryKey: ['sup-dashboard'], queryFn: SupervisorAPI.dashboard, refetchInterval: 60000 });
  const stats = (data as any)?.stats || {};
  const team = (data as any)?.team || [];
  const recent = (data as any)?.recentBookings || [];

  return (
    <SupervisorLayout>
      <div style={{ marginBottom: 24 }}>
        <h1 className="page-title">Supervisor Dashboard</h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginTop: 4 }}>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
      </div>

      <div className="card stat-strip">
        <Stat label="My Team"          value={stats.totalGardeners} />
        <Stat label="Active"            value={stats.activeGardeners} />
        <Stat label="Pending Approval"  value={stats.pendingGardeners} />
        <Stat label="Today's Bookings"  value={stats.todayBookings} />
        <Stat label="Completed Today" value={stats.completedToday} />
        <Stat label="In Progress"      value={stats.inProgress} />
        <Stat label="Pending Bookings" value={stats.pendingBookings} />
      </div>

      <div className="card" style={{ marginBottom: 24 }}>
        <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: '0.95rem', fontWeight: 600 }}>My Team</h2>
          <Link href="/supervisor/gardeners" style={{ fontSize: '0.78rem', color: '#4c39ab', fontWeight: 600 }}>Manage →</Link>
        </div>
        <div className="table-wrap">
          <table className="admin-table">
            <thead><tr><th>Gardener</th><th>Phone</th><th>City</th><th>Status</th><th>Available</th></tr></thead>
            <tbody>
              {isLoading ? <tr><td colSpan={5}><div className="skeleton skel-text" style={{ width: '100%' }}/></td></tr>
                : team.length === 0
                  ? <tr><td colSpan={5} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>No gardeners assigned yet. Add some from <Link href="/supervisor/add-gardener" style={{ color: '#4c39ab' }}>Add Gardener</Link>.</td></tr>
                  : team.map((g: any) => (
                    <tr key={g.id}>
                      <td style={{ fontWeight: 600 }}>{g.name}</td>
                      <td>+91 {g.phone}</td>
                      <td>{g.city || '—'}</td>
                      <td>{g.is_approved ? <span className="badge badge-green">Active</span> : g.is_active ? <span className="badge badge-yellow">Pending</span> : <span className="badge badge-gray">Inactive</span>}</td>
                      <td>{g.gardenerProfile?.is_available ? <span className="badge badge-green">Yes</span> : <span className="badge badge-gray">No</span>}</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: '0.95rem', fontWeight: 600 }}>Recent Bookings</h2>
          <Link href="/supervisor/bookings" style={{ fontSize: '0.78rem', color: '#4c39ab', fontWeight: 600 }}>View all →</Link>
        </div>
        <div className="table-wrap">
          <table className="admin-table">
            <thead><tr><th>Booking #</th><th>Customer</th><th>Gardener</th><th>Date</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>
              {recent.length === 0
                ? <tr><td colSpan={6} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>No bookings yet</td></tr>
                : recent.map((b: any) => (
                  <tr key={b.id}>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.78rem' }}>{b.booking_number}</td>
                    <td>{b.customer?.name || '—'}</td>
                    <td>{b.gardener?.name || '—'}</td>
                    <td>{b.scheduled_date}</td>
                    <td style={{ fontWeight: 600 }}>₹{b.total_amount}</td>
                    <td><StatusBadge s={b.status} /></td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </SupervisorLayout>
  );
}
