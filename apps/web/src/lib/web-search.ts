import type { SearchType } from './types';

export const WEB_SEARCH_TYPES = [
  'EVENT',
  'TEAM',
  'SHOW',
  'PERSON',
  'ORG',
  'ARTICLE',
  'PRODUCT',
  'EXPERT',
] as const satisfies readonly SearchType[];
const ACADEMY_ONLY = [
  'QUESTION',
  'COURSE',
  'LESSON',
  'GEAR',
] as const satisfies readonly SearchType[];

export function searchOptions(q: string, requestedType: string, requestedPage: string) {
  const type = WEB_SEARCH_TYPES.find((item) => item === requestedType);
  const academyType = ACADEMY_ONLY.find((item) => item === requestedType);
  const page = Number(requestedPage);
  const academyQuery = new URLSearchParams({ q });
  if (academyType) academyQuery.set('type', academyType);
  return {
    type,
    academyType,
    academyHref: '/learn/search?' + academyQuery,
    page: type && Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}
