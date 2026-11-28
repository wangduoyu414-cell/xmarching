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
} from 'class-validator';
import { PlanRecordDto } from './shared.dto';

export class MarketItemInputDto {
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
  @ApiProperty({ enum: ['DRAFT', 'APPROVED', 'PAID'] })
  status!: 'DRAFT' | 'APPROVED' | 'PAID';
  @ApiProperty({ type: 'string', maxLength: 200 })
  currency!: string;
}
