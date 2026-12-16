'use client';
import { useEffect } from 'react';

export const SEARCH_EVENT = 'gkm:search';

// The global search bar opens lists as /page?q=term. This feeds that term into
// the page's own search box: on load, and when it is already open.
export function useUrlSearch(apply: (q: string) => void) {
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('q');
    if (q) apply(q);
    const onSearch = (e: Event) => apply((e as CustomEvent<string>).detail);
    window.addEventListener(SEARCH_EVENT, onSearch);
    return () => window.removeEventListener(SEARCH_EVENT, onSearch);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}
