'use client';
// Gardener referrals (policy 7). A failed fraud check (7.6) puts a referral on
// hold — nothing accrues until ops releases it or confirms the cancellation.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AdminAPI } from '@/lib/api';
import { OpsAPI } from '@/lib/opsApi';
import { dt, day, Badge, Who, Modal, FilterBar, Field, EmptyRow, asList, useGardenerOptions, GardenerSelect } from './shared';
import { usePagePerms } from '@/lib/perms';

const blank = { referrer_id: '', referred_id: '', joined: '', notes: '', before_fee: false };

export default function ReferralsTab() {
  const qc = useQueryClient();
  // Record (POST gardener-referrals) → create; hold release/cancel (POST …/:id/hold) → edit;
  // cancel active (DELETE …/:id) → delete.
  const pp = usePagePerms('payroll');
  const [status, setStatus] = useState('');
  const [modal, setModal] = useState(false);
  const [f, setF] = useState(blank);
  const gardeners = useGardenerOptions(modal);

  const { data, isLoading } = useQuery({ queryKey: ['gardener-referrals', status], queryFn: () => OpsAPI.referrals(status || undefined) });
  const rows = asList(data);
  const refresh = () => qc.invalidateQueries({ queryKey: ['gardener-referrals'] });
  const referee = gardeners.find((g) => String(g.id) === f.referred_id);
  const refereePaid = referee && ['paid', 'partial'].includes(referee.fee_status);

  const createMut = useMutation({
    mutationFn: () => {
      if (!f.referrer_id || !f.referred_id) throw new Error('Pick both gardeners');
      return AdminAPI.createGardenerReferral({
        referrer_id: Number(f.referrer_id), referred_id: Number(f.referred_id),
        ...(f.joined ? { referred_joined_at: f.joined } : {}),
        ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
        ...(f.before_fee ? { code_entered_before_fee: true } : {}),
      });
    },
    onSuccess: (r: any) => {
      if (r?.status === 'held') toast(`Referral recorded but held: ${r.hold_reason}`, { icon: '⚠️' });
      else toast.success('Referral recorded');
      setModal(false); setF(blank); refresh();
    },
    onError: (e: any) => toast.error(e.message),
  });
  const holdMut = useMutation({
    mutationFn: ({ id, action, reason }: { id: number; action: 'release' | 'cancel'; reason: string }) => OpsAPI.resolveReferralHold(id, action, reason),
    onSuccess: (r: any) => { toast.success(`Referral ${r?.status || 'updated'}`); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const cancelMut = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason?: string }) => AdminAPI.cancelGardenerReferral(id, reason),
    onSuccess: () => { toast.success('Referral cancelled'); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });

  const resolve = (id: number, action: 'release' | 'cancel') => {
    const reason = window.prompt(action === 'release' ? 'Release this held referral (bonuses can accrue again).\nReason (required):' : 'Confirm cancellation of this held referral.\nReason (required):');
    if (reason === null) return;
    if (reason.trim().length < 3) { toast.error('A reason is required'); return; }
    holdMut.mutate({ id, action, reason: reason.trim() });
  };

  return (
    <>
      <FilterBar>
        <Field label="Status">
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option><option value="held">Held (needs review)</option><option value="active">Active</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option>
          </select>
        </Field>
        <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', flex: 1, minWidth: 240, margin: 0 }}>
          Bonuses accrue from the referee&apos;s first job, in successful months only. Gardeners can also enter a code at registration (before paying the fee).
        </p>
        {pp.create && <button className="btn btn-primary" onClick={() => { setF(blank); setModal(true); }}>Record referral</button>}
      </FilterBar>
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="admin-table">
          <thead>
            <tr><th>Referrer</th><th>Referred gardener</th><th>Joined</th><th>First job</th><th>Successful months</th><th>Status</th><th>Month-1</th><th>Month-6</th><th>Notes</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
          </thead>
          <tbody>
            {isLoading || rows.length === 0 ? <EmptyRow cols={10} loading={isLoading} text="No referrals for this filter." /> : rows.map((r) => (
              <tr key={r.id}>
                <td><Who g={r.referrer} id={r.referrer_id} /></td>
                <td><Who g={r.referred} id={r.referred_id} /></td>
                <td>{day(r.referred_joined_at)}</td>
                <td>{r.first_job_date ? day(r.first_job_date) : '—'}</td>
                <td style={{ fontSize: '0.75rem' }}>{Array.isArray(r.successful_months) && r.successful_months.length ? r.successful_months.join(', ') : '—'}</td>
                <td><Badge s={r.status} />{r.status === 'held' && r.hold_reason && <div style={{ fontSize: '0.7rem', color: '#b45309', maxWidth: 200 }}>{r.hold_reason}</div>}</td>
                <td>{r.m1_paid_at ? `✓ ${dt(r.m1_paid_at)}` : '—'}</td>
                <td>{r.m6_paid_at ? `✓ ${dt(r.m6_paid_at)}` : '—'}</td>
                <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)', maxWidth: 200 }}>{r.notes || '—'}</td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    {r.status === 'held' && pp.edit && (
                      <>
                        <button className="btn btn-sm btn-primary" style={{ padding: '6px 10px' }} disabled={holdMut.isPending} onClick={() => resolve(r.id, 'release')}>Release</button>
                        <button className="btn btn-sm btn-danger-ghost" style={{ padding: '6px 10px' }} disabled={holdMut.isPending} onClick={() => resolve(r.id, 'cancel')}>Cancel</button>
                      </>
                    )}
                    {r.status === 'active' && pp.del && (
                      <button className="btn btn-sm btn-danger-ghost" style={{ padding: '6px 10px' }} disabled={cancelMut.isPending} onClick={() => {
                        const reason = window.prompt('Cancel this referral? No further bonuses will be paid.\nReason (optional):');
                        if (reason !== null) cancelMut.mutate({ id: r.id, reason: reason.trim() || undefined });
                      }}>Cancel</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <Modal title="Record referral" onClose={() => setModal(false)} width={480}>
          <div className="form-group"><label>Referrer (active gardener)</label><GardenerSelect value={f.referrer_id} onChange={(v) => setF({ ...f, referrer_id: v })} options={gardeners} /></div>
          <div className="form-group"><label>Referred gardener (new joiner)</label><GardenerSelect value={f.referred_id} onChange={(v) => setF({ ...f, referred_id: v })} options={gardeners} exclude={f.referrer_id} /></div>
          <div className="form-group">
            <label>Joined date (optional — defaults to their registration)</label>
            <input type="date" className="input" value={f.joined} onChange={(e) => setF({ ...f, joined: e.target.value })} />
          </div>
          {refereePaid && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: '0.82rem', marginBottom: 12 }}>
              <input type="checkbox" checked={f.before_fee} onChange={(e) => setF({ ...f, before_fee: e.target.checked })} style={{ marginTop: 3 }} />
              <span>This gardener has already paid the registration fee. Tick only if the referral code was given <strong>before</strong> payment (policy 7.1).</span>
            </label>
          )}
          <div className="form-group"><label>Notes (optional)</label><input className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
          <button className="btn btn-primary" disabled={createMut.isPending} onClick={() => createMut.mutate()}>{createMut.isPending ? 'Recording…' : 'Record referral'}</button>
        </Modal>
      )}
    </>
  );
}
