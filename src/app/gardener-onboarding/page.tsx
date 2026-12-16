'use client';
// Gardener onboarding and lifecycle (policy 5–6): per-gardener activation
// checklist, T&C documents, registration-fee refunds, exits and settings.
import { useEffect, useState } from 'react';
import AdminLayout from '@/components/AdminLayout';
import { useGardenerOptions, GardenerSelect } from '@/components/payroll/shared';
import GardenerChecklist from '@/components/onboarding/GardenerChecklist';
import TermsTab from '@/components/onboarding/TermsTab';
import FeeRefundsTab from '@/components/onboarding/FeeRefundsTab';
import ExitsTab from '@/components/onboarding/ExitsTab';
import SettingsTab from '@/components/onboarding/SettingsTab';

const TABS = [
  ['gardener', 'Gardener checklist'],
  ['terms', 'T&C documents'],
  ['refunds', 'Fee refunds'],
  ['exits', 'Exits'],
  ['settings', 'Settings'],
] as const;
type Tab = typeof TABS[number][0];

export default function GardenerOnboardingPage() {
  const [tab, setTab] = useState<Tab>('gardener');
  const [gid, setGid] = useState('');
  const options = useGardenerOptions(tab === 'gardener');

  // Deep link from Gardener Policy → Gardeners: /gardener-onboarding?g=<id>
  useEffect(() => {
    const g = new URLSearchParams(window.location.search).get('g');
    if (g && /^\d+$/.test(g)) setGid(g);
  }, []);

  return (
    <AdminLayout>
      <div style={{ marginBottom: 20 }}>
        <h1 className="page-title" style={{ marginBottom: 4 }}>Gardener Onboarding</h1>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          Activation checklist, T&amp;C, registration-fee refunds and exits. Fee amounts, notice periods and T&amp;C grace dates come from Gardener Policy.
        </p>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {TABS.map(([k, l]) => (
          <button key={k} className={`btn btn-sm ${tab === k ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === 'gardener' && (
        <>
          <div className="card" style={{ padding: 16, marginBottom: 16, display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div className="form-group" style={{ marginBottom: 0, minWidth: 280 }}>
              <label style={{ fontSize: '0.75rem' }}>Gardener</label>
              <GardenerSelect value={gid} onChange={setGid} options={options} />
            </div>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0, flex: 1, minWidth: 220 }}>
              A gardener can be activated once every checklist item is done. The Super Admin can override with a recorded reason.
            </p>
          </div>
          {gid ? <GardenerChecklist key={gid} gardenerId={Number(gid)} /> : (
            <div className="card" style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>Pick a gardener to see their onboarding checklist.</div>
          )}
        </>
      )}
      {tab === 'terms' && <TermsTab />}
      {tab === 'refunds' && <FeeRefundsTab />}
      {tab === 'exits' && <ExitsTab />}
      {tab === 'settings' && <SettingsTab />}
    </AdminLayout>
  );
}
