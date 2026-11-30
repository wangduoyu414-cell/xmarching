import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ImageDto } from '../auth/user-response.dto';

export const FEED_TYPES = [
  'QUESTION',
  'SHOW',
  'RESULT',
  'OPPORTUNITY',
  'GEAR',
  'CARD',
  'CLINIC',
] as const;
export type FeedType = (typeof FEED_TYPES)[number];
export class ContentFeedQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) browseId?: string;
  @ApiPropertyOptional({
    description:
      'Restricts natural content to questions in this visible space; also supplies commercial context.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  spaceCode?: string;
  @ApiPropertyOptional({
    description:
      'Section filter for questions, knowledge, gear and clinics; unclassified content is excluded.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sectionCode?: string;
  @ApiPropertyOptional({ enum: ['recommended', 'latest', 'following'], default: 'recommended' })
  @IsIn(['recommended', 'latest', 'following'])
  tab: 'recommended' | 'latest' | 'following' = 'recommended';
  @ApiPropertyOptional({ enum: FEED_TYPES }) @IsOptional() @IsIn(FEED_TYPES) type?: FeedType;
  @ApiPropertyOptional({
    description:
      'Opaque context-bound cursor. Recommended browsing is capped at 40 candidates per type; cursor expires after 10 minutes, then restart without cursor/browseId.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  cursor?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) lang?: string;
  @ApiPropertyOptional({ type: 'integer', default: 20, minimum: 1, maximum: 50 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize = 20;
}
export class FeedAuthorDto {
  @ApiProperty() displayName!: string;
  @ApiProperty({ type: String, nullable: true }) persona!: string | null;
  @ApiProperty() verified!: boolean;
  @ApiProperty({ type: String, nullable: true }) sectionCode!: string | null;
}
export class TopAnswerDto {
  @ApiProperty() excerpt!: string;
  @ApiProperty() displayName!: string;
  @ApiProperty({ type: String, nullable: true }) persona!: string | null;
  @ApiProperty() verified!: boolean;
  @ApiProperty() accepted!: boolean;
  @ApiProperty({ type: 'integer', minimum: 0 }) usefulCount!: number;
}
export class FeedCoverDto extends ImageDto {
  @ApiProperty({ enum: ['IMAGE', 'VIDEO'] }) kind!: 'IMAGE' | 'VIDEO';
  @ApiProperty({ type: Number, nullable: true }) durationSeconds!: number | null;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) expiresAt?: string;
}
export class FeedStatsDto {
  @ApiProperty({ type: 'integer', minimum: 0 }) answers!: number;
  @ApiProperty({ type: 'integer', minimum: 0 }) useful!: number;
  @ApiProperty({ type: 'integer', nullable: true, description: '无浏览计数来源时为 null' }) views!:
    number | null;
}
export class FeedCommercialDto {
  @ApiProperty({ enum: ['BRAND', 'SPONSORED'] }) kind!: 'BRAND' | 'SPONSORED';
  @ApiProperty() orgName!: string;
  @ApiProperty() orgSlug!: string;
  @ApiProperty() deliveryId!: string;
}
export class CommercialFeedbackDto {
  @ApiProperty({ enum: ['IMPRESSION', 'HIDE', 'USEFUL'] })
  @IsIn(['IMPRESSION', 'HIDE', 'USEFUL'])
  action!: 'IMPRESSION' | 'HIDE' | 'USEFUL';
}
export class ContentFeedItemDto {
  @ApiProperty({ type: FeedCommercialDto, nullable: true }) commercial!: FeedCommercialDto | null;
  @ApiProperty({ enum: [...FEED_TYPES, 'COMMERCIAL'] }) type!: FeedType | 'COMMERCIAL';
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() excerpt!: string;
  @ApiProperty({ type: () => FeedCoverDto, nullable: true }) cover!: FeedCoverDto | null;
  @ApiProperty({ type: () => FeedAuthorDto, nullable: true }) author!: FeedAuthorDto | null;
  @ApiProperty({ type: () => FeedStatsDto }) stats!: FeedStatsDto;
  @ApiProperty({ type: () => TopAnswerDto, nullable: true }) topAnswer!: TopAnswerDto | null;
  @ApiProperty() webHref!: string;
  @ApiProperty({ description: '有学堂详情则直达，否则使用现有官网详情地址' }) learnHref!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}
export class ContentFeedDto {
  @ApiProperty({ type: String, nullable: true }) browseId!: string | null;
  @ApiProperty({ type: () => ContentFeedItemDto, isArray: true }) items!: ContentFeedItemDto[];
  @ApiProperty() hasMore!: boolean;
  @ApiProperty({ type: String, nullable: true }) nextCursor!: string | null;
}
