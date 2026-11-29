import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsString, MaxLength, Min, MinLength } from 'class-validator';
export class PayoutAccountDto {
  @ApiProperty() id!: string;
  @ApiProperty() orgId!: string;
  @ApiProperty() orgName!: string;
  @ApiProperty() provider!: string;
  @ApiProperty({ enum: ['PENDING', 'READY', 'SUSPENDED'] }) status!: string;
  @ApiProperty() hasAccount!: boolean;
  @ApiPropertyOptional() reason?: string;
  @ApiProperty() version!: number;
}
export class PayoutAccountActionDto {
  @ApiProperty({ enum: ['ACTIVATE', 'SUSPEND'] }) @IsIn(['ACTIVATE', 'SUSPEND']) action!: string;
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(500) reason!: string;
}
export class DealDisputeInputDto {
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(20000) reason!: string;
}
export class DealDisputeDto {
  @ApiProperty() id!: string;
  @ApiProperty() dealId!: string;
  @ApiProperty() reason!: string;
  @ApiProperty() previousStatus!: string;
  @ApiPropertyOptional({ enum: ['REFUND', 'CONFIRM'] }) decision?: string;
  @ApiPropertyOptional() resolutionReason?: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiPropertyOptional({ format: 'date-time' }) resolvedAt?: string;
  @ApiProperty() version!: number;
}
