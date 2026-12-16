'use client';
// Gardener payroll: monthly statements (lines, TDS, carry-forward), approvals
// (overtime, petrol, day outcomes), pay events, misconduct and referrals.
// All money is computed server-side from Gardener Policy; this page records
// decisions and shows the server's figures.
import { useState } from 'react';
import AdminLayout from '@/components/AdminLayout';
import StatementsTab from '@/components/payroll/StatementsTab';
import OvertimeTab from '@/components/payroll/OvertimeTab';
import PetrolTab from '@/components/payroll/PetrolTab';
import DayOutcomesTab from '@/components/payroll/DayOutcomesTab';
import PayEventsTab from '@/components/payroll/PayEventsTab';
import MisconductTab from '@/components/payroll/MisconductTab';
import ReferralsTab from '@/components/payroll/ReferralsTab';

const TABS = [
  ['statements', 'Statements'],
  ['overtime', 'Overtime'],
  ['petrol', 'Petrol'],
  ['days', 'Day outcomes'],
  ['events', 'Pay events'],
  ['misconduct', 'Misconduct'],
  ['referrals', 'Referrals'],
] as const;
type Tab = typeof TABS[number][0];

export default function PayoutsPage() {
  const [tab, setTab] = useState<Tab>('statements');
  return (
    <AdminLayout>
      <div style={{ marginBottom: 20 }}>
        <h1 className="page-title" style={{ marginBottom: 4 }}>Gardener Payouts</h1>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          Paid monthly. Claims close, statements issue and payment dates follow the Payout keys on Gardener Policy.
        </p>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {TABS.map(([k, l]) => (
          <button key={k} className={`btn btn-sm ${tab === k ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'statements' && <StatementsTab />}
      {tab === 'overtime' && <OvertimeTab />}
      {tab === 'petrol' && <PetrolTab />}
      {tab === 'days' && <DayOutcomesTab />}
      {tab === 'events' && <PayEventsTab />}
      {tab === 'misconduct' && <MisconductTab />}
      {tab === 'referrals' && <ReferralsTab />}
    </AdminLayout>
  );
}
