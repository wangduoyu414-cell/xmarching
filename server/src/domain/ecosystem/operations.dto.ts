import { IsDefined } from 'class-validator';
import { CLIENT_ACTIVITY_EVENTS } from './activity.catalog';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsBoolean,
  IsInt,
  Min,
  IsString,
  MaxLength,
  IsDateString,
  ValidateNested,
  IsArray,
  ArrayMaxSize,
  IsOptional,
} from 'class-validator';
import { PlanRecordDto, PlanMetricValueDto, PolicyObjectFieldDto } from './shared.dto';

export class OpsTaskInputDto {
  @ApiProperty({
    enum: [
      'VERIFICATION',
      'CLAIM',
      'SCHOOL',
      'MODERATION',
      'ORG',
      'DEAL',
      'INQUIRY',
      'CONTENT',
      'SYSTEM',
    ],
  })
  @IsIn([
    'VERIFICATION',
    'CLAIM',
    'SCHOOL',
    'MODERATION',
    'ORG',
    'DEAL',
    'INQUIRY',
    'CONTENT',
    'SYSTEM',
  ])
  source!:
    | 'VERIFICATION'
    | 'CLAIM'
    | 'SCHOOL'
    | 'MODERATION'
    | 'ORG'
    | 'DEAL'
    | 'INQUIRY'
    | 'CONTENT'
    | 'SYSTEM';
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  refType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  refId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  priority!: number;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  slaDueAt!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  assigneeAdminId?: string;
}

export class OpsTaskPatchDto extends PartialType(OpsTaskInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class OpsTaskDto extends PlanRecordDto {
  @ApiProperty({
    enum: [
      'VERIFICATION',
      'CLAIM',
      'SCHOOL',
      'MODERATION',
      'ORG',
      'DEAL',
      'INQUIRY',
      'CONTENT',
      'SYSTEM',
    ],
  })
  source!:
    | 'VERIFICATION'
    | 'CLAIM'
    | 'SCHOOL'
    | 'MODERATION'
    | 'ORG'
    | 'DEAL'
    | 'INQUIRY'
    | 'CONTENT'
    | 'SYSTEM';
  @ApiProperty({ type: 'string', maxLength: 200 })
  refType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  refId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  priority!: number;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  slaDueAt!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  assigneeAdminId?: string;
  @ApiProperty({ enum: ['OPEN', 'DONE', 'DISMISSED'] })
  status!: 'OPEN' | 'DONE' | 'DISMISSED';
}

export class OpsTaskActionDto {
  @ApiProperty({ enum: ['ASSIGN', 'DONE', 'DISMISS', 'REOPEN'] })
  @IsIn(['ASSIGN', 'DONE', 'DISMISS', 'REOPEN'])
  action!: 'ASSIGN' | 'DONE' | 'DISMISS' | 'REOPEN';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  assigneeAdminId?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  reason!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class AutomationRuleInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  key!: string;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  enabled!: boolean;
  @ApiProperty({ type: () => PolicyObjectFieldDto, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsDefined()
  @ValidateNested({ each: true })
  @Type(() => PolicyObjectFieldDto)
  params!: PolicyObjectFieldDto[];
}

export class AutomationRulePatchDto extends PartialType(AutomationRuleInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class AutomationRuleDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  key!: string;
  @ApiProperty({ type: 'boolean' })
  enabled!: boolean;
  @ApiProperty({ type: () => PolicyObjectFieldDto, isArray: true })
  params!: PolicyObjectFieldDto[];
  @ApiProperty({ type: 'string', maxLength: 64 })
  updatedBy!: string;
}

export class OpsDigestSettingDto {
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  enabled!: boolean;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  time!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  timezone!: string;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  channels!: string[];
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  recipientAdminIds!: string[];
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class ActivityEventInputDto {
  @ApiProperty({ enum: CLIENT_ACTIVITY_EVENTS })
  @IsIn(CLIENT_ACTIVITY_EVENTS)
  type!: (typeof CLIENT_ACTIVITY_EVENTS)[number];
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  targetType?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  targetId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  teamId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  anonymousId?: string;
  @ApiPropertyOptional({ type: () => PolicyObjectFieldDto, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PolicyObjectFieldDto)
  context?: PolicyObjectFieldDto[];
}

export class ActivityReceiptDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'boolean' })
  accepted!: boolean;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  at!: string;
}

export class MetricReportDto {
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date' })
  from!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date' })
  to!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  seasonYear!: number;
  @ApiProperty({ type: () => PlanMetricValueDto, isArray: true })
  metrics!: PlanMetricValueDto[];
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  computedAt!: string;
}
