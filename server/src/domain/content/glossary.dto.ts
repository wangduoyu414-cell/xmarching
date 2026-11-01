import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsObject, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { PaginationDto } from '../../common/pagination';
export class GlossaryInputDto {
  @ApiProperty() @IsString() @Length(1, 10) sourceLocale!: string;
  @ApiProperty() @IsString() @Length(1, 100) term!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  translations!: Record<string, string>;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string | null;
  @ApiProperty() @IsBoolean() enabled!: boolean;
}
export class GlossaryPatchDto extends PartialType(GlossaryInputDto, {
  skipNullProperties: false,
}) {}
export class GlossaryDto extends GlossaryInputDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty({ type: String, nullable: true }) declare note: string | null;
}
export class GlossaryQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10) sourceLocale?: string;
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  enabled?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) q?: string;
}
