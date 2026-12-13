/** 列表、详情、登录都只携带合法分类和页码，返回时以活动区为锚点。 */
export function activityListQuery(
  category?: string | string[],
  page?: string | string[],
  channel?: string | string[],
) {
  const query: Record<string, string> = {};
  if (channel === 'NEWS') query.channel = channel;
  if (typeof category === 'string' && /^[\w-]{1,64}$/.test(category)) query.category = category;
  if (typeof page === 'string' && /^[1-9]\d{0,4}$/.test(page) && page !== '1') query.page = page;
  return query;
}

export function activityListHref(query: Record<string, string>) {
  return { pathname: '/learning' as const, query, hash: '#activities' };
}
