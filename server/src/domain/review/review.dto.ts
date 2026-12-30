import { RESULT_AWARDS } from '../results/result-awards';
import { ApiProperty, ApiPropertyOptional, PartialType, OmitType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { CatalogInputDto, PublishedCatalogQueryDto, CatalogQueryDto } from '../content/catalog.dto';
import {
  AdminContentDto,
  ContentFileRefDto,
  ContentCountryDto,
  I18nInfoDto,
  PublicContentQueryDto,
} from '../content/shared.dto';
import { ImageDto } from '../auth/user-response.dto';
export const VIDEO_STATES = ['UPLOADING', 'TRANSCODING', 'READY', 'FAILED'] as const;
export class TeamSocialDto {
  @ApiProperty() @IsString() @Length(1, 50) platform!: string;
  @ApiProperty()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  url!: string;
}
export class TeamInputDto extends CatalogInputDto {
  @ApiProperty() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) @MaxLength(80) slug!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  logoFileId?: string | null;
  @ApiProperty() @Matches(/^[A-Z]{2}$/) country!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  city!: Record<string, string>;
  @ApiProperty({ enum: ['SCHOOL', 'COMMUNITY', 'PROFESSIONAL', 'OTHER'] })
  @IsIn(['SCHOOL', 'COMMUNITY', 'PROFESSIONAL', 'OTHER'])
  type!: string;
  @ApiPropertyOptional({ type: 'integer', nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(9999)
  foundedYear?: number | null;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  @IsOptional()
  @IsObject()
  intro?: Record<string, string> | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  website?: string | null;
  @ApiProperty({ type: [TeamSocialDto] })
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => TeamSocialDto)
  socials!: TeamSocialDto[];
}
export class TeamPatchDto extends PartialType(TeamInputDto, { skipNullProperties: false }) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
export class AdminTeamDto extends AdminContentDto {
  @ApiProperty() slug!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) name!: Record<
    string,
    string
  >;
  @ApiProperty({ type: ContentFileRefDto, nullable: true }) logoFileId!: ContentFileRefDto | null;
  @ApiProperty() country!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) city!: Record<
    string,
    string
  >;
  @ApiProperty({ enum: ['SCHOOL', 'COMMUNITY', 'PROFESSIONAL', 'OTHER'] }) type!: string;
  @ApiProperty({ type: 'integer', nullable: true }) foundedYear!: number | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  intro!: Record<string, string> | null;
  @ApiProperty({ type: String, nullable: true }) website!: string | null;
  @ApiProperty({ type: [TeamSocialDto] }) socials!: TeamSocialDto[];
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED'] }) status!: string;
}
export class TeamQueryDto extends PublishedCatalogQueryDto {
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Z]{2}$/) country?: string;
}
export class PublicTeamsQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Z]{2}$/) country?: string;
}
export class WorkInputDto extends CatalogInputDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  title!: Record<string, string>;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  teamId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  eventId?: string | null;
  @ApiProperty() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) seasonId!: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  @IsOptional()
  @IsObject()
  description?: Record<string, string> | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  coverFileId?: string | null;
  @ApiPropertyOptional({ type: Boolean, default: false })
  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  featured?: boolean;
}
export class WorkPatchDto extends PartialType(WorkInputDto, { skipNullProperties: false }) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
export class VideoInfoDto {
  @ApiProperty() provider!: string;
  @ApiProperty() videoId!: string;
  @ApiProperty({ enum: VIDEO_STATES }) status!: (typeof VIDEO_STATES)[number];
  @ApiProperty({ type: String, format: 'date-time' }) uploadStartedAt!: string;
  @ApiPropertyOptional({ type: Number }) durationSec?: number;
  @ApiPropertyOptional() snapshotUrl?: string;
}
export interface StoredVideo extends VideoInfoDto {
  pendingDeleteIds?: string[];
}
export class AdminWorkDto extends AdminContentDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) title!: Record<
    string,
    string
  >;
  @ApiProperty({ type: String, nullable: true }) teamId!: string | null;
  @ApiProperty({ type: String, nullable: true }) eventId!: string | null;
  @ApiProperty() seasonId!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  description!: Record<string, string> | null;
  @ApiProperty({ type: ContentFileRefDto, nullable: true }) coverFileId!: ContentFileRefDto | null;
  @ApiProperty({ type: VideoInfoDto, nullable: true }) video!: VideoInfoDto | null;
  @ApiProperty({ type: 'integer' }) likeCount!: number;
  @ApiProperty({ type: 'integer' }) favoriteCount!: number;
  @ApiProperty({ type: 'integer' }) viewCount!: number;
  @ApiProperty() featured!: boolean;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED', 'OFFLINE'] }) status!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) publishedAt!: string | null;
}
export class WorksQueryDto extends CatalogQueryDto {
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) seasonId?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) eventId?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) teamId?: string;
  @ApiPropertyOptional({ enum: ['DRAFT', 'PUBLISHED', 'OFFLINE'] })
  @IsOptional()
  @IsIn(['DRAFT', 'PUBLISHED', 'OFFLINE'])
  status?: string;
  @ApiPropertyOptional({ enum: VIDEO_STATES })
  @IsOptional()
  @IsIn(VIDEO_STATES)
  videoStatus?: string;
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  featured?: boolean;
}
export class PublicWorksQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) seasonId?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) eventId?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) teamId?: string;
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  featured?: boolean;
}
export class TeamRefDto {
  @ApiPropertyOptional({
    description:
      'False when the profile cannot be linked in this context, even if independently public',
  })
  publicProfile?: boolean;
  @ApiPropertyOptional() id?: string;
  @ApiPropertyOptional() slug?: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) logo!: ImageDto | null;
  @ApiPropertyOptional({ description: '所属国家或地区 ISO 3166-1 代码，用于显示旗帜' })
  countryCode?: string;
}
export class TeamCardDto extends I18nInfoDto {
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) logo!: ImageDto | null;
  @ApiProperty() countryCode!: string;
  @ApiProperty({ type: ContentCountryDto }) country!: ContentCountryDto;
  @ApiProperty() city!: string;
  @ApiProperty() type!: string;
}
export class WorkEventDto {
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
}
export class WorkSeasonDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: 'integer' }) year!: number;
  @ApiProperty() name!: string;
}
export class PublicShowRefDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) cover!: ImageDto | null;
}
export class WorkCardDto extends I18nInfoDto {
  @ApiPropertyOptional({ type: PublicShowRefDto }) show?: PublicShowRefDto;
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) cover!: ImageDto | null;
  @ApiProperty({ type: Number, nullable: true }) durationSec!: number | null;
  @ApiProperty({ type: TeamRefDto, nullable: true }) team!: TeamRefDto | null;
  @ApiProperty({ type: WorkEventDto, nullable: true }) event!: WorkEventDto | null;
  @ApiProperty({ type: WorkSeasonDto }) season!: WorkSeasonDto;
  @ApiProperty({ type: 'integer' }) likeCount!: number;
  @ApiProperty({ type: 'integer' }) favoriteCount!: number;
  @ApiProperty({ type: 'integer' }) viewCount!: number;
  @ApiProperty() featured!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) publishedAt!: string;
}
export class VideoPlayDto {
  @ApiProperty() hlsUrl!: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: Date;
}
export class WorkVoteDto {
  @ApiProperty() campaignId!: string;
  @ApiProperty() itemId!: string;
  @ApiProperty() phase!: string;
  @ApiProperty({ type: 'integer', nullable: true }) voteCount!: number | null;
}
export class WorkDetailDto extends WorkCardDto {
  @ApiProperty() description!: string;
  @ApiProperty({ type: VideoPlayDto, nullable: true }) play!: VideoPlayDto | null;
  @ApiProperty() liked!: boolean;
  @ApiProperty() favorited!: boolean;
  @ApiProperty({ type: [WorkVoteDto] }) votes!: WorkVoteDto[];
  @ApiProperty({ type: [String] }) availableLocales!: string[];
}
export class WorkPreviewDto extends OmitType(WorkDetailDto, ['publishedAt'] as const) {
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) publishedAt!: string | null;
}
export class TeamResultEventDto extends WorkEventDto {
  @ApiProperty({ type: String, format: 'date-time' }) startAt!: Date;
}
export class TeamResultDto {
  @ApiPropertyOptional({ type: PublicShowRefDto }) show?: PublicShowRefDto;
  @ApiProperty({ type: TeamResultEventDto }) event!: TeamResultEventDto;
  @ApiProperty({ type: String, nullable: true }) division!: string | null;
  @ApiProperty({ type: 'integer' }) place!: number;
  @ApiProperty() totalScore!: number;
  @ApiProperty({ type: String, nullable: true, enum: [...RESULT_AWARDS, null] }) award!:
    string | null;
  @ApiProperty({ description: '奖项名称（已按语言解析）' }) awardLabel!: string;
}
export class TeamVoteDto {
  @ApiProperty() campaignId!: string;
  @ApiProperty() campaignTitle!: string;
  @ApiProperty() itemId!: string;
  @ApiProperty() phase!: string;
  @ApiProperty({ type: 'integer', nullable: true }) voteCount!: number | null;
  @ApiProperty({ type: 'integer', nullable: true }) rank!: number | null;
}
export class TeamDetailDto extends TeamCardDto {
  @ApiProperty({
    enum: ['UNCLAIMED', 'CLAIMED'],
    description: '有当前有效 TEAM_ADMIN 时为 CLAIMED，不包含认领人身份',
  })
  claimStatus!: 'UNCLAIMED' | 'CLAIMED';
  @ApiProperty() intro!: string;
  @ApiProperty({ type: 'integer', nullable: true }) foundedYear!: number | null;
  @ApiProperty({ type: String, nullable: true }) website!: string | null;
  @ApiProperty({ type: [TeamSocialDto] }) socials!: TeamSocialDto[];
  @ApiProperty({ type: [WorkCardDto] }) works!: WorkCardDto[];
  @ApiProperty({ type: [TeamResultDto] }) results!: TeamResultDto[];
  @ApiProperty({ type: [TeamVoteDto], description: '队伍参加的人气投票' }) votes!: TeamVoteDto[];
  @ApiProperty({ type: [String] }) availableLocales!: string[];
}
export class VideoUploadDto {
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  version?: number;
  @ApiProperty() @IsString() @Length(1, 255) @Matches(/\.(mp4|mov|m4v|webm)$/i) fileName!: string;
  @ApiProperty({ type: 'integer', maximum: 10737418240 })
  @IsInt()
  @Min(1)
  @Max(10737418240)
  size!: number;
}
export class VideoUploadAuthDto {
  @ApiProperty() provider!: string;
  @ApiProperty() videoId!: string;
  @ApiProperty() uploadAddress!: string;
  @ApiProperty() uploadAuth!: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: Date;
}
export class VideoCallbackDto {
  @ApiProperty() @IsString() @Length(1, 100) videoId!: string;
  @ApiProperty({ enum: VIDEO_STATES }) @IsIn(VIDEO_STATES) status!: (typeof VIDEO_STATES)[number];
}
export class VodCallbackAckDto {
  @ApiProperty({ enum: [true] }) accepted!: boolean;
}
