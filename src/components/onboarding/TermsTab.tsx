'use client';
// Gardener T&C documents: one draft per version and language (English and
// Hindi are both required to publish). Publishing makes the version current
// and every gardener must accept it before new offers (after the grace date).
// Published text is frozen — edit by creating a new version.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { OpsAPI } from '@/lib/opsApi';
import { usePagePerms } from '@/lib/perms';
import { dtT, Badge, Section, asList } from './shared';

type Doc = { title: string; sections: { heading: string; body: string }[] };
const VERSION_RE = /^[\w.\-]{1,20}$/;

export default function TermsTab() {
  const qc = useQueryClient();
  const pp = usePagePerms('staff');
  const [version, setVersion] = useState('');
  const [lang, setLang] = useState<'en' | 'hi'>('en');
  const [doc, setDoc] = useState<Doc | null>(null);
  const [meta, setMeta] = useState<any>(null);

  const { data, isLoading } = useQuery({ queryKey: ['gardener-terms'], queryFn: OpsAPI.terms });
  const t: any = data || {};
  const docs: any[] = asList(t.documents);
  const versions = Array.from(new Set(docs.map((d) => d.version)));
  const refresh = () => qc.invalidateQueries({ queryKey: ['gardener-terms'] });
  const onError = (e: any) => toast.error(e.message);

  const loadMut = useMutation({
    mutationFn: ({ v, l }: { v: string; l: string }) => OpsAPI.termsDoc(v, l),
    onSuccess: (d: any) => {
      setMeta(d);
      setDoc({ title: d?.title || '', sections: asList(d?.sections).map((s: any) => ({ heading: s.heading || '', body: s.body || '' })) });
    },
    onError,
  });
  const saveMut = useMutation({
    mutationFn: (fromDefault: boolean) => {
      if (!VERSION_RE.test(version)) throw new Error('Version: 1–20 letters, digits, dot, dash or underscore');
      if (fromDefault) return OpsAPI.saveTermsDoc(version, lang, { from_default: true });
      if (!doc?.title.trim()) throw new Error('Title is required');
      const sections = (doc.sections || []).filter((s) => s.heading.trim() || s.body.trim());
      if (!sections.length) throw new Error('Add at least one section');
      return OpsAPI.saveTermsDoc(version, lang, { title: doc.title.trim(), sections });
    },
    onSuccess: () => { toast.success('Draft saved'); refresh(); loadMut.mutate({ v: version, l: lang }); },
    onError,
  });
  const publishMut = useMutation({
    mutationFn: (v: string) => OpsAPI.publishTerms(v),
    onSuccess: (r: any) => {
      toast.success(r?.reacceptance_required ? `Version ${r.version} published — every gardener must accept it` : `Version ${r?.version} published`);
      refresh(); qc.invalidateQueries({ queryKey: ['gardener-policy'] });
      if (version) loadMut.mutate({ v: version, l: lang });
    },
    onError,
  });

  const open = (v: string, l: 'en' | 'hi') => { setVersion(v); setLang(l); loadMut.mutate({ v, l }); };
  const editable = !meta || meta.status !== 'published';
  const setSection = (i: number, k: 'heading' | 'body', v: string) => doc && setDoc({ ...doc, sections: doc.sections.map((s, j) => (j === i ? { ...s, [k]: v } : s)) });

  return (
    <>
      <Section title="Versions" right={<span style={{ fontSize: '0.8rem' }}>Current: <strong>{t.current_version || '—'}</strong> · accepted by <strong>{t.accepted_current ?? '—'}</strong> gardeners</span>}>
        {isLoading ? <div className="skeleton" style={{ height: 60 }} /> : docs.length === 0 ? (
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No stored documents — the app shows the built-in default text. Create a version below.</p>
        ) : (
          <table className="admin-table" style={{ fontSize: '0.82rem', marginBottom: 10 }}>
            <thead><tr><th>Version</th><th>Language</th><th>Title</th><th>Status</th><th>Published</th><th>Updated</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id}>
                  <td style={{ fontWeight: 600 }}>{d.version}{d.version === t.current_version && <span className="badge badge-green" style={{ marginLeft: 6 }}>Current</span>}</td>
                  <td>{d.language === 'hi' ? 'हिंदी' : 'English'}</td>
                  <td>{d.title}</td>
                  <td><Badge s={d.status} /></td>
                  <td>{dtT(d.published_at)}</td>
                  <td>{dtT(d.updated_at || d.updatedAt)}</td>
                  <td style={{ textAlign: 'right' }}><button className="btn btn-xs btn-ghost" onClick={() => open(d.version, d.language)}>{d.status === 'draft' ? 'Edit' : 'View'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label style={{ fontSize: '0.72rem' }}>Version</label>
            <input className="input" style={{ width: 140 }} value={version} placeholder="e.g. v1.2" list="tnc-versions" onChange={(e) => { setVersion(e.target.value.trim()); setDoc(null); setMeta(null); }} />
            <datalist id="tnc-versions">{versions.map((v) => <option key={v} value={v} />)}</datalist>
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label style={{ fontSize: '0.72rem' }}>Language</label>
            <select className="input" value={lang} onChange={(e) => { setLang(e.target.value as any); setDoc(null); setMeta(null); }}>
              <option value="en">English</option><option value="hi">हिंदी</option>
            </select>
          </div>
          <button className="btn btn-sm btn-outline" disabled={!version || loadMut.isPending} onClick={() => loadMut.mutate({ v: version, l: lang })}>Open</button>
          {pp.edit && <button className="btn btn-sm btn-ghost" disabled={!version || saveMut.isPending} onClick={() => {
            if (confirm(`Create/overwrite the ${lang === 'hi' ? 'Hindi' : 'English'} draft of ${version} from the built-in default text?`)) saveMut.mutate(true);
          }}>Start from default text</button>}
          <span style={{ flex: 1 }} />
          {/* POST gardener-terms/:version/publish — the server reads an all-digit version as a record id (edit), anything else as create */}
          {(/^\d+$/.test(version) ? pp.edit : pp.create) && <button className="btn btn-sm btn-primary" disabled={!version || publishMut.isPending} onClick={() => {
            if (confirm(`Publish ${version}? It becomes the current T&C (English and Hindi are both required). Every gardener must accept it before new offers once the grace date passes. Published text cannot be edited.`)) publishMut.mutate(version);
          }}>Publish {version || 'version'}</button>}
        </div>
      </Section>

      {doc && (
        <Section title={`${version} · ${lang === 'hi' ? 'हिंदी' : 'English'}${meta?.status ? ` · ${meta.status}` : ''}${meta?.source === 'default' ? ' (built-in default, not stored yet)' : ''}`}
          right={editable && pp.edit && <button className="btn btn-sm btn-primary" disabled={saveMut.isPending} onClick={() => saveMut.mutate(false)}>{saveMut.isPending ? 'Saving…' : 'Save draft'}</button>}>
          {asList(t.placeholders).length > 0 && (
            <p style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: 10 }}>
              Placeholders filled from policy and settings: {t.placeholders.map((p: string) => `{{${p}}}`).join(' ')}
            </p>
          )}
          {meta?.esign_required != null && <p style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: 10 }}>E-sign required: {meta.esign_required ? 'yes' : 'no (tick-only acceptance)'}{meta.review_note ? ` · ${meta.review_note}` : ''}</p>}
          <div className="form-group">
            <label>Title</label>
            <input className="input" disabled={!editable} value={doc.title} onChange={(e) => setDoc({ ...doc, title: e.target.value })} />
          </div>
          {doc.sections.map((s, i) => (
            <div key={i} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 10, marginBottom: 8 }}>
              <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
                <input className="input" disabled={!editable} placeholder={`Section ${i + 1} heading`} value={s.heading} onChange={(e) => setSection(i, 'heading', e.target.value)} />
                {editable && (
                  <>
                    <button className="btn btn-xs btn-ghost" disabled={i === 0} onClick={() => { const a = [...doc.sections]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setDoc({ ...doc, sections: a }); }}>↑</button>
                    <button className="btn btn-xs btn-danger-ghost" onClick={() => setDoc({ ...doc, sections: doc.sections.filter((_, j) => j !== i) })}>✕</button>
                  </>
                )}
              </div>
              <textarea className="input" rows={4} disabled={!editable} value={s.body} onChange={(e) => setSection(i, 'body', e.target.value)} />
            </div>
          ))}
          {editable && <button className="btn btn-xs btn-ghost" onClick={() => setDoc({ ...doc, sections: [...doc.sections, { heading: '', body: '' }] })}>+ Add section</button>}
          {!editable && <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Published text is frozen. To change it, create a new version.</p>}
        </Section>
      )}
    </>
  );
}
