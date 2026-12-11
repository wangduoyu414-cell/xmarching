import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { getMetadataStorage, validate } from 'class-validator';
import { BizException } from '../src/common/errors/biz.exception';
import { Principal } from '../src/domain/auth/sessions';
import { GraphTx } from '../src/domain/ecosystem/graph-access';
import { Live } from '../src/domain/ecosystem/live';
import { LiveListQueryDto, LiveQueryDto } from '../src/domain/ecosystem/live.dto';

type Row = Record<string, unknown>;

/** Prisma-like subset matcher for the `where` shapes `Live.list()` builds. */
function matches(row: Row, where: Row): boolean {
  for (const [key, cond] of Object.entries(where)) {
    if (key === 'AND') {
      if (!(cond as Row[]).every((c) => matches(row, c))) return false;
      continue;
    }
    if (key === 'OR') {
      if (!(cond as Row[]).some((c) => matches(row, c))) return false;
      continue;
    }
    const value = row[key];
    if (cond === null || typeof cond !== 'object') {
      if (value !== cond) return false;
      continue;
    }
    const c = cond as Row;
    if ('in' in c && !(c.in as unknown[]).includes(value)) return false;
    if ('notIn' in c && (c.notIn as unknown[]).includes(value)) return false;
    if ('contains' in c && !(typeof value === 'string' && value.includes(c.contains as string)))
      return false;
    if ('not' in c && value === c.not) return false;
  }
  return true;
}

const sessionRow = (overrides: Row = {}): Row => ({
  id: 's-team',
  title: 'Team live',
  hostUserId: 'host1',
  assistantIds: [],
  scopeType: 'TEAM',
  scopeId: 'team-a',
  courseId: null,
  startAt: new Date('2026-12-03T00:00:00.000Z'),
  endAt: new Date('2026-12-03T01:00:00.000Z'),
  status: 'SCHEDULED',
  allowBulletComments: true,
  inviteOnlyMic: true,
  replayDownload: false,
  replayLessonId: null,
  presentation: { kind: 'NONE', positionSeconds: 0, playing: false },
  quizzes: [],
  version: 1,
  createdAt: new Date('2026-12-01T00:00:00.000Z'),
  updatedAt: new Date('2026-12-01T00:00:00.000Z'),
  ...overrides,
});

// The viewer is a member of team-a and enrolled in camp-a only. `s-hidden`
// exists in the table but is outside that audience.
const ROWS: Row[] = [
  sessionRow({ id: 's-team' }),
  sessionRow({
    id: 's-platform',
    title: 'Platform live',
    scopeType: 'PLATFORM',
    scopeId: 'PLATFORM',
    startAt: new Date('2026-12-04T00:00:00.000Z'),
  }),
  sessionRow({
    id: 's-camp',
    title: 'Camp live',
    scopeType: 'CAMP',
    scopeId: 'camp-a',
    startAt: new Date('2026-12-02T00:00:00.000Z'),
  }),
  sessionRow({
    id: 's-hidden',
    title: 'Hidden live',
    scopeId: 'team-hidden',
    startAt: new Date('2026-12-05T00:00:00.000Z'),
  }),
];

function makeTx() {
  const sessionWheres: Row[] = [];
  const countWheres: Row[] = [];
  const filtered = (where?: Row) =>
    ROWS.filter((r) => !where || matches(r, where)).sort((a, b) => {
      const byStart =
        (b.startAt as Date).getTime() - (a.startAt as Date).getTime() ||
        String(b.id).localeCompare(String(a.id));
      return byStart;
    });
  const tx = {
    scopeRole: { findMany: jest.fn(async () => []) },
    teamMember: { findMany: jest.fn(async () => [{ teamId: 'team-a' }]) },
    schoolAffiliation: { findMany: jest.fn(async () => []) },
    campEnrollment: { findMany: jest.fn(async () => [{ campId: 'camp-a' }]) },
    school: { findMany: jest.fn(async () => []) },
    team: {
      findMany: jest.fn(async ({ where }: { where: Row }) => {
        const ids = (((where.OR as Row[])[0].id as Row).in as string[]) ?? [];
        return [
          { id: 'team-a', schoolId: null },
          { id: 'team-hidden', schoolId: null },
        ].filter((t) => ids.includes(t.id));
      }),
    },
    camp: {
      findMany: jest.fn(async ({ where }: { where: Row }) => {
        const ids = ((where.id as Row).in as string[]) ?? [];
        return [{ id: 'camp-a' }, { id: 'camp-other' }].filter((c) => ids.includes(c.id));
      }),
    },
    featureFlag: { findUnique: jest.fn(async () => null) },
    clinicSession: {
      findUnique: jest.fn(async () => null),
      findMany: jest.fn(async () => []),
    },
    user: {
      findMany: jest.fn(async () => []),
      findFirst: jest.fn(async () => ({
        id: 'viewer',
        status: 'ACTIVE',
        birthDate: new Date('1990-01-01T00:00:00.000Z'),
        isMinor: false,
      })),
    },
    liveSession: {
      findMany: jest.fn(
        async ({ where, skip = 0, take }: { where?: Row; skip?: number; take?: number }) => {
          sessionWheres.push(where ?? {});
          return filtered(where).slice(skip, take === undefined ? undefined : skip + take);
        },
      ),
      count: jest.fn(async ({ where }: { where?: Row }) => {
        countWheres.push(where ?? {});
        return filtered(where).length;
      }),
    },
    liveRecording: { findUnique: jest.fn(async () => null) },
    course: { findFirst: jest.fn(async () => null) },
  };
  return { tx: tx as unknown as GraphTx, sessionWheres, countWheres };
}

function makeService(tx: GraphTx) {
  const access = {
    run: jest.fn(async (_p: unknown, fn: (tx: GraphTx) => Promise<unknown>) => fn(tx)),
  };
  const policies = {
    forScope: jest.fn(async () => ({ value: { fields: [], boolean: false } })),
  };
  const jobs = { register: jest.fn() };
  const params = [
    access,
    policies,
    {},
    {},
    {},
    {},
    {},
    jobs,
    {},
  ] as unknown as ConstructorParameters<typeof Live>;
  return new Live(...params);
}

const principal = {
  id: 'viewer',
  typ: 'user',
  sessionId: 'session-viewer',
  permissions: [],
} as unknown as Principal;

const listQuery = (overrides: Row = {}) =>
  plainToInstance(LiveListQueryDto, { page: 1, pageSize: 20, ...overrides });

type PageResult = { items: { id: string }[]; total: number };
const listPage = async (live: Live, q: LiveListQueryDto): Promise<PageResult> =>
  (await live.list(principal, q)) as unknown as PageResult;

describe('Live.list scope filter (FR-62)', () => {
  test('both scopeType and scopeId narrow the list and total, on top of the audience where', async () => {
    const { tx, sessionWheres, countWheres } = makeTx();
    const live = makeService(tx);
    const result = await listPage(live, listQuery({ scopeType: 'TEAM', scopeId: 'team-a' }));
    expect(result.items.map((r) => r.id)).toEqual(['s-team']);
    expect(result.total).toBe(1);
    // Scope condition is an AND sibling of the audience condition, so the
    // filter can only shrink the visible set, and count uses the same where.
    expect(sessionWheres[0].AND).toContainEqual({ scopeType: 'TEAM', scopeId: 'team-a' });
    expect(sessionWheres[0].AND).toEqual(
      expect.arrayContaining([expect.objectContaining({ OR: expect.any(Array) })]),
    );
    expect(countWheres[0]).toEqual(sessionWheres[0]);
  });

  test('a visible CAMP scope filters the same way', async () => {
    const { tx } = makeTx();
    const result = await listPage(
      makeService(tx),
      listQuery({ scopeType: 'CAMP', scopeId: 'camp-a' }),
    );
    expect(result.items.map((r) => r.id)).toEqual(['s-camp']);
    expect(result.total).toBe(1);
  });

  test('a scope outside the audience stays empty even though the session exists', async () => {
    const { tx } = makeTx();
    const result = await listPage(
      makeService(tx),
      listQuery({ scopeType: 'TEAM', scopeId: 'team-hidden' }),
    );
    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
  });

  test('neither scope parameter keeps the previous behaviour', async () => {
    const { tx, sessionWheres } = makeTx();
    const result = await listPage(makeService(tx), listQuery());
    expect(result.items.map((r) => r.id)).toEqual(['s-platform', 's-team', 's-camp']);
    expect(result.total).toBe(3);
    expect(sessionWheres[0].AND).not.toContainEqual(
      expect.objectContaining({ scopeType: expect.anything() }),
    );
  });

  test.each([
    ['only scopeType', { scopeType: 'TEAM' }],
    ['only scopeId', { scopeId: 'team-a' }],
  ])('%s is rejected as VALIDATION_FAILED (400)', async (_name, overrides) => {
    const { tx } = makeTx();
    const error = await makeService(tx)
      .list(principal, listQuery(overrides))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BizException);
    expect((error as BizException).code).toBe('VALIDATION_FAILED');
    expect((error as BizException).getStatus()).toBe(400);
  });
});

describe('LiveListQueryDto scope parameters (FR-62)', () => {
  test('scopeType is narrowed to the live scope enum and scopeId capped at 64', async () => {
    const ok = plainToInstance(LiveListQueryDto, { scopeType: 'TEAM', scopeId: 'team-a' });
    expect(await validate(ok)).toEqual([]);
    const bad = plainToInstance(LiveListQueryDto, { scopeType: 'REGION', scopeId: 'team-a' });
    expect((await validate(bad)).map((e) => e.property)).toContain('scopeType');
    const long = plainToInstance(LiveListQueryDto, {
      scopeType: 'CAMP',
      scopeId: 'x'.repeat(65),
    });
    expect((await validate(long)).map((e) => e.property)).toContain('scopeId');
  });

  test('LiveQueryDto itself declares no scope fields; only LiveListQueryDto does', async () => {
    // Attendance/message lists use LiveQueryDto. Note the generic
    // PlanListQueryDto base already carries plain string scopeType/scopeId
    // fields, so this asserts own declarations (and the enum narrowing
    // above), not their absence from the inherited wire parameters.
    const ownProps = (ctor: new (...args: never[]) => object) =>
      new Set(
        getMetadataStorage()
          .getTargetValidationMetadatas(ctor, '', true, false)
          .filter((m) => m.target === ctor)
          .map((m) => m.propertyName),
      );
    expect(ownProps(LiveQueryDto)).toContain('sessionId');
    expect(ownProps(LiveQueryDto)).not.toContain('scopeType');
    expect(ownProps(LiveQueryDto)).not.toContain('scopeId');
    expect(ownProps(LiveListQueryDto)).toContain('scopeType');
    expect(ownProps(LiveListQueryDto)).toContain('scopeId');
    // The enum restriction applies only to the new DTO: the base DTO still
    // accepts any string scopeType (pre-existing PlanListQueryDto field).
    const base = plainToInstance(LiveQueryDto, { scopeType: 'REGION' });
    expect((await validate(base)).map((e) => e.property)).not.toContain('scopeType');
  });
});
