import type { GraphTx } from '../src/domain/ecosystem/graph-access';
import {
  historyName,
  similarHistoryNames,
  updateDraftLinks,
} from '../src/domain/ecosystem/history-drafts';

test('duplicate candidates normalize punctuation/case and allow one character change without merging', () => {
  expect(historyName('ＡＢＣ · 乐团')).toBe('abc乐团');
  const report = similarHistoryNames([
    { id: 'a', name: '同拍行进乐团' },
    { id: 'b', name: '同拍行進乐团' },
    { id: 'c', name: '阳光交响乐团' },
  ]);
  expect(report.pairs.map((p) => [p.left.id, p.right.id])).toEqual([['a', 'b']]);
  expect(report.truncated).toBe(false);
});

test('draft maintenance rejects same-division collisions and concurrent edits, and never updates an unchanged draft', async () => {
  const eventId = 'event';
  const old = { eventId, teamId: 'source', divisionCode: 'A' };
  const other = { eventId, teamId: 'target', divisionCode: 'a' };
  const draft = { eventId, items: [old, other], updatedAt: new Date() };
  const writes: unknown[] = [];
  const tx = {
    $queryRaw: async () => [],
    resultDraft: {
      findMany: async () => [draft],
      updateMany: async (v: unknown) => {
        writes.push(v);
        return { count: 0 };
      },
    },
  } as unknown as GraphTx;
  const merge = () =>
    updateDraftLinks(tx, [eventId], (_, r) =>
      r.teamId === 'source' ? { ...r, teamId: 'target' } : r,
    );
  await expect(merge()).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
  expect(writes).toHaveLength(0);
  draft.items = [old];
  await updateDraftLinks(tx, [eventId], (_, row) => row);
  expect(writes).toHaveLength(0);
  await expect(merge()).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  expect(writes).toEqual([
    {
      where: { eventId, updatedAt: draft.updatedAt },
      data: { items: [{ ...old, teamId: 'target' }] },
    },
  ]);
});
