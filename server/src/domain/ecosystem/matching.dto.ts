import { IsDefined } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsBoolean,
  IsInt,
  IsNumber,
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
import { ResumeItemDto } from './graph.dto';
import { PlanRecordDto, PlanListQueryDto } from './shared.dto';

export class MatchingQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) requestId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) orgId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) buyerId?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsIn(['TEAM', 'SCHOOL', 'ORG', 'PERSON'])
  buyerType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) providerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(['ORG', 'PERSON']) providerType?: string;
}

export class MatchingCloseDto {
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiProperty() @IsString() @MaxLength(2000) reason!: string;
}

export class RfqOptionDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  value!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  label!: string;
}

export class RfqFieldDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  key!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  label!: string;
  @ApiProperty({
    enum: ['TEXT', 'NUMBER', 'SINGLE_SELECT', 'MULTI_SELECT', 'DATE', 'FILE', 'DIMENSIONS'],
  })
  @IsIn(['TEXT', 'NUMBER', 'SINGLE_SELECT', 'MULTI_SELECT', 'DATE', 'FILE', 'DIMENSIONS'])
  type!: 'TEXT' | 'NUMBER' | 'SINGLE_SELECT' | 'MULTI_SELECT' | 'DATE' | 'FILE' | 'DIMENSIONS';
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  required!: boolean;
  @ApiPropertyOptional({ type: () => RfqOptionDto, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => RfqOptionDto)
  options?: RfqOptionDto[];
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  unit?: string;
}

export class RfqTemplateInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  categoryCode!: string;
  @ApiProperty({ type: () => RfqFieldDto, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsDefined()
  @ValidateNested({ each: true })
  @Type(() => RfqFieldDto)
  fields!: RfqFieldDto[];
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  requiredAttachments!: string[];
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  enabled!: boolean;
}

export class RfqTemplatePatchDto extends PartialType(RfqTemplateInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class RfqTemplateDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  categoryCode!: string;
  @ApiProperty({ type: () => RfqFieldDto, isArray: true })
  fields!: RfqFieldDto[];
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  requiredAttachments!: string[];
  @ApiProperty({ type: 'boolean' })
  enabled!: boolean;
}

export class RfqAnswerDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  key!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  text?: string;
  @ApiPropertyOptional({ type: 'number', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  number?: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  choices?: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date' })
  @IsOptional()
  @IsDateString()
  date?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64, isArray: true, format: 'matching-file' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  fileIds?: string[];
  @ApiPropertyOptional({ type: 'number', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  width?: number;
  @ApiPropertyOptional({ type: 'number', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  height?: number;
  @ApiPropertyOptional({ type: 'number', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  depth?: number;
}

export class MatchingRequestInputDto {
  @ApiProperty({ enum: ['TEAM', 'SCHOOL', 'ORG', 'PERSON'] })
  @IsIn(['TEAM', 'SCHOOL', 'ORG', 'PERSON'])
  buyerType!: 'TEAM' | 'SCHOOL' | 'ORG' | 'PERSON';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  buyerId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  categoryCode!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  templateVersion!: number;
  @ApiProperty({ type: () => RfqAnswerDto, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsDefined()
  @ValidateNested({ each: true })
  @Type(() => RfqAnswerDto)
  fields!: RfqAnswerDto[];
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  quantity!: number;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date' })
  @IsDateString()
  deliveryDate!: string;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  budgetMin?: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  budgetMax?: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  currency!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  regionCode!: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true, format: 'matching-file' })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  attachments!: string[];
  @ApiProperty({ enum: ['ALL', 'REGION', 'SELECTED'] })
  @IsIn(['ALL', 'REGION', 'SELECTED'])
  audience!: 'ALL' | 'REGION' | 'SELECTED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  selectedOrgIds?: string[];
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  anonymous!: boolean;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  displayName?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  checklistItemId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  eventId?: string;
}

export class MatchingRequestPatchDto extends PartialType(MatchingRequestInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class MatchingRequestDto extends PlanRecordDto {
  @ApiProperty({ enum: ['TEAM', 'SCHOOL', 'ORG', 'PERSON'] })
  buyerType!: 'TEAM' | 'SCHOOL' | 'ORG' | 'PERSON';
  @ApiPropertyOptional({
    type: 'string',
    maxLength: 64,
    description: '匿名需求仅买方、后台及获选机构可见',
  })
  buyerId?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  categoryCode!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  templateVersion!: number;
  @ApiProperty({ type: () => RfqFieldDto, isArray: true }) templateFields!: RfqFieldDto[];
  @ApiProperty({ type: String, isArray: true }) requiredAttachments!: string[];
  @ApiProperty({ type: () => RfqAnswerDto, isArray: true })
  fields!: RfqAnswerDto[];
  @ApiProperty({ type: 'integer', minimum: 0 })
  quantity!: number;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date' })
  deliveryDate!: string;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  budgetMin?: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  budgetMax?: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  currency!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  regionCode!: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  attachments!: string[];
  @ApiProperty({ enum: ['ALL', 'REGION', 'SELECTED'] })
  audience!: 'ALL' | 'REGION' | 'SELECTED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64, isArray: true })
  selectedOrgIds?: string[];
  @ApiProperty({ type: 'boolean' })
  anonymous!: boolean;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  displayName?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  checklistItemId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  eventId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  createdBy?: string;
  @ApiProperty({
    enum: ['DRAFT', 'OPEN', 'EVALUATING', 'AWARDED', 'COMPLETED', 'CANCELLED', 'EXPIRED'],
  })
  status!: 'DRAFT' | 'OPEN' | 'EVALUATING' | 'AWARDED' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED';
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  expiresAt!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  closeReason?: string;
}

export class MatchingQuoteInputDto {
  @ApiProperty({ enum: ['ORG', 'PERSON'] })
  @IsIn(['ORG', 'PERSON'])
  providerType!: 'ORG' | 'PERSON';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  providerId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  amount!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  currency!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  leadTimeDays!: number;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  sampleOffered!: boolean;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  notes?: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true, format: 'matching-file' })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  attachments!: string[];
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  validUntil!: string;
}

export class MatchingQuotePatchDto extends PartialType(MatchingQuoteInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class MatchingQuoteDto extends PlanRecordDto {
  @ApiProperty() providerName!: string;
  @ApiProperty({ enum: ['ORG', 'PERSON'] })
  providerType!: 'ORG' | 'PERSON';
  @ApiProperty({ type: 'string', maxLength: 64 })
  providerId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  amount!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  currency!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  leadTimeDays!: number;
  @ApiProperty({ type: 'boolean' })
  sampleOffered!: boolean;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  notes?: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true, format: 'matching-file' })
  attachments!: string[];
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  validUntil!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  requestId!: string;
  @ApiProperty({
    enum: ['SUBMITTED', 'WITHDRAWN', 'SHORTLISTED', 'AWARDED', 'DECLINED', 'EXPIRED'],
  })
  status!: 'SUBMITTED' | 'WITHDRAWN' | 'SHORTLISTED' | 'AWARDED' | 'DECLINED' | 'EXPIRED';
}

export class AwardQuoteInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  quoteId!: string;
  @ApiProperty({ enum: ['MATCH_ONLY', 'PLATFORM_PAY'] })
  @IsIn(['MATCH_ONLY', 'PLATFORM_PAY'])
  mode!: 'MATCH_ONLY' | 'PLATFORM_PAY';
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  expectedAmount!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class MatchingDealDto {
  @ApiPropertyOptional({ format: 'date-time' }) paymentDeadlineAt?: string;
  @ApiPropertyOptional({ format: 'date-time' }) paidAt?: string;
  @ApiPropertyOptional({ format: 'date-time' }) buyerConfirmedAt?: string;
  @ApiPropertyOptional({ format: 'date-time' }) providerConfirmedAt?: string;
  @ApiPropertyOptional() deliveryNote?: string;
  @ApiProperty({ type: [String] }) attachmentIds!: string[];
  @ApiPropertyOptional({ enum: ['BUYER', 'PROVIDER'] }) cancelRequestedBy?: string;
  @ApiPropertyOptional() cancelReason?: string;
  @ApiProperty({ type: [String] }) nextSteps!: string[];
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  requestId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  quoteId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  buyerType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  buyerId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  providerType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  providerId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  amount!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  currency!: string;
  @ApiProperty({ enum: ['MATCH_ONLY', 'PLATFORM_PAY'] })
  mode!: 'MATCH_ONLY' | 'PLATFORM_PAY';
  @ApiProperty({
    enum: [
      'AWARDED',
      'AWAITING_PAYMENT',
      'PAID_HELD',
      'DELIVERED',
      'CONFIRMED',
      'COMPLETED',
      'SETTLED',
      'DISPUTED',
      'REFUNDED',
      'REFUNDING',
      'CANCELLED',
    ],
  })
  status!:
    | 'AWARDED'
    | 'AWAITING_PAYMENT'
    | 'PAID_HELD'
    | 'DELIVERED'
    | 'CONFIRMED'
    | 'COMPLETED'
    | 'SETTLED'
    | 'DISPUTED'
    | 'REFUNDED'
    | 'REFUNDING'
    | 'CANCELLED';
  @ApiProperty({ type: 'number', minimum: 0 })
  commissionRate!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  commissionAmount!: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  paymentId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  settlementId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  deliveredAt?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  confirmedAt?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  autoConfirmAt?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  disputeCaseId?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  version!: number;
}

export class DealDeliveryInputDto {
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  note!: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true, format: 'matching-file' })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  attachmentIds!: string[];
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class DealDecisionInputDto {
  @ApiProperty({ enum: ['REFUND', 'CONFIRM'] })
  @IsIn(['REFUND', 'CONFIRM'])
  decision!: 'REFUND' | 'CONFIRM';
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  reason!: string;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  amount?: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class ComparisonQueryDto {
  @ApiProperty({ enum: ['xlsx', 'pdf'] })
  @IsIn(['xlsx', 'pdf'])
  format!: 'xlsx' | 'pdf';
}

export class MatchingSettlementDto {
  @ApiProperty() provider!: string;
  @ApiPropertyOptional() reference?: string;
  @ApiPropertyOptional() failure?: string;
  @ApiProperty({
    description:
      'True until the actual channel fee has been reconciled; netAmount is not yet confirmed proceeds.',
  })
  feePending!: boolean;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 }) feeAmount?: number;
  @ApiProperty() version!: number;
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  dealId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  providerId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  grossAmount!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  commission!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  netAmount!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  currency!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  splitRequestNo?: string;
  @ApiProperty({ enum: ['PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'UNCERTAIN'] })
  status!: 'PENDING' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED' | 'UNCERTAIN';
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  settledAt?: string;
}

export class DealReviewInputDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  quality!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  timeliness!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  communication!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  value!: number;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  text!: string;
}

export class DealReviewPatchDto extends PartialType(DealReviewInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class DealReviewDto extends PlanRecordDto {
  @ApiProperty({ enum: ['ORG', 'PERSON'] }) providerType!: string;
  @ApiPropertyOptional() replyStatus?: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 5 })
  quality!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 5 })
  timeliness!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 5 })
  communication!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 5 })
  value!: number;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  text!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  dealId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  reviewerUserId?: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  providerId!: string;
  @ApiProperty({ enum: ['PENDING_REVIEW', 'PUBLISHED', 'HIDDEN'] })
  status!: 'PENDING_REVIEW' | 'PUBLISHED' | 'HIDDEN';
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  reply?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  replyAt?: string;
}

export class ReviewReplyInputDto {
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  text!: string;
}

export class OpportunityInputDto {
  @ApiProperty({ enum: ['TEAM', 'ORG', 'ALLIANCE'] })
  @IsIn(['TEAM', 'ORG', 'ALLIANCE'])
  posterType!: 'TEAM' | 'ORG' | 'ALLIANCE';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  posterId!: string;
  @ApiProperty({
    enum: [
      'BAND_RECRUIT',
      'COMMERCIAL_GIG',
      'PARADE',
      'RESIDENCY',
      'PRO_MUSICIAN',
      'COACH_JOB',
      'CHOREO_PROJECT',
      'AUDITION_CAMP',
      'USED_EQUIPMENT',
      'RENTAL_EQUIPMENT',
    ],
  })
  @IsIn([
    'BAND_RECRUIT',
    'COMMERCIAL_GIG',
    'PARADE',
    'RESIDENCY',
    'PRO_MUSICIAN',
    'COACH_JOB',
    'CHOREO_PROJECT',
    'AUDITION_CAMP',
    'USED_EQUIPMENT',
    'RENTAL_EQUIPMENT',
  ])
  type!:
    | 'BAND_RECRUIT'
    | 'COMMERCIAL_GIG'
    | 'PARADE'
    | 'RESIDENCY'
    | 'PRO_MUSICIAN'
    | 'COACH_JOB'
    | 'CHOREO_PROJECT'
    | 'AUDITION_CAMP'
    | 'USED_EQUIPMENT'
    | 'RENTAL_EQUIPMENT';
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  description!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  requirements!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  regionCode!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  startsAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  endsAt!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  compensation?: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  deadline!: string;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  acceptsMinors!: boolean;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  needsGuardianConsent!: boolean;
}

export class OpportunityPatchDto extends PartialType(OpportunityInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class OpportunityPosterDto {
  @ApiProperty({ enum: ['TEAM', 'ORG', 'ALLIANCE'] }) type!: string;
  @ApiProperty({ description: 'TEAM/ORG 的 slug；平台联盟为 about' }) slug!: string;
  @ApiProperty() name!: string;
}
export class OpportunityDto extends PlanRecordDto {
  @ApiPropertyOptional({ type: OpportunityPosterDto, nullable: true })
  poster?: OpportunityPosterDto | null;
  @ApiProperty({ type: Boolean }) commercial!: boolean;
  @ApiProperty({ enum: ['TEAM', 'ORG', 'ALLIANCE'] })
  posterType!: 'TEAM' | 'ORG' | 'ALLIANCE';
  @ApiProperty({ type: 'string', maxLength: 64 })
  posterId!: string;
  @ApiProperty({
    enum: [
      'BAND_RECRUIT',
      'COMMERCIAL_GIG',
      'PARADE',
      'RESIDENCY',
      'PRO_MUSICIAN',
      'COACH_JOB',
      'CHOREO_PROJECT',
      'AUDITION_CAMP',
      'USED_EQUIPMENT',
      'RENTAL_EQUIPMENT',
    ],
  })
  type!:
    | 'BAND_RECRUIT'
    | 'COMMERCIAL_GIG'
    | 'PARADE'
    | 'RESIDENCY'
    | 'PRO_MUSICIAN'
    | 'COACH_JOB'
    | 'CHOREO_PROJECT'
    | 'AUDITION_CAMP'
    | 'USED_EQUIPMENT'
    | 'RENTAL_EQUIPMENT';
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  description!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  requirements!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  regionCode!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  startsAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  endsAt!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  compensation?: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  deadline!: string;
  @ApiProperty({ type: 'boolean' })
  acceptsMinors!: boolean;
  @ApiProperty({ type: 'boolean' })
  needsGuardianConsent!: boolean;
  @ApiProperty({ enum: ['PENDING_REVIEW', 'OPEN', 'CLOSED', 'EXPIRED', 'REMOVED'] })
  status!: 'PENDING_REVIEW' | 'OPEN' | 'CLOSED' | 'EXPIRED' | 'REMOVED';
}

export class OpportunityApplicationInputDto {
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  message!: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  attachments!: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  guardianConsentId?: string;
}

export class OpportunityApplicantDto {
  @ApiProperty({
    type: String,
    description:
      'Current nickname; minors follow roster masking, inactive accounts use a neutral label.',
  })
  displayName!: string;
  @ApiProperty({ type: String, description: 'Current primary persona, default ENTHUSIAST.' })
  persona!: string;
  @ApiProperty({
    type: Boolean,
    description: 'Primary persona has an approved, unexpired verification.',
  })
  verified!: boolean;
}

export class OpportunityApplicationDto {
  @ApiProperty({ type: OpportunityApplicantDto }) applicant!: OpportunityApplicantDto;
  @ApiProperty({ type: Number }) opportunityVersion!: number;
  @ApiPropertyOptional({ type: String }) reason?: string;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) resumeConfirmedAt?: string;
  @ApiProperty({ enum: ['PRIVATE', 'TEAM', 'PUBLIC'] }) resumeVisibility!:
    'PRIVATE' | 'TEAM' | 'PUBLIC';
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;

  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  opportunityId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  applicantUserId!: string;
  @ApiProperty({ type: () => ResumeItemDto, isArray: true })
  resumeSnapshot!: ResumeItemDto[];
  @ApiProperty({ type: 'string', maxLength: 20000 })
  message!: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  attachments!: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  guardianConsentId?: string;
  @ApiProperty({
    enum: ['SUBMITTED', 'VIEWED', 'SHORTLISTED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN'],
  })
  status!: 'SUBMITTED' | 'VIEWED' | 'SHORTLISTED' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN';
  @ApiProperty({ type: 'integer', minimum: 0 })
  version!: number;
}

export class ApplicationPatchDto {
  @ApiProperty({ enum: ['VIEW', 'SHORTLIST', 'ACCEPT', 'DECLINE', 'WITHDRAW'] })
  @IsIn(['VIEW', 'SHORTLIST', 'ACCEPT', 'DECLINE', 'WITHDRAW'])
  action!: 'VIEW' | 'SHORTLIST' | 'ACCEPT' | 'DECLINE' | 'WITHDRAW';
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

export class ChecklistTemplateInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  itemKey!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  categoryCode?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  leadDays!: number;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  dependsOn!: string[];
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  cardIds!: string[];
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  enabled!: boolean;
}

export class ChecklistTemplatePatchDto extends PartialType(ChecklistTemplateInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class ChecklistTemplateDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  itemKey!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  categoryCode?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  leadDays!: number;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  dependsOn!: string[];
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  cardIds!: string[];
  @ApiProperty({ type: 'boolean' })
  enabled!: boolean;
}

export class SeasonChecklistInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  eventId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  templateIds?: string[];
}

export class ChecklistItemPatchDto {
  @ApiPropertyOptional({ enum: ['TODO', 'DOING', 'DONE', 'SKIPPED'] })
  @IsOptional()
  @IsIn(['TODO', 'DOING', 'DONE', 'SKIPPED'])
  status?: 'TODO' | 'DOING' | 'DONE' | 'SKIPPED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  assigneeUserId?: string | null;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date' })
  @IsOptional()
  @IsDateString()
  dueDate?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  requestId?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class ChecklistItemDto {
  @ApiProperty() checklistId!: string;
  @ApiPropertyOptional() categoryCode?: string;
  @ApiProperty({ type: String, isArray: true }) dependsOn!: string[];
  @ApiProperty({ type: String, isArray: true }) cardIds!: string[];
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  itemKey!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date' })
  dueDate!: string;
  @ApiProperty({ enum: ['TODO', 'DOING', 'DONE', 'SKIPPED'] })
  status!: 'TODO' | 'DOING' | 'DONE' | 'SKIPPED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  assigneeUserId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  requestId?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  version!: number;
}

export class ChecklistQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) checklistId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) teamId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) eventId?: string;
}

export class SeasonChecklistDto {
  @ApiProperty({ format: 'date' }) eventDate!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  teamId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  eventId!: string;
  @ApiProperty({ type: () => ChecklistItemDto, isArray: true })
  items!: ChecklistItemDto[];
}

export class OpportunityQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) opportunityId?: string;
  @ApiPropertyOptional({ enum: ['TEAM', 'ORG', 'ALLIANCE'] })
  @IsOptional()
  @IsIn(['TEAM', 'ORG', 'ALLIANCE'])
  posterType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) posterId?: string;
  @ApiPropertyOptional({
    enum: [
      'BAND_RECRUIT',
      'COMMERCIAL_GIG',
      'PARADE',
      'RESIDENCY',
      'PRO_MUSICIAN',
      'COACH_JOB',
      'CHOREO_PROJECT',
      'AUDITION_CAMP',
      'USED_EQUIPMENT',
      'RENTAL_EQUIPMENT',
    ],
  })
  @IsOptional()
  @IsIn([
    'BAND_RECRUIT',
    'COMMERCIAL_GIG',
    'PARADE',
    'RESIDENCY',
    'PRO_MUSICIAN',
    'COACH_JOB',
    'CHOREO_PROJECT',
    'AUDITION_CAMP',
    'USED_EQUIPMENT',
    'RENTAL_EQUIPMENT',
  ])
  type?: string;
}
export class OpportunityResumeInputDto {
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiProperty({ enum: ['PRIVATE', 'TEAM', 'PUBLIC'] })
  @IsIn(['PRIVATE', 'TEAM', 'PUBLIC'])
  visibility!: 'PRIVATE' | 'TEAM' | 'PUBLIC';
}
