import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react';
import { useDailyLeave } from '../content/useDailyLeave';
import type { DialogStatus } from '../content/useDialogLeave';

const Activity = createContext<((id: string, state: DialogStatus) => void) | null>(null);

function LeaveGuard({ busy }: { busy: boolean }) {
  useDailyLeave(true, busy);
  return null;
}

export function ResourceLeave({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<Record<string, DialogStatus>>({});
  const report = useCallback((id: string, state: DialogStatus) => {
    setActive((current) => {
      if ((current[id] ?? 'idle') === state) return current;
      const next = { ...current };
      if (state === 'idle') delete next[id];
      else next[id] = state;
      return next;
    });
  }, []);
  const states = Object.values(active);
  return (
    <Activity.Provider value={report}>
      {children}
      {states.length > 0 && <LeaveGuard busy={states.includes('busy')} />}
    </Activity.Provider>
  );
}

export function useResourceActivity(state: DialogStatus) {
  const report = useContext(Activity);
  const id = useId();
  useLayoutEffect(() => {
    if (!report || state === 'idle') return;
    report(id, state);
    return () => report(id, 'idle');
  }, [id, report, state]);
}
