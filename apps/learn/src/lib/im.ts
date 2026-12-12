/**
 * 频道与聊天（10 号计划 WP2.13、09 §4.7）：频道群聊、私聊、私聊请求、撤回、保密频道。
 * 现在的即时通讯服务是模拟的（`/im/usersig` 返回 MOCK），消息走接口、打开会话时定时刷新；
 * 换成真实服务后改用 SDK 收消息，发送前的开关和内容检测仍在后端。
 */
import { useQuery } from '@tanstack/react-query';
import { ApiError, type ResponseData } from '@xmarching/api-types';
import { ecosystemCatalog } from '@xmarching/api-types/ecosystem';
import { api, call, errorText, type Me } from './client';

export type Channel = ResponseData<'/api/v1/me/channels', 'get'>[number];
export type Conversation = ResponseData<'/api/v1/im/conversations', 'get'>['items'][number];
export type Message = ResponseData<'/api/v1/im/messages', 'get'>['items'][number];
export type Target = { channelId: string } | { conversationId: string };

export function useMyChannels(me: Me | null | undefined) {
  return useQuery({
    queryKey: ['im', 'channels'],
    queryFn: () => call(() => api.GET('/api/v1/me/channels')),
    enabled: Boolean(me),
    select: (rows) => rows.filter((c) => c.status === 'ACTIVE'),
  });
}

/** 聊天未读（频道 + 私聊），每 30 秒刷新；底栏“消息”和“聊天”标签用 */
export function useImUnread(me: Me | null | undefined) {
  return useQuery({
    queryKey: ['im', 'unread', me?.id],
    queryFn: () => call(() => api.GET('/api/v1/im/unread-count')),
    enabled: Boolean(me),
    refetchInterval: 30_000,
    retry: false,
  });
}

/** 列表里的最后一句：非文字消息写类型 */
export function previewText(
  m: { text: string; kind: string; senderName?: string } | null,
  withSender: boolean,
) {
  if (!m) return '';
  const body =
    m.kind === 'TEXT' || m.kind === 'LINK'
      ? m.text
      : ((
          { IMAGE: '[图片]', AUDIO: '[语音]', VIDEO: '[视频]', FILE: '[文件]' } as Record<
            string,
            string
          >
        )[m.kind] ?? '');
  return withSender && m.senderName ? `${m.senderName}：${body}` : body;
}

export function useConversations(me: Me | null | undefined) {
  return useQuery({
    queryKey: ['im', 'conversations'],
    queryFn: () =>
      call(() => api.GET('/api/v1/im/conversations', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
  });
}

/** 打开的会话每 4 秒刷新一次（模拟服务没有推送）；后端按新到旧返回，这里倒过来显示 */
export function useMessages(target: Target, enabled: boolean) {
  return useQuery({
    queryKey: ['im', 'messages', target],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/im/messages', { params: { query: { ...target, pageSize: 50 } } }),
      ),
    enabled,
    refetchInterval: 4000,
    select: (page) => ({ ...page, items: [...page.items].reverse() }),
  });
}

/** 发送前回调可能挡下的原因（后端在 details.reason 里给） */
const REASON_TEXT: Record<string, string> = {
  QUIET_HOURS: '现在是免打扰时段（你或对方设置的），过了这个时段再发。',
  ORG_CONTACT_MINOR: '机构账号不能和未成年人私聊。',
  FORWARD_DISABLED: '这个频道不允许转发。',
  CONTENT_SAFETY: '内容没有通过检测，没有发出。',
};

const LAYER: Record<string, string> = {
  PLATFORM: '平台',
  REGION: '地区',
  SCHOOL: '学校',
  TEAM: '乐团',
  PARENT: '家长',
  USER: '你自己',
};

/**
 * 被开关挡住时说清是哪一项、哪几层能改（10 号计划 §3.9）。
 * 例如学校关闭“学生之间私聊”后，跨团私聊会在这里说明原因。
 */
export function imErrorText(error: unknown): string {
  if (error instanceof ApiError && error.code === 'POLICY_DENIED') {
    const d = (error.details ?? {}) as { key?: string; reason?: string };
    if (d.reason && REASON_TEXT[d.reason]) return REASON_TEXT[d.reason];
    const policy = ecosystemCatalog.policies.find((p) => p.key === d.key);
    if (policy) {
      const layers = policy.scopes.map((s) => LAYER[s] ?? s).join('、');
      return `“${policy.label}”这项设置不允许（可以由${layers}设置）。`;
    }
    return '被一项设置挡住了，暂时不能这样做。';
  }
  return errorText(error);
}

/** 消息被挡或在审核时给发送人的说明 */
export function messageNote(m: Message): string | null {
  if (m.status === 'BLOCKED')
    return m.reason ? (REASON_TEXT[m.reason] ?? '没有发出。') : '没有发出。';
  if (m.status === 'PENDING_REVIEW') return '审核中，通过后对方才能看到。';
  if (m.status === 'QUEUED') return '发送中';
  return null;
}

const TIME = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Shanghai',
});
const DAY = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});
const KEY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' });

/** 会话里的时间：今天只写时刻，其余写几月几日加时刻 */
export function stamp(iso: string, today: string): string {
  const d = new Date(iso);
  return KEY.format(d) === today ? TIME.format(d) : `${DAY.format(d)} ${TIME.format(d)}`;
}

export function todayKey(now = new Date()): string {
  return KEY.format(now);
}
