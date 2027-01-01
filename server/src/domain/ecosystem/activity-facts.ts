import { ulid } from 'ulid';
import { Prisma } from '../../generated/prisma/client';
import { sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { ACTIVITY_EVENTS, ACTIVE_TEAM_CATEGORIES, ActivityType } from './activity.catalog';

export const MEMBER_ACTIVITY_TYPES: readonly string[] = ACTIVE_TEAM_CATEGORIES.flatMap(
  (category) => [...ACTIVITY_EVENTS[category]],
);
export const TEAM_CHANGE_KINDS = ['show', 'member', 'gear', 'credit', 'update'] as const;
export type ActivityContext = {
  surface?: 'WEB' | 'LEARN';
  entry?: 'DIRECT' | 'NOTICE' | 'COURSE' | 'DIGEST';
  persona?: string;
  primary?: boolean;
  courseId?: string;
  seasonYear?: number;
};
const contextKeys = ['surface', 'entry', 'persona', 'primary', 'courseId', 'seasonYear'];
export function activityContext(value: ActivityContext = {}): Prisma.InputJsonObject {
  if (Object.keys(value).some((key) => !contextKeys.includes(key)))
    throw new BizException('VALIDATION_FAILED');
  if (value.surface !== undefined && !['WEB', 'LEARN'].includes(value.surface))
    throw new BizException('VALIDATION_FAILED');
  if (value.entry !== undefined && !['DIRECT', 'NOTICE', 'COURSE', 'DIGEST'].includes(value.entry))
    throw new BizException('VALIDATION_FAILED');
  if (value.primary !== undefined && typeof value.primary !== 'boolean')
    throw new BizException('VALIDATION_FAILED');
  if (value.courseId !== undefined && !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(value.courseId))
    throw new BizException('VALIDATION_FAILED');
  if (
    value.persona !== undefined &&
    ![
      'STUDENT',
      'PARENT',
      'TEACHER',
      'COACH',
      'CHOREOGRAPHER',
      'ARRANGER',
      'PERFORMER',
      'EXPERT',
      'JUDGE',
      'ORG_MEMBER',
      'ENTHUSIAST',
    ].includes(value.persona)
  )
    throw new BizException('VALIDATION_FAILED');
  if (
    value.seasonYear !== undefined &&
    (!Number.isInteger(value.seasonYear) || value.seasonYear < 2000 || value.seasonYear > 2200)
  )
    throw new BizException('VALIDATION_FAILED');
  return { ...value };
}

/** Capture membership as of the business event, without attributing it to later/future membership. */
export function currentMemberWhere(
  userId: string | { in: string[] },
  at = new Date(),
): Prisma.TeamMemberWhereInput {
  const year = new Date(+at + 8 * 3600000).getUTCFullYear();
  return {
    userId,
    status: 'CONFIRMED',
    graduatedAt: null,
    createdAt: { lte: at },
    AND: [
      { OR: [{ fromYear: null }, { fromYear: { lte: year } }] },
      { OR: [{ toYear: null }, { toYear: { gte: year } }] },
    ],
  };
}

type ActivityInput = {
  type: ActivityType;
  userId?: string;
  targetType?: string;
  targetId?: string;
  teamId?: string;
  context?: ActivityContext;
  dedupeKey: string;
  origin?: 'SERVER' | 'CLIENT';
  at?: Date;
};
function activityData(input: ActivityInput) {
  if (!(Object.values(ACTIVITY_EVENTS).flat() as readonly string[]).includes(input.type))
    throw new BizException('VALIDATION_FAILED');
  const dedupeKey =
    input.type +
    ':' +
    sha256(JSON.stringify([input.userId, input.targetType, input.targetId, input.dedupeKey]));
  return {
    id: ulid(),
    type: input.type,
    userId: input.userId,
    targetType: input.targetType,
    targetId: input.targetId,
    teamId: input.teamId,
    context: activityContext(input.context),
    dedupeKey,
    origin: input.origin ?? 'SERVER',
    at: input.at ?? new Date(),
  };
}

/** Call inside the successful business transaction, after its authorization and user locks. */
export async function recordActivity(tx: Prisma.TransactionClient, input: ActivityInput) {
  const data = activityData(input);
  const dedupeKey = data.dedupeKey;
  const created = await tx.activityEvent.createMany({ skipDuplicates: true, data: [data] });
  const row = await tx.activityEvent.findUniqueOrThrow({ where: { dedupeKey } });
  if (
    created.count &&
    input.userId &&
    MEMBER_ACTIVITY_TYPES.includes(input.type) &&
    row.origin === 'SERVER'
  ) {
    const memberships = await tx.teamMember.findMany({
      where: {
        ...currentMemberWhere(input.userId, row.at),
        ...(input.teamId ? { teamId: input.teamId } : {}),
      },
      select: { teamId: true },
    });
    if (memberships.length)
      await tx.activityEventTeam.createMany({
        skipDuplicates: true,
        data: memberships.map((m) => ({ eventId: row.id, teamId: m.teamId })),
      });
  }
  return row;
}

export async function recordAttendanceEvents(
  tx: Prisma.TransactionClient,
  at: Date,
  events: (ActivityInput & { type: 'live_attended' | 'checkin'; userId: string })[],
) {
  if (!events.length) return;
  const data = events.map((event) => activityData({ ...event, at, origin: 'SERVER' }));
  const created = await tx.activityEvent.createMany({ skipDuplicates: true, data });
  if (!created.count) return;
  // Attribute only newly inserted events, never a duplicate from a prior membership.
  const inserted =
    created.count === data.length
      ? data
      : await tx.activityEvent.findMany({
          where: { id: { in: data.map((row) => row.id) } },
          select: { id: true, userId: true, teamId: true },
        });
  const userIds = [...new Set(inserted.flatMap((row) => (row.userId ? [row.userId] : [])))];
  const memberships = await tx.teamMember.findMany({
    where: currentMemberWhere({ in: userIds }, at),
    select: { teamId: true, userId: true },
  });
  const links = inserted.flatMap((row) =>
    memberships
      .filter((m) => m.userId === row.userId && (!row.teamId || row.teamId === m.teamId))
      .map((m) => ({ eventId: row.id, teamId: m.teamId })),
  );
  if (links.length) await tx.activityEventTeam.createMany({ skipDuplicates: true, data: links });
}

/** Only a successful graph/team mutation may call this; generic updatedAt is not evidence. */
export async function recordTeamChange(
  tx: Prisma.TransactionClient,
  input: {
    teamId: string;
    kind: (typeof TEAM_CHANGE_KINDS)[number];
    dedupeKey: string;
    at?: Date;
  },
) {
  if (
    !TEAM_CHANGE_KINDS.includes(input.kind) ||
    !(await tx.team.findFirst({
      where: { id: input.teamId, deletedAt: null },
      select: { id: true },
    }))
  )
    throw new BizException('NOT_FOUND');
  const dedupeKey = sha256(JSON.stringify([input.teamId, input.kind, input.dedupeKey]));
  return tx.teamActivityChange.upsert({
    where: { dedupeKey },
    update: {},
    create: {
      id: ulid(),
      teamId: input.teamId,
      kind: input.kind,
      dedupeKey,
      at: input.at ?? new Date(),
    },
  });
}

export async function analyticsEnabled(tx: Prisma.TransactionClient) {
  return !!(await tx.featureFlag.findUnique({ where: { key: 'analytics' } }))?.enabled;
}
