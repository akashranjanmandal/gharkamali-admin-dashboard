'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { fetchAllPages } from '@/lib/utils';
import ExportButton from '@/components/ExportButton';
import PeriodFilter, { Period } from '@/components/PeriodFilter';
import { Th, useTableControls, type Col } from '@/components/TableHeader';

// Column definitions for header sort/filter (accessors match the cell renders).
const COLS: Col[] = [
  { key: 'name', label: 'Name' },
  { key: 'phone', label: 'Phone' },
  { key: 'email', label: 'Email', get: (c) => c.email || '—' },
  { key: 'message', label: 'Message' },
  { key: 'created_at', label: 'Date', type: 'date' },
];

export default function ContactsPage() {
  const [page, setPage] = useState(1);
  const [period, setPeriod] = useState<Period>(null);
  const ctl = useTableControls(COLS);
  const { data: contactsData, isLoading } = useQuery({
    queryKey: ['admin-contacts', page, period],
    queryFn: () => AdminAPI.contacts({ page, limit: 20, from_date: period?.from, to_date: period?.to })
  });
  const contacts: any[] = contactsData?.data || [];
  const pagination = contactsData?.pagination || {};

  // Column-header sort + per-column filter (client-side on loaded rows).
  const rows = ctl.process(contacts);

  // Export fetches EVERY contact message (all pages), not just the visible 20.
  const fetchAllContacts = () => fetchAllPages(
    (page, limit) => AdminAPI.contacts({ page, limit }),
    (res: any) => res?.data || (Array.isArray(res) ? res : []),
  );
  const mapExportRow = (c: any) => ({
    ID: c.id,
    Name: c.name,
    Phone: c.phone,
    Email: c.email,
    Message: c.message,
    Read: c.is_read ? 'Yes' : 'No',
    Date: c.created_at,
  });

  return (
    <AdminLayout>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:24}}>
        <div>
          <h1 className="page-title">Contact Messages</h1>
          <p style={{color:'var(--text-muted)',fontSize:'0.875rem',marginTop:4}}>{pagination.total || 0} messages</p>
        </div>
        <div style={{display:'flex',gap:12,alignItems:'center'}}>
          <PeriodFilter onChange={p => { setPeriod(p); setPage(1); }} />
          <ExportButton filename="ContactMessages" fetchAll={fetchAllContacts} mapRow={mapExportRow} />
        </div>
      </div>
      <div className="card">
        <div className="table-wrap">
          <table className="admin-table">
            <thead><tr>{COLS.map(c => <Th key={c.key} col={c} ctl={ctl} />)}</tr></thead>
            <tbody>
              {isLoading?Array(4).fill(null).map((_,i)=><tr key={i}><td colSpan={5}><div className="skeleton skel-text" style={{ width: '100%' }}/></td></tr>):
                rows.length===0?<tr><td colSpan={5} style={{textAlign:'center',color:'var(--text-muted)',padding:'32px'}}>No messages yet</td></tr>:
                rows.map((c:any)=>(
                  <tr key={c.id}>
                    <td><div style={{fontWeight: 600,fontSize:'0.875rem'}}>{c.name}</div></td>
                    <td>{c.phone}</td>
                    <td>{c.email||'—'}</td>
                    <td style={{maxWidth:300,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{c.message}</td>
                    <td style={{fontSize:'0.82rem',color:'var(--text-muted)'}}>{new Date(c.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {pagination.pages > 1 && (
          <div style={{display:'flex',justifyContent:'center',gap:'0.5rem',marginTop:'1rem'}}>
            <button onClick={()=>setPage(p=>Math.max(1,p-1))} disabled={page===1} className="btn btn-sm btn-outline">Prev</button>
            <span>Page {page} of {pagination.pages}</span>
            <button onClick={()=>setPage(p=>Math.min(pagination.pages,p+1))} disabled={page===pagination.pages} className="btn btn-sm btn-outline">Next</button>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}