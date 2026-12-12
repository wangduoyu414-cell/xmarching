import { RegistrationTransitions } from '../src/domain/registrations/transitions';
import { Results } from '../src/domain/results/results';
import { eventShows } from '../src/domain/ecosystem/content-pack-sources';
import { resultPublication, resultTeamVisible } from '../src/domain/registrations/publication';
import {
  requireResultPublication,
  resultPublicationPreview,
} from '../src/domain/results/result-publication';

const records = [
  {
    targetId: 'event',
    teamId: 'name',
    teamName: 'Name only',
    status: 'AWAITING_PAYMENT',
    publication: { mode: 'NAME', reference: 'approved' },
  },
  {
    targetId: 'event',
    teamId: 'hidden',
    teamName: 'Private',
    status: 'CONFIRMED',
    publication: { mode: 'NONE' },
  },
  {
    targetId: 'event',
    teamId: 'confirmed',
    teamName: 'Confirmed',
    status: 'CONFIRMED',
    publication: { mode: 'NAME' },
  },
];
const tx = {
  registration: { findMany: jest.fn().mockResolvedValue(records) },
  team: {
    findMany: jest.fn().mockResolvedValue([
      { id: 'name', status: 'DRAFT', logoFileId: 'private-photo' },
      { id: 'hidden', status: 'PUBLISHED', logoFileId: 'other-photo' },
      { id: 'confirmed', status: 'DRAFT' },
      { id: 'external', status: 'PUBLISHED', name: { en: 'External' } },
    ]),
  },
};

test('publication roster separates payment status, name-only consent and independent external teams', async () => {
  const preview = await resultPublicationPreview(tx as never, 'event', [
    { teamId: 'name' },
    { teamId: 'external' },
  ]);
  expect(preview).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        teamId: 'name',
        registrationStatus: 'AWAITING_PAYMENT',
        visible: true,
        photoVisible: false,
      }),
      expect.objectContaining({
        teamId: 'hidden',
        registrationStatus: 'CONFIRMED',
        visible: false,
      }),
      expect.objectContaining({ teamId: 'confirmed', visible: true, hasResult: false }),
      expect.objectContaining({ teamId: 'external', registrationStatus: null, visible: true }),
    ]),
  );
  await expect(
    requireResultPublication(tx as never, 'event', [{ teamId: 'hidden' }]),
  ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  await expect(
    requireResultPublication(tx as never, 'event', [{ teamId: 'name' }, { teamId: 'external' }]),
  ).resolves.toBeUndefined();
});

test('withdrawal wins over another grant and is scoped to the event', async () => {
  const mode = await resultPublication(
    {
      registration: {
        findMany: async () => [
          ...records,
          { targetId: 'event', teamId: 'name', publication: { mode: 'NONE' } },
        ],
      },
    } as never,
    ['event'],
  );
  expect(mode('event', 'name')).toBe('NONE');
  expect(mode('other-event', 'name')).toBeNull();
  expect(resultTeamVisible(mode('event', 'name'), 'PUBLISHED')).toBe(false);
  expect(resultTeamVisible(null, 'PUBLISHED')).toBe(true);
  expect(resultTeamVisible(null, 'DRAFT')).toBe(false);
});

function service(db = {}) {
  return new RegistrationTransitions(
    ...([
      db,
      { changed: jest.fn(), view: jest.fn() },
      {},
      {},
      { write: jest.fn() },
      { register: jest.fn(), revalidate: jest.fn() },
      { adoptPublicImage: jest.fn() },
      {},
    ] as unknown as ConstructorParameters<typeof RegistrationTransitions>),
  );
}

test('approval creates a minimal draft without adopting photo or introduction; existing profiles are untouched', async () => {
  const create = jest.fn(async ({ data }) => data);
  const transaction = {
    locale: { findFirstOrThrow: async () => ({ code: 'en' }) },
    team: {
      create,
      findFirst: async () => ({ id: 'existing', status: 'PUBLISHED', logoFileId: 'prior' }),
    },
  };
  const row = {
    teamName: 'New team',
    locale: 'en',
    country: 'CN',
    city: 'City',
    teamPhotoFileId: 'photo',
    teamIntro: 'Private introduction',
  };
  const draft = await service()['ensureTeam'](transaction as never, row as never, 'admin');
  expect(draft).toMatchObject({ status: 'DRAFT', name: { en: 'New team' } });
  expect(draft.logoFileId).toBeUndefined();
  expect(draft.intro).not.toEqual('Private introduction');
  await expect(
    service()['ensureTeam'](transaction as never, { ...row, teamId: 'existing' } as never, 'admin'),
  ).resolves.toMatchObject({ status: 'PUBLISHED', logoFileId: 'prior' });
  expect(create).toHaveBeenCalledTimes(1);
});

test('a stale publication decision fails before changing authorization', async () => {
  const update = jest.fn();
  const row = {
    id: 'registration',
    targetType: 'EVENT',
    userId: 'user',
    targetId: 'event',
    updatedAt: new Date('2026-12-12T00:00:00Z'),
  };
  const transaction = {
    $executeRaw: jest.fn(),
    $queryRaw: jest.fn(),
    registration: { findFirst: async () => row, findUniqueOrThrow: async () => row, update },
  };
  const instance = service({
    client: { $transaction: (fn: (t: unknown) => unknown) => fn(transaction) },
  });
  await expect(
    instance.publication(
      'registration',
      { mode: 'NAME', reference: 'Approved', expectedUpdatedAt: '2026-12-11T00:00:00Z' },
      { adminId: 'admin', ip: '', ua: '' },
      'en',
    ),
  ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  expect(update).not.toHaveBeenCalled();
});

test('a new explicit grant supersedes an old cancellation, and a later withdrawal takes effect', async () => {
  const rows = [
    { targetId: 'event', teamId: 'team', publication: { mode: 'NONE' } },
    {
      targetId: 'event',
      teamId: 'team',
      publication: { mode: 'NAME', decidedAt: '2026-12-12T01:00:00Z' },
    },
  ];
  const tx = { registration: { findMany: async () => rows } };
  expect((await resultPublication(tx as never, ['event']))('event', 'team')).toBe('NAME');
  rows.push({
    targetId: 'event',
    teamId: 'team',
    publication: { mode: 'NONE', decidedAt: '2026-12-12T02:00:00Z' },
  });
  expect((await resultPublication(tx as never, ['event']))('event', 'team')).toBe('NONE');
});

test('public event results show authorized draft names without photos, omit private teams and retain external results', async () => {
  const rows = ['name', 'hidden', 'external'].map((teamId, index) => ({
    teamId,
    eventId: 'event',
    divisionCode: '',
    place: index + 1,
    totalScore: 80,
    captions: [],
  }));
  const client = {
    ...tx,
    event: {
      findFirst: async () => ({ id: 'event', slug: 'event', name: { en: 'Event' }, divisions: [] }),
    },
    eventResult: { findMany: async () => rows },
    locale: { findMany: async () => [{ code: 'en', isDefault: true }] },
    resultCorrection: { findMany: async () => [] },
    $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
  };
  const review = {
    teamRef: async (team: { id: string; logoFileId?: string | null }) => ({
      id: team.id,
      logo: team.logoFileId ?? null,
    }),
  };
  const unused = {} as never;
  const service = new Results({ client } as never, unused, unused, unused, unused, review as never);
  const result = await service.publicView('event', 'en');
  expect(result.divisions[0].entries.map((r) => r.team.id)).toEqual(['name', 'external']);
  expect(result.divisions[0].entries[0].team.logo).toBeNull();
});

test('revocation invalidates archive and community caches as well as the result board', async () => {
  const row = {
    id: 'registration',
    targetType: 'EVENT',
    targetId: 'event',
    teamId: 'team',
    userId: 'user',
    status: 'CONFIRMED',
    updatedAt: new Date('2026-12-12T00:00:00Z'),
    publication: { mode: 'NAME' },
  };
  const transaction = {
    $executeRaw: jest.fn(),
    $queryRaw: jest.fn(),
    registration: {
      findFirst: async () => row,
      findUniqueOrThrow: async () => row,
      update: async ({ data }: { data: object }) => ({ ...row, ...data }),
    },
  };
  const instance = service({
    client: { $transaction: (fn: (t: unknown) => unknown) => fn(transaction) },
  });
  await instance.publication(
    row.id,
    { mode: 'NONE', reference: 'Withdrawn', expectedUpdatedAt: row.updatedAt.toISOString() },
    { adminId: 'admin', ip: '', ua: '' },
    'en',
  );
  expect(instance['jobs'].revalidate).toHaveBeenCalledWith(
    expect.arrayContaining(['rankings', 'teams', 'events', 'archive', 'community']),
  );
});

test('name-only or withdrawn registrations cannot supply event credit/card links even when their shows remain independently public', async () => {
  const links = [
    { teamId: 'name', showId: 'public-name-show' },
    { teamId: 'hidden', showId: 'public-hidden-show' },
    { teamId: 'external', showId: 'independent-show' },
  ];
  const findShows = jest.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
    links
      .filter((link) => where.id.in.includes(link.showId))
      .map((link) => ({ id: link.showId, teamId: link.teamId })),
  );
  const transaction = {
    eventResult: { findMany: async () => links },
    registration: {
      findMany: async ({ select }: { select: { publication?: boolean } }) =>
        select.publication ? records : links,
    },
    show: { findMany: findShows },
    team: { findMany: async () => links.map((link) => ({ id: link.teamId })) },
  };
  expect(await eventShows(transaction as never, 'event')).toEqual([
    { id: 'independent-show', teamId: 'external' },
  ]);
  expect(findShows).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ id: { in: ['independent-show'] }, status: 'PUBLISHED' }),
    }),
  );
});
