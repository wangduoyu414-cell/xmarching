import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, Matches } from 'class-validator';
import { PublicContentQueryDto } from '../content/shared.dto';
import { TeamRefDto, WorkCardDto, WorkSeasonDto } from '../review/review.dto';
export class RankingQueryDto extends PublicContentQueryDto {
  @ApiProperty({ enum: ['POPULAR', 'LIKES', 'OFFICIAL'] })
  @IsIn(['POPULAR', 'LIKES', 'OFFICIAL'])
  type!: 'POPULAR' | 'LIKES' | 'OFFICIAL';
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) campaignId?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) seasonId?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Za-z0-9_-]{1,30}$/) division?: string;
}
export class RankingCampaignDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() phase!: string;
}
export class RankingDivisionDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}
export class RankingEntryDto {
  @ApiProperty({ type: 'integer' }) rank!: number;
  @ApiPropertyOptional({ type: WorkCardDto }) work?: WorkCardDto;
  @ApiPropertyOptional({ type: TeamRefDto }) team?: TeamRefDto;
  @ApiPropertyOptional({ type: 'integer' }) voteCount?: number;
  @ApiPropertyOptional({ type: 'integer' }) likeCount?: number;
  @ApiPropertyOptional() latestScore?: number;
  @ApiPropertyOptional() avgLast3?: number;
  @ApiPropertyOptional({ type: 'integer' }) eventsCount?: number;
}
export class RankingViewDto {
  @ApiProperty({ enum: ['POPULAR', 'LIKES', 'OFFICIAL'] }) type!: string;
  @ApiPropertyOptional({
    enum: ['LATEST', 'AVG_LAST_3'],
    description: 'OFFICIAL only. Ranks and ties use latestScore or avgLast3 respectively.',
  })
  officialSortBy?: 'LATEST' | 'AVG_LAST_3';
  @ApiProperty({ type: RankingCampaignDto, nullable: true }) campaign!: RankingCampaignDto | null;
  @ApiProperty({ type: WorkSeasonDto, nullable: true }) season!: WorkSeasonDto | null;
  @ApiProperty({ type: RankingDivisionDto, nullable: true }) division!: RankingDivisionDto | null;
  @ApiProperty({ type: [RankingEntryDto] }) entries!: RankingEntryDto[];
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}
