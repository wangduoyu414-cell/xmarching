import { CustomerServiceItemDto } from './customer-services.dto';
import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
  OmitType,
  IntersectionType,
  PickType,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsISO8601,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';
import { ImageDto } from '../auth/user-response.dto';
import {
  AdminContentDto,
  DictionaryTranslationDto,
  ContentFileRefDto,
  I18nInfoDto,
  PriceViewDto,
  PublicContentQueryDto,
  SeoInputDto,
  SeoViewDto,
} from './shared.dto';
const CHANNELS = ['NEWS', 'LEARNING'];
const SCENES = ['GENERAL', 'EVENT', 'TRAINING', 'SHOP', 'MEMBERSHIP'];
export class ArticleCategoryInputDto {
  @ApiProperty() @Matches(/^[A-Z][A-Z0-9_]{0,29}$/) code!: string;
  @ApiProperty({ enum: CHANNELS }) @IsIn(CHANNELS) channel!: 'NEWS' | 'LEARNING';
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty({ enum: SCENES }) @IsIn(SCENES) customerServiceScene!: string;
  @ApiProperty() @IsBoolean() showAutoReply!: boolean;
  @ApiProperty() @IsBoolean() enabled!: boolean;
  @ApiPropertyOptional({ type: 'integer', default: 0 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  sort?: number;
}
export class ArticleCategoryPatchDto extends PartialType(ArticleCategoryInputDto, {
  skipNullProperties: false,
}) {}
export class AdminArticleCategoryDto extends IntersectionType(
  ArticleCategoryInputDto,
  DictionaryTranslationDto,
) {
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty({ type: 'integer' }) declare sort: number;
}
export class CategoryRefDto {
  @ApiProperty() code!: string;
  @ApiProperty({ enum: CHANNELS }) channel!: string;
  @ApiProperty() name!: string;
}
export class ActivityInputDto {
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  startAt!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  endAt!: string | null;
  @ApiProperty({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @Length(1, 60)
  timezone!: string | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  location!: Record<string, string>;
  @ApiProperty({ type: 'integer', nullable: true }) @IsOptional() @IsInt() @Min(0) priceBase!:
    number | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' }, nullable: true })
  @IsOptional()
  @IsObject()
  priceOverrides!: Record<string, number> | null;
  @ApiProperty({ type: 'integer', nullable: true }) @IsOptional() @IsInt() @Min(0) quota!:
    number | null;
  @ApiPropertyOptional({
    enum: ['CONTACT', 'ONLINE'],
    default: 'CONTACT',
    description: 'CONTACT 只提供咨询方式；ONLINE 开放在线报名（培训、研学）',
  })
  @IsOptional()
  @IsIn(['CONTACT', 'ONLINE'])
  registrationMode?: 'CONTACT' | 'ONLINE';
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    description: '报名截止',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  registrationClosesAt?: string | null;
  @ApiPropertyOptional({
    type: Boolean,
    default: false,
    description: '逐人登记参加者（姓名、出生日期、证件），研学出行时开启',
  })
  @IsOptional()
  @IsBoolean()
  collectParticipants?: boolean;
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 50, default: 10 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  maxPerEnrollment?: number;
}
export class ArticleInputDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @Length(26, 26)
  seasonId?: string | null;
  @ApiProperty() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) @Length(3, 80) slug!: string;
  @ApiProperty() @IsString() @Length(1, 30) categoryCode!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  title!: Record<string, string>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  summary!: Record<string, string>;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @Length(26, 26)
  coverFileId?: string | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  content!: Record<string, string>;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  author?: string | null;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  tags!: string[];
  @ApiProperty() @IsBoolean() pinned!: boolean;
  @ApiPropertyOptional({ type: ActivityInputDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => ActivityInputDto)
  activity?: ActivityInputDto | null;
  @ApiProperty({ type: SeoInputDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => SeoInputDto)
  seo!: SeoInputDto;
  @ApiPropertyOptional({ type: 'integer', default: 0 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  sort?: number;
}
export class ArticlePatchDto extends PartialType(ArticleInputDto, { skipNullProperties: false }) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
export class ArticlePublishDto {
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    description: 'Version reviewed by the publisher; required for restricted daily publishers.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  expectedVersion?: number;
  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  scheduledAt?: string;
}
export class ArticleOfflineDto extends PickType(ArticlePublishDto, ['expectedVersion'] as const) {}
export class ArticleDraftFieldsDto extends PickType(ArticleInputDto, [
  'title',
  'summary',
  'content',
  'coverFileId',
  'author',
  'tags',
  'seo',
] as const) {}
export class ArticleDraftVersionDto {
  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) baseVersion!: number;
  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) draftVersion!: number;
}
export class ArticleDraftSaveDto extends ArticleDraftVersionDto {
  @ApiProperty({ type: ArticleDraftFieldsDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => ArticleDraftFieldsDto)
  fields!: ArticleDraftFieldsDto;
}
export class ArticleDraftViewDto extends ArticleDraftVersionDto {
  @ApiProperty({ type: 'integer' }) articleVersion!: number;
  @ApiProperty() hasDraft!: boolean;
  @ApiProperty({ type: ArticleDraftFieldsDto }) fields!: ArticleDraftFieldsDto;
  @ApiProperty({ type: ContentFileRefDto, nullable: true }) cover!: ContentFileRefDto | null;
}
export class ArticleCategoryQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional({ enum: CHANNELS }) @IsOptional() @IsIn(CHANNELS) channel?:
    'NEWS' | 'LEARNING';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) category?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) tag?: string;
  @ApiPropertyOptional({
    type: 'integer',
    description: '只看挂在这个赛季的文章（赛季页的“本届报道”）',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  @Max(2200)
  season?: number;
}
export class ArticleQueryDto extends ArticleCategoryQueryDto {
  @ApiPropertyOptional({ enum: ['learn.camps.examples'] })
  @IsOptional()
  @IsIn(['learn.camps.examples'])
  placement?: 'learn.camps.examples';
}
export class AdminArticleQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ['REVIEW'], description: 'Pending editorial review' })
  @IsOptional()
  @IsIn(['REVIEW'])
  queue?: 'REVIEW';
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(26, 26) seasonId?: string;
  @ApiPropertyOptional({ enum: CHANNELS }) @IsOptional() @IsIn(CHANNELS) channel?:
    'NEWS' | 'LEARNING';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) categoryCode?: string;
  @ApiPropertyOptional({ enum: ['DRAFT', 'SCHEDULED', 'PUBLISHED', 'OFFLINE'] })
  @IsOptional()
  @IsIn(['DRAFT', 'SCHEDULED', 'PUBLISHED', 'OFFLINE'])
  status?: 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'OFFLINE';
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  pinned?: boolean;
  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  deleted = false;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) q?: string;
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
export class AdminArticleDto extends AdminContentDto {
  @ApiProperty() hasDraft!: boolean;
  @ApiProperty({ type: String, nullable: true }) seasonId!: string | null;
  @ApiProperty() slug!: string;
  @ApiProperty() categoryCode!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) title!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) summary!: Record<
    string,
    string
  >;
  @ApiProperty({ type: ContentFileRefDto, nullable: true }) coverFileId!: ContentFileRefDto | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) content!: Record<
    string,
    string
  >;
  @ApiProperty({ type: String, nullable: true }) author!: string | null;
  @ApiProperty({ type: [String] }) tags!: string[];
  @ApiProperty() pinned!: boolean;
  @ApiProperty({ type: ActivityInputDto, nullable: true }) activity!: ActivityInputDto | null;
  @ApiProperty({ enum: ['DRAFT', 'SCHEDULED', 'PUBLISHED', 'OFFLINE'] }) status!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) scheduledAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) publishedAt!: Date | null;
  @ApiProperty({ type: 'integer' }) viewCount!: number;
  @ApiProperty({ type: SeoInputDto }) seo!: SeoInputDto;
}
export class ActivityViewDto {
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) startAt!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) endAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) timezone!: string | null;
  @ApiProperty() location!: string;
  @ApiProperty({ type: PriceViewDto, nullable: true }) price!: PriceViewDto | null;
  @ApiProperty({ type: 'integer', nullable: true }) quota!: number | null;
  @ApiProperty({ enum: ['CONTACT', 'ONLINE'] }) registrationMode!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  registrationClosesAt!: string | null;
  @ApiProperty() collectParticipants!: boolean;
  @ApiProperty({ type: 'integer' }) maxPerEnrollment!: number;
  @ApiProperty({ type: 'integer', nullable: true, description: '剩余名额（按人计）' })
  remainingQuota!: number | null;
  @ApiProperty({
    enum: ['CONTACT_ONLY', 'OPEN', 'CLOSED', 'FULL'],
    description: '在线报名状态',
  })
  registrationStatus!: string;
}
export class ArticleCardDto extends I18nInfoDto {
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ type: CategoryRefDto }) category!: CategoryRefDto;
  @ApiProperty() title!: string;
  @ApiProperty() summary!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) cover!: ImageDto | null;
  @ApiProperty({ type: String, format: 'date-time' }) publishedAt!: Date;
  @ApiProperty() pinned!: boolean;
  @ApiProperty({ type: [String] }) tags!: string[];
  @ApiProperty({ type: ActivityViewDto, nullable: true }) activity!: ActivityViewDto | null;
}
export class ArticleNeighborDto {
  @ApiProperty() slug!: string;
  @ApiProperty() title!: string;
}
export class ArticleDetailDto extends ArticleCardDto {
  @ApiProperty() content!: string;
  @ApiProperty({ type: String, nullable: true }) author!: string | null;
  @ApiProperty({ type: 'integer' }) viewCount!: number;
  @ApiProperty({ type: ArticleNeighborDto, nullable: true }) prev!: ArticleNeighborDto | null;
  @ApiProperty({ type: ArticleNeighborDto, nullable: true }) next!: ArticleNeighborDto | null;
  @ApiProperty({ type: [ArticleCardDto] }) related!: ArticleCardDto[];
  @ApiProperty({ type: [CustomerServiceItemDto] }) customerServices!: CustomerServiceItemDto[];
  @ApiProperty() showAutoReply!: boolean;
  @ApiProperty({ type: SeoViewDto }) seo!: SeoViewDto;
  @ApiProperty({ type: [String] }) availableLocales!: string[];
}

export class CategoryQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: CHANNELS }) @IsOptional() @IsIn(CHANNELS) channel?:
    'NEWS' | 'LEARNING';
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  enabled?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) q?: string;
}
export class ArticlePreviewDto extends OmitType(ArticleDetailDto, ['publishedAt'] as const) {
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) publishedAt!: Date | null;
}
