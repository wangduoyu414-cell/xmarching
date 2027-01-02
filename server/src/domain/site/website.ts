import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Prisma } from '../../generated/prisma/client';
import { Env } from '../../config/env';
import { Db } from '../../infra/prisma';
import { Audit, type AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { Jobs } from '../../jobs/jobs';
import { Providers } from '../../infra/providers';
import type { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import {
  websiteCatalog,
  websiteLocales,
  validateWebsiteText,
  type WebsiteField,
} from './website-catalog';
import type { WebsiteFileReferenceDto, WebsiteValueDto, WebsiteWriteDto } from './website.dto';
import { lockConfiguration } from './configuration';
import { resolveText } from '../../common/i18n';
type Node = { year: string; title: string; text: string };
type Value = {
  text?: string;
  fileId?: string;
  alt?: string;
  reset?: true;
  nodes?: Node[];
  eventId?: string;
};
const publicEvent = {
  status: { in: ['PUBLISHED', 'ARCHIVED'] },
  deletedAt: null,
} satisfies Prisma.EventWhereInput;
const story = (slot: string) => slot === 'home.storyNodes' || slot === 'about.storyNodes';
function storyNodes(nodes?: Node[]): Node[] {
  if (!Array.isArray(nodes) || !nodes.length || nodes.length > 30)
    return invalid('nodes', '请保留 1 至 30 个故事节点');
  // Reserve space for the write envelope within the default 100 KiB JSON parser.
  if (Buffer.byteLength(JSON.stringify(nodes)) > 96 * 1024)
    return invalid('nodes', '故事节点合计不能超过 96 KiB，请缩短部分文案');
  const valid = (text: string, limit: number) =>
    typeof text === 'string' &&
    text.trim() &&
    text.length <= limit &&
    !/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(text);
  return nodes.map((node, i) => {
    if (
      typeof node?.year !== 'string' ||
      !/^(?:\d{4})?$/.test(node.year) ||
      !valid(node.title, 160) ||
      !valid(node.text, 1200)
    )
      return invalid('nodes.' + i, '请检查第 ' + (i + 1) + ' 个节点的年份、标题与正文');
    return { year: node.year, title: node.title, text: node.text };
  });
}
type Row = { slot: string; version: number; live: Prisma.JsonValue; draft: Prisma.JsonValue };
const allow = (p: Principal, field: WebsiteField) =>
  !field.restricted || p.permissions.includes('setting:write');
const conflict = () => new BizException('VERSION_CONFLICT', 409);
const invalid = (field: string, message: string): never => {
  throw new BizException('VALIDATION_FAILED', 400, [{ field, message }]);
};
@Injectable()
export class WebsiteContent {
  constructor(
    private readonly db: Db,
    private readonly providers: Providers,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
    private readonly files: Files,
    env: Env,
  ) {
    this.includeDesign = env.get('WEBSITE_DESIGN_ENABLED') === 'true';
  }
  private readonly includeDesign: boolean;
  private field(locale: string, slot: string, p: Principal) {
    const field = websiteCatalog(locale, this.includeDesign).get(slot);
    if (!field) throw new BizException('NOT_FOUND');
    if (!allow(p, field)) throw new BizException('FORBIDDEN');
    return field;
  }
  private async render(values: Prisma.JsonValue[]) {
    const ids = [
      ...new Set(
        values.map((val) => (val as Value | null)?.fileId).filter((id): id is string => !!id),
      ),
    ];
    const files = ids.length
      ? await this.db.client.file.findMany({
          where: {
            id: { in: ids },
            purpose: 'CONTENT_IMAGE',
            ownerType: 'ADMIN',
            bucket: 'PUBLIC',
            status: 'READY',
            mime: { startsWith: 'image/' },
          },
          select: { id: true, objectKey: true },
        })
      : [];
    const urls = new Map(
      files.map((row) => [row.id, this.providers.storage.publicUrl(row.objectKey)]),
    );
    return (value: Prisma.JsonValue): WebsiteValueDto | undefined => {
      if (!value) return;
      const v = value as Value;
      return v.fileId ? { fileId: v.fileId, alt: v.alt, url: urls.get(v.fileId) } : v;
    };
  }
  async partnerEvents(locale: string) {
    websiteCatalog(locale, this.includeDesign);
    const [events, locales] = await Promise.all([
      this.db.client.event.findMany({
        where: publicEvent,
        select: { id: true, name: true, slug: true },
        orderBy: [{ startAt: 'desc' }, { id: 'asc' }],
      }),
      this.db.client.locale.findMany(),
    ]);
    return events.map(({ id, name, slug }) => ({
      id,
      slug,
      name: resolveText(name, locale, locales).value || slug,
    }));
  }
  async live(locale: string) {
    const catalog = websiteCatalog(locale, this.includeDesign);
    const rows = await this.db.client.websiteEntry.findMany({
      where: { locale, live: { not: Prisma.DbNull } },
      select: { slot: true, live: true },
    });
    const render = await this.render(rows.map((x) => x.live));
    const partnerId = (rows.find((r) => r.slot === 'home.partnerEvent')?.live as Value | undefined)
      ?.eventId;
    const partner =
      partnerId &&
      (await this.db.client.event.findFirst({
        where: { ...publicEvent, id: partnerId },
        select: { slug: true },
      }));
    return rows.flatMap(({ slot, live }) => {
      const value = render(live);
      if (slot === 'home.partnerEvent')
        return partner ? [{ slot, value: { eventId: partnerId, eventSlug: partner.slug } }] : [];
      return catalog.has(slot) && value && (!value.fileId || value.url) ? [{ slot, value }] : [];
    });
  }
  async list(locale: string, p: Principal, only?: string) {
    const fields = only
      ? [this.field(locale, only, p)]
      : [...websiteCatalog(locale, this.includeDesign).values()].filter((field) => allow(p, field));
    const rows = await this.db.client.websiteEntry.findMany({ where: { locale, slot: only } });
    const bySlot = new Map<string, Row>(rows.map((r) => [r.slot, r]));
    const render = await this.render(rows.flatMap((r) => [r.live, r.draft]));
    return fields.map((field) => {
      const row = bySlot.get(field.slot);
      return {
        ...field,
        version: row?.version ?? 0,
        live: render(row?.live ?? null),
        draft: render(row?.draft ?? null),
      };
    });
  }
  async history(locale: string, slot: string, p: Principal) {
    this.field(locale, slot, p);
    const rows = await this.db.client.websiteRevision.findMany({
      where: { locale, slot },
      orderBy: { version: 'desc' },
    });
    const render = await this.render(rows.map((r) => r.snapshot));
    return rows.map((r) => ({
      id: r.id,
      version: r.version,
      publishedAt: r.publishedAt,
      value: render(r.snapshot)!,
    }));
  }
  async references(fileId: string, p: Principal) {
    if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(fileId)) return invalid('fileId', '请填写文件编号');
    const match = { path: '$.fileId', equals: fileId };
    const [entries, revisions] = await this.db.client.$transaction([
      this.db.client.websiteEntry.findMany({
        where: { OR: [{ live: match }, { draft: match }] },
        select: { locale: true, slot: true, live: true, draft: true },
        orderBy: [{ locale: 'asc' }, { slot: 'asc' }],
      }),
      this.db.client.websiteRevision.findMany({
        where: { snapshot: match },
        select: { locale: true, slot: true, version: true },
        orderBy: [{ locale: 'asc' }, { slot: 'asc' }, { version: 'desc' }],
      }),
    ]);
    const positions = new Map<string, WebsiteFileReferenceDto>();
    const position = (locale: string, slot: string) => {
      if (!websiteLocales.includes(locale)) return;
      const field = websiteCatalog(locale, this.includeDesign).get(slot);
      if (!field?.aspect || !allow(p, field)) return;
      const key = locale + '/' + slot;
      if (!positions.has(key))
        positions.set(key, {
          locale,
          slot,
          label: field.label,
          live: false,
          draft: false,
          historyVersions: [],
        });
      return positions.get(key);
    };
    for (const { locale, slot, live, draft } of entries) {
      const row = position(locale, slot);
      if (!row) continue;
      row.live = (live as Value | null)?.fileId === fileId;
      row.draft = (draft as Value | null)?.fileId === fileId;
    }
    for (const { locale, slot, version } of revisions)
      position(locale, slot)?.historyVersions.push(version);
    return [...positions.values()];
  }
  async write(
    locale: string,
    slot: string,
    input: WebsiteWriteDto,
    p: Principal,
    actor: AuditActor,
  ) {
    const field = this.field(locale, slot, p);
    const publishing = input.action === 'publish';
    if (
      !p.permissions.includes('setting:write') &&
      !p.permissions.includes(publishing ? 'website:publish' : 'setting:content')
    )
      throw new BizException('FORBIDDEN');
    const key = { locale, slot };
    await this.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        const language = await tx.locale.findUnique({
          where: { code: locale },
          select: { enabled: true },
        });
        if (!language?.enabled) throw new BizException('LOCALE_NOT_SUPPORTED');
        const old = await tx.websiteEntry.upsert({
          where: { locale_slot: key },
          update: {},
          create: key,
        });
        if (old.version !== input.version) throw conflict();
        let draft = old.draft as Value | null;
        let live = old.live as Value | null;
        switch (input.action) {
          case 'save':
            if (
              (input.nodes != null && !story(slot)) ||
              (input.eventId != null && slot !== 'home.partnerEvent')
            )
              return invalid('slot', '此位置不支持这种内容');
            if (story(slot) || slot === 'home.partnerEvent') {
              if (input.text != null || input.fileId != null || input.alt != null)
                return invalid('slot', '请只提交此位置的内容');
              draft = story(slot) ? { nodes: input.nodes } : { eventId: input.eventId };
            } else if (field.aspect) {
              if (!input.fileId || input.text != null)
                return invalid('fileId', '请上传此位置的图片');
              draft = { fileId: input.fileId, alt: input.alt?.trim() ?? '' };
            } else {
              if (!input.text || input.fileId != null || input.alt != null)
                return invalid('text', '请填写文案');
              draft = { text: input.text };
            }
            break;
          case 'discard':
            if (!draft) throw conflict();
            draft = null;
            break;
          case 'reset':
            draft = { reset: true };
            break;
          case 'restore': {
            if (!input.revisionId) return invalid('revisionId', '请选择历史版本');
            const rev = await tx.websiteRevision.findFirst({
              where: { ...key, id: input.revisionId },
            });
            if (!rev) throw new BizException('NOT_FOUND');
            draft = rev.snapshot as Value;
            break;
          }
          case 'publish':
            break;
          default:
            throw new BizException('FORBIDDEN');
        }
        if (draft && !draft.reset && !field.aspect) {
          if (story(slot)) draft = { nodes: storyNodes(draft.nodes) };
          else if (slot === 'home.partnerEvent') {
            const { eventId } = draft;
            if (!eventId || !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(eventId))
              return invalid('eventId', '请选择公开赛事');
            const event = await tx.event.findFirst({
              where: { ...publicEvent, id: eventId },
              select: { id: true },
            });
            if (!event) return invalid('eventId', '赛事已不可用，请重新选择公开赛事');
            draft = { eventId };
          } else validateWebsiteText(field, draft.text ?? '');
        }
        if (draft && !draft.reset && field.aspect) {
          const { fileId } = draft;
          if (!fileId) return invalid('fileId', '请上传此位置的图片');
          // Another editor's image can stay in this position. History alone grants no rights.
          const retained = [old.live, old.draft]
            .map((v) => (v as Value | null)?.fileId)
            .filter((id): id is string => !!id);
          await tx.$queryRaw`SELECT id FROM files WHERE id=${fileId} FOR SHARE`;
          const file = await this.files.reference(tx, p, fileId, ['CONTENT_IMAGE'], retained);
          if (file.bucket !== 'PUBLIC' || !file.mime.startsWith('image/'))
            throw new BizException('FILE_NOT_READY');
          if (
            !p.permissions.includes('file:write') &&
            file.ownerId !== p.id &&
            !retained.includes(fileId)
          )
            throw new BizException('FORBIDDEN');
        }
        if (publishing) {
          if (!draft) throw conflict();
          live = draft.reset ? null : draft;
          await tx.websiteRevision.create({
            data: {
              ...key,
              id: ulid(),
              version: old.version + 1,
              publishedBy: actor.adminId,
              snapshot: draft,
            },
          });
          draft = null;
        }
        const result = await tx.websiteEntry.updateMany({
          where: { ...key, version: input.version },
          data: {
            draft: draft ?? Prisma.DbNull,
            live: live ?? Prisma.DbNull,
            version: { increment: 1 },
            updatedBy: actor.adminId,
          },
        });
        if (!result.count) throw conflict();
        await this.audit.write(
          {
            ...actor,
            resourceType: 'website_entries',
            resourceId: locale,
            action: 'website.' + input.action,
            before: { version: old.version, draft: old.draft, live: old.live },
            after: { slot, version: old.version + 1, draft, live },
          },
          tx,
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
    if (publishing) await this.jobs.revalidate(['website:' + locale], { immediate: true });
    return (await this.list(locale, p, slot))[0];
  }
}
