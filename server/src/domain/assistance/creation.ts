import { Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import type { Principal } from '../auth/sessions';
import { ArticleInputDto } from '../content/article.dto';
import { Articles } from '../content/articles';
import { ContentCatalog } from '../content/catalog';
import { CourseInputDto } from '../courses/course.dto';
import { Events } from '../events/events';
import { EventInputDto } from '../events/event.dto';
import type { Scene } from './catalog';
import type { NewDraftDto } from './dto';
import type { Tx } from './row';

export function checkCreation(scene: Scene, user: Principal, drafts: NewDraftDto[]) {
  if (scene !== 'article' && scene !== 'course' && scene !== 'event')
    throw new BizException('FORBIDDEN');
  if (
    !user.permissions.includes(scene + ':write') &&
    !(scene === 'article' && user.permissions.includes('article:content'))
  )
    throw new BizException('FORBIDDEN');
  for (const { title, startAt, endAt } of drafts) {
    const valid =
      scene === 'event'
        ? startAt && endAt && Date.parse(startAt) < Date.parse(endAt)
        : !startAt && !endAt;
    if (!valid || !title.trim() || title.length > 160) throw new BizException('VALIDATION_FAILED');
  }
}

export async function templateFor(tx: Tx, scene: Scene, id: string) {
  const where = { id, deletedAt: null };
  if (scene === 'article') {
    await tx.$queryRaw`SELECT id FROM articles WHERE id=${id} FOR SHARE`;
    const row = await tx.article.findFirst({ where, select: { categoryCode: true } });
    if (row) return { kind: scene, ...row } as const;
  }
  if (scene === 'course') {
    await tx.$queryRaw`SELECT id FROM courses WHERE id=${id} FOR SHARE`;
    const row = await tx.course.findFirst({ where, select: { track: true, level: true } });
    if (row) return { kind: scene, ...row } as const;
  }
  if (scene === 'event') {
    await tx.$queryRaw`SELECT id FROM events WHERE id=${id} FOR SHARE`;
    const row = await tx.event.findFirst({
      where,
      select: { seasonId: true, country: true, timezone: true, city: true },
    });
    if (row) return { kind: scene, ...row } as const;
  }
  throw new BizException('VERSION_CONFLICT');
}
type Template = Awaited<ReturnType<typeof templateFor>>;
async function input<T extends object>(type: new () => T, data: object) {
  const dto = plainToInstance(type, data);
  if ((await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).length)
    throw new BizException('VALIDATION_FAILED');
  return dto;
}

@Injectable()
export class DraftCreation {
  constructor(
    private readonly articles: Articles,
    private readonly events: Events,
    private readonly catalog: ContentCatalog,
  ) {}
  async save(
    t: Template,
    row: NewDraftDto,
    text: string,
    p: Principal,
    actor: AuditActor,
    guard: (tx: Tx) => Promise<void>,
  ) {
    const title = { 'zh-CN': row.title.trim() },
      summary = { 'zh-CN': text },
      slug = row.slug;
    const description = { 'zh-CN': '<p>' + text.replaceAll('&', '&amp;') + '</p>' };
    const seo = { title: {}, description: {} };
    const base = { slug, sort: 0, summary };
    switch (t.kind) {
      case 'article':
        return this.articles.save(
          await input(ArticleInputDto, {
            ...base,
            title,
            categoryCode: t.categoryCode,
            content: description,
            tags: [],
            pinned: false,
            seo,
          }),
          p,
          actor,
          undefined,
          guard,
        );
      case 'course':
        return this.catalog.save(
          'COURSE',
          await input(CourseInputDto, {
            ...base,
            title,
            description,
            level: t.level,
            track: t.track,
            access: 'LOGIN',
          }),
          p,
          actor,
          undefined,
          undefined,
          guard,
        );
      case 'event':
        return this.events.save(
          await input(EventInputDto, {
            ...base,
            name: title,
            description,
            seasonId: t.seasonId,
            country: t.country,
            timezone: t.timezone,
            city: t.city,
            startAt: new Date(row.startAt!).toISOString(),
            endAt: new Date(row.endAt!).toISOString(),
            registrationMode: 'CONTACT',
            feeUnit: 'PER_TEAM',
            allianceRole: 'LISTED',
            datePrecision: 'DAY',
            venue: { name: {}, address: {}, lat: null, lng: null },
            divisions: [],
            priceOverrides: {},
            allowInvitationLetter: false,
            notes: {},
            featured: false,
            seo,
          }),
          p,
          actor,
          undefined,
          guard,
        );
    }
  }
}
