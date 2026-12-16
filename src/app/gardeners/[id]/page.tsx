'use client';
import { useState, useEffect } from 'react';
import AdminLayout from '@/components/AdminLayout';
import { AdminAPI } from '@/lib/api';
import { useParams, useRouter } from 'next/navigation';
import toast from 'react-hot-toast';

export default function GardenerDetailPage() {
  const params = useParams();
  const router = useRouter();
  const gardenerId = Number(params.id);
  const [gardener, setGardener] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'overview' | 'bookings' | 'zones' | 'bank' | 'documents'>('overview');
  const [zones, setZones] = useState<any[]>([]);
  const [allZones, setAllZones] = useState<any[]>([]);
  const [bankEditing, setBankEditing] = useState(false);
  const [bankData, setBankData] = useState({ bank_account: '', bank_ifsc: '', bank_name: '' });
  const [docs, setDocs] = useState<any[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [notesInput, setNotesInput] = useState<Record<number, string>>({});

  const loadDocs = async () => {
    setDocsLoading(true);
    try {
      const d = await AdminAPI.gardenerDocuments(gardenerId).catch(() => []);
      setDocs(Array.isArray(d) ? d : []);
    } finally { setDocsLoading(false); }
  };

  useEffect(() => {
    if (!gardenerId) return;
    (async () => {
      setLoading(true);
      try {
        const [g, z, az] = await Promise.all([
          AdminAPI.gardenerDetail(gardenerId),
          AdminAPI.gardenerZones(gardenerId).catch(() => []),
          AdminAPI.geofences().catch(() => []),
        ]);
        setGardener(g);
        setZones(Array.isArray(z) ? z : []);
        setAllZones(Array.isArray(az) ? az : []);
        if (g?.gardenerProfile) {
          setBankData({
            bank_account: g.gardenerProfile.bank_account || '',
            bank_ifsc: g.gardenerProfile.bank_ifsc || '',
            bank_name: g.gardenerProfile.bank_name || '',
          });
        }
      } catch { toast.error('Failed to load gardener'); }
      setLoading(false);
    })();
  }, [gardenerId]);

  useEffect(() => {
    if (tab === 'documents') loadDocs();
  }, [tab]);

  const [selectedZones, setSelectedZones] = useState<number[]>([]);

  useEffect(() => {
    setSelectedZones(zones.map((z: any) => z.geofence_id || z.id));
  }, [zones]);

  const saveZones = async () => {
    try {
      await AdminAPI.assignGardenerZone(gardenerId, selectedZones);
      toast.success('Zones updated');
      const z = await AdminAPI.gardenerZones(gardenerId).catch(() => []);
      setZones(Array.isArray(z) ? z : []);
    } catch { toast.error('Failed to update zones'); }
  };

  const removeZone = async (geofenceId: number) => {
    try {
      await AdminAPI.removeGardenerZone(gardenerId, geofenceId);
      toast.success('Geofence removed');
      const z = await AdminAPI.gardenerZones(gardenerId).catch(() => []);
      setZones(Array.isArray(z) ? z : []);
    } catch { toast.error('Failed to remove zone'); }
  };

  const saveBankDetails = async () => {
    try {
      await AdminAPI.updateGardener(gardenerId, bankData);
      toast.success('Bank details updated');
      setBankEditing(false);
    } catch { toast.error('Failed to update bank details'); }
  };

  if (loading) return <AdminLayout><div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)' }}>Loading gardener...</div></AdminLayout>;
  if (!gardener) return <AdminLayout><div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)' }}>Gardener not found</div></AdminLayout>;

  const profile = gardener.gardenerProfile || {};

  return (
    <AdminLayout>
      <button onClick={() => router.back()} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '0.85rem', marginBottom: '1rem', padding: 0 }}>
        ← Back to Gardeners
      </button>

      {/* Header */}
      <div style={{ background: 'var(--card-bg)', borderRadius: '0.75rem', border: '1px solid var(--border)', padding: '1.5rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div style={{ width: '60px', height: '60px', borderRadius: '50%', background: 'var(--forest)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem', color: '#fff', fontWeight: 600 }}>
              {gardener.name?.[0]?.toUpperCase() || 'G'}
            </div>
            <div>
              <h1 style={{ fontSize: '1.3rem', fontWeight: 600, color: 'var(--text)' }}>{gardener.name}</h1>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>{gardener.phone} • {gardener.city || 'No city'}</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <span style={{ padding: '4px 12px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: 600, background: profile.is_available ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)', color: profile.is_available ? '#22c55e' : '#ef4444' }}>
              {profile.is_available ? 'Available' : 'Unavailable'}
            </span>
            <span style={{ padding: '4px 12px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: 600, background: gardener.is_approved ? 'rgba(34,197,94,0.15)' : 'rgba(234,179,8,0.15)', color: gardener.is_approved ? '#22c55e' : '#eab308' }}>
              {gardener.is_approved ? '✓ Approved' : 'Pending'}
            </span>
          </div>
        </div>

        {/* KPIs */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '1rem', marginTop: '1.25rem' }}>
          {[
            { label: 'Rating', value: profile.rating ? `${Number(profile.rating).toFixed(1)} ★` : 'N/A' },
            { label: 'Total Jobs', value: profile.total_jobs || 0 },
            { label: 'Completed', value: profile.completed_jobs || 0 },
            { label: 'Cancelled', value: profile.cancelled_jobs || 0 },
            { label: 'Earnings', value: `₹${Number(profile.total_earnings || 0).toLocaleString()}` },
            { label: 'Experience', value: profile.experience_years ? `${profile.experience_years} yrs` : 'N/A' },
          ].map(({ label, value }) => (
            <div key={label} style={{ textAlign: 'center', padding: '0.75rem', borderRadius: '0.5rem', background: 'var(--bg)' }}>
              <div style={{ fontSize: '1.1rem', fontWeight: 600 }}>{value}</div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>{label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        {(['overview', 'zones', 'bank', 'documents'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)} style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', border: tab === t ? 'none' : '1px solid var(--border)', background: tab === t ? 'var(--forest)' : 'var(--card-bg)', color: tab === t ? '#fff' : 'var(--text)', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600, textTransform: 'capitalize' }}>
            {t === 'bank' ? 'Bank Details' : t === 'documents' ? 'KYC Documents' : t}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tab === 'overview' && (
        <div style={{ background: 'var(--card-bg)', borderRadius: '0.75rem', border: '1px solid var(--border)', padding: '1.25rem' }}>
          <h3 style={{ fontWeight: 600, color: 'var(--text)', marginBottom: '0.75rem' }}>Profile Details</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.85rem' }}>
            <div><span style={{ color: 'var(--text-secondary)' }}>Specialization:</span> <span style={{ color: 'var(--text)', fontWeight: 500 }}>{profile.specialization || 'General'}</span></div>
            <div><span style={{ color: 'var(--text-secondary)' }}>Aadhar:</span> <span style={{ color: 'var(--text)', fontWeight: 500 }}>{profile.aadhar_number || '—'}</span></div>
            <div><span style={{ color: 'var(--text-secondary)' }}>Address:</span> <span style={{ color: 'var(--text)', fontWeight: 500 }}>{profile.address || gardener.address || '—'}</span></div>
            <div><span style={{ color: 'var(--text-secondary)' }}>Joined:</span> <span style={{ color: 'var(--text)', fontWeight: 500 }}>{new Date(gardener.created_at ?? gardener.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
            <div><span style={{ color: 'var(--text-secondary)' }}>Supervisor:</span> <span style={{ color: 'var(--text)', fontWeight: 500 }}>{profile.supervisor?.name || 'Unassigned'}</span></div>
            <div><span style={{ color: 'var(--text-secondary)' }}>Bio:</span> <span style={{ color: 'var(--text)', fontWeight: 500 }}>{profile.bio || '—'}</span></div>
          </div>
        </div>
      )}

      {tab === 'zones' && (
        <div style={{ background: 'var(--card-bg)', borderRadius: '0.75rem', border: '1px solid var(--border)', padding: '1.25rem' }}>
          <h3 style={{ fontWeight: 600, color: 'var(--text)', marginBottom: '0.75rem' }}>Assigned Zones</h3>
          {zones.length === 0 ? (
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>No zones assigned yet</p>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
              {zones.map((z: any) => (
                <span key={z.id || z.geofence_id} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.4rem 0.8rem', borderRadius: '20px', background: 'rgba(59,130,246,0.1)', color: '#3b82f6', fontSize: '0.8rem', fontWeight: 600 }}>
                  {z.geofence?.name || z.name || `Geofence ${z.geofence_id}`}
                  <button onClick={() => removeZone(z.geofence_id || z.id)} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '0.9rem', padding: 0, lineHeight: 1 }}>×</button>
                </span>
              ))}
            </div>
          )}
          <h4 style={{ fontWeight: 600, color: 'var(--text)', fontSize: '0.85rem', marginTop: '1rem', marginBottom: '0.5rem' }}>Assigned Zones</h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
            {zones.map((z: any) => (
              <span key={z.id || z.geofence_id} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.4rem 0.8rem', borderRadius: '20px', background: 'rgba(59,130,246,0.1)', color: '#3b82f6', fontSize: '0.8rem', fontWeight: 600 }}>
                {z.geofence?.name || z.name || `Geofence ${z.geofence_id}`}
              </span>
            ))}
          </div>
          <h4 style={{ fontWeight: 600, color: 'var(--text)', fontSize: '0.85rem', marginBottom: '0.5rem' }}>Manage Zones</h4>
          <div style={{ display: 'grid', gap: '0.5rem', marginBottom: '1rem' }}>
            {allZones.map((az: any) => (
              <label key={az.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={selectedZones.includes(az.id)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedZones(prev => [...prev, az.id]);
                    } else {
                      setSelectedZones(prev => prev.filter(id => id !== az.id));
                    }
                  }}
                />
                {az.name}
              </label>
            ))}
          </div>
          <button onClick={saveZones} style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', border: 'none', background: '#22c55e', color: '#fff', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>Save Zones</button>
        </div>
      )}

      {tab === 'bank' && (
        <div style={{ background: 'var(--card-bg)', borderRadius: '0.75rem', border: '1px solid var(--border)', padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3 style={{ fontWeight: 600, color: 'var(--text)' }}>Bank Details</h3>
            {!bankEditing && (
              <button onClick={() => setBankEditing(true)} style={{ padding: '0.4rem 0.8rem', borderRadius: '0.5rem', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', cursor: 'pointer', fontSize: '0.8rem' }}>Edit</button>
            )}
          </div>
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {[
              { label: 'Bank Name', key: 'bank_name' as const },
              { label: 'Account Number', key: 'bank_account' as const },
              { label: 'IFSC Code', key: 'bank_ifsc' as const },
            ].map(({ label, key }) => (
              <div key={key}>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>{label}</label>
                {bankEditing ? (
                  <input type="text" value={bankData[key]} onChange={(e) => setBankData(prev => ({ ...prev, [key]: e.target.value }))} style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '0.5rem', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: '0.85rem' }} />
                ) : (
                  <p style={{ color: 'var(--text)', fontSize: '0.9rem', fontFamily: key === 'bank_ifsc' ? 'monospace' : 'inherit' }}>{bankData[key] || '—'}</p>
                )}
              </div>
            ))}
          </div>
          {bankEditing && (
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
              <button onClick={saveBankDetails} style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', border: 'none', background: '#22c55e', color: '#fff', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>Save</button>
              <button onClick={() => setBankEditing(false)} style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', cursor: 'pointer', fontSize: '0.85rem' }}>Cancel</button>
            </div>
          )}
        </div>
      )}

      {tab === 'documents' && (
        <div style={{ background: 'var(--card-bg)', borderRadius: '0.75rem', border: '1px solid var(--border)', padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
            <h3 style={{ fontWeight: 600, color: 'var(--text)' }}>KYC Documents</h3>
            <button onClick={loadDocs} style={{ padding: '0.35rem 0.8rem', borderRadius: '0.5rem', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', cursor: 'pointer', fontSize: '0.8rem' }}>↻ Refresh</button>
          </div>

          {docsLoading ? (
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Loading documents…</p>
          ) : docs.length === 0 ? (
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>No documents uploaded yet.</p>
          ) : (
            <div style={{ display: 'grid', gap: '1.25rem' }}>
              {(['aadhaar', 'pan', 'passbook', 'cancelled_cheque'] as const).map(type => {
                const doc = docs.find((d: any) => d.doc_type === type);
                const docLabels: Record<string, string> = { aadhaar: 'Aadhaar Card', pan: 'PAN Card', passbook: 'Bank Passbook', cancelled_cheque: 'Cancelled Cheque' };
                const statusColors: Record<string, { bg: string; text: string }> = {
                  verified: { bg: 'rgba(34,197,94,0.12)', text: '#22c55e' },
                  rejected: { bg: 'rgba(239,68,68,0.12)', text: '#ef4444' },
                  pending:  { bg: 'rgba(234,179,8,0.12)',  text: '#eab308' },
                };
                const sc = statusColors[doc?.status || 'pending'];

                return (
                  <div key={type} style={{ display: 'flex', gap: '1rem', padding: '1rem', borderRadius: '0.5rem', border: '1px solid var(--border)', background: 'var(--bg)', alignItems: 'flex-start' }}>
                    {/* Thumbnail */}
                    <div style={{ flexShrink: 0 }}>
                      {doc ? (
                        <img
                          src={doc.image_url}
                          alt={docLabels[type]}
                          onClick={() => setPreviewUrl(doc.image_url)}
                          style={{ width: '90px', height: '70px', objectFit: 'cover', borderRadius: '0.4rem', border: '1px solid var(--border)', cursor: 'zoom-in' }}
                        />
                      ) : (
                        <div style={{ width: '90px', height: '70px', borderRadius: '0.4rem', border: '1px dashed var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '0.75rem' }}>No file</div>
                      )}
                    </div>

                    {/* Info */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, color: 'var(--text)', fontSize: '0.9rem', marginBottom: '0.25rem' }}>{docLabels[type]}</div>
                      {doc ? (
                        <>
                          <span style={{ display: 'inline-block', padding: '2px 10px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: 600, background: sc.bg, color: sc.text, marginBottom: '0.5rem', textTransform: 'capitalize' }}>
                            {doc.status || 'pending'}
                          </span>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
                            Uploaded: {new Date(doc.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                          </div>
                          {/* Admin notes input */}
                          <textarea
                            placeholder="Add note (optional)…"
                            value={notesInput[doc.id] ?? (doc.admin_notes || '')}
                            onChange={e => setNotesInput(prev => ({ ...prev, [doc.id]: e.target.value }))}
                            rows={2}
                            style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '0.4rem', border: '1px solid var(--border)', background: 'var(--card-bg)', color: 'var(--text)', fontSize: '0.8rem', resize: 'vertical', marginBottom: '0.5rem' }}
                          />
                          {/* Action buttons */}
                          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <button
                              onClick={async () => {
                                try {
                                  await AdminAPI.updateDocumentStatus(gardenerId, doc.id, 'verified', notesInput[doc.id]);
                                  toast.success('Document verified');
                                  loadDocs();
                                } catch { toast.error('Failed to update'); }
                              }}
                              disabled={doc.status === 'verified'}
                              style={{ padding: '0.35rem 0.8rem', borderRadius: '0.4rem', border: 'none', background: doc.status === 'verified' ? 'var(--border)' : '#22c55e', color: doc.status === 'verified' ? 'var(--text-secondary)' : '#fff', cursor: doc.status === 'verified' ? 'default' : 'pointer', fontSize: '0.8rem', fontWeight: 600 }}
                            >
                              ✓ Verify
                            </button>
                            <button
                              onClick={async () => {
                                try {
                                  await AdminAPI.updateDocumentStatus(gardenerId, doc.id, 'rejected', notesInput[doc.id]);
                                  toast.success('Document rejected');
                                  loadDocs();
                                } catch { toast.error('Failed to update'); }
                              }}
                              disabled={doc.status === 'rejected'}
                              style={{ padding: '0.35rem 0.8rem', borderRadius: '0.4rem', border: 'none', background: doc.status === 'rejected' ? 'var(--border)' : '#ef4444', color: doc.status === 'rejected' ? 'var(--text-secondary)' : '#fff', cursor: doc.status === 'rejected' ? 'default' : 'pointer', fontSize: '0.8rem', fontWeight: 600 }}
                            >
                              ✗ Reject
                            </button>
                            <button
                              onClick={() => window.open(doc.image_url, '_blank')}
                              style={{ padding: '0.35rem 0.8rem', borderRadius: '0.4rem', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', cursor: 'pointer', fontSize: '0.8rem' }}
                            >
                              ↗ Open
                            </button>
                          </div>
                        </>
                      ) : (
                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.25rem' }}>Not uploaded by gardener yet</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Image preview overlay */}
      {previewUrl && (
        <div
          onClick={() => setPreviewUrl(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'zoom-out' }}
        >
          <img src={previewUrl} alt="Document preview" style={{ maxWidth: '90vw', maxHeight: '90vh', borderRadius: '0.5rem', boxShadow: '0 20px 60px rgba(0,0,0,0.5)' }} />
        </div>
      )}
    </AdminLayout>
  );
}
