import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsString, Matches, MaxLength, Min, MinLength } from 'class-validator';

export class PlatformPayoutAccountInputDto {
  @ApiProperty({ enum: ['ORG', 'CREATOR'] }) @IsIn(['ORG', 'CREATOR']) ownerType!: string;
  @ApiProperty() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) ownerId!: string;
  @ApiProperty({ enum: ['WECHAT_PAY', 'ALIPAY'] })
  @IsIn(['WECHAT_PAY', 'ALIPAY'])
  provider!: string;
  @ApiProperty({
    description: '渠道后台提交的进件请求号；关联申请主体需由财务管理员核对。',
    maxLength: 64,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_-]+$/)
  applicationNo!: string;
}
export class PlatformPayoutAccountDto extends PlatformPayoutAccountInputDto {
  @ApiProperty() id!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) merchantId!: string | null;
  @ApiProperty({ enum: ['PENDING', 'READY', 'SUSPENDED'] }) status!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) providerStatus!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, format: 'date-time' }) checkedAt!:
    string | null;
  @ApiProperty() version!: number;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}
export class PlatformPayoutAccountActionDto {
  @ApiProperty({ enum: ['CHECK', 'SUSPEND'] }) @IsIn(['CHECK', 'SUSPEND']) action!: string;
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version!: number;
}
export class PlatformSettlementDto {
  @ApiProperty() id!: string;
  @ApiProperty() paymentId!: string;
  @ApiProperty() requestNo!: string;
  @ApiProperty({
    enum: ['PENDING', 'PROCESSING', 'UNCERTAIN', 'SUCCEEDED', 'FAILED'],
    description: 'SUCCEEDED 表示渠道已完成分佣及卖方余款释放，不表示银行卡到账。',
  })
  status!: string;
  @ApiProperty({ description: '平台佣金，分。' }) commission!: number;
  @ApiProperty({ description: '卖方实得，已扣渠道实际手续费及平台佣金，分。' }) netAmount!: number;
  @ApiProperty({ description: '渠道账单核实的手续费，分。' }) feeAmount!: number;
  @ApiPropertyOptional({ type: String, nullable: true }) reference!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) failure!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, format: 'date-time' }) leaseUntil!:
    string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}
