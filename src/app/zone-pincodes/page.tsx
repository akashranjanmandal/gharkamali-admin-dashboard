'use client';
// Pincode / locality → zone map. Checkout and the website serviceability check
// look a customer's pincode up here first (then fall back to the zone polygon).
// A pincode may map to several zones only when each mapping names a locality.
import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { PricingAPI } from '@/lib/commerceApi';
import { usePerms } from '@/lib/perms';

// Pull every 6-digit pincode out of pasted CSV / lines / spaces.
const parsePins = (text: string) => Array.from(new Set((text.match(/\b[1-9]\d{5}\b/g) || [])));

export default function ZonePincodesPage() {
  const qc = useQueryClient();
  const perms = usePerms();
  const canEdit = perms.isSuperAdmin; // backend: /admin/zone-pincodes is not in an RBAC module yet → Super Admin only
  const [zoneFilter, setZoneFilter] = useState('');
  const [pinFilter, setPinFilter] = useState('');
  const [mode, setMode] = useState<'single' | 'bulk' | null>(null);
  const [zoneId, setZoneId] = useState('');
  const [pincode, setPincode] = useState('');
  const [locality, setLocality] = useState('');
  const [bulk, setBulk] = useState('');
  const [editRow, setEditRow] = useState<any>(null);

  const { data: zonesData } = useQuery({ queryKey: ['admin-geofences'], queryFn: AdminAPI.geofences });
  const zones: any[] = Array.isArray(zonesData) ? zonesData : (zonesData as any)?.geofences || (zonesData as any)?.items || [];
  const params = { geofence_id: zoneFilter || undefined, pincode: /^\d{6}$/.test(pinFilter) ? pinFilter : undefined };
  const { data, isLoading } = useQuery({ queryKey: ['zone-pincodes', params], queryFn: () => PricingAPI.zonePincodes(params) });
  const rows: any[] = Array.isArray(data) ? data : [];
  const shown = useMemo(() => (pinFilter && !/^\d{6}$/.test(pinFilter) ? rows.filter((r) => String(r.pincode).startsWith(pinFilter) || String(r.locality || '').toLowerCase().includes(pinFilter.toLowerCase())) : rows), [rows, pinFilter]);
  const refresh = () => qc.invalidateQueries({ queryKey: ['zone-pincodes'] });

  const bulkPins = parsePins(bulk);
  const addMut = useMutation({
    mutationFn: () => PricingAPI.addZonePincodes(mode === 'bulk'
      ? { geofence_id: Number(zoneId), pincodes: bulkPins, locality: locality.trim() || null }
      : { geofence_id: Number(zoneId), pincode: pincode.trim(), locality: locality.trim() || null }),
    onSuccess: (r: any) => {
      const n = r?.created?.length ?? 0; const sk = r?.skipped?.length ?? 0;
      toast.success(`${n} mapped${sk ? `, ${sk} already mapped` : ''}`);
      setMode(null); setPincode(''); setBulk(''); setLocality(''); refresh();
    },
    onError: (e: any) => toast.error(e.message),
  });
  const updMut = useMutation({
    mutationFn: (b: { id: number; geofence_id?: number; locality?: string | null; is_active?: boolean }) => { const { id, ...rest } = b; return PricingAPI.updateZonePincode(id, rest); },
    onSuccess: () => { toast.success('Saved'); setEditRow(null); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const delMut = useMutation({
    mutationFn: (id: number) => PricingAPI.deleteZonePincode(id),
    onSuccess: () => { toast.success('Mapping removed'); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <AdminLayout>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
        <div>
          <h1 className="page-title">Zone pincodes</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: 4 }}>
            Which service zone (and so which price table) a customer&apos;s pincode belongs to. Add a locality only when one pincode is split between zones.
          </p>
        </div>
        {canEdit && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-outline" onClick={() => setMode('single')}>+ Add pincode</button>
            <button className="btn btn-primary" onClick={() => setMode('bulk')}>Bulk paste</button>
          </div>
        )}
      </div>

      <div className="card" style={{ padding: 12, marginBottom: 14, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="input" value={zoneFilter} onChange={(e) => setZoneFilter(e.target.value)} style={{ width: 220 }}>
          <option value="">All zones</option>
          {zones.map((z) => <option key={z.id} value={z.id}>{z.name}{z.city ? ` · ${z.city}` : ''}</option>)}
        </select>
        <input className="input" placeholder="Pincode or locality" value={pinFilter} onChange={(e) => setPinFilter(e.target.value.trim())} style={{ width: 200 }} />
        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{shown.length} mapping(s)</span>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="admin-table">
            <thead><tr><th>Pincode</th><th>Locality</th><th>Zone</th><th>Active</th>{canEdit && <th></th>}</tr></thead>
            <tbody>
              {isLoading ? <tr><td colSpan={5}><div className="skeleton skel-text" style={{ width: '100%' }} /></td></tr> :
                !shown.length ? <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>No pincodes mapped</td></tr> :
                shown.map((r: any) => (
                  <tr key={r.id}>
                    <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{r.pincode}</td>
                    <td>{r.locality || <span style={{ color: 'var(--text-muted)' }}>whole pincode</span>}</td>
                    <td>{r.zone?.name || `#${r.geofence_id}`}{r.zone?.city ? <span style={{ color: 'var(--text-muted)' }}> · {r.zone.city}</span> : null}</td>
                    <td>
                      {canEdit
                        ? <input type="checkbox" checked={!!r.is_active} onChange={(e) => updMut.mutate({ id: r.id, is_active: e.target.checked })} />
                        : <span className={`badge badge-sm ${r.is_active ? 'badge-green' : 'badge-gray'}`}>{r.is_active ? 'yes' : 'no'}</span>}
                    </td>
                    {canEdit && (
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button className="btn btn-xs btn-ghost" onClick={() => setEditRow({ ...r, geofence_id: String(r.geofence_id), locality: r.locality || '' })}>Edit</button>
                        <button className="btn btn-xs btn-ghost" style={{ color: 'var(--error)' }} onClick={() => window.confirm(`Remove ${r.pincode}${r.locality ? ` (${r.locality})` : ''} from ${r.zone?.name}?`) && delMut.mutate(r.id)}>Remove</button>
                      </td>
                    )}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {mode && (
        <div className="modal-overlay" onClick={() => setMode(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="modal-header"><h3>{mode === 'bulk' ? 'Bulk add pincodes' : 'Add a pincode'}</h3><button className="modal-close" aria-label="Close" onClick={() => setMode(null)}>✕</button></div>
            <div className="modal-body">
              <div className="form-group">
                <label>Zone *</label>
                <select className="input" value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
                  <option value="">Select zone…</option>
                  {zones.map((z) => <option key={z.id} value={z.id}>{z.name}{z.city ? ` · ${z.city}` : ''}</option>)}
                </select>
              </div>
              {mode === 'single' ? (
                <div className="form-group"><label>Pincode *</label><input className="input" inputMode="numeric" maxLength={6} value={pincode} onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))} style={{ fontFamily: 'monospace' }} /></div>
              ) : (
                <div className="form-group">
                  <label>Pincodes — paste a CSV column, one per line, or separated by commas/spaces</label>
                  <textarea className="input" rows={6} value={bulk} onChange={(e) => setBulk(e.target.value)} style={{ fontFamily: 'monospace' }} placeholder={'201301\n201303, 201304'} />
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4 }}>{bulkPins.length} valid pincode(s) found</div>
                </div>
              )}
              <div className="form-group">
                <label>Locality (optional)</label>
                <input className="input" value={locality} onChange={(e) => setLocality(e.target.value)} placeholder="Only if this pincode is split between zones" />
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setMode(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={!zoneId || (mode === 'single' ? !/^\d{6}$/.test(pincode) : !bulkPins.length) || addMut.isPending} onClick={() => addMut.mutate()}>
                {addMut.isPending ? 'Saving…' : mode === 'bulk' ? `Map ${bulkPins.length} pincode(s)` : 'Map pincode'}
              </button>
            </div>
          </div>
        </div>
      )}

      {editRow && (
        <div className="modal-overlay" onClick={() => setEditRow(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="modal-header"><h3>Edit {editRow.pincode}</h3><button className="modal-close" aria-label="Close" onClick={() => setEditRow(null)}>✕</button></div>
            <div className="modal-body">
              <div className="form-group">
                <label>Zone</label>
                <select className="input" value={editRow.geofence_id} onChange={(e) => setEditRow({ ...editRow, geofence_id: e.target.value })}>
                  {zones.map((z) => <option key={z.id} value={z.id}>{z.name}{z.city ? ` · ${z.city}` : ''}</option>)}
                </select>
              </div>
              <div className="form-group"><label>Locality</label><input className="input" value={editRow.locality} onChange={(e) => setEditRow({ ...editRow, locality: e.target.value })} /></div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setEditRow(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={updMut.isPending} onClick={() => updMut.mutate({ id: editRow.id, geofence_id: Number(editRow.geofence_id), locality: editRow.locality.trim() || null })}>Save</button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
