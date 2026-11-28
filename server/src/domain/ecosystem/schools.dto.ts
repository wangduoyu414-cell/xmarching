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
} from 'class-validator';
import { PlanRecordDto } from './shared.dto';

export class SchoolInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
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
  @ApiProperty({ enum: ['PUBLIC_LIST', 'ALLIANCE', 'USER_REQUEST'] })
  source!: 'PUBLIC_LIST' | 'ALLIANCE' | 'USER_REQUEST';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  mergedIntoId?: string;
}

export class SchoolRequestInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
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
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  enrollYear!: number;
}

export class SchoolAffiliationPatchDto extends PartialType(SchoolAffiliationInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class SchoolAffiliationDto extends PlanRecordDto {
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
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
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
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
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
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  relationship!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  invitationCode!: string;
}

export class GuardianRequestDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  childUserId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  guardianUserId!: string;
  @ApiProperty({ enum: ['BIND', 'PURCHASE', 'CAMERA', 'OPPORTUNITY', 'RAW_AUDIO'] })
  kind!: 'BIND' | 'PURCHASE' | 'CAMERA' | 'OPPORTUNITY' | 'RAW_AUDIO';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  targetId?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  summary!: string;
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED'] })
  status!: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  expiresAt!: string;
}

export class ChildWeeklyDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  childUserId!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date' })
  weekFrom!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date' })
  weekTo!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  studyMinutes!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  checkIns!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  completedLessons!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  homeworkSubmitted!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  summary!: string;
}
