'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/AdminLayout';
import ImageCropper, { autoCrop } from '@/components/ImageCropper';
import { AdminAPI } from '@/lib/api';
import { usePagePerms } from '@/lib/perms';

// One photo, cropped to every place it shows: the app's 12:5 home strip (GKM
// home_screen.dart) and the website's homepage hero (.hero-banner in its
// globals.css), which is wide on computers and tall on phones.
const SHAPES = [
  { key: 'app', label: 'App', on: 'app', file: 'image', original: 'original', aspect: 12 / 5, width: 1800, hint: 'This is exactly what customers will see.' },
  { key: 'web', label: 'Website on computers', on: 'website', file: 'web_image', original: 'web_original', aspect: 16 / 9, width: 1920, hint: 'The website puts its headline and buttons over the left side, so keep the main subject on the right.' },
  { key: 'mobile', label: 'Website on phones', on: 'website', file: 'mobile_image', original: 'mobile_original', aspect: 9 / 16, width: 1080, hint: 'The website puts its headline and buttons over this photo, so choose one without writing on it.' },
] as const;
type Shape = typeof SHAPES[number];
const needed = (s: Shape, placement: string) => placement === 'both' || placement === s.on;
// A website-only banner repeats its website art in image_url: not an app crop.
const savedUrl = (b: any, s: Shape): string | null => (s.key === 'app' && b.image_url === b.web_image_url ? null : b[`${s.file}_url`]) || null;

const PLACEMENTS = [
  { value: 'both', label: 'App + Website' },
  { value: 'app', label: 'App only' },
  { value: 'website', label: 'Website only' },
];
const LINK_TYPES = [
  { value: 'page', label: 'A page or booking flow' },
  { value: 'service', label: 'A service' },
  { value: 'product', label: 'A product' },
  { value: 'category', label: 'A shop category' },
  { value: 'url', label: 'A web address' },
  { value: 'none', label: 'Nothing (picture only)' },
];
const placementLabel = (v: string) => PLACEMENTS.find(p => p.value === v)?.label ?? 'App only';

function linkText(b: any) {
  if (b.link_type === 'none') return 'Not tappable';
  if (b.link_missing) return `This ${b.link_type} was removed. Opens the shop instead`;
  return `Opens ${b.link_name || b.link_value || 'booking'}`;
}

export default function AdminBannersPage() {
  const qc = useQueryClient();
  const pp = usePagePerms('marketing');
  const [editing, setEditing] = useState<any>(null);

  const { data, isLoading, error } = useQuery({ queryKey: ['admin-banners'], queryFn: AdminAPI.banners });
  const list: any[] = Array.isArray(data) ? data : [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-banners'] });
  const onError = (e: any) => toast.error(e.message);

  const patchMut = useMutation({
    mutationFn: async (changes: { id: number; body: Record<string, any> }[]) => {
      for (const { id, body } of changes) {
        const fd = new FormData();
        Object.entries(body).forEach(([k, v]) => fd.append(k, String(v)));
        await AdminAPI.updateBanner(id, fd);
      }
    },
    onSettled: refresh, onError,
  });
  const deleteMut = useMutation({
    mutationFn: (id: number) => AdminAPI.deleteBanner(id),
    onSuccess: () => { toast.success('Banner deleted'); refresh(); }, onError,
  });

  // Swap with the neighbour, then renumber whatever no longer matches its place.
  const move = (i: number, by: number) => {
    const next = [...list];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    patchMut.mutate(next.map((b, n) => ({ id: b.id, was: b.display_order, body: { display_order: n + 1 } })).filter(c => c.was !== c.body.display_order));
  };

  return (
    <AdminLayout>
      <div style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
        <div>
          <h1 className="page-title">Banners</h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>The strip on the app home screen, and the main photo at the top of the website.</p>
        </div>
        {pp.create && <button onClick={() => setEditing({})} className="btn btn-primary" style={{ height: 44 }}>+ Add banner</button>}
      </div>

      {isLoading ? (
        <div className="banner-list">{[0, 1].map(i => <div key={i} className="skeleton" style={{ height: 150 }} />)}</div>
      ) : error ? (
        <div className="card empty-state"><p>{(error as Error).message}</p><button className="btn btn-ghost" onClick={refresh}>Try again</button></div>
      ) : list.length === 0 ? (
        <div className="card empty-state">
          <h2>No banners yet</h2>
          <p>Add a photo, crop it to fit, and choose what it opens. Until then the app shows no strip and the website shows its standard photos.</p>
          {pp.create && <button onClick={() => setEditing({})} className="btn btn-primary">+ Add banner</button>}
        </div>
      ) : (
        <div className="banner-list">
          {list.map((b, i) => (
            <div key={b.id} className={`card banner-row${b.is_active ? '' : ' is-hidden'}`}>
              <img src={b.placement === 'website' ? b.web_image_url || b.image_url : b.image_url} alt={b.title || `Banner ${i + 1}`} />
              <div className="banner-info">
                <h2>{b.title || `Banner ${i + 1}`}</h2>
                <p className={b.link_missing ? 'is-missing' : ''}>{linkText(b)}</p>
                <div className="gap-row" style={{ flexWrap: 'wrap' }}>
                  <span className={`badge ${b.is_active ? 'badge-green' : 'badge-gray'}`}>{b.is_active ? 'Live' : 'Hidden'}</span>
                  <span className="badge badge-outline">{placementLabel(b.placement)}</span>
                </div>
              </div>
              <div className="banner-actions">
                {pp.edit && <>
                  <button className="btn-icon" aria-label="Move up" title="Move up" disabled={i === 0 || patchMut.isPending} onClick={() => move(i, -1)}>↑</button>
                  <button className="btn-icon" aria-label="Move down" title="Move down" disabled={i === list.length - 1 || patchMut.isPending} onClick={() => move(i, 1)}>↓</button>
                  <button className="btn btn-sm btn-ghost" disabled={patchMut.isPending} onClick={() => patchMut.mutate([{ id: b.id, body: { is_active: !b.is_active } }])}>{b.is_active ? 'Hide' : 'Show'}</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => setEditing(b)}>Edit</button>
                </>}
                {pp.del && <button className="btn btn-sm btn-danger-ghost" onClick={() => window.confirm('Delete this banner from the app and website?') && deleteMut.mutate(b.id)}>Delete</button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && <BannerEditor banner={editing} nextOrder={list.length + 1} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
    </AdminLayout>
  );
}

function BannerEditor({ banner, nextOrder, onClose, onSaved }: { banner: any; nextOrder: number; onClose: () => void; onSaved: () => void }) {
  const isNew = !banner.id;
  const [form, setForm] = useState({
    title: banner.title || '',
    placement: banner.placement || 'both',
    link_type: banner.link_type || 'page',
    link_value: banner.link_missing ? '' : banner.link_value ?? (isNew ? 'book' : ''),
    cta_text: banner.cta_text || '',
    is_active: banner.is_active ?? true,
  });
  const [photo, setPhoto] = useState<File | null>(null);                  // newly picked photo for every shape
  const [own, setOwn] = useState<Record<string, File>>({});               // a different photo for one shape
  const [crops, setCrops] = useState<Record<string, File>>({});           // cropped results, by shape
  const [cropping, setCropping] = useState<{ shape: Shape; blob: Blob; own?: File } | null>(null);
  const pickFor = useRef<Shape | null>(null);                             // null = the photo for every shape
  const [find, setFind] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<typeof form>) => setForm(p => ({ ...p, ...patch }));

  const shapes = SHAPES.filter(s => needed(s, form.placement));
  const previews = useMemo(() => Object.fromEntries(Object.entries(crops).map(([k, f]) => [k, URL.createObjectURL(f)])), [crops]);
  useEffect(() => () => Object.values(previews).forEach(u => URL.revokeObjectURL(u)), [previews]);
  const previewOf = (s: Shape): string | null => previews[s.key] || savedUrl(banner, s);

  const sourceOf = async (s: Shape): Promise<Blob> => own[s.key] ?? photo ?? AdminAPI.bannerPhoto(banner.id, s.key);

  // Fill in any crop that is needed but not made yet (new photo, or "Show on" changed).
  const missing = shapes.filter(s => !previewOf(s)).map(s => s.key).join();
  useEffect(() => {
    if (!missing || (isNew && !photo)) return;
    let stale = false;
    (async () => {
      const made: Record<string, File> = {};
      for (const s of SHAPES.filter(x => missing.split(',').includes(x.key))) made[s.key] = await autoCrop(await sourceOf(s), s.aspect, s.width);
      if (!stale) setCrops(c => ({ ...made, ...c }));
    })().catch(e => { if (!stale) { toast.error(e.message); if (isNew) setPhoto(null); } });
    return () => { stale = true; };
  }, [missing, photo]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: options } = useQuery({ queryKey: ['banner-link-options'], queryFn: AdminAPI.bannerLinkOptions });
  const { data: products } = useQuery({ queryKey: ['banner-products'], queryFn: AdminAPI.bannerProducts, enabled: ['product', 'url'].includes(form.link_type) });
  const { data: categories } = useQuery({ queryKey: ['banner-categories'], queryFn: AdminAPI.bannerCategories, enabled: form.link_type === 'category' });

  const choices: { value: string; label: string }[] = useMemo(() => {
    const named = (rows: any) => (Array.isArray(rows) ? rows : []).map((r: any) => ({ value: String(r.id), label: r.name }));
    switch (form.link_type) {
      case 'page': return options?.pages ?? [];
      case 'service': return options?.services ?? [];
      case 'product': return named(products);
      case 'category': return named(categories);
      default: return [];
    }
  }, [form.link_type, options, products, categories]);
  const shown = choices.filter(c => c.value === form.link_value || c.label.toLowerCase().includes(find.trim().toLowerCase()));

  // A pasted product page address becomes a product link, so it opens inside the app.
  const setUrl = (url: string) => {
    const slug = url.trim().match(/^https:\/\/(?:www\.)?gharkamali\.com\/shop\/([^/?#]+)\/?(?:[?#].*)?$/i)?.[1];
    const match = slug && (Array.isArray(products) ? products : []).find((p: any) => String(p.id) === slug || p.slug === slug);
    if (match) { set({ link_type: 'product', link_value: String(match.id) }); toast.success(`Linked to the product “${match.name}”`); }
    else set({ link_value: url.trim() });
  };

  const recropMut = useMutation({
    mutationFn: async (shape: Shape) => ({ shape, blob: await sourceOf(shape) }),
    onSuccess: setCropping,
    onError: (e: any) => toast.error(e.message),
  });

  const saveMut = useMutation({
    mutationFn: () => {
      if (isNew && !photo) throw new Error('Choose a photo first');
      if (missing) throw new Error('The photo is still being prepared. Try again in a moment.');
      if (form.link_type !== 'none' && !form.link_value) throw new Error('Choose what the banner opens');
      if (form.link_type === 'url' && !/^https:\/\/\S+\.\S+/.test(form.link_value)) throw new Error('Enter a full web address starting with https://');
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, String(v)));
      if (isNew) fd.append('display_order', String(nextOrder));
      for (const s of SHAPES) if (crops[s.key]) fd.append(s.file, crops[s.key]);
      if (photo) fd.append('original', photo);
      for (const s of SHAPES) {
        if (s.key === 'app') continue;
        // A new main photo also replaces a photo saved for just this shape.
        const source = own[s.key] ?? (photo && banner[`${s.original}_url`] ? photo : null);
        if (source) fd.append(s.original, source);
      }
      return isNew ? AdminAPI.createBanner(fd) : AdminAPI.updateBanner(banner.id, fd);
    },
    onSuccess: () => { toast.success(form.is_active ? 'Banner saved. It is live now.' : 'Banner saved as hidden'); onSaved(); },
    onError: (e: any) => toast.error(e.message),
  });

  const choose = (shape: Shape | null) => { pickFor.current = shape; fileRef.current?.click(); };
  const pick = async (file?: File) => {
    if (fileRef.current) fileRef.current.value = ''; // so the same file can be picked again
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast.error('This photo is over 10 MB. Please use a smaller one.'); return; }
    const shape = pickFor.current;
    if (shape) { setCropping({ shape, blob: file, own: file }); return; }
    // A new main photo replaces every crop.
    try {
      const made: Record<string, File> = {};
      for (const s of SHAPES) made[s.key] = await autoCrop(file, s.aspect, s.width);
      setPhoto(file); setOwn({}); setCrops(made);
    } catch (e: any) { toast.error(e.message); }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-box" role="dialog" aria-modal="true" aria-label={isNew ? 'Add banner' : 'Edit banner'} style={{ maxWidth: 680 }}>
        <div className="modal-header">
          <h3>{isNew ? 'Add banner' : 'Edit banner'}</h3>
          <button type="button" className="modal-close" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <input ref={fileRef} type="file" accept="image/*" hidden aria-label="Banner photo" onChange={e => pick(e.target.files?.[0])} />
          {photo || !isNew ? (
            <div className="form-group">
              <div className="banner-shapes">
                {shapes.map(s => {
                  const src = previewOf(s);
                  return (
                    <div key={s.key} className={`banner-shape is-${s.key}`}>
                      <strong>{s.label}</strong>
                      {src ? <img src={src} alt={`Banner as it shows: ${s.label}`} style={{ aspectRatio: String(s.aspect) }} /> : <div className="skeleton" style={{ aspectRatio: String(s.aspect) }} />}
                      <div className="gap-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                        <button type="button" className="btn btn-sm btn-outline" aria-label={`Adjust crop: ${s.label}`} disabled={recropMut.isPending} onClick={() => recropMut.mutate(s)}>Adjust crop</button>
                        {s.key !== 'app' && <button type="button" className="btn btn-sm btn-ghost" aria-label={`Use another photo: ${s.label}`} onClick={() => choose(s)}>Other photo</button>}
                      </div>
                    </div>
                  );
                })}
              </div>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => choose(null)}>{shapes.length > 1 ? 'Change main photo' : 'Change photo'}</button>
            </div>
          ) : (
            <button type="button" className="banner-drop" onClick={() => choose(null)}
              onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); pickFor.current = null; pick(e.dataTransfer.files?.[0]); }}>
              <strong>Choose a photo</strong>
              <span>Any shape works. It is cropped for the app and website, and you can adjust each one. JPG, PNG or WebP, up to 10 MB.</span>
            </button>
          )}

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="b-type">When tapped, open</label>
              <select id="b-type" className="input" value={form.link_type} onChange={e => { setFind(''); set({ link_type: e.target.value, link_value: '' }); }}>
                {LINK_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            {form.link_type === 'url' ? (
              <div className="form-group">
                <label htmlFor="b-value">Web address</label>
                <input id="b-value" className="input" type="url" value={form.link_value} onChange={e => setUrl(e.target.value)} placeholder="https://…" />
              </div>
            ) : form.link_type !== 'none' && (
              <div className="form-group">
                <label htmlFor="b-value">Which one</label>
                {choices.length > 15 && <input className="input" value={find} onChange={e => setFind(e.target.value)} placeholder="Type to search…" aria-label="Search the list" style={{ marginBottom: 6 }} />}
                <select id="b-value" className="input" value={form.link_value} onChange={e => set({ link_value: e.target.value })}>
                  <option value="">{find ? `Select (${shown.length} found)` : 'Select…'}</option>
                  {shown.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </div>
            )}
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="b-place">Show on</label>
              <select id="b-place" className="input" value={form.placement} onChange={e => set({ placement: e.target.value })}>
                {PLACEMENTS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="b-title">Name</label>
              <input id="b-title" className="input" maxLength={200} value={form.title} onChange={e => set({ title: e.target.value })} placeholder="e.g. Winter makeover offer" />
            </div>
          </div>
          {form.placement !== 'app' && form.link_type !== 'none' && (
            <div className="form-group">
              <label htmlFor="b-cta">Website button text (optional)</label>
              <input id="b-cta" className="input" maxLength={40} value={form.cta_text} onChange={e => set({ cta_text: e.target.value })} placeholder="Leave empty to name it after what it opens" />
            </div>
          )}
          <label className="gap-row" style={{ cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>
            <input type="checkbox" checked={form.is_active} onChange={e => set({ is_active: e.target.checked })} /> Live as soon as I save
          </label>
        </div>
        <div className="modal-footer">
          <button type="button" onClick={onClose} className="btn btn-ghost">Cancel</button>
          <button type="button" onClick={() => saveMut.mutate()} disabled={saveMut.isPending} className="btn btn-primary">{saveMut.isPending ? 'Saving…' : 'Save banner'}</button>
        </div>
      </div>

      {cropping && (
        <ImageCropper photo={cropping.blob} aspect={cropping.shape.aspect} outWidth={cropping.shape.width} title={cropping.shape.label} hint={cropping.shape.hint}
          onCancel={() => setCropping(null)}
          onDone={file => {
            const { shape, own: picked } = cropping;
            setCrops(c => ({ ...c, [shape.key]: file }));
            if (picked) setOwn(o => ({ ...o, [shape.key]: picked }));
            setCropping(null);
          }} />
      )}
    </div>
  );
}
