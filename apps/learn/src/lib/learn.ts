import { collectPages } from './homework-pages';
import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import {
  api,
  call,
  type CourseCard,
  type Me,
  type Persona,
  type PersonaKind,
  type TabItem,
} from './client';

export const PERSONAS: { kind: PersonaKind; label: string; hint: string }[] = [
  { kind: 'STUDENT', label: '学员', hint: '在乐团里练习，或一个人跟课' },
  { kind: 'PARENT', label: '家长', hint: '看孩子的练习，处理同意和付款' },
  { kind: 'TEACHER', label: '老师', hint: '带乐团、布置作业、批改' },
  { kind: 'COACH', label: '教练', hint: '带声部或分组排练' },
  { kind: 'CHOREOGRAPHER', label: '编导', hint: '队形与动作设计' },
  { kind: 'ARRANGER', label: '编曲', hint: '行进版曲目编配' },
  { kind: 'PERFORMER', label: '表演者', hint: '成年人，找演出和社会团' },
  { kind: 'ORG_MEMBER', label: '机构成员', hint: '为乐团提供服装、器材、编创等服务' },
  { kind: 'ENTHUSIAST', label: '爱好者', hint: '看比赛、看节目、聊行进' },
];

/** 专家、评委由联盟邀请认证，不在自选列表里 */
export const PERSONA_LABEL: Record<PersonaKind, string> = {
  STUDENT: '学员',
  PARENT: '家长',
  TEACHER: '老师',
  COACH: '教练',
  CHOREOGRAPHER: '编导',
  ARRANGER: '编曲',
  PERFORMER: '表演者',
  EXPERT: '专家',
  JUDGE: '评委',
  ORG_MEMBER: '机构成员',
  ENTHUSIAST: '爱好者',
};

export function usePersonas(me: Me | null) {
  return useQuery({
    queryKey: ['personas', me?.id],
    queryFn: () => call(() => api.GET('/api/v1/me/personas')),
    select: (rows) => rows.filter((row) => Object.hasOwn(PERSONA_LABEL, row.persona)),
    enabled: Boolean(me),
  });
}

export function primaryPersona(personas: Persona[] | undefined): Persona | null {
  const active = personas?.filter((p) => p.status !== 'REVOKED') ?? [];
  return active.find((p) => p.primary) ?? active[0] ?? null;
}

/** 未配置主身份时的会员底栏 */
export const DEFAULT_TABS: TabItem[] = [
  { key: 'study', label: '学习', icon: 'book', path: '/learn' },
  { key: 'teams', label: '乐团', icon: 'team', path: '/learn/teams' },
  { key: 'events', label: '赛事', icon: 'flag', path: '/learn/events' },
  { key: 'messages', label: '消息', icon: 'message', path: '/learn/messages' },
  { key: 'me', label: '我的', icon: 'user', path: '/learn/me' },
];

/** 底栏按主身份由后台配置（09 §2.3）；身份变了就重新取 */
export function useTabs(me: Me | null, persona: PersonaKind | null | undefined) {
  return useQuery({
    queryKey: ['tabs', me?.id, persona],
    queryFn: async () => (await call(() => api.GET('/api/v1/tab-config'))).tabs,
    enabled: Boolean(me),
    staleTime: 5 * 60_000,
  });
}

/** 后台配置的路径带 /learn 前缀，本应用的链接不带（basePath 自动加） */
export function appPath(path: string): string {
  const rest = path.replace(/^\/learn(?=\/|$)/, '');
  return rest === '' ? '/' : rest;
}

export function useCourses(view: 'directory' | 'recommendations' = 'directory', enabled = true) {
  return useQuery({
    queryKey: ['courses', view],
    enabled,
    queryFn: async ({ signal }) =>
      view === 'recommendations'
        ? (
            await call(() =>
              api.GET('/api/v1/courses', { params: { query: { pageSize: 100 } }, signal }),
            )
          ).items
        : (
            await collectPages(
              (page) =>
                call(() =>
                  api.GET('/api/v1/courses', {
                    params: { query: { page, pageSize: 100 } },
                    signal,
                  }),
                ),
              signal,
            )
          ).items,
  });
}

export function useMyLearning(me: Me | null) {
  return useQuery({
    queryKey: ['my-learning', me?.id],
    queryFn: () => call(() => api.GET('/api/v1/me/learning')),
    enabled: Boolean(me),
  });
}

/** 课程封面没上传时，按方向用日场插画 */
const TRACK_ART: Record<string, string> = {
  MARCHING: '/art/courses/brass.webp',
  PERCUSSION: '/art/courses/percussion.webp',
  COLOR_GUARD: '/art/courses/guard.webp',
  DRILL_DESIGN: '/editions/2a84f70/art/courses/conducting.webp',
};

export function courseArt(course: Pick<CourseCard, 'cover' | 'track'>): string {
  return course.cover?.url ?? TRACK_ART[course.track.code] ?? TRACK_ART.MARCHING!;
}

/** 方向的声部色：打击乐朱红、铜管藤黄、旗舞石青、编导石绿 */
export const TRACK_TONE: Record<string, string> = {
  MARCHING: 'var(--color-teng-text)',
  PERCUSSION: 'var(--color-zhu)',
  COLOR_GUARD: 'var(--color-qing)',
  DRILL_DESIGN: 'var(--color-lv)',
};

export const LEVEL_LABEL: Record<CourseCard['level'], string> = {
  BEGINNER: '初级',
  INTERMEDIATE: '中级',
  ADVANCED: '高级',
};

type Access = NonNullable<CourseCard['learning']>['access'];
export const ACCESS_LABEL: Record<Access, string> = {
  FREE: '免费',
  LOGIN: '登录后免费',
  MEMBER: '会员',
  PAID: '付费',
  GROUP: '团体开通',
};

export function courseAccess(course: CourseCard): Access {
  return course.learning?.access ?? course.access;
}

export function minutes(sec: number | null | undefined): string {
  if (!sec) return '';
  if (sec < 60) return String(sec) + ' 秒';
  if (sec < 600 && sec % 60) return Math.floor(sec / 60) + ' 分 ' + (sec % 60) + ' 秒';
  const m = Math.max(1, Math.round(sec / 60));
  return m >= 60
    ? `${Math.floor(m / 60)} 小时 ${m % 60 ? `${m % 60} 分` : ''}`.trim()
    : `${m} 分钟`;
}

/** 按小时给问候语：<5 夜深了、<11 早上好、<13 中午好、<18 下午好、其余晚上好 */
export function greetingForHour(hour: number): string {
  if (hour < 5) return '夜深了';
  if (hour < 11) return '早上好';
  if (hour < 13) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

export function greeting(now = new Date()): string {
  return greetingForHour(now.getHours());
}

const noopSubscribe = () => () => {};
const greetingNow = () => greetingForHour(new Date().getHours());
const neutralGreeting = () => '你好';

/** 服务端渲染中性的“你好”，浏览器挂载后按用户本地时间问候，避免容器时区与用户时区不同造成水合报错 */
export function useGreeting(): string {
  return useSyncExternalStore(noopSubscribe, greetingNow, neutralGreeting);
}

/** 声部代码给人看（四个声部：打击乐、铜管、旗舞、指挥；学习营按行进、打击乐等方向开班） */
const SECTION_NAME: Record<string, string> = {
  GENERAL: '综合',
  MARCHING: '行进',
  PERCUSSION: '打击乐',
  DRUM: '打击乐',
  DRUMLINE: '打击乐',
  BRASS: '铜管',
  WOODWIND: '木管',
  BRASS_WOODWIND: '铜管与木管',
  GUARD: '旗舞',
  COLOR_GUARD: '旗舞',
  CONDUCTOR: '指挥',
  CONDUCTING: '指挥',
  MARCHER: '基础步法',
  DRUM_MAJOR: '指挥',
  PIT: '前场打击乐',
  FRONT_ENSEMBLE: '前场打击乐',
  BATTERY: '行进打击乐',
};

export function sectionLabel(code: string | null | undefined): string {
  if (!code) return '';
  return SECTION_NAME[code.toUpperCase()] ?? code;
}
