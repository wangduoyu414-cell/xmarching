import { PaginationDto } from '../../common/pagination';
import { Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';
import {
  LearnPurchaseApprovalInputDto,
  LearningPurchaseQuoteDto,
} from '../courses/learning-commerce.dto';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsIn,
  IsBoolean,
  IsInt,
  Min,
  IsString,
  MaxLength,
  IsDateString,
  IsArray,
  ArrayMaxSize,
  IsOptional,
  Max,
  MinLength,
  Matches,
  ArrayMinSize,
  ArrayUnique,
} from 'class-validator';
import { PlanRecordDto, PlanDecisionDto } from './shared.dto';

export class SchoolInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  aliases?: string[];
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  regionCode!: string;
  @ApiProperty({
    enum: ['JUNIOR', 'SENIOR', 'COMPLETE', 'NINE_YEAR', 'PRIMARY', 'UNIVERSITY', 'OTHER'],
  })
  @IsIn(['JUNIOR', 'SENIOR', 'COMPLETE', 'NINE_YEAR', 'PRIMARY', 'UNIVERSITY', 'OTHER'])
  type!: 'JUNIOR' | 'SENIOR' | 'COMPLETE' | 'NINE_YEAR' | 'PRIMARY' | 'UNIVERSITY' | 'OTHER';
}

export class SchoolPatchDto extends PartialType(SchoolInputDto) {
  @ApiPropertyOptional({ enum: ['ACTIVE', 'DISABLED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'DISABLED'])
  status?: 'ACTIVE' | 'DISABLED';
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class SchoolDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  name!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, isArray: true })
  aliases?: string[];
  @ApiProperty({ type: 'string', maxLength: 200 })
  regionCode!: string;
  @ApiProperty({
    enum: ['JUNIOR', 'SENIOR', 'COMPLETE', 'NINE_YEAR', 'PRIMARY', 'UNIVERSITY', 'OTHER'],
  })
  type!: 'JUNIOR' | 'SENIOR' | 'COMPLETE' | 'NINE_YEAR' | 'PRIMARY' | 'UNIVERSITY' | 'OTHER';
  @ApiProperty({ enum: ['ACTIVE', 'PENDING', 'MERGED', 'DISABLED'] })
  status!: 'ACTIVE' | 'PENDING' | 'MERGED' | 'DISABLED';
  @ApiProperty({ enum: ['PUBLIC_LIST', 'ALLIANCE', 'USER_REQUEST', 'DEMO'] })
  source!: 'PUBLIC_LIST' | 'ALLIANCE' | 'USER_REQUEST' | 'DEMO';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  mergedIntoId?: string;
}

export class SchoolRequestInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  regionCode!: string;
  @ApiProperty({
    enum: ['JUNIOR', 'SENIOR', 'COMPLETE', 'NINE_YEAR', 'PRIMARY', 'UNIVERSITY', 'OTHER'],
  })
  @IsIn(['JUNIOR', 'SENIOR', 'COMPLETE', 'NINE_YEAR', 'PRIMARY', 'UNIVERSITY', 'OTHER'])
  type!: 'JUNIOR' | 'SENIOR' | 'COMPLETE' | 'NINE_YEAR' | 'PRIMARY' | 'UNIVERSITY' | 'OTHER';
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  note?: string;
}

export class SchoolRequestPatchDto extends PartialType(SchoolRequestInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class SchoolRequestDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  name!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  regionCode!: string;
  @ApiProperty({
    enum: ['JUNIOR', 'SENIOR', 'COMPLETE', 'NINE_YEAR', 'PRIMARY', 'UNIVERSITY', 'OTHER'],
  })
  type!: 'JUNIOR' | 'SENIOR' | 'COMPLETE' | 'NINE_YEAR' | 'PRIMARY' | 'UNIVERSITY' | 'OTHER';
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  note?: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  requestedBy!: string;
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REJECTED', 'MERGED'] })
  status!: 'PENDING' | 'APPROVED' | 'REJECTED' | 'MERGED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  mergedSchoolId?: string;
}

export class SchoolAffiliationInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  schoolId!: string;
  @ApiProperty({ type: 'integer', minimum: 1900, maximum: 2200 })
  @IsInt()
  @Min(1900)
  @Max(2200)
  enrollYear!: number;
}

export class SchoolAffiliationPatchDto extends PartialType(SchoolAffiliationInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class SchoolAffiliationDto extends PlanRecordDto {
  @ApiPropertyOptional() displayName?: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  schoolId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  enrollYear!: number;
  @ApiProperty({ type: 'string', maxLength: 64 })
  userId!: string;
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REJECTED', 'LEFT'] })
  status!: 'PENDING' | 'APPROVED' | 'REJECTED' | 'LEFT';
  @ApiProperty({ enum: ['SELECT', 'INVITE', 'ADMIN'] })
  via!: 'SELECT' | 'INVITE' | 'ADMIN';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  reviewedBy?: string;
}

export class TeamInviteInputDto {
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  expiresAt!: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 10000 })
  @IsInt()
  @Min(1)
  @Max(10000)
  maxUses!: number;
  @ApiPropertyOptional({ type: 'boolean' })
  @IsOptional()
  @IsBoolean()
  autoConfirm?: boolean;
}

export class TeamInvitePatchDto extends PartialType(TeamInviteInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class TeamInviteDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  expiresAt!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  maxUses!: number;
  @ApiPropertyOptional({ type: 'boolean' })
  autoConfirm?: boolean;
  @ApiProperty({ type: 'string', maxLength: 64 })
  teamId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  code!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  usedCount!: number;
  @ApiProperty({ enum: ['ACTIVE', 'REVOKED', 'EXPIRED'] })
  status!: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
}

export class TeamInviteLandingDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  teamId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  teamName!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  expiresAt!: string;
  @ApiProperty({ type: 'boolean' })
  available!: boolean;
  @ApiProperty({ type: 'boolean' })
  requiresApproval!: boolean;
}

export class SchoolMergeInputDto {
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/, { each: true })
  sourceIds!: string[];
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  targetId!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  reason!: string;
}

export class GuardianChildDto {
  @ApiProperty({ type: String }) bindingId!: string;
  @ApiProperty({ type: Number }) version!: number;
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  nickname!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  relationship!: string;
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REVOKED'] })
  status!: 'PENDING' | 'APPROVED' | 'REVOKED';
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  boundAt?: string;
}

export class GuardianBindInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  childUserId!: string;
  @ApiProperty({ type: 'string', minLength: 1, maxLength: 50 })
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  relationship!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  invitationCode!: string;
}

export class GuardianRequestDto {
  @ApiPropertyOptional({
    description:
      'PURCHASE approvals can be used for only one order, including orders later cancelled.',
  })
  consumed?: boolean;
  @ApiPropertyOptional({ type: LearningPurchaseQuoteDto }) purchase?: LearningPurchaseQuoteDto;
  @ApiProperty({ type: String }) responderUserId!: string;
  @ApiProperty({ type: String }) bindingId!: string;
  @ApiProperty({ type: Number }) version!: number;
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  childUserId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  guardianUserId!: string;
  @ApiProperty({
    enum: [
      'BIND',
      'ONBOARDING',
      'PURCHASE',
      'CAMERA',
      'OPPORTUNITY',
      'RAW_AUDIO',
      'HOMEWORK_RECORDING',
    ],
  })
  kind!:
    | 'BIND'
    | 'ONBOARDING'
    | 'PURCHASE'
    | 'CAMERA'
    | 'OPPORTUNITY'
    | 'RAW_AUDIO'
    | 'HOMEWORK_RECORDING';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  targetId?: string;
  @ApiPropertyOptional({ type: Number }) targetVersion?: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  summary!: string;
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'REVOKED'] })
  status!: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'REVOKED';
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  expiresAt!: string;
}

export class ChildTeacherReviewSummaryDto {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description:
      'Distinct homework with retained published comments, grading or return feedback in this week; repeated reviews/resubmissions of the same homework count once.',
  })
  reviewedHomework!: number;
  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: 120,
    description:
      'Plain-text excerpt of the latest feedback; null for audio/drawing-only feedback or grading text subsequently replaced. No media URLs or private messages.',
  })
  latestFeedback!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  latestReviewedAt!: string | null;
}

export class ChildWeeklyDto {
  @ApiProperty({
    type: [String],
    description:
      'Only these counters have an authoritative source; other numeric fields are placeholders, not measured zeroes.',
  })
  availableMetrics!: string[];
  @ApiProperty({ type: 'string', maxLength: 64 })
  childUserId!: string;
  @ApiProperty({
    type: 'string',
    maxLength: 200,
    format: 'date',
    description:
      'Monday of the previous complete week in Asia/Shanghai. Calendar date, not an instant; display without converting to the viewer timezone.',
  })
  weekFrom!: string;
  @ApiProperty({
    type: 'string',
    maxLength: 200,
    format: 'date',
    description:
      'Inclusive Sunday of the previous complete week in Asia/Shanghai; queries exclude the following Monday 00:00.',
  })
  weekTo!: string;
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description:
      'Not currently measured: saved playback position does not establish weekly study time. Omitted from availableMetrics.',
  })
  studyMinutes!: number;
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description:
      'Check-in records by Beijing check-in date, including makeup records; different scopes count separately.',
  })
  checkIns!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  completedLessons!: number;
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Successful submissions by submittedAt; a permitted resubmission counts again.',
  })
  homeworkSubmitted!: number;
  @ApiProperty({
    type: ChildTeacherReviewSummaryDto,
    nullable: true,
    description:
      'Summary visible under guardian learningReport permission; null when learning is disabled.',
  })
  teacherReviewSummary!: ChildTeacherReviewSummaryDto | null;
  @ApiProperty({ type: 'string', maxLength: 200 })
  summary!: string;
}

export class SchoolReviewDto extends PlanDecisionDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  mergeIntoId?: string;
}
export class SchoolImportInputDto {
  @ApiProperty({ enum: ['BEIJING_HIGH_SCHOOLS_2026'] })
  @IsIn(['BEIJING_HIGH_SCHOOLS_2026'])
  dataset!: 'BEIJING_HIGH_SCHOOLS_2026';
  @ApiProperty({ type: String, maxLength: 2000 })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  reason!: string;
}
export class SchoolImportResultDto {
  @ApiProperty({ type: Number }) created!: number;
  @ApiProperty({ type: Number }) skipped!: number;
  @ApiProperty({ type: String }) sourceUrl!: string;
}
export class GuardianInvitationInputDto {
  @ApiProperty({ enum: ['CHILD', 'GUARDIAN'] }) @IsIn(['CHILD', 'GUARDIAN']) inviteeRole!:
    'CHILD' | 'GUARDIAN';
}
export class GuardianInvitationDto {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty({
    type: String,
    description: 'One-use secret. Shown only on creation; never a user lookup token.',
  })
  code!: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: string;
  @ApiProperty({ enum: ['CHILD', 'GUARDIAN'] }) inviteeRole!: 'CHILD' | 'GUARDIAN';
  @ApiProperty({ type: String }) issuerUserId!: string;
}
export class GuardianConsentInputDto {
  @ApiPropertyOptional({ type: LearnPurchaseApprovalInputDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => LearnPurchaseApprovalInputDto)
  purchase?: LearnPurchaseApprovalInputDto;
  @ApiProperty({
    enum: ['ONBOARDING', 'CAMERA', 'RAW_AUDIO', 'PURCHASE', 'OPPORTUNITY', 'HOMEWORK_RECORDING'],
  })
  @IsIn(['ONBOARDING', 'CAMERA', 'RAW_AUDIO', 'PURCHASE', 'OPPORTUNITY', 'HOMEWORK_RECORDING'])
  kind!: 'ONBOARDING' | 'CAMERA' | 'RAW_AUDIO' | 'PURCHASE' | 'OPPORTUNITY' | 'HOMEWORK_RECORDING';
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  targetId?: string;
  @ApiPropertyOptional({ type: Number, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  targetVersion?: number;
  @ApiProperty({ type: String }) @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) guardianUserId!: string;
}
export class GuardianBindingDto extends PlanRecordDto {
  @ApiProperty({ type: String }) childUserId!: string;
  @ApiProperty({ type: String }) guardianUserId!: string;
  @ApiProperty({ type: String }) relationship!: string;
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REVOKED'] }) status!:
    'PENDING' | 'APPROVED' | 'REVOKED';
  @ApiPropertyOptional({ type: String, format: 'date-time' }) boundAt?: string;
}
export class TeamInviteCreateDto extends PartialType(TeamInviteInputDto) {}
export class SchoolTeamDto {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String }) status!: string;
  @ApiProperty({ type: Number }) version!: number;
}

export class SchoolAffiliationQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ['PENDING', 'APPROVED', 'REJECTED', 'LEFT'] })
  @IsOptional()
  @IsIn(['PENDING', 'APPROVED', 'REJECTED', 'LEFT'])
  status?: string;
}
export class ManagedTeamMemberQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ['PENDING', 'INVITED', 'CONFIRMED', 'LEFT', 'REJECTED'] })
  @IsOptional()
  @IsIn(['PENDING', 'INVITED', 'CONFIRMED', 'LEFT', 'REJECTED'])
  status?: string;
}
