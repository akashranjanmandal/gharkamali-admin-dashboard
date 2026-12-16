'use client';
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { usePagePerms } from '@/lib/perms';

// Editable row: strings while typing; parsed on save. A blank price cell
// means that plants × visits combination is not offered to customers.
type Row = { plants: string; compost_kg: string; p2: string; p3: string; p4: string; p8: string };
const VISIT_KEYS: Array<{ key: keyof Row; visits: number; label: string }> = [
  { key: 'p2', visits: 2, label: '2 visits' },
  { key: 'p3', visits: 3, label: '3 visits' },
  { key: 'p4', visits: 4, label: '4 visits' },
  { key: 'p8', visits: 8, label: '8 visits' },
];

export default function MonthlyMatrixPage() {
  const qc = useQueryClient();
  // Saved with PUT /admin/pricing/monthly-matrix → edit.
  const pp = usePagePerms('pricing');
  const { data: matrix, isLoading } = useQuery({ queryKey: ['monthly-matrix'], queryFn: AdminAPI.monthlyMatrix });

  const [rows, setRows] = useState<Row[] | null>(null);
  const [surcharge, setSurcharge] = useState<string>('');
  const [gstPct, setGstPct] = useState<string>('');

  // Seed the editor from the live matrix once per fetch.
  useEffect(() => {
    if (!matrix || rows) return;
    setSurcharge(String(matrix.weekend_surcharge ?? 100));
    setGstPct(String(Math.round(((matrix.gst_rate ?? 0.18) * 100) * 100) / 100));
    setRows((matrix.tiers || []).map((t: any) => ({
      plants: String(t.plants ?? ''),
      compost_kg: String(t.compost_kg ?? ''),
      p2: t.prices?.[2] != null ? String(t.prices[2]) : '',
      p3: t.prices?.[3] != null ? String(t.prices[3]) : '',
      p4: t.prices?.[4] != null ? String(t.prices[4]) : '',
      p8: t.prices?.[8] != null ? String(t.prices[8]) : '',
    })));
  }, [matrix, rows]);

  const saveMut = useMutation({
    mutationFn: () => {
      if (!rows) throw new Error('Nothing to save yet');
      const ws = Number(surcharge);
      const gst = Number(gstPct);
      if (!Number.isFinite(ws) || ws < 0) throw new Error('Weekend surcharge must be 0 or more');
      if (!Number.isFinite(gst) || gst < 0 || gst > 100) throw new Error('GST % must be between 0 and 100');

      const tiers = [];
      for (const r of rows) {
        const plants = Number(r.plants);
        if (!Number.isFinite(plants) || plants <= 0) throw new Error('Every tier needs a positive plant count');
        const compost = Number(r.compost_kg || 0);
        if (!Number.isFinite(compost) || compost < 0) throw new Error(`Tier ${plants}: compost must be 0 or more`);
        const prices: Record<number, number> = {};
        for (const vk of VISIT_KEYS) {
          const raw = String(r[vk.key] ?? '').trim();
          if (raw === '') continue; // blank = not offered
          const n = Number(raw);
          if (!Number.isFinite(n) || n <= 0) throw new Error(`Tier ${plants}: price for ${vk.label} must be a positive number`);
          prices[vk.visits] = n;
        }
        if (!Object.keys(prices).length) throw new Error(`Tier ${plants}: fill at least one visit price`);
        tiers.push({ plants, compost_kg: compost, prices });
      }
      const plantCounts = tiers.map((t) => t.plants);
      if (new Set(plantCounts).size !== plantCounts.length) throw new Error('Two tiers have the same plant count');

      return AdminAPI.saveMonthlyMatrix({ weekend_surcharge: ws, gst_rate: gst / 100, tiers });
    },
    onSuccess: (d: any) => {
      toast.success(`Pricing saved — version ${d?.version ?? ''}`);
      setRows(null); // reseed from the fresh fetch
      qc.invalidateQueries({ queryKey: ['monthly-matrix'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const setCell = (i: number, key: keyof Row, value: string) =>
    setRows((prev) => (prev ? prev.map((r, idx) => (idx === i ? { ...r, [key]: value } : r)) : prev));

  const removeRow = (i: number) => setRows((prev) => (prev ? prev.filter((_, idx) => idx !== i) : prev));
  const addRow = () => setRows((prev) => ([...(prev || []), { plants: '', compost_kg: '', p2: '', p3: '', p4: '', p8: '' }]));

  return (
    <AdminLayout>
      <div style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="page-title" style={{ marginBottom: 4 }}>Monthly Plan Pricing</h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            Plants × visits price matrix for the 3-step monthly booking · version {matrix?.version ?? '…'}.
            Leave a price blank to NOT offer that combination.
          </p>
        </div>
        {pp.edit && <button className="btn btn-primary" disabled={saveMut.isPending || !rows} onClick={() => saveMut.mutate()}>
          {saveMut.isPending ? 'Saving…' : 'Save Pricing (new version)'}
        </button>}
      </div>

      <div className="card" style={{ padding: 20, marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <div className="form-group" style={{ marginBottom: 0, width: 220 }}>
            <label>Weekend surcharge (₹ per Sat/Sun visit)</label>
            <input type="number" className="input" value={surcharge} onChange={(e) => setSurcharge(e.target.value)} />
          </div>
          <div className="form-group" style={{ marginBottom: 0, width: 160 }}>
            <label>GST %</label>
            <input type="number" className="input" value={gstPct} onChange={(e) => setGstPct(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th style={{ width: 110 }}>Plants</th>
              <th style={{ width: 120 }}>Compost (kg)</th>
              {VISIT_KEYS.map((vk) => <th key={vk.key} style={{ width: 130 }}>{vk.label} (₹/mo)</th>)}
              <th style={{ width: 60 }}></th>
            </tr>
          </thead>
          <tbody>
            {isLoading || !rows ? (
              Array(5).fill(0).map((_, i) => (
                <tr key={i}>{Array(7).fill(0).map((_, j) => <td key={j}><div className="skeleton" style={{ height: 18, width: '80%' }} /></td>)}</tr>
              ))
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>No tiers — add one below.</td></tr>
            ) : rows.map((r, i) => (
              <tr key={i}>
                <td><input type="number" className="input" value={r.plants} onChange={(e) => setCell(i, 'plants', e.target.value)} /></td>
                <td><input type="number" className="input" value={r.compost_kg} onChange={(e) => setCell(i, 'compost_kg', e.target.value)} /></td>
                {VISIT_KEYS.map((vk) => (
                  <td key={vk.key}>
                    <input type="number" className="input" placeholder="—" value={r[vk.key]} onChange={(e) => setCell(i, vk.key, e.target.value)} />
                  </td>
                ))}
                <td style={{ textAlign: 'center' }}>
                  {pp.edit && <button className="btn btn-sm btn-danger-ghost" style={{ padding: 6 }} onClick={() => removeRow(i)}>✕</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ marginTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        {pp.edit ? <button className="btn btn-ghost" onClick={addRow}>+ Add tier</button> : <span />}
        <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
          Customers see only the quantities listed here, and only the visit options with a price.
        </p>
      </div>
    </AdminLayout>
  );
}
