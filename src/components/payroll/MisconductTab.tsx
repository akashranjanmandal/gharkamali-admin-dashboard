'use client';
// Upheld misconduct (policy 4.3.4, 7.3). A record is a conduct finding: the
// day it falls on is not a successful day and the month does not count for
// referral milestones. It is never a money deduction (ruling D7).
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { OpsAPI } from '@/lib/opsApi';
import { day, dtT, titleCase, Badge, Who, Modal, FilterBar, Field, EmptyRow, asList, useGardenerOptions, GardenerSelect } from './shared';
import { usePagePerms } from '@/lib/perms';

const blank = { gardener_id: '', incident_date: '', booking_id: '', category: '', description: '' };

export default function MisconductTab() {
  const qc = useQueryClient();
  // Record (POST gardeners/:id/misconduct — record id in path) and withdraw
  // (POST gardener-misconduct/:id/withdraw) are both staff:edit on the server.
  const pp = usePagePerms('payroll');
  const canMisconduct = pp.can('staff', 'edit');
  const [status, setStatus] = useState('upheld');
  const [gardenerId, setGardenerId] = useState('');
  const [modal, setModal] = useState(false);
  const [f, setF] = useState(blank);
  const gardeners = useGardenerOptions();

  const { data, isLoading } = useQuery({
    queryKey: ['payout-misconduct', status, gardenerId],
    queryFn: () => OpsAPI.misconduct({ status: status || undefined, gardener_id: gardenerId ? Number(gardenerId) : undefined }),
  });
  const rows = asList(data);
  const refresh = () => qc.invalidateQueries({ queryKey: ['payout-misconduct'] });

  const addMut = useMutation({
    mutationFn: () => {
      if (!f.gardener_id) throw new Error('Pick the gardener');
      if (!f.incident_date) throw new Error('Incident date is required');
      if (f.description.trim().length < 10) throw new Error('Describe the upheld misconduct (at least 10 characters)');
      return OpsAPI.recordMisconduct(Number(f.gardener_id), {
        incident_date: f.incident_date, description: f.description.trim(),
        ...(f.booking_id ? { booking_id: Number(f.booking_id) } : {}),
        ...(f.category.trim() ? { category: f.category.trim() } : {}),
      });
    },
    onSuccess: () => { toast.success('Misconduct recorded'); setModal(false); setF(blank); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const wdMut = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) => OpsAPI.withdrawMisconduct(id, reason),
    onSuccess: () => { toast.success('Misconduct withdrawn'); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <>
      <FilterBar>
        <Field label="Status">
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option><option value="upheld">Upheld</option><option value="withdrawn">Withdrawn</option>
          </select>
        </Field>
        <Field label="Gardener"><GardenerSelect value={gardenerId} onChange={setGardenerId} options={gardeners} allLabel="All gardeners" /></Field>
        <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', flex: 1, minWidth: 240, margin: 0 }}>
          Record only misconduct that has been upheld after review. It affects successful days and referral months — never a pay deduction.
        </p>
        {canMisconduct && <button className="btn btn-primary" onClick={() => { setF(blank); setModal(true); }}>Record misconduct</button>}
      </FilterBar>
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead><tr><th>Gardener</th><th>Incident</th><th>Category</th><th>Description</th><th>Status</th><th>Recorded</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>
            {isLoading || rows.length === 0 ? <EmptyRow cols={7} loading={isLoading} text="No misconduct records." /> : rows.map((r) => (
              <tr key={r.id}>
                <td><Who g={r.gardener} id={r.gardener_id} /></td>
                <td style={{ whiteSpace: 'nowrap' }}>{day(r.incident_date)}{r.booking_id && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Booking #{r.booking_id}</div>}</td>
                <td>{r.category ? titleCase(r.category) : '—'}</td>
                <td style={{ fontSize: '0.8rem', maxWidth: 320 }}>{r.description}</td>
                <td><Badge s={r.status} />{r.withdrawn_reason && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{r.withdrawn_reason}</div>}</td>
                <td style={{ fontSize: '0.75rem' }}>{r.recorded_by_name || '—'}<div style={{ color: 'var(--text-faint)' }}>{dtT(r.created_at)}</div></td>
                <td style={{ textAlign: 'right' }}>
                  {r.status === 'upheld' && canMisconduct && (
                    <button className="btn btn-sm btn-danger-ghost" disabled={wdMut.isPending} onClick={() => {
                      const reason = window.prompt('Withdraw this misconduct record? The day is re-evaluated.\nReason (required):');
                      if (reason === null) return;
                      if (reason.trim().length < 3) { toast.error('A reason is required'); return; }
                      wdMut.mutate({ id: r.id, reason: reason.trim() });
                    }}>Withdraw</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <Modal title="Record upheld misconduct" onClose={() => setModal(false)} width={500}>
          <div className="form-group"><label>Gardener</label><GardenerSelect value={f.gardener_id} onChange={(v) => setF({ ...f, gardener_id: v })} options={gardeners} /></div>
          <div className="form-row">
            <div className="form-group"><label>Incident date</label><input type="date" className="input" value={f.incident_date} onChange={(e) => setF({ ...f, incident_date: e.target.value })} /></div>
            <div className="form-group"><label>Booking ID (optional)</label><input type="number" className="input" value={f.booking_id} onChange={(e) => setF({ ...f, booking_id: e.target.value })} /></div>
          </div>
          <div className="form-group"><label>Category (optional)</label><input className="input" value={f.category} maxLength={40} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder="e.g. rude_to_customer" /></div>
          <div className="form-group"><label>What was upheld (min 10 characters — the gardener sees it)</label><textarea className="input" rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
          <button className="btn btn-primary" disabled={addMut.isPending} onClick={() => addMut.mutate()}>{addMut.isPending ? 'Saving…' : 'Record'}</button>
        </Modal>
      )}
    </>
  );
}
