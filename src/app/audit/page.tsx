'use client';
// Audit log — every change, export and sign-in from the admin panel: who, what,
// when, from where, the outcome, and the before / after values the server
// recorded. Append-only. Quick filters for sign-ins (module "auth") and exports.
import { Fragment, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { MODULES } from '@/lib/perms';

type Log = {
  id: number; actor_id?: number; actor_name?: string; actor_role?: string;
  method: string; path: string; module: string; action: string; outcome?: string; status_code?: number;
  entity_type?: string; entity_id?: number | string; before_value?: any; after_value?: any;
  body?: string; ip?: string; user_agent?: string; created_at?: string; createdAt?: string;
};

const fmtDT = (v?: string) => {
  if (!v) return '—';
  const d = new Date(String(v).replace(' ', 'T'));
  return isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};
const pretty = (v: any) => {
  if (v == null || v === '') return null;
  if (typeof v === 'string') { try { return JSON.stringify(JSON.parse(v), null, 2); } catch { return v; } }
  return JSON.stringify(v, null, 2);
};
const ACTIONS = ['', 'view', 'create', 'edit', 'delete', 'approve', 'export', 'manage', 'login'];
const EMPTY = { module: '', action: '', outcome: '', actor_id: '', entity_type: '', entity_id: '', from: '', to: '' };

export default function AuditPage() {
  const [f, setF] = useState(EMPTY);
  const set = (k: keyof typeof EMPTY, v: string) => setF((p) => ({ ...p, [k]: v }));
  const [expanded, setExpanded] = useState<number | null>(null);
  const params: any = { limit: 300 };
  for (const [k, v] of Object.entries(f)) if (v) params[k] = v;
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['audit-logs', params],
    queryFn: () => AdminAPI.auditLogs(params),
    refetchInterval: 60_000,
  });
  const logs: Log[] = Array.isArray(data) ? (data as any) : [];
  const moduleKeys = Array.from(new Set(['auth', ...Object.keys(MODULES), ...logs.map((l) => l.module).filter(Boolean)])).sort();

  return (
    <AdminLayout>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
        <div>
          <h1 className="page-title">Audit Logs</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: 4 }}>
            Every change, export and sign-in from the admin panel — who, what, when, from where. Append-only; nobody can edit this.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className={`btn btn-sm ${f.module === 'auth' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setF({ ...EMPTY, module: f.module === 'auth' ? '' : 'auth' })}>Sign-ins</button>
          <button className={`btn btn-sm ${f.action === 'export' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setF({ ...EMPTY, action: f.action === 'export' ? '' : 'export' })}>Exports</button>
          <button className={`btn btn-sm ${f.outcome === 'rejected' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setF({ ...EMPTY, outcome: f.outcome === 'rejected' ? '' : 'rejected' })}>Refused</button>
          <button className="btn btn-sm btn-outline" onClick={() => refetch()} disabled={isFetching}>Refresh</button>
        </div>
      </div>

      <div className="card" style={{ padding: 12, marginBottom: 14, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="input" style={{ width: 170 }} value={f.module} onChange={(e) => set('module', e.target.value)}>
          <option value="">All sections</option>
          {moduleKeys.map((m) => <option key={m} value={m}>{m === 'auth' ? 'Sign-ins (auth)' : (MODULES as any)[m] || m}</option>)}
        </select>
        <select className="input" style={{ width: 130 }} value={f.action} onChange={(e) => set('action', e.target.value)}>
          {ACTIONS.map((a) => <option key={a} value={a}>{a || 'All actions'}</option>)}
        </select>
        <select className="input" style={{ width: 130 }} value={f.outcome} onChange={(e) => set('outcome', e.target.value)}>
          <option value="">All outcomes</option>{['success', 'rejected', 'failed', 'pending_approval'].map((o) => <option key={o} value={o}>{o.replace('_', ' ')}</option>)}
        </select>
        <input className="input" style={{ width: 110 }} placeholder="Actor id" value={f.actor_id} onChange={(e) => set('actor_id', e.target.value.replace(/\D/g, ''))} />
        <input className="input" style={{ width: 130 }} placeholder="Record type" value={f.entity_type} onChange={(e) => set('entity_type', e.target.value.trim())} />
        <input className="input" style={{ width: 100 }} placeholder="Record id" value={f.entity_id} onChange={(e) => set('entity_id', e.target.value.trim())} />
        <input className="input" type="date" style={{ width: 145 }} value={f.from} onChange={(e) => set('from', e.target.value)} />
        <input className="input" type="date" style={{ width: 145 }} value={f.to} onChange={(e) => set('to', e.target.value)} />
        <button className="btn btn-sm btn-ghost" onClick={() => setF(EMPTY)}>Clear</button>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="admin-table" style={{ fontSize: '0.8rem' }}>
            <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Outcome</th><th>Section</th><th>Record</th><th>Request</th><th>IP</th></tr></thead>
            <tbody>
              {isLoading ? <tr><td colSpan={8} style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>Loading…</td></tr> :
                logs.length === 0 ? <tr><td colSpan={8} style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>No entries match</td></tr> :
                logs.map((l) => {
                  const detail = expanded === l.id;
                  const before = pretty(l.before_value); const after = pretty(l.after_value); const body = pretty(l.body);
                  return (
                    <Fragment key={l.id}>
                      <tr onClick={() => setExpanded(detail ? null : l.id)} style={{ cursor: 'pointer', verticalAlign: 'top' }}>
                        <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>{fmtDT(l.created_at || l.createdAt)}</td>
                        <td style={{ whiteSpace: 'nowrap' }}><strong>{l.actor_name || (l.actor_id ? `#${l.actor_id}` : '—')}</strong><span style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}> · {l.actor_role}</span></td>
                        <td><span className={`badge badge-sm ${l.action === 'export' ? 'badge-blue' : l.method === 'DELETE' ? 'badge-red' : 'badge-gray'}`}>{l.action}</span> <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{l.method}</span></td>
                        <td>{l.outcome ? <span className={`badge badge-sm ${l.outcome === 'success' ? 'badge-green' : l.outcome === 'pending_approval' ? 'badge-yellow' : 'badge-red'}`}>{l.outcome.replace('_', ' ')}</span> : '—'}{l.status_code ? <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}> {l.status_code}</span> : null}</td>
                        <td>{(MODULES as any)[l.module] || l.module}</td>
                        <td style={{ fontSize: '0.75rem' }}>{l.entity_type ? `${l.entity_type} #${l.entity_id ?? ''}` : '—'}</td>
                        <td style={{ maxWidth: 360 }}><div style={{ fontFamily: 'monospace', fontSize: '0.72rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.path}</div></td>
                        <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '0.72rem' }}>{l.ip || '—'}</td>
                      </tr>
                      {detail && (
                        <tr>
                          <td colSpan={8} style={{ background: 'var(--bg)' }}>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
                              {before && <Block title="Before" text={before} />}
                              {after && <Block title="After" text={after} />}
                              {body && <Block title="Request body (secrets removed)" text={body} />}
                            </div>
                            {l.user_agent && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 6 }}>{l.user_agent}</div>}
                            {!before && !after && !body && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>No details recorded</div>}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}

function Block({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <div style={{ fontSize: '0.66rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>{title}</div>
      <pre style={{ background: '#fff', borderRadius: 8, padding: 10, fontSize: '0.7rem', whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 240, overflowY: 'auto', margin: 0 }}>{text}</pre>
    </div>
  );
}
