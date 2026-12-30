import { createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import {
  editorStatus,
  leaveDecision,
  protectUnload,
  trackEditor,
  type PendingEditors,
} from './editor-leave';

describe('editor navigation with real browser events and route history', () => {
  it.each(['continue', 'discard'])(
    'retains the edit or resumes the blocked route on %s',
    async (choice) => {
      const router = createMemoryRouter([{ path: '/list' }, { path: '/edit' }], {
        initialEntries: ['/list', '/edit'],
      });
      const status = editorStatus(true, false);
      const block = () => leaveDecision(status, 'navigate') !== 'proceed';
      const target = new EventTarget();
      const release = protectUnload(target, status);
      const refresh = () => target.dispatchEvent(new Event('beforeunload', { cancelable: true }));
      try {
        router.getBlocker('editor', block);
        await router.navigate(-1);
        const blocker = router.getBlocker('editor', block);
        expect(router.state.location.pathname).toBe('/edit');
        expect(refresh()).toBe(false);
        if (blocker.state !== 'blocked') throw new Error('Expected blocked navigation');
        if (choice === 'discard') {
          blocker.proceed();
          await Promise.resolve();
          expect(router.state.location.pathname).toBe('/list');
        } else {
          blocker.reset();
          expect(router.state.location.pathname).toBe('/edit');
          expect(refresh()).toBe(false);
        }
      } finally {
        release?.();
        router.dispose();
      }
      expect(refresh()).toBe(true);
    },
  );

  it.each([true, false])(
    'blocks closing, navigation and refresh while busy (dirty=%s)',
    (dirty) => {
      const status = editorStatus(dirty, true);
      const target = new EventTarget();
      const release = protectUnload(target, status);
      for (const action of ['close', 'navigate', 'reload'] as const) {
        expect(leaveDecision(status, action)).toBe('stay');
      }
      expect(target.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
      release?.();
    },
  );

  it.each([true, false])(
    'always requests confirmation to load a new version (dirty=%s)',
    (dirty) => {
      const status = editorStatus(dirty, false);
      expect(leaveDecision(status, 'reload')).toBe('confirm');
      expect(leaveDecision(status, 'close')).toBe(dirty ? 'confirm' : 'proceed');
      expect(leaveDecision(status, 'navigate')).toBe(dirty ? 'confirm' : 'proceed');
    },
  );

  it('unmounting one editor never removes another editor’s sign-out protection', () => {
    const pending: PendingEditors = new Map();
    const closeA = trackEditor(pending, editorStatus(true, false));
    const closeB = trackEditor(pending, editorStatus(true, true));
    trackEditor(pending, editorStatus(false, false));
    expect([...pending.values()]).toEqual(['dirty', 'busy']);
    closeB?.();
    expect([...pending.values()]).toEqual(['dirty']);
    closeA?.();
    expect(pending.size).toBe(0);
  });
});
