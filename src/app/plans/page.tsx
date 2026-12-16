'use client';
// Service plans. Since 15 Dec 2026 fixed monthly/annual plans are retired:
// monthly prices live in the monthly price matrix (/monthly-matrix) and the one
// "Monthly Plant Care" card is generated from it. The backend rejects creating,
// editing or reactivating any plan_type 'subscription' plan, so only one-time
// (ondemand) plans are editable here; subscription plans are read-only.
import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { usePagePerms } from '@/lib/perms';

const MATRIX_SLUG = 'monthly-care-matrix';
const NEW_ONE_TIME = {
  name: '', tagline: '', price_subtitle: 'One-time', plan_summary: 'Pay per visit', button_text: 'Book Now',
  features: [], plan_type: 'ondemand', price: '', visits_per_month: '1', max_plants: '5', duration_days: '1',
  is_best_value: 0, is_featured: 0,
};

export default function AdminPlansPage() {
  const qc = useQueryClient();
  const pp = usePagePerms('pricing');
  const [modal, setModal] = useState<any>(null);
  const [form, setForm] = useState<any>({});
  const [showRetired, setShowRetired] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['admin-plans'], queryFn: AdminAPI.plans });
  const items: any[] = Array.isArray(data as any) ? (data as any) : [];

  const isSub = (p: any) => p.plan_type === 'subscription';
  const matrixCard = items.find((p) => p.slug === MATRIX_SLUG);
  const oneTime = items.filter((p) => !isSub(p));
  // Fixed subscription plans still active (should not exist after the
  // retirement migration) — read-only, but can still be retired via delete.
  const legacyActive = items.filter((p) => isSub(p) && p.slug !== MATRIX_SLUG && p.is_active);
  const retired = items.filter((p) => isSub(p) && p.slug !== MATRIX_SLUG && !p.is_active);

  // plan_type is always forced to 'ondemand' — subscription saves are refused.
  const saveMut = useMutation({ mutationFn: () => { const body = { ...form, plan_type: 'ondemand' }; return modal.id ? AdminAPI.updatePlan(modal.id, body) : AdminAPI.createPlan(body); }, onSuccess: () => { toast.success('Saved!'); setModal(null); qc.invalidateQueries({ queryKey: ['admin-plans'] }); }, onError: (e: any) => toast.error(e.message) });
  const deleteMut = useMutation({ mutationFn: (id: number) => AdminAPI.deletePlan(id), onSuccess: (res: any) => { toast.success(res?.message || 'Deleted'); qc.invalidateQueries({ queryKey: ['admin-plans'] }); }, onError: (e: any) => toast.error(e.message) });
  const restoreMut = useMutation({ mutationFn: (id: number) => AdminAPI.setPlanActive(id, true), onSuccess: (res: any) => { toast.success(res?.message || 'Plan reactivated'); qc.invalidateQueries({ queryKey: ['admin-plans'] }); }, onError: (e: any) => toast.error(e.message) });
  const f = (k: string, v: any) => setForm((p: any) => ({ ...p, [k]: v }));
  const features = Array.isArray(form.features) ? form.features : [];

  const matrixLink = <Link href="/monthly-matrix" style={{ color: 'var(--forest)', fontWeight: 700, textDecoration: 'underline' }}>Monthly Pricing</Link>;

  // footer: action row for editable plans, a note for read-only ones.
  const renderCard = (item: any, footer: React.ReactNode, ribbon?: string) => {
    const inactive = !item.is_active;
    return (
      <div key={item.id} style={{background:'#fff',borderRadius:24,border:`1px solid ${inactive?'#e5b4b4':'var(--border)'}`,overflow:'hidden',display:'flex',flexDirection:'column',opacity:inactive?0.62:1}}>
        <div style={{background:item.is_best_value?'#88a43c':'#f9f3e5',padding:'24px 20px',textAlign:'center',position:'relative'}}>
          {!!item.is_best_value && <div style={{position:'absolute',top:0,left:'50%',transform:'translateX(-50%)',background:'#4a5d23',color:'#fff',fontSize:'0.6rem',fontWeight:700,padding:'2px 8px',borderBottomLeftRadius:4,borderBottomRightRadius:4}}>Best Value</div>}
          {inactive && <div style={{position:'absolute',top:8,right:8,background:'#dc2626',color:'#fff',fontSize:'0.58rem',fontWeight:800,padding:'2px 8px',borderRadius:99,textTransform:'uppercase',letterSpacing:'0.05em'}}>{isSub(item) ? 'Retired' : 'Inactive'}</div>}
          {ribbon && <div style={{position:'absolute',top:8,left:8,background:'var(--forest)',color:'#fff',fontSize:'0.58rem',fontWeight:800,padding:'2px 8px',borderRadius:99,textTransform:'uppercase',letterSpacing:'0.05em'}}>{ribbon}</div>}
          <h3 style={{fontWeight:700,fontSize:'1.1rem',margin:'0 0 16px',color:item.is_best_value?'#fff':'var(--text)'}}>{item.name}</h3>
          <div style={{fontSize:'2.2rem',fontWeight:900,color:item.is_best_value?'#fff':'var(--text)',lineHeight:1}}>
            {item.plan_type === 'ondemand' || item.slug === MATRIX_SLUG ? 'From ₹' : '₹'}{Number(item.price || 0).toLocaleString('en-IN')}
          </div>
          <div style={{fontSize:'0.75rem',color:item.is_best_value?'rgba(255,255,255,0.8)':'var(--text-muted)',marginTop:4}}>
            {item.plan_type === 'ondemand' ? '* Zone dependent pricing' : (item.price_subtitle || 'Every month')}
          </div>
          <div style={{fontSize:'0.82rem',fontWeight:600,color:item.is_best_value?'#fff':'var(--text)',marginTop:12}}>{item.plan_summary || (item.plan_type === 'ondemand' ? 'Per Visit' : `Up to ${item.max_plants} Plants`)}</div>
        </div>
        <div style={{padding:20,flex:1,display:'flex',flexDirection:'column'}}>
          {item.features && Array.isArray(item.features) && (
            <div style={{margin:'0 0 20px',textAlign:'center'}}>
              {item.features.map((feat:string,idx:number)=>(
                <div key={idx} style={{fontSize:'0.78rem',marginBottom:8,color:'var(--text-2)',lineHeight:1.4}}>
                  {feat}
                </div>
              ))}
            </div>
          )}
          <div style={{marginTop:'auto'}}>{footer}</div>
        </div>
      </div>
    );
  };

  const note = (text: React.ReactNode) => (
    <div style={{fontSize:'0.75rem',color:'var(--text-muted)',background:'var(--bg)',borderRadius:12,padding:'10px 12px',lineHeight:1.45,textAlign:'center'}}>{text}</div>
  );
  const grid = (children: React.ReactNode) => (
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(280px,1fr))',gap:16}}>{children}</div>
  );
  const sectionTitle = (t: string, sub?: React.ReactNode) => (
    <div style={{margin:'28px 0 12px'}}>
      <h2 style={{fontSize:'1rem',fontWeight:800,margin:0}}>{t}</h2>
      {sub && <p style={{fontSize:'0.8rem',color:'var(--text-muted)',margin:'4px 0 0'}}>{sub}</p>}
    </div>
  );

  return (
    <AdminLayout>
      <div style={{marginBottom:16,display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:12}}>
        <div><h1 className="page-title">Service Plans</h1></div>
        {pp.create && <button onClick={() => { setForm({ ...NEW_ONE_TIME }); setModal({new:true}); }} className="btn btn-primary">+ New One-Time Plan</button>}
      </div>

      <div className="card" style={{padding:'14px 18px',borderLeft:'4px solid var(--forest)',fontSize:'0.85rem',lineHeight:1.5}}>
        <strong>Monthly prices are set in the monthly price matrix.</strong> Fixed monthly and annual plans have been retired — customers build
        their own monthly plan (plants × visits × days) and the price comes from {matrixLink}. Only one-time plans are created and edited here.
      </div>

      {isLoading ? (
        <div style={{marginTop:24}}>{grid(Array(4).fill(null).map((_,i)=><div key={i} className="skeleton" style={{height:180,borderRadius:20}}/>))}</div>
      ) : (
        <>
          {sectionTitle('Monthly plan', 'Read-only: this card is regenerated from the price matrix every time the matrix is saved.')}
          {grid(<>
            {matrixCard
              ? renderCard(matrixCard, note(<>Auto-generated from the monthly price matrix. Edit prices in {matrixLink}.</>), 'From matrix')
              : <div className="card" style={{padding:20,fontSize:'0.85rem',color:'var(--text-muted)'}}>The Monthly Plant Care card appears here once the monthly price matrix is saved in {matrixLink}.</div>}
            {legacyActive.map((item) => renderCard(item, <div style={{display:'flex',flexDirection:'column',gap:8}}>
              {note('Fixed monthly plan — retired and read-only. Monthly prices are set in the monthly price matrix.')}
              {pp.del && <button onClick={()=>window.confirm(`Retire "${item.name}"? It will be hidden from customers (existing subscribers keep it).`)&&deleteMut.mutate(item.id)} disabled={deleteMut.isPending} className="btn btn-sm btn-danger">Retire</button>}
            </div>))}
          </>)}

          {sectionTitle('One-time plans')}
          {oneTime.length === 0
            ? <div className="card" style={{padding:20,fontSize:'0.85rem',color:'var(--text-muted)'}}>No one-time plans yet.</div>
            : grid(oneTime.map((item) => renderCard(item, (
              <div style={{display:'flex',gap:8}}>
                {pp.edit && <button onClick={() => { setForm({...item}); setModal(item); }} className="btn btn-sm btn-outline" style={{flex:1}}>Edit</button>}
                {!item.is_active
                  ? pp.edit && <button onClick={()=>restoreMut.mutate(item.id)} disabled={restoreMut.isPending} className="btn btn-sm btn-primary">Restore</button>
                  : pp.del && <button onClick={()=>window.confirm('Delete this plan?')&&deleteMut.mutate(item.id)} className="btn btn-sm btn-danger">Del</button>}
              </div>
            ))))}

          {retired.length > 0 && (
            <>
              <div style={{margin:'28px 0 12px'}}>
                <button onClick={()=>setShowRetired((v)=>!v)} className="btn btn-ghost btn-sm" style={{fontWeight:800}}>
                  {showRetired ? '▾' : '▸'} Retired plans (kept for past subscribers) · {retired.length}
                </button>
              </div>
              {showRetired && grid(retired.map((item) => renderCard(item, note('Retired fixed plan, kept only so past subscriptions and invoices still resolve. It cannot be edited or reactivated.'))))}
            </>
          )}
        </>
      )}

      {modal&&(
        <div className="modal-overlay">
          <div className="modal-box" onClick={e=>e.stopPropagation()}>
            <div className="modal-header">
              <h3>{modal.new?'New One-Time Plan':'Edit One-Time Plan'}</h3>
              <button className="modal-close" onClick={()=>setModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{fontSize:'0.75rem',color:'var(--text-muted)',marginBottom:14}}>
                One-time (on-demand) visit plan. Monthly prices are set in the monthly price matrix, not here.
              </p>
              <div className="form-group"><label>Name *</label><input className="input" value={form.name||''} onChange={e=>f('name',e.target.value)} /></div>
              <div className="form-group"><label>URL Slug</label><input className="input" value={form.slug||''} onChange={e=>f('slug',e.target.value)} placeholder="auto-generated from name (e.g. one-time)" /><p style={{fontSize:'0.68rem',color:'var(--text-faint)',marginTop:4}}>Booking link: /book/&lt;slug&gt;. Leave blank to auto-generate. Stays fixed when you rename the plan.</p></div>
              <div className="form-group"><label>Tagline (Shown on home page)</label><input className="input" value={form.tagline||''} onChange={e=>f('tagline',e.target.value)} /></div>
              <div className="form-row">
                <div className="form-group"><label>Price Subtitle (e.g. One-time)</label><input className="input" value={form.price_subtitle||''} onChange={e=>f('price_subtitle',e.target.value)} /></div>
                <div className="form-group"><label>Plan Summary (e.g. Pay per visit)</label><input className="input" value={form.plan_summary||''} onChange={e=>f('plan_summary',e.target.value)} /></div>
              </div>
              <div className="form-group" style={{display:'flex',alignItems:'center',gap:24,marginBottom:16}}>
                <div style={{display:'flex',alignItems:'center',gap:8}}>
                  <input type="checkbox" id="is_best_value" checked={!!form.is_best_value} onChange={e=>f('is_best_value',e.target.checked?1:0)} />
                  <label htmlFor="is_best_value" style={{marginBottom:0,cursor:'pointer'}}>Show "Best Value" tag</label>
                </div>
                <div style={{display:'flex',alignItems:'center',gap:8}}>
                  <input type="checkbox" id="is_featured" checked={!!form.is_featured} onChange={e=>f('is_featured',e.target.checked?1:0)} />
                  <label htmlFor="is_featured" style={{marginBottom:0,cursor:'pointer'}}>Feature on Home Page</label>
                </div>
              </div>
              <div className="form-group">
                <label>Features (One item per line)</label>
                <textarea className="input" rows={6} style={{resize:'vertical'}} value={features.join('\n')} onChange={e=>f('features', e.target.value.split('\n').filter(s=>s.trim()))} placeholder="Example:&#10;Basic pruning&#10;Up to 5 plants&#10;Light cleaning" />
              </div>
              <div className="form-row">
                <div className="form-group"><label>Price (₹)</label><input type="number" className="input" value={form.price||''} onChange={e=>f('price',e.target.value)} /></div>
                <div className="form-group"><label>Button Text</label><input className="input" value={form.button_text||'Book Now'} onChange={e=>f('button_text',e.target.value)} /></div>
              </div>
              <div className="form-row"><div className="form-group"><label>Max Plants</label><input type="number" className="input" value={form.max_plants||''} onChange={e=>f('max_plants',e.target.value)} /></div><div className="form-group"><label>Visits</label><input type="number" className="input" value={form.visits_per_month||''} onChange={e=>f('visits_per_month',e.target.value)} /></div></div>
            </div>
            <div className="modal-footer">
              <button onClick={()=>setModal(null)} className="btn btn-ghost">Cancel</button>
              <button onClick={()=>saveMut.mutate()} disabled={saveMut.isPending} className="btn btn-primary">{saveMut.isPending?'Saving…':'Save'}</button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
