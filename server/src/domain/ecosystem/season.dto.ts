import { IsDefined, IsOptional, ArrayUnique } from 'class-validator';
import { PaginationDto } from '../../common/pagination';
import { ImageDto } from '../auth/user-response.dto';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsBoolean,
  IsInt,
  Min,
  IsObject,
  IsString,
  MaxLength,
  ValidateNested,
  IsArray,
  ArrayMaxSize,
} from 'class-validator';

export class ResultsInquiryInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  teamId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  registrationId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  item!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  question!: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  evidenceFileIds!: string[];
}

export class ResultsInquiryDto {
  @ApiProperty() registrationId!: string;
  @ApiProperty({ type: String, isArray: true }) evidenceFileIds!: string[];
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) answerDueAt!: string;
  @ApiProperty() overdue!: boolean;
  @ApiPropertyOptional() publicSummary?: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  eventId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  teamId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  submittedBy!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  item!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  question!: string;
  @ApiProperty({ enum: ['SUBMITTED', 'ACCEPTED', 'ANSWERED', 'CLOSED', 'REJECTED'] })
  status!: 'SUBMITTED' | 'ACCEPTED' | 'ANSWERED' | 'CLOSED' | 'REJECTED';
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  answer?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  answeredAt?: string;
  @ApiProperty({ type: 'boolean' })
  publishAnonymized!: boolean;
  @ApiProperty({ type: 'integer', minimum: 0 })
  version!: number;
}

export class InquirySummaryDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  eventId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  total!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  answered!: number;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  items!: string[];
  @ApiProperty({ type: 'boolean' })
  published!: boolean;
}

export class SeasonInquiryEventDto extends InquirySummaryDto {
  @ApiProperty() eventName!: string;
}
export class SeasonInquirySummaryDto {
  @ApiProperty() year!: number;
  @ApiProperty() published!: boolean;
  @ApiProperty({ type: [SeasonInquiryEventDto] }) events!: SeasonInquiryEventDto[];
}

export class InquiryAnswerInputDto {
  @ApiPropertyOptional({
    maxLength: 4000,
    description:
      'Human-edited anonymous summary; required when publishing. Never auto-copy the private inquiry.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  publicSummary?: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  answer!: string;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  publishAnonymized!: boolean;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class InquiryQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) eventId?: string;
  @ApiPropertyOptional({ enum: ['SUBMITTED', 'ACCEPTED', 'ANSWERED', 'CLOSED', 'REJECTED'] })
  @IsOptional()
  @IsIn(['SUBMITTED', 'ACCEPTED', 'ANSWERED', 'CLOSED', 'REJECTED'])
  status?: string;
}
export class InquiryActionDto {
  @ApiProperty({ enum: ['ACCEPT', 'REJECT', 'CLOSE'] })
  @IsIn(['ACCEPT', 'REJECT', 'CLOSE'])
  action!: 'ACCEPT' | 'REJECT' | 'CLOSE';
  @ApiProperty({ maxLength: 2000 }) @IsString() @MaxLength(2000) reason!: string;
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version!: number;
}
export class InquiryPublicationDto {
  @ApiProperty() @IsBoolean() publishAnonymized!: boolean;
  @ApiPropertyOptional({ maxLength: 4000 })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  publicSummary?: string;
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version!: number;
}
export class ResultsSettingsInputDto {
  @ApiProperty({ type: String, isArray: true, maxItems: 100 })
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  judgeNames!: string[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  scoringExplanation!: Record<string, string>;
  @ApiProperty({ minimum: 0 }) @IsInt() @Min(0) version!: number;
}
export class ResultsSettingsDto extends ResultsSettingsInputDto {
  @ApiProperty() eventId!: string;
  @ApiProperty({ type: String, nullable: true, format: 'date-time' }) resultsPublishedAt!:
    string | null;
}
export class ResultsDiscussionDto {
  @ApiProperty() eventId!: string;
  @ApiProperty({ type: String, nullable: true, format: 'date-time' }) resultsPublishedAt!:
    string | null;
  @ApiProperty() cooldownActive!: boolean;
  @ApiProperty({ type: String, nullable: true, format: 'date-time' }) cooldownUntil!: string | null;
  @ApiProperty() postingRule!: string;
  @ApiProperty() inquiryEnabled!: boolean;
  @ApiProperty({ type: String, nullable: true, format: 'date-time' }) submitUntil!: string | null;
  @ApiProperty() answerDays!: number;
  @ApiProperty({ type: String, isArray: true }) judgeNames!: string[];
  @ApiProperty() scoringExplanation!: string;
  @ApiProperty() locale!: string;
  @ApiProperty() isFallback!: boolean;
}
export class ResultsDiscussionQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10) lang?: string;
}

export class ContentPackItemDto {
  @ApiProperty({ enum: ['NEWS', 'WORK', 'RESULT', 'PARTICIPATION_CARD', 'GALLERY', 'CREDIT'] })
  @IsIn(['NEWS', 'WORK', 'RESULT', 'PARTICIPATION_CARD', 'GALLERY', 'CREDIT'])
  type!: 'NEWS' | 'WORK' | 'RESULT' | 'PARTICIPATION_CARD' | 'GALLERY' | 'CREDIT';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  targetId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  sort!: number;
}

export class ContentPackInputDto {
  @ApiProperty({ type: () => ContentPackItemDto, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsDefined()
  @ValidateNested({ each: true })
  @Type(() => ContentPackItemDto)
  items!: ContentPackItemDto[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  newsDrafts!: Record<string, string>;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class ContentPackDto {
  @ApiProperty() id!: string;
  @ApiProperty() eventName!: string;
  @ApiProperty() provider!: string;
  @ApiProperty() aiGenerated!: boolean;
  @ApiProperty({ format: 'date-time' }) dueAt!: string;
  @ApiProperty({ type: () => ContentPackItemDto, isArray: true }) candidates!: ContentPackItemDto[];
  @ApiProperty({ type: 'string', maxLength: 64 })
  eventId!: string;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED'] })
  status!: 'DRAFT' | 'PUBLISHED';
  @ApiProperty({ type: () => ContentPackItemDto, isArray: true })
  items!: ContentPackItemDto[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  newsDrafts!: Record<string, string>;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  publishedAt?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  publishedBy?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  version!: number;
}

export class ContentPackQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ['DRAFT', 'PUBLISHED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'PUBLISHED'])
  status?: string;
}
export class ContentPackSummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty() eventId!: string;
  @ApiProperty() eventName!: string;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED'] }) status!: string;
  @ApiProperty({ format: 'date-time' }) dueAt!: string;
  @ApiProperty() version!: number;
}
export class ContentPackPublicItemDto extends ContentPackItemDto {
  @ApiProperty() href!: string;
  @ApiPropertyOptional({ type: () => ImageDto }) image?: ImageDto;
}
export class ContentPackPublicDto {
  @ApiProperty() eventId!: string;
  @ApiProperty() news!: string;
  @ApiProperty() locale!: string;
  @ApiProperty() isFallback!: boolean;
  @ApiProperty() aiGenerated!: boolean;
  @ApiProperty() provider!: string;
  @ApiProperty({ format: 'date-time' }) publishedAt!: string;
  @ApiProperty({ type: () => ContentPackPublicItemDto, isArray: true })
  items!: ContentPackPublicItemDto[];
}
export class ParticipationCardDto {
  @ApiProperty() id!: string;
  @ApiProperty() eventId!: string;
  @ApiProperty() teamId!: string;
  @ApiProperty() showId!: string;
  @ApiProperty() creditId!: string;
  @ApiProperty() eventName!: string;
  @ApiProperty() teamName!: string;
  @ApiProperty() showTitle!: string;
  @ApiProperty() role!: string;
  @ApiProperty() year!: number;
  @ApiProperty({ enum: ['PRIVATE', 'TEAM', 'PUBLIC'] }) visibility!: string;
  @ApiPropertyOptional({
    description:
      'Use the existing PARTICIPATION_CARD share target with the PARTICIPATION template; it contains the team record, not personal information.',
  })
  resultId?: string;
  @ApiProperty() version!: number;
}
export class ParticipationPrivacyDto {
  @ApiProperty({ enum: ['PRIVATE', 'TEAM', 'PUBLIC'] })
  @IsIn(['PRIVATE', 'TEAM', 'PUBLIC'])
  visibility!: string;
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version!: number;
}
export class ParticipationQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10) lang?: string;
}
