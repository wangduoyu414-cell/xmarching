import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';
import type { TableRef } from 'antd/es/table';
import { useAuth } from './auth';
import { navigationMemory, navigationOwner } from './navigation-memory';

export function useListReturn<T>(scope: string, initial: T, remember = true) {
  const { me } = useAuth();
  const owner = navigationOwner(me);
  const key = owner + ':' + scope;
  const [snapshot, setSnapshot] = useState(() => ({
    key,
    value: (remember ? navigationMemory.read<T>(owner, scope) : undefined) ?? initial,
  }));
  const current =
    snapshot.key === key
      ? snapshot.value
      : ((remember ? navigationMemory.read<T>(owner, scope) : undefined) ?? initial);
  const latest = useRef(current);
  useEffect(() => {
    latest.current = current;
  }, [current]);
  const update = useCallback(
    (action: SetStateAction<T>) => {
      const next =
        typeof action === 'function' ? (action as (value: T) => T)(latest.current) : action;
      latest.current = next;
      if (remember) navigationMemory.write(owner, scope, next);
      setSnapshot({ key, value: next });
    },
    [owner, scope, key, remember],
  );
  return [current, update, owner] as const;
}

/** Only remember list controls and an opaque row identifier, never drawer or form data. */
export function useTableReturn<T extends object>(scope: string, initialFilters: T) {
  const [state, setState, owner] = useListReturn(scope, {
    page: 1,
    pageSize: 20,
    filters: initialFilters,
    anchor: undefined as string | undefined,
  });
  const setPage = (page: number, pageSize = state.pageSize) =>
    setState((current) =>
      current.page === page && current.pageSize === pageSize
        ? current
        : { ...current, page, pageSize, anchor: undefined },
    );
  const setFilters = (patch: Partial<T>) =>
    setState((current) => ({
      ...current,
      page: 1,
      filters: { ...current.filters, ...patch },
      anchor: undefined,
    }));
  const rememberRow = (anchor: string) => {
    if (anchor) setState((current) => ({ ...current, anchor }));
  };
  return { ...state, owner, setPage, setFilters, rememberRow };
}

/** Restore the last row once data arrives after returning to a list. */
function useRowAnchor<T>(
  scope: string,
  row: string | undefined,
  ready: boolean,
  getElement: (ref: T) => HTMLDivElement,
) {
  const container = useRef<T>(null);
  const restored = useRef('');
  useEffect(() => {
    if (!ready || restored.current === scope) return;
    const id = requestAnimationFrame(() => {
      const ref = container.current;
      if (!ref) return;
      const root = getElement(ref);
      const target = row
        ? Array.from(root.querySelectorAll<HTMLElement>('[data-row-key]')).find(
            (node) => node.dataset.rowKey === row,
          )
        : undefined;
      target?.scrollIntoView({ block: 'center' });
      restored.current = scope;
    });
    return () => cancelAnimationFrame(id);
  }, [scope, row, ready, getElement]);
  return container;
}

const divRoot = (element: HTMLDivElement) => element;
const tableRoot = (ref: TableRef) => ref.nativeElement;

export function useReturnRow(scope: string, row: string | undefined, ready: boolean) {
  return useRowAnchor(scope, row, ready, divRoot);
}

export function useReturnTable(scope: string, row: string | undefined, ready: boolean) {
  return useRowAnchor(scope, row, ready, tableRoot);
}
