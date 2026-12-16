'use client';
// Onboarding settings: the grievance officer and ops phone shown to gardeners
// on Help / SOS / Grievances (policy 11.6), and the default kit list used
// when recording a kit issue (policy 6.1).
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { OpsAPI } from '@/lib/opsApi';
import { usePagePerms } from '@/lib/perms';
import { Section, asList } from './shared';

type Settings = { grievance_officer: { name: string; email: string; phone: string }; ops_phone: string; kit_items: { item: string; qty: number }[] };

export default function SettingsTab() {
  const qc = useQueryClient();
  const pp = usePagePerms('staff');
  const { data, isLoading } = useQuery({ queryKey: ['gardener-onboarding-settings'], queryFn: OpsAPI.onboardingSettings });
  const [s, setS] = useState<Settings | null>(null);

  useEffect(() => {
    if (!data) return;
    const d: any = data;
    setS({
      grievance_officer: { name: d.grievance_officer?.name || '', email: d.grievance_officer?.email || '', phone: d.grievance_officer?.phone || '' },
      ops_phone: d.ops_phone || '',
      kit_items: asList(d.kit_items).map((k: any) => ({ item: k.item || '', qty: Number(k.qty) || 1 })),
    });
  }, [data]);

  const mut = useMutation({
    mutationFn: () => {
      if (!s) throw new Error('Nothing to save');
      const phone = s.ops_phone.replace(/\D/g, '');
      if (phone && phone.length !== 10) throw new Error('Ops phone must be a 10-digit mobile number');
      const kit = s.kit_items.filter((k) => k.item.trim());
      if (!kit.length) throw new Error('Keep at least one kit item');
      if (kit.some((k) => !Number.isInteger(k.qty) || k.qty < 1 || k.qty > 100)) throw new Error('Each kit quantity must be 1–100');
      return OpsAPI.saveOnboardingSettings({ grievance_officer: s.grievance_officer, ops_phone: phone, kit_items: kit.map((k) => ({ item: k.item.trim(), qty: k.qty })) });
    },
    onSuccess: () => { toast.success('Settings saved'); qc.invalidateQueries({ queryKey: ['gardener-onboarding-settings'] }); },
    onError: (e: any) => toast.error(e.message),
  });

  if (isLoading || !s) return <div className="skeleton" style={{ height: 240, borderRadius: 12 }} />;
  const go = s.grievance_officer;
  const setKit = (i: number, patch: Partial<{ item: string; qty: number }>) => setS({ ...s, kit_items: s.kit_items.map((k, j) => (j === i ? { ...k, ...patch } : k)) });

  return (
    <>
      <Section title="Grievance officer and ops contact" right={pp.edit && <button className="btn btn-sm btn-primary" disabled={mut.isPending} onClick={() => mut.mutate()}>{mut.isPending ? 'Saving…' : 'Save settings'}</button>}>
        <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: 10 }}>Shown to gardeners on the Help, SOS and Grievances screens. Grievances escalate from ops to the grievance officer.</p>
        <div className="form-row">
          <div className="form-group"><label>Officer name</label><input className="input" value={go.name} onChange={(e) => setS({ ...s, grievance_officer: { ...go, name: e.target.value } })} /></div>
          <div className="form-group"><label>Officer email</label><input className="input" type="email" value={go.email} onChange={(e) => setS({ ...s, grievance_officer: { ...go, email: e.target.value } })} /></div>
          <div className="form-group"><label>Officer phone</label><input className="input" value={go.phone} onChange={(e) => setS({ ...s, grievance_officer: { ...go, phone: e.target.value } })} /></div>
        </div>
        <div className="form-group" style={{ maxWidth: 260 }}>
          <label>Ops phone (SOS call button, 10 digits)</label>
          <input className="input" inputMode="numeric" value={s.ops_phone} onChange={(e) => setS({ ...s, ops_phone: e.target.value })} />
        </div>
      </Section>

      <Section title="Default kit list">
        <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: 10 }}>Pre-filled when recording a kit issue on a gardener&apos;s checklist. Ops can still adjust each issue.</p>
        <table className="admin-table" style={{ fontSize: '0.82rem', marginBottom: 8 }}>
          <thead><tr><th>Item</th><th style={{ width: 110 }}>Qty</th><th style={{ width: 50 }} /></tr></thead>
          <tbody>
            {s.kit_items.map((k, i) => (
              <tr key={i}>
                <td><input className="input" value={k.item} maxLength={100} onChange={(e) => setKit(i, { item: e.target.value })} /></td>
                <td><input className="input" type="number" min={1} max={100} value={k.qty} onChange={(e) => setKit(i, { qty: Math.round(Number(e.target.value)) })} /></td>
                <td><button className="btn btn-xs btn-danger-ghost" onClick={() => setS({ ...s, kit_items: s.kit_items.filter((_, j) => j !== i) })}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="btn btn-xs btn-ghost" disabled={s.kit_items.length >= 30} onClick={() => setS({ ...s, kit_items: [...s.kit_items, { item: '', qty: 1 }] })}>+ Add item</button>
      </Section>
    </>
  );
}
