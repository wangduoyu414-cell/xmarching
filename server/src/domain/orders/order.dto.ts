import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
  OmitType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsEmail,
  IsIn,
  IsInt,
  IsISO8601,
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
import { PublicContentQueryDto, MoneyDto, PriceViewDto } from '../content/shared.dto';
import { ImageDto } from '../auth/user-response.dto';
import { PhoneDto } from '../auth/user.dto';
import { MemberUserDto, TimelineDto } from '../memberships/dto';
import { CustomerServiceItemDto } from '../content/customer-services.dto';
import { AddressInputDto } from './address.dto';
import {
  OfflinePaymentDto,
  OfflineRefundDto,
  PAYMENT_METHODS,
} from '../registrations/registration.dto';
import { OrderStatus, OrderPaymentMethod, OrderPaymentRoute } from '../../generated/prisma/client';
export const ORDER_STATUSES = [
  'PENDING_CONFIRM',
  'AWAITING_PAYMENT',
  'PAID',
  'SHIPPED',
  'COMPLETED',
  'CANCELLED',
  'REFUNDED',
];
export class OrderItemInputDto {
  @ApiProperty() @IsString() @Length(26, 26) skuId!: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  quantity!: number;
}
export class OrderQuoteInputDto {
  @ApiProperty({ type: [OrderItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items!: OrderItemInputDto[];
  @ApiProperty() @Matches(/^[A-Z]{3}$/) displayCurrency!: string;
}
export class OrderContactInputDto {
  @ApiProperty() @IsString() @Length(1, 50) name!: string;
  @ApiProperty({ type: PhoneDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => PhoneDto)
  phone!: PhoneDto;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsEmail()
  @MaxLength(254)
  email?: string;
}
export class OrderAddressDto extends OmitType(AddressInputDto, ['isDefault'] as const) {}
export class OrderAddressIdDto {
  @ApiProperty() @IsString() @Length(26, 26) addressId!: string;
}
@ApiExtraModels(OrderAddressDto, OrderAddressIdDto)
export class OrderInputDto extends OrderQuoteInputDto {
  @ApiPropertyOptional({ enum: OrderPaymentRoute })
  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(Object.values(OrderPaymentRoute))
  paymentRoute?: OrderPaymentRoute;
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 2147483647 })
  @IsInt()
  @Min(0)
  @Max(2147483647)
  expectedSubtotalBase!: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 0, maximum: 2147483647 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  expectedShippingFeeBase?: number;
  @ApiProperty({ type: OrderContactInputDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => OrderContactInputDto)
  contact!: OrderContactInputDto;
  @ApiProperty({
    oneOf: [{ $ref: getSchemaPath(OrderAddressDto) }, { $ref: getSchemaPath(OrderAddressIdDto) }],
  })
  @IsDefined()
  @IsObject()
  shipping!: OrderAddressDto | OrderAddressIdDto;
  @ApiPropertyOptional({ type: Boolean })
  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  saveAddress?: boolean;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(500)
  buyerRemark?: string;
}
export class OrderQuoteItemDto {
  @ApiProperty() skuId!: string;
  @ApiProperty() productId!: string;
  @ApiProperty() productSlug!: string;
  @ApiProperty() productName!: string;
  @ApiProperty() specText!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) image!: ImageDto | null;
  @ApiProperty({ type: PriceViewDto }) unitPrice!: PriceViewDto;
  @ApiProperty({ type: 'integer' }) quantity!: number;
  @ApiProperty({ type: 'integer' }) subtotalBase!: number;
  @ApiProperty({ type: String, enum: ['OUT_OF_STOCK', 'UNAVAILABLE'], nullable: true }) issue!:
    string | null;
}
export class OrderQuoteDisplayDto {
  @ApiProperty() currency!: string;
  @ApiProperty({ type: 'integer' }) subtotal!: number;
}
export class OrderQuoteDto {
  @ApiProperty({ enum: OrderPaymentRoute, isArray: true }) paymentRoutes!: OrderPaymentRoute[];
  @ApiProperty({ type: [String] }) onlineMethods!: string[];
  @ApiProperty({ type: [OrderQuoteItemDto] }) items!: OrderQuoteItemDto[];
  @ApiProperty({ type: 'integer' }) subtotalBase!: number;
  @ApiProperty({ type: OrderQuoteDisplayDto }) display!: OrderQuoteDisplayDto;
  @ApiProperty() shippingFeeNote!: string;
  @ApiProperty({ type: 'integer', nullable: true }) shippingFeeBase!: number | null;
  @ApiProperty({ type: 'integer', nullable: true }) totalBase!: number | null;
  @ApiProperty() rateSnapshotId!: string;
  @ApiProperty({ type: String, format: 'date-time' }) rateUpdatedAt!: string;
}
export class OrderViewItemDto extends OmitType(OrderQuoteItemDto, [
  'skuId',
  'productId',
  'unitPrice',
  'issue',
] as const) {
  @ApiProperty({ type: 'integer' }) unitPriceBase!: number;
}
export class OrderDisplayDto {
  @ApiProperty() currency!: string;
  @ApiProperty({ type: 'integer' }) total!: number;
}
export class OrderContactDto {
  @ApiProperty() name!: string;
  @ApiProperty({ type: PhoneDto }) phone!: PhoneDto;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
}
export class BankTransferDto {
  @ApiProperty() bankAccountName!: string;
  @ApiProperty() bankName!: string;
  @ApiProperty() bankAccountNumber!: string;
}
export class OrderViewDto {
  @ApiProperty({ type: String, enum: OrderPaymentRoute, nullable: true })
  paymentRoute!: OrderPaymentRoute | null;
  @ApiProperty({ type: BankTransferDto, nullable: true })
  bankTransfer!: BankTransferDto | null;
  @ApiProperty() orderNo!: string;
  @ApiProperty({ enum: ORDER_STATUSES }) status!: OrderStatus;
  @ApiProperty({ type: [OrderViewItemDto] }) items!: OrderViewItemDto[];
  @ApiProperty({ type: 'integer' }) subtotalBase!: number;
  @ApiProperty({ type: 'integer' }) shippingFeeBase!: number;
  @ApiProperty({ type: 'integer' }) totalBase!: number;
  @ApiProperty({ type: OrderDisplayDto }) display!: OrderDisplayDto;
  @ApiProperty({ type: OrderContactDto }) contact!: OrderContactDto;
  @ApiProperty({ type: OrderAddressDto }) shipping!: OrderAddressDto;
  @ApiProperty({ type: String, nullable: true }) buyerRemark!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  paymentDeadlineAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) paymentInstructions!: string | null;
  @ApiProperty({ type: MoneyDto, nullable: true }) paidAmount!: MoneyDto | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) paidAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) shippingCarrier!: string | null;
  @ApiProperty({ type: String, nullable: true }) trackingNo!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) shippedAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) completedAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) cancelledAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) cancelReason!: string | null;
  @ApiProperty({ type: MoneyDto, nullable: true }) refundAmount!: MoneyDto | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) refundedAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: [TimelineDto] }) timeline!: TimelineDto[];
  @ApiProperty({ type: [CustomerServiceItemDto] }) customerServices!: CustomerServiceItemDto[];
}
export class AdminOrderDto extends OrderViewDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: MemberUserDto }) user!: MemberUserDto;
  @ApiProperty({ type: String, nullable: true }) adminRemark!: string | null;
  @ApiProperty({ type: String, nullable: true }) paymentMethod!: OrderPaymentMethod | null;
  @ApiProperty({ type: String, nullable: true }) paymentRemark!: string | null;
  @ApiProperty({ type: 'integer', nullable: true }) paidAmountBase!: number | null;
  @ApiProperty({ type: 'integer', nullable: true }) refundAmountBase!: number | null;
  @ApiProperty() restocked!: boolean;
  @ApiProperty({ type: [TimelineDto] }) statusLogs!: TimelineDto[];
}
export class MyOrderQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional({ enum: ORDER_STATUSES })
  @IsOptional()
  @IsIn(ORDER_STATUSES)
  status?: OrderStatus;
}
export class OrderQueryDto extends MyOrderQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(254) q?: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) from?: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) to?: string;
  @ApiPropertyOptional({ enum: PAYMENT_METHODS })
  @IsOptional()
  @IsIn(PAYMENT_METHODS)
  paymentMethod?: OrderPaymentMethod;
}
export class OrderPatchDto {
  @ApiProperty() @IsString() @MaxLength(500) adminRemark!: string;
}
export class OrderShippingDto {
  @ApiProperty() @IsString() @Length(1, 50) carrier!: string;
  @ApiProperty() @IsString() @Length(1, 50) trackingNo!: string;
  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @ValidateIf((_o, v) => v !== undefined)
  @IsISO8601({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/)
  shippedAt?: string;
}
export class OrderRefundDto extends OfflineRefundDto {
  @ApiProperty({ type: Boolean }) @IsBoolean() restock!: boolean;
}
export class OrderTransitionDto {
  @ApiProperty({ enum: ['CONFIRM', 'MARK_PAID', 'SHIP', 'COMPLETE', 'CANCEL', 'REFUND'] })
  @IsIn(['CONFIRM', 'MARK_PAID', 'SHIP', 'COMPLETE', 'CANCEL', 'REFUND'])
  action!: string;
  @ApiPropertyOptional({ type: 'integer', minimum: 0, maximum: 2147483647 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  shippingFeeBase?: number;
  @ApiPropertyOptional({ type: OfflinePaymentDto })
  @ValidateIf((_o, v) => v !== undefined)
  @IsDefined()
  @ValidateNested()
  @Type(() => OfflinePaymentDto)
  payment?: OfflinePaymentDto;
  @ApiPropertyOptional({ type: OrderShippingDto })
  @ValidateIf((_o, v) => v !== undefined)
  @IsDefined()
  @ValidateNested()
  @Type(() => OrderShippingDto)
  shipping?: OrderShippingDto;
  @ApiPropertyOptional({ type: OrderRefundDto })
  @ValidateIf((_o, v) => v !== undefined)
  @IsDefined()
  @ValidateNested()
  @Type(() => OrderRefundDto)
  refund?: OrderRefundDto;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @Length(2, 200)
  reason?: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(500)
  adminRemark?: string;
}
