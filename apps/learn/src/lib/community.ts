/**
 * 学堂里的社区参与（10 号计划 WP2.1–2.3、09 §4.4）：广场与关注流、提问、回答、采纳、有用、举报。
 * 官网的问答只读；写的动作都在学堂完成。未成年人能进哪些分区、能不能发，由后端按开关决定。
 */
import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import type { ResponseData } from '@xmarching/api-types';
import { api, call, type Me } from './client';

export type Space = ResponseData<'/api/v1/spaces', 'get'>['items'][number];
export type Post = ResponseData<'/api/v1/spaces/{code}/posts', 'get'>['items'][number];
export type PostDetail = ResponseData<'/api/v1/posts/{id}', 'get'>;
export type FeedPage = ResponseData<'/api/v1/community/feed', 'get'>;
export type FeedItem = FeedPage['items'][number];
export type FeedType = Exclude<FeedItem['type'], 'COMMERCIAL'>;
export type FeedTab = 'recommended' | 'following' | 'latest';

/** 内容流的七类（和官网社区首页同一套） */
export const FEED_TYPES: { type: FeedType; label: string }[] = [
  { type: 'QUESTION', label: '问答' },
  { type: 'SHOW', label: '节目' },
  { type: 'RESULT', label: '成绩' },
  { type: 'OPPORTUNITY', label: '机会' },
  { type: 'GEAR', label: '装备' },
  { type: 'CARD', label: '知识' },
  { type: 'CLINIC', label: '看片会' },
];
export const FEED_TYPE_LABEL = Object.fromEntries(
  FEED_TYPES.map((t) => [t.type, t.label]),
) as Record<FeedType, string>;

/**
 * 社区内容流（FR-48）：公开可看，登录后多“关注”。游标 10 分钟内有效，过期后从头再取。
 * 一次取 20 条，点“看更多”再取，有尽头（09 §8.5）。
 */
export function useCommunityFeed(
  me: Me | null | undefined,
  q: { tab: FeedTab; type?: FeedType; sectionCode?: string },
) {
  return useInfiniteQuery({
    queryKey: ['community-feed', me?.id ?? null, q.tab, q.type ?? null, q.sectionCode ?? null],
    queryFn: ({ pageParam }) =>
      call(() =>
        api.GET('/api/v1/community/feed', {
          params: {
            query: {
              tab: q.tab,
              ...(q.type ? { type: q.type } : {}),
              ...(q.sectionCode ? { sectionCode: q.sectionCode } : {}),
              ...pageParam,
              pageSize: 20,
            },
          },
        }),
      ),
    initialPageParam: {} as { cursor?: string; browseId?: string },
    getNextPageParam: (last) =>
      last.hasMore && last.nextCursor
        ? { cursor: last.nextCursor, ...(last.browseId ? { browseId: last.browseId } : {}) }
        : undefined,
    enabled: q.tab !== 'following' || Boolean(me),
    staleTime: 60_000,
  });
}

/** 提问时选的水平（存在帖子的结构化背景里，官网和学堂都原样显示） */
export const LEVELS = ['入门', '基础', '进阶', '高级'] as const;

/** 举报原因（后端存文字，运营在后台直接看） */
export const REPORT_REASONS = [
  '广告或刷屏',
  '攻击、骚扰',
  '涉及未成年人安全',
  '明显错误的内容',
  '其他',
] as const;

export const STATUS_TEXT: Partial<Record<Post['status'], string>> = {
  PENDING_REVIEW: '审核中，通过后公开',
  HIDDEN: '已被隐藏',
  REMOVED: '已删除',
  DRAFT: '草稿',
};

/**
 * 能看的分区：广场的各分区在前，其后是我所在乐团、学习营等内部讨论区。
 * `canWrite` 由后端按账号算（未成年人能在哪里发帖、是否被禁言都在里面）。
 */
export function useSpaces(me: Me | null | undefined) {
  return useQuery({
    queryKey: ['spaces', me?.id ?? null],
    queryFn: () => call(() => api.GET('/api/v1/spaces', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
    select: (data) =>
      data.items
        .filter((s) => s.status === 'ACTIVE')
        .sort((a, b) => Number(!isSquare(a)) - Number(!isSquare(b)) || a.sort - b.sort),
    staleTime: 5 * 60_000,
  });
}

export const isSquare = (s: Space) => s.kind === 'SQUARE_SECTION';

/**
 * 我能审的分区各有多少待审（B16）：每个分区一条请求、只取最早的 5 条，用 `moderationCount` 算显示。
 * 审核页处理完会让这些查询失效，首页和分区页的数字跟着变。
 */
export function useModerationCounts(spaces: readonly Space[]) {
  return useQueries({
    queries: spaces.map((s) => ({
      queryKey: ['moderation-cases', s.id, 'count'],
      queryFn: () =>
        call(() =>
          api.GET('/api/v1/spaces/{spaceId}/moderation-cases', {
            // 只数还没上报的：已上报的等平台处理，不算“待你处理”
            params: { path: { spaceId: s.id }, query: { pageSize: 5, escalated: false } },
          }),
        ),
      staleTime: 60_000,
    })),
  });
}

/** 我的圈子：学校、乐团、声部、学习营等内部讨论区的说明 */
export const CIRCLE_KIND: Partial<Record<Space['kind'], string>> = {
  SCHOOL: '学校',
  TEAM: '乐团',
  SECTION: '声部',
  PROJECT: '项目',
  CAMP: '学习营',
  TEACHER_CIRCLE: '老师圈',
  ORG_INTERNAL: '机构',
};

/** 发帖时间：今天写几点几分，其余写几月几日 */
const TIME = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Shanghai',
});
const DAY = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});
export function when(iso: string, now = Date.now()): string {
  const d = new Date(iso);
  return now - +d < 20 * 3_600_000 ? TIME.format(d) : DAY.format(d);
}
