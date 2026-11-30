import { I18nInfoDto } from '../content/shared.dto';
import { IsDefined } from 'class-validator';
import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
  OmitType,
  IntersectionType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsBoolean,
  IsInt,
  IsNumber,
  Min,
  IsObject,
  IsString,
  MaxLength,
  IsDateString,
  IsUrl,
  ValidateNested,
  IsArray,
  ArrayMaxSize,
  IsOptional,
  IsEmail,
} from 'class-validator';
import { PlanRecordDto, PlanMoneyDto, PlanListQueryDto } from './shared.dto';
import { ImageDto } from '../auth/user-response.dto';

export class OrgQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional({ type: String, maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  orgId?: string;
  @ApiPropertyOptional({ type: String, maxLength: 35 })
  @IsOptional()
  @IsString()
  @MaxLength(35)
  declare lang?: string;
}

export class OrganizationInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  slug!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty({
    enum: [
      'FACTORY',
      'BRAND',
      'DEALER',
      'REPAIR_RENTAL',
      'STUDIO',
      'SERVICE',
      'PERFORMANCE_TROUPE',
      'AGENCY',
      'ASSOCIATION',
      'TRAINING',
      'BASE',
      'OTHER',
    ],
  })
  @IsIn([
    'FACTORY',
    'BRAND',
    'DEALER',
    'REPAIR_RENTAL',
    'STUDIO',
    'SERVICE',
    'PERFORMANCE_TROUPE',
    'AGENCY',
    'ASSOCIATION',
    'TRAINING',
    'BASE',
    'OTHER',
  ])
  type!:
    | 'FACTORY'
    | 'BRAND'
    | 'DEALER'
    | 'REPAIR_RENTAL'
    | 'STUDIO'
    | 'SERVICE'
    | 'PERFORMANCE_TROUPE'
    | 'AGENCY'
    | 'ASSOCIATION'
    | 'TRAINING'
    | 'BASE'
    | 'OTHER';
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  categories!: string[];
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  regionCode!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  city?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  logoFileId?: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  @IsOptional()
  @IsObject()
  intro?: Record<string, string>;
  @ApiPropertyOptional({ type: 'string', maxLength: 500, format: 'uri' })
  @IsOptional()
  @MaxLength(500)
  @IsUrl({ protocols: ['https', 'http'], require_tld: false })
  website?: string;
}

export class OrganizationPatchDto extends PartialType(OrganizationInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class OrganizationAdminPatchDto extends OrganizationPatchDto {
  @ApiPropertyOptional({ type: Boolean }) @IsOptional() @IsBoolean() foundingPartner?: boolean;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsDateString()
  foundingPartnerUntil?: string | null;
  @ApiPropertyOptional({ type: String, maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  foundingBenefits?: string;
  @ApiPropertyOptional({ type: String, maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  foundingObligations?: string;
}

export class OrganizationDto extends PlanRecordDto {
  @ApiPropertyOptional({ type: String }) mergedIntoId?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  slug!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  name!: Record<string, string>;
  @ApiProperty({
    enum: [
      'FACTORY',
      'BRAND',
      'DEALER',
      'REPAIR_RENTAL',
      'STUDIO',
      'SERVICE',
      'PERFORMANCE_TROUPE',
      'AGENCY',
      'ASSOCIATION',
      'TRAINING',
      'BASE',
      'OTHER',
    ],
  })
  type!:
    | 'FACTORY'
    | 'BRAND'
    | 'DEALER'
    | 'REPAIR_RENTAL'
    | 'STUDIO'
    | 'SERVICE'
    | 'PERFORMANCE_TROUPE'
    | 'AGENCY'
    | 'ASSOCIATION'
    | 'TRAINING'
    | 'BASE'
    | 'OTHER';
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  categories!: string[];
  @ApiProperty({ type: 'string', maxLength: 200 })
  regionCode!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  city?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  logoFileId?: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  intro?: Record<string, string>;
  @ApiPropertyOptional({ type: 'string', maxLength: 2048, format: 'uri' })
  website?: string;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED', 'HIDDEN', 'MERGED'] })
  status!: 'DRAFT' | 'PUBLISHED' | 'HIDDEN' | 'MERGED';
  @ApiProperty({ enum: ['UNCLAIMED', 'CLAIMED'] })
  claimStatus!: 'UNCLAIMED' | 'CLAIMED';
  @ApiProperty({ enum: ['NONE', 'ACTIVE', 'GRACE', 'EXPIRED'] })
  membershipStatus!: 'NONE' | 'ACTIVE' | 'GRACE' | 'EXPIRED';
  @ApiProperty({ type: 'boolean' })
  foundingPartner!: boolean;
  @ApiPropertyOptional({ type: String }) foundingBenefits?: string;
  @ApiPropertyOptional({ type: String }) foundingObligations?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  foundingPartnerUntil?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  partnerId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  baseId?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  payoutStatus!: string;
}

export class OrgMemberInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  userId!: string;
  @ApiProperty({ enum: ['OWNER', 'ADMIN', 'STAFF'] })
  @IsIn(['OWNER', 'ADMIN', 'STAFF'])
  role!: 'OWNER' | 'ADMIN' | 'STAFF';
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;
}

export class OrgMemberPatchDto extends PartialType(OrgMemberInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class OrgMemberDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  userId!: string;
  @ApiProperty({ enum: ['OWNER', 'ADMIN', 'STAFF'] })
  role!: 'OWNER' | 'ADMIN' | 'STAFF';
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  title?: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  orgId!: string;
  @ApiProperty({ enum: ['ACTIVE', 'INVITED', 'REVOKED'] })
  status!: 'ACTIVE' | 'INVITED' | 'REVOKED';
}

export class MyOrgMembershipDto extends I18nInfoDto {
  @ApiProperty() orgId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) logo!: ImageDto | null;
  @ApiProperty({ enum: ['OWNER', 'ADMIN', 'STAFF'] }) role!: 'OWNER' | 'ADMIN' | 'STAFF';
  @ApiProperty({
    enum: ['ACTIVE'],
    description:
      'Only currently accessible memberships are listed; active ORG_ADMIN scope maps to ADMIN.',
  })
  status!: 'ACTIVE';
  @ApiProperty({ enum: ['UNCLAIMED', 'CLAIMED'] }) claimStatus!: 'UNCLAIMED' | 'CLAIMED';
  @ApiProperty({ enum: ['NONE', 'ACTIVE', 'GRACE', 'EXPIRED'] }) membershipStatus!:
    'NONE' | 'ACTIVE' | 'GRACE' | 'EXPIRED';
}

export class OrgCategoryInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  code!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string', maxLength: 200 } })
  @IsObject()
  name!: Record<string, string>;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  parentCode?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  rfqTemplateId?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  defaultLeadDays!: number;
}

export class OrgCategoryPatchDto extends PartialType(OrgCategoryInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class OrgCategoryDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  code!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string', maxLength: 200 } })
  name!: Record<string, string>;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  parentCode?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  rfqTemplateId?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  defaultLeadDays!: number;
}

export class OrgCategoryPublicDto extends IntersectionType(
  OmitType(OrgCategoryDto, ['name'] as const),
  I18nInfoDto,
) {
  @ApiProperty({ type: String, maxLength: 200 }) name!: string;
}

export class OrgBenefitsDto {
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  monthlyQuotes!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  products!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  weeklyBrandPosts!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  memberSeats!: number;
  @ApiProperty({ enum: ['BASIC', 'STANDARD', 'ADVANCED'] })
  @IsIn(['BASIC', 'STANDARD', 'ADVANCED'])
  analyticsTier!: 'BASIC' | 'STANDARD' | 'ADVANCED';
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  publishOpportunities!: boolean;
}

export class OrgPlanInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  code!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  name!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  annualPrice!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  currency!: string;
  @ApiProperty({ type: () => OrgBenefitsDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => OrgBenefitsDto)
  benefits!: OrgBenefitsDto;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  enabled!: boolean;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  sort!: number;
}

export class OrgPlanPatchDto extends PartialType(OrgPlanInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class OrgPlanDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  code!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  name!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  annualPrice!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  currency!: string;
  @ApiProperty({ type: () => OrgBenefitsDto })
  benefits!: OrgBenefitsDto;
  @ApiProperty({ type: 'boolean' })
  enabled!: boolean;
  @ApiProperty({ type: 'integer', minimum: 0 })
  sort!: number;
}

export class OrgPromotionInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  name!: string;
  @ApiProperty({ enum: ['FREE', 'DISCOUNT_RATE', 'FIXED_PRICE'] })
  @IsIn(['FREE', 'DISCOUNT_RATE', 'FIXED_PRICE'])
  kind!: 'FREE' | 'DISCOUNT_RATE' | 'FIXED_PRICE';
  @ApiProperty({ type: 'number', minimum: 0 })
  @IsNumber()
  @Min(0)
  value!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  durationMonths!: number;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  joinFrom!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  joinTo!: string;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  orgTypes!: string[];
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  regionCodes!: string[];
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  foundingPartnerOnly!: boolean;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  autoApply!: boolean;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  priority!: number;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  enabled!: boolean;
}

export class OrgPromotionPatchDto extends PartialType(OrgPromotionInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class OrgPromotionDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  name!: string;
  @ApiProperty({ enum: ['FREE', 'DISCOUNT_RATE', 'FIXED_PRICE'] })
  kind!: 'FREE' | 'DISCOUNT_RATE' | 'FIXED_PRICE';
  @ApiProperty({ type: 'number', minimum: 0 })
  value!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  durationMonths!: number;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  joinFrom!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  joinTo!: string;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  orgTypes!: string[];
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  regionCodes!: string[];
  @ApiProperty({ type: 'boolean' })
  foundingPartnerOnly!: boolean;
  @ApiProperty({ type: 'boolean' })
  autoApply!: boolean;
  @ApiProperty({ type: 'integer', minimum: 0 })
  priority!: number;
  @ApiProperty({ type: 'boolean' })
  enabled!: boolean;
}

export class OrgPlanOfferDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) durationMonths!: number;
  @ApiPropertyOptional({ type: String }) appliedPromotionId?: string;
  @ApiProperty({ type: () => OrgPlanDto })
  plan!: OrgPlanDto;
  @ApiProperty({ type: () => OrgPromotionDto, isArray: true })
  promotions!: OrgPromotionDto[];
  @ApiProperty({ type: 'integer', minimum: 0 })
  payableAmount!: number;
}

export class OrgSubscriptionInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  planId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  promotionId?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  expectedAmount!: number;
}

export class OrgSubscriptionDto extends PlanRecordDto {
  @ApiProperty({ type: 'integer', minimum: 0 }) amountBase!: number;
  @ApiProperty({ type: String, format: 'date-time' }) paymentDeadlineAt!: string;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) paidAt?: string;
  @ApiProperty({ type: OrgBenefitsDto }) benefits!: OrgBenefitsDto;
  @ApiProperty({ type: 'string', maxLength: 64 })
  orgId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  planId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  promotionId?: string;
  @ApiProperty({ enum: ['PENDING_PAYMENT', 'ACTIVE', 'GRACE', 'EXPIRED', 'CANCELLED'] })
  status!: 'PENDING_PAYMENT' | 'ACTIVE' | 'GRACE' | 'EXPIRED' | 'CANCELLED';
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  startAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  endAt!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  graceUntil?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  listPrice!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  payAmount!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  currency!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  paymentId?: string;
  @ApiProperty({ type: 'boolean' })
  paidOffline!: boolean;
}

export class OrgInvoiceRequestInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  taxNo!: string;
  @ApiProperty({ enum: ['NORMAL', 'VAT_SPECIAL'] })
  @IsIn(['NORMAL', 'VAT_SPECIAL'])
  type!: 'NORMAL' | 'VAT_SPECIAL';
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  @IsEmail()
  email!: string;
}

export class OrgInvoiceRequestPatchDto extends PartialType(OrgInvoiceRequestInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class OrgInvoiceRequestDto extends PlanRecordDto {
  @ApiPropertyOptional({
    type: String,
    format: 'uri',
    description: '当前机构管理者或后台可读，签名有效期 300 秒',
  })
  fileUrl?: string;
  @ApiPropertyOptional({ type: String }) reason?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  taxNo!: string;
  @ApiProperty({ enum: ['NORMAL', 'VAT_SPECIAL'] })
  type!: 'NORMAL' | 'VAT_SPECIAL';
  @ApiProperty({ type: 'string', maxLength: 200 })
  email!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  subscriptionId!: string;
  @ApiProperty({ enum: ['PENDING', 'ISSUED', 'REJECTED'] })
  status!: 'PENDING' | 'ISSUED' | 'REJECTED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  fileId?: string;
}

export class OrgProductInputDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  @IsOptional()
  @IsObject()
  description?: Record<string, string>;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  imageFileIds!: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 64, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  gearModelId?: string | null;
  @ApiPropertyOptional({ type: () => PlanMoneyDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => PlanMoneyDto)
  price?: PlanMoneyDto | null;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  enabled!: boolean;
}

export class OrgProductPatchDto extends PartialType(OrgProductInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}
export class AdminOrgProductInputDto extends OrgProductInputDto {
  @ApiProperty({ type: String, maxLength: 64 }) @IsString() @MaxLength(64) orgId!: string;
}
export class OrgInvoiceRejectDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiProperty({ type: String, maxLength: 2000 }) @IsString() @MaxLength(2000) reason!: string;
}
export class OrgOfflineRefundDto {
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiProperty({ minimum: 0 }) @IsInt() @Min(0) amount!: number;
  @ApiProperty() @IsString() @MaxLength(3) currency!: string;
  @ApiProperty({ format: 'date-time' }) @IsDateString() refundedAt!: string;
  @ApiProperty() @IsString() @MaxLength(200) reference!: string;
  @ApiProperty() @IsString() @MaxLength(200) reason!: string;
}

export class OrgProductDto extends PlanRecordDto {
  @ApiProperty({ type: ImageDto, isArray: true }) images!: ImageDto[];
  @ApiProperty({ type: 'integer', minimum: 0 }) teamCount!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  name!: Record<string, string>;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  description?: Record<string, string>;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  imageFileIds!: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  gearModelId?: string;
  @ApiPropertyOptional({ type: () => PlanMoneyDto })
  price?: PlanMoneyDto;
  @ApiProperty({ type: 'boolean' })
  enabled!: boolean;
  @ApiProperty({ type: 'string', maxLength: 64 })
  orgId!: string;
}

export class OrgStatsDto {
  @ApiProperty({ type: Number, nullable: true, minimum: 0, maximum: 1 }) responseRate!:
    number | null;
  @ApiProperty({ type: Number, nullable: true, minimum: 0 }) averageResponseHours!: number | null;
  @ApiProperty({ type: 'integer', minimum: 0 }) teamsUsing!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  profileViews!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  productViews!: number;
  @ApiProperty({ type: 'integer', minimum: 0, nullable: true })
  matchedRequests!: number | null;
  @ApiProperty({ type: 'integer', minimum: 0, nullable: true })
  quotes!: number | null;
  @ApiProperty({ type: 'integer', minimum: 0, nullable: true })
  completedDeals!: number | null;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  periodFrom!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  periodTo!: string;
}

export class OrgCenterDto {
  @ApiProperty({ type: () => OrganizationDto })
  organization!: OrganizationDto;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  roles!: string[];
  @ApiProperty({ type: () => OrgStatsDto })
  stats!: OrgStatsDto;
  @ApiPropertyOptional({ type: () => OrgSubscriptionDto })
  subscription?: OrgSubscriptionDto;
}

export class InvoiceIssueInputDto {
  @ApiProperty({ type: 'string', maxLength: 64, format: 'org-invoice' })
  @IsString()
  @MaxLength(64)
  fileId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}
