import { useState } from 'react';
import { reconcileEditorSnapshot, type EditorSnapshot } from './editor-snapshot';

export function useEditorSnapshot<T extends { version: number }>(
  scope: string,
  incoming: T | undefined,
  dirty: boolean,
) {
  const [snapshot, setSnapshot] = useState<EditorSnapshot<T>>({ scope, record: incoming });
  const current = reconcileEditorSnapshot(snapshot, scope, incoming, dirty);
  if (current !== snapshot) setSnapshot(current);
  return [current.record, (record: T) => setSnapshot({ scope, record })] as const;
}
