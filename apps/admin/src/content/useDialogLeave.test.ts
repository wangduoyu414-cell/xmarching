import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDialogGuard, useDialogLeave, type DialogStatus } from './useDialogLeave';

// Drive the dialog and its host separately so unmounting the editor can be tested
// without mounting Ant Design or a browser history router.
const host = vi.hoisted(() => ({
  status: 'idle' as DialogStatus,
  cleanup: [] as (() => void)[],
  confirm: vi.fn(),
  blocker: { state: 'blocked', reset: vi.fn(), proceed: vi.fn() },
  useBlocker: vi.fn(),
}));
vi.mock('react', () => {
  const run = (effect: () => (() => void) | undefined) => {
    const cleanup = effect();
    if (cleanup) host.cleanup.push(cleanup);
  };
  return {
    useEffect: run,
    useLayoutEffect: run,
    useState: () => [host.status, (status: DialogStatus) => (host.status = status)],
  };
});
vi.mock('react-router', () => ({ useBlocker: host.useBlocker }));
vi.mock('antd', () => ({
  App: { useApp: () => ({ modal: { confirm: host.confirm }, message: { info: vi.fn() } }) },
}));
vi.mock('../i18n', () => ({ useI18n: () => ({ pick: (labels: string[]) => labels[0] }) }));

function DialogHarness(dirty: boolean, busy: boolean) {
  const report = useDialogLeave();
  const leave = useDialogGuard(report, dirty, busy);
  host.useBlocker.mockClear();
  useDialogLeave();
  expect(host.useBlocker).toHaveBeenCalledExactlyOnceWith(dirty || busy);
  return leave;
}

describe('dialog edits share the page navigation guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('window', new EventTarget());
    host.status = 'idle';
    host.useBlocker.mockImplementation((blocked) =>
      blocked ? host.blocker : { state: 'unblocked' },
    );
    host.confirm.mockReturnValue({ destroy: vi.fn() });
    return () => {
      host.cleanup.splice(0).forEach((cleanup) => cleanup());
      vi.unstubAllGlobals();
    };
  });

  it('keeps dirty edits on back cancellation, warns on refresh, and clears on unmount', () => {
    DialogHarness(true, false);
    const confirmation = host.confirm.mock.calls[0][0];
    confirmation.onCancel();
    expect(host.blocker.reset).toHaveBeenCalledOnce();
    expect(host.blocker.proceed).not.toHaveBeenCalled();
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
    host.cleanup.splice(0).forEach((cleanup) => cleanup());
    expect(host.status).toBe('idle');
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  });

  it('continues the blocked navigation only when the editor confirms', () => {
    DialogHarness(true, false);
    expect(host.blocker.proceed).not.toHaveBeenCalled();
    host.confirm.mock.calls[0][0].onOk();
    expect(host.blocker.proceed).toHaveBeenCalledOnce();
    expect(host.blocker.reset).not.toHaveBeenCalled();
  });

  it.each([true, false])('blocks navigation, close and reload while busy (dirty=%s)', (dirty) => {
    const leave = DialogHarness(dirty, true);
    const next = vi.fn();
    leave(next);
    leave(next, 'reload');
    expect(host.blocker.reset).toHaveBeenCalledOnce();
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
    expect(next).not.toHaveBeenCalled();
    expect(host.confirm).not.toHaveBeenCalled();
  });

  it.each([true, false])('reloads only after explicit confirmation (dirty=%s)', (dirty) => {
    const leave = DialogHarness(dirty, false);
    const reload = vi.fn();
    host.confirm.mockClear();
    leave(reload, 'reload');
    expect(reload).not.toHaveBeenCalled();
    host.confirm.mock.calls[0][0].onOk();
    expect(reload).toHaveBeenCalledOnce();
  });
});
