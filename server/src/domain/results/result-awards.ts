/**
 * 奖项分档。国内赛事多数按“金/银/铜奖”分档颁发（一档可以有多支队伍），名次 place 仍然保留。
 * SPECIAL 用于单项奖、最佳视觉等，具体名称写在 awardLabel 里。
 */
export const RESULT_AWARDS = ['GOLD', 'SILVER', 'BRONZE', 'EXCELLENCE', 'SPECIAL'] as const;
export type ResultAward = (typeof RESULT_AWARDS)[number];
