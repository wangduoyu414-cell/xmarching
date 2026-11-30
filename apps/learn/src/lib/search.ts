/** 学堂能搜的七类（FR-51 scope=learn）；服务端页面也要用，所以不放在客户端组件里 */
export const SEARCH_TYPES = [
  'COURSE',
  'LESSON',
  'QUESTION',
  'TEAM',
  'PERSON',
  'ORG',
  'GEAR',
] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];
