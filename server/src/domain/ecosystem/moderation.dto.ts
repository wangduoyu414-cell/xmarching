import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { PlanFileDto, PlanListQueryDto, PlanRecordDto } from './shared.dto';

export class CommunityReportInputDto {
  @ApiProperty({
    enum: [
      'POST',
      'COMMENT',
      'SHOW',
      'WORK',
      'USER',
      'ORG',
      'OPPORTUNITY',
      'REVIEW',
      'REVIEW_REPLY',
    ],
  })
  @IsIn(['POST', 'COMMENT', 'SHOW', 'WORK', 'USER', 'ORG', 'OPPORTUNITY', 'REVIEW', 'REVIEW_REPLY'])
  targetType!:
    | 'POST'
    | 'COMMENT'
    | 'SHOW'
    | 'WORK'
    | 'USER'
    | 'ORG'
    | 'OPPORTUNITY'
    | 'REVIEW'
    | 'REVIEW_REPLY';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  targetId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  reason!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  detail?: string;
}

export class CommunityReportPatchDto extends PartialType(CommunityReportInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class CommunityReportDto extends PlanRecordDto {
  @ApiProperty({
    enum: [
      'POST',
      'COMMENT',
      'SHOW',
      'WORK',
      'USER',
      'ORG',
      'OPPORTUNITY',
      'REVIEW',
      'REVIEW_REPLY',
    ],
  })
  targetType!:
    | 'POST'
    | 'COMMENT'
    | 'SHOW'
    | 'WORK'
    | 'USER'
    | 'ORG'
    | 'OPPORTUNITY'
    | 'REVIEW'
    | 'REVIEW_REPLY';
  @ApiProperty({ type: 'string', maxLength: 64 })
  targetId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  reason!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  detail?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  caseId?: string;
  @ApiPropertyOptional({ type: 'boolean' })
  valid?: boolean;
}

export class SanctionDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) version!: number;
  @ApiProperty({ type: Boolean }) active!: boolean;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) revokedAt?: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  userId!: string;
  @ApiProperty({ enum: ['WARN', 'LIMIT', 'MUTE', 'BAN'] })
  level!: 'WARN' | 'LIMIT' | 'MUTE' | 'BAN';
  @ApiProperty({ type: 'string', maxLength: 200 })
  scopeType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  scopeId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  until?: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  reason!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  caseId!: string;
}

export class AppealInputDto {
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  text!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  evidenceFileIds?: string[];
}

export class AppealDto {
  @ApiProperty({ type: () => PlanFileDto, isArray: true }) evidence!: PlanFileDto[];
  @ApiProperty({ type: 'integer', minimum: 1 }) version!: number;
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  caseId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  userId!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  text!: string;
  @ApiProperty({ enum: ['PENDING', 'UPHELD', 'OVERTURNED', 'CANCELLED'] })
  status!: 'PENDING' | 'UPHELD' | 'OVERTURNED' | 'CANCELLED';
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  decisionReason?: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  createdAt!: string;
}

export class ModerationCaseDto {
  @ApiProperty({ type: () => PlanFileDto, isArray: true }) images!: PlanFileDto[];
  @ApiProperty({ enum: ['OPEN', 'DECIDED', 'SUPERSEDED'] }) status!: string;
  @ApiProperty({ type: String }) original!: string;
  @ApiPropertyOptional({ type: String }) authorUserId?: string;
  @ApiPropertyOptional({ type: String }) reason?: string;
  @ApiProperty({ type: Boolean }) requiresHuman!: boolean;
  @ApiProperty({ type: 'integer' }) targetVersion!: number;
  @ApiProperty({ type: () => SanctionDto, isArray: true }) authorSanctions!: SanctionDto[];
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  targetType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  targetId!: string;
  @ApiProperty({
    enum: [
      'MACHINE',
      'REPORT',
      'RULE',
      'KEYWORD',
      'RESULTS_COOLDOWN',
      'NEW_USER',
      'MINOR_AUDIENCE',
    ],
  })
  trigger!:
    'MACHINE' | 'REPORT' | 'RULE' | 'KEYWORD' | 'RESULTS_COOLDOWN' | 'NEW_USER' | 'MINOR_AUDIENCE';
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  machineVerdict?: string;
  @ApiPropertyOptional({ enum: ['APPROVE', 'HIDE', 'REMOVE', 'WARN', 'MUTE', 'BAN', 'ESCALATE'] })
  decision?: 'APPROVE' | 'HIDE' | 'REMOVE' | 'WARN' | 'MUTE' | 'BAN' | 'ESCALATE';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  decidedBy?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  decidedAt?: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  slaDueAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  createdAt!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  appealStatus?: string;
  @ApiPropertyOptional({ type: Boolean, description: '作者本人当前是否可申诉' })
  canAppeal?: boolean;
  @ApiProperty({ type: 'integer', minimum: 0 })
  version!: number;
}

export class ModerationCaseAuthorDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  userId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  name!: string;
  @ApiProperty({ type: 'boolean' })
  isMinor!: boolean;
}

// Moderator/admin view of a case. The author's own views (/me/moderation-cases) keep the base
// ModerationCaseDto so a reported user never sees who published what, the report count, or
// whether a moderator escalated it. `escalatedBy` is deliberately not exposed.
export class ModeratorCaseDto extends ModerationCaseDto {
  @ApiProperty({ type: () => ModerationCaseAuthorDto, nullable: true })
  author!: ModerationCaseAuthorDto | null;
  @ApiProperty({ type: 'integer', minimum: 0 })
  reportCount!: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time', nullable: true })
  escalatedAt?: string | null;
}

export class ModeratorCasesQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  escalated?: boolean;
}

export class ModerationDecisionInputDto {
  @ApiProperty({ enum: ['APPROVE', 'HIDE', 'REMOVE', 'WARN', 'MUTE', 'BAN', 'ESCALATE'] })
  @IsIn(['APPROVE', 'HIDE', 'REMOVE', 'WARN', 'MUTE', 'BAN', 'ESCALATE'])
  decision!: 'APPROVE' | 'HIDE' | 'REMOVE' | 'WARN' | 'MUTE' | 'BAN' | 'ESCALATE';
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  reason!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsOptional()
  @IsDateString()
  until?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class ModerationKeywordInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  term!: string;
  @ApiProperty({ enum: ['REVIEW', 'HIDE'] })
  @IsIn(['REVIEW', 'HIDE'])
  action!: 'REVIEW' | 'HIDE';
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  enabled!: boolean;
}

export class ModerationKeywordPatchDto extends PartialType(ModerationKeywordInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class ModerationKeywordDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  term!: string;
  @ApiProperty({ enum: ['REVIEW', 'HIDE'] })
  action!: 'REVIEW' | 'HIDE';
  @ApiProperty({ type: 'boolean' })
  enabled!: boolean;
}

export class GovernanceStatsDto {
  @ApiProperty({ type: 'integer', minimum: 0 })
  openCases!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  overdueCases!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  reports!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  upheldAppeals!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  activeSanctions!: number;
}
