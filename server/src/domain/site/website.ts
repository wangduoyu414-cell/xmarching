import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Prisma } from '../../generated/prisma/client';
import { Db } from '../../infra/prisma';
import { Audit, type AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { Jobs } from '../../jobs/jobs';
import { Providers } from '../../infra/providers';
import type { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { websiteCatalog, validateWebsiteText, type WebsiteField } from './website-catalog';
import type { WebsiteValueDto, WebsiteWriteDto } from './website.dto';
import { lockConfiguration } from './configuration';
type Value = { text?: string; fileId?: string; alt?: string; reset?: true };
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
  ) {}
  private field(locale: string, slot: string, p: Principal) {
    const field = websiteCatalog(locale).get(slot);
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
  async live(locale: string) {
    const catalog = websiteCatalog(locale);
    const rows = await this.db.client.websiteEntry.findMany({
      where: { locale, live: { not: Prisma.DbNull } },
      select: { slot: true, live: true },
    });
    const render = await this.render(rows.map((x) => x.live));
    return rows.flatMap(({ slot, live }) => {
      const value = render(live);
      return catalog.has(slot) && value && (!value.fileId || value.url) ? [{ slot, value }] : [];
    });
  }
  async list(locale: string, p: Principal, only?: string) {
    const fields = only
      ? [this.field(locale, only, p)]
      : [...websiteCatalog(locale).values()].filter((field) => allow(p, field));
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
            if (field.aspect) {
              if (!input.fileId || input.text != null)
                return invalid('fileId', '请上传此位置的图片');
              draft = { fileId: input.fileId, alt: input.alt?.trim() ?? '' };
            } else {
              if (!input.text || input.fileId != null || input.alt != null)
                return invalid('text', '请填写文案');
              validateWebsiteText(field, input.text);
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
            break;
          default:
            throw new BizException('FORBIDDEN');
        }
        const next = publishing ? live : draft;
        if (next?.text) validateWebsiteText(field, next.text);
        if (next?.fileId) {
          const retained = [old.live, old.draft]
            .map((v) => (v as Value | null)?.fileId)
            .filter((id): id is string => !!id);
          if (input.action === 'restore') retained.push(next.fileId);
          const file = await this.files.reference(tx, p, next.fileId, ['CONTENT_IMAGE'], retained);
          if (file.bucket !== 'PUBLIC' || !file.mime.startsWith('image/'))
            throw new BizException('FILE_NOT_READY');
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
