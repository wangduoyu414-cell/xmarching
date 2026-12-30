import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Matches, IsIn, IsISO8601, IsOptional } from 'class-validator';
import { MoneyDto, PublicContentQueryDto } from '../content/shared.dto';
export class RevenueQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) from?: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) to?: string;
  @ApiPropertyOptional({ enum: ['day', 'month'], default: 'day' }) @IsIn(['day', 'month']) groupBy:
    'day' | 'month' = 'day';
  @ApiPropertyOptional({ enum: ['ORDER', 'REGISTRATION', 'ALL'], default: 'ALL' })
  @IsIn(['ORDER', 'REGISTRATION', 'ALL'])
  source: 'ORDER' | 'REGISTRATION' | 'ALL' = 'ALL';
}
export class RevenueCurrencyDto {
  @ApiProperty() currency!: string;
  @ApiProperty({ type: 'integer' }) paid!: number;
  @ApiProperty({ type: 'integer' }) refund!: number;
}
export class RevenueSummaryDto {
  @ApiProperty({ type: 'integer' }) paidCount!: number;
  @ApiProperty({ type: 'integer' }) paidBase!: number;
  @ApiProperty({ type: 'integer' }) refundBase!: number;
  @ApiProperty({ type: 'integer' }) netBase!: number;
  @ApiProperty({ type: [RevenueCurrencyDto] }) byCurrency!: RevenueCurrencyDto[];
}
export class RevenueSeriesDto {
  @ApiProperty() date!: string;
  @ApiProperty({ type: 'integer' }) paidBase!: number;
  @ApiProperty({ type: 'integer' }) refundBase!: number;
  @ApiProperty({ type: 'integer' }) netBase!: number;
  @ApiProperty({ type: 'integer' }) paidCount!: number;
}
export class RevenueItemDto {
  @ApiProperty({ enum: ['ORDER', 'REGISTRATION'] }) source!: string;
  @ApiProperty() refNo!: string;
  @ApiProperty({ type: String, format: 'date-time' }) paidAt!: Date;
  @ApiProperty() buyerName!: string;
  @ApiProperty() buyerPhoneMasked!: string;
  @ApiProperty() summary!: string;
  @ApiProperty({ type: MoneyDto }) paidAmount!: MoneyDto;
  @ApiProperty({ type: 'integer' }) paidAmountBase!: number;
  @ApiProperty({ type: 'integer' }) refundAmountBase!: number;
  @ApiProperty() status!: string;
}
export class RevenuePageDto {
  @ApiProperty({ type: [RevenueItemDto] }) items!: RevenueItemDto[];
  @ApiProperty({ type: 'integer' }) total!: number;
  @ApiProperty({ type: 'integer' }) page!: number;
  @ApiProperty({ type: 'integer' }) pageSize!: number;
}
export class RevenueStatsDto {
  @ApiProperty({ type: RevenueSummaryDto }) summary!: RevenueSummaryDto;
  @ApiProperty({ type: [RevenueSeriesDto] }) series!: RevenueSeriesDto[];
  @ApiProperty({ type: RevenuePageDto }) items!: RevenuePageDto;
}

export class MovementQueryDto extends RevenueQueryDto {
  @ApiPropertyOptional({ enum: ['PAID', 'REFUND'] })
  @IsOptional()
  @IsIn(['PAID', 'REFUND'])
  direction?: 'PAID' | 'REFUND';
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
}
export class MovementDto {
  @ApiProperty() refNo!: string;
  @ApiProperty() source!: string;
  @ApiProperty() movementAt!: Date;
  @ApiProperty() direction!: string;
  @ApiProperty() currency!: string;
  @ApiProperty() amount!: number;
  @ApiProperty() exponent!: number;
  @ApiProperty() amountBase!: number;
}
export class MovementPageDto {
  @ApiProperty({ type: [MovementDto] }) items!: MovementDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
export class MovementViewDto {
  @ApiProperty({ type: RevenueSummaryDto }) summary!: RevenueSummaryDto;
  @ApiProperty({ type: [RevenueSeriesDto] }) series!: RevenueSeriesDto[];
  @ApiProperty({ type: MovementPageDto }) items!: MovementPageDto;
}
