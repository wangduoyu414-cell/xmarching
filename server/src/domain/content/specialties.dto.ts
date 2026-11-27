import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsObject, Matches, ValidateIf } from 'class-validator';
import { DictionaryTranslationDto } from './shared.dto';
export class SpecialtyInputDto {
  @ApiProperty() @Matches(/^[A-Z][A-Z0-9_]{0,29}$/) code!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty() @IsBoolean() enabled!: boolean;
  @ApiPropertyOptional({
    type: Boolean,
    default: false,
    description: '作为在线学习的课程方向（课程表的一行）',
  })
  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  track?: boolean;
  @ApiPropertyOptional({ type: 'integer', default: 0 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  sort?: number;
}
export class SpecialtyPatchDto extends PartialType(SpecialtyInputDto, {
  skipNullProperties: false,
}) {}
export class AdminSpecialtyDto extends DictionaryTranslationDto {
  @ApiProperty() code!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) name!: Record<
    string,
    string
  >;
  @ApiProperty() enabled!: boolean;
  @ApiProperty() track!: boolean;
  @ApiProperty({ type: 'integer' }) sort!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}
