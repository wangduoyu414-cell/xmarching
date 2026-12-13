'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Bell, BellRing } from 'lucide-react';
import {
  communityApi,
  communityCall,
  communityErrorText,
  communityIdempotencyKey,
  type ErrorLabels,
} from './api';

export type FollowTargetType =
  'TEAM' | 'SHOW' | 'PERSON' | 'ORG' | 'GEAR' | 'SPACE' | 'POST' | 'EVENT';

export interface FollowButtonLabels {
  follow?: string;
  following?: string;
  hint?: string;
  errors?: ErrorLabels;
}

export interface FollowButtonProps {
  targetType: FollowTargetType;
  targetId: string;
  /** 当前是否已登录（未登录时不查 /me/follows，点击触发 onRequireLogin） */
  authenticated: boolean;
  /** 未登录点击时跳转到登录页 */
  onRequireLogin?: () => void;
  /** 通知级别，默认 DIGEST（进周报，减少打扰） */
  level?: 'INSTANT' | 'DIGEST';
  labels?: FollowButtonLabels;
  size?: 'sm' | 'md';
  className?: string;
}

export const followQueryKey = (targetType: FollowTargetType, targetId: string) =>
  ['community-follow', targetType, targetId] as const;

/**
 * 通用关注按钮（WP1.6 / FR-57）：支持乐团、节目、人物、机构、装备、分区、帖子、赛事。
 * 走 POST/DELETE /api/v1/follows，写操作自动附带 UUID v4 Idempotency-Key。
 */
export function FollowButton({
  targetType,
  targetId,
  authenticated,
  onRequireLogin,
  level = 'DIGEST',
  labels = {},
  size = 'sm',
  className,
}: FollowButtonProps) {
  const queryClient = useQueryClient();
  const key = followQueryKey(targetType, targetId);

  const state = useQuery({
    queryKey: key,
    queryFn: () =>
      communityCall(() =>
        communityApi.GET('/api/v1/me/follows', {
          params: { query: { targetType, targetId, pageSize: 10 } },
        }),
      ),
    enabled: authenticated,
    retry: false,
    select: (page) =>
      page.items.some((f) => f.targetType === targetType && f.targetId === targetId),
  });

  const following = authenticated && Boolean(state.data);

  const toggle = useMutation({
    mutationFn: async (currentlyFollowing: boolean) => {
      const header = { 'Idempotency-Key': communityIdempotencyKey() };
      if (currentlyFollowing) {
        await communityCall(() =>
          communityApi.DELETE('/api/v1/follows', {
            params: { header },
            body: { targetType, targetId },
          }),
        );
        return false;
      }
      await communityCall(() =>
        communityApi.POST('/api/v1/follows', {
          params: { header },
          body: { targetType, targetId, level },
        }),
      );
      return true;
    },
    onSuccess: (next) => {
      queryClient.setQueryData(key, {
        total: next ? 1 : 0,
        page: 1,
        pageSize: 10,
        items: next
          ? [
              {
                id: `${targetType}:${targetId}`,
                version: 0,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                targetType,
                targetId,
                level,
              },
            ]
          : [],
      });
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ['my-follows'] });
    },
  });

  const handleClick = () => {
    if (!authenticated) {
      onRequireLogin?.();
      return;
    }
    toggle.mutate(following);
  };

  const Icon = following ? BellRing : Bell;
  const followText = labels.follow ?? '关注';
  const followingText = labels.following ?? '已关注';

  return (
    <span className={clsx('inline-flex flex-col items-start gap-1', className)}>
      <button
        type="button"
        aria-pressed={following}
        disabled={toggle.isPending || (authenticated && state.isLoading)}
        onClick={handleClick}
        title={labels.hint}
        className={clsx(
          'btn cursor-pointer',
          size === 'sm' && 'btn-sm',
          following ? 'bg-navy text-white hover:bg-navy-deep' : 'btn-ghost',
        )}
      >
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        <span>{following ? followingText : followText}</span>
      </button>
      {toggle.isError && (
        <span role="alert" className="text-sm text-zhu-text">
          {communityErrorText(toggle.error, labels.errors)}
        </span>
      )}
    </span>
  );
}
