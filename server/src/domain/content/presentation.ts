import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { File, Prisma } from '../../generated/prisma/client';
import { Providers } from '../../infra/providers';
import { Locale, LText, resolveText } from '../../common/i18n';
import { translationStatus } from './translation-meta';
export function localizedInfo(value: unknown, lang: string, locales: Locale[]) {
  const resolved = resolveText(value, lang, locales);
  return { locale: resolved.locale, isFallback: resolved.locale !== lang };
}
export function availableLocales(value: unknown) {
  return Object.entries((value ?? {}) as LText)
    .filter(([, text]) => typeof text === 'string' && text.trim())
    .map(([locale]) => locale);
}
@Injectable()
export class ContentPresentation {
  constructor(
    private readonly db: Db,
    private readonly providers: Providers,
  ) {}
  private imageView(f: File, lang: string, locales: Locale[]) {
    return {
      id: f.id,
      url: this.providers.storage.publicUrl(f.objectKey),
      width: f.width,
      height: f.height,
      alt: resolveText(f.alt, lang, locales).value,
    };
  }
  publicImage(f: File, lang: string, locales: Locale[]) {
    if (f.status !== 'READY' || f.bucket !== 'PUBLIC' || !f.mime.toLowerCase().startsWith('image/'))
      return null;
    return this.imageView(f, lang, locales);
  }
  async covers(rows: { coverFileId: string | null }[], lang: string, locales: Locale[]) {
    const ids = rows.flatMap((r) => (r.coverFileId ? [r.coverFileId] : []));
    const images = await this.images(ids, lang, locales);
    return (id: string | null) => (id ? (images.get(id) ?? null) : null);
  }
  async images(
    ids: string[],
    lang: string,
    locales: Locale[],
    tx: Prisma.TransactionClient = this.db.client,
  ) {
    const files = ids.length
      ? await tx.file.findMany({
          where: {
            id: { in: [...new Set(ids)] },
            status: 'READY',
            bucket: 'PUBLIC',
            mime: { startsWith: 'image/' },
          },
        })
      : [];
    const views = new Map(files.map((f) => [f.id.toUpperCase(), this.imageView(f, lang, locales)]));
    const result = new Map<string, ReturnType<ContentPresentation['imageView']>>();
    for (const id of ids) {
      const image = views.get(id.toUpperCase());
      if (image) result.set(id, image);
    }
    return result;
  }
  async image(
    id: string | null,
    lang: string,
    locales: Locale[],
    tx: Prisma.TransactionClient = this.db.client,
  ) {
    const f = id
      ? await tx.file.findFirst({
          where: { id, status: 'READY', bucket: 'PUBLIC', mime: { startsWith: 'image/' } },
        })
      : null;
    return f ? this.imageView(f, lang, locales) : null;
  }
  async fileRef(id: string | null) {
    const f = id ? await this.db.client.file.findFirst({ where: { id, status: 'READY' } }) : null;
    return f
      ? {
          id: f.id,
          url: f.bucket === 'PUBLIC' ? this.providers.storage.publicUrl(f.objectKey) : null,
          width: f.width,
          height: f.height,
        }
      : null;
  }
  async metadata(
    row: { createdBy?: string | null; updatedBy?: string | null; translationMeta?: unknown },
    required: unknown[],
  ) {
    const [locales, authors] = await Promise.all([
      this.db.client.locale.findMany(),
      this.db.client.admin.findMany({
        where: { id: { in: [row.createdBy, row.updatedBy].filter((id): id is string => !!id) } },
      }),
    ]);
    return {
      translationStatus: translationStatus(required, row.translationMeta, locales),
      createdByName: authors.find((a) => a.id === row.createdBy)?.displayName ?? null,
      updatedByName: authors.find((a) => a.id === row.updatedBy)?.displayName ?? null,
    };
  }
}
