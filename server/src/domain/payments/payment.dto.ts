import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
export const ONLINE_METHODS = ['JSAPI', 'H5', 'NATIVE', 'PC', 'WAP', 'PAYPAL'] as const;
export const PAYMENT_STATUSES = [
  'CREATED',
  'PAID',
  'FAILED',
  'CLOSED',
  'REFUNDING',
  'REFUNDED',
] as const;
export class PayDto {
  @ApiProperty({ enum: ONLINE_METHODS })
  @IsIn(ONLINE_METHODS)
  method!: (typeof ONLINE_METHODS)[number];
  @ApiProperty() @IsString() @Length(1, 1000) returnUrl!: string;
}
export class PaymentViewDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['ORDER', 'REGISTRATION'] }) businessType!: string;
  @ApiProperty() businessId!: string;
  @ApiProperty({ enum: ['WECHAT_PAY', 'ALIPAY', 'PAYPAL'] }) provider!: string;
  @ApiProperty({ enum: ONLINE_METHODS }) method!: string;
  @ApiProperty({ enum: PAYMENT_STATUSES }) status!: string;
  @ApiProperty({ type: 'integer' }) amount!: number;
  @ApiProperty({ type: 'integer' }) amountBase!: number;
  @ApiProperty() currency!: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) paidAt!: Date | null;
  @ApiProperty({ type: Number, nullable: true }) refundAmount!: number | null;
  @ApiProperty({ type: String, nullable: true }) mockUrl!: string | null;
}
export class OnlineRefundDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  amount!: number;
  @ApiProperty() @IsString() @Length(2, 200) remark!: string;
  @ApiPropertyOptional() @ValidateIf((_o, v) => v !== undefined) @IsBoolean() restock?: boolean;
}
export class PaymentCallbackDto {
  @ApiProperty() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) paymentId!: string;
  @ApiProperty() @Matches(/^[A-Za-z0-9:_-]{1,100}$/) transactionId!: string;
  @ApiProperty({ enum: ['PAID', 'FAILED', 'CLOSED', 'REFUNDED'] })
  @IsIn(['PAID', 'FAILED', 'CLOSED', 'REFUNDED'])
  status!: 'PAID' | 'FAILED' | 'CLOSED' | 'REFUNDED';
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 2147483647 })
  @IsInt()
  @Min(0)
  @Max(2147483647)
  amount!: number;
  @ApiProperty() @Matches(/^[A-Z]{3}$/) currency!: string;
  @ApiProperty({ type: 'integer' }) @IsInt() timestamp!: number;
}
export class ReconcileQueryDto {
  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;
}
export class PaymentDifferenceDto {
  @ApiProperty() paymentId!: string;
  @ApiProperty() reason!: string;
}
export class ReconciliationDto {
  @ApiProperty({ format: 'date' }) date!: string;
  @ApiProperty({ type: 'integer' }) checked!: number;
  @ApiProperty({ type: [PaymentDifferenceDto] }) differences!: PaymentDifferenceDto[];
}
