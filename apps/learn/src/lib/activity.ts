'use client';

import { api, call, idempotencyKey } from './client';

export type ActivityEventType = 'lesson_started' | 'digest_opened' | 'notification_clicked';
export type ActivityTargetType = 'LESSON' | 'NOTIFICATION';
export type ActivityEntry = 'DIRECT' | 'NOTICE' | 'COURSE' | 'DIGEST';

/**
 * 行为事件上报（WP1.15 / FR-57）：
 * 仅用于前端独有的三类已登录事件（lesson_started / digest_opened / notification_clicked）。
 * 发帖、投递、成交等业务事件已由服务端记录，前端严禁重复上报；未登录不调用。
 */
export function reportActivityEvent(params: {
  type: ActivityEventType;
  targetType: ActivityTargetType;
  targetId: string;
  entry?: ActivityEntry;
  teamId?: string;
}): void {
  const { type, targetType, targetId, entry = 'DIRECT', teamId } = params;
  void call(() =>
    api.POST('/api/v1/activity-events', {
      params: { header: { 'Idempotency-Key': idempotencyKey() } },
      body: {
        type,
        targetType,
        targetId,
        ...(teamId ? { teamId } : {}),
        context: [
          { key: 'surface', value: 'LEARN' },
          { key: 'entry', value: entry },
        ],
      },
    }),
  ).catch(() => {
    // 行为上报失败不打断学习或浏览流程
  });
}
