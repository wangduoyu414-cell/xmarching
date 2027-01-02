import { validateDraftFiles } from './display-files';
import { assertDisplayPatch, displayImages } from './catalog-editor';
import { validateServiceLink } from './customer-service-links';
import { courseLearning, lessonReady, readyLessonIds } from '../courses/curriculum-access';
import { teachingFields, type TeachingInput } from '../courses/lesson-workshop';
import { lessonSeconds } from '../courses/lesson-interactions';
import { Env } from '../../config/env';
import { Course, Lesson } from '../../generated/prisma/client';
import { canonical } from '../../common/redis-tools';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { FilePurpose, Prisma } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { LText, validateLText } from '../../common/i18n';
import { pageResult, parseSort } from '../../common/pagination';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { ContentPresentation } from './presentation';
import { RichText } from './rich-text';
import { manualTranslationMeta } from './translation-meta';
import { TRANSLATABLE, ContentRow, TranslationStore } from './translation-store';
import { Translations } from './translations';
import { CatalogQueryDto } from './catalog.dto';
export type CatalogType =
  | 'BANNER'
  | 'PARTNER'
  | 'ABOUT_STAT'
  | 'BASE'
  | 'LEADER'
  | 'EXPERT'
  | 'CUSTOMER_SERVICE'
  | 'PRODUCT_CATEGORY'
  | 'TEAM'
  | 'WORK'
  | 'VOTE_CAMPAIGN'
  | 'COURSE'
  | 'LESSON';
interface Definition {
  fields: readonly string[];
  nullable: readonly string[];
  files: Record<string, FilePurpose>;
  sort: string[];
  state?: true;
  dates?: string[];
  json?: string[];
}
const definitions: Record<CatalogType, Definition> = {
  COURSE: {
    fields: [
      'slug',
      'track',
      'level',
      'title',
      'summary',
      'description',
      'coverFileId',
      'teacherId',
      'access',
      'sort',
    ],
    nullable: ['summary', 'description', 'coverFileId', 'teacherId'],
    files: { coverFileId: 'CONTENT_IMAGE' },
    state: true,
    sort: ['sort', 'createdAt', 'publishedAt'],
  },
  LESSON: {
    fields: ['courseId', 'title', 'summary', 'coverFileId', 'freePreview', 'sort'],
    nullable: ['summary', 'coverFileId'],
    files: { coverFileId: 'CONTENT_IMAGE' },
    sort: ['sort', 'createdAt'],
  },
  VOTE_CAMPAIGN: {
    fields: [
      'title',
      'description',
      'seasonId',
      'coverFileId',
      'startAt',
      'endAt',
      'rules',
      'sort',
    ],
    nullable: ['description', 'seasonId', 'coverFileId'],
    files: { coverFileId: 'CONTENT_IMAGE' },
    json: ['rules'],
    dates: ['startAt', 'endAt'],
    state: true,
    sort: ['startAt', 'sort'],
  },
  TEAM: {
    fields: [
      'slug',
      'name',
      'logoFileId',
      'country',
      'city',
      'type',
      'foundedYear',
      'intro',
      'website',
      'socials',
      'sort',
    ],
    nullable: ['logoFileId', 'foundedYear', 'intro', 'website'],
    files: { logoFileId: 'CONTENT_IMAGE' },
    json: ['socials'],
    state: true,
    sort: ['sort', 'createdAt'],
  },
  WORK: {
    fields: [
      'title',
      'teamId',
      'eventId',
      'seasonId',
      'description',
      'coverFileId',
      'featured',
      'sort',
    ],
    nullable: ['teamId', 'eventId', 'description', 'coverFileId'],
    files: { coverFileId: 'CONTENT_IMAGE' },
    state: true,
    sort: ['publishedAt', 'likeCount', 'viewCount', 'sort'],
  },
  PRODUCT_CATEGORY: {
    fields: ['slug', 'name', 'enabled', 'sort'],
    nullable: [],
    files: {},
    sort: ['sort'],
  },
  BANNER: {
    fields: [
      'position',
      'title',
      'subtitle',
      'imagePc',
      'imageMobile',
      'linkType',
      'linkTarget',
      'openInNewTab',
      'startAt',
      'endAt',
      'enabled',
      'sort',
    ],
    nullable: ['subtitle', 'linkTarget', 'startAt', 'endAt'],
    files: {},
    dates: ['startAt', 'endAt'],
    json: ['imagePc', 'imageMobile'],
    sort: ['sort', 'createdAt'],
  },
  PARTNER: {
    fields: ['name', 'logoFileId', 'url', 'enabled', 'sort'],
    nullable: ['url'],
    files: { logoFileId: 'CONTENT_IMAGE' },
    sort: ['sort'],
  },
  ABOUT_STAT: {
    fields: ['label', 'value', 'enabled', 'sort'],
    nullable: [],
    files: {},
    sort: ['sort'],
  },
  BASE: {
    fields: [
      'slug',
      'name',
      'region',
      'coverFileId',
      'gallery',
      'summary',
      'content',
      'address',
      'lat',
      'lng',
      'sort',
    ],
    nullable: ['lat', 'lng'],
    files: { coverFileId: 'CONTENT_IMAGE' },
    json: ['gallery'],
    state: true,
    sort: ['sort'],
  },
  LEADER: {
    fields: [
      'name',
      'avatarFileId',
      'country',
      'position',
      'positionLabel',
      'region',
      'regionCode',
      'bio',
      'enabled',
      'sort',
    ],
    nullable: ['avatarFileId', 'positionLabel', 'region', 'regionCode', 'bio'],
    files: { avatarFileId: 'CONTENT_IMAGE' },
    sort: ['sort'],
  },
  EXPERT: {
    fields: [
      'name',
      'photoFileId',
      'country',
      'city',
      'lat',
      'lng',
      'specialties',
      'title',
      'bio',
      'featured',
      'sort',
    ],
    nullable: ['lat', 'lng', 'bio'],
    files: { photoFileId: 'CONTENT_IMAGE' },
    json: ['specialties'],
    state: true,
    sort: ['sort', 'createdAt'],
  },
  CUSTOMER_SERVICE: {
    fields: [
      'name',
      'serviceUrl',
      'sceneParamTemplate',
      'avatarFileId',
      'phone',
      'wechatId',
      'wechatQrFileId',
      'email',
      'languages',
      'scenes',
      'workingHours',
      'autoReply',
      'enabled',
      'sort',
    ],
    nullable: [
      'serviceUrl',
      'sceneParamTemplate',
      'avatarFileId',
      'phone',
      'wechatId',
      'wechatQrFileId',
      'email',
    ],
    files: { avatarFileId: 'CONTENT_IMAGE', wechatQrFileId: 'QR_CODE' },
    json: ['languages', 'scenes'],
    sort: ['sort'],
  },
};
export type CatalogRow = ContentRow & {
  id: string;
  version: number;
  createdBy: string | null;
  updatedBy: string | null;
  deletedAt: Date | null;
};
interface CatalogDelegate {
  findUnique(args: object): Promise<CatalogRow | null>;
  findMany(args: object): Promise<CatalogRow[]>;
  count(args: object): Promise<number>;
  create(args: object): Promise<CatalogRow>;
  update(args: object): Promise<CatalogRow>;
}
export type CatalogQuery = CatalogQueryDto & {
  enabled?: boolean;
  status?: string;
  featured?: boolean;
  country?: string;
  specialty?: string;
  scene?: string;
  position?: string;
  active?: boolean;
  seasonId?: string;
  eventId?: string;
  teamId?: string;
  videoStatus?: string;
  courseId?: string;
  track?: string;
  level?: string;
  teacherId?: string;
};
@Injectable()
export class ContentCatalog {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly files: Files,
    private readonly presentation: ContentPresentation,
    private readonly rich: RichText,
    private readonly changes: TranslationStore,
    private readonly translations: Translations,
    private readonly env: Env,
  ) {}
  private model(type: CatalogType, tx: Prisma.TransactionClient = this.db.client) {
    return (tx as unknown as Record<string, CatalogDelegate>)[TRANSLATABLE[type].model];
  }
  async row(
    type: CatalogType,
    id: string,
    tx: Prisma.TransactionClient = this.db.client,
    lock = false,
  ) {
    if (lock)
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM ${Prisma.raw('`' + TRANSLATABLE[type].table + '`')} WHERE id=${id} FOR UPDATE`,
      );
    const row = await this.model(type, tx).findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  async view(type: CatalogType, row: CatalogRow, ready?: ReadonlySet<string>) {
    const result: Record<string, unknown> = {
      ...row,
      ...(await this.presentation.metadata(
        row,
        TRANSLATABLE[type].required.map((field) => row[field]),
      )),
    };
    // Foundation links are internal until the school's team-management contract
    // exposes them. Keep the existing administration response shape unchanged.
    if (type === 'COURSE') {
      result.learning = await courseLearning(this.db.client, row as unknown as Course);
      for (const key of ['learnAccess', 'learningSystem', 'priceRef', 'skillNodeIds', 'avatarId'])
        delete result[key];
    }
    if (type === 'WORK') delete result.showId;
    // liveSessionId is a server-managed replay link (set when a LIVE_REPLAY lesson is
    // created), not part of AdminLessonDto or LessonInputDto; keep it internal like the
    // COURSE fields above so the admin response matches the declared contract.
    if (type === 'LESSON') {
      delete result.liveSessionId;
      const lesson = row as unknown as Lesson;
      result.ready =
        ready?.has(lesson.id) ??
        (await lessonReady(this.db.client, lesson, this.env.get('VOD_PROVIDER')));
      result.durationSec = lessonSeconds(lesson);
    }
    if (type === 'TEAM') {
      delete result.mergedIntoId;
      delete result.schoolId;
      delete result.regionCode;
    }
    for (const field of Object.keys(definitions[type].files))
      result[field] = await this.presentation.fileRef(
        typeof row[field] === 'string' ? (row[field] as string) : null,
      );
    for (const key of ['lat', 'lng'])
      if (key in row) result[key] = row[key] === null ? null : Number(row[key]);
    if (type === 'BASE')
      result.gallery = await Promise.all(
        (row.gallery as string[]).map((id) => this.presentation.fileRef(id)),
      );
    if (type === 'BANNER')
      for (const field of ['imagePc', 'imageMobile'])
        result[field] = Object.fromEntries(
          await Promise.all(
            Object.entries(row[field] as Record<string, string>).map(async ([locale, id]) => [
              locale,
              await this.presentation.fileRef(id),
            ]),
          ),
        );
    if (type === 'WORK' || type === 'LESSON') {
      const video = row.video as Record<string, unknown>;
      result.video = video?.videoId
        ? Object.fromEntries(Object.entries(video).filter(([key]) => key !== 'pendingDeleteIds'))
        : null;
    }
    return result;
  }
  async detail(type: CatalogType, id: string) {
    return this.view(type, await this.row(type, id));
  }
  async list(type: CatalogType, q: CatalogQuery) {
    const locale = await this.db.client.locale.findFirstOrThrow({ where: { isDefault: true } });
    const where: Record<string, unknown> = { deletedAt: q.deleted ? { not: null } : null },
      now = new Date();
    for (const field of [
      'enabled',
      'status',
      'position',
      'featured',
      'country',
      'seasonId',
      'eventId',
      'teamId',
      'courseId',
      'track',
      'level',
      'teacherId',
    ] as const)
      if (q[field] !== undefined) where[field] = q[field];
    if (q.videoStatus) where.video = { path: '$.status', equals: q.videoStatus };
    if (q.specialty) where.specialties = { array_contains: [q.specialty] };
    if (q.scene) where.scenes = { array_contains: [q.scene] };
    const clauses: object[] = [];
    if (q.q) {
      const field = TRANSLATABLE[type].fields[0];
      clauses.push({
        OR: [
          { [field]: { path: `$."${locale.code}"`, string_contains: q.q } },
          { [field]: { path: '$.en', string_contains: q.q } },
        ],
      });
    }
    if (type === 'BANNER' && q.active !== undefined)
      clauses.push(
        q.active
          ? {
              AND: [
                { OR: [{ startAt: null }, { startAt: { lte: now } }] },
                { OR: [{ endAt: null }, { endAt: { gt: now } }] },
              ],
            }
          : { OR: [{ startAt: { gt: now } }, { endAt: { lte: now } }] },
      );
    if (clauses.length) where.AND = clauses;
    const [rows, total] = await Promise.all([
      this.model(type).findMany({
        where,
        orderBy: [
          ...parseSort(q.sort, definitions[type].sort, 'sort'),
          ...(type === 'LESSON' ? [{ id: 'asc' }] : []),
        ],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.model(type).count({ where }),
    ]);
    const ready =
      type === 'LESSON'
        ? await readyLessonIds(
            this.db.client,
            rows as unknown as Lesson[],
            this.env.get('VOD_PROVIDER'),
          )
        : undefined;
    return pageResult(await Promise.all(rows.map((row) => this.view(type, row, ready))), total, q);
  }
  private async references(
    type: CatalogType,
    row: Record<string, unknown>,
    p: Principal,
    tx: Prisma.TransactionClient,
    retained: readonly string[] = [],
  ) {
    const locales = await tx.locale.findMany(),
      defaultLocale = locales.find((l) => l.isDefault)!.code;
    const image = async (id: string, purpose: FilePurpose) => {
      const file = await this.files.reference(tx, p, id, [purpose], retained);
      if (file.bucket !== 'PUBLIC' || !file.mime.startsWith('image/'))
        throw new BizException('FILE_NOT_READY');
    };
    for (const [field, purpose] of Object.entries(definitions[type].files))
      if (row[field]) await image(String(row[field]), purpose);
    if (type === 'BASE') for (const id of row.gallery as string[]) await image(id, 'CONTENT_IMAGE');
    if (
      'country' in row &&
      !(await tx.country.findUnique({ where: { code: String(row.country) } }))
    )
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'country', message: 'Unknown country' },
      ]);
    if (type === 'EXPERT')
      for (const code of [...(row.specialties as string[])].sort()) {
        await tx.$queryRaw`SELECT code FROM expert_specialties WHERE code=${code} FOR UPDATE`;
        const specialty = await tx.expertSpecialty.findUnique({ where: { code } });
        if (!specialty)
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'specialties', message: 'Unknown specialty' },
          ]);
        row.specialties = (row.specialties as string[]).map((value) =>
          value === code ? specialty.code : value,
        );
      }
    if (type === 'CUSTOMER_SERVICE')
      validateServiceLink(row.serviceUrl as string | null, row.sceneParamTemplate as string | null);
    if (
      type === 'CUSTOMER_SERVICE' &&
      (row.languages as string[]).some((code) => !locales.some((l) => l.code === code))
    )
      throw new BizException('LOCALE_NOT_SUPPORTED');
    if ('lat' in row && (row.lat == null) !== (row.lng == null))
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'lat', message: 'Coordinates must be supplied together' },
      ]);
    if (type === 'VOTE_CAMPAIGN') {
      if (
        !(row.startAt instanceof Date) ||
        !(row.endAt instanceof Date) ||
        row.startAt >= row.endAt
      )
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'endAt', message: 'End must be after start' },
        ]);
      const rules = row.rules as {
        maxVotesPerItemPerUserPerDay: number;
        votesPerUserPerDay: number;
      };
      if (rules.maxVotesPerItemPerUserPerDay > rules.votesPerUserPerDay)
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'rules', message: 'Per-item limit must not exceed daily limit' },
        ]);
      if (row.seasonId) {
        const season = await tx.season.findFirst({
          where: { id: String(row.seasonId), deletedAt: null },
        });
        if (!season) throw new BizException('VALIDATION_FAILED');
        row.seasonId = season.id;
        if (row.id) {
          const items = await tx.voteItem.findMany({ where: { campaignId: String(row.id) } });
          const mismatch = await tx.work.count({
            where: {
              id: { in: items.flatMap((item) => (item.workId ? [item.workId] : [])) },
              seasonId: { not: season.id },
            },
          });
          if (mismatch)
            throw new BizException('VALIDATION_FAILED', 400, [
              { field: 'seasonId', message: 'Existing candidate works belong to another season' },
            ]);
        }
      }
    }
    if (type === 'COURSE') {
      const track = await tx.expertSpecialty.findUnique({ where: { code: String(row.track) } });
      if (!track?.track)
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'track', message: 'Choose a discipline marked as a course track' },
        ]);
      if (row.teacherId) {
        const teacher = await tx.expert.findFirst({
          where: { id: String(row.teacherId), deletedAt: null },
        });
        if (!teacher)
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'teacherId', message: 'Teacher must be an existing Hall of Fame profile' },
          ]);
      }
    }
    if (type === 'LESSON') {
      const course = await tx.course.findFirst({
        where: { id: String(row.courseId), deletedAt: null },
      });
      if (!course)
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'courseId', message: 'Existing course required' },
        ]);
      if (
        ((row.kind && row.kind !== 'VIDEO') || row.timelineId || row.stageId) &&
        !course!.learnAccess
      )
        throw new BizException('INVALID_STATE_TRANSITION', 422, {
          reason: 'CONFIGURE_COURSE_FIRST',
        });
      if (
        row.stageId &&
        !(await tx.courseStage.count({
          where: { id: String(row.stageId), courseId: String(row.courseId) },
        }))
      )
        throw new BizException('VALIDATION_FAILED', 400, { field: 'stageId' });
    }
    if (type === 'WORK') {
      const season = await tx.season.findFirst({
        where: { id: String(row.seasonId), deletedAt: null },
      });
      const team = row.teamId
        ? await tx.team.findFirst({ where: { id: String(row.teamId), deletedAt: null } })
        : null;
      const event = row.eventId
        ? await tx.event.findFirst({ where: { id: String(row.eventId), deletedAt: null } })
        : null;
      if (
        !season ||
        (row.teamId && !team) ||
        (row.eventId && (!event || event.seasonId !== season.id))
      )
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'seasonId', message: 'Existing season, team and matching event required' },
        ]);
      row.seasonId = season.id;
      row.teamId = team?.id ?? null;
      row.eventId = event?.id ?? null;
    }
    if (type === 'BANNER') {
      for (const field of ['imagePc', 'imageMobile']) {
        validateLText(row[field], locales, true, field);
        const map = row[field] as Record<string, string>;
        if (!map[defaultLocale]) throw new BizException('VALIDATION_FAILED');
        for (const [locale, id] of Object.entries(map)) {
          if (!id)
            throw new BizException('VALIDATION_FAILED', 400, [
              {
                field: field + '.' + locale,
                message: 'File ID must not be empty; omit the locale to use the default image',
              },
            ]);
          await image(id, 'BANNER_IMAGE');
        }
      }
      if (row.startAt && row.endAt && row.startAt >= row.endAt)
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'endAt', message: 'End must be after start' },
        ]);
      if (row.linkType === 'NONE') row.linkTarget = null;
      else {
        if (!row.linkTarget)
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'linkTarget', message: 'Link target required' },
          ]);
        const target = String(row.linkTarget);
        if (row.linkType === 'URL') {
          try {
            const u = new URL(target);
            if (!['http:', 'https:'].includes(u.protocol) || target.trim() !== target)
              throw new Error();
          } catch {
            throw new BizException('VALIDATION_FAILED', 400, [
              { field: 'linkTarget', message: 'HTTP(S) URL required' },
            ]);
          }
        } else {
          const exists =
            row.linkType === 'PAGE'
              ? await tx.page.findUnique({ where: { key: target } })
              : row.linkType === 'EVENT'
                ? await tx.event.findFirst({ where: { id: target, deletedAt: null } })
                : row.linkType === 'ARTICLE'
                  ? await tx.article.findFirst({ where: { id: target, deletedAt: null } })
                  : row.linkType === 'PRODUCT'
                    ? await tx.product.findFirst({ where: { id: target, deletedAt: null } })
                    : await tx.work.findFirst({ where: { id: target, deletedAt: null } });
          if (!exists)
            throw new BizException('VALIDATION_FAILED', 400, [
              { field: 'linkTarget', message: 'Target not found' },
            ]);
        }
      }
    }
  }
  async save(
    type: CatalogType,
    input: object,
    p: Principal,
    actor: AuditActor,
    id?: string,
    teaching?: TeachingInput,
    beforeCreate?: (tx: Prisma.TransactionClient) => Promise<void>,
  ) {
    if (
      teaching &&
      (type !== 'LESSON' ||
        !p.permissions.includes('ecosystem_learning:write') ||
        !p.permissions.includes('course:write'))
    )
      throw new BizException('FORBIDDEN');
    const def = definitions[type],
      text = TRANSLATABLE[type],
      patch = Object.fromEntries(
        Object.entries(input).filter(
          ([key, value]) => def.fields.includes(key) && value !== undefined,
        ),
      );
    const locales = await this.db.client.locale.findMany();
    for (const [field, value] of Object.entries(patch))
      if (value === null && !def.nullable.includes(field))
        throw new BizException('VALIDATION_FAILED');
    for (const field of text.fields)
      if (patch[field] !== undefined && patch[field] !== null)
        validateLText(patch[field], locales, false, field);
    const previous: { row: CatalogRow | null } = { row: null };
    let saved: CatalogRow;
    try {
      saved = await this.db.client.$transaction(
        async (tx) => {
          if (!id) await beforeCreate?.(tx);
          const old = id ? await this.row(type, id, tx, true) : null;
          previous.row = old;
          const restricted = assertDisplayPatch(type, input, p, old);
          if (old?.deletedAt) throw new BizException('INVALID_STATE_TRANSITION');
          if (old && old.version !== (input as { version?: number }).version)
            throw new BizException('VERSION_CONFLICT', 409, { version: old.version });
          if (type === 'LESSON' && old && patch.courseId && patch.courseId !== old.courseId) {
            const courseIds = [String(old.courseId), String(patch.courseId)].sort();
            await tx.$queryRaw(
              Prisma.sql`SELECT id FROM courses WHERE id IN (${Prisma.join(courseIds)}) ORDER BY id FOR UPDATE`,
            );
            if (
              await tx.course.count({
                where: { id: { in: courseIds }, learnAccess: { not: null } },
              })
            )
              throw new BizException('INVALID_STATE_TRANSITION', 422, {
                reason: 'LEARNING_LESSON_COURSE_FIXED',
              });
          }
          const settings = teaching
            ? await teachingFields(
                tx,
                String(patch.courseId ?? old?.courseId),
                old as unknown as Lesson | null,
                teaching,
              )
            : undefined;
          const next: Record<string, unknown> = { ...old, ...patch, ...settings };
          for (const field of def.nullable) if (next[field] === undefined) next[field] = null;
          for (const field of text.fields) {
            next[field] =
              patch[field] === null ||
              (patch[field] === undefined && def.nullable.includes(field) && old?.[field] == null)
                ? null
                : { ...((old?.[field] ?? {}) as LText), ...((patch[field] ?? {}) as LText) };
            if (
              next[field] &&
              this.changes.definition(type).rich?.includes(field) &&
              (!restricted || patch[field] !== undefined)
            ) {
              const content = this.rich.localized(next[field] as LText);
              if (restricted && old) {
                const prior = (old[field] ?? {}) as LText;
                const keep = new Set(this.rich.imageKeys(prior));
                if (
                  !p.permissions.some((grant) => ['file:write', 'file:content'].includes(grant)) &&
                  this.rich.imageKeys(content).some((key) => !keep.has(key))
                )
                  throw new BizException('FORBIDDEN');
                await validateDraftFiles(
                  tx,
                  p,
                  { content },
                  [{ content: prior }],
                  this.files,
                  this.rich,
                );
              }
              next[field] = content;
            }
          }
          for (const field of text.required) validateLText(next[field], locales, true, field);
          for (const field of def.dates ?? [])
            if (typeof next[field] === 'string') next[field] = new Date(next[field] as string);
          if (
            type === 'VOTE_CAMPAIGN' &&
            old &&
            old.status !== 'DRAFT' &&
            (old.startAt as Date) <= new Date()
          ) {
            if (
              canonical(next.rules) !== canonical(old.rules) ||
              +(next.startAt as Date) !== +(old.startAt as Date) ||
              +(next.endAt as Date) < +(old.endAt as Date) ||
              next.seasonId !== old.seasonId
            )
              throw new BizException('INVALID_STATE_TRANSITION', 422, {
                reason: 'STARTED_CAMPAIGN_RULES_FROZEN',
              });
          }
          if (
            type === 'WORK' &&
            old?.showId &&
            (next.teamId !== old.teamId || next.seasonId !== old.seasonId)
          )
            throw new BizException('INVALID_STATE_TRANSITION');
          await this.references(type, next, p, tx, displayImages(type, old));
          const data = Object.fromEntries(
            def.fields
              .filter((field) => next[field] !== undefined)
              .map((field) => [
                field,
                (text.fields as readonly string[]).includes(field) || def.json?.includes(field)
                  ? next[field] === null
                    ? Prisma.DbNull
                    : next[field]
                  : next[field],
              ]),
          );
          if (settings) Object.assign(data, settings);
          data.translationMeta = manualTranslationMeta(
            old ?? {},
            next,
            [...text.fields],
            old?.translationMeta,
            locales,
          );
          data.updatedBy = actor.adminId;
          const row = old
            ? await this.model(type, tx).update({
                where: { id },
                data: { ...data, version: { increment: 1 } },
              })
            : await this.model(type, tx).create({
                data: {
                  ...data,
                  id: ulid(),
                  createdBy: actor.adminId,
                  ...(def.state ? { status: 'DRAFT' } : {}),
                  ...(type === 'WORK' ? { video: {}, featured: next.featured ?? false } : {}),
                  ...(type === 'LESSON' ? { video: {} } : {}),
                },
              });
          await this.audit.write(
            {
              ...actor,
              action: type.toLowerCase() + (old ? '.update' : '.create'),
              resourceType: text.table,
              resourceId: row.id,
              before: old ?? undefined,
              after: row,
            },
            tx,
          );
          if (!def.state && row.enabled === true && old?.enabled !== true)
            await this.translations.prepareAuto(tx, type, row.id, actor);
          return row;
        },
        { isolationLevel: 'ReadCommitted' },
      );
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new BizException('SLUG_TAKEN');
      throw error;
    }
    await this.changes.changed(type, saved);
    if (previous.row && previous.row.slug !== saved.slug)
      await this.changes.changed(type, previous.row);
    await this.translations.wake();
    return this.view(type, saved);
  }
  async action(
    type: CatalogType,
    id: string,
    action: 'publish' | 'offline' | 'delete' | 'restore' | 'cancel',
    p: Principal,
    actor: AuditActor,
  ) {
    const row = await this.db.client.$transaction(
      async (tx) => {
        const old = await this.row(type, id, tx, true);
        if (old.mergedIntoId) throw new BizException('INVALID_STATE_TRANSITION');
        if (action === 'restore' ? !old.deletedAt : !!old.deletedAt)
          throw new BizException('INVALID_STATE_TRANSITION');
        if (
          type === 'PRODUCT_CATEGORY' &&
          action === 'delete' &&
          (await tx.product.count({ where: { categoryId: old.id } }))
        )
          throw new BizException('INVALID_STATE_TRANSITION');
        if (
          action === 'publish' &&
          type === 'WORK' &&
          (old.video as { status?: string })?.status !== 'READY'
        )
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'video', message: 'Video must be READY before publishing' },
          ]);
        if (type === 'COURSE' && action === 'publish') {
          const lessons = await tx.lesson.findMany({
            where: { courseId: old.id, deletedAt: null },
          });
          const ready = await readyLessonIds(tx, lessons, this.env.get('VOD_PROVIDER'));
          if (!ready.size)
            throw new BizException('VALIDATION_FAILED', 400, [
              {
                field: 'lessons',
                message: 'Add a playable video or publish an interactive lesson',
              },
            ]);
        }
        if (type === 'VOTE_CAMPAIGN' && action === 'publish') {
          if (old.status === 'CANCELLED') throw new BizException('INVALID_STATE_TRANSITION');
          const items = await tx.voteItem.findMany({ where: { campaignId: old.id } });
          const workIds = items.flatMap((i) => (i.workId ? [i.workId] : [])),
            teamIds = items.flatMap((i) => (i.teamId ? [i.teamId] : []));
          const valid =
            (await tx.work.count({
              where: {
                id: { in: workIds },
                status: 'PUBLISHED',
                deletedAt: null,
                publishedAt: { lte: new Date() },
              },
            })) +
            (await tx.team.count({
              where: { id: { in: teamIds }, status: 'PUBLISHED', deletedAt: null },
            }));
          if (!items.length || valid !== items.length)
            throw new BizException('VALIDATION_FAILED', 400, [
              { field: 'items', message: 'Published works or teams are required' },
            ]);
        }
        if (action === 'publish') {
          const locales = await tx.locale.findMany();
          for (const field of TRANSLATABLE[type].required)
            validateLText(old[field], locales, true, field);
          await this.references(type, old, p, tx);
        }
        const data =
          action === 'delete'
            ? { deletedAt: new Date() }
            : action === 'restore'
              ? { deletedAt: null }
              : action === 'cancel'
                ? { status: 'CANCELLED' }
                : {
                    status:
                      action === 'publish'
                        ? 'PUBLISHED'
                        : type === 'WORK' || type === 'COURSE'
                          ? 'OFFLINE'
                          : 'DRAFT',
                    ...((type === 'WORK' || type === 'COURSE') && action === 'publish'
                      ? { publishedAt: old.publishedAt ?? new Date() }
                      : {}),
                  };
        const saved = await this.model(type, tx).update({
          where: { id },
          data: { ...data, updatedBy: actor.adminId, version: { increment: 1 } },
        });
        await this.audit.write(
          {
            ...actor,
            action: type.toLowerCase() + '.' + action,
            resourceType: TRANSLATABLE[type].table,
            resourceId: id,
            before: old,
            after: saved,
          },
          tx,
        );
        if (action === 'publish') await this.translations.prepareAuto(tx, type, id, actor);
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changes.changed(type, row);
    await this.translations.wake();
    return this.view(type, row);
  }
  async sort(
    type: CatalogType,
    items: { id: string; sort: number; version?: number }[],
    actor: AuditActor,
  ) {
    const rows = await this.db.client.$transaction(
      async (tx) => {
        const rows: CatalogRow[] = [];
        for (const item of [...items].sort((a, b) => a.id.localeCompare(b.id))) {
          const old = await this.row(type, item.id, tx, true);
          if (item.version != null && item.version !== old.version)
            throw new BizException('VERSION_CONFLICT');
          if (old.deletedAt) throw new BizException('NOT_FOUND');
          rows.push(
            await this.model(type, tx).update({
              where: { id: item.id },
              data: { sort: item.sort, updatedBy: actor.adminId, version: { increment: 1 } },
            }),
          );
        }
        await this.audit.write(
          {
            ...actor,
            action: type.toLowerCase() + '.sort',
            resourceType: TRANSLATABLE[type].table,
            after: { items },
          },
          tx,
        );
        return rows;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    for (const row of rows) await this.changes.changed(type, row);
  }
}
