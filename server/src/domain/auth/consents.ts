import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Prisma, ConsentDocKey } from '../../generated/prisma/client';
import { HttpRequest } from '../../common/http';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText } from '../../common/i18n';
import { lockAccount } from './account-state';
import { ConsentInputDto } from './user.dto';
export const REGISTRATION_CONSENTS: ConsentDocKey[] = ['USER_AGREEMENT', 'PRIVACY_POLICY'];
@Injectable()
export class Consents {
  constructor(private readonly db: Db) {}
  async current(
    keys: ConsentDocKey[],
    lang: string,
    tx: Prisma.TransactionClient = this.db.client,
  ) {
    const [pages, locales] = await Promise.all([
      tx.page.findMany({
        where: { key: { in: keys }, currentVersion: { gt: 0 }, publishedAt: { not: null } },
      }),
      tx.locale.findMany(),
    ]);
    const snapshots = await tx.pageVersion.findMany({
      where: { OR: pages.map((p) => ({ pageKey: p.key, versionNo: p.currentVersion })) },
    });
    return keys.flatMap((key) => {
      const page = pages.find((p) => p.key === key),
        snapshot = snapshots.find((p) => p.pageKey === key);
      return page && snapshot
        ? [
            {
              key,
              version: page.currentVersion,
              title: resolveText(snapshot.title, lang, locales).value,
            },
          ]
        : [];
    });
  }
  async validate(
    items: ConsentInputDto[],
    keys: ConsentDocKey[],
    lang: string,
    tx: Prisma.TransactionClient = this.db.client,
  ) {
    const current = await this.current(keys, lang, tx);
    if (
      current.length !== keys.length ||
      keys.some(
        (key) =>
          !items.some(
            (i) => i.key === key && i.version === current.find((c) => c.key === key)?.version,
          ),
      )
    )
      throw new BizException('CONSENT_OUTDATED', 422, { current });
  }
  async record(
    userId: string,
    items: ConsentInputDto[],
    lang: string,
    req: HttpRequest,
    tx: Prisma.TransactionClient,
  ) {
    if (items.length)
      await tx.consent.createMany({
        data: items.map((i) => ({
          id: ulid(),
          userId,
          docKey: i.key,
          version: i.version,
          locale: lang,
          acceptedAt: new Date(),
          ip: (req.ip ?? '').slice(0, 45),
          ua: (req.get('user-agent') ?? '').slice(0, 255),
        })),
      });
  }
  async pending(userId: string, lang: string, tx: Prisma.TransactionClient = this.db.client) {
    const current = await this.current(REGISTRATION_CONSENTS, lang, tx);
    const [accepted, requiring] = await Promise.all([
      tx.consent.groupBy({
        by: ['docKey'],
        where: { userId, docKey: { in: REGISTRATION_CONSENTS } },
        _max: { version: true },
      }),
      tx.pageVersion.findMany({
        where: { pageKey: { in: REGISTRATION_CONSENTS }, requireReconsent: true },
      }),
    ]);
    return current.filter((c) => {
      const latest = accepted.find((a) => a.docKey === c.key)?._max.version ?? 0;
      return (
        latest === 0 ||
        requiring.some(
          (v) => v.pageKey === c.key && v.versionNo > latest && v.versionNo <= c.version,
        )
      );
    });
  }
  async accept(userId: string, items: ConsentInputDto[], lang: string, req: HttpRequest) {
    if (!items.length || items.some((i) => !REGISTRATION_CONSENTS.includes(i.key)))
      throw new BizException('VALIDATION_FAILED');
    await this.db.client.$transaction(
      async (tx) => {
        await lockAccount(tx, userId, { active: true, sessionId: req.principal?.sessionId });
        await this.validate(
          items,
          items.map((i) => i.key),
          lang,
          tx,
        );
        await this.record(userId, items, lang, req, tx);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}
