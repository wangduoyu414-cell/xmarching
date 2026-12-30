import { createContext, useContext, useLayoutEffect, useMemo } from 'react';

import { editorStatus, trackEditor, type PendingEditors } from './editor-leave';
export const ExitGuard = createContext<PendingEditors | null>(null);

export function useExitRegistry(): PendingEditors {
  return useMemo(() => new Map(), []);
}

export function useExitGuard(dirty: boolean, busy: boolean) {
  const pending = useContext(ExitGuard);
  useLayoutEffect(() => trackEditor(pending, editorStatus(dirty, busy)), [pending, dirty, busy]);
}
