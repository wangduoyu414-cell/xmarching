import { Injectable } from '@nestjs/common';
import { BizException } from '../../common/errors/biz.exception';
import { Prisma, User } from '../../generated/prisma/client';
import { Guardians } from '../ecosystem/guardians';
import { EcosystemPolicies, policyMinor } from '../ecosystem/policies';
export type AssessmentKind = 'CAMERA' | 'RAW_AUDIO' | 'AUDIO';
export function cameraGuardianRequired(
  user: Pick<User, 'birthDate' | 'isMinor'>,
  now = new Date(),
) {
  if (!user.birthDate) return policyMinor(user, now);
  return (
    now.toISOString().slice(0, 10) <
    `${user.birthDate.getUTCFullYear() + 14}${user.birthDate.toISOString().slice(4, 10)}`
  );
}
export const ASSESSMENT_NOTICES = {
  CAMERA:
    '跟练镜只在本机显示画面，不上传图像。完成度按与示范同步播放的时长计算，不评价动作对错。可随时关闭并手动打卡。',
  RAW_AUDIO:
    '仅在你选择上传且策略允许时保存原始录音，用于本人回看；默认保存 30 天，以当前策略为准，可撤回同意或删除结果。',
};
@Injectable()
export class AssessmentAccess {
  constructor(
    readonly policies: EcosystemPolicies,
    private readonly guardians: Guardians,
  ) {}
  async state(tx: Prisma.TransactionClient, userId: string, kind: AssessmentKind) {
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } }),
      policy = await this.policies.forDomain(
        tx,
        kind === 'CAMERA' ? 'camera.followAlong' : 'assessment.audio',
        userId,
      ),
      fields = Object.fromEntries(policy.value.fields!.map((f) => [f.key, f.value])),
      enabled =
        !!(await tx.featureFlag.findUnique({ where: { key: 'learning' } }))?.enabled &&
        fields.enabled === 'true' &&
        (kind !== 'RAW_AUDIO' || fields.uploadRaw === 'true'),
      guardianRequired =
        kind === 'CAMERA'
          ? fields.guardianUnder14 === 'true' && cameraGuardianRequired(user)
          : kind === 'RAW_AUDIO' && policyMinor(user),
      guardianApproved = guardianRequired
        ? await this.guardians.hasConsent(tx, userId, kind)
        : false,
      consent =
        kind === 'AUDIO'
          ? null
          : await tx.assessmentConsent.findUnique({ where: { userId_kind: { userId, kind } } });
    return {
      enabled,
      guardianRequired,
      guardianApproved,
      consent,
      firstUseConsent: kind === 'RAW_AUDIO' || fields.firstUseConsent === 'true',
    };
  }
  async require(
    tx: Prisma.TransactionClient,
    userId: string,
    kind: AssessmentKind,
    consentId?: string,
  ) {
    const state = await this.state(tx, userId, kind);
    if (!state.enabled)
      throw new BizException('POLICY_DENIED', 403, { reason: 'ASSESSMENT_DISABLED' });
    if (state.guardianRequired && !state.guardianApproved)
      throw new BizException('POLICY_DENIED', 403, { reason: 'GUARDIAN_CONSENT_REQUIRED' });
    if (
      (state.firstUseConsent && !state.consent?.accepted) ||
      (consentId && state.consent?.id !== consentId)
    )
      throw new BizException('POLICY_DENIED', 403, { reason: 'ASSESSMENT_CONSENT_REQUIRED' });
    return state;
  }
}
