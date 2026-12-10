import 'reflect-metadata';
import { GraphTx } from '../src/domain/ecosystem/graph-access';
import {
  effectiveModeratorSpaceIds,
  isActiveSpaceSanction,
  isEffectiveModeratorRole,
  isEffectiveSpaceModerator,
} from '../src/domain/ecosystem/community-scope';
import { Space } from '../src/generated/prisma/client';

const NOW = new Date('2026-12-10T00:00:00.000Z');
const USER = 'user-moderator';
const platformSpace = (id: string) =>
  ({ id, scopeType: 'PLATFORM', scopeId: 'PLATFORM' }) as unknown as Space;
const role = (overrides: Record<string, unknown> = {}) => ({
  role: 'MODERATOR',
  scopeType: 'SPACE',
  scopeId: 'SPACE_A',
  status: 'ACTIVE',
  startsAt: null,
  endsAt: null,
  ...overrides,
});
const sanction = (overrides: Record<string, unknown> = {}) => ({
  level: 'BAN',
  scopeType: 'SPACE',
  scopeId: 'SPACE_A',
  until: null,
  revokedAt: null,
  ...overrides,
});

type Row = Record<string, unknown>;

function makeTx({
  user = { status: 'ACTIVE', isMinor: false, birthDate: new Date('1990-01-01') },
  personas = [{ userId: USER, persona: 'TEACHER', status: 'VERIFIED', verificationId: 'proof-1' }],
  roles = [role()],
  spaces = [platformSpace('SPACE_A'), platformSpace('SPACE_B')],
  sanctions = [] as Row[],
  members = [] as Row[],
}: {
  user?: Row | null;
  personas?: Row[];
  roles?: Row[];
  spaces?: unknown[];
  sanctions?: Row[];
  members?: Row[];
} = {}) {
  return {
    user: { findUnique: jest.fn().mockResolvedValue(user) },
    userPersona: { findMany: jest.fn().mockResolvedValue(personas) },
    verification: {
      findUnique: jest.fn().mockResolvedValue({
        applicantId: USER,
        status: 'APPROVED',
        validTo: new Date('2099-01-01'),
      }),
    },
    scopeRole: { findMany: jest.fn().mockResolvedValue(roles) },
    space: { findMany: jest.fn().mockResolvedValue(spaces) },
    team: { findFirst: jest.fn().mockResolvedValue(null) },
    sanction: { findMany: jest.fn().mockResolvedValue(sanctions) },
    spaceMember: {
      findMany: jest.fn(async (args?: Row) => {
        const where = (args?.where ?? {}) as Row;
        const spaceIds = (where.spaceId as Row | undefined)?.in as string[] | undefined;
        return members.filter(
          (m) =>
            (!where.status || m.status === where.status) &&
            (!spaceIds || spaceIds.includes(m.spaceId as string)),
        );
      }),
    },
  };
}

describe('isEffectiveModeratorRole (activeRoles 同口径)', () => {
  test('active role without window is effective for its own space only', () => {
    expect(isEffectiveModeratorRole(role(), 'SPACE_A', NOW)).toBe(true);
    expect(isEffectiveModeratorRole(role(), 'SPACE_B', NOW)).toBe(false);
    expect(isEffectiveModeratorRole(role({ role: 'TEAM_ADMIN' }), 'SPACE_A', NOW)).toBe(false);
    expect(isEffectiveModeratorRole(role({ scopeType: 'TEAM' }), 'SPACE_A', NOW)).toBe(false);
  });
  test('window boundaries: startsAt <= now < endsAt', () => {
    expect(isEffectiveModeratorRole(role({ startsAt: NOW }), 'SPACE_A', NOW)).toBe(true);
    expect(
      isEffectiveModeratorRole(role({ startsAt: new Date(NOW.getTime() + 1) }), 'SPACE_A', NOW),
    ).toBe(false);
    expect(isEffectiveModeratorRole(role({ endsAt: NOW }), 'SPACE_A', NOW)).toBe(false);
    expect(
      isEffectiveModeratorRole(role({ endsAt: new Date(NOW.getTime() - 1) }), 'SPACE_A', NOW),
    ).toBe(false);
    expect(
      isEffectiveModeratorRole(role({ endsAt: new Date(NOW.getTime() + 1) }), 'SPACE_A', NOW),
    ).toBe(true);
  });
  test('revoked, expired or placeholder roles are not effective', () => {
    for (const status of ['REVOKED', 'EXPIRED', 'PLACEHOLDER'])
      expect(isEffectiveModeratorRole(role({ status }), 'SPACE_A', NOW)).toBe(false);
  });
});

describe('isActiveSpaceSanction (unsanctioned 同口径)', () => {
  test('platform and own-space blocking sanctions count, others do not', () => {
    expect(
      isActiveSpaceSanction(
        sanction({ scopeType: 'PLATFORM', scopeId: 'PLATFORM' }),
        'SPACE_A',
        NOW,
      ),
    ).toBe(true);
    expect(isActiveSpaceSanction(sanction(), 'SPACE_A', NOW)).toBe(true);
    expect(isActiveSpaceSanction(sanction({ scopeId: 'SPACE_B' }), 'SPACE_A', NOW)).toBe(false);
    expect(isActiveSpaceSanction(sanction({ scopeType: 'TEAM' }), 'SPACE_A', NOW)).toBe(false);
  });
  test('revoked, expired or non-blocking levels do not count', () => {
    expect(isActiveSpaceSanction(sanction({ revokedAt: NOW }), 'SPACE_A', NOW)).toBe(false);
    expect(isActiveSpaceSanction(sanction({ until: NOW }), 'SPACE_A', NOW)).toBe(false);
    expect(isActiveSpaceSanction(sanction({ level: 'WARN' }), 'SPACE_A', NOW)).toBe(false);
    expect(
      isActiveSpaceSanction(sanction({ until: new Date(NOW.getTime() + 1) }), 'SPACE_A', NOW),
    ).toBe(true);
  });
});

describe('effectiveModeratorSpaceIds / isEffectiveSpaceModerator', () => {
  test('certified moderator with an active role can moderate that space, no other', async () => {
    const tx = makeTx() as unknown as GraphTx;
    expect([...(await effectiveModeratorSpaceIds(tx, USER, NOW))]).toEqual(['SPACE_A']);
    expect(await isEffectiveSpaceModerator(tx, USER, platformSpace('SPACE_A'), NOW)).toBe(true);
    expect(await isEffectiveSpaceModerator(tx, USER, platformSpace('SPACE_B'), NOW)).toBe(false);
  });
  test('expired, revoked or not-yet-started roles do not count', async () => {
    for (const overrides of [
      { endsAt: new Date(NOW.getTime() - 1) },
      { status: 'REVOKED' },
      { startsAt: new Date(NOW.getTime() + 86400000) },
    ]) {
      const tx = makeTx({ roles: [role(overrides)] }) as unknown as GraphTx;
      expect([...(await effectiveModeratorSpaceIds(tx, USER, NOW))]).toEqual([]);
    }
  });
  test('ordinary member without a moderator role cannot moderate', async () => {
    const tx = makeTx({ roles: [] }) as unknown as GraphTx;
    expect([...(await effectiveModeratorSpaceIds(tx, USER, NOW))]).toEqual([]);
    expect(await isEffectiveSpaceModerator(tx, USER, platformSpace('SPACE_A'), NOW)).toBe(false);
  });
  test('uncertified user holding a role row still cannot moderate (moderator() 前置条件)', async () => {
    const tx = makeTx({
      personas: [
        { userId: USER, persona: 'ENTHUSIAST', status: 'SELF_DECLARED', verificationId: null },
      ],
    }) as unknown as GraphTx;
    expect([...(await effectiveModeratorSpaceIds(tx, USER, NOW))]).toEqual([]);
  });
  test('minor cannot moderate even with a role row', async () => {
    const tx = makeTx({
      user: { status: 'ACTIVE', isMinor: true, birthDate: new Date('2014-01-01') },
    }) as unknown as GraphTx;
    expect([...(await effectiveModeratorSpaceIds(tx, USER, NOW))]).toEqual([]);
  });
  test('unauthenticated user gets an empty set without touching the database', async () => {
    const tx = {} as unknown as GraphTx;
    expect([...(await effectiveModeratorSpaceIds(tx, undefined, NOW))]).toEqual([]);
    expect(await isEffectiveSpaceModerator(tx, undefined, platformSpace('SPACE_A'), NOW)).toBe(
      false,
    );
  });
  test('active platform sanction blocks all spaces; space sanction blocks only that space', async () => {
    const both = [role(), role({ scopeId: 'SPACE_B' })];
    const platformTx = makeTx({
      roles: both,
      sanctions: [sanction({ scopeType: 'PLATFORM', scopeId: 'PLATFORM' })],
    }) as unknown as GraphTx;
    expect([...(await effectiveModeratorSpaceIds(platformTx, USER, NOW))]).toEqual([]);
    const spaceTx = makeTx({ roles: both, sanctions: [sanction()] }) as unknown as GraphTx;
    expect([...(await effectiveModeratorSpaceIds(spaceTx, USER, NOW))].sort()).toEqual(['SPACE_B']);
    const staleTx = makeTx({
      roles: both,
      sanctions: [
        sanction({ until: new Date(NOW.getTime() - 1) }),
        sanction({ scopeId: 'SPACE_B', revokedAt: NOW }),
      ],
    }) as unknown as GraphTx;
    expect([...(await effectiveModeratorSpaceIds(staleTx, USER, NOW))].sort()).toEqual([
      'SPACE_A',
      'SPACE_B',
    ]);
  });
  test('removed from the space (SpaceMember REMOVED) excludes only that space', async () => {
    const tx = makeTx({
      roles: [role(), role({ scopeId: 'SPACE_B' })],
      members: [
        { spaceId: 'SPACE_A', userId: USER, status: 'REMOVED' },
        { spaceId: 'SPACE_B', userId: USER, status: 'ACTIVE' },
      ],
    }) as unknown as GraphTx;
    expect([...(await effectiveModeratorSpaceIds(tx, USER, NOW))]).toEqual(['SPACE_B']);
    expect(await isEffectiveSpaceModerator(tx, USER, platformSpace('SPACE_A'), NOW)).toBe(false);
    expect(await isEffectiveSpaceModerator(tx, USER, platformSpace('SPACE_B'), NOW)).toBe(true);
  });
  test('no SpaceMember record or an ACTIVE record does not affect moderator status', async () => {
    const noRecord = makeTx({ members: [] }) as unknown as GraphTx;
    expect([...(await effectiveModeratorSpaceIds(noRecord, USER, NOW))]).toEqual(['SPACE_A']);
    const activeRecord = makeTx({
      members: [{ spaceId: 'SPACE_A', userId: USER, status: 'ACTIVE' }],
    }) as unknown as GraphTx;
    expect([...(await effectiveModeratorSpaceIds(activeRecord, USER, NOW))]).toEqual(['SPACE_A']);
    const removedOnly = makeTx({
      members: [{ spaceId: 'SPACE_A', userId: USER, status: 'REMOVED' }],
    }) as unknown as GraphTx;
    expect([...(await effectiveModeratorSpaceIds(removedOnly, USER, NOW))]).toEqual([]);
  });
  test('role for a space whose scope is gone does not count', async () => {
    const tx = makeTx({
      roles: [role({ scopeId: 'SPACE_T' })],
      spaces: [{ id: 'SPACE_T', scopeType: 'TEAM', scopeId: 'TEAM_MISSING' }],
    }) as unknown as GraphTx;
    expect([...(await effectiveModeratorSpaceIds(tx, USER, NOW))]).toEqual([]);
  });
});
