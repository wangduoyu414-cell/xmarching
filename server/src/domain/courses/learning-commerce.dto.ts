import { PublicContentQueryDto } from '../content/shared.dto';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  IsDateString,
  IsInt,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { PaginationDto } from '../../common/pagination';
import { LearnPackageDto } from '../ecosystem/learning.dto';
import { OmitType, PickType } from '@nestjs/swagger';
import { LearnOrderInputDto } from '../ecosystem/learning.dto';
export class LearnPackageQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) q?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) resourceId?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) =>
    value === true || value === 'true'
      ? true
      : value === false || value === 'false'
        ? false
        : value,
  )
  @IsBoolean()
  enabled?: boolean;
}
export class LearnPackagePublicDto extends OmitType(LearnPackageDto, ['monthlyPrice'] as const) {
  @ApiProperty() priceHidden!: boolean;
  @ApiProperty() purchaseAllowed!: boolean;
  @ApiPropertyOptional({ minimum: 0 }) monthlyPrice?: number;
  @ApiProperty({ minimum: 1 }) maxMonths!: number;
}
export class LearningAdminQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) packageId?: string;
  @ApiPropertyOptional({ enum: ['ACTIVE', 'REVOKED', 'EXPIRED', 'CANCELLED', 'PENDING_PAYMENT'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'REVOKED', 'EXPIRED', 'CANCELLED', 'PENDING_PAYMENT'])
  status?: string;
}

export class LearnPurchaseApprovalInputDto extends PickType(LearnOrderInputDto, [
  'packageId',
  'months',
  'expectedAmount',
] as const) {}
export class LearningPurchaseQuoteDto {
  @ApiProperty() packageId!: string;
  @ApiProperty() packageName!: string;
  @ApiProperty() packageVersion!: number;
  @ApiProperty() months!: number;
  @ApiProperty() amount!: number;
  @ApiProperty() currency!: string;
}

export class LearnOfflineRefundDto {
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiProperty({ minimum: 0 }) @IsInt() @Min(0) amount!: number;
  @ApiProperty() @IsString() @MaxLength(3) currency!: string;
  @ApiProperty({ format: 'date-time' }) @IsDateString() refundedAt!: string;
  @ApiProperty() @IsString() @MaxLength(200) reference!: string;
  @ApiProperty() @IsString() @MaxLength(200) reason!: string;
}
