import { TaggedCache } from '../../common/redis-tools';
import { Jobs } from '../../jobs/jobs';
import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { FEATURE_DEFAULTS, FeatureKey } from './policy.catalog';
import { FeatureFlagInputDto } from './identity.dto';
import { ImProviders } from '../../infra/im-provider';
import { CompanionProviders } from '../../infra/companion-provider';
import { PaymentChannels } from '../payments/channels';
import { featureAvailability, ProviderConnection } from './feature-availability';
import { lockConfiguration } from '../site/configuration';

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  commercial: '社区商业位',
  identity: '身份与范围角色',
  policies: '分层设置',
  schools: '学校与入团',
  graph: '社区档案',
  claims: '认证与认领',
  learning: '学堂',
  cloudBand: '云乐团合成',
  community: '社区内容',
  organizations: '机构中心',
  gear: '装备库',
  matching: '需求与机会',
  live: '直播',
  im: '频道与聊天',
  companion: 'AI 伴学',
  season: '赛季运营',
  market: '创作者市场',
  knowledge: '知识卡与专题',
  operations: '运营台',
  analytics: '行为指标',
  yearbook: '年鉴与年度回顾',
};
@Injectable()
export class EcosystemFeatures {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
    private readonly cache: TaggedCache,
    private readonly imProviders: ImProviders,
    private readonly companionProviders: CompanionProviders,
    private readonly paymentChannels: PaymentChannels,
  ) {}
  private providerConnection(): ProviderConnection {
    return {
      IM: this.imProviders.connected,
      COMPANION: this.companionProviders.connected,
      PAYMENT: this.paymentChannels.connected,
    };
  }
  async enabled(key: FeatureKey) {
    return (await this.db.client.featureFlag.findUnique({ where: { key } }))?.enabled ?? false;
  }
  async require(key: FeatureKey) {
    if (!(await this.enabled(key)))
      throw new BizException('FEATURE_DISABLED', 403, { feature: key });
  }
  async list() {
    const rows = await this.db.client.featureFlag.findMany();
    const connected = this.providerConnection();
    return (Object.keys(FEATURE_DEFAULTS) as FeatureKey[]).map((key) => {
      const row = rows.find((r) => r.key === key);
      const enabled = row?.enabled ?? false;
      return {
        key,
        enabled,
        description: FEATURE_LABELS[key],
        version: row?.version ?? 0,
        ...featureAvailability(key, enabled, connected),
      };
    });
  }
  async save(key: string, input: FeatureFlagInputDto, actor: AuditActor) {
    if (!Object.hasOwn(FEATURE_DEFAULTS, key)) throw new BizException('NOT_FOUND');
    if (!input.reason.trim()) throw new BizException('VALIDATION_FAILED');
    const result = await this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      const old = await tx.featureFlag.findUnique({ where: { key } });
      if ((old?.version ?? 0) !== input.version) throw new BizException('VERSION_CONFLICT');
      const row = await tx.featureFlag.upsert({
        where: { key },
        create: { key, enabled: input.enabled, updatedBy: actor.adminId },
        update: { enabled: input.enabled, version: { increment: 1 }, updatedBy: actor.adminId },
      });
      await this.audit.write(
        {
          ...actor,
          action: 'feature.update',
          resourceType: 'feature_flags',
          resourceId: key,
          before: old,
          after: row,
          reason: input.reason.trim(),
        },
        tx,
      );
      return {
        key,
        enabled: row.enabled,
        description: FEATURE_LABELS[key as FeatureKey],
        version: row.version,
        ...featureAvailability(key as FeatureKey, row.enabled, this.providerConnection()),
      };
    });
    if (key === 'learning') await this.cache.invalidate(['courses']);
    if (key === 'graph' || key === 'organizations') await this.jobs.kick('search.rebuild');
    return result;
  }
}
