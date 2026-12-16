'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { adminLogin } from '@/lib/api';
import { useAdmin } from '@/store/admin';
import { landingFor, NON_STAFF_ROLES } from '@/lib/perms';

type Role = 'admin' | 'supervisor';

export default function AdminLoginPage() {
  const router = useRouter();
  const { login, isAuthenticated, user } = useAdmin();
  const [role, setRole] = useState<Role>('admin');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);
  // Two-factor step: shown after the server answers TOTP_REQUIRED.
  const [needTotp, setNeedTotp] = useState(false);
  const [totp, setTotp] = useState('');

  // Role-based landing pages (perms.ts ROLE_LANDING; custom roles → dashboard).
  const landing = landingFor;

  useEffect(() => {
    if (isAuthenticated) {
      router.replace(landing(user?.role));
    }
  }, [isAuthenticated, user]);

  useEffect(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('expired')) {
      toast.error('Your session ended (password, role or security settings changed). Please sign in again.', { id: 'session-expired' });
    }
  }, []);

  const handleLogin = async () => {
    if (!phone.trim() || !password) { toast.error('Enter phone and password'); return; }
    if (needTotp && !/^\d{6}$/.test(totp.trim())) { toast.error('Enter the 6-digit code from your authenticator app'); return; }
    setLoading(true);
    try {
      const res: any = await adminLogin(phone.trim(), password, needTotp ? totp.trim() : undefined);
      // Built-in and custom panel roles (the Super Admin can add roles) — only
      // customer and gardener accounts are refused here.
      if (!res?.user?.role || NON_STAFF_ROLES.includes(res.user.role)) {
        toast.error('Access denied. Staff accounts only.');
        return;
      }
      // Supervisors use their own tab; every other staff role logs in on "Admin".
      if ((res.user.role === 'supervisor') !== (role === 'supervisor')) {
        toast.error(res.user.role === 'supervisor'
          ? 'This is a supervisor account. Switch the tab to "Supervisor" to log in.'
          : 'This is a staff account. Switch the tab to "Admin" to log in.');
        return;
      }
      login(res.user, res.token);
      toast.success('Welcome back!');
      router.replace(landing(res.user.role));
    } catch (e: any) {
      const code = e?.data?.code;
      if (code === 'TOTP_REQUIRED') {
        setNeedTotp(true); setTotp('');
        toast('Enter the 6-digit code from your authenticator app');
        setTimeout(() => document.getElementById('totp-input')?.focus(), 50);
      } else if (code === 'TOTP_INVALID') {
        setNeedTotp(true); setTotp('');
        toast.error('That code is wrong or expired. Check the time on your phone and try again.');
      } else if (code === 'ACCOUNT_SUSPENDED') {
        toast.error('This account is suspended. Contact the Super Admin.');
      } else {
        toast.error(e.message || 'Invalid credentials');
      }
    }
    finally { setLoading(false); }
  };

  const isSup = role === 'supervisor';
  const gradient = isSup
    ? 'linear-gradient(150deg, #2c1d6b 0%, #3b2a8c 55%, #4c39ab 100%)'
    : 'linear-gradient(150deg, #02340f 0%, #03411a 55%, #054d20 100%)';
  const accent = isSup ? '#4c39ab' : 'var(--forest)';

  return (
    <div style={{ minHeight: '100svh', background: 'var(--bg)', display: 'flex', justifyContent: 'center', padding: '24px 16px', position: 'relative', overflowY: 'auto' }}>
      {/* absolute (not fixed) so the gradient scrolls with the header when the viewport is short (e.g. 150% zoom) */}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 'max(45vh, 340px)', background: gradient, clipPath: 'ellipse(130% 100% at 50% 0%)', zIndex: 0, transition: 'background 0.4s' }} />
      {/* margin:auto = safe centering — degrades to top-aligned (scrollable) instead of clipping when content is taller than the viewport */}
      <div style={{ position: 'relative', zIndex: 1, width: '100%', maxWidth: 420, margin: 'auto' }}>
        <div className="login-hero" style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{ width: 58, height: 58, borderRadius: 18, background: 'rgba(255,255,255,0.12)', border: '1.5px solid rgba(255,255,255,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none">
              <path d="M12 2C8 2 4 5.5 4 9.5c0 5.5 8 12.5 8 12.5s8-7 8-12.5C20 5.5 16 2 12 2z" fill="white" opacity=".9"/>
              <path d="M12 7c-1.5 1.5-2 3-2 4 0 1.5 1 2.5 2 3 1-.5 2-1.5 2-3 0-1-.5-2.5-2-4z" fill="#edcf87"/>
            </svg>
          </div>
          <div style={{ fontWeight: 800, fontSize: '1.3rem', color: '#fff' }}>GKM {isSup ? 'Supervisor' : 'Admin'}</div>
          <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.82rem', marginTop: 4 }}>{isSup ? 'Supervisor Portal' : 'Management Dashboard'}</div>
        </div>

        <div className="login-card" style={{ background: '#fff', borderRadius: 24, padding: '28px 32px 36px', boxShadow: '0 20px 60px rgba(0,0,0,0.15)' }}>
          {/* Slider tabs */}
          <div style={{ position: 'relative', background: 'var(--bg-subtle, #f5f5f5)', borderRadius: 14, padding: 4, display: 'flex', marginBottom: 22 }}>
            <div
              aria-hidden
              style={{
                position: 'absolute',
                top: 4,
                bottom: 4,
                left: isSup ? '50%' : 4,
                width: 'calc(50% - 4px)',
                borderRadius: 10,
                background: accent,
                boxShadow: '0 2px 6px rgba(0,0,0,0.15)',
                transition: 'left 0.28s cubic-bezier(.4,0,.2,1), background 0.4s',
              }}
            />
            <button
              type="button"
              onClick={() => setRole('admin')}
              style={{ position: 'relative', zIndex: 1, flex: 1, padding: '10px 0', background: 'transparent', border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem', color: role === 'admin' ? '#fff' : 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, transition: 'color 0.25s' }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              Admin
            </button>
            <button
              type="button"
              onClick={() => setRole('supervisor')}
              style={{ position: 'relative', zIndex: 1, flex: 1, padding: '10px 0', background: 'transparent', border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem', color: role === 'supervisor' ? '#fff' : 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, transition: 'color 0.25s' }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
              Supervisor
            </button>
          </div>

          <h1 style={{ fontWeight: 800, fontSize: '1.5rem', marginBottom: 24, letterSpacing: '-0.02em' }}>Sign In</h1>
          <div className="form-group">
            <label className="form-label">Phone Number</label>
            <div style={{ display: 'flex', border: '1.5px solid var(--border)', borderRadius: 10, overflow: 'hidden', background: 'var(--bg)', transition: 'border-color 0.2s' }}
              onFocusCapture={e => (e.currentTarget.style.borderColor = accent)}
              onBlurCapture={e => (e.currentTarget.style.borderColor = 'var(--border)')}>
              <div style={{ padding: '9px 12px', fontWeight: 600, fontSize: '0.875rem', color: 'var(--text-2)', borderRight: '1.5px solid var(--border)', background: 'var(--bg-subtle)', whiteSpace: 'nowrap' }}>+91</div>
              <input type="tel" inputMode="numeric" maxLength={10} value={phone} onChange={e => setPhone(e.target.value.replace(/\D/g,''))} placeholder="9999999999" onKeyDown={e => e.key === 'Enter' && document.getElementById('pass-input')?.focus()}
                style={{ flex: 1, padding: '9px 12px', border: 'none', background: 'transparent', outline: 'none', fontFamily: 'Poppins', fontSize: '0.9rem' }} autoFocus />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Password</label>
            <div style={{ position: 'relative' }}>
              <input id="pass-input" type={showPass ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter password" onKeyDown={e => e.key === 'Enter' && handleLogin()}
                style={{ width: '100%', padding: '9px 42px 9px 12px', background: 'var(--bg)', border: '1.5px solid var(--border)', borderRadius: 10, fontFamily: 'Poppins', fontSize: '0.9rem', outline: 'none' }}
                onFocus={e => (e.target.style.borderColor = accent)} onBlur={e => (e.target.style.borderColor = 'var(--border)')} />
              <button onClick={() => setShowPass(s => !s)} style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '1rem' }}>
                {showPass
                  ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                  : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>}
              </button>
            </div>
          </div>
          {needTotp && (
            <div className="form-group">
              <label className="form-label">Authenticator code</label>
              <input id="totp-input" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={totp}
                onChange={e => setTotp(e.target.value.replace(/\D/g, '').slice(0, 6))} onKeyDown={e => e.key === 'Enter' && handleLogin()}
                placeholder="6-digit code"
                style={{ width: '100%', padding: '9px 12px', background: 'var(--bg)', border: '1.5px solid var(--border)', borderRadius: 10, fontFamily: 'Poppins', fontSize: '1.1rem', letterSpacing: '0.3em', outline: 'none' }} />
              <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 6 }}>
                Two-factor login is on for this account. Lost your phone? Ask the Super Admin to reset it.
              </p>
            </div>
          )}
          <button onClick={handleLogin} disabled={loading}
            style={{ width: '100%', padding: '12px', borderRadius: 99, background: accent, color: '#fff', border: 'none', fontFamily: 'Poppins', fontWeight: 700, fontSize: '0.95rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 8, opacity: loading ? 0.7 : 1, transition: 'background 0.3s' }}>
            {loading ? <><div style={{ width: 18, height: 18, borderRadius: '50%', border: '2.5px solid rgba(255,255,255,0.3)', borderTopColor: '#fff', animation: 'spin 0.7s linear infinite' }} /> Signing in...</> : <>Sign in as {isSup ? 'Supervisor' : 'Admin'} →</>}
          </button>
          {!isSup ? (
            <div style={{ marginTop: 18, padding: '12px 14px', background: 'rgba(3,65,26,0.04)', borderRadius: 12, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              New team member? Open the invite link the Super Admin sent you to set your password.
            </div>
          ) : (
            <div style={{ marginTop: 18, padding: '12px 14px', background: 'rgba(76,57,171,0.06)', borderRadius: 12, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Supervisor accounts are created by an admin.
            </div>
          )}
        </div>
      </div>
      <style>{`
        @keyframes spin{to{transform:rotate(360deg)}}
        /* Short viewports (browser zoom / small laptops): tighten spacing so the card fits without overlap */
        @media (max-height: 600px) {
          .login-hero { margin-bottom: 18px !important; }
          .login-card { padding: 18px 20px 22px !important; }
        }
      `}</style>
    </div>
  );
}
