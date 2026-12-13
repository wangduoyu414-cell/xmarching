import { useQuery } from '@tanstack/react-query';
import { api, call } from './client';

/** 年度故事与履历共用本人选中的一年，不能串用乐团、其他账号或其他年份的回顾。 */
export function useAnnualReview(userId: string, year: number) {
  return useQuery({
    queryKey: ['annual-review', year, userId],
    queryFn: async ({ signal }) => {
      const review = await call(() =>
        api.GET('/api/v1/me/annual-reviews/{year}', {
          params: { path: { year: String(year) } },
          signal,
        }),
      );
      if (review.subjectType !== 'USER' || review.subjectId !== userId || review.year !== year)
        throw new Error('这份年度回顾与当前账号或年份不符。');
      return review;
    },
    gcTime: 0,
    retry: false,
  });
}
