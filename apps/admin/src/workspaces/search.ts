import type { Bilingual } from '../i18n';
import type { Workspace } from './navigation';

export const workspaceLabels: Record<string, Bilingual> = {
  '/about/leaders': ['中国区人物与任职', 'Regional appointments'],
  '/learning/access': ['学习权益与订单', 'Learning access and orders'],
};

const terms: Record<string, string> = {
  '/settings/files': '上传 图片 文件 批量 二维码 PDF upload photos images documents',
  '/review/results': '成绩导入 发榜 更正 评分 Excel scores results standings',
  '/events/registrations': '报名审核 参赛名单 缴费 队伍 roster payment entries',
  '/learning/homework': '批改 老师 作业 评语 点评 assignment grading feedback',
  '/learning/attendance': '签到 考勤 点名 check-in attendance',
  '/learning/workshop': '课时 编排 教学 lessons curriculum',
  '/content/daily': '图文 审核 发布 改稿 内容维护 publish reviews',
  '/orders': '订单 发货 物流 收款 shipping delivery payment',
};

export function workspaceMatches(groups: Workspace[], query: string) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return groups.flatMap((group) =>
    group.items.flatMap((item) => {
      const name = workspaceLabels[item.path] ?? item.name;
      const text = [...name, ...item.name, ...group.name, item.path, terms[item.path]]
        .join(' ')
        .toLowerCase();
      if (!words.every((word) => text.includes(word))) return [];
      return [{ path: item.path, name, section: group.name }];
    }),
  );
}
