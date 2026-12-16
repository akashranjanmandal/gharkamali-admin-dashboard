'use client';
// Tools & Assets: asset master + allocation lifecycle (issue → acknowledge →
// return/transfer), maintenance log and the supervisor dashboard. Every
// movement is audited server-side (AssetEvent).
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { usePagePerms } from '@/lib/perms';
import { OpsAPI, toForm } from '@/lib/opsApi';
import AssetRequestsPanel from '@/components/assets/AssetRequestsPanel';

const STATUSES = ['available', 'allocated', 'in_use', 'maintenance', 'damaged', 'lost', 'retired'];
const CONDITIONS = ['new', 'good', 'fair', 'damaged', 'broken', 'missing'];

const STATUS_BADGE: Record<string, string> = {
  available: 'badge-green', allocated: 'badge-blue', in_use: 'badge-blue', maintenance: 'badge-gold',
  damaged: 'badge-orange', lost: 'badge-red', retired: 'badge-gray',
};

// Photo picker for the multipart asset endpoints (photo / issue_photo / return_photo).
const PhotoInput = ({ label, onChange }: { label: string; onChange: (f: File | null) => void }) => (
  <div className="form-group">
    <label>{label}</label>
    <input type="file" accept="image/*" className="input" onChange={(e) => onChange(e.target.files?.[0] || null)} />
  </div>
);
const photoLink = (url?: string | null, text = 'Photo') => (url
  ? <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--forest)', fontWeight: 600 }}>{text}</a>
  : null);

const titleCase = (s?: string) => (s || '').split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const inr = (paise?: number | null) => (paise == null ? '—' : '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
const dt = (v?: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const dtT = (v?: string | null) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

const openAlloc = (a: any) => (a.allocations || []).find((al: any) => al.status === 'issued');

const blankAsset = { name: '', category: '', is_consumable: false, condition: 'new', purchase_rupees: '', purchase_date: '', operating_hours: '', notes: '', photo: null as File | null };
const blankMaint = () => ({ service_date: new Date().toISOString().slice(0, 10), next_due_date: '', cost_rupees: '', vendor: '', notes: '', service_type: 'service', operating_hours: '', back_in_service: true });

export default function AssetsPage() {
  const qc = useQueryClient();
  // allocate / return / transfer / maintenance are POSTs on a record id → edit.
  const pp = usePagePerms('operations');
  // Filters
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const [gardenerId, setGardenerId] = useState('');
  // Modals
  const [addModal, setAddModal] = useState(false);
  const [addForm, setAddForm] = useState<any>(blankAsset);
  const [editModal, setEditModal] = useState<any>(null);      // asset
  const [editForm, setEditForm] = useState<any>({});
  const [allocModal, setAllocModal] = useState<any>(null);    // asset
  const [allocForm, setAllocForm] = useState<any>({ gardener_id: '', condition: '', quantity: '1', expected_return_date: '', issue_photo: null });
  const [returnModal, setReturnModal] = useState<any>(null);  // asset
  const [returnForm, setReturnForm] = useState<any>({ condition: 'good', note: '', return_photo: null });
  const [transferModal, setTransferModal] = useState<any>(null); // asset
  const [transferForm, setTransferForm] = useState<any>({ to_gardener_id: '', condition: '' });
  const [replaceModal, setReplaceModal] = useState<any>(null); // asset (with an open allocation)
  const [replaceForm, setReplaceForm] = useState<any>({ replacement_asset_id: '', condition: 'damaged', note: '', issue_photo: null, return_photo: null });
  const [maintModal, setMaintModal] = useState<any>(null);    // asset
  const [maintForm, setMaintForm] = useState<any>(blankMaint());
  const [historyModal, setHistoryModal] = useState<any>(null); // asset
  const [gardenerModal, setGardenerModal] = useState<any>(null); // { id, name } from by_gardener card
  const [showByGardener, setShowByGardener] = useState(false);

  // ── Queries ─────────────────────────────────────────────────────────────────
  const { data: dash } = useQuery({ queryKey: ['assets-dashboard'], queryFn: AdminAPI.assetsDashboard });
  const { data, isLoading } = useQuery({
    queryKey: ['assets', status, category, q, gardenerId],
    queryFn: () => AdminAPI.assets({ status: status || undefined, category: category || undefined, q: q || undefined, gardener_id: gardenerId || undefined }),
  });
  const rows: any[] = Array.isArray(data) ? data : (data as any)?.data ?? [];

  const needGardeners = !!allocModal || !!transferModal;
  const { data: gardenersRaw } = useQuery({
    queryKey: ['admin-gardeners-list'],
    queryFn: () => AdminAPI.gardeners({ status: 'active', limit: 100 }),
    enabled: needGardeners,
  });
  const rawGard: any = gardenersRaw;
  const gardeners: any[] = Array.isArray(rawGard?.gardeners) ? rawGard.gardeners : Array.isArray(rawGard) ? rawGard : (rawGard as any)?.data ?? [];

  const { data: history, isLoading: historyLoading } = useQuery({
    queryKey: ['asset-history', historyModal?.id],
    queryFn: () => AdminAPI.assetHistory(historyModal!.id),
    enabled: !!historyModal,
  });

  const { data: gardenerHoldings, isLoading: holdingsLoading } = useQuery({
    queryKey: ['gardener-assets', gardenerModal?.id],
    queryFn: () => AdminAPI.gardenerAssets(gardenerModal!.id),
    enabled: !!gardenerModal,
  });

  // ── Mutations ───────────────────────────────────────────────────────────────
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['assets'] });
    qc.invalidateQueries({ queryKey: ['assets-dashboard'] });
    qc.invalidateQueries({ queryKey: ['asset-history'] });
    qc.invalidateQueries({ queryKey: ['gardener-assets'] });
  };
  const onError = (e: any) => toast.error(e.message);

  const createMut = useMutation({
    mutationFn: () => {
      if (!addForm.name.trim()) throw new Error('Name is required');
      if (!addForm.category.trim()) throw new Error('Category is required');
      const rupees = Number(addForm.purchase_rupees);
      return OpsAPI.createAssetForm(toForm({
        name: addForm.name.trim(),
        category: addForm.category.trim(),
        is_consumable: addForm.is_consumable ? 'true' : 'false',
        condition: addForm.condition || undefined,
        purchase_cost_paise: addForm.purchase_rupees !== '' && Number.isFinite(rupees) ? Math.round(rupees * 100) : undefined,
        purchase_date: addForm.purchase_date || undefined,
        operating_hours: addForm.operating_hours || undefined,
        notes: addForm.notes.trim() || undefined,
        photo: addForm.photo,
      }));
    },
    onSuccess: (r: any) => { toast.success(r?.message || 'Asset created'); setAddModal(false); setAddForm(blankAsset); invalidate(); },
    onError,
  });

  const editMut = useMutation({
    mutationFn: () => {
      const b: any = {
        name: editForm.name, category: editForm.category,
        condition: editForm.condition, notes: editForm.notes,
        operating_hours: editForm.operating_hours,
        photo: editForm.photo,
      };
      if (editForm.status && editForm.status !== editModal.status) {
        if (!editForm.reason?.trim()) throw new Error('Give a reason for the status change');
        b.status = editForm.status;
        b.reason = editForm.reason.trim();
      }
      if (editForm.purchase_rupees !== '' && editForm.purchase_rupees != null) {
        const n = Number(editForm.purchase_rupees);
        if (Number.isFinite(n)) b.purchase_cost_paise = Math.round(n * 100);
      }
      return OpsAPI.updateAssetForm(editModal.id, toForm(b));
    },
    onSuccess: (r: any) => { toast.success(r?.message || 'Asset updated'); setEditModal(null); invalidate(); },
    onError,
  });

  const allocMut = useMutation({
    mutationFn: () => {
      if (!allocForm.gardener_id) throw new Error('Pick a gardener');
      return OpsAPI.allocateAssetForm(allocModal.id, toForm({
        gardener_id: Number(allocForm.gardener_id),
        condition: allocForm.condition || undefined,
        quantity: allocModal.is_consumable ? Math.max(1, Math.round(Number(allocForm.quantity)) || 1) : undefined,
        expected_return_date: allocForm.expected_return_date || undefined,
        issue_photo: allocForm.issue_photo,
      }));
    },
    onSuccess: (r: any) => { toast.success(r?.message || 'Asset issued'); setAllocModal(null); invalidate(); },
    onError,
  });

  const returnMut = useMutation({
    mutationFn: () => OpsAPI.returnAssetForm(returnModal.id, toForm({
      condition: returnForm.condition,
      note: returnForm.note.trim() || undefined,
      return_photo: returnForm.return_photo,
    })),
    onSuccess: (r: any) => { toast.success(r?.message || 'Asset returned'); setReturnModal(null); invalidate(); },
    onError,
  });

  const replaceMut = useMutation({
    mutationFn: () => {
      if (!replaceForm.replacement_asset_id) throw new Error('Pick the replacement asset');
      return OpsAPI.replaceAssetForm(replaceModal.id, toForm({
        replacement_asset_id: replaceForm.replacement_asset_id,
        condition: replaceForm.condition,
        note: replaceForm.note.trim() || undefined,
        issue_photo: replaceForm.issue_photo,
        return_photo: replaceForm.return_photo,
      }));
    },
    onSuccess: () => { toast.success('Asset replaced'); setReplaceModal(null); invalidate(); },
    onError,
  });

  const transferMut = useMutation({
    mutationFn: () => {
      if (!transferForm.to_gardener_id) throw new Error('Pick the receiving gardener');
      return AdminAPI.transferAsset(transferModal.id, {
        to_gardener_id: Number(transferForm.to_gardener_id),
        ...(transferForm.condition ? { condition: transferForm.condition } : {}),
      });
    },
    onSuccess: (r: any) => { toast.success(r?.message || 'Asset transferred'); setTransferModal(null); invalidate(); },
    onError,
  });

  const maintMut = useMutation({
    mutationFn: () => {
      if (!maintForm.service_date) throw new Error('Service date is required');
      const rupees = Number(maintForm.cost_rupees);
      return AdminAPI.recordAssetMaintenance(maintModal.id, {
        service_date: maintForm.service_date,
        ...(maintForm.next_due_date ? { next_due_date: maintForm.next_due_date } : {}),
        ...(maintForm.cost_rupees !== '' && Number.isFinite(rupees) ? { cost_paise: Math.round(rupees * 100) } : {}),
        ...(maintForm.vendor.trim() ? { vendor: maintForm.vendor.trim() } : {}),
        ...(maintForm.notes.trim() ? { notes: maintForm.notes.trim() } : {}),
        service_type: maintForm.service_type,
        ...(maintForm.operating_hours !== '' && Number.isFinite(Number(maintForm.operating_hours)) ? { operating_hours: Number(maintForm.operating_hours) } : {}),
        ...(maintModal.status === 'maintenance' ? { back_in_service: !!maintForm.back_in_service } : {}),
      });
    },
    onSuccess: (r: any) => { toast.success(r?.message || 'Maintenance recorded'); setMaintModal(null); invalidate(); },
    onError,
  });

  const d: any = dash || {};
  const byStatus: Record<string, number> = d.by_status || {};
  const byGardener: any[] = d.by_gardener || [];

  const statCard = (label: string, value: any, accent?: string) => (
    <div className="card" style={{ padding: '14px 20px', minWidth: 130 }}>
      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>{label}</div>
      <div style={{ fontWeight: 600, fontSize: '1.4rem', color: accent }}>{value ?? '—'}</div>
    </div>
  );

  const gardenerSelect = (value: string, onChange: (v: string) => void, excludeId?: number) => (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)} style={{ width: '100%' }}>
      <option value="">Select a gardener…</option>
      {gardeners.map((g: any) => {
        const u = g.user || g;
        if (excludeId && u.id === excludeId) return null;
        return <option key={u.id} value={u.id}>{u.name} {u.phone ? `(${u.phone})` : ''}</option>;
      })}
    </select>
  );

  const hist: any = history;

  return (
    <AdminLayout>
      <div style={{ marginBottom: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="page-title" style={{ marginBottom: 4 }}>Tools &amp; Assets</h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            Company tools issued to gardeners — allocation, returns, transfers and maintenance. Every movement is audited.
          </p>
        </div>
        {pp.create && <button className="btn btn-primary" onClick={() => { setAddForm(blankAsset); setAddModal(true); }}>Add Asset</button>}
      </div>

      {/* Dashboard cards */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        {statCard('Total assets', d.total)}
        {statCard('Available', byStatus.available || 0, '#16a34a')}
        {statCard('Allocated', byStatus.allocated || 0, '#2563eb')}
        {statCard('Maintenance due', d.due_maintenance, d.due_maintenance ? '#b45309' : undefined)}
        {statCard('Open allocations', d.open_allocations)}
        {statCard('Returns due', d.due_returns, d.due_returns ? '#b45309' : undefined)}
        {statCard('Unacknowledged', d.unacknowledged, d.unacknowledged ? '#dc2626' : undefined)}
        {(byStatus.damaged || byStatus.lost) ? statCard('Damaged / lost', `${byStatus.damaged || 0} / ${byStatus.lost || 0}`, '#dc2626') : null}
      </div>

      {/* Holdings by gardener */}
      {byGardener.length > 0 && (
        <div className="card" style={{ padding: 16, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: showByGardener ? 10 : 0 }}>
            <h4 style={{ fontSize: '0.85rem', margin: 0 }}>Holdings by gardener</h4>
            <button className="btn btn-xs btn-ghost" onClick={() => setShowByGardener(!showByGardener)}>
              {showByGardener ? 'Hide' : `Show (${byGardener.length})`}
            </button>
          </div>
          {showByGardener && (
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {byGardener.map((g: any) => (
                <button key={g.gardener?.id} className="btn btn-sm btn-outline"
                  title={(g.assets || []).map((a: any) => `${a.asset_code} ${a.name}`).join('\n')}
                  onClick={() => setGardenerModal({ id: g.gardener?.id, name: g.gardener?.name })}>
                  {g.gardener?.name || `#${g.gardener?.id}`} · {g.count}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <AssetRequestsPanel onChanged={invalidate} />

      {/* Filter bar */}
      <div className="card" style={{ padding: 16, marginBottom: 16, display: 'flex', alignItems: 'flex-end', gap: 14, flexWrap: 'wrap' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Search</label>
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or asset code" />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Status</label>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            {STATUSES.map(s => <option key={s} value={s}>{titleCase(s)}</option>)}
          </select>
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '0.75rem' }}>Category</label>
          <input className="input" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. cutting" />
        </div>
        <span className="badge badge-gray" style={{ padding: '8px 14px', marginLeft: 'auto' }}>
          {rows.length} asset{rows.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Asset table */}
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th>Category</th>
              <th>Status</th>
              <th>Condition</th>
              <th>With</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              Array(5).fill(0).map((_, i) => (
                <tr key={i}>{Array(7).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 18, width: '80%' }} /></td>)}</tr>
              ))
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                No assets yet — add the first tool with &ldquo;Add Asset&rdquo;.
              </td></tr>
            ) : rows.map((a: any) => {
              const al = openAlloc(a);
              const canAllocate = a.is_consumable || (!al && ['available', 'damaged'].includes(a.status));
              return (
                <tr key={a.id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{a.asset_code}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      {a.photo_url && (
                        <a href={a.photo_url} target="_blank" rel="noopener noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={a.photo_url} alt={a.name} style={{ width: 34, height: 34, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border)' }} />
                        </a>
                      )}
                      <div>
                        <div style={{ fontWeight: 600 }}>{a.name}</div>
                        {a.is_consumable && <span className="badge badge-outline" style={{ marginTop: 2 }}>Consumable</span>}
                        {a.operating_hours != null && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{Number(a.operating_hours)} h run</div>}
                      </div>
                    </div>
                  </td>
                  <td>{titleCase(a.category)}</td>
                  <td><span className={`badge ${STATUS_BADGE[a.status] || 'badge-gray'}`}>{titleCase(a.status)}</span></td>
                  <td>{titleCase(a.condition)}</td>
                  <td>
                    {al
                      ? <>
                          <div style={{ fontWeight: 600 }}>{al.gardener?.name || `#${al.gardener_id}`}</div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            since {dt(al.issued_at)}{al.expected_return_date ? ` · due ${dt(al.expected_return_date)}` : ''}{!al.acknowledged_at ? ' · unacknowledged' : ''}
                          </div>
                        </>
                      : <span style={{ color: 'var(--text-faint)' }}>—</span>}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                      {canAllocate && pp.edit && (
                        <button className="btn btn-xs btn-primary" onClick={() => { setAllocModal(a); setAllocForm({ gardener_id: '', condition: '', quantity: '1', expected_return_date: '', issue_photo: null }); }}>Allocate</button>
                      )}
                      {al && pp.edit && (
                        <button className="btn btn-xs btn-outline" onClick={() => { setReturnModal(a); setReturnForm({ condition: 'good', note: '', return_photo: null }); }}>Return</button>
                      )}
                      {al && !a.is_consumable && pp.edit && (
                        <button className="btn btn-xs btn-outline" onClick={() => { setTransferModal(a); setTransferForm({ to_gardener_id: '', condition: '' }); }}>Transfer</button>
                      )}
                      {al && !a.is_consumable && pp.edit && (
                        <button className="btn btn-xs btn-outline" onClick={() => { setReplaceModal(a); setReplaceForm({ replacement_asset_id: '', condition: 'damaged', note: '', issue_photo: null, return_photo: null }); }}>Replace</button>
                      )}
                      {pp.edit && <button className="btn btn-xs btn-ghost" onClick={() => { setMaintModal(a); setMaintForm(blankMaint()); }}>Maintenance</button>}
                      {pp.edit && <button className="btn btn-xs btn-ghost" onClick={() => {
                        setEditModal(a);
                        setEditForm({ name: a.name, category: a.category, condition: a.condition, status: a.status, purchase_rupees: a.purchase_cost_paise != null ? String(a.purchase_cost_paise / 100) : '', notes: a.notes || '', operating_hours: a.operating_hours != null ? String(a.operating_hours) : '', photo: null, reason: '' });
                      }}>Edit</button>}
                      <button className="btn btn-xs btn-ghost" onClick={() => setHistoryModal(a)}>History</button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Add asset */}
      {addModal && (
        <div className="modal-overlay" onClick={() => setAddModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h3>Add Asset</h3>
              <button className="modal-close" aria-label="Close" onClick={() => setAddModal(false)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
                The asset code is generated automatically (GKM-TOOL-####).
              </p>
              <div className="form-group">
                <label>Name</label>
                <input className="input" value={addForm.name} onChange={(e) => setAddForm({ ...addForm, name: e.target.value })} placeholder="e.g. Hedge trimmer" />
              </div>
              <div className="form-group">
                <label>Category</label>
                <input className="input" value={addForm.category} onChange={(e) => setAddForm({ ...addForm, category: e.target.value })} placeholder="e.g. cutting, watering, safety" />
              </div>
              <div className="form-group">
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input type="checkbox" checked={addForm.is_consumable} onChange={(e) => setAddForm({ ...addForm, is_consumable: e.target.checked })} />
                  Consumable (issued in quantities, not returned)
                </label>
              </div>
              <div className="form-group">
                <label>Condition</label>
                <select className="input" value={addForm.condition} onChange={(e) => setAddForm({ ...addForm, condition: e.target.value })}>
                  {CONDITIONS.filter(c => !['missing'].includes(c)).map(c => <option key={c} value={c}>{titleCase(c)}</option>)}
                </select>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Purchase cost (₹, optional)</label>
                  <input type="number" className="input" value={addForm.purchase_rupees} onChange={(e) => setAddForm({ ...addForm, purchase_rupees: e.target.value })} placeholder="e.g. 2500" />
                </div>
                <div className="form-group">
                  <label>Purchase date (optional)</label>
                  <input type="date" className="input" value={addForm.purchase_date} onChange={(e) => setAddForm({ ...addForm, purchase_date: e.target.value })} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Operating hours (machines, optional)</label>
                  <input type="number" min={0} className="input" value={addForm.operating_hours} onChange={(e) => setAddForm({ ...addForm, operating_hours: e.target.value })} />
                </div>
                <PhotoInput label="Photo (optional)" onChange={(f) => setAddForm({ ...addForm, photo: f })} />
              </div>
              <div className="form-group">
                <label>Notes (optional)</label>
                <input className="input" value={addForm.notes} onChange={(e) => setAddForm({ ...addForm, notes: e.target.value })} />
              </div>
              <button className="btn btn-primary" disabled={createMut.isPending} onClick={() => createMut.mutate()}>
                {createMut.isPending ? 'Creating…' : 'Create asset'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit asset */}
      {editModal && (
        <div className="modal-overlay" onClick={() => setEditModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h3>Edit {editModal.asset_code}</h3>
              <button className="modal-close" aria-label="Close" onClick={() => setEditModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>Name</label>
                <input className="input" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Category</label>
                <input className="input" value={editForm.category} onChange={(e) => setEditForm({ ...editForm, category: e.target.value })} />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Condition</label>
                  <select className="input" value={editForm.condition} onChange={(e) => setEditForm({ ...editForm, condition: e.target.value })}>
                    {CONDITIONS.map(c => <option key={c} value={c}>{titleCase(c)}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Status</label>
                  <select className="input" value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}>
                    {STATUSES.map(s => <option key={s} value={s}>{titleCase(s)}</option>)}
                  </select>
                </div>
              </div>
              {editForm.status !== editModal.status && (
                <div className="form-group">
                  <label>Reason for the status change (audited)</label>
                  <input className="input" value={editForm.reason} onChange={(e) => setEditForm({ ...editForm, reason: e.target.value })} />
                </div>
              )}
              <div className="form-row">
                <div className="form-group">
                  <label>Purchase cost (₹)</label>
                  <input type="number" className="input" value={editForm.purchase_rupees} onChange={(e) => setEditForm({ ...editForm, purchase_rupees: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Operating hours</label>
                  <input type="number" min={0} className="input" value={editForm.operating_hours} onChange={(e) => setEditForm({ ...editForm, operating_hours: e.target.value })} />
                </div>
              </div>
              <PhotoInput label={editModal.photo_url ? 'Replace photo (optional)' : 'Photo (optional)'} onChange={(f) => setEditForm({ ...editForm, photo: f })} />
              <div className="form-group">
                <label>Notes</label>
                <input className="input" value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} />
              </div>
              <button className="btn btn-primary" disabled={editMut.isPending} onClick={() => editMut.mutate()}>
                {editMut.isPending ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Allocate */}
      {allocModal && (
        <div className="modal-overlay" onClick={() => setAllocModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <h3>Allocate {allocModal.asset_code} — {allocModal.name}</h3>
              <button className="modal-close" aria-label="Close" onClick={() => setAllocModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>Gardener</label>
                {gardenerSelect(allocForm.gardener_id, (v) => setAllocForm({ ...allocForm, gardener_id: v }))}
              </div>
              {allocModal.is_consumable && (
                <div className="form-group">
                  <label>Quantity</label>
                  <input type="number" min="1" className="input" value={allocForm.quantity} onChange={(e) => setAllocForm({ ...allocForm, quantity: e.target.value })} />
                </div>
              )}
              <div className="form-row">
                <div className="form-group">
                  <label>Condition at issue (optional)</label>
                  <select className="input" value={allocForm.condition} onChange={(e) => setAllocForm({ ...allocForm, condition: e.target.value })}>
                    <option value="">As recorded ({titleCase(allocModal.condition)})</option>
                    {CONDITIONS.filter(c => c !== 'missing').map(c => <option key={c} value={c}>{titleCase(c)}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Expected return (optional)</label>
                  <input type="date" className="input" value={allocForm.expected_return_date} onChange={(e) => setAllocForm({ ...allocForm, expected_return_date: e.target.value })} />
                </div>
              </div>
              <PhotoInput label="Issue photo (required for high-value tools)" onChange={(f) => setAllocForm({ ...allocForm, issue_photo: f })} />
              <button className="btn btn-primary" disabled={allocMut.isPending} onClick={() => allocMut.mutate()}>
                {allocMut.isPending ? 'Issuing…' : 'Issue tool'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Return */}
      {returnModal && (
        <div className="modal-overlay" onClick={() => setReturnModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h3>Return {returnModal.asset_code} — {returnModal.name}</h3>
              <button className="modal-close" aria-label="Close" onClick={() => setReturnModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
                From {openAlloc(returnModal)?.gardener?.name || 'current holder'}. &ldquo;Missing&rdquo; marks the asset lost; damaged/broken sends it for review.
              </p>
              <div className="form-group">
                <label>Condition at return</label>
                <select className="input" value={returnForm.condition} onChange={(e) => setReturnForm({ ...returnForm, condition: e.target.value })}>
                  {CONDITIONS.map(c => <option key={c} value={c}>{titleCase(c)}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Note (optional)</label>
                <input className="input" value={returnForm.note} onChange={(e) => setReturnForm({ ...returnForm, note: e.target.value })} />
              </div>
              <PhotoInput label="Return photo (optional)" onChange={(f) => setReturnForm({ ...returnForm, return_photo: f })} />
              <button className="btn btn-primary" disabled={returnMut.isPending} onClick={() => returnMut.mutate()}>
                {returnMut.isPending ? 'Recording…' : 'Record return'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transfer */}
      {transferModal && (
        <div className="modal-overlay" onClick={() => setTransferModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h3>Transfer {transferModal.asset_code} — {transferModal.name}</h3>
              <button className="modal-close" aria-label="Close" onClick={() => setTransferModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
                Currently with {openAlloc(transferModal)?.gardener?.name || '—'}. The open allocation closes and a new one is issued in one step.
              </p>
              <div className="form-group">
                <label>Transfer to</label>
                {gardenerSelect(transferForm.to_gardener_id, (v) => setTransferForm({ ...transferForm, to_gardener_id: v }), openAlloc(transferModal)?.gardener_id)}
              </div>
              <div className="form-group">
                <label>Condition at transfer (optional)</label>
                <select className="input" value={transferForm.condition} onChange={(e) => setTransferForm({ ...transferForm, condition: e.target.value })}>
                  <option value="">As recorded</option>
                  {CONDITIONS.filter(c => c !== 'missing').map(c => <option key={c} value={c}>{titleCase(c)}</option>)}
                </select>
              </div>
              <button className="btn btn-primary" disabled={transferMut.isPending} onClick={() => transferMut.mutate()}>
                {transferMut.isPending ? 'Transferring…' : 'Transfer tool'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Replace (damaged/lost tool swapped for another, same gardener) */}
      {replaceModal && (
        <div className="modal-overlay" onClick={() => setReplaceModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <h3>Replace {replaceModal.asset_code} — {replaceModal.name}</h3>
              <button className="modal-close" aria-label="Close" onClick={() => setReplaceModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
                Closes {openAlloc(replaceModal)?.gardener?.name || 'the holder'}&apos;s allocation as replaced and issues the replacement to them.
              </p>
              <div className="form-group">
                <label>Replacement asset</label>
                <select className="input" value={replaceForm.replacement_asset_id} onChange={(e) => setReplaceForm({ ...replaceForm, replacement_asset_id: e.target.value })}>
                  <option value="">Select…</option>
                  {rows.filter((x: any) => x.id !== replaceModal.id && !x.is_consumable && x.status === 'available' && !openAlloc(x))
                    .map((x: any) => <option key={x.id} value={x.id}>{x.asset_code} · {x.name}</option>)}
                </select>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-faint)', marginTop: 4 }}>Lists available assets in the current filter.</div>
              </div>
              <div className="form-group">
                <label>Condition of the old tool</label>
                <select className="input" value={replaceForm.condition} onChange={(e) => setReplaceForm({ ...replaceForm, condition: e.target.value })}>
                  {CONDITIONS.map(c => <option key={c} value={c}>{titleCase(c)}</option>)}
                </select>
              </div>
              <div className="form-row">
                <PhotoInput label="Old tool photo" onChange={(f) => setReplaceForm({ ...replaceForm, return_photo: f })} />
                <PhotoInput label="Issue photo (high-value)" onChange={(f) => setReplaceForm({ ...replaceForm, issue_photo: f })} />
              </div>
              <div className="form-group">
                <label>Note (optional)</label>
                <input className="input" value={replaceForm.note} onChange={(e) => setReplaceForm({ ...replaceForm, note: e.target.value })} />
              </div>
              <button className="btn btn-primary" disabled={replaceMut.isPending} onClick={() => replaceMut.mutate()}>
                {replaceMut.isPending ? 'Replacing…' : 'Replace tool'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Maintenance */}
      {maintModal && (
        <div className="modal-overlay" onClick={() => setMaintModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <h3>Maintenance — {maintModal.asset_code} {maintModal.name}</h3>
              <button className="modal-close" aria-label="Close" onClick={() => setMaintModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              <div className="form-row">
                <div className="form-group">
                  <label>Service date</label>
                  <input type="date" className="input" value={maintForm.service_date} onChange={(e) => setMaintForm({ ...maintForm, service_date: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Next due (optional)</label>
                  <input type="date" className="input" value={maintForm.next_due_date} onChange={(e) => setMaintForm({ ...maintForm, next_due_date: e.target.value })} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Cost (₹, optional)</label>
                  <input type="number" className="input" value={maintForm.cost_rupees} onChange={(e) => setMaintForm({ ...maintForm, cost_rupees: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Vendor (optional)</label>
                  <input className="input" value={maintForm.vendor} onChange={(e) => setMaintForm({ ...maintForm, vendor: e.target.value })} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Type</label>
                  <select className="input" value={maintForm.service_type} onChange={(e) => setMaintForm({ ...maintForm, service_type: e.target.value })}>
                    <option value="service">Routine service</option>
                    <option value="repair">Repair</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Operating hours now (optional)</label>
                  <input type="number" min={0} className="input" value={maintForm.operating_hours} onChange={(e) => setMaintForm({ ...maintForm, operating_hours: e.target.value })} />
                </div>
              </div>
              <div className="form-group">
                <label>Notes (optional)</label>
                <input className="input" value={maintForm.notes} onChange={(e) => setMaintForm({ ...maintForm, notes: e.target.value })} />
              </div>
              {maintModal.status === 'maintenance' && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', marginBottom: 12 }}>
                  <input type="checkbox" checked={maintForm.back_in_service} onChange={(e) => setMaintForm({ ...maintForm, back_in_service: e.target.checked })} />
                  Back in service (mark available)
                </label>
              )}
              <button className="btn btn-primary" disabled={maintMut.isPending} onClick={() => maintMut.mutate()}>
                {maintMut.isPending ? 'Recording…' : 'Record maintenance'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* History */}
      {historyModal && (
        <div className="modal-overlay" onClick={() => setHistoryModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 680, width: '94%', maxHeight: '85vh', overflow: 'auto' }}>
            <div className="modal-header">
              <h3>History — {historyModal.asset_code} {historyModal.name}</h3>
              <button className="modal-close" aria-label="Close" onClick={() => setHistoryModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              {historyLoading || !hist ? (
                <div className="skeleton" style={{ height: 100 }} />
              ) : (
                <>
                  <h4 style={{ fontSize: '0.85rem', marginBottom: 8 }}>Event timeline</h4>
                  {(hist.events || []).length === 0 ? (
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 16 }}>No events recorded.</p>
                  ) : (
                    <div style={{ marginBottom: 18 }}>
                      {(hist.events || []).map((ev: any, i: number) => (
                        <div key={ev.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                            <span style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--forest)', marginTop: 5, flexShrink: 0 }} />
                            {i < (hist.events || []).length - 1 && <span style={{ width: 2, flex: 1, minHeight: 20, background: 'var(--border)' }} />}
                          </div>
                          <div style={{ paddingBottom: 12, fontSize: '0.82rem' }}>
                            <span className="badge badge-outline">{titleCase(ev.event)}</span>
                            <span style={{ color: 'var(--text-muted)', marginLeft: 8, fontSize: '0.75rem' }}>
                              {dtT(ev.created_at)} · {ev.actor?.name || titleCase(ev.actor_role)}
                            </span>
                            {ev.note && <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>{ev.note}</div>}
                            {ev.details?.gardener_name && <div style={{ marginTop: 2 }}>→ {ev.details.gardener_name}</div>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <h4 style={{ fontSize: '0.85rem', marginBottom: 8 }}>Allocations</h4>
                  {(hist.allocations || []).length === 0 ? (
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 16 }}>Never allocated.</p>
                  ) : (
                    <table className="admin-table" style={{ fontSize: '0.8rem', marginBottom: 18 }}>
                      <thead><tr><th>Gardener</th><th>Issued</th><th>Returned</th><th>Status</th><th>Condition (out / in)</th><th>Photos</th></tr></thead>
                      <tbody>
                        {(hist.allocations || []).map((al: any) => (
                          <tr key={al.id}>
                            <td style={{ fontWeight: 600 }}>{al.gardener?.name || `#${al.gardener_id}`}</td>
                            <td>{dt(al.issued_at)}</td>
                            <td>{al.returned_at ? dt(al.returned_at) : '—'}</td>
                            <td><span className={`badge ${al.status === 'issued' ? 'badge-blue' : al.status === 'lost' ? 'badge-red' : 'badge-gray'}`}>{titleCase(al.status)}</span></td>
                            <td>{titleCase(al.condition_at_issue) || '—'} / {al.condition_at_return ? titleCase(al.condition_at_return) : '—'}</td>
                            <td><div style={{ display: 'flex', gap: 8 }}>
                              {photoLink(al.issue_photo_url, 'Issue')}
                              {photoLink(al.return_photo_url, 'Return')}
                              {!al.issue_photo_url && !al.return_photo_url && '—'}</div>
                    </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}

                  <h4 style={{ fontSize: '0.85rem', marginBottom: 8 }}>Maintenance</h4>
                  {(hist.maintenance || []).length === 0 ? (
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No maintenance recorded.</p>
                  ) : (
                    <table className="admin-table" style={{ fontSize: '0.8rem' }}>
                      <thead><tr><th>Serviced</th><th>Type</th><th>Hours</th><th>Next due</th><th>Cost</th><th>Vendor</th><th>Notes</th></tr></thead>
                      <tbody>
                        {(hist.maintenance || []).map((m: any) => (
                          <tr key={m.id}>
                            <td>{dt(m.service_date)}</td>
                            <td>{m.service_type ? titleCase(m.service_type) : '—'}</td>
                            <td>{m.operating_hours != null ? Number(m.operating_hours) : '—'}</td>
                            <td>{m.next_due_date ? dt(m.next_due_date) : '—'}</td>
                            <td>{inr(m.cost_paise)}</td>
                            <td>{m.vendor || '—'}</td>
                            <td style={{ color: 'var(--text-muted)' }}>{m.notes || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Gardener drill-down (offboarding check) */}
      {gardenerModal && (
        <div className="modal-overlay" onClick={() => setGardenerModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560, width: '94%' }}>
            <div className="modal-header">
              <h3>Outstanding tools — {gardenerModal.name || `#${gardenerModal.id}`}</h3>
              <button className="modal-close" aria-label="Close" onClick={() => setGardenerModal(null)}>✕</button>
            </div>
            <div className="modal-body">
              {holdingsLoading ? (
                <div className="skeleton" style={{ height: 80 }} />
              ) : (
                (() => {
                  const holdings: any[] = Array.isArray(gardenerHoldings) ? gardenerHoldings : (gardenerHoldings as any)?.data ?? [];
                  return holdings.length === 0 ? (
                    <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>Nothing outstanding — clear for offboarding.</p>
                  ) : (
                    <table className="admin-table" style={{ fontSize: '0.82rem' }}>
                      <thead><tr><th>Code</th><th>Asset</th><th>Qty</th><th>Issued</th><th>Due back</th><th>Ack</th></tr></thead>
                      <tbody>
                        {holdings.map((al: any) => (
                          <tr key={al.id}>
                            <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{al.asset?.asset_code}</td>
                            <td>{al.asset?.name}</td>
                            <td>{al.quantity}</td>
                            <td>{dt(al.issued_at)}</td>
                            <td>{al.expected_return_date ? dt(al.expected_return_date) : '—'}</td>
                            <td>{al.acknowledged_at ? <span className="badge badge-green">Yes</span> : <span className="badge badge-orange">No</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  );
                })()
              )}
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
