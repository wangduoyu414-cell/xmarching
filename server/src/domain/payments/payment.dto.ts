import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  MaxLength,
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
  @ApiPropertyOptional({ type: 'integer', minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedAmountBase?: number;
}
export class PaymentOptionsQuery {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(35) lang?: string;
  @ApiProperty({
    enum: [
      'MARKET_ORDER',
      'ORDER',
      'REGISTRATION',
      'LEARN_ORDER',
      'ORG_SUBSCRIPTION',
      'MATCHING_DEAL',
    ],
  })
  @IsIn([
    'MARKET_ORDER',
    'ORDER',
    'REGISTRATION',
    'LEARN_ORDER',
    'ORG_SUBSCRIPTION',
    'MATCHING_DEAL',
  ])
  businessType!:
    | 'MARKET_ORDER'
    | 'ORDER'
    | 'REGISTRATION'
    | 'LEARN_ORDER'
    | 'ORG_SUBSCRIPTION'
    | 'MATCHING_DEAL';
}
export class PaymentOptionsDto {
  @ApiProperty({ type: [String] }) methods!: string[];
  @ApiProperty({ enum: ['OFF', 'MOCK', 'GATEWAY', 'SANDBOX'] }) mode!: string;
}
export class CheckoutDto {
  @ApiProperty({ enum: ['redirect', 'qr', 'jsapi'] }) kind!: string;
  @ApiPropertyOptional() url?: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  parameters?: Record<string, string>;
}
export class ChannelStatusDto {
  @ApiProperty({ type: String, nullable: true }) payee!: string | null;
  @ApiProperty({ type: String, nullable: true }) settlementCurrency!: string | null;
  @ApiProperty() provider!: string;
  @ApiProperty() environment!: string;
  @ApiProperty() configured!: boolean;
  @ApiProperty({ type: [String] }) methods!: string[];
  @ApiProperty({ type: [String] }) businesses!: string[];
}
export class PaymentViewDto {
  @ApiProperty() id!: string;
  @ApiProperty({
    enum: [
      'MARKET_ORDER',
      'ORDER',
      'REGISTRATION',
      'LEARN_ORDER',
      'ORG_SUBSCRIPTION',
      'MATCHING_DEAL',
    ],
  })
  businessType!: string;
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
  @ApiProperty({ type: CheckoutDto, nullable: true }) checkout!: CheckoutDto | null;
  @ApiProperty() channelMode!: string;
  @ApiProperty({ type: String, nullable: true }) transactionId!: string | null;
  @ApiProperty({ type: String, nullable: true }) exception!: string | null;
}
export class AdminPaymentRecordDto extends PaymentViewDto {
  @ApiProperty() blocksOffline!: boolean;
  @ApiProperty({ type: String, nullable: true }) refundRemark!: string | null;
  @ApiProperty({ type: String, nullable: true }) refundRequestNo!: string | null;
  @ApiProperty() restock!: boolean;
}
export class OnlineRefundDto {
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) paymentId?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() retryClosed?: boolean;
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  expectedRefundRequestNo?: string;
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
