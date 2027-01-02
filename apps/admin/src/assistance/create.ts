import { ApiError, type Schemas } from '@xmarching/api-types';
import { valid } from './model';

export type Kind = 'article' | 'course' | 'event';
export type Template =
  | {
      kind: 'article';
      categoryCode: string;
    }
  | {
      kind: 'course';
      track: string;
      level: Schemas['CourseInputDto']['level'];
    }
  | {
      kind: 'event';
      seasonId: string;
      timezone: string;
      country: string;
      city: Record<string, string>;
    };
export type DraftRow = {
  slug: string;
  title: string;
  text: string;
  startAt?: string;
  endAt?: string;
};

function time(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(Z|[+-]\d{2}:\d{2})$/.test(value)) return false;
  const date = Date.parse(value.slice(0, 16) + 'Z');
  return (
    Number.isFinite(date) &&
    new Date(date).toISOString().slice(0, 16) === value.slice(0, 16) &&
    Number.isFinite(Date.parse(value))
  );
}
export function parseDrafts(kind: Kind, lines: string): DraftRow[] {
  const input = lines.trim().split(/\r?\n/);
  if (!lines.trim() || input.length > 20) throw new Error('每批可填写 1 至 20 行。');
  const seen = new Set<string>();
  return input.map((line, i) => {
    const fields = line.split(/\||\t/).map((s) => s.trim());
    const [slug, title, text = '', startAt, endAt] = fields;
    const row = '第 ' + (i + 1) + ' 行';
    if (
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
      slug.length < 3 ||
      slug.length > 80 ||
      seen.has(slug)
    )
      throw new Error(row + '的网址标识需唯一，使用 3 至 80 个小写字母、数字或连字符。');
    if (!title || !valid(title, '') || title.length > 160 || (text && !valid(text, '')))
      throw new Error(row + '需填写单行标题，标题最多 160 字，简述最多 600 字。');
    if (kind === 'event') {
      if (
        fields.length !== 5 ||
        !time(startAt) ||
        !time(endAt) ||
        Date.parse(endAt) <= Date.parse(startAt)
      )
        throw new Error(row + '请按示例填写带时区的起止时间，结束时间应晚于开始时间。');
    } else if (fields.length > 3) throw new Error(row + '最多填写三列。');
    seen.add(slug);
    return { slug, title, text, ...(kind === 'event' ? { startAt, endAt } : {}) };
  });
}
export function describeTemplate(t: Template) {
  switch (t.kind) {
    case 'article':
      return '沿用栏目 ' + t.categoryCode + '。简述作为首段正文，保持未置顶。';
    case 'course':
      return (
        '沿用参照课程的专业方向，难度为' +
        { BEGINNER: '初级', INTERMEDIATE: '中级', ADVANCED: '高级' }[t.level] +
        '。新课不复制教师、课时及付费权益。'
      );
    case 'event':
      return (
        '沿用赛季、' +
        (t.city['zh-CN'] || t.country) +
        ' 和时区 ' +
        t.timezone +
        '。按收录赛事建稿，发布前需核对主办方。单独填写赛期，暂不开放在线报名，不复制原场馆和费用。'
      );
  }
}
export function reason(e: unknown) {
  if (e instanceof Error && e.message === 'ACCOUNT_CHANGED')
    return '当前账号已变化，请关闭助手后重新选择。';
  if (e instanceof ApiError) {
    if (e.status === 403 || e.status === 401) return '登录或权限已变化，已停止';
    if (e.status === 409) return '清单或参照记录已变化，请在原列表按网址标识核对后重新建稿。';
    if (e.status === 400) return '字段校验未通过，请核对模板与内容';
  }
  return '未确认结果，请回列表按网址标识查询';
}
