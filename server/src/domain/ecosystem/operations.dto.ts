import { IsDefined, Matches, ArrayMinSize, MinLength, ValidateIf } from 'class-validator';
import { CLIENT_ACTIVITY_EVENTS } from './activity.catalog';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsBoolean,
  IsInt,
  Min,
  Max,
  IsString,
  MaxLength,
  IsDateString,
  ValidateNested,
  IsArray,
  ArrayMaxSize,
  IsOptional,
} from 'class-validator';
import {
  PlanRecordDto,
  PlanMetricValueDto,
  PolicyObjectFieldDto,
  PlanListQueryDto,
} from './shared.dto';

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
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 5 })
  @IsInt()
  @Min(0)
  @Max(5)
  priority!: number;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  slaDueAt!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64, nullable: true })
  @ValidateIf((_o, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(64)
  assigneeAdminId?: string | null;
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
  @ApiProperty({ type: 'boolean' }) canProcess!: boolean;
  @ApiProperty({ type: 'string', isArray: true }) availableActions!: string[];
  @ApiProperty({ type: 'boolean' }) overdue!: boolean;
  @ApiPropertyOptional({ type: 'string' }) assigneeName?: string;
}

export class OpsTaskActionDto {
  @ApiProperty({ enum: ['ASSIGN', 'DONE', 'DISMISS', 'REOPEN'] })
  @IsIn(['ASSIGN', 'DONE', 'DISMISS', 'REOPEN'])
  action!: 'ASSIGN' | 'DONE' | 'DISMISS' | 'REOPEN';
  @ApiPropertyOptional({
    enum: ['APPROVE', 'REJECT', 'HIDE'],
    description:
      'Required for domain tasks; validated by the owning domain in the same transaction.',
  })
  @IsOptional()
  @IsIn(['APPROVE', 'REJECT', 'HIDE'])
  decision?: 'APPROVE' | 'REJECT' | 'HIDE';
  @ApiPropertyOptional({ type: 'string', maxLength: 64, nullable: true })
  @ValidateIf((_o, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(64)
  assigneeAdminId?: string | null;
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
  @MaxLength(64)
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
  @ApiProperty({ type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$', default: '22:00' })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  quietStart!: string;
  @ApiProperty({ type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$', default: '08:00' })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  quietEnd!: string;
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

export const OPS_SOURCES = [
  'VERIFICATION',
  'CLAIM',
  'SCHOOL',
  'MODERATION',
  'ORG',
  'DEAL',
  'INQUIRY',
  'CONTENT',
  'SYSTEM',
] as const;
export class OpsListQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional({ enum: OPS_SOURCES })
  @IsOptional()
  @IsIn(OPS_SOURCES)
  source?: (typeof OPS_SOURCES)[number];
  @ApiPropertyOptional({ type: 'string', maxLength: 26 })
  @IsOptional()
  @IsString()
  @MaxLength(26)
  assigneeAdminId?: string;
}
export class OpsTaskVersionDto {
  @ApiProperty({ type: 'string', maxLength: 26 })
  @IsString()
  @MinLength(1)
  @MaxLength(26)
  id!: string;
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}
export class OpsTaskBatchDto {
  @ApiProperty({ type: () => OpsTaskVersionDto, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OpsTaskVersionDto)
  tasks!: OpsTaskVersionDto[];
  @ApiProperty({ type: () => OpsTaskActionDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => OpsTaskActionDto)
  command!: OpsTaskActionDto;
}
export class OpsAssigneeDto {
  @ApiProperty({ type: 'string' }) id!: string;
  @ApiProperty({ type: 'string' }) displayName!: string;
}
export class OpsReplyTemplateInputDto {
  @ApiProperty({ type: 'string', maxLength: 80 })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;
  @ApiProperty({ enum: ['ALL', ...OPS_SOURCES] }) @IsIn(['ALL', ...OPS_SOURCES]) source!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  body!: string;
  @ApiProperty({ type: 'boolean' }) @IsBoolean() enabled!: boolean;
}
export class OpsReplyTemplatePatchDto extends PartialType(OpsReplyTemplateInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}
export class OpsReplyTemplateDto extends PlanRecordDto {
  @ApiProperty({ type: 'string' }) name!: string;
  @ApiProperty({ type: 'string' }) source!: string;
  @ApiProperty({ type: 'string' }) body!: string;
  @ApiProperty({ type: 'boolean' }) enabled!: boolean;
  @ApiProperty({ type: 'string' }) updatedBy!: string;
}
export class OpsDigestPreferenceDto {
  @ApiProperty({ type: 'boolean' }) @IsBoolean() subscribed!: boolean;
  @ApiProperty({ type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  quietStart!: string;
  @ApiProperty({ type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  quietEnd!: string;
  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) version!: number;
}
export class OpsDigestCountDto {
  @ApiProperty({ type: 'string' }) source!: string;
  @ApiProperty({ type: 'integer', minimum: 0 }) open!: number;
  @ApiProperty({ type: 'integer', minimum: 0 }) overdue!: number;
}
export class OpsDigestSummaryDto {
  @ApiProperty({ type: 'integer', minimum: 0 }) open!: number;
  @ApiProperty({ type: 'integer', minimum: 0 }) overdue!: number;
  @ApiProperty({ type: () => OpsDigestCountDto, isArray: true }) sources!: OpsDigestCountDto[];
}
export class OpsDigestDeliveryDto {
  @ApiProperty({ type: 'string' }) id!: string;
  @ApiProperty({ type: 'string', format: 'date' }) day!: string;
  @ApiProperty({ enum: ['EMAIL', 'WECOM'] }) channel!: 'EMAIL' | 'WECOM';
  @ApiProperty({ type: 'string' }) recipientAdminId!: string;
  @ApiProperty({ type: 'string' }) status!: string;
  @ApiProperty({ type: 'string' }) provider!: string;
  @ApiProperty({ type: () => OpsDigestSummaryDto }) summary!: OpsDigestSummaryDto;
  @ApiProperty({ type: 'string', format: 'date-time' }) createdAt!: string;
  @ApiPropertyOptional({ type: 'string', format: 'date-time' }) sentAt?: string;
}
export class OpsRuleDefinitionDto {
  @ApiProperty({ type: 'string' }) key!: string;
  @ApiProperty({ type: 'string' }) label!: string;
  @ApiProperty({ type: 'string' }) feature!: string;
  @ApiProperty({ type: 'string' }) policyKey!: string;
  @ApiProperty({ type: () => PolicyObjectFieldDto, isArray: true }) params!: PolicyObjectFieldDto[];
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
