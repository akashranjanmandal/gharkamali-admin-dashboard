'use client';
// Public page behind the Super Admin's invite link: the new team member sets
// their own password once, then signs in normally. AdminLayout renders this
// route without the panel chrome or the auth redirect.
import { Suspense, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQuery, useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { InviteAPI } from '@/lib/commerceApi';

const MIN_PASSWORD = 8;

function AcceptInvite() {
  const router = useRouter();
  const token = useSearchParams().get('token') || '';
  const { data, isLoading, error } = useQuery({ queryKey: ['invite', token], queryFn: () => InviteAPI.info(token), enabled: !!token, retry: false });
  const info: any = data;
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const mut = useMutation({
    mutationFn: () => InviteAPI.accept(token, pw),
    onSuccess: (r: any) => { toast.success(r?.message || 'Password set. You can now sign in.'); router.replace('/login'); },
    onError: (e: any) => toast.error(e.message),
  });
  const pwError = pw && pw.length < MIN_PASSWORD ? `At least ${MIN_PASSWORD} characters` : pw.length > 128 ? 'At most 128 characters' : pw2 && pw !== pw2 ? 'Passwords do not match' : null;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)', padding: 20 }}>
      <div className="card" style={{ maxWidth: 420, width: '100%', padding: 28 }}>
        <h1 style={{ fontSize: '1.3rem', fontWeight: 600, color: 'var(--forest)', marginBottom: 4 }}>GharKaMali admin</h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 20 }}>Set your password to activate your account.</p>
        {!token && <p style={{ color: 'var(--error)' }}>This link is missing its invite code. Open the full link the Super Admin sent you.</p>}
        {token && isLoading && <div className="skeleton" style={{ height: 120 }} />}
        {token && error && <p style={{ color: 'var(--error)', fontSize: '0.9rem' }}>{(error as any).message}</p>}
        {info && (
          <>
            <div style={{ background: 'var(--bg)', borderRadius: 12, padding: 12, marginBottom: 16, fontSize: '0.85rem' }}>
              <div><strong>{info.name}</strong> · {info.phone}</div>
              <div style={{ color: 'var(--text-muted)' }}>Role: {info.role}{info.expires_at ? ` · link valid until ${new Date(info.expires_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</div>
            </div>
            <div className="form-group"><label>New password</label><input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
            <div className="form-group"><label>Confirm password</label><input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
            {pwError && <p style={{ color: 'var(--error)', fontSize: '0.78rem', marginBottom: 8 }}>{pwError}</p>}
            <button className="btn btn-primary" style={{ width: '100%' }} disabled={!pw || !!pwError || pw !== pw2 || mut.isPending} onClick={() => mut.mutate()}>
              {mut.isPending ? 'Saving…' : 'Set password'}
            </button>
            <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 10 }}>The link works once. After this, sign in with your phone number and this password.</p>
          </>
        )}
      </div>
    </div>
  );
}

export default function AcceptInvitePage() {
  return <Suspense fallback={null}><AcceptInvite /></Suspense>;
}
