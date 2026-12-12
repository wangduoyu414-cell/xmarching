import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsNumber,
  Min,
  Max,
  IsString,
  MaxLength,
  IsArray,
  ArrayMaxSize,
  IsOptional,
  IsBoolean,
  Matches,
} from 'class-validator';
import { PlanRecordDto } from './shared.dto';

export class MarketItemInputDto {
  @ApiProperty() @IsString() @MaxLength(64) creatorId!: string;

  @ApiProperty({
    enum: ['DRILL', 'TIMELINE_3D', 'COORDINATE_SHEET', 'SCORE', 'COURSE_PACK', 'TRAINING_PLAN'],
  })
  @IsIn(['DRILL', 'TIMELINE_3D', 'COORDINATE_SHEET', 'SCORE', 'COURSE_PACK', 'TRAINING_PLAN'])
  kind!: 'DRILL' | 'TIMELINE_3D' | 'COORDINATE_SHEET' | 'SCORE' | 'COURSE_PACK' | 'TRAINING_PLAN';
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  description!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  previewTimelineId?: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  fileIds!: string[];
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  price!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  currency!: string;
}

export class MarketItemPatchDto extends PartialType(MarketItemInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class MarketItemDto extends PlanRecordDto {
  @ApiProperty() creatorName!: string;
  @ApiProperty({ type: 'integer' }) fileCount!: number;
  @ApiPropertyOptional() reason?: string;

  @ApiProperty({
    enum: ['DRILL', 'TIMELINE_3D', 'COORDINATE_SHEET', 'SCORE', 'COURSE_PACK', 'TRAINING_PLAN'],
  })
  kind!: 'DRILL' | 'TIMELINE_3D' | 'COORDINATE_SHEET' | 'SCORE' | 'COURSE_PACK' | 'TRAINING_PLAN';
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  description!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  previewTimelineId?: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  fileIds!: string[];
  @ApiProperty({ type: 'integer', minimum: 0 })
  price!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  currency!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  creatorId!: string;
  @ApiProperty({ enum: ['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'OFFLINE'] })
  status!: 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED' | 'OFFLINE';
}

export class MarketPurchaseInputDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) itemVersion!: number;

  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  teamId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  seasonId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  expectedAmount!: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  guardianConsentId?: string;
}

export class MarketLicenseDto {
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty() title!: string;
  @ApiProperty({ type: 'integer' }) amount!: number;
  @ApiProperty() currency!: string;
  @ApiPropertyOptional({ format: 'date-time' }) paymentDeadlineAt?: string;

  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  itemId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  buyerUserId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  teamId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  seasonId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  orderId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  watermarkCode!: string;
  @ApiProperty({ enum: ['PENDING_PAYMENT', 'ACTIVE', 'REVOKED'] })
  status!: 'PENDING_PAYMENT' | 'ACTIVE' | 'REVOKED';
}

export class CreatorSaleDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  itemId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  amount!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  currency!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  licenseId!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  soldAt!: string;
}

export class RevenueShareRuleInputDto {
  @ApiProperty({ enum: ['PLATFORM', 'CREATOR_TYPE', 'CONTRACT', 'ITEM'] })
  @IsIn(['PLATFORM', 'CREATOR_TYPE', 'CONTRACT', 'ITEM'])
  level!: 'PLATFORM' | 'CREATOR_TYPE' | 'CONTRACT' | 'ITEM';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  refId!: string;
  @ApiProperty({ type: 'number', minimum: 0, maximum: 1 })
  @IsNumber()
  @Min(0)
  @Max(1)
  creatorRate!: number;
}

export class RevenueShareRulePatchDto extends PartialType(RevenueShareRuleInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class RevenueShareRuleDto extends PlanRecordDto {
  @ApiProperty({ enum: ['PLATFORM', 'CREATOR_TYPE', 'CONTRACT', 'ITEM'] })
  level!: 'PLATFORM' | 'CREATOR_TYPE' | 'CONTRACT' | 'ITEM';
  @ApiProperty({ type: 'string', maxLength: 64 })
  refId!: string;
  @ApiProperty({ type: 'number', minimum: 0, maximum: 1 })
  creatorRate!: number;
}

export class CreatorSettlementDto {
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty() provider!: string;
  @ApiPropertyOptional() reference?: string;
  @ApiPropertyOptional() invoiceRef?: string;
  @ApiPropertyOptional({ format: 'date-time' }) paidAt?: string;

  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  creatorId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  period!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  gross!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  fees!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  refunds!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  net!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  creatorAmount!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  taxWithheld!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  invoiceStatus!: string;
  @ApiProperty({
    enum: ['DRAFT', 'APPROVED', 'PROCESSING', 'UNCERTAIN', 'PAID'],
    description: 'NATIVE 的 PAID 表示原交易分佣及卖方余额释放完成，不是另发一笔汇总打款。',
  })
  status!: 'DRAFT' | 'APPROVED' | 'PROCESSING' | 'UNCERTAIN' | 'PAID';
  @ApiProperty({ type: 'string', maxLength: 200 })
  currency!: string;
}

export class CreatorProfileInputDto {
  @ApiProperty({ enum: ['PERSON', 'ORG'] }) @IsIn(['PERSON', 'ORG']) ownerType!: 'PERSON' | 'ORG';
  @ApiProperty() @IsString() @MaxLength(64) ownerId!: string;
  @ApiProperty({ maxLength: 200 }) @IsString() @MaxLength(200) displayName!: string;
}
export class CreatorProfileDto extends PlanRecordDto {
  @ApiProperty({ enum: ['PERSON', 'ORG'] }) ownerType!: string;
  @ApiProperty() ownerId!: string;
  @ApiProperty() displayName!: string;
  @ApiProperty() verified!: boolean;
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'] }) status!: string;
  @ApiProperty() payoutReady!: boolean;
  @ApiProperty() hasTaxInfo!: boolean;
  @ApiPropertyOptional() contractRef?: string;
}
export class CreatorProfilePatchDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiPropertyOptional({ enum: ['ACTIVE', 'SUSPENDED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'SUSPENDED'])
  status?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() payoutReady?: boolean;
  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  contractRef?: string;
  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Private administrative tax/invoice reference, stored encrypted.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  taxInfo?: string;
  @ApiProperty({ maxLength: 500 }) @IsString() @MaxLength(500) reason!: string;
}
export class CreatorSettlementBuildDto {
  @ApiProperty({ pattern: '^20[0-9]{2}-(0[1-9]|1[0-2])$' })
  @Matches(/^20[0-9]{2}-(0[1-9]|1[0-2])$/)
  period!: string;
}
export class CreatorSettlementPatchDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) taxWithheld!: number;
  @ApiProperty({ enum: ['NOT_PROVIDED', 'RECEIVED', 'NOT_REQUIRED'] })
  @IsIn(['NOT_PROVIDED', 'RECEIVED', 'NOT_REQUIRED'])
  invoiceStatus!: string;
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  invoiceRef?: string;
}
export class MarketConsentInputDto extends MarketPurchaseInputDto {
  @ApiProperty() @IsString() @MaxLength(64) guardianUserId!: string;
}
export class MarketConsentDto extends PlanRecordDto {
  @ApiProperty({ type: 'integer' }) itemVersion!: number;
  @ApiProperty() childUserId!: string;
  @ApiProperty() guardianUserId!: string;
  @ApiProperty() itemId!: string;
  @ApiProperty() title!: string;
  @ApiProperty() teamId!: string;
  @ApiProperty() seasonId!: string;
  @ApiProperty({ type: 'integer' }) amount!: number;
  @ApiProperty() currency!: string;
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REJECTED', 'REVOKED'] }) status!: string;
  @ApiProperty({ format: 'date-time' }) expiresAt!: string;
}
