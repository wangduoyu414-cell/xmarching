import { CS_SCENES } from './customer-services.dto';
import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
  ApiExtraModels,
  getSchemaPath,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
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
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';
import { AdminContentDto, ContentFileRefDto } from './shared.dto';
export const LEADER_POSITIONS = [
  'PRESIDENT',
  'VICE_PRESIDENT',
  'SECRETARY_GENERAL',
  'DEPUTY_SECRETARY_GENERAL',
  'COUNCIL',
  'OTHER',
] as const;
export const BANNER_LINK_TYPES = [
  'NONE',
  'EVENT',
  'ARTICLE',
  'PRODUCT',
  'WORK',
  'PAGE',
  'URL',
] as const;
export const SERVICE_SCENES = CS_SCENES;
export class CatalogInputDto {
  @ApiPropertyOptional({ type: 'integer', default: 0 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  sort?: number;
}
export class CatalogQueryDto extends PaginationDto {
  @ApiPropertyOptional({ type: Boolean, default: false })
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  deleted = false;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) q?: string;
}
export class EnabledCatalogQueryDto extends CatalogQueryDto {
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  enabled?: boolean;
}
export class PublishedCatalogQueryDto extends CatalogQueryDto {
  @ApiPropertyOptional({ enum: ['DRAFT', 'PUBLISHED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'PUBLISHED'])
  status?: 'DRAFT' | 'PUBLISHED';
}
export class BannerQueryDto extends EnabledCatalogQueryDto {
  @ApiPropertyOptional({ enum: ['HOME_HERO'] })
  @IsOptional()
  @IsIn(['HOME_HERO'])
  position?: string;
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  active?: boolean;
}
export class LeaderQueryDto extends EnabledCatalogQueryDto {
  @ApiPropertyOptional({ enum: LEADER_POSITIONS })
  @IsOptional()
  @IsIn(LEADER_POSITIONS)
  position?: string;
}
export class ExpertQueryDto extends PublishedCatalogQueryDto {
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  featured?: boolean;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Z]{2}$/) country?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z][A-Z0-9_]{0,29}$/)
  specialty?: string;
}
export class CustomerServiceAdminQueryDto extends EnabledCatalogQueryDto {
  @ApiPropertyOptional({ enum: SERVICE_SCENES }) @IsOptional() @IsIn(SERVICE_SCENES) scene?: string;
}

export class BannerInputDto extends CatalogInputDto {
  @ApiProperty({ enum: ['HOME_HERO'] }) @IsIn(['HOME_HERO']) position!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  title!: Record<string, string>;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  @IsOptional()
  @IsObject()
  subtitle?: Record<string, string> | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  imagePc!: Record<string, string>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  imageMobile!: Record<string, string>;
  @ApiProperty({ enum: BANNER_LINK_TYPES }) @IsIn(BANNER_LINK_TYPES) linkType!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  linkTarget?: string | null;
  @ApiProperty({ type: Boolean }) @IsBoolean() openInNewTab!: boolean;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  startAt?: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  endAt?: string | null;
  @ApiProperty({ type: Boolean }) @IsBoolean() enabled!: boolean;
}
export class BannerPatchDto extends PartialType(BannerInputDto, { skipNullProperties: false }) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
@ApiExtraModels(ContentFileRefDto)
export class AdminBannerDto extends AdminContentDto {
  @ApiProperty({ enum: ['HOME_HERO'] }) position!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) title!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  subtitle!: Record<string, string> | null;
  @ApiProperty({ type: 'object', additionalProperties: { $ref: getSchemaPath(ContentFileRefDto) } })
  imagePc!: Record<string, ContentFileRefDto>;
  @ApiProperty({ type: 'object', additionalProperties: { $ref: getSchemaPath(ContentFileRefDto) } })
  imageMobile!: Record<string, ContentFileRefDto>;
  @ApiProperty({ enum: BANNER_LINK_TYPES }) linkType!: string;
  @ApiProperty({ type: String, nullable: true }) linkTarget!: string | null;
  @ApiProperty({ type: Boolean }) openInNewTab!: boolean;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) startAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) endAt!: Date | null;
  @ApiProperty({ type: Boolean }) enabled!: boolean;
}
export class PartnerInputDto extends CatalogInputDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty({ type: String }) @IsString() @Length(26, 26) logoFileId!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_tld: false })
  @MaxLength(500)
  url?: string | null;
  @ApiProperty({ type: Boolean }) @IsBoolean() enabled!: boolean;
}
export class PartnerPatchDto extends PartialType(PartnerInputDto, { skipNullProperties: false }) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
@ApiExtraModels(ContentFileRefDto)
export class AdminPartnerDto extends AdminContentDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) name!: Record<
    string,
    string
  >;
  @ApiProperty({ type: ContentFileRefDto }) logoFileId!: ContentFileRefDto;
  @ApiProperty({ type: String, nullable: true }) url!: string | null;
  @ApiProperty({ type: Boolean }) enabled!: boolean;
}
export class AboutStatInputDto extends CatalogInputDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  label!: Record<string, string>;
  @ApiProperty({}) @IsString() @MaxLength(20) value!: string;
  @ApiProperty({ type: Boolean }) @IsBoolean() enabled!: boolean;
}
export class AboutStatPatchDto extends PartialType(AboutStatInputDto, {
  skipNullProperties: false,
}) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
@ApiExtraModels(ContentFileRefDto)
export class AdminAboutStatDto extends AdminContentDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) label!: Record<
    string,
    string
  >;
  @ApiProperty({}) value!: string;
  @ApiProperty({ type: Boolean }) enabled!: boolean;
}
export class BaseInputDto extends CatalogInputDto {
  @ApiProperty({}) @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) @Length(3, 80) slug!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  region!: Record<string, string>;
  @ApiProperty({ type: String }) @IsString() @Length(26, 26) coverFileId!: string;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @Length(26, 26, { each: true })
  gallery!: string[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  summary!: Record<string, string>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  content!: Record<string, string>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  address!: Record<string, string>;
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-90)
  @Max(90)
  lat?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-180)
  @Max(180)
  lng?: number | null;
}
export class BasePatchDto extends PartialType(BaseInputDto, { skipNullProperties: false }) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
@ApiExtraModels(ContentFileRefDto)
export class AdminBaseDto extends AdminContentDto {
  @ApiProperty({}) slug!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) name!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) region!: Record<
    string,
    string
  >;
  @ApiProperty({ type: ContentFileRefDto }) coverFileId!: ContentFileRefDto;
  @ApiProperty({ type: [ContentFileRefDto] }) gallery!: ContentFileRefDto[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) summary!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) content!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) address!: Record<
    string,
    string
  >;
  @ApiProperty({ type: Number, nullable: true }) lat!: number | null;
  @ApiProperty({ type: Number, nullable: true }) lng!: number | null;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED'] }) status!: string;
}
export class LeaderInputDto extends CatalogInputDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @Length(26, 26)
  avatarFileId?: string | null;
  @ApiProperty({}) @Matches(/^[A-Z]{2}$/) country!: string;
  @ApiProperty({ enum: LEADER_POSITIONS }) @IsIn(LEADER_POSITIONS) position!: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  @IsOptional()
  @IsObject()
  positionLabel?: Record<string, string> | null;
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'string' },
    nullable: true,
    description: '省份或地区（展示为“中国 · 浙江”）',
  })
  @IsOptional()
  @IsObject()
  region?: Record<string, string> | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'ISO 3166-2 地区码，用于地图定位，例如 CN-ZJ',
  })
  @IsOptional()
  @Matches(/^[A-Z]{2}-[A-Z0-9]{1,3}$/)
  regionCode?: string | null;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  @IsOptional()
  @IsObject()
  bio?: Record<string, string> | null;
  @ApiProperty({ type: Boolean }) @IsBoolean() enabled!: boolean;
}
export class LeaderPatchDto extends PartialType(LeaderInputDto, { skipNullProperties: false }) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
@ApiExtraModels(ContentFileRefDto)
export class AdminLeaderDto extends AdminContentDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) name!: Record<
    string,
    string
  >;
  @ApiProperty({ type: ContentFileRefDto, nullable: true }) avatarFileId!: ContentFileRefDto | null;
  @ApiProperty({}) country!: string;
  @ApiProperty({ enum: LEADER_POSITIONS }) position!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  positionLabel!: Record<string, string> | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  region!: Record<string, string> | null;
  @ApiProperty({ type: String, nullable: true }) regionCode!: string | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  bio!: Record<string, string> | null;
  @ApiProperty({ type: Boolean }) enabled!: boolean;
}
export class ExpertInputDto extends CatalogInputDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty({ type: String }) @IsString() @Length(26, 26) photoFileId!: string;
  @ApiProperty({}) @Matches(/^[A-Z]{2}$/) country!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  city!: Record<string, string>;
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-90)
  @Max(90)
  lat?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-180)
  @Max(180)
  lng?: number | null;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(40)
  @IsString({ each: true })
  @Matches(/^[A-Z][A-Z0-9_]{0,29}$/, { each: true })
  specialties!: string[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  title!: Record<string, string>;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  @IsOptional()
  @IsObject()
  bio?: Record<string, string> | null;
  @ApiProperty({ type: Boolean }) @IsBoolean() featured!: boolean;
}
export class ExpertPatchDto extends PartialType(ExpertInputDto, { skipNullProperties: false }) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
@ApiExtraModels(ContentFileRefDto)
export class AdminExpertDto extends AdminContentDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) name!: Record<
    string,
    string
  >;
  @ApiProperty({ type: ContentFileRefDto }) photoFileId!: ContentFileRefDto;
  @ApiProperty({}) country!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) city!: Record<
    string,
    string
  >;
  @ApiProperty({ type: Number, nullable: true }) lat!: number | null;
  @ApiProperty({ type: Number, nullable: true }) lng!: number | null;
  @ApiProperty({ type: [String] }) specialties!: string[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) title!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  bio!: Record<string, string> | null;
  @ApiProperty({ type: Boolean }) featured!: boolean;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED'] }) status!: string;
}
export class CustomerServiceInputDto extends CatalogInputDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 2048,
    description: '企业微信生成的 HTTPS 客服链接，保留原参数；不填则不开启链接入口',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  serviceUrl?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 128,
    description:
      '可用 {scene}、{targetId}、{lang}；替换并编码后不超过 128 字节；客服链接须含 enc_scene',
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  sceneParamTemplate?: string | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @Length(26, 26)
  avatarFileId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  wechatId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @Length(26, 26)
  wechatQrFileId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string | null;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(40)
  @IsString({ each: true })
  @Length(1, 10, { each: true })
  languages!: string[];
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(40)
  @IsIn(SERVICE_SCENES, { each: true })
  scenes!: string[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  workingHours!: Record<string, string>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  autoReply!: Record<string, string>;
  @ApiProperty({ type: Boolean }) @IsBoolean() enabled!: boolean;
}
export class CustomerServicePatchDto extends PartialType(CustomerServiceInputDto, {
  skipNullProperties: false,
}) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
@ApiExtraModels(ContentFileRefDto)
export class AdminCustomerServiceDto extends AdminContentDto {
  @ApiProperty({ type: String, nullable: true }) serviceUrl!: string | null;
  @ApiProperty({ type: String, nullable: true }) sceneParamTemplate!: string | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) name!: Record<
    string,
    string
  >;
  @ApiProperty({ type: ContentFileRefDto, nullable: true }) avatarFileId!: ContentFileRefDto | null;
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true }) wechatId!: string | null;
  @ApiProperty({ type: ContentFileRefDto, nullable: true })
  wechatQrFileId!: ContentFileRefDto | null;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
  @ApiProperty({ type: [String] }) languages!: string[];
  @ApiProperty({ type: [String] }) scenes!: string[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) workingHours!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) autoReply!: Record<
    string,
    string
  >;
  @ApiProperty({ type: Boolean }) enabled!: boolean;
}
