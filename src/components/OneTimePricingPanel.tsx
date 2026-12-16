'use client';
// One-time service pricing editor (Service Areas page): each zone's plant-count
// slab table ("1–10 plants ₹X, 11–20 plants ₹Y, …") and vermicompost prices.
// A zone either uses the approved default table or its own copy. The server
// validates the table and prices every quote, so this panel holds no formula:
// the quote checker asks the server.
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AdminAPI } from '@/lib/api';
import { PricingAPI } from '@/lib/commerceApi';
import { usePerms } from '@/lib/perms';

type Slab = { min: number; max: number; price: number };
type Vermi = { kg: number; price: number };
type Draft = { slabs: { max: string; price: string }[]; vermi: { kg: number; price: string }[] };

const rupees = (n: any) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const toDraft = (slabs: Slab[], vermi: Vermi[]): Draft => ({
  slabs: (slabs || []).map((s) => ({ max: String(s.max), price: String(s.price) })),
  vermi: (vermi || []).map((v) => ({ kg: v.kg, price: String(v.price) })),
});
// "From" is always 1 or the previous row's "To" + 1, so rows can't gap or overlap.
const slabsFromDraft = (d: Draft): Slab[] => {
  let prev = 0;
  return d.slabs.map((r) => {
    const max = parseInt(r.max, 10);
    const s = { min: prev + 1, max, price: Number(r.price) };
    prev = Number.isFinite(max) ? max : prev + 1;
    return s;
  });
};
const vermiFromDraft = (d: Draft): Vermi[] => d.vermi.map((v) => ({ kg: v.kg, price: Number(v.price) }));

const ACTION_LABEL: Record<string, string> = { seed: 'Seeded', update: 'Updated', copy: 'Copied from zone', create: 'Zone created' };

export default function OneTimePricingPanel() {
  const qc = useQueryClient();
  const perms = usePerms();
  const canEdit = perms.canEdit('pricing');
  const { data } = useQuery({ queryKey: ['one-time-pricing-zones'], queryFn: AdminAPI.oneTimePricingZones });
  const zones: any[] = (data as any)?.zones || [];
  const defaults: { slabs: Slab[]; vermicompost: Vermi[] } = (data as any)?.defaults || { slabs: [], vermicompost: [] };
  const [zoneId, setZoneId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [checkPlants, setCheckPlants] = useState('25');
  const [checkKg, setCheckKg] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);

  const zone = zones.find((z) => z.id === zoneId) || null;
  useEffect(() => { if (!zoneId && zones.length) setZoneId(zones[0].id); }, [zones, zoneId]);
  useEffect(() => { if (zone) setDraft(toDraft(zone.slabs, zone.vermicompost)); }, [zone?.id, data]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = !!(zone && draft && JSON.stringify(toDraft(zone.slabs, zone.vermicompost)) !== JSON.stringify(draft));
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['one-time-pricing-zones'] });
    qc.invalidateQueries({ queryKey: ['admin-geofences'] });
    qc.invalidateQueries({ queryKey: ['pricing-audit'] });
  };

  const saveMut = useMutation({
    mutationFn: (b: Parameters<typeof AdminAPI.saveZonePricing>[1]) => AdminAPI.saveZonePricing(zoneId!, b),
    onSuccess: (_r: any, b) => {
      toast.success(b.reset_to_default ? `${zone?.name} now uses the default table.` : b.copied_from_zone_id ? `Price table copied into ${zone?.name}.` : `Pricing saved for ${zone?.name}. New quotes and bookings use it now.`);
      invalidate();
    },
    onError: (e: any) => toast.error(e.message),
  });
  const vermiAllMut = useMutation({
    mutationFn: () => AdminAPI.applyVermicompostAll(vermiFromDraft(draft!)),
    onSuccess: (r: any) => { toast.success(r?.message || 'Vermicompost prices applied to every zone'); invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });
  const { data: audit } = useQuery({
    queryKey: ['pricing-audit', zoneId],
    queryFn: () => AdminAPI.pricingAudit({ entity_type: 'zone_pricing', zone_id: zoneId!, limit: 50 }),
    enabled: historyOpen && !!zoneId,
  });

  // Server quote for the checker (same engine as checkout: slab + compost + surcharges + GST).
  const plantsN = parseInt(checkPlants, 10);
  const { data: quote, isFetching: quoting, error: quoteErr } = useQuery({
    queryKey: ['zone-quote-check', zoneId, plantsN, checkKg, zone?.slabs, zone?.vermicompost],
    queryFn: () => PricingAPI.quote({ geofence_id: zoneId!, plant_count: plantsN, ...(checkKg ? { vermicompost_kg: Number(checkKg) } : {}) }),
    enabled: !!zoneId && Number.isInteger(plantsN) && plantsN > 0,
    retry: false,
  });
  const q: any = quote;

  const setRow = (i: number, patch: Partial<{ max: string; price: string }>) =>
    setDraft((d) => d && ({ ...d, slabs: d.slabs.map((r, ri) => (ri === i ? { ...r, ...patch } : r)) }));
  const addRow = () => setDraft((d) => {
    if (!d) return d;
    const last = d.slabs[d.slabs.length - 1];
    const lastMax = parseInt(last?.max || '0', 10) || 0;
    return { ...d, slabs: [...d.slabs, { max: String(lastMax + 10), price: last?.price || '' }] };
  });
  const removeRow = () => setDraft((d) => d && ({ ...d, slabs: d.slabs.slice(0, -1) }));
  const copyFrom = (srcId: number) => {
    const src = zones.find((z) => z.id === srcId);
    if (!src || !zone) return;
    if (!window.confirm(`Copy ${src.name}'s whole price table (slabs and vermicompost) into ${zone.name}? ${src.name} is not changed.`)) return;
    saveMut.mutate({ copied_from_zone_id: src.id });
  };
  const resetToDefault = () => {
    if (!zone) return;
    if (!window.confirm(`Put ${zone.name} back on the default slab table? Its own slab prices are discarded (vermicompost is kept).`)) return;
    saveMut.mutate({ reset_to_default: true });
  };
  const save = () => {
    if (!draft) return;
    saveMut.mutate({ slabs: slabsFromDraft(draft), vermicompost: vermiFromDraft(draft) });
  };

  const parsed = draft ? slabsFromDraft(draft) : [];

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div className="card-header" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h2>One-Time Service Pricing</h2>
        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
          One price per plant-count range · above the last range = custom quote · prices are before GST
        </span>
      </div>
      <div style={{ padding: '14px 20px' }}>
        {!zones.length && <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Loading zones…</span>}
        {zone && draft && (
          <>
            {/* Zone picker, copy, reset, history */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end', marginBottom: 14 }}>
              <div style={{ minWidth: 220 }}>
                <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-2)' }}>Zone</label>
                <select className="input" value={zoneId ?? ''} onChange={(e) => {
                  if (dirty && !window.confirm('Discard unsaved pricing changes for this zone?')) return;
                  setZoneId(Number(e.target.value));
                }}>
                  {zones.map((z) => <option key={z.id} value={z.id}>{z.name}{z.city ? ` · ${z.city}` : ''}{z.is_active ? '' : ' (off)'}</option>)}
                </select>
              </div>
              {canEdit && (
                <div style={{ minWidth: 200 }}>
                  <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-2)' }}>Copy from another zone</label>
                  <select className="input" value="" disabled={saveMut.isPending} onChange={(e) => e.target.value && copyFrom(Number(e.target.value))}>
                    <option value="">Copy whole table from…</option>
                    {zones.filter((z) => z.id !== zoneId).map((z) => <option key={z.id} value={z.id}>{z.name}{z.uses_default_slabs ? ' (default)' : ''}</option>)}
                  </select>
                </div>
              )}
              {canEdit && !zone.uses_default_slabs && (
                <button className="btn btn-sm btn-outline" disabled={saveMut.isPending} onClick={resetToDefault}>Reset to default table</button>
              )}
              <button className="btn btn-sm btn-ghost" onClick={() => setHistoryOpen(true)}>Change history</button>
              <span className={`badge ${zone.uses_default_slabs ? 'badge-gray' : 'badge-blue'}`}>
                {zone.uses_default_slabs ? 'Uses the default table' : 'Own slab table'}
              </span>
            </div>

            {/* Slab rows */}
            <div className="table-wrap" style={{ marginBottom: 10 }}>
              <table className="admin-table" style={{ maxWidth: 560 }}>
                <thead><tr><th>Plants from</th><th>Plants to</th><th>Price (₹, before GST)</th><th>Default</th></tr></thead>
                <tbody>
                  {parsed.map((s, i) => {
                    const def = defaults.slabs.find((d) => d.min === s.min && d.max === s.max);
                    return (
                      <tr key={i}>
                        <td style={{ fontWeight: 600 }}>{s.min}</td>
                        <td><input className="input" type="number" disabled={!canEdit} value={draft.slabs[i].max} onChange={(e) => setRow(i, { max: e.target.value })} style={{ width: 90, padding: '6px 8px' }} /></td>
                        <td><input className="input" type="number" step="1" min="1" disabled={!canEdit} value={draft.slabs[i].price} onChange={(e) => setRow(i, { price: e.target.value })} style={{ width: 110, padding: '6px 8px' }} /></td>
                        <td style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{def ? rupees(def.price) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {canEdit && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
                <button className="btn btn-sm btn-outline" onClick={addRow}>+ Add range</button>
                <button className="btn btn-sm btn-outline" onClick={removeRow} disabled={draft.slabs.length <= 1}>Remove last</button>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Ranges start at 1 plant, run without gaps, rise in price and must reach at least 200 plants.</span>
              </div>
            )}

            {/* Vermicompost */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 16 }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>Vermicompost add-on</span>
              {draft.vermi.map((v, i) => (
                <div key={v.kg} style={{ display: 'flex', alignItems: 'center', gap: 6, border: '1.5px solid var(--border)', borderRadius: 12, padding: '6px 10px' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 600 }}>{v.kg} kg</span>
                  <span style={{ fontWeight: 600, color: 'var(--forest)' }}>₹</span>
                  <input className="input" type="number" min="1" disabled={!canEdit} value={v.price}
                    onChange={(e) => setDraft({ ...draft, vermi: draft.vermi.map((x, xi) => (xi === i ? { ...x, price: e.target.value } : x)) })}
                    style={{ width: 80, padding: '6px 8px' }} />
                </div>
              ))}
              {canEdit && (
                <button className="btn btn-sm btn-ghost" disabled={vermiAllMut.isPending}
                  onClick={() => window.confirm(`Set vermicompost to ${vermiFromDraft(draft).map((v) => `${v.kg} kg ${rupees(v.price)}`).join(', ')} in EVERY zone?`) && vermiAllMut.mutate()}>
                  {vermiAllMut.isPending ? 'Applying…' : 'Use these compost prices in all zones'}
                </button>
              )}
            </div>

            {/* Server quote checker (saved prices) */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', background: 'var(--bg)', borderRadius: 12, padding: '10px 12px', marginBottom: 14 }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>Check a quote (saved prices)</span>
              <input className="input" type="number" min={1} value={checkPlants} onChange={(e) => setCheckPlants(e.target.value)} style={{ width: 80, padding: '6px 8px' }} />
              <span style={{ fontSize: '0.78rem' }}>plants</span>
              <select className="input" value={checkKg} onChange={(e) => setCheckKg(e.target.value)} style={{ width: 150, padding: '6px 8px' }}>
                <option value="">No vermicompost</option>
                {(zone.vermicompost || []).map((v: Vermi) => <option key={v.kg} value={v.kg}>+ {v.kg} kg compost</option>)}
              </select>
              {quoting && <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>…</span>}
              {!quoting && q?.custom_quote && <span style={{ fontSize: '0.78rem', color: '#92400e' }}>Custom quote (over {q.max_plants} plants)</span>}
              {!quoting && q && !q.custom_quote && (
                <span style={{ fontSize: '0.78rem' }}>
                  Service {rupees(q.service?.amount)}
                  {q.vermicompost ? ` + compost ${rupees(q.vermicompost.amount)}` : ''}
                  {Number(q.surcharge_total) > 0 ? ` + surcharges ${rupees(q.surcharge_total)}` : ''}
                  {' '}+ GST {rupees(q.gst_amount)} = <strong style={{ color: 'var(--forest)' }}>{rupees(q.total)}</strong>
                </span>
              )}
              {!quoting && quoteErr && <span style={{ fontSize: '0.75rem', color: 'var(--error)' }}>{(quoteErr as any).message}</span>}
            </div>

            {canEdit && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <button className="btn btn-sm btn-primary" disabled={!dirty || saveMut.isPending} onClick={save}>
                  {saveMut.isPending ? 'Saving…' : `Save ${zone.name} pricing`}
                </button>
                {dirty && <button className="btn btn-sm btn-ghost" onClick={() => setDraft(toDraft(zone.slabs, zone.vermicompost))}>Discard changes</button>}
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  Applies to new quotes and bookings only. Confirmed bookings keep the price they were charged.
                </span>
              </div>
            )}
          </>
        )}
      </div>

      {historyOpen && (
        <div className="modal-overlay" onClick={() => setHistoryOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 720, width: '95vw' }}>
            <div className="modal-header">
              <h3>Pricing history — {zone?.name}</h3>
              <button className="modal-close" aria-label="Close" onClick={() => setHistoryOpen(false)}>✕</button>
            </div>
            <div className="modal-body" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
              {!audit && <div style={{ color: 'var(--text-muted)' }}>Loading…</div>}
              {Array.isArray(audit) && !audit.length && <div style={{ color: 'var(--text-muted)' }}>No changes recorded yet.</div>}
              {Array.isArray(audit) && audit.map((a: any) => {
                const b = a.before_value || {}; const af = a.after_value || {};
                const changes: string[] = [];
                if (af.slabs && JSON.stringify(b.slabs) !== JSON.stringify(af.slabs)) changes.push(`Slabs: ${af.slabs.map((s: any) => `${s.min}–${s.max} ${rupees(s.price)}`).join(', ')}${af.uses_default_slabs ? ' (default)' : ''}`);
                if (af.intervals && JSON.stringify(b.intervals) !== JSON.stringify(af.intervals)) changes.push(`Old per-plant rates: ${af.intervals.map((i: any) => `${i.min}–${i.max} ₹${i.rate}`).join(', ')}`);
                if (af.vermicompost && JSON.stringify(b.vermicompost) !== JSON.stringify(af.vermicompost)) changes.push(`Vermicompost: ${af.vermicompost.map((v: any) => `${v.kg} kg ${rupees(v.price)}`).join(', ')}`);
                return (
                  <div key={a.id} style={{ borderBottom: '1px solid var(--border)', padding: '10px 0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.82rem' }}>{ACTION_LABEL[a.action] || a.action}</strong>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {new Date(a.created_at || a.createdAt).toLocaleString('en-IN')} · {a.actor?.name || (a.actor_id ? `User #${a.actor_id}` : 'System')}
                      </span>
                    </div>
                    {a.note && <div style={{ fontSize: '0.78rem', color: 'var(--text-2)', marginTop: 2 }}>{a.note}</div>}
                    {changes.map((c, i) => <div key={i} style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 2 }}>{c}</div>)}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
