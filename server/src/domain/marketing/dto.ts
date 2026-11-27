import { ApiProperty, ApiPropertyOptional, PartialType, OmitType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';
export const TARGET_TYPES = ['ARTICLE', 'EVENT', 'PRODUCT', 'EXPERT', 'BASE'] as const;
export type TargetType = (typeof TARGET_TYPES)[number];
export const OWNERS = ['EVENT', 'EXPERT', 'BASE'] as const;
export class RelationInput {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(/^[a-z0-9][a-z0-9-]{0,47}$/)
  ownerSource?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(/^[a-z0-9][a-z0-9-]{0,47}$/)
  targetSource?: string | null;
  @ApiProperty({ enum: OWNERS }) @IsIn(OWNERS) ownerType!: 'EVENT' | 'EXPERT' | 'BASE';
  @ApiProperty() @IsString() @Length(26, 26) ownerId!: string;
  @ApiProperty({ enum: ['ARTICLE', 'PRODUCT'] }) @IsIn(['ARTICLE', 'PRODUCT']) targetType!:
    'ARTICLE' | 'PRODUCT';
  @ApiProperty() @IsString() @Length(26, 26) targetId!: string;
  @ApiProperty() @IsString() @Length(1, 500) evidence!: string;
  @ApiProperty() @IsBoolean() enabled!: boolean;
  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) @Max(2147483647) sort!: number;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601()
  startAt?: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsISO8601()
  endAt?: string | null;
}
export class RelationPatch extends PartialType(
  OmitType(RelationInput, ['ownerType', 'ownerId', 'targetType', 'targetId'] as const),
  { skipNullProperties: false },
) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(1) version!: number;
}
export class RelationView extends RelationInput {
  @ApiProperty() id!: string;
  @ApiProperty() ownerName!: string;
  @ApiProperty() targetName!: string;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}
export class RelationQuery extends PaginationDto {
  @ApiPropertyOptional({ enum: OWNERS })
  @IsOptional()
  @IsIn(OWNERS)
  ownerType?: RelationInput['ownerType'];
  @ApiPropertyOptional() @IsOptional() @Length(26, 26) ownerId?: string;
}
export class PublicLink {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: TARGET_TYPES }) type!: TargetType;
  @ApiProperty() title!: string;
  @ApiProperty() path!: string;
  @ApiPropertyOptional() sourceCode?: string;
}
export class SignalInput {
  @ApiProperty() @IsUUID('4') instanceId!: string;
  @ApiProperty({ enum: ['IMPRESSION', 'CLICK'] }) @IsIn(['IMPRESSION', 'CLICK']) kind!:
    'IMPRESSION' | 'CLICK';
}
export class SourceInput {
  @ApiProperty() @IsString() @Matches(/^[a-z0-9][a-z0-9-]{0,47}$/) code!: string;
  @ApiProperty() @IsString() @Length(1, 120) name!: string;
  @ApiProperty() @IsString() @Length(1, 60) channel!: string;
  @ApiProperty({ enum: TARGET_TYPES }) @IsIn(TARGET_TYPES) targetType!: TargetType;
  @ApiProperty() @IsString() @Length(26, 26) targetId!: string;
  @ApiProperty() @IsBoolean() enabled!: boolean;
}
export class SourcePatch extends PartialType(
  OmitType(SourceInput, ['code', 'targetType', 'targetId', 'channel'] as const),
  { skipNullProperties: false },
) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(1) version!: number;
}
export class SourceView extends SourceInput {
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty() targetName!: string;
}
export class SourceReportQuery {
  @ApiPropertyOptional() @IsISO8601({ strict: true }) @IsOptional() @MaxLength(35) from?: string;
  @ApiPropertyOptional() @IsISO8601({ strict: true }) @IsOptional() @MaxLength(35) to?: string;
}
export class CurrencyTotals {
  @ApiProperty() currency!: string;
  @ApiProperty({ type: 'integer' }) paid!: number;
  @ApiProperty({ type: 'integer' }) refunds!: number;
}
export class SourceReportRow {
  @ApiProperty({ type: String, nullable: true }) code!: string | null;
  @ApiProperty({ type: String, nullable: true }) channel: string | null = null;
  @ApiProperty({ type: String, nullable: true }) name: string | null = null;
  @ApiProperty({ type: 'integer' }) impressions = 0;
  @ApiProperty({ type: 'integer' }) clicks = 0;
  @ApiProperty({ type: 'integer' }) visits = 0;
  @ApiProperty({ type: 'integer' }) messages = 0;
  @ApiProperty({ type: 'integer' }) registrations = 0;
  @ApiProperty({ type: 'integer' }) accepted = 0;
  @ApiProperty({ type: 'integer' }) cancelledRegistrations = 0;
  @ApiProperty({ type: 'integer' }) orders = 0;
  @ApiProperty({ type: 'integer' }) cancelledOrders = 0;
  @ApiProperty({ type: 'integer' }) payments = 0;
  @ApiProperty({ type: 'integer' }) paidBase = 0;
  @ApiProperty({ type: 'integer' }) refunds = 0;
  @ApiProperty({ type: 'integer' }) refundBase = 0;
  @ApiProperty({ type: 'integer' }) netBase = 0;
  @ApiProperty({ type: [CurrencyTotals] }) byCurrency: CurrencyTotals[] = [];
}
