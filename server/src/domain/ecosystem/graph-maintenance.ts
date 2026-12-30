import { mergeMatchingParty } from './matching-merge';
import { updateDraftLinks } from './history-drafts';
import { TranslationStore } from '../content/translation-store';
import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { canonical } from '../../common/redis-tools';
import { pageResult } from '../../common/pagination';
import { Principal } from '../auth/sessions';
import { GraphAccess, GraphTx } from './graph-access';
import { GraphCatalog } from './graph-catalog';
import { Gear } from './gear';
import { EntityMergeInputDto } from './graph.dto';
import { PlanListQueryDto } from './shared.dto';
import { advanceOpenTaskVersions } from './task-versions';

const kinds = { PERSON: 'people', SHOW: 'shows', ORG: 'orgs', MUSIC: 'music' } as const;
const tables = {
  TEAM: 'teams',
  PERSON: 'people',
  SHOW: 'shows',
  ORG: 'organizations',
  MUSIC: 'music_pieces',
} as const;
type Kind = keyof typeof tables;
const fields: Record<Kind, string[]> = {
  TEAM: ['name', 'logoFileId', 'city', 'foundedYear', 'intro'],
  PERSON: ['displayName', 'avatarFileId', 'bio', 'country', 'city'],
  SHOW: ['title', 'theme', 'description', 'coverFileId', 'bpm'],
  ORG: ['name', 'categories', 'city', 'logoFileId', 'intro', 'website'],
  MUSIC: ['title', 'composer', 'arranger', 'publisher', 'rightsStatus'],
};
const present = (value: unknown): boolean => {
  if (value === null || value === undefined || value === '') return false;
  if (typeof value === 'object') return Object.values(value).some(present);
  return true;
};
export function completeness(kind: Kind, row: Record<string, unknown>) {
  const missingFields = fields[kind].filter((key) => !present(row[key]));
  return {
    entityType: kind,
    entityId: String(row.id),
    score: Math.round(100 * (1 - missingFields.length / fields[kind].length)),
    missingFields,
  };
}
const conflict = (message: string): never => {
  throw new BizException('INVALID_STATE_TRANSITION', 422, { message });
};

@Injectable()
export class GraphMaintenance {
  constructor(
    private readonly access: GraphAccess,
    private readonly catalog: GraphCatalog,
    private readonly changes: TranslationStore,
    private readonly gear: Gear,
  ) {}

  async list(p: Principal, q: PlanListQueryDto) {
    const kind = q.targetType ?? 'TEAM';
    if (kind === 'GEAR') return this.gear.completeness(p, q);
    if (!Object.hasOwn(tables, kind)) throw new BizException('VALIDATION_FAILED');
    return this.access.run(
      p,
      async (tx) => {
        const where = { deletedAt: null, mergedIntoId: null };
        const store =
          kind === 'TEAM' ? tx.team : this.catalog.store(tx, kinds[kind as keyof typeof kinds]);
        const [rows, total] = await Promise.all([
          store.findMany({
            where,
            orderBy: { id: 'asc' },
            skip: (q.page - 1) * q.pageSize,
            take: q.pageSize,
          }),
          store.count({ where }),
        ]);
        return pageResult(
          rows.map((r) => completeness(kind as Kind, r)),
          total,
          q,
        );
      },
      'ecosystem_graph',
      false,
    );
  }

  async merge(p: Principal, input: EntityMergeInputDto, actor: AuditActor) {
    if (input.entityType === 'GEAR') return this.gear.merge(p, input, actor);
    const kind = input.entityType,
      target = input.targetId,
      sources = input.sourceIds;
    if (
      !sources.length ||
      sources.includes(target) ||
      new Set(sources).size !== sources.length ||
      !input.reason.trim()
    )
      throw new BizException('VALIDATION_FAILED');
    try {
      await this.access.run(
        p,
        async (tx) => {
          // Fixed table names only; row locks also serialize legacy CMS writers.
          await tx.$queryRaw(
            Prisma.sql`SELECT id FROM ${Prisma.raw(tables[kind])} WHERE id IN (${Prisma.join([...sources, target].sort())}) ORDER BY id FOR UPDATE`,
          );
          const row = async (id: string) => {
            const r =
              kind === 'TEAM'
                ? await tx.team.findUnique({ where: { id } })
                : await this.catalog.row(tx, kinds[kind], id, false);
            if (!r || r.deletedAt || r.mergedIntoId) throw new BizException('NOT_FOUND');
            return r as Record<string, unknown>;
          };
          await row(target);
          for (const source of sources) {
            const from = await row(source),
              to = await row(target);
            const claims = await tx.claim.findMany({
              where: { subjectType: kind, subjectId: source },
            });
            // Only carry forward versions that still belong to the original claim grant.
            const grants = new Map<string, Prisma.InputJsonObject>();
            for (const claim of claims) {
              const grant = { ...((claim.grant ?? {}) as Prisma.InputJsonObject) };
              if (claim.status === 'APPROVED' && kind === 'TEAM' && grant.scopeRoleId) {
                const role = await tx.scopeRole.findUnique({
                  where: { id: String(grant.scopeRoleId) },
                });
                if (
                  role?.scopeType === kind &&
                  role.scopeId === source &&
                  role.version === grant.scopeRoleVersion
                )
                  grant.scopeRoleVersion = role.version + 1;
              }
              if (claim.status === 'APPROVED' && kind === 'ORG' && grant.orgMemberId) {
                const member = await tx.orgMember.findUnique({
                  where: { id: String(grant.orgMemberId) },
                });
                if (member?.orgId === source && member.version === grant.orgMemberVersion)
                  grant.orgMemberVersion = member.version + 1;
              }
              grants.set(claim.id, grant);
            }
            if (kind === 'TEAM') await this.team(tx, source, target);
            else if (kind === 'PERSON') await this.person(tx, source, target);
            else if (kind === 'SHOW') {
              if (from.teamId !== to.teamId || from.seasonId !== to.seasonId)
                conflict('节目必须属于同一乐团和赛季');
              await tx.clinicSubmission.updateMany({
                where: { showId: source },
                data: { showId: target, version: { increment: 1 } },
              });
              await tx.registration.updateMany({
                where: { showId: source },
                data: { showId: target },
              });
              await tx.work.updateMany({
                where: { showId: source },
                data: { showId: target, version: { increment: 1 } },
              });
              await this.resultLinks(tx, 'showId', source, target);
              await tx.credit.updateMany({
                where: { showId: source },
                data: { showId: target, version: { increment: 1 } },
              });
              await tx.showMusic.updateMany({
                where: { showId: source },
                data: { showId: target, version: { increment: 1 } },
              });
              await tx.teamMember.updateMany({
                where: { lastShowId: source },
                data: { lastShowId: target, version: { increment: 1 } },
              });
            } else if (kind === 'ORG') {
              if (
                from.regionCode !== to.regionCode ||
                from.claimStatus !== to.claimStatus ||
                from.membershipStatus !== to.membershipStatus ||
                from.payoutStatus !== to.payoutStatus
              )
                conflict('机构地区、认领、会员或结算状态不同，请先核对');
              const current = { status: { in: ['PENDING_PAYMENT', 'ACTIVE', 'GRACE'] } };
              if (
                (await tx.orgSubscription.count({ where: { orgId: source, ...current } })) &&
                (await tx.orgSubscription.count({ where: { orgId: target, ...current } }))
              )
                conflict('两家机构均有生效或待付款订阅，请先核对');
              await tx.orgSubscription.updateMany({
                where: { orgId: source, pendingKey: { not: null } },
                data: { pendingKey: target },
              });
              await tx.orgSubscription.updateMany({
                where: { orgId: source },
                data: { orgId: target, version: { increment: 1 } },
              });
              await tx.orgProduct.updateMany({
                where: { orgId: source },
                data: { orgId: target, version: { increment: 1 } },
              });
              for (const metric of await tx.metricSnapshot.findMany({
                where: {
                  scope: source,
                  metric: { in: ['org_profile_views', 'org_product_views'] },
                },
              })) {
                const key = {
                  metric: metric.metric,
                  scope: target,
                  date: metric.date,
                  seasonYear: metric.seasonYear,
                };
                const old = await tx.metricSnapshot.findUnique({
                  where: { metric_scope_date_seasonYear: key },
                });
                if (old) {
                  await tx.metricSnapshot.update({
                    where: { id: old.id },
                    data: { value: { increment: metric.value } },
                  });
                  await tx.metricSnapshot.delete({ where: { id: metric.id } });
                } else
                  await tx.metricSnapshot.update({
                    where: { id: metric.id },
                    data: { scope: target },
                  });
              }
              await tx.gearModel.updateMany({
                where: { brandOrgId: source },
                data: { brandOrgId: target, version: { increment: 1 } },
              });
              for (const relation of await tx.gearOrganization.findMany({
                where: { orgId: source },
              })) {
                if (
                  await tx.gearOrganization.count({
                    where: {
                      gearModelId: relation.gearModelId,
                      orgId: target,
                      role: relation.role,
                    },
                  })
                )
                  await tx.gearOrganization.delete({ where: { id: relation.id } });
                else
                  await tx.gearOrganization.update({
                    where: { id: relation.id },
                    data: { orgId: target, version: { increment: 1 } },
                  });
              }
              await tx.orgMember.updateMany({
                where: { orgId: source },
                data: { orgId: target, version: { increment: 1 } },
              });
              await tx.credit.updateMany({
                where: { subjectType: 'ORG', subjectId: source },
                data: { subjectId: target, version: { increment: 1 } },
              });
            } else
              await tx.showMusic.updateMany({
                where: { musicId: source },
                data: { musicId: target, version: { increment: 1 } },
              });

            await mergeMatchingParty(tx, kind, source, target);
            if (kind === 'TEAM' || kind === 'ORG') await this.scope(tx, kind, source, target);
            await advanceOpenTaskVersions(
              tx,
              'CLAIM',
              'CLAIM',
              claims
                .filter((claim) => ['PENDING', 'DISPUTED'].includes(claim.status))
                .map((claim) => claim.id),
            );
            for (const claim of claims) {
              const grant = grants.get(claim.id)!;
              await tx.claim.update({
                where: { id: claim.id },
                data: {
                  subjectId: target,
                  activeSubjectKey: claim.status === 'APPROVED' ? kind + ':' + target : null,
                  grant: grant.personId === source ? { ...grant, personId: target } : grant,
                  version: { increment: 1 },
                },
              });
            }
            const pendingVerifications = await tx.verification.findMany({
              where: { subjectType: kind, subjectId: source, status: 'PENDING' },
              select: { id: true },
            });
            await advanceOpenTaskVersions(
              tx,
              'VERIFICATION',
              'VERIFICATION',
              pendingVerifications.map((v) => v.id),
            );
            await tx.verification.updateMany({
              where: { subjectType: kind, subjectId: source },
              data: { subjectId: target, version: { increment: 1 } },
            });
            if (kind === 'TEAM')
              await tx.claimIntent.updateMany({
                where: { teamId: source },
                data: { teamId: target, version: { increment: 1 } },
              });
            await tx.seedProgramEntry.updateMany({
              where: { targetType: kind, targetId: source },
              data: { targetId: target, version: { increment: 1 } },
            });
            if (kind === 'ORG')
              for (const disclosure of await tx.disclosure.findMany({
                where: { targets: { array_contains: [{ targetType: kind, targetId: source }] } },
              })) {
                const targets = (
                  disclosure.targets as { targetType: string; targetId: string }[]
                ).map((t) =>
                  t.targetType === kind && t.targetId === source ? { ...t, targetId: target } : t,
                );
                await tx.disclosure.update({
                  where: { id: disclosure.id },
                  data: {
                    targets: targets.filter(
                      (t, i) =>
                        targets.findIndex(
                          (other) =>
                            other.targetType === t.targetType && other.targetId === t.targetId,
                        ) === i,
                    ),
                    version: { increment: 1 },
                  },
                });
              }

            // Preserve the user's existing choice if they already follow the canonical record.
            const followers = await tx.follow.findMany({
              where: { targetType: kind, targetId: target },
              select: { userId: true },
            });
            await tx.follow.deleteMany({
              where: {
                targetType: kind,
                targetId: source,
                userId: { in: followers.map((r) => r.userId) },
              },
            });
            await tx.follow.updateMany({
              where: { targetType: kind, targetId: source },
              data: { targetId: target, version: { increment: 1 } },
            });
            await tx.verifyCode.updateMany({
              where: { targetType: kind, targetId: source },
              data: { targetId: target, version: { increment: 1 } },
            });
            await tx.shareCard.updateMany({
              where: { targetType: kind, targetId: source },
              data: { targetId: target, version: { increment: 1 } },
            });
            await tx.activityEvent.updateMany({
              where: { targetType: kind, targetId: source },
              data: { targetId: target },
            });
            if (kind === 'TEAM') {
              await tx.team.update({
                where: { id: source },
                data: {
                  mergedIntoId: target,
                  status: 'DRAFT',
                  deletedAt: new Date(),
                  version: { increment: 1 },
                },
              });
              await tx.team.update({ where: { id: target }, data: { version: { increment: 1 } } });
            } else {
              await this.catalog.store(tx, kinds[kind]).update({
                where: { id: source },
                data: { mergedIntoId: target, status: 'MERGED', version: { increment: 1 } },
              });
              await this.catalog
                .store(tx, kinds[kind])
                .update({ where: { id: target }, data: { version: { increment: 1 } } });
            }
            await this.access.log(
              tx,
              p,
              actor,
              'graph.merge',
              kind,
              source,
              from,
              { targetId: target },
              input.reason,
            );
          }
        },
        kind === 'ORG' ? 'ecosystem_organizations' : kind === 'TEAM' ? 'team' : 'ecosystem_graph',
      );
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002')
        conflict('关联记录重复（成绩、投票、成员、曲目或师承），请先核对；本次合并未写入');
      throw error;
    }
    if (kind === 'TEAM')
      for (const row of await this.access.db.client.team.findMany({
        where: { id: { in: [...sources, target] } },
      }))
        await this.changes.changed('TEAM', row);
    if (kind !== 'TEAM')
      for (const id of [...sources, target])
        await this.catalog.searchChanged(kinds[kind as keyof typeof kinds], id);
    return { ok: true };
  }

  private async scope(tx: GraphTx, scopeType: string, source: string, target: string) {
    for (const setting of await tx.policySetting.findMany({
      where: { scopeType, scopeId: source },
    })) {
      const existing = await tx.policySetting.findUnique({
        where: { key_scopeType_scopeId: { key: setting.key, scopeType, scopeId: target } },
      });
      if (existing) {
        if (
          canonical(existing.value) !== canonical(setting.value) ||
          existing.locked !== setting.locked
        )
          conflict('范围策略不同，请先核对');
        await tx.policySetting.delete({ where: { id: setting.id } });
      } else
        await tx.policySetting.update({
          where: { id: setting.id },
          data: { scopeId: target, version: { increment: 1 } },
        });
    }
    await tx.scopeRole.updateMany({
      where: { scopeType, scopeId: source },
      data: { scopeId: target, version: { increment: 1 } },
    });
    await tx.opsTask.updateMany({
      where: { ownerScopeType: scopeType, ownerScopeId: source },
      data: { ownerScopeId: target, version: { increment: 1 } },
    });
  }

  private async resultLinks(
    tx: GraphTx,
    field: 'teamId' | 'showId',
    source: string,
    target: string,
  ) {
    const match = { [field]: source };
    const [rows, drafts] = await Promise.all([
      tx.eventResult.findMany({ where: match, select: { eventId: true } }),
      // Include draft-only rows; the published result need not have this reference yet.
      tx.resultDraft.findMany({
        where: { items: { array_contains: [match] } },
        select: { eventId: true },
      }),
    ]);
    await updateDraftLinks(
      tx,
      [...rows, ...drafts].map((r) => r.eventId),
      (_eventId, row) => (row[field] === source ? { ...row, [field]: target } : row),
    );
    await tx.eventResult.updateMany({ where: match, data: { [field]: target } });
    // Keep the original card/credit ids and each owner's visibility and resume choices.
    await tx.participationCard.updateMany({
      where: match,
      data: { [field]: target, version: { increment: 1 } },
    });
    // The same rehearsal keeps the same member/user seats and their private answers.
    // Only its references and session version change, invalidating stale edit forms.
    await tx.teamRehearsal.updateMany({
      where: match,
      data: { [field]: target, version: { increment: 1 } },
    });
    if (field === 'teamId') {
      const oldLink = '/learn/teams?teamId=' + source + '&rehearsal=';
      const newLink = '/learn/teams?teamId=' + target + '&rehearsal=';
      await tx.$executeRaw`UPDATE notifications SET link=REPLACE(link,${oldLink},${newLink}), updated_at=NOW(3)
        WHERE \`key\`='team_notice' AND link LIKE ${oldLink + '%'}`;
    }
  }

  private async team(tx: GraphTx, source: string, target: string) {
    const from = await tx.team.findUniqueOrThrow({ where: { id: source } }),
      to = await tx.team.findUniqueOrThrow({ where: { id: target } });
    if (from.schoolId !== to.schoolId || from.regionCode !== to.regionCode)
      conflict('乐团学校或地区不同，请先核对');
    await tx.teamGear.updateMany({
      where: { teamId: source },
      data: { teamId: target, version: { increment: 1 } },
    });
    await tx.clinicSubmission.updateMany({
      where: { teamId: source },
      data: { teamId: target, version: { increment: 1 } },
    });
    const members = await tx.teamMember.findMany({
      where: {
        teamId: { in: [source, target] },
        status: { in: ['CONFIRMED', 'PENDING', 'INVITED'] },
      },
    });
    for (const member of members.filter((m) => m.teamId === source))
      if (
        members.some(
          (m) =>
            m.teamId === target &&
            ((m.userId && m.userId === member.userId) ||
              (m.personId && m.personId === member.personId)),
        )
      )
        conflict('存在重复的在团成员，请先处理成员关系');
    await tx.registration.updateMany({ where: { teamId: source }, data: { teamId: target } });
    await tx.work.updateMany({
      where: { teamId: source },
      data: { teamId: target, version: { increment: 1 } },
    });
    await tx.show.updateMany({
      where: { teamId: source },
      data: { teamId: target, version: { increment: 1 } },
    });
    await this.resultLinks(tx, 'teamId', source, target);
    await tx.eventScheduleItem.updateMany({ where: { teamId: source }, data: { teamId: target } });
    await tx.voteItem.updateMany({ where: { teamId: source }, data: { teamId: target } });
    await tx.teamMember.updateMany({
      where: { teamId: source },
      data: { teamId: target, version: { increment: 1 } },
    });
    await tx.teamInvite.updateMany({
      where: { teamId: source },
      data: { teamId: target, version: { increment: 1 } },
    });
    await tx.activityEvent.updateMany({ where: { teamId: source }, data: { teamId: target } });
    await tx.$executeRaw`INSERT IGNORE INTO activity_event_teams (event_id, team_id) SELECT event_id, ${target} FROM activity_event_teams WHERE team_id=${source}`;
    await tx.activityEventTeam.deleteMany({ where: { teamId: source } });
    await tx.teamActivityChange.updateMany({ where: { teamId: source }, data: { teamId: target } });
    // Published daily platform snapshots remain historical; the next scheduled run uses canonical facts.
  }

  private async person(tx: GraphTx, source: string, target: string) {
    const from = await tx.person.findUniqueOrThrow({ where: { id: source } }),
      to = await tx.person.findUniqueOrThrow({ where: { id: target } });
    if (from.userId && to.userId && from.userId !== to.userId)
      conflict('两个档案属于不同账号，不能合并');
    for (const s of await tx.clinicSession.findMany({
      where: { expertPersonIds: { array_contains: [source] } },
    })) {
      await tx.clinicSession.update({
        where: { id: s.id },
        data: {
          expertPersonIds: [
            ...new Set((s.expertPersonIds as string[]).map((id) => (id === source ? target : id))),
          ],
          version: { increment: 1 },
        },
      });
    }
    if (
      await tx.mentorship.count({
        where: {
          OR: [
            { mentorPersonId: source, menteePersonId: target },
            { mentorPersonId: target, menteePersonId: source },
          ],
        },
      })
    )
      conflict('合并会形成自我师承，请先核对');
    if (from.userId) await tx.person.update({ where: { id: source }, data: { userId: null } });
    const visibility = [from.visibility, to.visibility].includes('PRIVATE')
      ? 'PRIVATE'
      : [from.visibility, to.visibility].includes('TEAM')
        ? 'TEAM'
        : 'PUBLIC';
    await tx.person.update({
      where: { id: target },
      data: { userId: to.userId ?? from.userId, visibility, isMinor: from.isMinor || to.isMinor },
    });
    await tx.teamMember.updateMany({
      where: { personId: source },
      data: { personId: target, version: { increment: 1 } },
    });
    await tx.credit.updateMany({
      where: { subjectType: 'PERSON', subjectId: source },
      data: { subjectId: target, version: { increment: 1 } },
    });
    await tx.mentorship.updateMany({
      where: { mentorPersonId: source },
      data: { mentorPersonId: target, version: { increment: 1 } },
    });
    await tx.mentorship.updateMany({
      where: { menteePersonId: source },
      data: { menteePersonId: target, version: { increment: 1 } },
    });
    await tx.showMusic.updateMany({
      where: { arrangedByPersonId: source },
      data: { arrangedByPersonId: target, version: { increment: 1 } },
    });
  }
}
