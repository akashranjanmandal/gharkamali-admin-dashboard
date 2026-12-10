'use client';
// Header check-in / check-out pill — shown to every panel user (all roles).
// One attendance row per IST day; the Super Admin and business managers see
// everyone's records on the Staff Attendance page.
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AdminAPI } from '@/lib/api';

type TodayRow = { check_in?: string | null; check_out?: string | null } | null;

const fmtT = (v?: string | null) =>
  v ? new Date(v).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '';

export default function CheckInButton() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['my-attendance'], queryFn: AdminAPI.myAttendance, refetchInterval: 5 * 60_000, retry: 1 });
  const today = (data as any)?.today as TodayRow;
  const done = () => qc.invalidateQueries({ queryKey: ['my-attendance'] });
  const inMut = useMutation({ mutationFn: AdminAPI.checkIn, onSuccess: () => { toast.success('Checked in — have a great day!'); done(); }, onError: (e: any) => toast.error(e.message) });
  const outMut = useMutation({ mutationFn: AdminAPI.checkOut, onSuccess: () => { toast.success('Checked out!'); done(); }, onError: (e: any) => toast.error(e.message) });

  if (data === undefined) return null; // first load — don't flash the wrong state

  const pill: React.CSSProperties = {
    padding: '6px 14px', borderRadius: 99, fontSize: '0.78rem', fontWeight: 700,
    fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', whiteSpace: 'nowrap',
  };

  if (!today?.check_in) {
    return (
      <button onClick={() => inMut.mutate()} disabled={inMut.isPending}
        title="Mark your attendance for today"
        style={{ ...pill, border: 'none', background: 'var(--forest, #15803d)', color: '#fff', opacity: inMut.isPending ? 0.7 : 1 }}>
        <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#bbf7d0', flexShrink: 0 }} />
        {inMut.isPending ? 'Checking in…' : 'Check in'}
      </button>
    );
  }
  if (!today.check_out) {
    return (
      <button onClick={() => outMut.mutate()} disabled={outMut.isPending}
        title={`Checked in at ${fmtT(today.check_in)} — click when you're done for the day`}
        style={{ ...pill, border: '1.5px solid rgba(180,83,9,0.35)', background: 'rgba(180,83,9,0.08)', color: '#b45309', opacity: outMut.isPending ? 0.7 : 1 }}>
        <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#b45309', flexShrink: 0 }} />
        In {fmtT(today.check_in)} · {outMut.isPending ? '…' : 'Check out'}
      </button>
    );
  }
  return (
    <button onClick={() => outMut.mutate()} disabled={outMut.isPending}
      title="Done for today — click to update your check-out time"
      style={{ ...pill, border: '1.5px solid var(--border)', background: 'transparent', color: 'var(--text-muted)' }}>
      ✓ {fmtT(today.check_in)} – {fmtT(today.check_out)}
    </button>
  );
}
