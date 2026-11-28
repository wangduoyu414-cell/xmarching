import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { RateLimit } from '../../common/redis-tools';
import { BizException } from '../../common/errors/biz.exception';
import { Principal } from '../auth/sessions';
import { lockAccount } from '../auth/account-state';
import { Courses } from '../courses/courses';
import {
  analyticsEnabled,
  recordActivity,
  ActivityContext,
  currentMemberWhere,
} from './activity-facts';
import { ActivityEventInputDto, ActivityReceiptDto } from './operations.dto';

export function clientActivityContext(input: ActivityEventInputDto['context']): ActivityContext {
  if (input === undefined) return {};
  if (
    !Array.isArray(input) ||
    input.length > 2 ||
    new Set(input.map((p) => p.key)).size !== input.length ||
    input.some((p) => !['surface', 'entry'].includes(p.key))
  )
    throw new BizException('VALIDATION_FAILED');
  return Object.fromEntries(input.map((p) => [p.key, p.value])) as ActivityContext;
}
@Injectable()
export class EcosystemActivity {
  constructor(
    private readonly db: Db,
    private readonly rate: RateLimit,
    private readonly courses: Courses,
  ) {}
  async accept(
    principal: Principal,
    input: ActivityEventInputDto,
    requestKey: string,
  ): Promise<ActivityReceiptDto> {
    if (principal.typ !== 'user') throw new BizException('FORBIDDEN');
    if (!input.targetId || !input.targetType) throw new BizException('VALIDATION_FAILED');
    const context = clientActivityContext(input.context);
    await this.rate.check('activity-events:' + principal.id, 60, 60000);
    return this.db.client.$transaction(async (tx) => {
      await lockAccount(tx, principal.id, { active: true, sessionId: principal.sessionId });
      if (!(await analyticsEnabled(tx)))
        throw new BizException('FEATURE_DISABLED', 403, { feature: 'analytics' });
      if (
        input.teamId !== undefined &&
        (!input.teamId ||
          !(await tx.teamMember.findFirst({
            where: {
              teamId: input.teamId,
              ...currentMemberWhere(principal.id),
            },
          })))
      )
        throw new BizException('FORBIDDEN');
      let dedupeKey = requestKey,
        origin: 'SERVER' | 'CLIENT' = 'CLIENT';
      if (input.type === 'lesson_started') {
        if (input.targetType !== 'LESSON') throw new BizException('VALIDATION_FAILED');
        const playback = await this.courses.currentPlayback(
          input.targetId,
          principal.id,
          undefined,
          tx,
        );
        dedupeKey = 'play:' + playback.state.token;
        origin = 'SERVER';
        context.courseId = playback.course.id;
      } else {
        if (input.targetType !== 'NOTIFICATION') throw new BizException('VALIDATION_FAILED');
        const notification = await tx.notification.findFirst({
          where: { id: input.targetId, userId: principal.id },
        });
        if (!notification) throw new BizException('NOT_FOUND');
        if (
          input.type === 'digest_opened' &&
          !['follow_digest', 'answer_followup_digest', 'opportunity_digest'].includes(
            notification.key,
          )
        )
          throw new BizException('VALIDATION_FAILED');
      }
      const row = await recordActivity(tx, {
        type: input.type,
        userId: principal.id,
        targetType: input.targetType,
        targetId: input.targetId,
        context,
        dedupeKey,
        origin,
      });
      return { id: row.id, accepted: true, at: row.at.toISOString() };
    });
  }
}
