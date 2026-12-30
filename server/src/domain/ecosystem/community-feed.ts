import { resultPublication } from '../registrations/publication';
import { ulid } from 'ulid';
import { RedisStore } from '../../infra/redis';
import { FeedCandidate, rankFeed, feedSection } from './community-ranking';
import { Clinics } from './clinics';
import { CommercialFeed } from './commercial-feed';
import { Injectable } from '@nestjs/common';
import { BizException } from '../../common/errors/biz.exception';
import { requestLocale, resolveText } from '../../common/i18n';
import { CommunityPost } from '../../generated/prisma/client';
import { Providers } from '../../infra/providers';
import { Principal } from '../auth/sessions';
import { ContentPresentation } from '../content/presentation';
import { publishedWork } from '../review/public-review';
import { CommunityAccess } from './community-access';
import {
  ContentFeedItemDto,
  ContentFeedQueryDto,
  FEED_TYPES,
  FeedType,
} from './community-feed.dto';
import {
  clinicExcerpt,
  communityAuthors,
  contentExcerpt,
  questionSummaries,
} from './community-summary';
import { CompanionSources } from './companion-sources';
import { publicGearWhere } from './gear';
import { Opportunities } from './opportunities';
import { certifiedCommunityUser } from './community-scope';

type Candidate = FeedCandidate;
type Cursor = {
  at: string;
  id: string;
  type: FeedType;
  tab: string;
  filter: string;
  section?: string;
  space?: string;
};
export function readFeedCursor(q: ContentFeedQueryDto): Cursor | null {
  if (!q.cursor) return null;
  try {
    const c = JSON.parse(Buffer.from(q.cursor, 'base64url').toString()) as Cursor;
    if (
      !c ||
      !FEED_TYPES.includes(c.type) ||
      !/^[A-Z0-9]{26}$/.test(c.id) ||
      !/^\d{4}-\d\d-\d\dT/.test(c.at) ||
      !Number.isFinite(Date.parse(c.at)) ||
      c.tab !== q.tab ||
      c.filter !== (q.type ?? '') ||
      (c.section ?? '') !== (q.sectionCode ?? '') ||
      (c.space ?? '') !== (q.spaceCode ?? '')
    )
      throw new Error();
    return c;
  } catch {
    throw new BizException('VALIDATION_FAILED', 400, { field: 'cursor' });
  }
}
const encodeCursor = (r: Candidate, q: ContentFeedQueryDto) =>
  Buffer.from(
    JSON.stringify({
      at: r.createdAt.toISOString(),
      id: r.id,
      type: r.type,
      tab: q.tab,
      filter: q.type ?? '',
      section: q.sectionCode ?? '',
      space: q.spaceCode ?? '',
    }),
  ).toString('base64url');
const before = (c: Cursor | null, type: FeedType) =>
  !c
    ? {}
    : {
        OR: [
          { createdAt: { lt: new Date(c.at) } },
          { createdAt: new Date(c.at), id: { lt: c.id } },
          ...(type < c.type ? [{ createdAt: new Date(c.at), id: c.id }] : []),
        ],
      };

@Injectable()
export class CommunityContentFeed {
  constructor(
    private readonly access: CommunityAccess,
    private readonly redis: RedisStore,
    private readonly clinics: Clinics,
    private readonly commercial: CommercialFeed,
    private readonly opportunities: Opportunities,
    private readonly sources: CompanionSources,
    private readonly presentation: ContentPresentation,
    private readonly providers: Providers,
  ) {}
  read(p: Principal | undefined, q: ContentFeedQueryDto) {
    if (q.tab === 'following' && !p) throw new BizException('UNAUTHENTICATED');
    const cursor = q.tab === 'recommended' ? null : readFeedCursor(q);
    return this.access.run(p, false, async (tx) => {
      const [flags, locales, follows, { spaces, where: postWhere }] = await Promise.all([
        tx.featureFlag.findMany(),
        tx.locale.findMany(),
        q.tab === 'following' ? tx.follow.findMany({ where: { userId: p!.id } }) : [],
        this.access.postScope(tx, p),
      ]);
      const enabled = (key: string) => flags.some((f) => f.key === key && f.enabled);
      const lang = requestLocale(locales, q.lang),
        prefix = '/' + lang.toLowerCase();
      const label = (v: unknown) =>
        typeof v === 'string' ? v : resolveText(v, lang, locales).value;
      const ids = (type: string) =>
        follows.filter((f) => f.targetType === type).map((f) => f.targetId);
      const people = await tx.person.findMany({ where: { id: { in: ids('PERSON') } } });
      const followedPeople: typeof people = [];
      for (const person of people)
        if (enabled('graph') && (await this.access.access.personPublic(tx, person)))
          followedPeople.push(person);
      const personIds = followedPeople.map((person) => person.id);
      const credited = personIds.length
        ? await tx.credit.findMany({
            where: { subjectType: 'PERSON', subjectId: { in: personIds }, status: 'CONFIRMED' },
            select: { showId: true },
          })
        : [];
      const followedSpaces = spaces.filter(
        (s) => ids('SPACE').includes(s.id) || ids(s.scopeType).includes(s.scopeId),
      );
      const tagged =
        q.tab === 'following'
          ? await tx.entityTag.findMany({
              where: {
                contentType: 'POST',
                confirmed: true,
                OR: follows.map((f) => ({ entityType: f.targetType, entityId: f.targetId })),
              },
              select: { contentId: true },
            })
          : [];
      const selectedSpaces = spaces.filter((s) => !q.spaceCode || s.code === q.spaceCode);
      const sectionSkills = q.sectionCode
        ? await tx.skillNode.findMany({
            where: { sectionCode: q.sectionCode },
            select: { code: true },
          })
        : [];
      const skillMatches = sectionSkills.map((s) => ({ skillTags: { array_contains: [s.code] } }));
      const expert = p ? await certifiedCommunityUser(tx, p.id) : false;
      const opportunityWhere = enabled('matching')
        ? await this.opportunities.publicWhere(tx, p)
        : { id: '' };
      const candidateQueries = async (c: Cursor | null) => {
        const queries: Promise<Candidate[]>[] = [];
        const add = (
          type: FeedType,
          feature: string,
          run: (bounds: ReturnType<typeof before>) => Promise<{ id: string; createdAt: Date }[]>,
        ) => {
          if (
            enabled(feature) &&
            (!q.type || q.type === type) &&
            (!q.spaceCode || type === 'QUESTION') &&
            (!q.sectionCode || ['QUESTION', 'CARD', 'GEAR', 'CLINIC'].includes(type))
          )
            queries.push(run(before(c, type)).then((rows) => rows.map((r) => ({ ...r, type }))));
        };
        const page = {
          take: q.tab === 'recommended' ? 40 : q.pageSize + 1,
          orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }],
          select: { id: true, createdAt: true },
        };
        add('QUESTION', 'community', (bounds) =>
          tx.communityPost.findMany({
            ...page,
            where: {
              AND: [
                postWhere,
                bounds,
                {
                  type: 'QUESTION',
                  ...(q.spaceCode ? { spaceId: { in: selectedSpaces.map((s) => s.id) } } : {}),
                  ...(q.sectionCode
                    ? {
                        AND: [
                          {
                            OR: [
                              { structured: { path: '$.sectionCode', equals: q.sectionCode } },
                              {
                                spaceId: {
                                  in: spaces
                                    .filter((s) => s.sectionCode === q.sectionCode)
                                    .map((s) => s.id),
                                },
                              },
                            ],
                          },
                        ],
                      }
                    : {}),
                  isBrandContent: false,
                  sponsorOrgId: null,
                  status: 'PUBLISHED',
                  parentId: null,
                  ...(q.tab === 'following'
                    ? {
                        OR: [
                          { id: { in: [...ids('POST'), ...tagged.map((t) => t.contentId)] } },
                          {
                            authorUserId: {
                              in: followedPeople.flatMap((person) =>
                                person.userId ? [person.userId] : [],
                              ),
                            },
                          },
                          { spaceId: { in: followedSpaces.map((s) => s.id) } },
                        ],
                      }
                    : {}),
                },
              ],
            },
          }),
        );
        add('SHOW', 'graph', (bounds) =>
          tx.show.findMany({
            ...page,
            where: {
              ...bounds,
              status: 'PUBLISHED',
              deletedAt: null,
              mergedIntoId: null,
              ...(q.tab === 'following'
                ? {
                    AND: [
                      {
                        OR: [
                          { id: { in: [...ids('SHOW'), ...credited.map((c) => c.showId)] } },
                          { teamId: { in: ids('TEAM') } },
                        ],
                      },
                    ],
                  }
                : {}),
            },
          }),
        );
        add('RESULT', 'graph', (bounds) =>
          tx.eventResult.findMany({
            ...page,
            where: {
              ...bounds,
              published: true,
              ...(q.tab === 'following'
                ? {
                    AND: [
                      { OR: [{ eventId: { in: ids('EVENT') } }, { teamId: { in: ids('TEAM') } }] },
                    ],
                  }
                : {}),
            },
          }),
        );
        if (enabled('matching') && (!q.type || q.type === 'OPPORTUNITY')) {
          const visible = opportunityWhere;
          add('OPPORTUNITY', 'matching', (bounds) =>
            tx.opportunity.findMany({
              ...page,
              where: {
                AND: [
                  visible,
                  bounds,
                  ...(q.tab === 'following'
                    ? [
                        {
                          OR: follows.map((f) => ({
                            posterType: f.targetType,
                            posterId: f.targetId,
                          })),
                        },
                      ]
                    : []),
                ],
              },
            }),
          );
        }
        add('GEAR', 'gear', (bounds) =>
          tx.gearModel.findMany({
            ...page,
            where: {
              ...publicGearWhere(),
              ...(q.sectionCode
                ? {
                    AND: [
                      {
                        OR: [
                          { sectionCode: q.sectionCode },
                          { sectionCode: null, category: { sectionCode: q.sectionCode } },
                        ],
                      },
                    ],
                  }
                : {}),
              ...bounds,
              ...(q.tab === 'following' ? { id: { in: ids('GEAR') } } : {}),
            },
          }),
        );
        add('CARD', 'knowledge', (bounds) =>
          tx.knowledgeCard.findMany({
            ...page,
            where: {
              ...bounds,
              status: 'PUBLISHED',
              ...(q.sectionCode ? { OR: skillMatches } : {}),
              ...(q.tab === 'following'
                ? {
                    AND: [
                      {
                        OR: personIds.map((id) => ({ authorPersonIds: { array_contains: [id] } })),
                      },
                    ],
                  }
                : {}),
            },
          }),
        );
        add('CLINIC', 'community', (bounds) =>
          tx.clinicSession.findMany({
            ...page,
            where: {
              ...bounds,
              status: { not: 'DRAFT' },
              ...(!expert ? { audience: 'PUBLIC' } : {}),
              ...(q.tab === 'following'
                ? {
                    AND: [
                      {
                        OR: personIds.map((id) => ({ expertPersonIds: { array_contains: [id] } })),
                      },
                    ],
                  }
                : {}),
            },
          }),
        );
        return (await Promise.all(queries))
          .flat()
          .sort(
            (a, b) =>
              +b.createdAt - +a.createdAt ||
              b.id.localeCompare(a.id) ||
              b.type.localeCompare(a.type),
          );
      };
      const image = async (id: string | null) => {
        const image = await this.presentation.image(id, lang, locales, tx);
        return image ? { ...image, kind: 'IMAGE' as const, durationSeconds: null } : null;
      };
      const publicTeam = (id: string) =>
        tx.team.findFirst({
          where: { id, status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
        });
      const card = async (r: Candidate): Promise<ContentFeedItemDto | null> => {
        const feature = {
          QUESTION: 'community',
          SHOW: 'graph',
          RESULT: 'graph',
          OPPORTUNITY: 'matching',
          GEAR: 'gear',
          CARD: 'knowledge',
          CLINIC: 'community',
        }[r.type];
        if (!enabled(feature)) return null;
        const item: ContentFeedItemDto = {
          ...r,
          createdAt: r.createdAt.toISOString(),
          commercial: null,
          title: '',
          excerpt: '',
          cover: null,
          author: null,
          stats: { answers: 0, useful: 0, views: null },
          topAnswer: null,
          webHref: '',
          learnHref: '',
        };
        const author = (name: string, persona: string | null = null) => ({
          displayName: name,
          persona,
          verified: false,
          sectionCode: null,
        });
        if (r.type === 'QUESTION') {
          const post = await tx.communityPost.findFirst({
            where: {
              AND: [
                postWhere,
                {
                  id: r.id,
                  type: 'QUESTION',
                  status: 'PUBLISHED',
                  parentId: null,
                  isBrandContent: false,
                  sponsorOrgId: null,
                },
              ],
            },
          });
          if (
            !post ||
            (q.spaceCode && !selectedSpaces.some((s) => s.id === post.spaceId)) ||
            (q.sectionCode &&
              feedSection(post.structured) !== q.sectionCode &&
              !spaces.some((s) => s.id === post.spaceId && s.sectionCode === q.sectionCode))
          )
            return null;
          item.title = post.title ?? contentExcerpt(post.body, 80);
          item.excerpt = contentExcerpt(post.body);
          item.stats.useful = post.usefulCount;
          item.webHref = prefix + '/community/questions/' + r.id;
          item.learnHref = '/learn/community/q/' + r.id;
          const f = await tx.file.findFirst({
            where: {
              id: { in: post.fileIds as string[] },
              status: 'READY',
              bucket: 'PRIVATE',
              purpose: 'COMMUNITY_IMAGE',
              mime: { startsWith: 'image/' },
            },
          });
          if (f)
            item.cover = {
              id: f.id,
              url: await this.providers.storage.signGetUrl('PRIVATE', f.objectKey, 60),
              width: f.width,
              height: f.height,
              alt: label(f.alt),
              kind: 'IMAGE',
              durationSeconds: null,
              expiresAt: new Date(Date.now() + 60000).toISOString(),
            };
        } else if (r.type === 'SHOW') {
          const show = await tx.show.findFirst({
            where: { id: r.id, status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
          });
          if (!show) return null;
          const team = await publicTeam(show.teamId);
          if (
            !team ||
            !(await tx.season.count({
              where: { id: show.seasonId, status: 'PUBLISHED', deletedAt: null },
            }))
          )
            return null;
          item.title = label(show.title);
          item.excerpt = contentExcerpt(label(show.description));
          item.author = author(label(team.name), 'TEAM');
          const work = await tx.work.findFirst({
            where: { ...publishedWork(), showId: r.id, teamId: team.id, seasonId: show.seasonId },
            orderBy: { createdAt: 'desc' },
          });
          item.cover = await image(show.coverFileId ?? work?.coverFileId ?? null);
          if (work) {
            item.stats.views = work.viewCount;
            const video = work.video as { durationSec?: number; status?: string };
            if (item.cover && video.status === 'READY')
              item.cover = {
                ...item.cover,
                kind: 'VIDEO',
                durationSeconds: video.durationSec ?? null,
              };
          }
          item.webHref = prefix + '/shows/' + r.id;
        } else if (r.type === 'RESULT') {
          const result = await tx.eventResult.findFirst({ where: { id: r.id, published: true } });
          if (!result) return null;
          const publication = (await resultPublication(tx, [result.eventId]))(
            result.eventId,
            result.teamId,
          );
          if (publication === 'NONE') return null;
          const [team, event] = await Promise.all([
            publicTeam(result.teamId),
            tx.event.findFirst({
              where: {
                id: result.eventId,
                status: { in: ['PUBLISHED', 'ARCHIVED'] },
                deletedAt: null,
              },
            }),
          ]);
          if (!team || !event) return null;
          item.title = label(team.name) + ' · ' + label(event.name);
          item.excerpt = label(result.awardLabel) || String(result.totalScore);
          item.author = author(label(team.name), 'TEAM');
          item.cover = await image(publication === 'NAME' ? null : team.logoFileId);
          item.webHref = prefix + '/events/' + event.slug + '/results';
        } else if (r.type === 'OPPORTUNITY') {
          const o = await tx.opportunity.findFirst({
            where: { AND: [opportunityWhere, { id: r.id }] },
          });
          if (!o) return null;
          item.title = o.title;
          item.excerpt = contentExcerpt(o.description);
          if (o.posterType === 'TEAM') {
            const t = await publicTeam(o.posterId);
            if (!t) return null;
            item.author = author(label(t.name), 'TEAM');
            item.cover = await image(t.logoFileId);
          } else if (o.posterType === 'ORG') {
            if (!enabled('organizations')) return null;
            const org = await tx.organization.findFirst({
              where: { id: o.posterId, status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
            });
            if (!org) return null;
            item.author = author(label(org.name), 'ORG_MEMBER');
            item.cover = await image(org.logoFileId);
          }
          item.webHref = prefix + '/community/opportunities/' + r.id;
          item.learnHref = '/learn/opportunities?opportunityId=' + r.id;
        } else if (r.type === 'GEAR') {
          const gear = await tx.gearModel.findFirst({
            where: { ...publicGearWhere(), id: r.id },
            include: { category: true },
          });
          if (
            !gear ||
            (q.sectionCode && (gear.sectionCode ?? gear.category.sectionCode) !== q.sectionCode)
          )
            return null;
          item.title = label(gear.name);
          item.cover = await image((gear.imageFileIds as string[])[0] ?? null);
          item.webHref = prefix + '/gear/' + gear.slug;
        } else if (r.type === 'CARD') {
          const row = await tx.knowledgeCard.findFirst({
            where: {
              id: r.id,
              status: 'PUBLISHED',
              ...(q.sectionCode ? { OR: skillMatches } : {}),
            },
          });
          if (!row) return null;
          const source = await this.sources.cardSource(tx, row);
          if (!source) return null;
          item.title = row.title;
          item.excerpt = row.summary.trim() || source.excerpt;
          item.author = author(source.authorName);
          item.webHref = prefix + '/community/cards/' + row.slug;
        } else {
          const clinic = await tx.clinicSession.findFirst({
            where: {
              id: r.id,
              status: { not: 'DRAFT' },
              ...(!expert ? { audience: 'PUBLIC' } : {}),
            },
          });
          if (
            !clinic ||
            (q.sectionCode &&
              !(await this.clinics.matchesSection(
                tx,
                p,
                clinic.id,
                sectionSkills.map((s) => s.code),
              )))
          )
            return null;
          item.title = clinic.title;
          item.excerpt = clinicExcerpt(clinic, lang);
          item.webHref = prefix + '/community/clinics/' + r.id;
          item.learnHref = '/learn/clinics/' + r.id;
        }
        item.learnHref ||= item.webHref;
        return item;
      };
      const items: ContentFeedItemDto[] = [];
      let position = cursor,
        last: Candidate | undefined,
        more = false;
      let rankedCursor: string | null = null;
      if (q.tab === 'recommended') {
        const context = JSON.stringify([
          p?.id ?? 'anonymous',
          q.type ?? '',
          q.spaceCode ?? '',
          q.sectionCode ?? '',
          lang,
        ]);
        let snapshotId = '',
          offset = 0;
        let candidates: Candidate[];
        if (q.cursor) {
          try {
            const c = JSON.parse(Buffer.from(q.cursor, 'base64url').toString());
            if (!/^[A-Z0-9]{26}$/.test(c.snapshot) || !Number.isInteger(c.offset) || c.offset < 0)
              throw new Error();
            const saved = JSON.parse(
              (await this.redis.client.get('feed-rank:' + c.snapshot)) ?? 'null',
            );
            if (!saved || saved.context !== context || c.offset > saved.rows.length)
              throw new Error();
            snapshotId = c.snapshot;
            offset = c.offset;
            candidates = saved.rows.map((r: { id: string; type: FeedType; createdAt: string }) => ({
              ...r,
              createdAt: new Date(r.createdAt),
            }));
          } catch {
            throw new BizException('VALIDATION_FAILED', 400, {
              field: 'cursor',
              reason: 'FEED_CURSOR_EXPIRED_OR_CONTEXT_MISMATCH',
            });
          }
        } else {
          candidates = await rankFeed(tx, p, await candidateQueries(null), spaces);
          snapshotId = ulid();
          await this.redis.client.set(
            'feed-rank:' + snapshotId,
            JSON.stringify({ context, rows: candidates }),
            'EX',
            600,
          );
        }
        // At most 280 references per browse; expired/private rows are skipped with current rules.
        while (offset < candidates.length && items.length < q.pageSize) {
          const view = await card(candidates[offset++]);
          if (view) items.push(view);
        }
        more = offset < candidates.length;
        if (more)
          rankedCursor = Buffer.from(JSON.stringify({ snapshot: snapshotId, offset })).toString(
            'base64url',
          );
      } else {
        // Bound work when many cards have just become private; short pages still advance the cursor.
        for (let batch = 0; batch < 4 && items.length < q.pageSize; batch++) {
          const candidates = await candidateQueries(position);
          more = candidates.length > 0;
          if (!more) break;
          for (let i = 0; i < Math.min(candidates.length, q.pageSize); i++) {
            const row = candidates[i];
            const view = await card(row);
            last = row;
            if (view) items.push(view);
            more = i < candidates.length - 1;
            if (items.length === q.pageSize) break;
          }
          if (!more) break;
          position = readFeedCursor({ ...q, cursor: encodeCursor(last!, q) });
        }
      }
      const questions: CommunityPost[] = await tx.communityPost.findMany({
        where: { id: { in: items.filter((i) => i.type === 'QUESTION').map((i) => i.id) } },
      });
      const summaries = await questionSummaries(tx, this.access, p, questions, {
        visible: postWhere,
        count: 'published',
      });
      const authors = await communityAuthors(
        tx,
        questions.map((q) => q.authorUserId),
      );
      for (const item of items)
        if (item.type === 'QUESTION') {
          const post = questions.find((q) => q.id === item.id)!;
          const summary = summaries.get(item.id)!;
          item.author = authors.get(post.authorUserId) ?? null;
          if (item.author)
            item.author = {
              ...item.author,
              sectionCode: feedSection(
                post.structured,
                spaces.find((s) => s.id === post.spaceId)?.sectionCode ?? null,
              ),
            };
          item.topAnswer = summary.topAnswer;
          item.stats.answers = summary.answers;
        }
      return this.commercial.insert(tx, p, q, {
        items,
        hasMore: more,
        nextCursor:
          q.tab === 'recommended' ? rankedCursor : more && last ? encodeCursor(last, q) : null,
      });
    });
  }
}
