import { createHash } from 'node:crypto';
import { Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { lockConfiguration } from '../site/configuration';
import { GraphTx } from './graph-access';

const LIMIT = 5000;
const importedId = (key: string) =>
  '0' + createHash('sha256').update(key).digest('hex').slice(0, 25).toUpperCase();
export const historyName = (name: string) =>
  name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{P}\p{Z}\p{S}]/gu, '');
const title = (v: Prisma.JsonValue) =>
  typeof v === 'string'
    ? v
    : v && !Array.isArray(v) && typeof v === 'object'
      ? String(v['zh-CN'] ?? v.en ?? Object.values(v)[0] ?? '')
      : '';
type Named = { id: string; name: string };
export function similarHistoryNames(rows: Named[]) {
  const pairs: { left: Named; right: Named }[] = [];
  const sorted = rows
    .map((row) => ({ ...row, key: historyName(row.name) }))
    .filter((r) => r.key)
    .sort((a, b) => a.id.localeCompare(b.id));
  for (let i = 0; i < sorted.length; i++)
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i],
        b = sorted[j];
      if (a.key !== b.key) {
        if (Math.min(a.key.length, b.key.length) < 4 || Math.abs(a.key.length - b.key.length) > 1)
          continue;
        // One insertion, deletion or substitution; candidates only, never an automatic merge.
        let x = 0,
          y = 0,
          differences = 0;
        while (x < a.key.length && y < b.key.length) {
          if (a.key[x] === b.key[y]) {
            x++;
            y++;
            continue;
          }
          if (++differences > 1) break;
          if (a.key.length >= b.key.length) x++;
          if (b.key.length >= a.key.length) y++;
        }
        if (differences + (a.key.length - x) + (b.key.length - y) > 1) continue;
      }
      pairs.push({ left: { id: a.id, name: a.name }, right: { id: b.id, name: b.name } });
      if (pairs.length >= 200) return { pairs, truncated: true };
    }
  return { pairs, truncated: false };
}

/** No publication, ownership or account roles are inferred from historical content. */
export async function archiveDrafts(tx: GraphTx, apply = false) {
  if (apply) await lockConfiguration(tx);
  const [
    experts,
    partners,
    bases,
    teams,
    seasons,
    events,
    registrations,
    works,
    results,
    people,
    orgs,
    shows,
  ] = await Promise.all([
    tx.expert.findMany({ where: { deletedAt: null }, take: LIMIT + 1, orderBy: { id: 'asc' } }),
    tx.partner.findMany({ where: { deletedAt: null }, take: LIMIT + 1, orderBy: { id: 'asc' } }),
    tx.base.findMany({ where: { deletedAt: null }, take: LIMIT + 1, orderBy: { id: 'asc' } }),
    tx.team.findMany({ where: { deletedAt: null }, take: LIMIT + 1, orderBy: { id: 'asc' } }),
    tx.season.findMany({ where: { deletedAt: null }, take: LIMIT + 1 }),
    tx.event.findMany({ where: { deletedAt: null }, take: LIMIT + 1 }),
    tx.registration.findMany({
      where: { targetType: 'EVENT', teamId: { not: null } },
      take: LIMIT + 1,
      orderBy: { id: 'asc' },
    }),
    tx.work.findMany({ where: { deletedAt: null, teamId: { not: null } }, take: LIMIT + 1 }),
    tx.eventResult.findMany({ take: LIMIT + 1 }),
    tx.person.findMany({ take: LIMIT + 1 }),
    tx.organization.findMany({ take: LIMIT + 1 }),
    tx.show.findMany({ take: LIMIT + 1 }),
  ]);
  if (
    [
      experts,
      partners,
      bases,
      teams,
      seasons,
      events,
      registrations,
      works,
      results,
      people,
      orgs,
      shows,
    ].some((r) => r.length > LIMIT)
  )
    throw new BizException('VALIDATION_FAILED', 400, {
      message:
        'Historical draft conversion exceeds 5000 rows per source; split the source dataset before conversion.',
    });
  const newPeople: Prisma.PersonCreateManyInput[] = [],
    newOrgs: Prisma.OrganizationCreateManyInput[] = [],
    newShows: Prisma.ShowCreateManyInput[] = [];
  const links: { kind: 'registration' | 'work' | 'eventResult'; id: string; showId: string }[] = [];
  const warnings: { kind: string; id: string; message: string }[] = [];
  for (const r of experts)
    if (!people.some((p) => p.expertId === r.id))
      newPeople.push({
        id: importedId('expert:' + r.id),
        slug: 'import-expert-' + r.id.toLowerCase(),
        displayName: title(r.name).slice(0, 200) || '待核实人物',
        names: r.name as Prisma.InputJsonValue,
        expertId: r.id,
        avatarFileId: r.photoFileId,
        country: r.country,
        city: title(r.city).slice(0, 100),
        ...(r.bio ? { bio: r.bio as Prisma.InputJsonValue } : {}),
        status: 'DRAFT',
        visibility: 'PRIVATE',
        isMinor: true,
      });
  for (const r of partners)
    if (!orgs.some((o) => o.partnerId === r.id))
      newOrgs.push({
        id: importedId('partner:' + r.id),
        slug: 'import-partner-' + r.id.toLowerCase(),
        name: r.name as Prisma.InputJsonValue,
        type: 'OTHER',
        categories: [],
        regionCode: 'UNASSIGNED',
        partnerId: r.id,
        logoFileId: r.logoFileId,
        website: r.url,
        status: 'DRAFT',
      });
  for (const r of bases)
    if (!orgs.some((o) => o.baseId === r.id))
      newOrgs.push({
        id: importedId('base:' + r.id),
        slug: 'import-base-' + r.id.toLowerCase(),
        name: r.name as Prisma.InputJsonValue,
        type: 'BASE',
        categories: [],
        regionCode: 'UNASSIGNED',
        baseId: r.id,
        logoFileId: r.coverFileId,
        intro: r.content as Prisma.InputJsonValue,
        status: 'DRAFT',
      });
  const available = shows.filter((s) => !s.deletedAt && !s.mergedIntoId);
  const candidates = (teamId: string, seasonId: string) =>
    [...available, ...newShows].filter((s) => s.teamId === teamId && s.seasonId === seasonId);
  for (const r of registrations) {
    if (r.showId || !r.programTitle?.trim()) continue;
    const event = events.find((e) => e.id === r.targetId);
    if (
      !event ||
      !teams.some((t) => t.id === r.teamId) ||
      !seasons.some((s) => s.id === event.seasonId)
    ) {
      warnings.push({ kind: 'registration', id: r.id, message: '乐团或赛季不存在，未关联' });
      continue;
    }
    const sourceKey = 'registration:' + r.id;
    const sameSource = shows.find((s) => s.sourceKey === sourceKey);
    if (sameSource && (sameSource.teamId !== r.teamId || sameSource.seasonId !== event.seasonId)) {
      warnings.push({
        kind: 'registration',
        id: r.id,
        message: '既有节目与报名乐团或赛季不一致，未关联',
      });
      continue;
    }
    if (sameSource?.deletedAt || sameSource?.mergedIntoId) {
      warnings.push({
        kind: 'registration',
        id: r.id,
        message: '既有来源档案已删除或合并，未重建',
      });
      continue;
    }
    const matches = candidates(r.teamId!, event.seasonId).filter(
      (s) => historyName(title(s.title as Prisma.JsonValue)) === historyName(r.programTitle!),
    );
    if (!sameSource && matches.length > 1) {
      warnings.push({
        kind: 'registration',
        id: r.id,
        message: '同队同赛季存在多个同名节目，需人工选择',
      });
      continue;
    }
    let showId = sameSource?.id ?? matches[0]?.id;
    if (!showId) {
      showId = importedId(sourceKey);
      newShows.push({
        id: showId,
        sourceKey,
        teamId: r.teamId!,
        seasonId: event.seasonId,
        title: { [r.locale]: r.programTitle.trim() },
        source: 'IMPORT',
        status: 'DRAFT',
      });
    }
    links.push({ kind: 'registration', id: r.id, showId });
  }
  const attach = (kind: 'work' | 'eventResult', id: string, teamId: string, seasonId: string) => {
    const team = teams.find((t) => t.id === teamId),
      season = seasons.find((s) => s.id === seasonId);
    if (!team || !season) {
      warnings.push({ kind, id, message: '乐团或赛季不存在，未关联' });
      return;
    }
    const found = candidates(teamId, seasonId);
    if (found.length > 1) {
      warnings.push({ kind, id, message: '同队同赛季有多个节目，未猜测归属' });
      return;
    }
    let showId = found[0]?.id;
    if (!showId) {
      const sourceKey = 'history:' + teamId + ':' + seasonId;
      if (shows.some((s) => s.sourceKey === sourceKey)) {
        warnings.push({ kind, id, message: '既有来源档案已删除或合并，未重建' });
        return;
      }
      showId = importedId(sourceKey);
      newShows.push({
        id: showId,
        sourceKey,
        teamId,
        seasonId,
        title: { 'zh-CN': title(team.name) + ' · ' + season.year + ' 演出节目（待核实）' },
        source: 'IMPORT',
        status: 'DRAFT',
      });
    }
    links.push({ kind, id, showId });
  };
  for (const r of results)
    if (!r.showId) {
      const event = events.find((e) => e.id === r.eventId);
      if (event) attach('eventResult', r.id, r.teamId, event.seasonId);
    }
  for (const r of works) if (!r.showId) attach('work', r.id, r.teamId!, r.seasonId);
  if (apply) {
    if (newOrgs.length)
      await tx.region.upsert({
        where: { code: 'UNASSIGNED' },
        update: {},
        create: { code: 'UNASSIGNED', name: '待核实地区', enabled: false },
      });
    if (newPeople.length) await tx.person.createMany({ data: newPeople });
    if (newOrgs.length) await tx.organization.createMany({ data: newOrgs });
    if (newShows.length) await tx.show.createMany({ data: newShows });
    for (const link of links) {
      const where = { id: link.id, showId: null };
      const data = { showId: link.showId };
      let changed;
      if (link.kind === 'registration') {
        const old = registrations.find((r) => r.id === link.id)!;
        changed = await tx.registration.updateMany({
          where: {
            ...where,
            teamId: old.teamId,
            targetId: old.targetId,
            programTitle: old.programTitle,
          },
          data,
        });
      } else if (link.kind === 'work') {
        const old = works.find((r) => r.id === link.id)!;
        changed = await tx.work.updateMany({
          where: { ...where, teamId: old.teamId, seasonId: old.seasonId, version: old.version },
          data,
        });
      } else {
        const old = results.find((r) => r.id === link.id)!;
        changed = await tx.eventResult.updateMany({
          where: { ...where, teamId: old.teamId, eventId: old.eventId },
          data,
        });
      }
      if (changed.count !== 1) throw new BizException('VERSION_CONFLICT');
    }
  }
  return {
    applied: apply,
    created: { people: newPeople.length, organizations: newOrgs.length, shows: newShows.length },
    linked: {
      registrations: links.filter((l) => l.kind === 'registration').length,
      works: links.filter((l) => l.kind === 'work').length,
      results: links.filter((l) => l.kind === 'eventResult').length,
    },
    existingTeams: teams.length,
    warnings,
    duplicates: {
      teams: similarHistoryNames(teams.map((t) => ({ id: t.id, name: title(t.name) }))),
      people: similarHistoryNames([
        ...people
          .filter((p) => !p.deletedAt && !p.mergedIntoId)
          .map((p) => ({ id: p.id, name: p.displayName })),
        ...newPeople.map((p) => ({ id: p.id, name: p.displayName })),
      ]),
    },
  };
}
