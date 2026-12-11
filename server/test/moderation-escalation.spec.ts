import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AuditActor } from '../src/common/audit';
import { GraphTx } from '../src/domain/ecosystem/graph-access';
import { liveDisplayName as liveDisplayNameFromLive } from '../src/domain/ecosystem/live';
import {
  CommunityModeration,
  loadModerationAuthors,
  loadModerationReportCounts,
  moderationCaseAuthor,
  ModerationAuthorUser,
  moderatorCaseWhere,
} from '../src/domain/ecosystem/moderation';
import { ModeratorCasesQueryDto } from '../src/domain/ecosystem/moderation.dto';
import { liveDisplayName } from '../src/domain/ecosystem/school-access';
import { Principal } from '../src/domain/auth/sessions';

type Row = Record<string, unknown>;
const asTx = (tx: unknown): GraphTx => tx as unknown as GraphTx;
const authorUser = (overrides: Partial<ModerationAuthorUser> = {}): ModerationAuthorUser => ({
  nickname: '张小明',
  birthDate: new Date('1990-01-01'),
  isMinor: false,
  status: 'ACTIVE',
  ...overrides,
});
const principal = (id: string, typ: Principal['typ'] = 'user'): Principal => ({
  id,
  typ,
  sessionId: 'session-' + id,
  permissions: [],
});
const actorFor = (id: string): AuditActor => ({ adminId: id, ip: '', ua: 'test' });
const moderatorQuery = (overrides: Row = {}): ModeratorCasesQueryDto =>
  ({ page: 1, pageSize: 20, ...overrides }) as unknown as ModeratorCasesQueryDto;

const adultAuthor = { id: 'author1', ...authorUser() };
const minorAuthor = {
  id: 'author2',
  ...authorUser({ nickname: '小明', birthDate: new Date('2015-01-01'), isMinor: true }),
};
const USERS = [adultAuthor, minorAuthor];

const caseRow = (overrides: Row = {}): Row => ({
  id: 'case1',
  targetType: 'POST',
  targetId: 'post1',
  targetVersion: 2,
  authorUserId: 'author1',
  scopeId: 'space1',
  trigger: 'NEW_USER',
  original: '正文',
  status: 'OPEN',
  requiresHuman: true,
  machineVerdict: null,
  decision: null,
  reason: null,
  decidedBy: null,
  decidedAt: null,
  escalatedAt: null,
  escalatedBy: null,
  slaDueAt: new Date('2026-12-12T00:00:00.000Z'),
  version: 1,
  createdAt: new Date('2026-12-10T01:02:03.000Z'),
  updatedAt: new Date('2026-12-10T01:02:03.000Z'),
  ...overrides,
});

function applyCaseWhere(rows: Row[], where: Row): Row[] {
  return rows.filter((r) => {
    if (where.scopeId !== undefined && r.scopeId !== where.scopeId) return false;
    if (where.status !== undefined && r.status !== where.status) return false;
    if (where.targetType !== undefined && r.targetType !== where.targetType) return false;
    if (where.targetId !== undefined && r.targetId !== where.targetId) return false;
    const author = where.authorUserId;
    if (typeof author === 'string' && r.authorUserId !== author) return false;
    if (
      author !== null &&
      typeof author === 'object' &&
      'not' in author &&
      r.authorUserId === (author as { not: unknown }).not
    )
      return false;
    if ('escalatedAt' in where) {
      if (where.escalatedAt === null && r.escalatedAt !== null) return false;
      if (
        where.escalatedAt !== null &&
        typeof where.escalatedAt === 'object' &&
        r.escalatedAt === null
      )
        return false;
    }
    return true;
  });
}

function makeService(tx: GraphTx) {
  const access = {
    run: jest.fn(async (_p: unknown, _write: unknown, fn: (tx: GraphTx) => Promise<unknown>) =>
      fn(tx),
    ),
    config: jest.fn(async () => ({
      postPoints: 5,
      violationPoints: 2,
      reportPoints: 3,
      muteHours: 24,
    })),
    access: {
      log: jest.fn(async () => undefined),
      db: {
        client: {
          featureFlag: { findUnique: jest.fn(async () => ({ key: 'community', enabled: true })) },
        },
      },
    },
  };
  const ops = { completeFromDomain: jest.fn(async () => undefined), register: jest.fn() };
  const params = [
    access,
    ops,
    { register: jest.fn(), schedule: jest.fn() },
    {},
    { storage: { signGetUrl: jest.fn(async () => 'https://example.invalid/file') } },
  ] as unknown as ConstructorParameters<typeof CommunityModeration>;
  const service = new CommunityModeration(...params);
  (service as unknown as Row).moderator = jest.fn(async () => undefined);
  return { service, access, ops };
}

function makeListTx(rows: Row[]) {
  const userFindMany = jest.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
    USERS.filter((u) => where.id.in.includes(u.id)),
  );
  const reportGroupBy = jest.fn(async () => [
    { caseId: 'case1', _count: 2 },
    { caseId: 'case2', _count: 5 },
  ]);
  const caseFindMany = jest.fn(
    async ({ where, take, skip = 0 }: { where?: Row; take?: number; skip?: number }) =>
      applyCaseWhere(rows, where ?? {}).slice(
        skip,
        skip === undefined ? undefined : skip + (take ?? 20),
      ),
  );
  const tx = {
    moderationCase: {
      findMany: caseFindMany,
      count: jest.fn(
        async ({ where }: { where?: Row }) => applyCaseWhere(rows, where ?? {}).length,
      ),
      findUnique: jest.fn(
        async ({ where }: { where: { id: string } }) => rows.find((r) => r.id === where.id) ?? null,
      ),
      findFirst: jest.fn(
        async ({ where }: { where?: Row }) => applyCaseWhere(rows, where ?? {})[0] ?? null,
      ),
    },
    communityPost: { findUnique: jest.fn(async () => null) },
    file: { findMany: jest.fn(async () => []) },
    communityAppeal: { findUnique: jest.fn(async () => null) },
    sanction: { findMany: jest.fn(async () => []) },
    user: { findMany: userFindMany, count: jest.fn(async () => 1) },
    communityReport: { groupBy: reportGroupBy },
  };
  return { tx: asTx(tx), userFindMany, reportGroupBy, caseFindMany };
}

function makeDecideTx(initial: Row) {
  const stored: Row = { ...initial };
  const post: Row = {
    id: 'post1',
    version: 2,
    title: '标题',
    body: '正文',
    status: 'PENDING_REVIEW',
    authorUserId: 'author1',
    spaceId: 'space1',
    fileIds: [],
    acceptedAnswerId: null,
  };
  const updateDatas: Row[] = [];
  const caseUpdate = jest.fn(async ({ data }: { data: Row }) => {
    updateDatas.push(data);
    for (const [key, value] of Object.entries(data)) {
      const inc = value as { increment?: number } | null;
      if (inc !== null && typeof inc === 'object' && typeof inc.increment === 'number')
        stored[key] = (stored[key] as number) + inc.increment;
      else stored[key] = value;
    }
    return { ...stored };
  });
  const userFindMany = jest.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
    USERS.filter((u) => where.id.in.includes(u.id)),
  );
  const reportGroupBy = jest.fn(async () => [{ caseId: 'case1', _count: 2 }]);
  const tx = {
    moderationCase: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        where.id === stored.id ? { ...stored } : null,
      ),
      findFirst: jest.fn(async () => ({ ...stored })),
      update: caseUpdate,
    },
    communityPost: {
      findUnique: jest.fn(async () => ({ ...post })),
      update: jest.fn(async () => ({ ...post, version: 3 })),
      updateMany: jest.fn(async () => ({ count: 0 })),
    },
    user: { findMany: userFindMany, count: jest.fn(async () => 1) },
    communityReport: {
      groupBy: reportGroupBy,
      findMany: jest.fn(async () => []),
      updateMany: jest.fn(async () => ({ count: 0 })),
    },
    contributionLedger: {
      upsert: jest.fn(async () => ({})),
      deleteMany: jest.fn(async () => ({ count: 0 })),
    },
    learningCredit: { deleteMany: jest.fn(async () => ({ count: 0 })) },
    file: { findMany: jest.fn(async () => []) },
    communityAppeal: { findUnique: jest.fn(async () => null) },
    sanction: {
      findMany: jest.fn(async () => []),
      create: jest.fn(async () => ({})),
      updateMany: jest.fn(async () => ({ count: 0 })),
    },
    $queryRaw: jest.fn(async () => []),
    notification: { create: jest.fn(async () => ({})) },
  };
  return {
    tx: asTx(tx),
    caseUpdate,
    updateDatas,
    userFindMany,
    reportGroupBy,
    getStored: () => stored,
  };
}

describe('moderationCaseAuthor', () => {
  test('adult author shows the full name and is not a minor', () => {
    expect(moderationCaseAuthor('author1', authorUser())).toEqual({
      userId: 'author1',
      name: '张小明',
      isMinor: false,
    });
  });
  test('minor author is masked to the first character and flagged', () => {
    expect(
      moderationCaseAuthor(
        'author2',
        authorUser({ nickname: '小明', birthDate: new Date('2015-01-01'), isMinor: true }),
      ),
    ).toEqual({ userId: 'author2', name: '小**', isMinor: true });
  });
  test('no birth date on file counts as a minor, as in live display names', () => {
    expect(
      moderationCaseAuthor('author1', authorUser({ birthDate: null, isMinor: false })),
    ).toEqual({ userId: 'author1', name: '张**', isMinor: true });
  });
  test('disabled accounts read as disabled but keep their own isMinor', () => {
    expect(moderationCaseAuthor('author1', authorUser({ status: 'DISABLED' }))).toEqual({
      userId: 'author1',
      name: '已停用用户',
      isMinor: false,
    });
    expect(
      moderationCaseAuthor(
        'author2',
        authorUser({
          nickname: '小明',
          birthDate: new Date('2015-01-01'),
          isMinor: true,
          status: 'DISABLED',
        }),
      ),
    ).toEqual({ userId: 'author2', name: '已停用用户', isMinor: true });
  });
  test('missing account reads as disabled and not a minor', () => {
    expect(moderationCaseAuthor('ghost', undefined)).toEqual({
      userId: 'ghost',
      name: '已停用用户',
      isMinor: false,
    });
    expect(moderationCaseAuthor('ghost', null)?.name).toBe('已停用用户');
  });
  test('no author id means no author', () => {
    expect(moderationCaseAuthor(null, authorUser())).toBeNull();
    expect(moderationCaseAuthor(undefined, authorUser())).toBeNull();
    expect(moderationCaseAuthor('', authorUser())).toBeNull();
  });
  test('the shared display-name helper moved to school-access keeps live behaviour', () => {
    expect(liveDisplayNameFromLive).toBe(liveDisplayName);
    expect(liveDisplayName(authorUser())).toBe('张小明');
    expect(liveDisplayName(authorUser({ nickname: '小明', isMinor: true }))).toBe('小**');
    expect(liveDisplayName(undefined)).toBe('已停用用户');
    expect(liveDisplayName(authorUser({ status: 'DISABLED' }))).toBe('已停用用户');
  });
});

describe('batch loaders', () => {
  test('authors are loaded once for the whole page, duplicates and blanks dropped', async () => {
    const { tx, userFindMany } = makeListTx([]);
    const authors = await loadModerationAuthors(tx, ['author1', null, 'author2', 'author1', '']);
    expect(userFindMany).toHaveBeenCalledTimes(1);
    expect(userFindMany).toHaveBeenCalledWith({
      where: { id: { in: ['author1', 'author2'] } },
      select: { id: true, nickname: true, birthDate: true, isMinor: true, status: true },
    });
    expect([...authors.keys()]).toEqual(['author1', 'author2']);
    expect(await loadModerationAuthors(tx, [])).toEqual(new Map());
    expect(userFindMany).toHaveBeenCalledTimes(1);
  });
  test('report counts come from one groupBy and count every report row', async () => {
    const { tx, reportGroupBy } = makeListTx([]);
    const counts = await loadModerationReportCounts(tx, ['case1', 'case2', 'case3', 'case1']);
    expect(reportGroupBy).toHaveBeenCalledTimes(1);
    expect(reportGroupBy).toHaveBeenCalledWith({
      by: ['caseId'],
      where: { caseId: { in: ['case1', 'case2', 'case3'] } },
      _count: true,
    });
    expect(counts.get('case1')).toBe(2);
    expect(counts.get('case2')).toBe(5);
    expect(counts.get('case3')).toBeUndefined();
    expect(await loadModerationReportCounts(tx, [])).toEqual(new Map());
    expect(reportGroupBy).toHaveBeenCalledTimes(1);
  });
});

describe('moderatorCaseWhere', () => {
  test('defaults to OPEN cases in the space, excluding the moderator own content', () => {
    expect(moderatorCaseWhere('space1', 'mod1', {})).toEqual({
      scopeId: 'space1',
      authorUserId: { not: 'mod1' },
      status: 'OPEN',
    });
  });
  test('escalated=true keeps only escalated, false only not-yet-escalated', () => {
    expect(moderatorCaseWhere('space1', 'mod1', { escalated: true })).toEqual({
      scopeId: 'space1',
      authorUserId: { not: 'mod1' },
      status: 'OPEN',
      escalatedAt: { not: null },
    });
    expect(moderatorCaseWhere('space1', 'mod1', { escalated: false })).toEqual({
      scopeId: 'space1',
      authorUserId: { not: 'mod1' },
      status: 'OPEN',
      escalatedAt: null,
    });
    expect(
      moderatorCaseWhere('space1', 'mod1', { status: 'DECIDED', escalated: true }),
    ).toMatchObject({ status: 'DECIDED' });
  });
});

describe('ModeratorCasesQueryDto escalated parameter', () => {
  test('parses true/false query strings and rejects other values', async () => {
    const yes = plainToInstance(ModeratorCasesQueryDto, { escalated: 'true' });
    expect(yes.escalated).toBe(true);
    expect(await validate(yes)).toEqual([]);
    const no = plainToInstance(ModeratorCasesQueryDto, { escalated: 'false' });
    expect(no.escalated).toBe(false);
    expect(await validate(no)).toEqual([]);
    const bad = plainToInstance(ModeratorCasesQueryDto, { escalated: 'yes' });
    expect((await validate(bad)).map((e) => e.property)).toContain('escalated');
    expect(plainToInstance(ModeratorCasesQueryDto, {}).escalated).toBeUndefined();
  });
});

describe('moderatorCases', () => {
  const rows = [
    caseRow({ id: 'case1' }),
    caseRow({
      id: 'case2',
      authorUserId: 'author2',
      escalatedAt: new Date('2026-12-10T02:00:00.000Z'),
      escalatedBy: 'mod1',
    }),
    caseRow({ id: 'case3', authorUserId: 'ghost' }),
    caseRow({ id: 'case-own', authorUserId: 'mod1' }),
    caseRow({ id: 'case-decided', status: 'DECIDED' }),
    caseRow({ id: 'case-other', scopeId: 'space2' }),
  ];
  test('returns author, report count and escalation time without escalatedBy, loaded in one batch each', async () => {
    const { tx, userFindMany, reportGroupBy } = makeListTx(rows);
    const { service } = makeService(tx);
    const result = await service.moderatorCases(principal('mod1'), 'space1', moderatorQuery());
    expect(result.total).toBe(3);
    expect(result.items.map((i) => i.id)).toEqual(['case1', 'case2', 'case3']);
    expect(result.items[0]).toMatchObject({
      createdAt: '2026-12-10T01:02:03.000Z',
      escalatedAt: null,
      reportCount: 2,
      author: { userId: 'author1', name: '张小明', isMinor: false },
    });
    expect(result.items[1]).toMatchObject({
      escalatedAt: '2026-12-10T02:00:00.000Z',
      reportCount: 5,
      author: { userId: 'author2', name: '小**', isMinor: true },
    });
    expect(result.items[2]).toMatchObject({
      reportCount: 0,
      author: { userId: 'ghost', name: '已停用用户', isMinor: false },
    });
    for (const item of result.items) expect(item).not.toHaveProperty('escalatedBy');
    expect(userFindMany).toHaveBeenCalledTimes(1);
    expect(userFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ['author1', 'author2', 'ghost'] } } }),
    );
    expect(reportGroupBy).toHaveBeenCalledTimes(1);
    expect(reportGroupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { caseId: { in: ['case1', 'case2', 'case3'] } } }),
    );
  });

  test('escalated=true/false filter the items and the total; omitted keeps all', async () => {
    const { tx } = makeListTx(rows);
    const { service } = makeService(tx);
    const escalated = await service.moderatorCases(
      principal('mod1'),
      'space1',
      moderatorQuery({ escalated: true }),
    );
    expect(escalated.items.map((i) => i.id)).toEqual(['case2']);
    expect(escalated.total).toBe(1);
    const fresh = await service.moderatorCases(
      principal('mod1'),
      'space1',
      moderatorQuery({ escalated: false }),
    );
    expect(fresh.items.map((i) => i.id)).toEqual(['case1', 'case3']);
    expect(fresh.total).toBe(2);
    const decided = await service.moderatorCases(
      principal('mod1'),
      'space1',
      moderatorQuery({ status: 'DECIDED' }),
    );
    expect(decided.items.map((i) => i.id)).toEqual(['case-decided']);
    expect(decided.total).toBe(1);
  });
});

describe('own and admin case views', () => {
  test('/me moderation cases stay on the base DTO: createdAt only, no author/reportCount/escalatedAt', async () => {
    const { tx, userFindMany, reportGroupBy } = makeListTx([caseRow()]);
    const { service } = makeService(tx);
    const result = await service.list(principal('author1'), 'cases', moderatorQuery());
    expect(result.total).toBe(1);
    const item = result.items[0] as Row;
    expect(item.createdAt).toBe('2026-12-10T01:02:03.000Z');
    expect(item).not.toHaveProperty('author');
    expect(item).not.toHaveProperty('reportCount');
    expect(item).not.toHaveProperty('escalatedAt');
    expect(item).not.toHaveProperty('escalatedBy');
    expect(userFindMany).not.toHaveBeenCalled();
    expect(reportGroupBy).not.toHaveBeenCalled();
  });

  test('admin detail returns the moderator DTO fields', async () => {
    const { tx } = makeListTx([
      caseRow({ escalatedAt: new Date('2026-12-10T02:00:00.000Z'), escalatedBy: 'mod1' }),
    ]);
    const { service } = makeService(tx);
    const item = await service.detail(principal('admin1', 'admin'), 'cases', 'case1');
    expect(item).toMatchObject({
      createdAt: '2026-12-10T01:02:03.000Z',
      escalatedAt: '2026-12-10T02:00:00.000Z',
      reportCount: 2,
      author: { userId: 'author1', name: '张小明', isMinor: false },
    });
    expect(item).not.toHaveProperty('escalatedBy');
  });

  test('admin list returns the moderator DTO fields', async () => {
    const { tx } = makeListTx([caseRow()]);
    const { service } = makeService(tx);
    const result = await service.list(principal('admin1', 'admin'), 'cases', moderatorQuery());
    expect(result.items[0]).toMatchObject({
      escalatedAt: null,
      reportCount: 2,
      author: { userId: 'author1', name: '张小明', isMinor: false },
    });
  });
});

describe('ESCALATE decisions', () => {
  test('escalate records time and operator, and a second escalation overwrites both', async () => {
    const { tx, getStored } = makeDecideTx(caseRow());
    const { service } = makeService(tx);
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date('2026-12-10T03:00:00.000Z'));
      const first = await service.decideTx(
        tx,
        'case1',
        { version: 1, decision: 'ESCALATE', reason: '请平台复核' },
        actorFor('mod1'),
        false,
        principal('mod1'),
      );
      expect(first.status).toBe('OPEN');
      expect(first.escalatedBy).toBe('mod1');
      expect((first.escalatedAt as Date).toISOString()).toBe('2026-12-10T03:00:00.000Z');
      jest.setSystemTime(new Date('2026-12-10T04:30:00.000Z'));
      const second = await service.decideTx(
        tx,
        'case1',
        { version: 2, decision: 'ESCALATE', reason: '再次上报' },
        actorFor('mod2'),
        false,
        principal('mod2'),
      );
      expect(second.escalatedBy).toBe('mod2');
      expect((second.escalatedAt as Date).toISOString()).toBe('2026-12-10T04:30:00.000Z');
      expect(second.reason).toBe('再次上报');
      expect(getStored().escalatedBy).toBe('mod2');
    } finally {
      jest.useRealTimers();
    }
  });

  test.each(['APPROVE', 'HIDE'] as const)(
    '%s does not clear a previous escalation',
    async (decision) => {
      const escalatedAt = new Date('2026-12-10T02:00:00.000Z');
      const { tx, updateDatas, getStored } = makeDecideTx(
        caseRow({ escalatedAt, escalatedBy: 'mod1', version: 5 }),
      );
      const { service } = makeService(tx);
      const row = await service.decideTx(
        tx,
        'case1',
        { version: 5, decision, reason: '审核结论' },
        actorFor('admin1'),
        false,
        principal('admin1', 'admin'),
      );
      expect(row.status).toBe('DECIDED');
      const decidedUpdate = updateDatas[updateDatas.length - 1];
      expect(decidedUpdate).not.toHaveProperty('escalatedAt');
      expect(decidedUpdate).not.toHaveProperty('escalatedBy');
      expect(getStored().escalatedAt).toBe(escalatedAt);
      expect(getStored().escalatedBy).toBe('mod1');
    },
  );

  test('moderator decide returns the moderator DTO and stores the moderator as escalatedBy', async () => {
    const { tx, getStored } = makeDecideTx(caseRow());
    const { service } = makeService(tx);
    const result = await service.moderatorDecide(
      principal('mod1'),
      'space1',
      'case1',
      { version: 1, decision: 'ESCALATE', reason: '上报平台' },
      actorFor('mod1'),
    );
    expect(result.author).toEqual({ userId: 'author1', name: '张小明', isMinor: false });
    expect(result.reportCount).toBe(2);
    expect(typeof result.escalatedAt).toBe('string');
    expect(result).not.toHaveProperty('escalatedBy');
    expect(getStored().escalatedBy).toBe('mod1');
    expect(getStored().escalatedAt).toBeInstanceOf(Date);
  });

  test('admin decide falls back to the audit actor for escalatedBy', async () => {
    const { tx, getStored } = makeDecideTx(caseRow());
    const { service } = makeService(tx);
    const result = await service.decide(
      principal('admin1', 'admin'),
      'case1',
      {
        version: 1,
        decision: 'ESCALATE',
        reason: '平台接手',
      },
      actorFor('admin1'),
    );
    expect(getStored().escalatedBy).toBe('admin1');
    expect(result).toMatchObject({
      author: { userId: 'author1', name: '张小明', isMinor: false },
      reportCount: 2,
    });
    expect(typeof result.escalatedAt).toBe('string');
    expect(result).not.toHaveProperty('escalatedBy');
  });
});
