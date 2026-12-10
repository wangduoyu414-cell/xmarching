import { Injectable } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { Principal } from '../auth/sessions';
import { GraphAccess } from './graph-access';
import { beijingDay, fallbackSeasonYear } from './metrics';
export class CommercialRetentionQueryDto {
  @ApiPropertyOptional({ type: 'integer', minimum: 2000, maximum: 2200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2200)
  year?: number;
}
export class CommercialRetentionRowDto {
  @ApiProperty() cohortWeek!: string;
  @ApiProperty() exposed!: boolean;
  @ApiProperty() day!: number;
  @ApiProperty() users!: number;
  @ApiProperty() returned!: number;
  @ApiProperty() rate!: number;
}
export class CommercialRetentionDto {
  @ApiProperty() seasonYear!: number;
  @ApiProperty() offered!: number;
  @ApiProperty() shown!: number;
  @ApiProperty() hidden!: number;
  @ApiProperty() useful!: number;
  @ApiProperty() methodology!: string;
  @ApiProperty({ type: [CommercialRetentionRowDto] }) rows!: CommercialRetentionRowDto[];
}
@Injectable()
export class CommercialRetention {
  constructor(private readonly graph: GraphAccess) {}
  read(p: Principal, q: CommercialRetentionQueryDto) {
    return this.graph.run(
      p,
      async (tx) => {
        await this.graph.feature(tx, 'analytics');
        const year =
          q.year ??
          (await tx.season.findFirst({ where: { isCurrent: true, deletedAt: null } }))?.year ??
          fallbackSeasonYear(beijingDay());
        const now = new Date();
        // First adult browse per season; exposure fixed in the first 24 hours, not future exposure.
        const rows = await tx.$queryRaw<
          { cohortWeek: string; exposed: number; day: number; users: bigint; returned: bigint }[]
        >`
      WITH first_visit AS (
        SELECT b.user_id, MIN(b.created_at) AS first_at FROM commercial_browses b
        JOIN users u ON u.id=b.user_id WHERE b.season_year=${year} AND u.status='ACTIVE' AND u.is_minor=0 GROUP BY b.user_id
      ), cohorts AS (
        SELECT f.*, DATE_FORMAT(DATE_SUB(DATE_ADD(f.first_at,INTERVAL 8 HOUR),INTERVAL WEEKDAY(DATE_ADD(f.first_at,INTERVAL 8 HOUR)) DAY),'%Y-%m-%d') AS week,
        EXISTS(SELECT 1 FROM commercial_deliveries d WHERE d.user_id=f.user_id AND d.shown_at>=f.first_at AND d.shown_at<DATE_ADD(f.first_at,INTERVAL 1 DAY)) AS exposed FROM first_visit f
      ), windows AS (SELECT 7 AS day UNION ALL SELECT 30)
      SELECT c.week AS cohortWeek,c.exposed,w.day,COUNT(*) AS users,
      SUM(EXISTS(SELECT 1 FROM commercial_browses b WHERE b.user_id=c.user_id AND b.created_at>=TIMESTAMPADD(DAY,w.day,c.first_at) AND b.created_at<TIMESTAMPADD(DAY,w.day+1,c.first_at)) OR
      EXISTS(SELECT 1 FROM activity_events a WHERE a.user_id=c.user_id AND a.origin='SERVER' AND a.at>=TIMESTAMPADD(DAY,w.day,c.first_at) AND a.at<TIMESTAMPADD(DAY,w.day+1,c.first_at))) AS returned
      FROM cohorts c CROSS JOIN windows w WHERE TIMESTAMPADD(DAY,w.day+1,c.first_at)<=${now} GROUP BY c.week,c.exposed,w.day ORDER BY c.week,w.day,c.exposed`;
        const [counts] = await tx.$queryRaw<
          { offered: bigint; shown: bigint; hidden: bigint; useful: bigint }[]
        >`SELECT COUNT(*) AS offered,COUNT(d.shown_at) AS shown,COALESCE(SUM(d.feedback='HIDE'),0) AS hidden,COALESCE(SUM(d.feedback='USEFUL'),0) AS useful FROM commercial_deliveries d JOIN commercial_browses b ON b.id=d.browse_id WHERE b.season_year=${year}`;
        return {
          seasonYear: year,
          offered: Number(counts.offered),
          shown: Number(counts.shown),
          hidden: Number(counts.hidden),
          useful: Number(counts.useful),
          methodology:
            '同赛季、首次成年浏览所在北京自然周分组；首次浏览后 24 小时内有实际展示为看过组。仅纳入完整经过第 7/30 天窗口的账号，回访为该 24 小时内服务端浏览或业务行为。下发不等于展示；观察性对比，非随机实验，不能推断因果。',
          rows: rows.map((r) => ({
            ...r,
            exposed: !!r.exposed,
            day: Number(r.day),
            users: Number(r.users),
            returned: Number(r.returned),
            rate: Number(r.users)
              ? Math.round((Number(r.returned) / Number(r.users)) * 10000) / 100
              : 0,
          })),
        };
      },
      'ecosystem_operations',
      false,
      'analytics',
    );
  }
}
