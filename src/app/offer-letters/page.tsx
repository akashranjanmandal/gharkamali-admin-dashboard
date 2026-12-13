'use client';
// ─────────────────────────────────────────────────────────────────────────────
// Offer Letters (HR). Pick one of the four branded templates (Supervisor,
// Sales Executive, Operations Executive, Sales Executive Intern), fill in the
// candidate's details, and download the finished PDF — cover letter +
// Annexure A (salary/stipend) + Annexure B (roles & responsibilities) +
// Annexure C (terms & conditions). The PDF is generated on the server from
// the same template for everyone; anything left blank prints as a
// fill-in-by-hand placeholder.
// ─────────────────────────────────────────────────────────────────────────────
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { usePerms, moduleForPath } from '@/lib/perms';

type Template = { key: string; title: string; default_salary: number | null; default_pli: number | null; default_stipend: number | null };

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const TEMPLATE_HELP: Record<string, string> = {
  supervisor: 'Field supervisor — manages gardeners, visit quality and materials.',
  sales: 'Sales executive — leads, follow-ups, conversions and renewals. Includes incentive-eligibility terms.',
  operations: 'Operations executive — structured salary (basic + special allowance) with a yearly Performance-Linked Incentive.',
  intern: 'Sales executive intern — stipend-based internship with its own terms (no PF/ESIC, completion certificate).',
};

export default function OfferLettersPage() {
  const { loaded, canView } = usePerms();
  const allowed = canView(moduleForPath('/offer-letters'));

  const { data } = useQuery({ queryKey: ['offer-letter-templates'], queryFn: AdminAPI.offerLetterTemplates, staleTime: 60 * 60_000 });
  const templates: Template[] = Array.isArray(data) ? (data as any) : [];

  const [form, setForm] = useState<any>({
    template: 'sales', candidate_name: '', address1: '', address2: '',
    letter_date: todayISO(), joining_date: '', completion_date: '',
    reporting_manager: '', monthly_salary: '', pli: '', stipend: '', duration_months: '6',
  });
  const f = (k: string, v: any) => setForm((p: any) => ({ ...p, [k]: v }));
  const [busy, setBusy] = useState(false);

  const t = templates.find(x => x.key === form.template);
  const isIntern = form.template === 'intern';
  const isOps = form.template === 'operations';

  const pickTemplate = (key: string) => setForm((p: any) => ({ ...p, template: key, monthly_salary: '', pli: '', stipend: '' }));

  const download = async () => {
    if (!form.candidate_name.trim()) { toast.error('Enter the candidate’s name'); return; }
    if (!form.joining_date) { toast.error('Pick the date of joining'); return; }
    setBusy(true);
    try {
      await AdminAPI.downloadOfferLetter({
        template: form.template,
        candidate_name: form.candidate_name.trim(),
        address1: form.address1.trim(), address2: form.address2.trim(),
        letter_date: form.letter_date, joining_date: form.joining_date,
        completion_date: isIntern ? form.completion_date : '',
        reporting_manager: form.reporting_manager.trim(),
        monthly_salary: !isIntern ? form.monthly_salary : '',
        pli: isOps ? form.pli : '',
        stipend: isIntern ? form.stipend : '',
        duration_months: isIntern ? form.duration_months : '',
      });
      toast.success('Offer letter downloaded');
    } catch (e: any) {
      toast.error(e?.message || 'Could not generate the letter');
    } finally { setBusy(false); }
  };

  const card: React.CSSProperties = { background: '#fff', borderRadius: 20, border: '1px solid var(--border)', padding: 20 };
  const label: React.CSSProperties = { display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-2)', marginBottom: 5 };
  const hint: React.CSSProperties = { fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4 };

  if (loaded && !allowed) {
    return (
      <AdminLayout>
        <h1 className="page-title">Offer Letters</h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginTop: 10 }}>
          Your role does not have access to offer letters. Ask the Super Admin to grant it in Team &amp; Roles.
        </p>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <h1 className="page-title">Offer Letters</h1>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: 4, marginBottom: 18 }}>
        Generate the official GharKaMali / Plantura Care offer letter: cover letter, salary annexure, role-specific
        responsibilities and the full terms &amp; conditions, ready to print and sign.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, maxWidth: 980 }}>
        {/* ── Template & candidate ── */}
        <div style={card}>
          <div className="form-group">
            <label style={label}>Offer letter template *</label>
            <select className="input" value={form.template} onChange={e => pickTemplate(e.target.value)}>
              {(templates.length ? templates : [
                { key: 'supervisor', title: 'Supervisor' }, { key: 'sales', title: 'Sales Executive' },
                { key: 'operations', title: 'Operations Executive' }, { key: 'intern', title: 'Sales Executive Intern' },
              ] as any).map((x: Template) => <option key={x.key} value={x.key}>{x.title}</option>)}
            </select>
            <p style={hint}>{TEMPLATE_HELP[form.template]}</p>
          </div>
          <div className="form-group">
            <label style={label}>Candidate name *</label>
            <input className="input" value={form.candidate_name} onChange={e => f('candidate_name', e.target.value)} placeholder="As it should appear on the letter" />
          </div>
          <div className="form-group">
            <label style={label}>Address line</label>
            <input className="input" value={form.address1} onChange={e => f('address1', e.target.value)} placeholder="House / street (optional)" />
          </div>
          <div className="form-group">
            <label style={label}>City, State &ndash; PIN</label>
            <input className="input" value={form.address2} onChange={e => f('address2', e.target.value)} placeholder="e.g. Noida, UP – 201301 (optional)" />
          </div>
          <div className="form-group">
            <label style={label}>Reporting manager</label>
            <input className="input" value={form.reporting_manager} onChange={e => f('reporting_manager', e.target.value)} placeholder="Who they report to (optional)" />
          </div>
        </div>

        {/* ── Dates & pay ── */}
        <div style={card}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="form-group">
              <label style={label}>Letter date</label>
              <input className="input" type="date" value={form.letter_date} onChange={e => f('letter_date', e.target.value)} />
            </div>
            <div className="form-group">
              <label style={label}>Date of joining *</label>
              <input className="input" type="date" value={form.joining_date} onChange={e => f('joining_date', e.target.value)} />
            </div>
          </div>

          {isIntern ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="form-group">
                  <label style={label}>Duration (months)</label>
                  <input className="input" inputMode="numeric" value={form.duration_months} onChange={e => f('duration_months', e.target.value.replace(/\D/g, '').slice(0, 2))} />
                </div>
                <div className="form-group">
                  <label style={label}>Date of completion</label>
                  <input className="input" type="date" value={form.completion_date} onChange={e => f('completion_date', e.target.value)} />
                </div>
              </div>
              <div className="form-group">
                <label style={label}>Stipend (&#8377; per month)</label>
                <input className="input" inputMode="numeric" value={form.stipend} onChange={e => f('stipend', e.target.value.replace(/\D/g, ''))}
                  placeholder={`Default ${t?.default_stipend?.toLocaleString('en-IN') || '11,000'}`} />
              </div>
            </>
          ) : (
            <>
              <div className="form-group">
                <label style={label}>{isOps ? 'Gross monthly salary (₹)' : 'Monthly salary (₹)'}</label>
                <input className="input" inputMode="numeric" value={form.monthly_salary} onChange={e => f('monthly_salary', e.target.value.replace(/\D/g, ''))}
                  placeholder={`Default ${t?.default_salary?.toLocaleString('en-IN') || (isOps ? '28,000' : '20,000')}`} />
                {isOps && <p style={hint}>Split automatically into Basic (75%) + Special Allowance in the annexure.</p>}
              </div>
              {isOps && (
                <div className="form-group">
                  <label style={label}>PLI &mdash; yearly (&#8377;)</label>
                  <input className="input" inputMode="numeric" value={form.pli} onChange={e => f('pli', e.target.value.replace(/\D/g, ''))}
                    placeholder={`Default ${t?.default_pli?.toLocaleString('en-IN') || '1,50,000'}`} />
                  <p style={hint}>Performance-Linked Incentive, shown as a yearly component tied to KRAs/KPIs.</p>
                </div>
              )}
            </>
          )}

          <button className="btn btn-primary" style={{ width: '100%', marginTop: 8 }} disabled={busy} onClick={download}>
            {busy ? 'Generating…' : '⬇ Download offer letter (PDF)'}
          </button>
          <p style={hint}>
            Fields left blank print as placeholders (e.g. [Reporting Manager]) so they can be filled in by hand.
          </p>
        </div>
      </div>
    </AdminLayout>
  );
}
