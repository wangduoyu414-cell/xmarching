import { RegistrationTransitions } from '../src/domain/registrations/transitions';
import { validateSync } from 'class-validator';
import {
  MyRegistrationQueryDto,
  RegistrationQueryDto,
} from '../src/domain/registrations/registration.dto';
import { Registrations } from '../src/domain/registrations/registrations';
import { Results } from '../src/domain/results/results';
import { Rankings } from '../src/domain/results/rankings';
import { PublicReview } from '../src/domain/review/public-review';
import { PublicEvents } from '../src/domain/events/events-public';
import { ContentPresentation } from '../src/domain/content/presentation';
import { eventShows, participationView } from '../src/domain/ecosystem/content-pack-sources';
import {
  resultPublication,
  resultTeamVisible,
  restrictedWorkTeams,
} from '../src/domain/registrations/publication';
import {
  requireResultPublication,
  resultPublicationPreview,
} from '../src/domain/results/result-publication';

test('my registration event filter combines the event with the authenticated owner only', () => {
  const eventId = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
  const query = Object.assign(new MyRegistrationQueryDto(), { eventId });
  const options = { whitelist: true, forbidNonWhitelisted: true };
  expect(validateSync(query, options)).toEqual([]);
  expect(Registrations.prototype.filter(query, 'owner')).toMatchObject({
    targetType: 'EVENT',
    targetId: eventId,
    userId: 'owner',
  });
  expect(
    validateSync(
      Object.assign(new MyRegistrationQueryDto(), {
        eventId: 'short',
        userId: 'other',
        q: 'search',
      }),
      options,
    )
      .map((error) => error.property)
      .sort(),
  ).toEqual(['eventId', 'q', 'userId']);
  expect(
    validateSync(Object.assign(new RegistrationQueryDto(), { eventId, q: 'search' }), options),
  ).toEqual([]);
});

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
  expect(mode('EVENT', 'NaMe')).toBe('NONE');
  expect(mode('EvEnT', 'CONFIRMED')).toBe('NAME');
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

test('a team can be corrected before an explicit decision but cannot lose a grant or withdrawal through reassignment', async () => {
  const actor = { adminId: 'admin', ip: '', ua: '' };
  const row = {
    id: 'registration',
    targetType: 'EVENT',
    userId: 'user',
    targetId: 'event',
    teamId: 'original',
    showId: null,
    publication: { mode: 'NONE' } as { mode: string; decidedAt?: string },
  };
  const update = jest.fn(async ({ data }) => ({ ...row, ...data }));
  const tx = {
    $executeRaw: jest.fn(),
    $queryRaw: jest.fn(),
    registration: { findFirst: async () => row, findUniqueOrThrow: async () => row, update },
    team: { findFirst: async () => ({ id: 'other' }) },
  };
  const instance = service({ client: { $transaction: (fn: (t: unknown) => unknown) => fn(tx) } });
  for (const mode of ['NAME', 'NONE']) {
    row.publication = { mode, decidedAt: '2026-12-12T00:00:00Z' };
    for (const teamId of ['other', null])
      await expect(instance.patch(row.id, { teamId }, actor, 'en')).rejects.toMatchObject({
        code: 'INVALID_STATE_TRANSITION',
      });
  }
  expect(update).not.toHaveBeenCalled();
  await instance.patch(row.id, { teamId: 'ORIGINAL', adminRemark: 'Reviewed' }, actor, 'en');
  expect(update.mock.calls[0][0].data).not.toHaveProperty('publication');
  row.publication = { mode: 'NONE' };
  await instance.patch(row.id, { teamId: 'other' }, actor, 'en');
  expect(update.mock.calls[1][0].data).toMatchObject({
    teamId: 'other',
    publication: { mode: 'NONE' },
  });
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

test.each(['DRAFT', 'PUBLISHED'])(
  'results and rankings never link a name-only %s team',
  async (status) => {
    const rows = ['name', 'hidden', 'external'].map((teamId, index) => ({
      id: 'result-' + teamId,
      showId: 'show-' + teamId,
      teamId,
      eventId: 'event',
      divisionCode: '',
      place: index + 1,
      totalScore: 80,
      captions: [],
    }));
    const client = {
      ...tx,
      team: {
        findMany: async () => [
          {
            id: 'name',
            status,
            slug: 'private-slug',
            country: 'CN',
            name: { en: 'Name only' },
            logoFileId: 'private-photo',
          },
          { id: 'hidden', status: 'PUBLISHED' },
          { id: 'external', status: 'PUBLISHED' },
        ],
      },
      event: {
        findMany: async () => [{ id: 'event', divisions: [] }],
        findFirst: async () => ({
          id: 'event',
          seasonId: 'season',
          slug: 'event',
          name: { en: 'Event' },
          divisions: [],
        }),
      },
      featureFlag: { findUnique: async () => ({ enabled: true }) },
      season: {
        findMany: async () => [{ id: 'season' }],
        findFirst: async () => ({ id: 'season' }),
      },
      show: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'show-external',
            teamId: 'external',
            seasonId: 'season',
            title: { en: 'Suite' },
            coverFileId: 'photo',
          },
        ]),
      },
      file: { findMany: jest.fn().mockResolvedValue([]) },
      eventResult: { findMany: async () => rows },
      locale: { findMany: async () => [{ code: 'en', isDefault: true }] },
      resultCorrection: { findMany: async () => [] },
      $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
    };
    const unused = {} as never;
    const db = { client } as never;
    const review = new PublicReview(db, new ContentPresentation(db, unused), unused, unused);
    const service = new Results(db, unused, unused, unused, unused, review);
    const result = await service.publicView('event', 'en');
    const nameOnly = { name: 'Name only', logo: null, publicProfile: false };
    expect(result.divisions[0].entries).toHaveLength(2);
    expect(result.divisions[0].entries[0].team).toEqual(nameOnly);
    expect(result.divisions[0].entries[1].team.publicProfile).toBe(true);
    expect(result.divisions[0].entries[0]).not.toHaveProperty('show');
    expect(result.divisions[0].entries[1].show).toEqual({
      id: 'show-external',
      title: 'Suite',
      cover: null,
    });
    expect(client.show.findMany).toHaveBeenCalledTimes(1);
    expect(client.show.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: { in: ['show-external'] },
          status: 'PUBLISHED',
          deletedAt: null,
          mergedIntoId: null,
        },
      }),
    );
    expect(client.file.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: { in: ['photo'] },
          bucket: 'PUBLIC',
          status: 'READY',
          mime: { startsWith: 'image/' },
        },
      }),
    );
    const cache = { remember: (...args: unknown[]) => (args.at(-1) as () => Promise<unknown>)() };
    const rankings = new Rankings(
      db,
      cache as never,
      { get: async () => ({}) } as never,
      unused,
      review,
    );
    const board = await rankings.view({ type: 'OFFICIAL', page: 1, pageSize: 20 }, 'en');
    expect(board.entries).toMatchObject([
      { team: { id: 'external', publicProfile: true } },
      { team: nameOnly },
    ]);
    expect(board.entries[1]).toHaveProperty('team', nameOnly);
  },
);

test('the same public team has independent schedule and work permissions at each event', async () => {
  const team = {
    id: 'team',
    name: { en: 'Band' },
    slug: 'band',
    country: 'CN',
    logoFileId: 'badge',
    status: 'PUBLISHED',
  };
  const empty = { findMany: async () => [] };
  const client = {
    event: {
      findFirst: async ({ where }: { where: { slug: string } }) => ({
        id: where.slug,
        startAt: new Date(),
        endAt: new Date(),
        timezone: 'UTC',
        divisions: [],
        venue: {},
        seo: {},
        priceBase: null,
      }),
    },
    eventScheduleItem: {
      findMany: async () => [{ id: 'slot', teamId: team.id, title: { en: 'Final' } }],
    },
    registration: {
      findMany: async () => [
        { targetId: 'restricted', teamId: team.id, publication: { mode: 'NAME' } },
        { targetId: 'withdrawn', teamId: team.id, publication: { mode: 'NONE' } },
      ],
    },
    team: { findMany: async () => [team], findFirst: async () => team },
    work: {
      findMany: async ({ where }: { where: { eventId: string } }) => [
        { id: 'work', eventId: where.eventId, teamId: team.id, video: {} },
      ],
    },
    season: { findFirst: async () => ({}), findUniqueOrThrow: async () => ({}) },
    locale: { findMany: async () => [{ code: 'en', isDefault: true }] },
    country: { findUniqueOrThrow: async () => ({}) },
    eventMedia: empty,
    file: empty,
    articleCategory: empty,
    article: empty,
  };
  const db = { client } as never;
  const image = jest.fn(async (id: string) => (id ? { id } : null));
  const presentation = { image } as never;
  const unused = {} as never;
  const service = new PublicEvents(
    db,
    { occupied: async () => new Map() } as never,
    presentation,
    unused,
    { get: async () => ({}) } as never,
    { list: async () => [] } as never,
    unused,
    unused,
    new PublicReview(db, presentation, unused, unused),
  );
  const restricted = await service.detail('restricted', 'en');
  expect(restricted.scheduleItems[0].team).toEqual({
    name: 'Band',
    publicProfile: false,
    logo: null,
  });
  expect(restricted.works).toEqual([]);
  const withdrawn = await service.detail('withdrawn', 'en');
  expect(withdrawn.scheduleItems[0]).toMatchObject({ title: 'Final', team: null });
  expect(withdrawn.works).toEqual([]);
  expect(image.mock.calls.flat()).not.toContain('badge');
  const independent = await service.detail('public', 'en');
  expect(independent.scheduleItems[0].team).toMatchObject({
    slug: 'band',
    publicProfile: true,
    logo: { id: 'badge' },
    countryCode: 'CN',
  });
  expect(independent.works).toHaveLength(1);
});

test('a published team profile cannot link back to name-only or withdrawn results', async () => {
  const events = ['name', 'withdrawn', 'public'].map((id) => ({
    id,
    divisions: [],
    startAt: new Date(),
  }));
  const empty = { findMany: async () => [] };
  const client = {
    team: {
      findUnique: async () => ({ id: 'team', status: 'PUBLISHED' }),
      findFirst: async () => ({ id: 'team', status: 'PUBLISHED' }),
    },
    registration: {
      findMany: async () => [
        { targetId: 'name', teamId: 'team', publication: { mode: 'NAME' } },
        { targetId: 'withdrawn', teamId: 'team', publication: { mode: 'NONE' } },
      ],
    },
    country: { findUnique: async () => null },
    event: { findMany: async () => events, findFirst: async () => ({ id: 'public' }) },
    eventResult: {
      findMany: async () => events.map((e) => ({ teamId: 'team', eventId: e.id, totalScore: 92 })),
    },
    work: {
      findMany: async () =>
        events.map((e) => ({ id: 'work-' + e.id, teamId: 'team', eventId: e.id, video: {} })),
    },
    season: { findUniqueOrThrow: async () => ({ id: 'season' }) },
    voteItem: empty,
    voteCampaign: empty,
    locale: empty,
    scopeRole: { count: async () => 0 },
  };
  const db = { client } as never;
  const review = new PublicReview(
    db,
    new ContentPresentation(db, {} as never),
    {} as never,
    {} as never,
  );
  const profile = await review.team('team', 'en');
  expect(profile.results.map((r) => r.event.id)).toEqual(['public']);
  expect(profile.works.map((w) => w.event?.id ?? null)).toEqual([null, null, 'public']);
  expect(profile.works.every((w) => w.team?.publicProfile)).toBe(true);
  expect(await restrictedWorkTeams(tx as never, 'event')).toEqual(['name', 'hidden', 'confirmed']);
});

test('participation cards cannot borrow another show’s result for the same event and team', async () => {
  const link = { eventId: 'event', teamId: 'team', showId: 'show' };
  const findFirst = jest.fn().mockResolvedValue(null);
  const tx = {
    participationCard: { findFirst: async () => ({ id: 'card', creditId: 'credit', ...link }) },
    contentPack: { count: async () => 1 },
    event: { findFirst: async () => ({ id: 'event', seasonId: 'season' }) },
    season: { findFirst: async () => ({ id: 'season', year: 2026 }) },
    credit: { findFirst: async () => ({ subjectId: 'person' }) },
    person: { count: async () => 1 },
    registration: { findMany: async () => [] },
    eventResult: { findMany: async () => [link], findFirst },
    show: { findMany: async () => [{ id: 'show', teamId: 'team' }] },
    team: {
      findMany: async () => [{ id: 'team' }],
      findUniqueOrThrow: async () => ({ id: 'team' }),
    },
    locale: { findMany: async () => [] },
  };
  const card = await participationView(tx as never, 'card', 'user');
  expect(card).toMatchObject(link);
  expect(card).not.toHaveProperty('resultId');
  expect(findFirst).toHaveBeenCalledWith(
    expect.objectContaining({ where: { ...link, published: true } }),
  );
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
    expect.arrayContaining(['rankings', 'teams', 'events', 'archive', 'community', 'works']),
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
