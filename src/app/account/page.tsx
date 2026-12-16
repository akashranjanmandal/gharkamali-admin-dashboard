'use client';
// My account & security — every staff role: change password, two-factor
// authentication (TOTP: Google Authenticator, Microsoft Authenticator, Authy…)
// and my recent sign-ins. Changing either signs out every other session; the
// server hands back a fresh token for this one.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { MeAPI } from '@/lib/commerceApi';
import { useAdmin } from '@/store/admin';

const fmtDT = (v?: string) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const MIN_PASSWORD = 8;

export default function AccountPage() {
  const qc = useQueryClient();
  const { user, login } = useAdmin();
  const keepSession = (token?: string) => { if (token && user) login(user, token); };

  // ── Password ──
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const pwMut = useMutation({
    mutationFn: () => MeAPI.changePassword(cur, next),
    onSuccess: (r: any) => { keepSession(r?.token); toast.success('Password changed. Other sessions were signed out.'); setCur(''); setNext(''); setConfirm(''); },
    onError: (e: any) => toast.error(e.message),
  });
  const pwError = next && next.length < MIN_PASSWORD ? `At least ${MIN_PASSWORD} characters` : confirm && next !== confirm ? 'Passwords do not match' : null;

  // ── 2FA ──
  const { data: tfa } = useQuery({ queryKey: ['me-2fa'], queryFn: MeAPI.twoFactor });
  const enabled = !!(tfa as any)?.enabled;
  const [enroll, setEnroll] = useState<{ secret: string; otpauth_url: string } | null>(null);
  const [code, setCode] = useState('');
  const [disableWith, setDisableWith] = useState<'code' | 'password'>('code');
  const [disableVal, setDisableVal] = useState('');
  const refresh2fa = () => qc.invalidateQueries({ queryKey: ['me-2fa'] });
  const enrollMut = useMutation({
    mutationFn: MeAPI.enroll2fa,
    onSuccess: (r: any) => { setEnroll(r); setCode(''); },
    onError: (e: any) => toast.error(e.message),
  });
  const verifyMut = useMutation({
    mutationFn: () => MeAPI.verify2fa(code.trim()),
    onSuccess: (r: any) => { keepSession(r?.token); setEnroll(null); setCode(''); refresh2fa(); toast.success('Two-factor authentication is on. You will need a code at every sign-in.'); },
    onError: (e: any) => toast.error(e.message),
  });
  const disableMut = useMutation({
    mutationFn: () => MeAPI.disable2fa(disableWith === 'code' ? { code: disableVal.trim() } : { password: disableVal }),
    onSuccess: (r: any) => { keepSession(r?.token); setDisableVal(''); refresh2fa(); toast.success('Two-factor authentication is off.'); },
    onError: (e: any) => toast.error(e.message),
  });

  // ── Sign-ins ──
  const { data: logins } = useQuery({ queryKey: ['me-logins'], queryFn: () => MeAPI.logins(50) });
  const rows: any[] = Array.isArray(logins) ? logins : (logins as any)?.items || [];

  return (
    <AdminLayout>
      <h1 className="page-title" style={{ marginBottom: 4 }}>My account & security</h1>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 20 }}>
        Signed in as <strong>{user?.name}</strong> ({user?.phone}) · role <strong>{user?.role}</strong>
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18, marginBottom: 18 }}>
        <div className="card" style={{ padding: 20 }}>
          <h3 style={{ marginBottom: 12 }}>Change password</h3>
          <div className="form-group"><label>Current password</label><input className="input" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></div>
          <div className="form-group"><label>New password</label><input className="input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></div>
          <div className="form-group"><label>Confirm new password</label><input className="input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></div>
          {pwError && <p style={{ color: 'var(--error)', fontSize: '0.78rem', marginBottom: 8 }}>{pwError}</p>}
          <button className="btn btn-primary" disabled={!cur || !next || !!pwError || next !== confirm || pwMut.isPending} onClick={() => pwMut.mutate()}>
            {pwMut.isPending ? 'Saving…' : 'Change password'}
          </button>
          <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 8 }}>Every other device signed in to your account is signed out.</p>
        </div>

        <div className="card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <h3>Two-factor authentication</h3>
            <span className={`badge ${enabled ? 'badge-green' : 'badge-gray'}`}>{enabled ? 'On' : 'Off'}</span>
          </div>
          {!enabled && !enroll && (
            <>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-2)', marginBottom: 12 }}>
                Add a 6-digit code from an authenticator app to every sign-in. Recommended for everyone who handles money or customer data.
              </p>
              <button className="btn btn-primary" disabled={enrollMut.isPending} onClick={() => enrollMut.mutate()}>{enrollMut.isPending ? 'Starting…' : 'Set up two-factor'}</button>
            </>
          )}
          {!enabled && enroll && (
            <>
              <ol style={{ fontSize: '0.8rem', color: 'var(--text-2)', paddingLeft: 18, marginBottom: 10, lineHeight: 1.6 }}>
                <li>Open your authenticator app and choose <em>Add account → Enter a setup key</em>.</li>
                <li>Account name: GharKaMali Admin. Key (time-based):</li>
              </ol>
              <div style={{ fontFamily: 'monospace', fontSize: '1rem', fontWeight: 700, letterSpacing: 2, background: 'var(--bg)', padding: '10px 12px', borderRadius: 10, wordBreak: 'break-all', marginBottom: 6 }}>
                {enroll.secret.replace(/(.{4})/g, '$1 ').trim()}
              </div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                <button className="btn btn-xs btn-ghost" onClick={() => navigator.clipboard?.writeText(enroll.secret).then(() => toast.success('Key copied'))}>Copy key</button>
                <a className="btn btn-xs btn-ghost" href={enroll.otpauth_url}>Open in authenticator app (on this phone)</a>
              </div>
              <div className="form-group">
                <label>3. Enter the 6-digit code the app shows</label>
                <input id="totp-verify" className="input" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} style={{ fontFamily: 'monospace', letterSpacing: 4, width: 160 }} />
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-ghost" onClick={() => setEnroll(null)}>Cancel</button>
                <button className="btn btn-primary" disabled={code.length !== 6 || verifyMut.isPending} onClick={() => verifyMut.mutate()}>{verifyMut.isPending ? 'Checking…' : 'Turn on'}</button>
              </div>
            </>
          )}
          {enabled && (
            <>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-2)', marginBottom: 12 }}>
                You enter a code from your authenticator app at every sign-in. Lost your phone? Ask the Super Admin to reset two-factor on your account.
              </p>
              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                <button className={`btn btn-xs ${disableWith === 'code' ? 'btn-primary' : 'btn-outline'}`} onClick={() => { setDisableWith('code'); setDisableVal(''); }}>Confirm with a code</button>
                <button className={`btn btn-xs ${disableWith === 'password' ? 'btn-primary' : 'btn-outline'}`} onClick={() => { setDisableWith('password'); setDisableVal(''); }}>Confirm with password</button>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input className="input" type={disableWith === 'password' ? 'password' : 'text'} inputMode={disableWith === 'code' ? 'numeric' : undefined}
                  placeholder={disableWith === 'code' ? '6-digit code' : 'Your password'} value={disableVal} onChange={(e) => setDisableVal(e.target.value)} style={{ maxWidth: 200 }} />
                <button className="btn btn-danger" disabled={!disableVal || disableMut.isPending}
                  onClick={() => window.confirm('Turn off two-factor authentication? Your account will be protected by the password only.') && disableMut.mutate()}>
                  {disableMut.isPending ? 'Turning off…' : 'Turn off'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header"><h2>My recent sign-ins</h2></div>
        <div className="table-wrap">
          <table className="admin-table">
            <thead><tr><th>When</th><th>Result</th><th>IP</th><th>Device</th></tr></thead>
            <tbody>
              {!rows.length ? <tr><td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 30 }}>No sign-ins recorded</td></tr> :
                rows.map((r: any) => (
                  <tr key={r.id}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>{fmtDT(r.created_at || r.createdAt)}</td>
                    <td>
                      <span className={`badge badge-sm ${r.outcome === 'success' ? 'badge-green' : 'badge-red'}`}>{r.outcome || r.action}</span>
                      {r.outcome !== 'success' && r.body?.code && <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: 6 }}>{r.body.code}</span>}
                    </td>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>{r.ip || '—'}</td>
                    <td style={{ fontSize: '0.72rem', color: 'var(--text-muted)', maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.user_agent}>{r.user_agent || '—'}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', padding: '10px 20px' }}>Something you don&apos;t recognise? Change your password now and tell the Super Admin.</p>
      </div>
    </AdminLayout>
  );
}
