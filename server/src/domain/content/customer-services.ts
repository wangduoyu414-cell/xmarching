import { serviceLink, parseServiceScene } from './customer-service-links';
import { BizException } from '../../common/errors/biz.exception';
import { Principal } from '../auth/sessions';
import { EcosystemPolicies, policyMinor } from '../ecosystem/policies';
import { CustomerServicesQueryDto } from './customer-services.dto';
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
    private readonly policies: EcosystemPolicies,
  ) {}
  async publicList(q: CustomerServicesQueryDto, lang: string, p?: Principal) {
    return this.db.publicRead(async (tx) => {
      if (q.targetId) await this.target(tx, q.scene, q.targetId);
      const user =
        p?.typ === 'user'
          ? await tx.user.findFirst({ where: { id: p.id, status: 'ACTIVE' } })
          : null;
      const allowed =
        q.scene === 'SHOP' &&
        !!user &&
        !policyMinor(user) &&
        !!(await tx.featureFlag.findUnique({ where: { key: 'organizations' } }))?.enabled &&
        (await this.policies.forDomain(tx, 'cs.softPrompt', user.id)).value.boolean === true;
      return this.list(q.scene, lang, tx, q.targetId, allowed);
    });
  }
  async context(serviceId: string, raw: string) {
    const service = await this.db.client.customerService.findFirst({
      where: { id: serviceId, enabled: true, deletedAt: null },
    });
    if (!service?.sceneParamTemplate) throw new BizException('NOT_FOUND');
    const value = parseServiceScene(service.sceneParamTemplate, raw);
    if (!(service.scenes as string[]).some((s) => s === 'GENERAL' || s === value.scene))
      throw new BizException('NOT_FOUND');
    if (value.targetId) await this.target(this.db.client, value.scene, value.targetId);
    return value;
  }
  private async target(tx: Prisma.TransactionClient, scene: string, id: string) {
    const published = {
      status: 'PUBLISHED' as const,
      deletedAt: null,
      publishedAt: { lte: new Date() },
    };
    let found = false;
    if (scene === 'SHOP')
      found = !!(await tx.product.count({ where: { id, status: 'ON_SALE', deletedAt: null } }));
    else if (scene === 'TRAINING')
      found = !!(await tx.article.count({
        where: { id, ...published, activity: { not: Prisma.DbNull } },
      }));
    else if (scene === 'COURSE') {
      const course = await tx.course.findFirst({ where: { id, ...published } });
      found =
        !!course &&
        (!course.learnAccess ||
          !!(await tx.featureFlag.findUnique({ where: { key: 'learning' } }))?.enabled);
    } else if (scene === 'ORG')
      found =
        !!(await tx.featureFlag.findUnique({ where: { key: 'organizations' } }))?.enabled &&
        !!(await tx.featureFlag.findUnique({ where: { key: 'graph' } }))?.enabled &&
        !!(await tx.organization.count({ where: { id, status: 'PUBLISHED', deletedAt: null } }));
    else if (scene === 'EVENT') {
      const event = await tx.event.findFirst({
        where: { id, status: 'PUBLISHED', deletedAt: null },
      });
      found =
        !!event &&
        !!(await tx.season.count({
          where: { id: event.seasonId, status: 'PUBLISHED', deletedAt: null },
        }));
    }
    if (!found) throw new BizException('NOT_FOUND');
  }
  async list(
    scene: string,
    lang: string,
    tx: Prisma.TransactionClient = this.db.client,
    targetId?: string,
    softPromptAllowed = false,
  ) {
    const load = (value: string) =>
      tx.customerService.findMany({
        where: { enabled: true, deletedAt: null, scenes: { array_contains: [value] } },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      });
    let rows = await load(scene);
    if (!rows.length && scene !== 'GENERAL') rows = await load('GENERAL');
    if (!rows.length) return [];
    const locales = await tx.locale.findMany();
    const ids = rows
      .flatMap((r) => [r.avatarFileId, r.wechatQrFileId])
      .filter((id): id is string => !!id);
    const images = await this.presentation.images(ids, lang, locales, tx);
    const preferred = (languages: unknown) =>
      Array.isArray(languages) && languages.includes(lang) ? 0 : 1;
    rows.sort((a, b) => preferred(a.languages) - preferred(b.languages) || a.sort - b.sort);
    return rows.map((r) => {
      const name = resolveText(r.name, lang, locales).value,
        params: Record<string, string> = {
          name,
          phone: r.phone ?? '',
          email: r.email ?? '',
          wechatId: r.wechatId ?? '',
        };
      return {
        id: r.id,
        contactUrl: serviceLink(r.serviceUrl, r.sceneParamTemplate, scene, targetId, lang),
        softPromptAllowed: !!r.serviceUrl && softPromptAllowed,
        name,
        avatar: r.avatarFileId ? (images.get(r.avatarFileId) ?? null) : null,
        phone: r.phone,
        wechatId: r.wechatId,
        wechatQr: r.wechatQrFileId ? (images.get(r.wechatQrFileId) ?? null) : null,
        email: r.email,
        workingHours: resolveText(r.workingHours, lang, locales).value,
        languages: r.languages as string[],
        autoReply: resolveText(r.autoReply, lang, locales).value.replace(
          /\{(name|phone|email|wechatId)\}/g,
          (_match, key: string) => params[key],
        ),
      };
    });
  }
}
