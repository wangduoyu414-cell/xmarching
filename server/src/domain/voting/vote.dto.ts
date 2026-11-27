import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import { CatalogInputDto, CatalogQueryDto } from '../content/catalog.dto';
import {
  AdminContentDto,
  ContentFileRefDto,
  I18nInfoDto,
  PublicContentQueryDto,
} from '../content/shared.dto';
import { ImageDto } from '../auth/user-response.dto';
import { TeamCardDto, WorkCardDto } from '../review/review.dto';
export const VOTE_PHASES = ['NOT_STARTED', 'ONGOING', 'ENDED'] as const;
export class VoteRulesDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 1000 })
  @IsInt()
  @Min(1)
  @Max(1000)
  votesPerUserPerDay!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 1000 })
  @IsInt()
  @Min(1)
  @Max(1000)
  maxVotesPerItemPerUserPerDay!: number;
  @ApiProperty() @IsBoolean() requirePhoneVerified!: boolean;
  @ApiProperty({ type: 'integer', nullable: true, minimum: 0, maximum: 1000 })
  @ValidateIf((_o, v) => v !== null)
  @IsInt()
  @Min(0)
  @Max(1000)
  captchaAfterVotes!: number | null;
  @ApiProperty({ enum: ['ALWAYS', 'AFTER_END', 'HIDDEN'] })
  @IsIn(['ALWAYS', 'AFTER_END', 'HIDDEN'])
  resultVisibility!: 'ALWAYS' | 'AFTER_END' | 'HIDDEN';
}
export class VoteCampaignInputDto extends CatalogInputDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  title!: Record<string, string>;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  @IsOptional()
  @IsObject()
  description?: Record<string, string> | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  seasonId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  coverFileId?: string | null;
  @ApiProperty({ type: String, format: 'date-time' })
  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  startAt!: string;
  @ApiProperty({ type: String, format: 'date-time' })
  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  endAt!: string;
  @ApiProperty({ type: VoteRulesDto })
  @IsObject()
  @ValidateNested()
  @Type(() => VoteRulesDto)
  rules!: VoteRulesDto;
}
export class VoteCampaignPatchDto extends PartialType(VoteCampaignInputDto, {
  skipNullProperties: false,
}) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
export class AdminVoteCampaignDto extends AdminContentDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) title!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  description!: Record<string, string> | null;
  @ApiProperty({ type: String, nullable: true }) seasonId!: string | null;
  @ApiProperty({ type: ContentFileRefDto, nullable: true }) coverFileId!: ContentFileRefDto | null;
  @ApiProperty({ type: String, format: 'date-time' }) startAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) endAt!: Date;
  @ApiProperty({ type: VoteRulesDto }) rules!: VoteRulesDto;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED', 'CANCELLED'] }) status!: string;
}
export class AdminVoteQueryDto extends CatalogQueryDto {
  @ApiPropertyOptional({ enum: ['DRAFT', 'PUBLISHED', 'CANCELLED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'PUBLISHED', 'CANCELLED'])
  status?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) seasonId?: string;
}
export class VoteItemInputDto {
  @ApiPropertyOptional({ description: '候选作品；与 teamId 二选一' })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  workId?: string;
  @ApiPropertyOptional({ description: '候选队伍；与 workId 二选一' })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  teamId?: string;
  @ApiPropertyOptional({ type: 'integer' })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  sort?: number;
}
export class VoteItemPatchDto extends PartialType(VoteItemInputDto, {
  skipNullProperties: false,
}) {}
export class AdminVoteItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() campaignId!: string;
  @ApiProperty({ type: String, nullable: true }) workId!: string | null;
  @ApiProperty({ type: String, nullable: true }) teamId!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty({ type: 'integer' }) sort!: number;
  @ApiProperty({ type: 'integer' }) voteCount!: number;
  @ApiProperty({ type: 'integer', description: '当前待复核（FLAGGED）票数' }) flaggedCount!: number;
}
export class PublicVotesQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional({ enum: VOTE_PHASES })
  @IsOptional()
  @IsIn(VOTE_PHASES)
  phase?: (typeof VOTE_PHASES)[number];
}
export class VoteCampaignCardDto extends I18nInfoDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) cover!: ImageDto | null;
  @ApiProperty({ type: String, format: 'date-time' }) startAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) endAt!: Date;
  @ApiProperty({ enum: VOTE_PHASES }) phase!: string;
}
export class MyVotesDto {
  @ApiProperty({ type: 'integer' }) votesToday!: number;
  @ApiProperty({ type: 'integer' }) remainingToday!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' } }) perItem!: Record<
    string,
    number
  >;
  @ApiProperty() captchaRequired!: boolean;
}
export class VoteCandidateDto {
  @ApiProperty() itemId!: string;
  @ApiProperty({ type: WorkCardDto, nullable: true }) work!: WorkCardDto | null;
  @ApiProperty({ type: TeamCardDto, nullable: true }) team!: TeamCardDto | null;
  @ApiProperty({ type: 'integer', nullable: true }) voteCount!: number | null;
  @ApiProperty({ type: 'integer', nullable: true }) rank!: number | null;
}
export class VoteCampaignViewDto extends VoteCampaignCardDto {
  @ApiProperty() description!: string;
  @ApiProperty({ type: VoteRulesDto }) rules!: VoteRulesDto;
  @ApiProperty({ type: [VoteCandidateDto] }) items!: VoteCandidateDto[];
  @ApiProperty({ type: MyVotesDto, nullable: true }) my!: MyVotesDto | null;
}
export class VoteInputDto {
  @ApiProperty() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) itemId!: string;
  @ApiPropertyOptional({ maxLength: 2048 })
  @IsOptional()
  @IsString()
  @Length(1, 2048)
  captchaTicket?: string;
}
export class VoteResultDto {
  @ApiProperty() itemId!: string;
  @ApiProperty({ type: 'integer', nullable: true }) voteCount!: number | null;
  @ApiProperty({ type: 'integer' }) myVotesToday!: number;
  @ApiProperty({ type: 'integer' }) remainingToday!: number;
  @ApiProperty() captchaRequired!: boolean;
}
export class VoteRecordsQueryDto extends CatalogQueryDto {
  @ApiPropertyOptional({ enum: ['VALID', 'FLAGGED', 'INVALIDATED'] })
  @IsOptional()
  @IsIn(['VALID', 'FLAGGED', 'INVALIDATED'])
  status?: 'VALID' | 'FLAGGED' | 'INVALIDATED';
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) itemId?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) userId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(45) ip?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) deviceId?: string;
  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;
}
export class AdminVoteRecordDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty() campaignId!: string;
  @ApiProperty() itemId!: string;
  @ApiProperty() userId!: string;
  @ApiProperty({ format: 'date' }) voteDate!: string;
  @ApiProperty({ type: String, nullable: true }) ip!: string | null;
  @ApiProperty({ type: String, nullable: true }) deviceId!: string | null;
  @ApiProperty({ type: String, nullable: true }) ua!: string | null;
  @ApiProperty({ enum: ['VALID', 'FLAGGED', 'INVALIDATED'] }) status!: string;
  @ApiProperty({ type: String, nullable: true }) flagReason!: string | null;
  @ApiProperty({ type: String, nullable: true }) reviewedBy!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) reviewedAt!: Date | null;
}
export class VoteModerationDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ArrayUnique()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/, { each: true })
  ids!: string[];
}
export class VoteFlagDto extends VoteModerationDto {
  @ApiProperty() @IsString() @Length(1, 100) reason!: string;
}
export class VoteAffectedDto {
  @ApiProperty({ type: 'integer' }) affected!: number;
}
export class VoteStatItemDto {
  @ApiProperty() itemId!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    description: '作品标题或队伍名称',
  })
  workTitle!: Record<string, string>;
  @ApiProperty({ enum: ['WORK', 'TEAM'] }) targetType!: string;
  @ApiProperty({ type: 'integer' }) voteCount!: number;
  @ApiProperty({ type: 'integer', description: '当前待复核（FLAGGED）票数' }) flaggedCount!: number;
}
export class VoteStatsDto {
  @ApiProperty({ type: [VoteStatItemDto] }) items!: VoteStatItemDto[];
  @ApiProperty({ type: 'integer' }) totalValid!: number;
  @ApiProperty({ type: 'integer', description: '活动内当前待复核（FLAGGED）票数合计' })
  totalFlagged!: number;
  @ApiProperty({ type: 'integer' }) uniqueVoters!: number;
}
export class VoteImportTeamsResultDto {
  @ApiProperty({ type: 'integer', description: '新增的候选队伍数' }) created!: number;
  @ApiProperty({ type: 'integer', description: '已是候选、未重复添加的队伍数' }) existing!: number;
  @ApiProperty({ type: 'integer', description: '队伍档案未发布而跳过的数量' }) skipped!: number;
}
