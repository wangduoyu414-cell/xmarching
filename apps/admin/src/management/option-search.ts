import { useEffect, useState } from 'react';
import type { Params } from './model';

export function useSearchReady(term: string) {
  const [settled, setSettled] = useState(term);
  useEffect(() => {
    if (term === settled) return;
    const timer = window.setTimeout(() => setSettled(term), 250);
    return () => window.clearTimeout(timer);
  }, [term, settled]);
  return !term || term === settled;
}

export function optionKey(
  resource: string,
  locale: string,
  search: string,
  page: number,
  fixedQuery: Params,
  owner: string,
) {
  return ['desk-options', resource, locale, search, page, fixedQuery, owner] as const;
}
