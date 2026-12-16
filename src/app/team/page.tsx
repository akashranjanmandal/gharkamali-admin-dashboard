'use client';
// Team & Roles (Super Admin). Staff accounts and their lifecycle — invite link
// (the person sets their own password), suspend / reactivate, resend invite,
// two-factor reset, sign-in history — plus custom roles and the per-role
// permission matrix (7 actions per module). Every rule is enforced on the
// server; changing a role or suspending signs the person out everywhere.
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { AccountsAPI } from '@/lib/commerceApi';
import { usePerms } from '@/lib/perms';

type PanelUser = {
  id: number; name: string; phone: string; email?: string; role: string; is_active: boolean; last_login?: string;
  account_status?: 'active' | 'suspended' | 'inactive' | 'invited'; suspended_at?: string; suspended_reason?: string;
  totp_enabled?: boolean; invite_expires_at?: string; password_changed_at?: string;
};
type Role = { key: string; label: string; description?: string; is_system: boolean; matrix: boolean; is_active: boolean; users: number };

const ROLE_DESC: Record<string, string> = {
  admin: 'Everything, including accounts, roles and settings',
  business: 'Everything except managing accounts and roles (users view-only)',
  supervisor: 'Field ops for their team: bookings, dispatch, visits, attendance',
  accounts: 'Payments, invoices, finance reports and exports',
  sales: 'Leads, follow-ups, customers and bookings',
  hr: 'Staff attendance, gardeners and supervisors',
};
const ACTION_LABEL: Record<string, string> = { view: 'View', create: 'Create', edit: 'Edit', delete: 'Delete', approve: 'Approve', export: 'Export', manage: 'Manage (all)' };
const STATUS_BADGE: Record<string, string> = { active: 'badge-green', suspended: 'badge-red', inactive: 'badge-gray', invited: 'badge-yellow' };
const MIN_PASSWORD = 8;

const fmtDT = (v?: string) => {
  if (!v) return 'Never';
  const d = new Date(String(v).replace(' ', 'T'));
  return isNaN(d.getTime()) ? String(v) : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export default function TeamPage() {
  const qc = useQueryClient();
  const { loaded, isSuperAdmin } = usePerms();
  const [tab, setTab] = useState<'users' | 'roles' | 'matrix'>('users');
  const [modal, setModal] = useState<'invite' | PanelUser | null>(null);
  const [form, setForm] = useState<any>({});
  const f = (k: string, v: any) => setForm((p: any) => ({ ...p, [k]: v }));
  const [inviteLink, setInviteLink] = useState<{ name: string; url: string; expires_at?: string } | null>(null);
  const [loginsFor, setLoginsFor] = useState<PanelUser | null>(null);
  const [roleModal, setRoleModal] = useState<(Partial<Role> & { isNew?: boolean }) | null>(null);

  const { data: usersData, isLoading } = useQuery({ queryKey: ['panel-users'], queryFn: AdminAPI.panelUsers, enabled: isSuperAdmin });
  const users: PanelUser[] = Array.isArray(usersData) ? (usersData as any) : [];
  const { data: rolesData } = useQuery({ queryKey: ['panel-roles'], queryFn: AccountsAPI.roles, enabled: isSuperAdmin });
  const roles: Role[] = Array.isArray(rolesData) ? (rolesData as any) : [];
  const roleLabel = (k: string) => roles.find((r) => r.key === k)?.label || k;
  const assignable = roles.filter((r) => r.is_active);

  const { data: cfg } = useQuery({ queryKey: ['rbac-config'], queryFn: AdminAPI.rbacConfig, enabled: isSuperAdmin });
  const catalog: { key: string; label: string }[] = (cfg as any)?.catalog || [];
  const matrixRoles: string[] = (cfg as any)?.roles || [];
  const actions: string[] = (cfg as any)?.actions || [];
  const [matrix, setMatrix] = useState<Record<string, Record<string, string[]>> | null>(null);
  useEffect(() => { if ((cfg as any)?.matrix && !matrix) setMatrix((cfg as any).matrix); }, [cfg, matrix]);

  const refreshUsers = () => qc.invalidateQueries({ queryKey: ['panel-users'] });
  const ok = (msg: string) => (r: any) => { toast.success(r?.message || msg); refreshUsers(); };
  const err = (e: any) => toast.error(e.message);

  const showInvite = (name: string, r: any) => {
    if (r?.invite_url) setInviteLink({ name, url: r.invite_url, expires_at: r.expires_at });
    else toast.error('Invite created, but the server returned no link (ADMIN_PANEL_URL not set).');
  };
  const inviteMut = useMutation({
    mutationFn: () => AccountsAPI.invite({ name: form.name.trim(), phone: form.phone, email: form.email || undefined, role: form.role }),
    onSuccess: (r: any) => { setModal(null); refreshUsers(); qc.invalidateQueries({ queryKey: ['panel-roles'] }); showInvite(form.name, r); },
    onError: err,
  });
  const updateMut = useMutation({
    mutationFn: (p: { id: number; body: any }) => AdminAPI.updatePanelUser(p.id, p.body),
    onSuccess: (r: any) => { ok('Saved')(r); setModal(null); qc.invalidateQueries({ queryKey: ['panel-roles'] }); },
    onError: err,
  });
  const reinviteMut = useMutation({ mutationFn: (u: PanelUser) => AccountsAPI.reinvite(u.id), onSuccess: (r: any, u) => { refreshUsers(); showInvite(u.name, r); }, onError: err });
  const suspendMut = useMutation({ mutationFn: (p: { id: number; reason: string }) => AccountsAPI.suspend(p.id, p.reason), onSuccess: ok('Suspended and signed out everywhere'), onError: err });
  const unsuspendMut = useMutation({ mutationFn: (id: number) => AccountsAPI.unsuspend(id), onSuccess: ok('Reactivated'), onError: err });
  const reset2faMut = useMutation({ mutationFn: (id: number) => AccountsAPI.reset2fa(id), onSuccess: ok('Two-factor reset. They sign in with the password and can set it up again.'), onError: err });

  const saveMatrixMut = useMutation({
    mutationFn: () => AdminAPI.saveRbacConfig(matrix),
    onSuccess: () => { toast.success('Permissions saved — applies within 30 seconds'); qc.invalidateQueries({ queryKey: ['rbac-config'] }); qc.invalidateQueries({ queryKey: ['rbac-me'] }); },
    onError: err,
  });
  const saveRoleMut = useMutation({
    mutationFn: () => (roleModal!.isNew
      ? AccountsAPI.createRole({ key: String(roleModal!.key || '').trim(), label: String(roleModal!.label || '').trim(), description: roleModal!.description || undefined })
      : AccountsAPI.updateRole(roleModal!.key!, { label: roleModal!.label, description: roleModal!.description ?? null })),
    onSuccess: () => {
      toast.success(roleModal!.isNew ? 'Role created. Give it permissions on the Role permissions tab.' : 'Role saved');
      setRoleModal(null); setMatrix(null);
      qc.invalidateQueries({ queryKey: ['panel-roles'] }); qc.invalidateQueries({ queryKey: ['rbac-config'] });
    },
    onError: err,
  });
  const roleActiveMut = useMutation({
    mutationFn: (r: Role) => AccountsAPI.updateRole(r.key, { is_active: !r.is_active }),
    onSuccess: () => { toast.success('Saved'); qc.invalidateQueries({ queryKey: ['panel-roles'] }); qc.invalidateQueries({ queryKey: ['rbac-config'] }); },
    onError: err,
  });

  const toggleCell = (role: string, module: string, action: string) => {
    setMatrix((prev) => {
      const next = JSON.parse(JSON.stringify(prev || {}));
      next[role] = next[role] || {};
      const acts: string[] = next[role][module] || [];
      next[role][module] = acts.includes(action) ? acts.filter((a: string) => a !== action) : [...acts, action];
      if (!next[role][module].length) delete next[role][module];
      return next;
    });
  };

  if (loaded && !isSuperAdmin) {
    return (
      <AdminLayout>
        <h1 className="page-title">Team &amp; Roles</h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginTop: 10 }}>Only the Super Admin can manage staff accounts, roles and permissions.</p>
      </AdminLayout>
    );
  }

  const openInvite = () => { setForm({ name: '', phone: '', email: '', role: 'sales' }); setModal('invite'); };
  const openEdit = (u: PanelUser) => { setForm({ name: u.name, email: u.email || '', role: u.role, password: '' }); setModal(u); };
  const editing = modal && modal !== 'invite' ? (modal as PanelUser) : null;

  return (
    <AdminLayout>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
        <div>
          <h1 className="page-title">Team &amp; Roles</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: 4 }}>Staff accounts, roles and what each role can do. Permissions are enforced on the server for every request.</p>
        </div>
        {tab === 'users' && <button className="btn btn-primary" onClick={openInvite}>+ Invite staff member</button>}
        {tab === 'roles' && <button className="btn btn-primary" onClick={() => setRoleModal({ isNew: true, key: '', label: '', description: '' })}>+ New role</button>}
        {tab === 'matrix' && <button className="btn btn-primary" onClick={() => saveMatrixMut.mutate()} disabled={saveMatrixMut.isPending || !matrix}>Save permissions</button>}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        <button className={`btn btn-sm ${tab === 'users' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('users')}>Staff accounts ({users.length})</button>
        <button className={`btn btn-sm ${tab === 'roles' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('roles')}>Roles ({roles.length})</button>
        <button className={`btn btn-sm ${tab === 'matrix' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('matrix')}>Role permissions</button>
      </div>

      {tab === 'users' && (
        <div className="card">
          <div className="table-wrap">
            <table className="admin-table">
              <thead><tr><th>Name</th><th>Phone</th><th>Role</th><th>Status</th><th>2FA</th><th>Last login</th><th></th></tr></thead>
              <tbody>
                {isLoading ? <tr><td colSpan={7} style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>Loading…</td></tr> :
                  users.map((u) => {
                    const st = u.account_status || (u.is_active ? 'active' : 'inactive');
                    return (
                      <tr key={u.id} style={{ opacity: st === 'inactive' ? 0.55 : 1 }}>
                        <td style={{ fontWeight: 600 }}>{u.name}{u.email ? <div style={{ fontWeight: 500, fontSize: '0.74rem', color: 'var(--text-muted)' }}>{u.email}</div> : null}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{u.phone}</td>
                        <td><span className="badge badge-outline">{roleLabel(u.role)}</span></td>
                        <td>
                          <span className={`badge badge-sm ${STATUS_BADGE[st] || 'badge-gray'}`}>{st}</span>
                          {st === 'suspended' && u.suspended_reason && <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{u.suspended_reason}</div>}
                          {st === 'invited' && u.invite_expires_at && <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>link until {fmtDT(u.invite_expires_at)}</div>}
                        </td>
                        <td>{u.totp_enabled ? <span className="badge badge-sm badge-green">on</span> : <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>off</span>}</td>
                        <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '0.8rem' }}>{fmtDT(u.last_login)}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button className="btn btn-xs btn-outline" onClick={() => openEdit(u)}>Edit</button>{' '}
                          <button className="btn btn-xs btn-ghost" onClick={() => setLoginsFor(u)}>Sign-ins</button>{' '}
                          {st === 'invited' && <button className="btn btn-xs btn-ghost" disabled={reinviteMut.isPending} onClick={() => reinviteMut.mutate(u)}>New invite link</button>}
                          {st === 'active' && <button className="btn btn-xs btn-ghost" disabled={reinviteMut.isPending} title="A link so they can set a new password" onClick={() => window.confirm(`Create a new set-password link for ${u.name}?`) && reinviteMut.mutate(u)}>Reset link</button>}
                          {u.totp_enabled && <button className="btn btn-xs btn-ghost" onClick={() => window.confirm(`Reset two-factor for ${u.name}? Use this when they lost their phone.`) && reset2faMut.mutate(u.id)}>Reset 2FA</button>}
                          {st === 'active' && <button className="btn btn-xs btn-danger" onClick={() => { const reason = window.prompt(`Suspend ${u.name}? They are signed out at once and cannot sign in.\n\nReason:`); if (reason && reason.trim().length >= 3) suspendMut.mutate({ id: u.id, reason: reason.trim() }); }}>Suspend</button>}
                          {st === 'suspended' && <button className="btn btn-xs btn-primary" onClick={() => unsuspendMut.mutate(u.id)}>Reactivate</button>}
                          {st === 'inactive' && <button className="btn btn-xs btn-primary" onClick={() => updateMut.mutate({ id: u.id, body: { is_active: true } })}>Reactivate</button>}
                          {st !== 'inactive' && <button className="btn btn-xs btn-ghost" style={{ color: 'var(--error)' }} onClick={() => window.confirm(`Deactivate ${u.name} permanently (leaver)? Their history stays.`) && updateMut.mutate({ id: u.id, body: { is_active: false } })}>Deactivate</button>}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'roles' && (
        <div className="card">
          <div className="table-wrap">
            <table className="admin-table">
              <thead><tr><th>Role</th><th>Key</th><th>What it is for</th><th>Permissions</th><th>People</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {roles.map((r) => (
                  <tr key={r.key} style={{ opacity: r.is_active ? 1 : 0.55 }}>
                    <td style={{ fontWeight: 600 }}>{r.label}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.78rem' }}>{r.key}</td>
                    <td style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>{r.description || ROLE_DESC[r.key] || '—'}</td>
                    <td style={{ fontSize: '0.75rem' }}>{r.matrix ? 'Set in the matrix' : 'Fixed (built in)'}</td>
                    <td>{r.users}</td>
                    <td><span className={`badge badge-sm ${r.is_active ? 'badge-green' : 'badge-gray'}`}>{r.is_active ? 'active' : 'off'}</span></td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {!r.is_system && <button className="btn btn-xs btn-ghost" onClick={() => setRoleModal({ ...r })}>Edit</button>}
                      {!r.is_system && <button className="btn btn-xs btn-ghost" onClick={() => roleActiveMut.mutate(r)}>{r.is_active ? 'Turn off' : 'Turn on'}</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'matrix' && (
        <>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
            <strong>View</strong> opens a section; <strong>Create / Edit / Delete</strong> change records; <strong>Approve</strong> decides requests (never your own);
            <strong> Export</strong> allows downloads; <strong>Manage</strong> grants all of them. Super Admin, Business Manager and Operations have fixed access and are not listed.
          </p>
          {matrix && matrixRoles.map((role) => (
            <div key={role} className="card" style={{ padding: 18, marginBottom: 16 }}>
              <div style={{ marginBottom: 10 }}>
                <span className="badge badge-outline" style={{ fontWeight: 600 }}>{roleLabel(role)}</span>
                <span style={{ marginLeft: 10, fontSize: '0.78rem', color: 'var(--text-muted)' }}>{roles.find((r) => r.key === role)?.description || ROLE_DESC[role] || ''}</span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', fontSize: '0.8rem', minWidth: 640 }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left', padding: '6px 10px', fontSize: '0.66rem', color: 'var(--text-muted)' }}>Section</th>
                      {actions.map((a) => <th key={a} style={{ padding: '6px 10px', fontSize: '0.66rem', color: 'var(--text-muted)' }}>{ACTION_LABEL[a] || a}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {catalog.map((mod) => {
                      const acts: string[] = matrix[role]?.[mod.key] || [];
                      return (
                        <tr key={mod.key} style={{ borderTop: '1px solid var(--border)' }}>
                          <td style={{ padding: '7px 10px', fontWeight: 600 }}>{mod.label}</td>
                          {actions.map((a) => (
                            <td key={a} style={{ padding: '7px 10px', textAlign: 'center' }}>
                              <input type="checkbox" checked={acts.includes(a)} onChange={() => toggleCell(role, mod.key, a)} style={{ width: 16, height: 16, accentColor: 'var(--forest)', cursor: 'pointer' }} />
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>
      )}

      {modal && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="modal-header"><h3>{editing ? `Edit ${editing.name}` : 'Invite a staff member'}</h3><button className="modal-close" aria-label="Close" onClick={() => setModal(null)}>✕</button></div>
            <div className="modal-body">
              <div className="form-group"><label>Name *</label><input className="input" value={form.name || ''} onChange={(e) => f('name', e.target.value)} /></div>
              {!editing && <div className="form-group"><label>Mobile number (login ID) *</label><input className="input" inputMode="numeric" maxLength={10} value={form.phone || ''} onChange={(e) => f('phone', e.target.value.replace(/\D/g, '').slice(0, 10))} /></div>}
              <div className="form-group"><label>Email (optional)</label><input className="input" value={form.email || ''} onChange={(e) => f('email', e.target.value)} /></div>
              <div className="form-group">
                <label>Role *</label>
                <select className="input" value={form.role || ''} onChange={(e) => f('role', e.target.value)}>
                  {assignable.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                </select>
                <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4 }}>{roles.find((r) => r.key === form.role)?.description || ROLE_DESC[form.role]}</p>
              </div>
              {editing ? (
                <div className="form-group">
                  <label>Set a new password (optional — a reset link is safer)</label>
                  <input className="input" type="text" value={form.password || ''} onChange={(e) => f('password', e.target.value)} placeholder={`min ${MIN_PASSWORD} characters`} />
                  {editing.role !== form.role && <p style={{ fontSize: '0.72rem', color: '#92400e', marginTop: 4 }}>Changing the role signs them out everywhere.</p>}
                </div>
              ) : (
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>You get a one-time link to send them (WhatsApp / email). They open it and set their own password.</p>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setModal(null)}>Cancel</button>
              {editing ? (
                <button className="btn btn-primary" disabled={updateMut.isPending || !form.name?.trim() || (!!form.password && form.password.length < MIN_PASSWORD)}
                  onClick={() => updateMut.mutate({ id: editing.id, body: { name: form.name, email: form.email, role: form.role, ...(form.password ? { password: form.password } : {}) } })}>Save changes</button>
              ) : (
                <button className="btn btn-primary" disabled={inviteMut.isPending || !form.name?.trim() || !/^\d{10}$/.test(form.phone || '') || !form.role} onClick={() => inviteMut.mutate()}>
                  {inviteMut.isPending ? 'Creating…' : 'Create & get invite link'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {inviteLink && (
        <div className="modal-overlay" onClick={() => setInviteLink(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="modal-header"><h3>Invite link for {inviteLink.name}</h3><button className="modal-close" aria-label="Close" onClick={() => setInviteLink(null)}>✕</button></div>
            <div className="modal-body">
              <p style={{ fontSize: '0.82rem', marginBottom: 8 }}>Send this link to them privately. It works once{inviteLink.expires_at ? ` and expires ${fmtDT(inviteLink.expires_at)}` : ''}. It is not shown again.</p>
              <div style={{ fontFamily: 'monospace', fontSize: '0.78rem', background: 'var(--bg)', padding: 10, borderRadius: 10, wordBreak: 'break-all' }}>{inviteLink.url}</div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-primary" onClick={() => navigator.clipboard?.writeText(inviteLink.url).then(() => toast.success('Link copied'))}>Copy link</button>
              <button className="btn btn-ghost" onClick={() => setInviteLink(null)}>Done</button>
            </div>
          </div>
        </div>
      )}

      {loginsFor && <LoginHistory user={loginsFor} onClose={() => setLoginsFor(null)} />}

      {roleModal && (
        <div className="modal-overlay" onClick={() => setRoleModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="modal-header"><h3>{roleModal.isNew ? 'New role' : `Edit ${roleModal.label}`}</h3><button className="modal-close" aria-label="Close" onClick={() => setRoleModal(null)}>✕</button></div>
            <div className="modal-body">
              {roleModal.isNew && (
                <div className="form-group">
                  <label>Key (lowercase, cannot change later)</label>
                  <input className="input" value={roleModal.key || ''} onChange={(e) => setRoleModal({ ...roleModal, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })} style={{ fontFamily: 'monospace' }} placeholder="e.g. marketing" />
                </div>
              )}
              <div className="form-group"><label>Name</label><input className="input" value={roleModal.label || ''} onChange={(e) => setRoleModal({ ...roleModal, label: e.target.value })} /></div>
              <div className="form-group"><label>What it is for</label><input className="input" value={roleModal.description || ''} onChange={(e) => setRoleModal({ ...roleModal, description: e.target.value })} /></div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setRoleModal(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={saveRoleMut.isPending || !String(roleModal.label || '').trim() || (!!roleModal.isNew && !/^[a-z][a-z0-9_]{2,29}$/.test(String(roleModal.key || '')))} onClick={() => saveRoleMut.mutate()}>Save</button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

function LoginHistory({ user, onClose }: { user: PanelUser; onClose: () => void }) {
  const { data } = useQuery({ queryKey: ['panel-user-logins', user.id], queryFn: () => AccountsAPI.logins(user.id, 100) });
  const rows: any[] = Array.isArray(data) ? data : [];
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 720, width: '95vw' }}>
        <div className="modal-header"><h3>Sign-ins — {user.name}</h3><button className="modal-close" aria-label="Close" onClick={onClose}>✕</button></div>
        <div className="modal-body" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
          <table className="admin-table" style={{ fontSize: '0.78rem' }}>
            <thead><tr><th>When</th><th>Result</th><th>IP</th><th>Device</th></tr></thead>
            <tbody>
              {!rows.length ? <tr><td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>No sign-ins recorded</td></tr> :
                rows.map((r: any) => (
                  <tr key={r.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDT(r.created_at || r.createdAt)}</td>
                    <td><span className={`badge badge-sm ${r.outcome === 'success' ? 'badge-green' : 'badge-red'}`}>{r.outcome || r.action}</span>{r.outcome !== 'success' && r.body?.code ? <span style={{ marginLeft: 6, color: 'var(--text-muted)' }}>{r.body.code}</span> : null}</td>
                    <td style={{ fontFamily: 'monospace' }}>{r.ip || '—'}</td>
                    <td style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-muted)' }} title={r.user_agent}>{r.user_agent || '—'}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
