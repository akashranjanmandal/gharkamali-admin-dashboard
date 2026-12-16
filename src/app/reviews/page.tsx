'use client';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { fetchAllPages } from '@/lib/utils';
import ExportButton from '@/components/ExportButton';
import PeriodFilter, { Period } from '@/components/PeriodFilter';
import { Th, useTableControls, type Col } from '@/components/TableHeader';
import toast from 'react-hot-toast';
import { usePagePerms } from '@/lib/perms';
import {
  IconStar, 
  IconFilter, 
  IconChevronLeft, 
  IconChevronRight, 
  IconCheck, 
  IconX, 
  IconUser, 
  IconCalendar, 
  IconGardenCart,
  IconMessageCircle,
  IconClock
} from '@tabler/icons-react';

type Review = {
  id: number;
  rating: number;
  comment: string;
  status: 'pending' | 'approved' | 'rejected';
  admin_notes?: string;
  created_at: string;
  customer?: { id: number; name: string; phone: string; city: string };
  gardener?: { id: number; name: string };
  booking?: { id: number; booking_number: string };
};

// Column definitions for header sort/filter (accessors match the cell renders).
const COLS: Col[] = [
  { key: 'customer', label: 'Customer / Date', get: (r) => `${r.customer?.name || 'Guest User'} ${new Date(r.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` },
  { key: 'comment', label: 'Feedback', get: (r) => r.comment || 'No comment provided' },
  { key: 'rating', label: 'Rating', type: 'number' },
  { key: 'entity', label: 'Entity / Subject', get: (r) => `${r.booking ? `#${r.booking.booking_number}` : ''} ${r.gardener?.name || ''}`.trim() },
  { key: 'status', label: 'Status' },
];

export default function ReviewsPage() {
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [period, setPeriod] = useState<Period>(null);
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();
  const ctl = useTableControls(COLS);
  const pp = usePagePerms('marketing');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-reviews', statusFilter, page, period],
    queryFn: () => AdminAPI.reviews({
      status: statusFilter || undefined,
      from_date: period?.from,
      to_date: period?.to,
      page,
      limit: 20
    })
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status, admin_notes }: { id: number, status: string, admin_notes?: string }) => 
      AdminAPI.updateReview(id, { status, admin_notes }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-reviews'] });
      toast.success('Review updated successfully');
    },
    onError: () => {
      toast.error('Failed to update review');
    }
  });

  const reviews: Review[] = data?.reviews || (Array.isArray(data) ? data : []);
  const total = data?.total || (Array.isArray(data) ? data.length : 0);
  const totalPages = Math.ceil(total / 20);

  // Column-header sort + per-column filter (client-side on loaded rows).
  const rows = ctl.process(reviews);

  // Export fetches EVERY review (all pages), not just the visible 20.
  const fetchAllReviews = () => fetchAllPages(
    (page, limit) => AdminAPI.reviews({ page, limit }),
    (res: any) => res?.reviews || (Array.isArray(res) ? res : []),
  );
  const mapExportRow = (r: any) => ({
    ID: r.id,
    Customer: r.customer?.name,
    CustomerPhone: r.customer?.phone,
    Gardener: r.gardener?.name,
    Booking: r.booking?.booking_number,
    Rating: r.rating,
    Comment: r.comment,
    Status: r.status,
    Date: r.created_at,
  });

  const renderStars = (rating: number) => {
    return (
      <div style={{ display: 'flex', gap: 2 }}>
        {Array(5).fill(0).map((_, i) => (
          <IconStar 
            key={i} 
            size={16} 
            fill={i < rating ? 'var(--gold)' : 'none'} 
            stroke={i < rating ? 'var(--gold)' : 'var(--text-muted)'} 
          />
        ))}
      </div>
    );
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'approved': return <span className="badge badge-green">Approved</span>;
      case 'pending': return <span className="badge badge-yellow">Pending</span>;
      case 'rejected': return <span className="badge badge-red">Rejected</span>;
      default: return <span className="badge badge-gray">{status}</span>;
    }
  };

  return (
    <AdminLayout>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <div>
          <h1 className="page-title">Reviews & Feedback</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginTop: 4 }}>
            {total} customer reviews across all services
          </p>
        </div>
        
        <div style={{ display: 'flex', gap: 12 }}>
          <PeriodFilter onChange={p => { setPeriod(p); setPage(1); }} />
          <div style={{ position: 'relative' }}>
            <IconFilter size={18} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="input"
              style={{ paddingLeft: 38, minWidth: 160 }}
            >
              <option value="">All Statuses</option>
              <option value="pending">🟡 Pending</option>
              <option value="approved">🟢 Approved</option>
              <option value="rejected">🔴 Rejected</option>
            </select>
          </div>
          <ExportButton filename="Reviews" fetchAll={fetchAllReviews} mapRow={mapExportRow} module="marketing" />
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                {COLS.map(c => <Th key={c.key} col={c} ctl={ctl} />)}
                <th>Show on Site</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                Array(6).fill(0).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={6}><div className="skeleton skel-text" style={{ width: '100%' }} /></td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
                    No reviews found matching your criteria.
                  </td>
                </tr>
              ) : (
                rows.map((r: Review) => (
                  <tr key={r.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{r.customer?.name || 'Guest User'}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <IconCalendar size={12} />
                        {new Date(r.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </div>
                    </td>
                    <td style={{ maxWidth: 300 }}>
                      <div style={{ fontStyle: r.comment ? 'italic' : 'normal', color: r.comment ? 'var(--text)' : 'var(--text-muted)', fontSize: '0.85rem' }}>
                        {r.comment ? `"${r.comment}"` : 'No comment provided'}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {renderStars(r.rating)}
                        <span style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)' }}>{r.rating}/5</span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {r.booking && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.8rem' }}>
                            <IconGardenCart size={14} style={{ color: 'var(--forest)' }} />
                            <span>#{r.booking.booking_number}</span>
                          </div>
                        )}
                        {r.gardener && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.8rem' }}>
                            <IconUser size={14} style={{ color: 'var(--text-muted)' }} />
                            <span>{r.gardener.name}</span>
                          </div>
                        )}
                      </div>
                    </td>
                    <td>{getStatusBadge(r.status)}</td>
                    <td style={{ textAlign: 'center' }}>
                      <input 
                        type="checkbox" 
                        checked={(r as any).is_website_visible === 1 || (r as any).is_website_visible === true}
                        onChange={(e) => updateMutation.mutate({ id: r.id, status: r.status, is_website_visible: e.target.checked ? 1 : 0 } as any)}
                        disabled={!pp.edit}
                        style={{ width: 18, height: 18, cursor: 'pointer' }}
                      />
                    </td>
                    <td>
                      {r.status === 'pending' ? (pp.edit &&
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button 
                            className="btn btn-xs btn-primary" 
                            title="Approve"
                            onClick={() => updateMutation.mutate({ id: r.id, status: 'approved' })}
                          >
                            <IconCheck size={14} /> Approve
                          </button>
                          <button 
                            className="btn btn-xs btn-danger" 
                            title="Reject"
                            onClick={() => updateMutation.mutate({ id: r.id, status: 'rejected' })}
                          >
                            <IconX size={14} /> Reject
                          </button>
                        </div>
                      ) : (
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: 4 }}>
                          <IconCheck size={14} /> Handled
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="pagination">
            <button 
              disabled={page === 1} 
              onClick={() => setPage(p => p - 1)} 
              className="page-btn"
            >
              <IconChevronLeft size={16} />
            </button>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 8px' }}>
              Page {page} of {totalPages}
            </span>
            <button 
              disabled={page === totalPages} 
              onClick={() => setPage(p => p + 1)} 
              className="page-btn"
            >
              <IconChevronRight size={16} />
            </button>
          </div>
        )}
      </div>

      {/* Summary Stats Overlay (Optional - matching premium look) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 20, marginTop: 24 }}>
        <div className="stat-card" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ width: 48, height: 48, borderRadius: 12, background: 'var(--forest-light)', color: 'var(--forest)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <IconStar size={24} />
          </div>
          <div>
            <div className="stat-label">Avg. Rating</div>
            <div className="stat-value" style={{ fontSize: '1.4rem' }}>4.8</div>
          </div>
        </div>
        <div className="stat-card" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ width: 48, height: 48, borderRadius: 12, background: 'rgba(237, 207, 135, 0.1)', color: 'var(--gold-dark)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <IconMessageCircle size={24} />
          </div>
          <div>
            <div className="stat-label">Comments</div>
            <div className="stat-value" style={{ fontSize: '1.4rem' }}>{total}</div>
          </div>
        </div>
        <div className="stat-card" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ width: 48, height: 48, borderRadius: 12, background: 'rgba(37, 99, 235, 0.05)', color: 'var(--info)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <IconClock size={24} />
          </div>
          <div>
            <div className="stat-label">Pending Action</div>
            <div className="stat-value" style={{ fontSize: '1.4rem' }}>
              {reviews.filter(r => r.status === 'pending').length}
            </div>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
