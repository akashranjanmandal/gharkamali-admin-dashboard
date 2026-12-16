'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { landingFor } from '@/lib/perms';

export default function Root() {
  const router = useRouter();
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const token = localStorage.getItem('gkm_admin_token');
    const raw = localStorage.getItem('gkm_admin_user');
    if (!token || !raw) { router.replace('/login'); return; }
    try {
      const u = JSON.parse(raw);
      router.replace(landingFor(u.role));
    } catch {
      router.replace('/login');
    }
  }, [router]);
  return <div style={{ minHeight: '100svh', background: 'var(--bg)' }} />;
}
