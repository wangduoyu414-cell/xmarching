import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
  ApiExtraModels,
  getSchemaPath,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';
export class MemberLevelInputDto {
  @ApiProperty() @Matches(/^[A-Z][A-Z0-9_]{0,29}$/) code!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  description!: Record<string, string>;
  @ApiProperty({ type: Number, nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(1)
  registrationDiscountRate!: number | null;
  @ApiProperty({ type: 'integer', nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1200)
  validityMonths!: number | null;
  @ApiProperty() @IsBoolean() requiresReview!: boolean;
  @ApiProperty() @IsBoolean() enabled!: boolean;
  @ApiPropertyOptional({ type: 'integer', default: 0 }) @IsOptional() @IsInt() sort?: number;
}
export class MemberLevelPatchDto extends PartialType(MemberLevelInputDto, {
  skipNullProperties: false,
}) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
export class MemberLevelQueryDto extends PaginationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  enabled?: boolean;
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  deleted = false;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) q?: string;
}
export class MemberLevelSortItemDto {
  @ApiProperty() @IsString() @Length(26, 26) id!: string;
  @ApiProperty({ type: 'integer' }) @IsInt() sort!: number;
}
export class MemberLevelSortDto {
  @ApiProperty({ type: [MemberLevelSortItemDto] })
  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique((x: MemberLevelSortItemDto) => x.id)
  @ValidateNested({ each: true })
  @Type(() => MemberLevelSortItemDto)
  items!: MemberLevelSortItemDto[];
}
export class TranslationMetaDto {
  @ApiProperty({ enum: ['MANUAL', 'MACHINE'] }) source!: string;
  @ApiProperty() reviewed!: boolean;
  @ApiProperty() outdated!: boolean;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}
@ApiExtraModels(TranslationMetaDto)
export class AdminMemberLevelDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty({ type: 'integer' }) sort!: number;
  @ApiProperty({ type: 'integer' }) version!: number;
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
  @ApiProperty() code!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) name!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) description!: Record<
    string,
    string
  >;
  @ApiProperty({ type: Number, nullable: true }) registrationDiscountRate!: number | null;
  @ApiProperty({ type: 'integer', nullable: true }) validityMonths!: number | null;
  @ApiProperty() requiresReview!: boolean;
  @ApiProperty() enabled!: boolean;
}
