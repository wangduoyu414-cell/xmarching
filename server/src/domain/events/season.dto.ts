import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsObject, Max, Min, ValidateIf } from 'class-validator';
import { AdminContentDto } from '../content/shared.dto';
import { PublishedCatalogQueryDto } from '../content/catalog.dto';
export class SeasonInputDto {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(1900) @Max(2200) year!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty() @IsBoolean() isCurrent!: boolean;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  notice!: Record<string, string>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  scheduleNote!: Record<string, string>;
  @ApiPropertyOptional({ type: 'integer', default: 0 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  sort?: number;
}
export class SeasonPatchDto extends PartialType(SeasonInputDto, { skipNullProperties: false }) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
export class SeasonQueryDto extends PublishedCatalogQueryDto {}
export class AdminSeasonDto extends AdminContentDto {
  @ApiProperty({ type: 'integer' }) year!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) name!: Record<
    string,
    string
  >;
  @ApiProperty() isCurrent!: boolean;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) notice!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) scheduleNote!: Record<
    string,
    string
  >;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED'] }) status!: string;
}
