import { expect, it } from 'vitest';
import { reconcileEditorSnapshot } from './editor-snapshot';

it('reconnecting preserves the visible draft and its original write version', () => {
  const visible = { scope: 'actor-a:article-a', record: { version: 1, title: 'original' } };
  const incoming = { version: 2, title: 'other editor saved' };
  const retained = reconcileEditorSnapshot(visible, visible.scope, incoming, true);
  expect(retained).toBe(visible);
  expect(retained.record?.version).toBe(1);
  expect(reconcileEditorSnapshot(retained, visible.scope, incoming, false).record).toBe(incoming);
});

it('a successful save or confirmed reload advances the snapshot without accepting a late older response', () => {
  const accepted = { scope: 'actor-a:page-a', record: { version: 4, title: 'accepted' } };
  expect(
    reconcileEditorSnapshot(accepted, accepted.scope, { version: 3, title: 'late' }, false),
  ).toBe(accepted);
  expect(reconcileEditorSnapshot(accepted, accepted.scope, undefined, false)).toBe(accepted);
});

it.each(['actor-a:article-b', 'actor-b:article-a', 'actor-a-revoked:article-a'])(
  'changing record or authorization to %s never inherits the previous dirty draft',
  (scope) => {
    const previous = { scope: 'actor-a:article-a', record: { version: 4, title: 'private draft' } };
    expect(reconcileEditorSnapshot(previous, scope, undefined, true)).toEqual({
      scope,
      record: undefined,
    });
    const next = { version: 1, title: 'different record' };
    expect(reconcileEditorSnapshot(previous, scope, next, true).record).toBe(next);
  },
);
