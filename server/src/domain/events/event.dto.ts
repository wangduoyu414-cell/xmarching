import { ApiProperty, ApiPropertyOptional, PartialType, PickType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  AdminContentDto,
  ContentFileRefDto,
  SeoInputDto,
  PublicContentQueryDto,
} from '../content/shared.dto';
import { CatalogQueryDto } from '../content/catalog.dto';
export const EVENT_PHASES = ['UPCOMING', 'ONGOING', 'ENDED'] as const;
export const REGISTRATION_STATES = ['NOT_OPEN', 'COMING_SOON', 'OPEN', 'FULL', 'CLOSED'] as const;
export const REGISTRATION_OVERRIDES = ['NOT_OPEN', 'OPEN', 'CLOSED', 'FULL'] as const;
export const REGISTRATION_MODES = ['CONTACT', 'ONLINE', 'EXTERNAL'] as const;
/** 联盟在这场赛事里的角色：主办、承办、协办、参与，或只是收录到全球赛历的外部赛事 */
export const EVENT_ALLIANCE_ROLES = [
  'HOST',
  'ORGANIZER',
  'CO_ORGANIZER',
  'PARTICIPANT',
  'LISTED',
] as const;
/** 日期精度：确定到日、只确定月份、待定（规划阶段） */
export const EVENT_DATE_PRECISIONS = ['DAY', 'MONTH', 'TBD'] as const;
export class EventVenueDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  address!: Record<string, string>;
  @ApiProperty({ type: Number, nullable: true })
  @ValidateIf((_o, v) => v !== null)
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-90)
  @Max(90)
  lat!: number | null;
  @ApiProperty({ type: Number, nullable: true })
  @ValidateIf((_o, v) => v !== null)
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-180)
  @Max(180)
  lng!: number | null;
}
export class EventDivisionDto {
  @ApiProperty() @Matches(/^[A-Za-z0-9_-]{1,30}$/) code!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  priceBase?: number;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'integer', minimum: 0 } })
  @ValidateIf((_o, v) => v !== undefined)
  @IsObject()
  priceOverrides?: Record<string, number>;
}
export class EventInputDto {
  @ApiProperty() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) @Length(3, 80) slug!: string;
  @ApiProperty() @IsString() @Length(26, 26) seasonId!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  summary!: Record<string, string>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  description!: Record<string, string>;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @Length(26, 26)
  coverFileId?: string | null;
  @ApiProperty({ format: 'date-time' }) @IsISO8601({ strict: true }) startAt!: string;
  @ApiProperty({ format: 'date-time' }) @IsISO8601({ strict: true }) endAt!: string;
  @ApiProperty() @IsString() @Length(1, 40) timezone!: string;
  @ApiProperty() @Matches(/^[A-Z]{2}$/) country!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  city!: Record<string, string>;
  @ApiProperty({ type: EventVenueDto })
  @IsObject()
  @ValidateNested()
  @Type(() => EventVenueDto)
  venue!: EventVenueDto;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true, require_tld: false })
  @MaxLength(500)
  mapUrl?: string | null;
  @ApiProperty({ type: [EventDivisionDto] })
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique((v: EventDivisionDto) => v.code)
  @ValidateNested({ each: true })
  @Type(() => EventDivisionDto)
  divisions!: EventDivisionDto[];
  @ApiPropertyOptional({ type: 'integer', minimum: 0, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  priceBase?: number | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer', minimum: 0 } })
  @IsObject()
  priceOverrides!: Record<string, number>;
  @ApiPropertyOptional({ enum: ['PER_TEAM', 'PER_PERSON'], default: 'PER_TEAM' })
  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(['PER_TEAM', 'PER_PERSON'])
  feeUnit?: 'PER_TEAM' | 'PER_PERSON';
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  @IsOptional()
  @IsObject()
  feeNote?: Record<string, string> | null;
  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 0, maximum: 1 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(1)
  memberDiscountRate?: number | null;
  @ApiPropertyOptional({
    enum: REGISTRATION_MODES,
    default: 'CONTACT',
    description: 'CONTACT 联系组委会；ONLINE 本站在线报名；EXTERNAL 到赛事官网报名',
  })
  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(REGISTRATION_MODES)
  registrationMode?: (typeof REGISTRATION_MODES)[number];
  @ApiPropertyOptional({ enum: EVENT_ALLIANCE_ROLES, default: 'HOST' })
  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(EVENT_ALLIANCE_ROLES)
  allianceRole?: (typeof EVENT_ALLIANCE_ROLES)[number];
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'string' },
    nullable: true,
    description: '主办方名称（收录的外部赛事必填）',
  })
  @IsOptional()
  @IsObject()
  organizer?: Record<string, string> | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: '赛事官网' })
  @IsOptional()
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true })
  @MaxLength(500)
  officialUrl?: string | null;
  @ApiPropertyOptional({
    enum: EVENT_DATE_PRECISIONS,
    default: 'DAY',
    description: 'MONTH 只显示月份；TBD 显示“时间待定”',
  })
  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(EVENT_DATE_PRECISIONS)
  datePrecision?: (typeof EVENT_DATE_PRECISIONS)[number];
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  registrationOpensAt?: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  registrationClosesAt?: string | null;
  @ApiPropertyOptional({ type: 'integer', nullable: true, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  quota?: number | null;
  @ApiPropertyOptional({ enum: REGISTRATION_OVERRIDES, nullable: true })
  @IsOptional()
  @IsIn(REGISTRATION_OVERRIDES)
  registrationStatusOverride?: (typeof REGISTRATION_OVERRIDES)[number] | null;
  @ApiProperty() @IsBoolean() allowInvitationLetter!: boolean;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  notes!: Record<string, string>;
  @ApiProperty() @IsBoolean() featured!: boolean;
  @ApiProperty({ type: SeoInputDto })
  @IsObject()
  @ValidateNested()
  @Type(() => SeoInputDto)
  seo!: SeoInputDto;
  @ApiPropertyOptional({ type: 'integer', default: 0 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  sort?: number;
}
export class EventPatchDto extends PartialType(EventInputDto, { skipNullProperties: false }) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
export class EventPublishDto {
  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) expectedVersion!: number;
}
export const EVENT_COPY_FIELDS = ['name', 'summary', 'description', 'coverFileId'] as const;
export class EventDraftFieldsDto extends PickType(EventInputDto, EVENT_COPY_FIELDS) {}
export class EventDraftVersionDto {
  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) baseVersion!: number;
  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) draftVersion!: number;
}
export class EventDraftSaveDto extends EventDraftVersionDto {
  @ApiProperty({ type: EventDraftFieldsDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => EventDraftFieldsDto)
  fields!: EventDraftFieldsDto;
}
export class EventDraftViewDto extends EventDraftVersionDto {
  @ApiProperty({ type: 'integer' }) eventVersion!: number;
  @ApiProperty() hasDraft!: boolean;
  @ApiProperty({ type: EventDraftFieldsDto }) fields!: EventDraftFieldsDto;
  @ApiProperty({ type: ContentFileRefDto, nullable: true }) cover!: ContentFileRefDto | null;
}
export class AdminEventQueryDto extends CatalogQueryDto {
  @ApiPropertyOptional({ enum: ['REVIEW'], description: 'Pending editorial review' })
  @IsOptional()
  @IsIn(['REVIEW'])
  queue?: 'REVIEW';
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(26, 26) seasonId?: string;
  @ApiPropertyOptional({ enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'PUBLISHED', 'ARCHIVED'])
  status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  @ApiPropertyOptional({ enum: REGISTRATION_MODES })
  @IsOptional()
  @IsIn(REGISTRATION_MODES)
  registrationMode?: (typeof REGISTRATION_MODES)[number];
  @ApiPropertyOptional({ enum: EVENT_ALLIANCE_ROLES })
  @IsOptional()
  @IsIn(EVENT_ALLIANCE_ROLES)
  allianceRole?: (typeof EVENT_ALLIANCE_ROLES)[number];
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Z]{2}$/) country?: string;
  @ApiPropertyOptional({
    description:
      'Inclusive start: YYYY-MM-DD at 00:00 Asia/Shanghai, or an ISO timestamp with timezone.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;
  @ApiPropertyOptional({
    description:
      'Inclusive end: the whole YYYY-MM-DD in Asia/Shanghai, or an exact ISO timestamp with timezone.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;
}
export class EventQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(26, 26) seasonId?: string;
  @ApiPropertyOptional({ type: 'integer', minimum: 1900, maximum: 2200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  @Max(2200)
  year?: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 4 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4)
  quarter?: number;
  @ApiPropertyOptional({ enum: EVENT_PHASES })
  @IsOptional()
  @IsIn(EVENT_PHASES)
  phase?: (typeof EVENT_PHASES)[number];
  @ApiPropertyOptional({ enum: REGISTRATION_STATES })
  @IsOptional()
  @IsIn(REGISTRATION_STATES)
  registrationStatus?: (typeof REGISTRATION_STATES)[number];
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Z]{2}$/) country?: string;
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  featured?: boolean;
}
export class AdminEventDto extends AdminContentDto {
  @ApiProperty() hasDraft!: boolean;
  @ApiProperty() slug!: string;
  @ApiProperty() seasonId!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) name!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) summary!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) description!: Record<
    string,
    string
  >;
  @ApiProperty({ type: ContentFileRefDto, nullable: true }) coverFileId!: ContentFileRefDto | null;
  @ApiProperty({ type: String, format: 'date-time' }) startAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) endAt!: Date;
  @ApiProperty() timezone!: string;
  @ApiProperty() country!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) city!: Record<
    string,
    string
  >;
  @ApiProperty({ type: EventVenueDto }) venue!: EventVenueDto;
  @ApiProperty({ type: String, nullable: true }) mapUrl!: string | null;
  @ApiProperty({ type: [EventDivisionDto] }) divisions!: EventDivisionDto[];
  @ApiProperty({ type: 'integer', nullable: true }) priceBase!: number | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' } })
  priceOverrides!: Record<string, number>;
  @ApiProperty({ enum: ['PER_TEAM', 'PER_PERSON'] }) feeUnit!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  feeNote!: Record<string, string> | null;
  @ApiProperty({ type: Number, nullable: true }) memberDiscountRate!: number | null;
  @ApiProperty({ enum: REGISTRATION_MODES }) registrationMode!: string;
  @ApiProperty({ enum: EVENT_ALLIANCE_ROLES }) allianceRole!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  organizer!: Record<string, string> | null;
  @ApiProperty({ type: String, nullable: true }) officialUrl!: string | null;
  @ApiProperty({ enum: EVENT_DATE_PRECISIONS }) datePrecision!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  registrationOpensAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  registrationClosesAt!: Date | null;
  @ApiProperty({ type: 'integer', nullable: true }) quota!: number | null;
  @ApiProperty({ enum: REGISTRATION_OVERRIDES, nullable: true }) registrationStatusOverride!:
    string | null;
  @ApiProperty() allowInvitationLetter!: boolean;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) notes!: Record<
    string,
    string
  >;
  @ApiProperty() featured!: boolean;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'] }) status!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) publishedAt!: Date | null;
  @ApiProperty({ type: SeoInputDto }) seo!: SeoInputDto;
  @ApiProperty({ enum: EVENT_PHASES }) phase!: string;
  @ApiProperty({ enum: REGISTRATION_STATES }) registrationStatus!: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 4 }) quarter!: number;
}
