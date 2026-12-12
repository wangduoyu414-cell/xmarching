import { assertContentPublishVersion } from './editor-policy';
import { Principal } from '../auth/sessions';
import { Translations } from './translations';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Page, Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { Audit, AuditActor } from '../../common/audit';
import { LText, resolveText, validateLText } from '../../common/i18n';
import { pageResult, PaginationDto, parseSort } from '../../common/pagination';
import { Jobs } from '../../jobs/jobs';
import { Settings } from '../site/settings';
import { RichText } from './rich-text';
import { ContentPresentation, availableLocales, localizedInfo } from './presentation';
import { manualTranslationMeta } from './translation-meta';
import { PagePatchDto, PagePublishDto } from './page.dto';
@Injectable()
export class Pages {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
    private readonly settings: Settings,
    private readonly rich: RichText,
    private readonly presentation: ContentPresentation,
    private readonly translations: Translations,
  ) {}
  private async adminView(page: Page) {
    return { ...page, ...(await this.presentation.metadata(page, [page.title, page.content])) };
  }
  async detail(key: string) {
    const row = await this.db.client.page.findUnique({ where: { key } });
    if (!row) throw new BizException('NOT_FOUND');
    return this.adminView(row);
  }
  async list(q: PaginationDto & { requiresConsent?: boolean; q?: string }) {
    const where: Prisma.PageWhereInput = {
      requiresConsent: q.requiresConsent,
      ...(q.q ? { key: { contains: q.q } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.client.page.findMany({
        where,
        orderBy: parseSort(q.sort, ['key'], 'key'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.page.count({ where }),
    ]);
    return pageResult(await Promise.all(rows.map((r) => this.adminView(r))), total, q);
  }
  async update(key: string, input: PagePatchDto, actor: AuditActor) {
    const locales = await this.db.client.locale.findMany();
    for (const field of ['title', 'content'] as const)
      if (input[field] !== undefined) validateLText(input[field], locales, false, field);
    const row = await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT \`key\` FROM pages WHERE \`key\`=${key} FOR UPDATE`;
        const old = await tx.page.findUnique({ where: { key } });
        if (!old) throw new BizException('NOT_FOUND');
        if (old.version !== input.version)
          throw new BizException('VERSION_CONFLICT', 409, { version: old.version });
        if (input.requiresConsent !== undefined && input.requiresConsent !== old.requiresConsent)
          throw new BizException('VALIDATION_FAILED', 400, [
            {
              field: 'requiresConsent',
              message: 'Consent classification is fixed for built-in pages',
            },
          ]);
        const title = { ...(old.title as LText), ...input.title },
          content = {
            ...(old.content as LText),
            ...(input.content ? this.rich.localized(input.content) : {}),
          };
        for (const [field, value] of Object.entries({ title, content }))
          if (!value[locales.find((l) => l.isDefault)!.code]?.trim())
            throw new BizException('VALIDATION_FAILED', 400, [
              { field, message: 'Default language text required' },
            ]);
        const meta = manualTranslationMeta(
          { title: old.title, content: old.content },
          { title, content },
          ['title', 'content'],
          old.translationMeta,
          locales,
        );
        const saved = await tx.page.update({
          where: { key },
          data: {
            title,
            content,
            translationMeta: meta as unknown as Prisma.InputJsonValue,
            updatedBy: actor.adminId,
            version: { increment: 1 },
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'page.update',
            resourceType: 'pages',
            resourceId: key,
            before: old,
            after: saved,
          },
          tx,
        );
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changed(key);
    return this.adminView(row);
  }
  async publish(key: string, input: PagePublishDto, actor: AuditActor, principal: Principal) {
    const row = await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT \`key\` FROM pages WHERE \`key\`=${key} FOR UPDATE`;
        const old = await tx.page.findUnique({ where: { key } });
        if (!old) throw new BizException('NOT_FOUND');
        assertContentPublishVersion(principal, 'page', old.version, input.expectedVersion);
        const locales = await tx.locale.findMany();
        validateLText(old.title, locales, true, 'title');
        validateLText(old.content, locales, true, 'content');
        const now = new Date(),
          version = old.currentVersion + 1;
        await tx.pageVersion.create({
          data: {
            id: ulid(),
            pageKey: key,
            versionNo: version,
            title: old.title as Prisma.InputJsonValue,
            translationMeta: old.translationMeta ?? Prisma.DbNull,
            content: this.rich.localized(old.content as LText),
            changeNote: input.changeNote,
            requireReconsent: input.requireReconsent,
            publishedAt: now,
            publishedBy: actor.adminId,
          },
        });
        const saved = await tx.page.update({
          where: { key },
          data: {
            currentVersion: version,
            publishedAt: now,
            updatedBy: actor.adminId,
            version: { increment: 1 },
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'page.publish',
            resourceType: 'pages',
            resourceId: key,
            before: { currentVersion: old.currentVersion },
            after: { currentVersion: version, requireReconsent: input.requireReconsent },
          },
          tx,
        );
        await this.translations.prepareAuto(tx, 'PAGE', key, actor);
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changed(key);
    await this.translations.wake();
    return this.adminView(row);
  }
  async versions(key: string) {
    if (!(await this.db.client.page.findUnique({ where: { key } })))
      throw new BizException('NOT_FOUND');
    const versions = await this.db.client.pageVersion.findMany({
      where: { pageKey: key },
      orderBy: { versionNo: 'desc' },
    });
    return versions.map(({ translationMeta: _meta, ...version }) => version);
  }
  async publicView(key: string, lang: string, version?: number, preview = false) {
    const page = await this.db.client.page.findUnique({ where: { key } });
    if (!page || (!preview && (!page.publishedAt || !page.currentVersion)))
      throw new BizException('NOT_FOUND');
    const snapshot = preview
      ? null
      : await this.db.client.pageVersion.findFirst({
          where: {
            pageKey: key,
            versionNo: version ?? page.currentVersion,
            publishedAt: { lte: new Date() },
          },
        });
    if (!preview && (!snapshot || snapshot.versionNo > page.currentVersion))
      throw new BizException('NOT_FOUND');
    const [locales, legal] = await Promise.all([
      this.db.client.locale.findMany(),
      this.settings.get<{ legalBindingLocales: string[] }>('i18n.config'),
    ]);
    const title = preview ? page.title : snapshot!.title,
      content = preview ? page.content : snapshot!.content,
      info = localizedInfo(title, lang, locales);
    return {
      key,
      title: resolveText(title, lang, locales).value,
      content: resolveText(content, lang, locales).value,
      version: preview ? page.currentVersion : snapshot!.versionNo,
      publishedAt: preview ? page.publishedAt : snapshot!.publishedAt,
      ...info,
      isBindingLocale: info.locale !== null && legal.legalBindingLocales.includes(info.locale),
      availableLocales: availableLocales(title),
    };
  }
  async changed(key: string) {
    await this.jobs.revalidate([
      'pages',
      'page:' + key,
      'site',
      ...(key === 'ABOUT_INTRO' ? ['about'] : []),
    ]);
  }
}
