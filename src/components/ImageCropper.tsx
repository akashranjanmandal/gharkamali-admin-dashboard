'use client';
import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';

// Crop dialog for one fixed shape. Drag to move, slider to zoom; zooming out
// past "Fill" keeps the whole photo and fills the gaps with the background.
// The canvas preview and the saved file come from the same render(), so what is
// on screen is exactly what gets uploaded.
interface Props {
  photo: Blob;
  aspect: number;            // width / height
  outWidth: number;          // px of the saved JPEG
  background?: 'blur' | 'edge' | string;
  whole?: boolean;           // start with the whole photo visible
  title?: string;
  hint?: string;
  radius?: number;           // corner radius the app shows it with (preview only)
  onDone: (file: File) => void;
  onCancel: () => void;
}

const MAX_ZOOM = 4;
type View = { zoom: number; x: number; y: number }; // zoom 1 = fills the frame; x / y = shift as a share of the frame
const FILL: View = { zoom: 1, x: 0, y: 0 };

// Photo size as a share of the frame.
const sizeAt = (zoom: number, imgAspect: number, aspect: number) => ({ w: zoom * Math.max(1, imgAspect / aspect), h: zoom * Math.max(1, aspect / imgAspect) });

function render(canvas: HTMLCanvasElement, img: HTMLImageElement, W: number, aspect: number, view: View, bg: string) {
  const H = Math.round(W / aspect);
  const imgAspect = img.naturalWidth / img.naturalHeight;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  if (bg === 'blur') {
    // Shrink to a thumbnail and stretch it back: a soft blur in every browser
    // (Safari has no canvas filter).
    const t = document.createElement('canvas');
    t.width = 16; t.height = Math.max(1, Math.round(16 / aspect));
    const c = sizeAt(1, imgAspect, aspect);
    t.getContext('2d')!.drawImage(img, (t.width - t.width * c.w) / 2, (t.height - t.height * c.h) / 2, t.width * c.w, t.height * c.h);
    ctx.drawImage(t, 0, 0, W, H);
  } else if (bg !== 'edge') {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
  }
  const s = sizeAt(view.zoom, imgAspect, aspect);
  const x = W * ((1 - s.w) / 2 + view.x), y = H * ((1 - s.h) / 2 + view.y), w = W * s.w, h = H * s.h;
  if (bg === 'edge') {
    // Stretch the photo's outermost pixels into the gaps: seamless for designs
    // with a plain border colour.
    const { naturalWidth: nw, naturalHeight: nh } = img;
    if (x > 0) ctx.drawImage(img, 0, 0, 1, nh, 0, y, x + 1, h);
    if (x + w < W) ctx.drawImage(img, nw - 1, 0, 1, nh, x + w - 1, y, W - x - w + 1, h);
    if (y > 0) ctx.drawImage(img, 0, 0, nw, 1, x, 0, w, y + 1);
    if (y + h < H) ctx.drawImage(img, 0, nh - 1, nw, 1, x, y + h - 1, w, H - y - h + 1);
  }
  ctx.drawImage(img, x, y, w, h);
}

const toJpeg = (canvas: HTMLCanvasElement) => new Promise<File>((resolve, reject) => canvas.toBlob(
  b => (b ? resolve(new File([b], 'photo.jpg', { type: 'image/jpeg' })) : reject(new Error('Could not save the photo. Please try again.'))), 'image/jpeg', 0.9));

const UNREADABLE = 'This photo can’t be opened. Use a JPG, PNG or WebP (iPhone HEIC photos need converting first).';

// The default crop: fills the frame from the middle of the photo, or with
// `whole` keeps all of it and extends its edges into the gaps.
export async function autoCrop(photo: Blob, aspect: number, outWidth: number, whole = false): Promise<File> {
  const url = URL.createObjectURL(photo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error(UNREADABLE); });
    const canvas = document.createElement('canvas');
    const a = img.naturalWidth / img.naturalHeight;
    render(canvas, img, outWidth, aspect, whole ? { ...FILL, zoom: Math.min(a / aspect, aspect / a) } : FILL, whole ? 'edge' : 'blur');
    return await toJpeg(canvas);
  } finally { URL.revokeObjectURL(url); }
}

export default function ImageCropper({ photo, aspect, outWidth, whole = false, background = whole ? 'edge' : 'blur', title = 'Adjust photo', hint = 'This is exactly what customers will see.', radius = 16, onDone, onCancel }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [view, setView] = useState<View>(FILL);
  const [bg, setBg] = useState(background);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const url = URL.createObjectURL(photo);
    const el = new Image();
    el.onload = () => { const a = el.naturalWidth / el.naturalHeight; setImg(el); setView(whole ? { ...FILL, zoom: Math.min(a / aspect, aspect / a) } : FILL); };
    el.onerror = () => { toast.error(UNREADABLE); onCancel(); };
    el.src = url;
    return () => URL.revokeObjectURL(url);
  }, [photo]); // eslint-disable-line react-hooks/exhaustive-deps

  const imgAspect = img ? img.naturalWidth / img.naturalHeight : aspect;
  const minZoom = Math.min(imgAspect / aspect, aspect / imgAspect); // whole photo visible

  const size = (zoom: number) => sizeAt(zoom, imgAspect, aspect);
  const clamp = (v: View) => {
    const zoom = Math.min(MAX_ZOOM, Math.max(minZoom, v.zoom));
    const { w, h } = size(zoom);
    const lim = (n: number, max: number) => Math.min(max, Math.max(-max, n));
    return { zoom, x: lim(v.x, Math.abs(w - 1) / 2), y: lim(v.y, Math.abs(h - 1) / 2) };
  };
  // Zoom around the middle of the frame.
  const zoomTo = (zoom: number) => setView(v => clamp({ zoom, x: v.x * (zoom / v.zoom), y: v.y * (zoom / v.zoom) }));

  useEffect(() => {
    if (canvasRef.current && img) render(canvasRef.current, img, 1000, aspect, view, bg);
  }, [img, aspect, view, bg]);

  const move = (dx: number, dy: number) => setView(v => clamp({ ...v, x: v.x + dx, y: v.y + dy }));
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    move((e.clientX - drag.current.x) / r.width, (e.clientY - drag.current.y) / r.height);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = ({ ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] } as Record<string, number[]>)[e.key];
    if (step) { e.preventDefault(); move(step[0], step[1]); }
  };

  const save = async () => {
    if (!img) return;
    setSaving(true);
    try {
      const out = document.createElement('canvas');
      render(out, img, outWidth, aspect, view, bg);
      onDone(await toJpeg(out));
    } catch (e: any) { toast.error(e.message); setSaving(false); }
  };

  // Source pixels that end up across the frame.
  const sharpness = img ? img.naturalWidth / size(view.zoom).w : Infinity;

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-box" role="dialog" aria-modal="true" aria-label={title} style={{ maxWidth: 680 }}>
        <div className="modal-header">
          <h3>{title}</h3>
          <button type="button" className="modal-close" aria-label="Close" onClick={onCancel}>✕</button>
        </div>
        <div className="modal-body">
          <canvas ref={canvasRef} tabIndex={0} aria-label="Photo position. Drag, or use the arrow keys, to move it."
            onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY }; }}
            onPointerMove={onPointerMove} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
            onKeyDown={onKeyDown}
            style={{ display: 'block', width: '100%', maxWidth: aspect < 0.9 ? 240 : aspect < 1.5 ? 360 : undefined, margin: '0 auto', aspectRatio: String(aspect), borderRadius: radius, background: 'var(--bg-subtle)', cursor: 'grab', touchAction: 'none' }} />
          <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', textAlign: 'center', margin: '8px 0 16px' }}>Drag the photo to position it. {hint}</p>

          <div className="crop-controls">
            <label htmlFor="crop-zoom">Zoom</label>
            <input id="crop-zoom" type="range" min={minZoom} max={MAX_ZOOM} step={0.01} value={view.zoom} onChange={e => zoomTo(Number(e.target.value))} />
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setView({ zoom: minZoom, x: 0, y: 0 })}>Whole photo</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setView(FILL)}>Fill frame</button>
          </div>

          {view.zoom < 0.999 && (
            <div className="crop-controls" style={{ marginTop: 14 }}>
              <span>Background</span>
              <button type="button" aria-pressed={bg === 'edge'} className={`btn btn-sm ${bg === 'edge' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setBg('edge')}>Extend edges</button>
              <button type="button" aria-pressed={bg === 'blur'} className={`btn btn-sm ${bg === 'blur' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setBg('blur')}>Blurred photo</button>
              <button type="button" aria-pressed={bg === '#ffffff'} className={`btn btn-sm ${bg === '#ffffff' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setBg('#ffffff')}>White</button>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input type="color" value={!bg.startsWith('#') ? '#03411a' : bg} onChange={e => setBg(e.target.value)} /> Colour
              </label>
            </div>
          )}

          {sharpness < outWidth * 0.5 && (
            <p role="status" className="form-hint-warn">This photo is small for this space and may look blurry. Use one at least {Math.round(outWidth / 2 / 100) * 100} px wide, or zoom out.</p>
          )}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={!img || saving} onClick={save}>{saving ? 'Preparing…' : 'Use this crop'}</button>
        </div>
      </div>
    </div>
  );
}
