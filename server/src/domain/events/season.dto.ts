import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsObject,
  IsString,
  Length,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { AdminContentDto, ContentFileRefDto } from '../content/shared.dto';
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
export class SeasonDocumentInputDto {
  @ApiProperty({ description: '已上传的 PDF（用途 DOCUMENT）' })
  @IsString()
  @Length(26, 26)
  fileId!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    description: '文件标题，例如“2027 赛季章程”“2027 年度规划”',
  })
  @IsObject()
  title!: Record<string, string>;
  @ApiPropertyOptional({ type: 'integer', default: 0 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  sort?: number;
}
export class SeasonDocumentPatchDto extends PartialType(SeasonDocumentInputDto, {
  skipNullProperties: false,
}) {}
export class AdminSeasonDocumentDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty() seasonId!: string;
  @ApiProperty({ type: ContentFileRefDto }) fileId!: ContentFileRefDto;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) title!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'integer' }) sort!: number;
}
