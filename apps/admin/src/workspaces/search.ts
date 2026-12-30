import type { Bilingual } from '../i18n';
import { dailyGroups } from '../pages/dailyWorkspace';
import type { Workspace } from './navigation';

export const workspaceLabels: Record<string, Bilingual> = {
  '/about/leaders': ['中国区人物与任职', 'Regional appointments'],
  '/learning/access': ['学习权益与订单', 'Learning access and orders'],
};

const terms: Record<string, string> = {
  '/display/banners': '首页轮播 首图 carousel',
  '/display/partners': '合作方 Logo 合作伙伴 赞助商 logo',
  '/about/stats': '统计数字 stats',
  '/revenue':
    '商品与订单 对账 退款 收款 流水 发生日 收款日 导出 订单与营收 账单 ledger refund reconciliation export',
  '/ecosystem/checklists': '赛期清单 赛季清单 前置项 模板 checklist',
  '/ecosystem/live': '直播课 直播课表 排课 开播 上课 live class schedule',
  '/learning/enrollments': '研学 培训 活动报名 退费 核销',
  '/settings/files': '上传 图片 文件 批量 二维码 PDF upload photos images documents',
  '/review/results': '成绩导入 发榜 更正 评分 Excel scores results standings',
  '/events/registrations':
    '报名审核 参赛名单 缴费 队伍 线下收款 退款 补办清单 roster payment entries refund',
  '/learning/homework': '批改 老师 作业 评语 点评 assignment grading feedback',
  '/learning/attendance': '签到 考勤 点名 check-in attendance',
  '/learning/workshop': '课时 编排 教学 lessons curriculum',
  '/content/daily': '内容维护 内容编辑 daily editing',
  '/shop/categories': '商品与订单',
  '/shop/products': '商品与订单',
  '/orders': '商品与订单 订单与营收 订单 发货 物流 收款 售后 退款 shipping delivery payment refund',
};

const dailyTerms: Record<string, string> = {
  banners: '首页轮播 carousel',
  partners: '合作方 Logo 合作伙伴',
  'about-stats': '统计数字 stats',
  'web-review': '预览 发布 官网审核 publish',
  'news-review': '文章审核 新闻审核 资讯审核 reviews',
  'event-review': '赛事审核',
  'base-photos': '基地照片',
  social: '社交媒体 二维码',
  service: '咨询 客服二维码',
};
type Can = (key: string) => boolean;
export function workspaceMatches(groups: Workspace[], query: string, can: Can) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (...values: string[]) => {
    const text = values.join(' ').toLowerCase();
    return words.every((word) => text.includes(word));
  };
  const pages = groups.flatMap((group) =>
    group.items.flatMap((item) => {
      const name = workspaceLabels[item.path] ?? item.name;
      if (!matches(...name, ...item.name, ...group.name, item.path, terms[item.path] ?? ''))
        return [];
      return [{ path: item.path, name, section: group.name }];
    }),
  );
  if (
    !words.length ||
    !groups.some((group) => group.items.some((item) => item.path === '/content/daily'))
  )
    return pages;
  const revise = can('article:content') || can('article:write');
  const shortcuts = dailyGroups(can).flatMap((group) =>
    group.items.flatMap((item) => {
      if (item.href) return [];
      const article = item.key === 'article';
      const action = article && revise ? '批量改稿 改稿回执 桌面助手 授权助手 revisions' : '';
      const publishing =
        article && can('article:publish') ? '学习营展示位置 重新同步 camp examples' : '';
      if (
        !matches(
          ...item.label,
          ...group.label,
          dailyTerms[item.key] ?? '',
          article ? '新闻 资讯' : '',
          action,
          publishing,
        )
      )
        return [];
      const section: Bilingual = ['日常编辑 · ' + group.label[0], 'Daily · ' + group.label[1]];
      const name: Bilingual = pages.some((page) => page.name[0] === item.label[0])
        ? ['编辑' + item.label[0], 'Edit ' + item.label[1]]
        : item.label;
      return [{ path: '/content/daily?tab=' + item.key, name, section }];
    }),
  );
  return [...pages, ...shortcuts];
}
