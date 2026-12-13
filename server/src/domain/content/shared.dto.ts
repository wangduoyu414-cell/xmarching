import { ApiExtraModels, ApiProperty, ApiPropertyOptional, getSchemaPath } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  Length,
  ValidateNested,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';
export class TranslationFieldMetaDto {
  @ApiProperty({ enum: ['MANUAL', 'MACHINE'] }) source!: string;
  @ApiProperty() reviewed!: boolean;
  @ApiProperty() outdated!: boolean;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}
@ApiExtraModels(TranslationFieldMetaDto)
export class TranslationMetaDto extends TranslationFieldMetaDto {
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { $ref: getSchemaPath(TranslationFieldMetaDto) },
  })
  fields?: Record<string, TranslationFieldMetaDto>;
}
export class PublicContentQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(35) lang?: string;
}
export class I18nInfoDto {
  @ApiProperty({ type: String, nullable: true }) locale!: string | null;
  @ApiProperty() isFallback!: boolean;
}
export class SeoInputDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  title!: Record<string, string>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  description!: Record<string, string>;
}
export class SeoViewDto {
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
}
export class ContentFileRefDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) url!: string | null;
  @ApiProperty({ type: 'integer', nullable: true }) width!: number | null;
  @ApiProperty({ type: 'integer', nullable: true }) height!: number | null;
}
export class ContentCountryDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}
export class MoneyDto {
  @ApiProperty({ type: 'integer' }) amount!: number;
  @ApiProperty() currency!: string;
}
export class PriceViewDto {
  @ApiProperty({ type: MoneyDto }) base!: MoneyDto;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' } }) display!: Record<
    string,
    number
  >;
  @ApiProperty({ type: String, format: 'date-time' }) rateUpdatedAt!: string;
}
@ApiExtraModels(TranslationMetaDto)
export class AdminContentDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty({ type: 'integer' }) sort!: number;
  @ApiProperty({ type: String, nullable: true }) createdBy!: string | null;
  @ApiProperty({ type: String, nullable: true }) updatedBy!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) deletedAt!: Date | null;
  @ApiProperty({
    type: 'object',
    additionalProperties: { $ref: getSchemaPath(TranslationMetaDto) },
    nullable: true,
  })
  translationMeta!: Record<string, TranslationMetaDto> | null;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string', enum: ['MISSING', 'MACHINE', 'REVIEWED', 'OUTDATED'] },
  })
  translationStatus!: Record<string, string>;
  @ApiProperty({ type: String, nullable: true }) createdByName!: string | null;
  @ApiProperty({ type: String, nullable: true }) updatedByName!: string | null;
}

export class ContentSortItemDto {
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  version?: number;
  @ApiProperty() @IsString() @Length(1, 64) id!: string;
  @ApiProperty({ type: 'integer' }) @IsInt() sort!: number;
}
export class ContentSortDto {
  @ApiProperty({ type: [ContentSortItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique((item: ContentSortItemDto) => item.id)
  @ValidateNested({ each: true })
  @Type(() => ContentSortItemDto)
  items!: ContentSortItemDto[];
}

@ApiExtraModels(TranslationMetaDto)
export class DictionaryTranslationDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: { $ref: getSchemaPath(TranslationMetaDto) },
    nullable: true,
  })
  translationMeta!: Record<string, TranslationMetaDto> | null;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string', enum: ['MISSING', 'MACHINE', 'REVIEWED', 'OUTDATED'] },
  })
  translationStatus!: Record<string, string>;
}
