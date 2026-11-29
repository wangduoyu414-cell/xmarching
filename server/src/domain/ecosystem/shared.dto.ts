import { PolicyValueShape } from './policy-value';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsBoolean,
  IsInt,
  IsNumber,
  Min,
  IsString,
  MaxLength,
  IsDateString,
  IsUrl,
  ValidateNested,
  IsArray,
  ArrayMaxSize,
  IsOptional,
  IsEmpty,
} from 'class-validator';
import { PublicContentQueryDto } from '../content/shared.dto';

export class PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  version!: number;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  createdAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  updatedAt!: string;
}

export class PlanOkDto {
  @ApiProperty({ type: 'boolean' })
  ok!: boolean;
}

export class PlanReasonDto {
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  reason!: string;
}

export class PlanVersionDto {
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class PlanDecisionDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] })
  @IsIn(['APPROVE', 'REJECT'])
  decision!: 'APPROVE' | 'REJECT';
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  reason?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class PlanFileDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 2048, format: 'uri' })
  url?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  expiresAt?: string;
}

export class PlanMoneyDto {
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  amount!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  currency!: string;
}

export class PlanTargetDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  targetType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  targetId!: string;
}

export class PlanListQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  status?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  region?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  scopeType?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  scopeId?: string;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  year?: number;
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
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  category?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsOptional()
  @IsDateString()
  from?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsOptional()
  @IsDateString()
  to?: string;
}

export class PlanExportDto {
  @ApiProperty({ type: () => PlanFileDto })
  file!: PlanFileDto;
  @ApiProperty({ enum: ['PDF', 'XLSX', 'ZIP', 'PNG'] })
  format!: 'PDF' | 'XLSX' | 'ZIP' | 'PNG';
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  expiresAt!: string;
}

export class PlanIdInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  id!: string;
}

export class PlanScopeDto {
  @ApiProperty({
    enum: [
      'PLATFORM',
      'REGION',
      'SCHOOL',
      'TEAM',
      'SECTION',
      'CHANNEL',
      'SPACE',
      'PROJECT',
      'ORG',
      'CAMP',
      'CATEGORY',
      'EVENT',
      'LIVE',
      'PARENT',
      'USER',
    ],
  })
  @IsIn([
    'PLATFORM',
    'REGION',
    'SCHOOL',
    'TEAM',
    'SECTION',
    'CHANNEL',
    'SPACE',
    'PROJECT',
    'ORG',
    'CAMP',
    'CATEGORY',
    'EVENT',
    'LIVE',
    'PARENT',
    'USER',
  ])
  scopeType!:
    | 'PLATFORM'
    | 'REGION'
    | 'SCHOOL'
    | 'TEAM'
    | 'SECTION'
    | 'CHANNEL'
    | 'SPACE'
    | 'PROJECT'
    | 'ORG'
    | 'CAMP'
    | 'CATEGORY'
    | 'EVENT'
    | 'LIVE'
    | 'PARENT'
    | 'USER';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  scopeId!: string;
}

export class PlanAnchorDto {
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  startMs!: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  endMs?: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  set?: string;
  @ApiPropertyOptional({ type: 'number', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  count?: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  shapes?: string[];
}

export class PlanMetricValueDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  key!: string;
  @ApiProperty({ type: 'number', minimum: 0 })
  value!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  label!: string;
}

export class PolicyObjectFieldDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  key!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  value!: string;
}

export class PolicyQuietWindowDto {
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 1439 }) startMinute!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 1440 }) endMinute!: number;
}

export class PolicyValueDto {
  @ApiProperty({ enum: ['BOOL', 'ENUM', 'NUMBER', 'DURATION', 'TIME_RANGE', 'OBJECT'] })
  @IsIn(['BOOL', 'ENUM', 'NUMBER', 'DURATION', 'TIME_RANGE', 'OBJECT'])
  @PolicyValueShape()
  kind!: 'BOOL' | 'ENUM' | 'NUMBER' | 'DURATION' | 'TIME_RANGE' | 'OBJECT';
  @ApiPropertyOptional({ type: 'boolean' })
  @IsOptional()
  @IsBoolean()
  boolean?: boolean;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  choice?: string;
  @ApiPropertyOptional({ type: 'number', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  number?: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  start?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  end?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  timezone?: string;
  @ApiPropertyOptional({
    type: () => PolicyQuietWindowDto,
    isArray: true,
    readOnly: true,
    description:
      'Resolved TIME_RANGE only: exact union in local minutes, end exclusive. Empty means off; 0..1440 means all day. When present, use these windows instead of the start/end display hint. Settings accept only start/end/timezone.',
  })
  @IsEmpty()
  windows?: PolicyQuietWindowDto[];
  @ApiPropertyOptional({ type: () => PolicyObjectFieldDto, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PolicyObjectFieldDto)
  fields?: PolicyObjectFieldDto[];
}

export class PolicyContextDto {
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  regionId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  schoolId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  teamId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sectionId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  projectId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  channelId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  spaceId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  orgId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  campId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  categoryId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  eventId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  liveId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  subjectUserId?: string;
}

export class PolicyResolveQueryDto {
  @ApiProperty({
    type: 'string',
    maxLength: 4000,
    description: 'Comma-separated keys, or * for all keys',
  })
  @IsString()
  @MaxLength(4000)
  keys!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  context?: string;
}

export class PolicySourceDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  scopeType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  scopeId!: string;
  @ApiProperty({ type: () => PolicyValueDto })
  value!: PolicyValueDto;
  @ApiProperty({ type: 'boolean' })
  locked!: boolean;
  @ApiPropertyOptional({
    type: 'boolean',
    description: 'Catalog fallback rather than a saved setting',
  })
  default?: boolean;
  @ApiPropertyOptional({
    type: 'boolean',
    description: 'False when an ancestor lock blocks this saved setting',
  })
  applied?: boolean;
}

export class ResolvedPolicyDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  key!: string;
  @ApiProperty({ type: () => PolicyValueDto })
  value!: PolicyValueDto;
  @ApiProperty({ type: () => PolicySourceDto, isArray: true })
  sources!: PolicySourceDto[];
  @ApiProperty({ type: 'boolean' })
  isMinor!: boolean;
  @ApiProperty({ type: 'boolean' })
  featureEnabled!: boolean;
}

export class PlanPayInputDto {
  @ApiPropertyOptional({ minimum: 1 }) @IsOptional() @IsInt() @Min(1) expectedAmountBase?: number;
  @ApiProperty({ enum: ['WECHAT_JSAPI', 'WECHAT_NATIVE', 'ALIPAY_PAGE', 'MOCK'] })
  @IsIn(['WECHAT_JSAPI', 'WECHAT_NATIVE', 'ALIPAY_PAGE', 'MOCK'])
  method!: 'WECHAT_JSAPI' | 'WECHAT_NATIVE' | 'ALIPAY_PAGE' | 'MOCK';
  @ApiPropertyOptional({ type: 'string', maxLength: 2048, format: 'uri' })
  @IsOptional()
  @IsUrl({ protocols: ['https', 'http'], require_tld: false })
  returnUrl?: string;
}

export class PlanPaymentDto {
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  parameters?: Record<string, string>;
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ enum: ['PENDING', 'PAID', 'CLOSED', 'FAILED', 'REFUNDING', 'REFUNDED'] })
  status!: 'PENDING' | 'PAID' | 'CLOSED' | 'FAILED' | 'REFUNDING' | 'REFUNDED';
  @ApiProperty({ type: 'integer', minimum: 0 })
  amount!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  currency!: string;
  @ApiProperty({ enum: ['MOCK', 'WECHAT', 'ALIPAY'] })
  provider!: 'MOCK' | 'WECHAT' | 'ALIPAY';
  @ApiProperty({ enum: ['NONE', 'REDIRECT', 'QR', 'JSAPI'] })
  action!: 'NONE' | 'REDIRECT' | 'QR' | 'JSAPI';
  @ApiPropertyOptional({ type: 'string', maxLength: 2048, format: 'uri' })
  url?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  expiresAt?: string;
}

export class ConfirmOfflineInputDto {
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  amount!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  currency!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  paidAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  reference!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  reason!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}
