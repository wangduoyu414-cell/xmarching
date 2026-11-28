import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsIn,
  IsString,
  MaxLength,
  IsArray,
  ArrayMaxSize,
  IsOptional,
  IsInt,
  Min,
  IsDateString,
} from 'class-validator';
import { PlanRecordDto, PlanDecisionDto, PlanReasonDto } from './shared.dto';

export class VerificationReviewDto extends PlanDecisionDto {
  @ApiPropertyOptional({ type: 'string', format: 'date-time' })
  @IsOptional()
  @IsDateString()
  validTo?: string;
}
export class ClaimRevokeDto extends PlanReasonDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class VerificationApplicationInputDto {
  @ApiProperty({ enum: ['USER', 'PERSON', 'ORG', 'TEAM'] })
  @IsIn(['USER', 'PERSON', 'ORG', 'TEAM'])
  subjectType!: 'USER' | 'PERSON' | 'ORG' | 'TEAM';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  subjectId!: string;
  @ApiProperty({
    enum: [
      'REAL_NAME',
      'TEACHER',
      'EXPERT',
      'JUDGE',
      'ORG_LICENSE',
      'TEAM_OFFICIAL',
      'SCHOOL_STAFF',
    ],
  })
  @IsIn(['REAL_NAME', 'TEACHER', 'EXPERT', 'JUDGE', 'ORG_LICENSE', 'TEAM_OFFICIAL', 'SCHOOL_STAFF'])
  type!:
    'REAL_NAME' | 'TEACHER' | 'EXPERT' | 'JUDGE' | 'ORG_LICENSE' | 'TEAM_OFFICIAL' | 'SCHOOL_STAFF';
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true, maxItems: 10 })
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  evidenceFileIds!: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  evidenceText?: string;
}

export class VerificationApplicationPatchDto extends PartialType(VerificationApplicationInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class VerificationApplicationDto extends PlanRecordDto {
  @ApiPropertyOptional() subjectLabel?: string;
  @ApiPropertyOptional() applicantName?: string;
  @ApiProperty({ enum: ['USER', 'PERSON', 'ORG', 'TEAM'] })
  subjectType!: 'USER' | 'PERSON' | 'ORG' | 'TEAM';
  @ApiProperty({ type: 'string', maxLength: 64 })
  subjectId!: string;
  @ApiProperty({
    enum: [
      'REAL_NAME',
      'TEACHER',
      'EXPERT',
      'JUDGE',
      'ORG_LICENSE',
      'TEAM_OFFICIAL',
      'SCHOOL_STAFF',
    ],
  })
  type!:
    'REAL_NAME' | 'TEACHER' | 'EXPERT' | 'JUDGE' | 'ORG_LICENSE' | 'TEAM_OFFICIAL' | 'SCHOOL_STAFF';
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true, maxItems: 10 })
  evidenceFileIds!: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  evidenceText?: string;
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'REVOKED'] })
  status!: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'REVOKED';
  @ApiProperty({ type: 'string', maxLength: 64 })
  applicantId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  reviewedAt?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  validTo?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  rejectReason?: string;
}

export class ClaimInputDto {
  @ApiProperty({ enum: ['TEAM', 'PERSON', 'ORG', 'CREDIT'] })
  @IsIn(['TEAM', 'PERSON', 'ORG', 'CREDIT'])
  subjectType!: 'TEAM' | 'PERSON' | 'ORG' | 'CREDIT';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  subjectId!: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true, maxItems: 10 })
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  evidenceFileIds!: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  evidenceText?: string;
}

export class ClaimPatchDto extends PartialType(ClaimInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class ClaimDto extends PlanRecordDto {
  @ApiPropertyOptional() subjectLabel?: string;
  @ApiPropertyOptional() applicantName?: string;
  @ApiProperty({ enum: ['TEAM', 'PERSON', 'ORG', 'CREDIT'] })
  subjectType!: 'TEAM' | 'PERSON' | 'ORG' | 'CREDIT';
  @ApiProperty({ type: 'string', maxLength: 64 })
  subjectId!: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true, maxItems: 10 })
  evidenceFileIds!: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  evidenceText?: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  claimantId!: string;
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REJECTED', 'DISPUTED', 'WITHDRAWN'] })
  status!: 'PENDING' | 'APPROVED' | 'REJECTED' | 'DISPUTED' | 'WITHDRAWN';
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  reviewedAt?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  reason?: string;
}

export class ClaimIntentInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  teamName!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  teamId?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  contactName!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  contactPhone!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  persona!: string;
}

export class ClaimIntentPatchDto extends PartialType(ClaimIntentInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class ClaimIntentDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  teamName!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  teamId?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  contactName!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  contactPhone!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  persona!: string;
  @ApiProperty({ type: 'boolean' })
  handled!: boolean;
}
