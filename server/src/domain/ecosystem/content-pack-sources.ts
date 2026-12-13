import { resultPublication } from '../registrations/publication';
import { resolveText } from '../../common/i18n';
import { creditPrivacy, GraphAccess, GraphTx } from './graph-access';
import { ContentPresentation } from '../content/presentation';
import { ContentPackPublicItemDto, ParticipationCardDto } from './season.dto';
import { ResumeItemDto } from './graph.dto';

export async function contentPackEvent(tx: GraphTx, id: string) {
  const event = await tx.event.findFirst({
    where: {
      id,
      deletedAt: null,
      status: { in: ['PUBLISHED', 'ARCHIVED'] },
      publishedAt: { lte: new Date() },
    },
  });
  if (!event) return null;
  const season = await tx.season.findFirst({
    where: { id: event.seasonId, deletedAt: null, status: 'PUBLISHED' },
  });
  return season ? { event, season } : null;
}
export async function contentPackSources(
  tx: GraphTx,
  eventId: string,
  lang: string,
  graph: GraphAccess,
  presentation: ContentPresentation,
) {
  const context = await contentPackEvent(tx, eventId);
  if (!context) return [];
  const { event } = context,
    locales = await tx.locale.findMany(),
    text = (v: unknown) => resolveText(v, lang, locales).value;
  const items: ContentPackPublicItemDto[] = [];
  const results = await tx.eventResult.findMany({
    where: { eventId, published: true },
    orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    take: 200,
  });
  const teams = await tx.team.findMany({
    where: {
      id: { in: results.map((r) => r.teamId) },
      status: 'PUBLISHED',
      deletedAt: null,
      mergedIntoId: null,
    },
  });
  const publication = await resultPublication(tx, [eventId]);
  for (const r of results) {
    if (publication(r.eventId, r.teamId) !== null) continue;
    const team = teams.find((t) => t.id === r.teamId);
    if (!team) continue;
    for (const type of ['RESULT', 'PARTICIPATION_CARD'] as const)
      items.push({
        type,
        targetId: r.id,
        title: text(team.name),
        sort: items.length,
        href: '/events/' + event.slug + '#results',
      });
  }
  const works = await tx.work.findMany({
    where: { eventId, status: 'PUBLISHED', deletedAt: null, publishedAt: { lte: new Date() } },
    orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    take: 200,
  });
  for (const w of works) {
    if (w.teamId && publication(eventId, w.teamId) !== null) continue;
    items.push({
      type: 'WORK',
      targetId: w.id,
      title: text(w.title),
      sort: items.length,
      href: '/works/' + w.id,
    });
  }
  const media = await tx.eventMedia.findMany({
    where: { eventId, type: 'PHOTO' },
    orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    take: 200,
  });
  for (const m of media) {
    const image = await presentation.image(m.fileId, lang, locales, tx);
    if (image)
      items.push({
        type: 'GALLERY',
        targetId: m.id,
        title: text(m.caption) || text(event.name),
        sort: items.length,
        href: image.url,
        image,
      });
  }
  const articles = await tx.article.findMany({
    where: {
      seasonId: event.seasonId,
      categoryCode: 'NEWS',
      status: 'PUBLISHED',
      deletedAt: null,
      publishedAt: { lte: new Date() },
    },
    orderBy: { publishedAt: 'desc' },
    take: 200,
  });
  for (const a of articles)
    items.push({
      type: 'NEWS',
      targetId: a.id,
      title: text(a.title),
      sort: items.length,
      href: '/news/' + a.slug,
    });
  if ((await tx.featureFlag.findUnique({ where: { key: 'graph' } }))?.enabled) {
    const shows = await eventShows(tx, eventId),
      credits = await tx.credit.findMany({
        where: {
          showId: { in: shows.map((s) => s.id) },
          status: 'CONFIRMED',
          subjectType: 'PERSON',
        },
        orderBy: { id: 'asc' },
        take: 200,
      });
    const people = await tx.person.findMany({
      where: { id: { in: credits.map((c) => c.subjectId).filter((id): id is string => !!id) } },
    });
    const visible = new Map<string, boolean>();
    const canShow = await creditPrivacy(
      tx,
      credits.map((c) => c.id),
    );
    for (const person of people) visible.set(person.id, await graph.personPublic(tx, person));
    for (const c of credits) {
      const person = people.find((p) => p.id === c.subjectId),
        show = shows.find((s) => s.id === c.showId);
      if (!person || !show || !visible.get(person.id) || !canShow(person.userId, c.id)) continue;
      items.push({
        type: 'CREDIT',
        targetId: c.id,
        title: person.displayName + ' · ' + text(show.title),
        sort: items.length,
        href: '/shows/' + show.id,
      });
    }
  }
  return items.map((item) => ({ ...item, title: item.title.slice(0, 200) }));
}
export async function eventShows(tx: GraphTx, eventId: string) {
  const [results, registrations] = await Promise.all([
    tx.eventResult.findMany({
      where: { eventId, published: true, showId: { not: null } },
      select: { showId: true, teamId: true },
    }),
    tx.registration.findMany({
      where: { targetType: 'EVENT', targetId: eventId, status: 'CONFIRMED', showId: { not: null } },
      select: { showId: true, teamId: true },
    }),
  ]);
  const publication = await resultPublication(tx, [eventId]);
  const authorizedLinks = [...results, ...registrations].filter(
    (row) => publication(eventId, row.teamId ?? '') === null,
  );
  const shows = await tx.show.findMany({
    where: {
      id: {
        in: [...new Set(authorizedLinks.map((r) => r.showId).filter((id): id is string => !!id))],
      },
      status: 'PUBLISHED',
      deletedAt: null,
      mergedIntoId: null,
    },
  });
  const teams = await tx.team.findMany({
    where: {
      id: { in: shows.map((s) => s.teamId) },
      status: 'PUBLISHED',
      deletedAt: null,
      mergedIntoId: null,
    },
    select: { id: true },
  });
  return shows.filter(
    (s) =>
      teams.some((t) => t.id === s.teamId) &&
      authorizedLinks.some((link) => link.showId === s.id && link.teamId === s.teamId),
  );
}
/** A card is evidence-backed, not proof that every current member attended. */
export async function participationView(
  tx: GraphTx,
  id: string,
  userId: string,
  lang = 'zh-CN',
): Promise<ParticipationCardDto | null> {
  const card = await tx.participationCard.findFirst({ where: { id, userId } });
  if (
    !card ||
    !(await tx.contentPack.count({ where: { eventId: card.eventId, status: 'PUBLISHED' } }))
  )
    return null;
  const context = await contentPackEvent(tx, card.eventId),
    credit = await tx.credit.findFirst({
      where: { id: card.creditId, showId: card.showId, subjectType: 'PERSON', status: 'CONFIRMED' },
    });
  if (!context || !credit?.subjectId) return null;
  if (
    !(await tx.person.count({
      where: { id: credit.subjectId, userId, deletedAt: null, mergedIntoId: null },
    }))
  )
    return null;
  if ((await resultPublication(tx, [card.eventId]))(card.eventId, card.teamId) !== null)
    return null;
  const show = (await eventShows(tx, card.eventId)).find((s) => s.id === card.showId);
  if (!show || show.teamId !== card.teamId) return null;
  const team = await tx.team.findUniqueOrThrow({ where: { id: card.teamId } }),
    locales = await tx.locale.findMany(),
    text = (v: unknown) => resolveText(v, lang, locales).value;
  const result = await tx.eventResult.findFirst({
    where: { eventId: card.eventId, teamId: card.teamId, showId: card.showId, published: true },
    orderBy: [{ sort: 'asc' }, { id: 'asc' }],
  });
  return {
    id: card.id,
    eventId: card.eventId,
    teamId: card.teamId,
    showId: card.showId,
    creditId: card.creditId,
    eventName: text(context.event.name),
    teamName: text(team.name),
    showTitle: text(show.title),
    role: credit.role,
    year: context.season.year,
    visibility: card.visibility,
    version: card.version,
    ...(result ? { resultId: result.id } : {}),
  };
}
export async function participationResumeItems(
  tx: GraphTx,
  userId: string,
  publicOnly = false,
): Promise<ResumeItemDto[]> {
  if (!(await tx.featureFlag.findUnique({ where: { key: 'season' } }))?.enabled) return [];
  const cards = await tx.participationCard.findMany({
      where: { userId, visibility: { in: publicOnly ? ['PUBLIC'] : ['PUBLIC', 'TEAM'] } },
      orderBy: { createdAt: 'desc' },
    }),
    items: ResumeItemDto[] = [];
  for (const c of cards) {
    const card = await participationView(tx, c.id, userId);
    if (card)
      items.push({
        id: card.id,
        kind: 'PARTICIPATION_CARD',
        title: card.eventName + ' · ' + card.showTitle,
        year: card.year,
        subjectId: card.eventId,
      });
  }
  return items;
}
