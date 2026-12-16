'use client';
// Reusable "Export CSV" button with period filters, used by every tabular
// admin page. Opens a small menu: one-click ranges (all / this month / last
// month / this year) plus custom month and custom year pickers. On download it
// fetches ALL rows via the page-supplied fetchAll (not just the visible page),
// filters them by the chosen period on the row's date field, maps each row
// through mapRow and saves a CSV.
import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { IconDownload, IconChevronDown } from '@tabler/icons-react';
import { exportToCSV, exportToXLSX } from '@/lib/utils';
import { usePagePerms, type ModuleKey } from '@/lib/perms';
import { ExportsAPI } from '@/lib/commerceApi';

interface Props {
  /** Base file name, e.g. "Customers" → Customers_2026-07_2026-08-03.csv */
  filename: string;
  /** Fetch EVERY row (use fetchAllPages from lib/utils for paginated APIs). */
  fetchAll: () => Promise<any[]>;
  /** Shape one raw row into the CSV columns. */
  mapRow?: (row: any) => Record<string, any>;
  /** Alternative to mapRow: transform ALL filtered rows at once — lets a page
   *  expand one record into several sheet rows (e.g. per-line GST splits) and
   *  control the final row order (grouping). */
  mapRows?: (rows: any[]) => Record<string, any>[];
  /** Row field holding the record date (default created_at / createdAt). */
  dateField?: string;
  label?: string;
  /** RBAC module whose `export` permission covers this file (default: the
   *  page's module from the URL). The button is hidden without it, and every
   *  export is logged on the server (POST /admin/exports/log) before the file
   *  is built — a 403 there stops the download. */
  module?: ModuleKey;
}

export default function ExportButton({ filename, fetchAll, mapRow, mapRows, dateField = 'created_at', label = 'Export CSV', module }: Props) {
  const pp = usePagePerms(module);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // Excel by default (what the team opens these in); CSV still available.
  const [format, setFormat] = useState<'xlsx' | 'csv'>('xlsx');
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  const [year, setYear] = useState(String(now.getFullYear()));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const rowDate = (r: any): Date | null => {
    const v = r?.[dateField] ?? r?.created_at ?? r?.createdAt;
    if (!v) return null;
    // API DATETIMEs arrive as bare "YYYY-MM-DD HH:MM:SS" strings — Safari's
    // Date() rejects the space separator, so normalize to ISO before parsing.
    const s = typeof v === 'string' ? v.replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T') : v;
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  };

  const run = async (filter: (d: Date | null) => boolean, suffix: string) => {
    if (busy) return;
    setBusy(true);
    setOpen(false);
    const t = toast.loading('Preparing export…');
    try {
      const rows = (await fetchAll()).filter(r => filter(rowDate(r)));
      if (!rows.length) { toast.error('No records in the selected period', { id: t }); return; }
      // Export audit: the server records who exported what, and refuses roles
      // without export permission on the module.
      if (pp.module) await ExportsAPI.log({ module: pp.module, filters: { period: suffix }, row_count: rows.length, format, label: filename });
      const sheet = mapRows ? mapRows(rows) : rows.map(mapRow!);
      (format === 'xlsx' ? exportToXLSX : exportToCSV)(sheet, `${filename}_${suffix}`);
      toast.success(`Exported ${rows.length} record${rows.length === 1 ? '' : 's'} (${sheet.length} row${sheet.length === 1 ? '' : 's'})`, { id: t });
    } catch (e: any) {
      toast.error(e?.message || 'Export failed', { id: t });
    } finally {
      setBusy(false);
    }
  };

  const inMonth = (y: number, m: number) => (d: Date | null) => !!d && d.getFullYear() === y && d.getMonth() + 1 === m;
  const inYear = (y: number) => (d: Date | null) => !!d && d.getFullYear() === y;

  const exportAll = () => run(() => true, 'All');
  const exportThisMonth = () => run(inMonth(now.getFullYear(), now.getMonth() + 1), `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  const exportLastMonth = () => {
    const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    run(inMonth(d.getFullYear(), d.getMonth() + 1), `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };
  const exportThisYear = () => run(inYear(now.getFullYear()), String(now.getFullYear()));
  const exportCustomMonth = () => {
    const [y, m] = month.split('-').map(Number);
    if (!y || !m) { toast.error('Pick a month first'); return; }
    run(inMonth(y, m), month);
  };
  const exportCustomYear = () => {
    const y = Number(year);
    if (!y || year.length !== 4) { toast.error('Enter a 4-digit year'); return; }
    run(inYear(y), year);
  };
  // Exact from–to date range (BUG-05). Either side may be left open.
  const exportCustomRange = () => {
    if (!from && !to) { toast.error('Pick a from and/or to date'); return; }
    const lo = from ? new Date(`${from}T00:00:00`) : null;
    const hi = to ? new Date(`${to}T23:59:59.999`) : null;
    if (lo && hi && lo > hi) { toast.error('"From" must be before "To"'); return; }
    run(
      (d) => !!d && (!lo || d >= lo) && (!hi || d <= hi),
      `${from || 'start'}_to_${to || todayStr}`,
    );
  };

  const item: React.CSSProperties = {
    display: 'block', width: '100%', textAlign: 'left', padding: '9px 14px', background: 'none',
    border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: '0.83rem', fontWeight: 600, color: 'var(--text)',
  };

  // Hidden for roles without export permission (once permissions are known).
  if (pp.loaded && !pp.export) return null;

  return (
    <div ref={boxRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button className="btn btn-outline btn-sm" style={{ gap: 6 }} disabled={busy} onClick={() => setOpen(o => !o)}>
        <IconDownload size={16} /> {busy ? 'Exporting…' : (label === 'Export CSV' ? 'Export' : label)} <IconChevronDown size={14} />
      </button>
      {open && (
        <div style={{
          position: 'absolute', right: 0, top: 'calc(100% + 6px)', zIndex: 200, minWidth: 240,
          background: '#fff', border: '1.5px solid var(--border)', borderRadius: 14,
          boxShadow: '0 12px 32px rgba(0,0,0,0.12)', overflow: 'hidden', padding: '6px 0',
        }}>
          <div style={{ display: 'flex', gap: 6, padding: '4px 14px 8px', alignItems: 'center' }}>
            <span style={{ fontSize: '0.62rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Format</span>
            {(['xlsx', 'csv'] as const).map(f => (
              <button key={f} onClick={() => setFormat(f)}
                style={{
                  padding: '3px 10px', borderRadius: 99, fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer',
                  border: '1.5px solid ' + (format === f ? 'var(--forest)' : 'var(--border)'),
                  background: format === f ? 'var(--forest)' : '#fff', color: format === f ? '#fff' : 'var(--text-muted)',
                }}>
                {f === 'xlsx' ? 'Excel' : 'CSV'}
              </button>
            ))}
          </div>
          <button style={item} onClick={exportAll} onMouseEnter={e => (e.currentTarget.style.background = 'var(--forest-light)')} onMouseLeave={e => (e.currentTarget.style.background = 'none')}>📄 All entries</button>
          <button style={item} onClick={exportThisMonth} onMouseEnter={e => (e.currentTarget.style.background = 'var(--forest-light)')} onMouseLeave={e => (e.currentTarget.style.background = 'none')}>🗓 This month</button>
          <button style={item} onClick={exportLastMonth} onMouseEnter={e => (e.currentTarget.style.background = 'var(--forest-light)')} onMouseLeave={e => (e.currentTarget.style.background = 'none')}>🗓 Last month</button>
          <button style={item} onClick={exportThisYear} onMouseEnter={e => (e.currentTarget.style.background = 'var(--forest-light)')} onMouseLeave={e => (e.currentTarget.style.background = 'none')}>📅 This year</button>
          <div style={{ borderTop: '1px solid var(--border)', margin: '6px 0' }} />
          <div style={{ padding: '4px 14px 8px', display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="month" value={month} onChange={e => setMonth(e.target.value)}
              style={{ flex: 1, padding: '6px 8px', border: '1.5px solid var(--border)', borderRadius: 8, fontFamily: 'inherit', fontSize: '0.78rem' }} />
            <button className="btn btn-sm btn-outline" onClick={exportCustomMonth}>Go</button>
          </div>
          <div style={{ padding: '0 14px 8px', display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="number" value={year} min={2020} max={now.getFullYear()} onChange={e => setYear(e.target.value)} placeholder="Year"
              style={{ flex: 1, padding: '6px 8px', border: '1.5px solid var(--border)', borderRadius: 8, fontFamily: 'inherit', fontSize: '0.78rem' }} />
            <button className="btn btn-sm btn-outline" onClick={exportCustomYear}>Go</button>
          </div>
          <div style={{ padding: '0 14px 10px' }}>
            <div style={{ fontSize: '0.62rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', margin: '2px 0 4px' }}>Custom range</div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="date" value={from} max={to || todayStr} onChange={e => setFrom(e.target.value)}
                style={{ flex: 1, minWidth: 0, padding: '6px 8px', border: '1.5px solid var(--border)', borderRadius: 8, fontFamily: 'inherit', fontSize: '0.72rem' }} />
              <input type="date" value={to} min={from || undefined} max={todayStr} onChange={e => setTo(e.target.value)}
                style={{ flex: 1, minWidth: 0, padding: '6px 8px', border: '1.5px solid var(--border)', borderRadius: 8, fontFamily: 'inherit', fontSize: '0.72rem' }} />
              <button className="btn btn-sm btn-outline" onClick={exportCustomRange}>Go</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
