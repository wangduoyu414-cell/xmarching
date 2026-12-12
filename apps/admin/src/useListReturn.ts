import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';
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

/** Restore the last row once data arrives after returning to a list. */
export function useReturnRow(scope: string, row: string | undefined, ready: boolean) {
  const container = useRef<HTMLDivElement>(null);
  const restored = useRef('');
  useEffect(() => {
    if (!ready || restored.current === scope) return;
    const id = requestAnimationFrame(() => {
      const target = row
        ? Array.from(container.current?.querySelectorAll<HTMLElement>('[data-row-key]') ?? []).find(
            (node) => node.dataset.rowKey === row,
          )
        : undefined;
      target?.scrollIntoView({ block: 'center' });
      restored.current = scope;
    });
    return () => cancelAnimationFrame(id);
  }, [scope, row, ready]);
  return container;
}
