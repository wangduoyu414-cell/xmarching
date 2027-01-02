import { ApiError, type Schemas } from '@xmarching/api-types';
import type { Workspace } from '@xmarching/community-ui/workspace';

export type Scene = Schemas['AssistanceCatalogDto']['scenes'][number];
export type Row = Schemas['AssistanceRowDto'];
export type Result = Schemas['AssistanceReceiptDto'];
export type Batch = { job: Workspace; rows: Row[] };
export const tasks: Record<Scene, [string, string, string]> = {
  article: ['新闻摘要', '为已发布的新闻批量改稿', '/articles/list'],
  event: ['赛事摘要', '修改赛事介绍，保留原报名设置', '/events/list'],
  schedule: ['赛程编排', '检查赛期、场次与转场时间', '/events/list'],
  registration: ['报名初审', '核对组别、人数和邀请函申请', '/events/registrations'],
  result: ['成绩复核', '整理名次、总分和公示状态', '/review/results'],
  course: ['课程资料', '检查课程封面、教师和开课准备', '/learning/courses'],
  camp: ['学习营招生', '核对入营人数和剩余名额', '/learning/camps'],
  enrollment: ['学员名册', '整理入营记录与班级变更', '/learning/enrollments'],
  homework: ['作业安排', '核对截止时间和提交要求', '/learning/homework'],
  review: ['批改安排', '按提交次数整理待复核作业', '/learning/homework'],
  live: ['直播排课', '检查时间和开播准备', '/ecosystem/live'],
  attendance: ['课堂考勤', '核对签到与在场时长', '/learning/attendance'],
  membership: ['会员与权益', '核对申请、有效期和等级变更', '/members/memberships'],
  product: ['商品资料', '检查展示图和销售状态', '/shop/products'],
  message: ['留言跟进', '整理回复进度和后续事项', '/messages'],
  order: ['订单履约', '核对收款、发货和退款进度', '/orders'],
  drive: ['云盘扩容', '核对有效期和异常重试', '/orders'],
  finance: ['对账与退款预审', '按回执状态整理需人工核对的交易', '/revenue'],
  report: ['运营日报', '汇总新增账号、报名、订单和待办', '/dashboard'],
};
export const categories: [string, Scene[]][] = [
  ['日常运营', ['report', 'message', 'membership']],
  ['官网内容', ['article', 'product']],
  ['赛事', ['event', 'schedule', 'registration', 'result']],
  ['教学', ['course', 'camp', 'enrollment', 'homework', 'review', 'live', 'attendance']],
  ['订单与财务', ['order', 'drive', 'finance']],
];
export const isCopy = (scene: Scene) => scene === 'event' || scene === 'article';
export function createBatch(
  work: Scene,
  rows: Row[],
  receipt: Schemas['AssistanceBatchDto'],
): Batch {
  const items = rows.map((record, i) => ({
    row: i + 1,
    position: work + '-' + (i + 1),
    version: 1,
    kind: 'text' as const,
    max: 600,
    label: record.fact,
    text: isCopy(work) ? record.text : '',
  }));
  return {
    rows,
    job: { schema: 'xmarching.workspace.v1', work, locale: 'zh-CN', ...receipt, items },
  };
}
export function problem(err: unknown) {
  if (err instanceof Error && err.message === 'ACCOUNT_CHANGED')
    return '当前账号已变化，请关闭助手后重新选择。';
  if (err instanceof ApiError) {
    if (err.status === 403 || err.status === 401) return '权限或登录状态已变化。请重新打开助手。';
    if (err.status === 409) return '资料或批次已变化。请返回列表刷新后重新选择。';
    if (err.status === 400) return '请核对每行内容及原稿状态，去掉换行、特殊符号和重复条目。';
  }
  return '未能确认结果。请检查网络后重试，或刷新列表核对回执。';
}
export function valid(text: string, original: string) {
  return (
    !!text.trim() &&
    text.trim() !== original &&
    text.length <= 600 &&
    !/[<>\p{Cc}\p{Cf}]/u.test(text)
  );
}
export function exportReport(scene: Scene, rows: Row[], values: Record<number, string>) {
  const title = tasks[scene][0];
  const body = rows
    .map((r, i) => [String(i + 1) + '. ' + r.fact, values[i + 1] || r.suggestion].join('\n'))
    .join('\n\n');
  const url = URL.createObjectURL(
    new Blob(
      [title + ' · 已选 ' + rows.length + ' 项\n' + new Date().toISOString() + '\n\n' + body],
      { type: 'text/plain;charset=utf-8' },
    ),
  );
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = title + '.txt';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
