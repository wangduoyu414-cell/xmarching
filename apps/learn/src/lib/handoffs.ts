/**
 * 请老师答疑（WP2.10 / FR-56）：`GET /me/companion-handoffs` 同时返回“我问老师的”和“指派给我的”。
 * 工作台标签、“我的 → 请老师答疑”、首页老师区块共用这一份缓存。
 */
import { useQuery } from '@tanstack/react-query';
import type { ResponseData } from '@xmarching/api-types';
import { api, call, type Me } from './client';

export type HandoffTask = ResponseData<'/api/v1/me/companion-handoffs', 'get'>['items'][number];

export const handoffListKey = (userId: string | null | undefined) =>
  ['companion-handoffs', userId] as const;
export const handoffDetailKey = (userId: string, id: string) =>
  ['companion-handoff', id, userId] as const;

export function useHandoffs(me: Me | null | undefined) {
  return useQuery({
    queryKey: handoffListKey(me?.id),
    queryFn: () =>
      call(() => api.GET('/api/v1/me/companion-handoffs', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
    gcTime: 0,
  });
}

/** 指派给我、还没回复的学员提问：只有这种老师能回复（服务端同样这样限制） */
export function awaitingMyReply<T extends Pick<HandoffTask, 'teacherUserId' | 'status' | 'reply'>>(
  items: readonly T[],
  meId: string,
): T[] {
  return items.filter((t) => t.teacherUserId === meId && t.status === 'ASSIGNED' && !t.reply);
}
