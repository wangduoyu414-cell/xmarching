import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Prisma } from '../../generated/prisma/client';
import { resolveText } from '../../common/i18n';
import { ContentPresentation } from './presentation';
@Injectable()
export class CustomerServices {
  constructor(
    private readonly db: Db,
    private readonly presentation: ContentPresentation,
  ) {}
  async list(scene: string, lang: string, tx: Prisma.TransactionClient = this.db.client) {
    const load = (value: string) =>
      tx.customerService.findMany({
        where: { enabled: true, deletedAt: null, scenes: { array_contains: [value] } },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      });
    let rows = await load(scene);
    if (!rows.length && scene !== 'GENERAL') rows = await load('GENERAL');
    const locales = await tx.locale.findMany();
    const preferred = (languages: unknown) =>
      Array.isArray(languages) && languages.includes(lang) ? 0 : 1;
    rows.sort((a, b) => preferred(a.languages) - preferred(b.languages) || a.sort - b.sort);
    return Promise.all(
      rows.map(async (r) => {
        const name = resolveText(r.name, lang, locales).value,
          params: Record<string, string> = {
            name,
            phone: r.phone ?? '',
            email: r.email ?? '',
            wechatId: r.wechatId ?? '',
          };
        return {
          id: r.id,
          name,
          avatar: await this.presentation.image(r.avatarFileId, lang, locales, tx),
          phone: r.phone,
          wechatId: r.wechatId,
          wechatQr: await this.presentation.image(r.wechatQrFileId, lang, locales, tx),
          email: r.email,
          workingHours: resolveText(r.workingHours, lang, locales).value,
          languages: r.languages as string[],
          autoReply: resolveText(r.autoReply, lang, locales).value.replace(
            /\{(name|phone|email|wechatId)\}/g,
            (_match, key: string) => params[key],
          ),
        };
      }),
    );
  }
}
