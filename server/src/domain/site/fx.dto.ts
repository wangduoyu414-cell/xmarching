import { ApiProperty } from '@nestjs/swagger';
import { IsObject } from 'class-validator';
export class ExchangeRatesDto {
  @ApiProperty({ enum: ['CNY'] }) base!: 'CNY';
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) rates!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' } }) rounding!: Record<
    string,
    number
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' } }) exponents!: Record<
    string,
    number
  >;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty() stale!: boolean;
}
export class AdminExchangeRatesDto extends ExchangeRatesDto {
  @ApiProperty() snapshotId!: string;
  @ApiProperty() source!: string;
  @ApiProperty() isManual!: boolean;
}
export class ExchangeSnapshotDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty() base!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) rates!: Record<
    string,
    string
  >;
  @ApiProperty() source!: string;
  @ApiProperty({ type: String, format: 'date-time' }) asOf!: Date;
  @ApiProperty() isManual!: boolean;
  @ApiProperty({ type: String, nullable: true }) createdBy!: string | null;
}
export class ManualRatesDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  rates!: Record<string, string>;
}
