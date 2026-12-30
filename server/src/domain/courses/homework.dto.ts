import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsObject,
  IsNumber,
  Min,
  Max,
  Matches,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  HOMEWORK_FOLLOW_UP,
  HOMEWORK_OUTCOMES,
  HomeworkAlignmentDto,
  HomeworkSubmissionDto,
  HomeworkTimingDto,
} from '../ecosystem/learning.dto';
import { PaginationDto } from '../../common/pagination';
import { PlanAnchorDto, PlanRecordDto, PlanVersionDto } from '../ecosystem/shared.dto';

export class HomeworkConfirmOfflineInputDto extends PlanVersionDto {
  @ApiProperty({ type: String })
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  userId!: string;
}

export class HomeworkAudienceQueryDto {
  @ApiProperty({ enum: ['TEAM', 'SECTION', 'CAMP'] })
  @IsIn(['TEAM', 'SECTION', 'CAMP'])
  scopeType!: 'TEAM' | 'SECTION' | 'CAMP';
  @ApiProperty() @IsString() @MaxLength(64) scopeId!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) sectionCode?: string;
}

export class HomeworkAudienceDto {
  @ApiProperty({ type: 'integer', minimum: 0 }) count!: number;
  @ApiProperty({ pattern: '^[a-f0-9]{64}$' }) revision!: string;
}

export class HomeworkLessonQueryDto extends HomeworkAudienceQueryDto {
  @ApiPropertyOptional({ enum: ['VIDEO', 'AUDIO', 'CHECKIN'] })
  @IsOptional()
  @IsIn(['VIDEO', 'AUDIO', 'CHECKIN'])
  kind?: string;
  @ApiProperty() @IsString() @MaxLength(64) lessonId!: string;
}

export class HomeworkSegmentDto {
  @ApiProperty() id!: string;
  @ApiProperty() counts!: number;
  @ApiProperty() bpm!: number;
}

const LESSON_STATES = ['OK', 'UNAVAILABLE', 'LOCKED', 'EMPTY_SCOPE', 'SCOPE_LOCKED'] as const;
export class HomeworkLessonOptionsDto {
  @ApiPropertyOptional() lessonRevision?: string;
  @ApiProperty({ enum: [...LESSON_STATES] }) state!: (typeof LESSON_STATES)[number];
  @ApiProperty({ type: [HomeworkSegmentDto] }) segments!: HomeworkSegmentDto[];
}

export class HomeworkQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) lessonId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) campId?: string;
  @ApiPropertyOptional({ enum: ['OPEN', 'CLOSED'] })
  @IsOptional()
  @IsIn(['OPEN', 'CLOSED'])
  status?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) teamId?: string;
}
export class HomeworkSubmissionQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) teamId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) campId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) sectionCode?: string;
  @ApiPropertyOptional({ enum: [...HOMEWORK_FOLLOW_UP] })
  @IsOptional()
  @IsIn(HOMEWORK_FOLLOW_UP)
  followUp?: (typeof HOMEWORK_FOLLOW_UP)[number];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) homeworkId?: string;
  @ApiPropertyOptional({ enum: ['SUBMITTED', 'GRADED', 'RETURNED'] })
  @IsOptional()
  @IsIn(['SUBMITTED', 'GRADED', 'RETURNED'])
  status?: string;
}
export class HomeworkReviewInputDto {
  @ApiProperty({ maxLength: 20000 }) @IsString() @MaxLength(20000) body!: string;
  @ApiPropertyOptional({ type: PlanAnchorDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PlanAnchorDto)
  anchor?: PlanAnchorDto;
  @ApiPropertyOptional({ type: String, isArray: true, maxItems: 30 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  skillTags?: string[];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) audioFileId?: string;
}
export class HomeworkReviewDto extends PlanRecordDto {
  @ApiProperty() body!: string;
  @ApiProperty() authorName!: string;
  @ApiPropertyOptional({ type: PlanAnchorDto }) anchor?: PlanAnchorDto;
  @ApiProperty({ type: String, isArray: true }) skillTags!: string[];
  @ApiPropertyOptional() audioFileId?: string;
  @ApiPropertyOptional() audioUrl?: string;
  @ApiPropertyOptional({ format: 'date-time' }) expiresAt?: string;
}
export class HomeworkMediaDto {
  @ApiProperty() status!: string;
  @ApiProperty() mock!: boolean;
  @ApiPropertyOptional() url?: string;
  @ApiPropertyOptional() hlsUrl?: string;
  @ApiPropertyOptional() mime?: string;
  @ApiPropertyOptional({ format: 'date-time' }) expiresAt?: string;
}

export class HomeworkComparisonDto {
  @ApiProperty({ type: HomeworkSubmissionDto }) current!: HomeworkSubmissionDto;
  @ApiPropertyOptional({ type: HomeworkSubmissionDto }) previous?: HomeworkSubmissionDto;
  @ApiProperty() previousExpired!: boolean;
  @ApiPropertyOptional({ type: HomeworkReviewDto }) primaryComment?: HomeworkReviewDto;
  @ApiPropertyOptional() returnReason?: string;
  @ApiPropertyOptional({ type: HomeworkTimingDto }) originalTiming?: HomeworkTimingDto;
  @ApiPropertyOptional({ type: HomeworkAlignmentDto }) alignment?: HomeworkAlignmentDto;
}

export class HomeworkFollowUpInputDto extends PlanVersionDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  grade?: number;
}
export class HomeworkRecheckInputDto extends HomeworkFollowUpInputDto {
  @ApiProperty({ enum: [...HOMEWORK_OUTCOMES] })
  @IsIn(HOMEWORK_OUTCOMES)
  outcome!: (typeof HOMEWORK_OUTCOMES)[number];
  @ApiProperty({ maxLength: 20000 }) @IsString() @MaxLength(20000) feedback!: string;
  @ApiPropertyOptional({ type: HomeworkAlignmentDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => HomeworkAlignmentDto)
  alignment?: HomeworkAlignmentDto;
}

export class HomeworkReturnInputDto extends PlanVersionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  primaryCommentId?: string;
  @ApiPropertyOptional({ type: HomeworkTimingDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => HomeworkTimingDto)
  originalTiming?: HomeworkTimingDto;
  @ApiProperty({ maxLength: 2000 }) @IsString() @MaxLength(2000) reason!: string;
}
