'use client';
import { useEffect } from 'react';

// Click-to-sort on every plain table in the panel, so each page doesn't have to
// build it. Tables using <Th> (TableHeader.tsx) already sort and are skipped,
// as are tables that hold typed-in fields or merged cells, and data-nosort ones.
// It moves the existing <tr> nodes within their <tbody>; React keeps handlers
// and state on them, and the order is re-applied after each render.
type Sort = { col: number; dir: 1 | -1 };

const cellText = (tr: HTMLTableRowElement, col: number) => {
  const td = tr.cells[col];
  return (td?.querySelector('select')?.selectedOptions[0]?.text ?? td?.innerText ?? '').trim();
};
const MONTHS = 'janfebmaraprmayjunjulaugsepoctnovdec';

// Sortable value: number, date (as ms) or lower-case text; null = blank, kept last.
function valueOf(raw: string): number | string | null {
  const t = raw.split('\n')[0].trim();
  if (!t || /^[—–-]$/.test(t)) return null;
  let m = t.match(/^(?:\w{3},? )?(\d{1,2}) ([A-Za-z]{3})[a-z]*,?(?: (\d{4}))?(?:,? (?:at )?(\d{1,2}):(\d{2})(?::(\d{2}))? ?([ap]m)?)?/i);
  if (m && MONTHS.includes(m[2].toLowerCase())) {
    const hour = (Number(m[4] || 0) % (m[7] ? 12 : 24)) + (m[7]?.toLowerCase() === 'pm' ? 12 : 0);
    const month = MONTHS.indexOf(m[2].toLowerCase()) / 3;
    const now = new Date();
    let year = Number(m[3] || now.getFullYear());
    // No year shown: take the one nearest today, so "5 Jan" seen in December is next month.
    if (!m[3]) { const gap = month - now.getMonth(); year += gap > 6 ? -1 : gap < -6 ? 1 : 0; }
    return new Date(year, month, Number(m[1]), hour, Number(m[5] || 0), Number(m[6] || 0)).getTime();
  }
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])).getTime();
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  m = t.match(/^[#₹+]*\s*(-?)\s*₹?\s*([\d,]+(?:\.\d+)?)(?![\d-]{4,})(?:\s*(?:%|★|km|kg|min|mins|hrs?|days?|\/.*)?)$/i);
  if (m) return Number(m[2].replace(/,/g, '')) * (m[1] ? -1 : 1);
  return t.toLowerCase();
}

function compare(a: number | string | null, b: number | string | null, dir: 1 | -1) {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return (a - b) * dir;
  return String(a).localeCompare(String(b), undefined, { numeric: true }) * dir;
}

function eligible(table: HTMLTableElement) {
  const body = table.tBodies[0];
  if (!table.tHead || table.tHead.rows.length !== 1 || table.tBodies.length !== 1 || body.rows.length < 2) return false;
  if (table.closest('[data-nosort]') || table.tHead.querySelector('[data-th]')) return false;
  return !body.querySelector('td[colspan], td[rowspan], textarea, input:not([type=checkbox]), .skeleton');
}

export default function AutoSortTables() {
  useEffect(() => {
    const sorts = new WeakMap<HTMLTableElement, Sort>();
    let frame = 0;
    const observer = new MutationObserver(() => { if (!frame) frame = requestAnimationFrame(refresh); });
    const watch = () => observer.observe(document.body, { childList: true, characterData: true, subtree: true });

    const apply = (table: HTMLTableElement, { col, dir }: Sort) => {
      const body = table.tBodies[0];
      const rows = Array.from(body.rows);
      const sorted = rows.map(tr => ({ tr, v: valueOf(cellText(tr, col)), total: /^(grand )?total$/i.test(tr.cells[0]?.innerText.trim() ?? '') }))
        .sort((a, b) => Number(a.total) - Number(b.total) || compare(a.v, b.v, dir)); // totals stay at the bottom
      if (sorted.some((s, i) => s.tr !== rows[i])) sorted.forEach(s => body.appendChild(s.tr));
    };

    function refresh() {
      frame = 0;
      observer.disconnect();
      document.querySelectorAll<HTMLTableElement>('.admin-content table, .modal-box table').forEach(table => {
        const ok = eligible(table);
        const sort = sorts.get(table);
        if (ok && sort) apply(table, sort);
        Array.from(table.tHead?.rows[0]?.cells ?? []).forEach((th, i) => {
          if (!ok || !th.innerText.trim() || /^(actions?|manage)$/i.test(th.innerText.trim()) || th.querySelector('input, button, select')) {
            if (th.dataset.sort) { delete th.dataset.sort; th.removeAttribute('tabindex'); th.removeAttribute('aria-sort'); }
            return;
          }
          th.dataset.sort = sort?.col === i ? (sort.dir === 1 ? 'asc' : 'desc') : 'none';
          th.setAttribute('aria-sort', sort?.col === i ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none');
          th.tabIndex = 0;
        });
      });
      watch();
    }

    const toggle = (e: Event) => {
      const th = (e.target as HTMLElement).closest?.<HTMLTableCellElement>('th[data-sort]');
      if (!th) return;
      if (e instanceof KeyboardEvent) { if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); }
      const table = th.closest('table')!;
      const now = sorts.get(table);
      sorts.set(table, { col: th.cellIndex, dir: now?.col === th.cellIndex && now.dir === 1 ? -1 : 1 });
      refresh();
    };
    document.addEventListener('click', toggle);
    document.addEventListener('keydown', toggle);
    refresh();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); document.removeEventListener('click', toggle); document.removeEventListener('keydown', toggle); };
  }, []);
  return null;
}
