'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { AdminAPI } from '@/lib/api';
import { SEARCH_EVENT } from '@/lib/useUrlSearch';

type Item = { id: string | number; title: string; sub?: string | null; status?: string | null; href: string };
type Group = { label: string; items: Item[] };

// One search for the whole panel: pages from the caller's menu plus every record type
// the backend's globalSearch.service returns. Ctrl/Cmd+K or "/" jumps to it.
export default function GlobalSearch({ nav }: { nav: { section: string; items: { href: string; label: string }[] }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');      // debounced
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const q = text.trim();
  useEffect(() => { const t = setTimeout(() => setTerm(q), 250); return () => clearTimeout(t); }, [q]);

  const { data, isFetching, isError } = useQuery<{ groups: Group[] }>({
    queryKey: ['global-search', term], queryFn: () => AdminAPI.search(term), enabled: term.length >= 2,
    placeholderData: keepPreviousData, staleTime: 30_000, retry: false,
  });

  const groups: Group[] = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/);
    const pages = !q ? [] : nav.flatMap(g => g.items.map(i => ({ id: i.href, title: i.label, sub: g.section, href: i.href })))
      .filter(p => words.every(w => `${p.title} ${p.sub}`.toLowerCase().includes(w))).slice(0, 6);
    const records = q.length >= 2 && Array.isArray(data?.groups) ? data!.groups : [];
    return [...(pages.length ? [{ label: 'Pages', items: pages }] : []), ...records];
  }, [q, nav, data]);
  const flat = groups.flatMap(g => g.items);
  const waiting = q.length >= 2 && (isFetching || term !== q);

  useEffect(() => { setCursor(0); }, [q]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.('input, textarea, select, [contenteditable=true]');
      if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
        e.preventDefault(); inputRef.current?.focus(); inputRef.current?.select();
      }
    };
    const onDown = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); };
  }, []);

  const go = (item: Item) => {
    setOpen(false); setText(''); inputRef.current?.blur();
    const [path, query] = item.href.split('?');
    router.push(item.href);
    // Already on that list: the page won't reload, so hand it the term.
    if (path === pathname && query) window.dispatchEvent(new CustomEvent(SEARCH_EVENT, { detail: new URLSearchParams(query).get('q') || '' }));
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); inputRef.current?.blur(); }
    else if (e.key === 'ArrowDown' && flat.length) { e.preventDefault(); setCursor(c => (c + 1) % flat.length); }
    else if (e.key === 'ArrowUp' && flat.length) { e.preventDefault(); setCursor(c => (c - 1 + flat.length) % flat.length); }
    else if (e.key === 'Enter' && flat[cursor]) { e.preventDefault(); go(flat[cursor]); }
  };
  useEffect(() => { document.getElementById(`gs-${cursor}`)?.scrollIntoView({ block: 'nearest' }); }, [cursor]);

  const show = open && q.length > 0;
  let n = -1;
  return (
    <div ref={boxRef} className="global-search">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16" y2="16"/></svg>
      <input ref={inputRef} type="text" role="combobox" aria-expanded={show} aria-controls="gs-list" aria-activedescendant={show && flat.length ? `gs-${cursor}` : undefined}
        aria-label="Search everything" placeholder="Search anything" autoComplete="off" value={text}
        onChange={e => { setText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKeyDown} />
      <kbd>Ctrl K</kbd>
      {show && (
        <div id="gs-list" role="listbox" className="global-search-results" aria-busy={waiting}>
          {groups.map(g => (
            <div key={g.label} role="group" aria-label={g.label}>
              <div className="global-search-group">{g.label}</div>
              {g.items.map(item => {
                const i = ++n;
                return (
                  <button key={item.id} id={`gs-${i}`} type="button" role="option" aria-selected={i === cursor} tabIndex={-1}
                    onMouseMove={() => setCursor(i)} onClick={() => go(item)}>
                    <span>{item.title}</span>
                    {item.sub && <small>{item.sub}</small>}
                    {item.status && <em>{item.status.replace(/_/g, ' ')}</em>}
                  </button>
                );
              })}
            </div>
          ))}
          {!flat.length && <p>{waiting ? 'Searching…' : isError ? 'Search isn’t available right now. Please try again.' : q.length < 2 ? 'Keep typing to search records' : `Nothing found for “${q}”`}</p>}
        </div>
      )}
    </div>
  );
}
