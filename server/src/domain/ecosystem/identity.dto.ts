import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsDefined,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PlanRecordDto, PolicyValueDto, ResolvedPolicyDto } from './shared.dto';

export class PersonaInputDto {
  @ApiProperty({
    enum: [
      'STUDENT',
      'PARENT',
      'TEACHER',
      'COACH',
      'CHOREOGRAPHER',
      'ARRANGER',
      'PERFORMER',
      'EXPERT',
      'JUDGE',
      'ORG_MEMBER',
      'ENTHUSIAST',
    ],
  })
  @IsIn([
    'STUDENT',
    'PARENT',
    'TEACHER',
    'COACH',
    'CHOREOGRAPHER',
    'ARRANGER',
    'PERFORMER',
    'EXPERT',
    'JUDGE',
    'ORG_MEMBER',
    'ENTHUSIAST',
  ])
  persona!:
    | 'STUDENT'
    | 'PARENT'
    | 'TEACHER'
    | 'COACH'
    | 'CHOREOGRAPHER'
    | 'ARRANGER'
    | 'PERFORMER'
    | 'EXPERT'
    | 'JUDGE'
    | 'ORG_MEMBER'
    | 'ENTHUSIAST';
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  primary!: boolean;
}

export class PersonaPatchDto extends PartialType(PersonaInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class PersonaDto extends PlanRecordDto {
  @ApiProperty({
    enum: [
      'STUDENT',
      'PARENT',
      'TEACHER',
      'COACH',
      'CHOREOGRAPHER',
      'ARRANGER',
      'PERFORMER',
      'EXPERT',
      'JUDGE',
      'ORG_MEMBER',
      'ENTHUSIAST',
    ],
  })
  persona!:
    | 'STUDENT'
    | 'PARENT'
    | 'TEACHER'
    | 'COACH'
    | 'CHOREOGRAPHER'
    | 'ARRANGER'
    | 'PERFORMER'
    | 'EXPERT'
    | 'JUDGE'
    | 'ORG_MEMBER'
    | 'ENTHUSIAST';
  @ApiProperty({ type: 'boolean' })
  primary!: boolean;
  @ApiProperty({ enum: ['SELF_DECLARED', 'VERIFIED', 'REVOKED'] })
  status!: 'SELF_DECLARED' | 'VERIFIED' | 'REVOKED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  verificationId?: string;
}

export class ScopeRoleInputDto {
  @ApiPropertyOptional({
    type: 'string',
    maxLength: 64,
    nullable: true,
    description: 'null leaves this role awaiting assignment',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @MinLength(1)
  userId?: string | null;
  @ApiProperty({
    enum: [
      'REGION_ADMIN',
      'SCHOOL_ADMIN',
      'TEAM_ADMIN',
      'TEAM_COACH',
      'SECTION_LEADER',
      'CHANNEL_ADMIN',
      'MODERATOR',
      'ORG_ADMIN',
      'ORG_STAFF',
      'CAMP_HEAD',
    ],
  })
  @IsIn([
    'REGION_ADMIN',
    'SCHOOL_ADMIN',
    'TEAM_ADMIN',
    'TEAM_COACH',
    'SECTION_LEADER',
    'CHANNEL_ADMIN',
    'MODERATOR',
    'ORG_ADMIN',
    'ORG_STAFF',
    'CAMP_HEAD',
  ])
  role!:
    | 'REGION_ADMIN'
    | 'SCHOOL_ADMIN'
    | 'TEAM_ADMIN'
    | 'TEAM_COACH'
    | 'SECTION_LEADER'
    | 'CHANNEL_ADMIN'
    | 'MODERATOR'
    | 'ORG_ADMIN'
    | 'ORG_STAFF'
    | 'CAMP_HEAD';
  @ApiProperty({
    enum: ['PLATFORM', 'REGION', 'SCHOOL', 'TEAM', 'SECTION', 'CHANNEL', 'SPACE', 'ORG', 'CAMP'],
  })
  @IsIn(['PLATFORM', 'REGION', 'SCHOOL', 'TEAM', 'SECTION', 'CHANNEL', 'SPACE', 'ORG', 'CAMP'])
  scopeType!:
    'PLATFORM' | 'REGION' | 'SCHOOL' | 'TEAM' | 'SECTION' | 'CHANNEL' | 'SPACE' | 'ORG' | 'CAMP';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  scopeId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time', nullable: true })
  @IsOptional()
  @IsDateString()
  startsAt?: string | null;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time', nullable: true })
  @IsOptional()
  @IsDateString()
  endsAt?: string | null;
}

export class ScopeRolePatchDto extends PartialType(ScopeRoleInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class ScopeRoleDto extends PlanRecordDto {
  @ApiPropertyOptional() name?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  userId?: string;
  @ApiProperty({
    enum: [
      'REGION_ADMIN',
      'SCHOOL_ADMIN',
      'TEAM_ADMIN',
      'TEAM_COACH',
      'SECTION_LEADER',
      'CHANNEL_ADMIN',
      'MODERATOR',
      'ORG_ADMIN',
      'ORG_STAFF',
      'CAMP_HEAD',
    ],
  })
  role!:
    | 'REGION_ADMIN'
    | 'SCHOOL_ADMIN'
    | 'TEAM_ADMIN'
    | 'TEAM_COACH'
    | 'SECTION_LEADER'
    | 'CHANNEL_ADMIN'
    | 'MODERATOR'
    | 'ORG_ADMIN'
    | 'ORG_STAFF'
    | 'CAMP_HEAD';
  @ApiProperty({
    enum: ['PLATFORM', 'REGION', 'SCHOOL', 'TEAM', 'SECTION', 'CHANNEL', 'SPACE', 'ORG', 'CAMP'],
  })
  scopeType!:
    'PLATFORM' | 'REGION' | 'SCHOOL' | 'TEAM' | 'SECTION' | 'CHANNEL' | 'SPACE' | 'ORG' | 'CAMP';
  @ApiProperty({ type: 'string', maxLength: 64 })
  scopeId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  label?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  startsAt?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  endsAt?: string;
  @ApiProperty({ enum: ['ACTIVE', 'PLACEHOLDER', 'EXPIRED', 'REVOKED'] })
  status!: 'ACTIVE' | 'PLACEHOLDER' | 'EXPIRED' | 'REVOKED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  assignedBy?: string;
}

export class RegionInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  code!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 32, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  parentCode?: string | null;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  name!: string;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  enabled!: boolean;
}

export class RegionPatchDto extends PartialType(RegionInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class RegionDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) version!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  code!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  parentCode?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  name!: string;
  @ApiProperty({ type: 'boolean' })
  enabled!: boolean;
}

export class PublicRegionQueryDto {
  @ApiPropertyOptional({ type: String, maxLength: 35 })
  @IsOptional()
  @IsString()
  @MaxLength(35)
  lang?: string;
}

export class PublicRegionDto {
  @ApiProperty({ type: String }) code!: string;
  @ApiProperty({ type: String, description: 'Configured region name; currently single-language.' })
  name!: string;
  @ApiProperty({ type: String, enum: ['CN'] }) parentCode!: string;
}

export class TabItemDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  key!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  label!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  icon!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  path!: string;
}

export class TabConfigInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  persona!: string;
  @ApiProperty({ type: () => TabItemDto, isArray: true })
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayMinSize(5)
  @IsDefined()
  @ValidateNested({ each: true })
  @Type(() => TabItemDto)
  tabs!: TabItemDto[];
}

export class TabConfigPatchDto extends PartialType(TabConfigInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class TabConfigDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  persona!: string;
  @ApiProperty({ type: () => TabItemDto, isArray: true })
  tabs!: TabItemDto[];
}

export class SeasonPhaseInputDto {
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  year!: number;
  @ApiProperty({ enum: ['WINTER', 'SPRING', 'SHOW', 'REVIEW'] })
  @IsIn(['WINTER', 'SPRING', 'SHOW', 'REVIEW'])
  phase!: 'WINTER' | 'SPRING' | 'SHOW' | 'REVIEW';
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  startsAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  endsAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  modules!: string[];
}

export class SeasonPhasePatchDto extends PartialType(SeasonPhaseInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class SeasonPhaseDto extends PlanRecordDto {
  @ApiProperty({ type: 'integer', minimum: 0 })
  year!: number;
  @ApiProperty({ enum: ['WINTER', 'SPRING', 'SHOW', 'REVIEW'] })
  phase!: 'WINTER' | 'SPRING' | 'SHOW' | 'REVIEW';
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  startsAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  endsAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  modules!: string[];
}

export class PolicyFieldRuleDto {
  @ApiProperty() key!: string;
  @ApiProperty({ enum: ['BOOL', 'ENUM', 'NUMBER', 'TIME', 'TIMEZONE'] }) kind!: string;
  @ApiProperty({ enum: ['AND', 'OR', 'MIN', 'MAX', 'RANK', 'REPLACE'] }) merge!: string;
  @ApiPropertyOptional({ type: String, isArray: true }) options?: string[];
  @ApiPropertyOptional({ type: Number }) min?: number;
  @ApiPropertyOptional({ type: Number }) max?: number;
  @ApiPropertyOptional() fixed?: string;
}

export class PolicyKeyDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  key!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  label!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  group!: string;
  @ApiProperty({ enum: ['BOOL', 'ENUM', 'NUMBER', 'DURATION', 'TIME_RANGE', 'OBJECT'] })
  valueType!: 'BOOL' | 'ENUM' | 'NUMBER' | 'DURATION' | 'TIME_RANGE' | 'OBJECT';
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  options!: string[];
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  allowedScopes!: string[];
  @ApiProperty({ type: 'string', maxLength: 200 })
  strictest!: string;
  @ApiProperty({ type: () => PolicyValueDto })
  minorDefault!: PolicyValueDto;
  @ApiProperty({ type: () => PolicyValueDto })
  adultDefault!: PolicyValueDto;
  @ApiProperty({ type: 'boolean' })
  platformLocked!: boolean;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  description!: string;
  @ApiPropertyOptional({ type: Number }) min?: number;
  @ApiPropertyOptional({ type: Number }) max?: number;
  @ApiPropertyOptional({ type: Boolean }) integer?: boolean;
  @ApiProperty({ type: () => PolicyFieldRuleDto, isArray: true }) fields!: PolicyFieldRuleDto[];
}

export class PolicySettingInputDto {
  @ApiProperty({ type: () => PolicyValueDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => PolicyValueDto)
  value!: PolicyValueDto;
  @ApiPropertyOptional({ type: 'boolean' })
  @IsOptional()
  @IsBoolean()
  locked?: boolean;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  reason!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class PolicySettingDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  key!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  scopeType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  scopeId!: string;
  @ApiProperty({ type: () => PolicyValueDto })
  value!: PolicyValueDto;
  @ApiProperty({ type: 'boolean' })
  locked!: boolean;
  @ApiProperty({ type: 'integer', minimum: 0 })
  version!: number;
  @ApiProperty({ type: 'string', maxLength: 64 })
  updatedBy!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  updatedAt!: string;
  @ApiPropertyOptional({ type: Boolean, description: 'False means inherited; version is zero' })
  configured?: boolean;
  @ApiPropertyOptional({ type: () => ResolvedPolicyDto }) effective?: ResolvedPolicyDto;
}

export class PolicyAuditDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  key!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  scopeType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  scopeId!: string;
  @ApiPropertyOptional({ type: () => PolicyValueDto })
  before?: PolicyValueDto;
  @ApiPropertyOptional({ type: Boolean }) beforeLocked?: boolean;
  @ApiProperty({ type: () => PolicyValueDto })
  after!: PolicyValueDto;
  @ApiProperty({ type: Boolean }) afterLocked!: boolean;
  @ApiProperty({ enum: ['admin', 'user'] }) actorType!: 'admin' | 'user';
  @ApiProperty({ type: 'string', maxLength: 64 })
  actorId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  reason!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  at!: string;
}

export class PolicySettingAdminInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  key!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  scopeType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  scopeId!: string;
  @ApiProperty({ type: () => PolicyValueDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => PolicyValueDto)
  value!: PolicyValueDto;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  locked!: boolean;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  reason!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class FeatureFlagDto {
  @ApiPropertyOptional({
    description:
      'Whether community submissions are enabled for this request. Per-space rules still apply.',
  })
  writeEnabled?: boolean;
  @ApiProperty({ type: 'string', maxLength: 200 })
  key!: string;
  @ApiProperty({ type: 'boolean' })
  enabled!: boolean;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  description!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  version!: number;
  @ApiProperty({
    type: 'boolean',
    description: 'Enabled and every hard external-provider dependency is connected',
  })
  available!: boolean;
  @ApiPropertyOptional({
    enum: ['FLAG_OFF', 'PROVIDER_OFF'],
    description: 'Present only when available is false; FLAG_OFF takes priority',
  })
  unavailableReason?: 'FLAG_OFF' | 'PROVIDER_OFF';
  @ApiPropertyOptional({
    enum: ['IM', 'COMPANION', 'PAYMENT'],
    isArray: true,
    description:
      'Dependent but unconnected external providers (hard or soft); omitted when none. Reported even while the flag is off.',
  })
  missingProviders?: ('IM' | 'COMPANION' | 'PAYMENT')[];
}

export class FeatureFlagInputDto {
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  enabled!: boolean;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  reason!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class IdentitySnapshotDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  userId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  persona!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  verificationStatus!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  displayName!: string;
  @ApiProperty({ type: () => ScopeRoleDto, isArray: true })
  scopeRoles!: ScopeRoleDto[];
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  capturedAt!: string;
}

export class ScopeTreeNodeDto {
  @ApiProperty() id!: string;
  @ApiPropertyOptional() parentId?: string;
  @ApiProperty({
    enum: ['PLATFORM', 'REGION', 'SCHOOL', 'TEAM', 'ORG', 'CAMP', 'SPACE', 'LIVE', 'CHANNEL'],
  })
  scopeType!:
    'PLATFORM' | 'REGION' | 'SCHOOL' | 'TEAM' | 'ORG' | 'CAMP' | 'SPACE' | 'LIVE' | 'CHANNEL';
  @ApiProperty() scopeId!: string;
  @ApiProperty() label!: string;
  @ApiProperty({ type: 'integer', minimum: 0 }) assignedCount!: number;
  @ApiProperty({ type: 'integer', minimum: 0 }) placeholderCount!: number;
}

export class ScopeAssigneeDto {
  @ApiProperty() id!: string;
  @ApiProperty() displayName!: string;
}
