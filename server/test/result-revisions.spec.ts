import { sha256 } from '../src/common/crypto';
import {
  checkResultRevision,
  planReplacement,
  resultChanges,
  resultWorkspace,
} from '../src/domain/results/result-revisions';
import { EventResult, Prisma } from '../src/generated/prisma/client';
import { Results } from '../src/domain/results/results';

const row: EventResult = {
  eventId: 'event',
  id: 'original',
  teamId: 'team',
  divisionCode: '',
  showId: null,
  place: 1,
  totalScore: new Prisma.Decimal('82.125'),
  award: null,
  awardLabel: null,
  captions: [],
  sort: 0,
  published: true,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
const input = { teamId: row.teamId, place: 1, totalScore: 90, captions: [] };

test('workspace exposes only its versioned snapshot and keeps raw rows private to the write transaction', async () => {
  const tx = {
    event: { findFirst: jest.fn().mockResolvedValue({ id: row.eventId }) },
    eventResult: { findMany: jest.fn().mockResolvedValue([row]) },
    resultDraft: { findUnique: jest.fn().mockResolvedValue(null) },
    registration: { findMany: jest.fn().mockResolvedValue([]) },
    team: { findMany: jest.fn().mockResolvedValue([{ id: 'team', status: 'PUBLISHED' }]) },
  };
  const db = { client: { $transaction: (run: (t: typeof tx) => unknown) => run(tx) } };
  const unused = {} as never;
  const service = new Results(db as never, unused, unused, unused, unused, unused);
  await expect(service.workspace(row.eventId)).resolves.toMatchObject(resultWorkspace([row], null));
  expect(tx.eventResult.findMany).toHaveBeenCalledTimes(1);
});

test('working copies keep legacy revisions and protect both sides of a correction against concurrent changes', () => {
  const original = resultWorkspace([row], null);
  expect(original.revision).toBe(
    sha256(JSON.stringify([{ ...row, totalScore: 82.125, divisionCode: null }])),
  );
  const draft = { items: [{ ...input, published: false }] };
  const current = resultWorkspace([row], draft);
  expect(current.working).toEqual(draft.items);
  expect(current.official).toEqual(original.official);
  expect(() => checkResultRevision(current, original.revision)).toThrow('VERSION_CONFLICT');
  const merged = resultWorkspace([{ ...row, showId: 'merged' }], draft);
  expect(() => checkResultRevision(merged, current.revision)).toThrow('VERSION_CONFLICT');
  expect(() => checkResultRevision(current)).toThrow('VERSION_CONFLICT');
});

test('first release stays compatible and corrections allow either a draft or a direct, explained release', () => {
  const post = { items: [input], published: true };
  expect(planReplacement(resultWorkspace([], null), post).correcting).toBe(false);
  const first = resultWorkspace([{ ...row, published: false }], null);
  expect(() => planReplacement(first, post)).toThrow('VERSION_CONFLICT');
  expect(planReplacement(first, { ...post, expectedRevision: first.revision }).correcting).toBe(
    false,
  );
  const current = resultWorkspace([row], null);
  expect(() => planReplacement(current, post)).toThrow('VERSION_CONFLICT');
  const edit = { ...post, expectedRevision: current.revision };
  expect(() => planReplacement(current, { ...edit, correctionReason: '   ' })).toThrow(
    'VALIDATION_FAILED',
  );
  expect(() => planReplacement(current, { ...edit, items: [], published: false })).toThrow(
    'VALIDATION_FAILED',
  );
  expect(planReplacement(current, { ...edit, published: false }).draftOnly).toBe(true);
  expect(planReplacement(current, { ...edit, correctionReason: '  corrected  ' })).toEqual({
    correcting: true,
    draftOnly: false,
    reason: 'corrected',
  });
});

test('publication reuses IDs by team and division, skips identical rows and deletes only omitted entries', () => {
  const candidate = {
    ...row,
    id: 'new',
    totalScore: 82.125,
    awardLabel: Prisma.DbNull,
    captions: [],
  };
  const old = [
    { ...row, divisionCode: 'OPEN', id: 'kept' },
    row,
    { ...row, teamId: 'other', id: 'removed' },
  ];
  const changed = { ...candidate, divisionCode: 'open', totalScore: 90 };
  const added = { ...candidate, teamId: 'added' };
  expect(resultChanges(old, [candidate, changed, added])).toEqual({
    updated: [{ ...changed, id: 'kept' }],
    added: [added],
    removed: ['removed'],
  });
});
