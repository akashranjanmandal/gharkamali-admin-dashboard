'use client';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { fetchAllPages } from '@/lib/utils';
import ExportButton from '@/components/ExportButton';
import PeriodFilter, { Period } from '@/components/PeriodFilter';
import { Th, useTableControls, type Col } from '@/components/TableHeader';
import { usePagePerms } from '@/lib/perms';

// Column definitions for header sort/filter (accessors match the cell renders).
const COLS: Col[] = [
  { key: 'gardener', label: 'Gardener', get: (r) => r.gardener?.name || `ID: ${r.gardener_id}` },
  { key: 'type', label: 'Type' },
  { key: 'amount', label: 'Amount', type: 'number' },
  { key: 'reason', label: 'Reason' },
  { key: 'booking', label: 'Booking', get: (r) => r.booking?.booking_number || '—' },
  { key: 'created_at', label: 'Date', type: 'date' },
];

export default function RewardsPage() {
  const qc = useQueryClient();
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ gardener_id: '', type: 'reward', amount: '', reason: '', booking_id: '' });
  const [period, setPeriod] = useState<Period>(null);
  const ctl = useTableControls(COLS);
  const pp = usePagePerms('payouts');
  const { data } = useQuery({ queryKey: ['admin-rewards', period], queryFn: () => AdminAPI.rewards({ from_date: period?.from, to_date: period?.to }) });
  const rewards: any[] = (data as any)?.items ?? Array.isArray((data as any)?.items) ? (data as any).items : Array.isArray(data as any) ? (data as any) : [];

  // Column-header sort + per-column filter (client-side on loaded rows).
  const rows = ctl.process(rewards);

  const saveMut = useMutation({
    mutationFn: () => AdminAPI.createReward({ gardener_id: parseInt(form.gardener_id), type: form.type, amount: parseFloat(form.amount), reason: form.reason, ...(form.booking_id?{booking_id:parseInt(form.booking_id)}:{}) }),
    onSuccess: () => { toast.success('Reward created!'); setModal(false); qc.invalidateQueries({ queryKey: ['admin-rewards'] }); },
    onError: (e: any) => toast.error(e.message),
  });

  // Export fetches EVERY reward (all pages), not just the visible list.
  const fetchAllRewards = () => fetchAllPages(
    (page, limit) => AdminAPI.rewards({ page, limit }),
    (res: any) => res?.items || (Array.isArray(res) ? res : []),
  );
  const mapExportRow = (r: any) => ({
    ID: r.id,
    Gardener: r.gardener?.name || r.gardener_id,
    Type: r.type,
    Amount: r.amount,
    Reason: r.reason,
    Booking: r.booking?.booking_number,
    Status: r.status,
    Date: r.created_at,
  });

  return (
    <AdminLayout>
      <div style={{marginBottom:24,display:'flex',justifyContent:'space-between',alignItems:'center'}}><div><h1 className="page-title">Rewards & Penalties</h1></div><div style={{display:'flex',gap:12,alignItems:'center'}}><PeriodFilter onChange={p=>setPeriod(p)} /><ExportButton filename="Rewards" fetchAll={fetchAllRewards} mapRow={mapExportRow} module="payouts" />{pp.create && <button onClick={()=>setModal(true)} className="btn btn-primary">+ Create Reward</button>}</div></div>
      <div className="card">
        <div className="table-wrap">
          <table className="admin-table">
            <thead><tr>{COLS.map(c => <Th key={c.key} col={c} ctl={ctl} />)}</tr></thead>
            <tbody>
              {rows.length===0?<tr><td colSpan={6} style={{textAlign:'center',color:'var(--text-muted)',padding:'32px'}}>No rewards yet</td></tr>:
                rows.map((r:any)=>(
                  <tr key={r.id}>
                    <td style={{fontWeight:600,fontSize:'0.875rem'}}>{r.gardener?.name||`ID: ${r.gardener_id}`}</td>
                    <td><span className={`badge ${r.type==='reward'?'badge-green':'badge-red'}`}>{r.type}</span></td>
                    <td style={{fontWeight: 600,color:r.type==='reward'?'var(--success)':'var(--error)'}}>{r.type==='reward'?'+':'-'}₹{r.amount}</td>
                    <td style={{fontSize:'0.82rem',color:'var(--text-muted)',maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.reason}</td>
                    <td style={{fontFamily:'monospace',fontSize:'0.78rem'}}>{r.booking?.booking_number||'—'}</td>
                    <td style={{fontSize:'0.78rem',color:'var(--text-muted)'}}>{r.created_at&&new Date(r.created_at).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
      {modal&&(
        <div className="modal-overlay" onClick={()=>setModal(false)}>
          <div className="modal-box" onClick={e=>e.stopPropagation()}>
            <div className="modal-header"><h3>Create Reward / Penalty</h3><button onClick={()=>setModal(false)} className="modal-close">×</button></div>
            <div className="modal-body">
              <div className="form-group"><label>Gardener ID *</label><input type="number" className="input" value={form.gardener_id} onChange={e=>setForm((p: any)=>({...p,gardener_id:e.target.value}))} placeholder="Enter gardener user ID" /></div>
              <div className="form-row">
                <div className="form-group"><label>Type</label><select className="input" value={form.type} onChange={e=>setForm((p: any)=>({...p,type:e.target.value}))} style={{appearance:'none'}}><option value="reward">Reward</option><option value="penalty">Penalty</option></select></div>
                <div className="form-group"><label>Amount (₹) *</label><input type="number" className="input" value={form.amount} onChange={e=>setForm((p: any)=>({...p,amount:e.target.value}))} /></div>
              </div>
              <div className="form-group"><label>Reason *</label><input className="input" value={form.reason} onChange={e=>setForm((p: any)=>({...p,reason:e.target.value}))} placeholder="e.g. Excellent service quality" /></div>
              <div className="form-group"><label>Booking ID (optional)</label><input type="number" className="input" value={form.booking_id} onChange={e=>setForm((p: any)=>({...p,booking_id:e.target.value}))} /></div>
            </div>
            <div className="modal-footer"><button onClick={()=>setModal(false)} className="btn btn-ghost">Cancel</button><button onClick={()=>saveMut.mutate()} disabled={saveMut.isPending||!form.gardener_id||!form.amount||!form.reason} className="btn btn-primary">{saveMut.isPending?'Creating…':'Create'}</button></div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
