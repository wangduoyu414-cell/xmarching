import { defineRouting } from 'next-intl/routing';
import { chinesePrefixes } from './prefixes';

/**
 * 首批启用的 8 种语言（后端执行计划 README D3）。
 * 新增语言时要同时补界面文案 messages/{locale}.json；后台停用的语言不会出现在切换菜单里。
 */
export const routing = defineRouting({
  locales: ['zh-CN', 'en', 'zh-TW', 'ja', 'ko', 'es', 'fr', 'de'],
  defaultLocale: 'zh-CN',
  // 路径一律小写：/zh-cn/、/zh-tw/、/en/（协作文档 §5.4）
  localePrefix: { mode: 'always', prefixes: chinesePrefixes },
});

export type AppLocale = (typeof routing.locales)[number];
