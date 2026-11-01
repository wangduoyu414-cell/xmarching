import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { DictionaryTranslationDto } from '../content/shared.dto';
export class LocaleInputDto {
  @ApiProperty() @Matches(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,4})?$/) @Length(2, 10) code!: string;
  @ApiProperty() @IsString() @Length(1, 50) nativeName!: string;
  @ApiProperty() @IsString() @Length(1, 50) englishName!: string;
  @ApiProperty() @IsBoolean() enabled!: boolean;
  @ApiProperty() @IsBoolean() isDefault!: boolean;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsString({ each: true })
  fallbackChain!: string[];
  @ApiProperty() @Matches(/^[A-Z]{3}$/) defaultCurrency!: string;
  @ApiProperty({ enum: ['LTR', 'RTL'] }) @IsIn(['LTR', 'RTL']) direction!: 'LTR' | 'RTL';
  @ApiPropertyOptional({ type: 'integer', default: 0 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(-2147483648)
  @Max(2147483647)
  sort?: number;
}
export class LocalePatchDto extends PartialType(OmitType(LocaleInputDto, ['code'] as const), {
  skipNullProperties: false,
}) {}
export class AdminLocaleDto extends OmitType(LocaleInputDto, ['sort'] as const) {
  @ApiProperty({ type: 'integer' }) sort!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}
export class CurrencyInputDto {
  @ApiProperty() @Matches(/^[A-Z]{3}$/) code!: string;
  @ApiProperty() @IsString() @Length(1, 8) symbol!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 4 })
  @IsInt()
  @Min(0)
  @Max(4)
  exponent!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  roundingUnit!: number;
  @ApiProperty() @IsBoolean() enabled!: boolean;
  @ApiPropertyOptional({ type: 'integer', default: 0 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(-2147483648)
  @Max(2147483647)
  sort?: number;
}
export class CurrencyPatchDto extends PartialType(OmitType(CurrencyInputDto, ['code'] as const), {
  skipNullProperties: false,
}) {}
export class AdminCurrencyDto extends DictionaryTranslationDto {
  @ApiProperty() code!: string;
  @ApiProperty() symbol!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) name!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'integer' }) exponent!: number;
  @ApiProperty({ type: 'integer' }) roundingUnit!: number;
  @ApiProperty() enabled!: boolean;
  @ApiProperty({ type: 'integer' }) sort!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}
export class CountryInputDto {
  @ApiProperty() @Matches(/^[A-Z]{2}$/) code!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty() @Matches(/^(?:\+[1-9]\d{0,3})?$/) callingCode!: string;
  @ApiProperty({ minimum: -90, maximum: 90 })
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-90)
  @Max(90)
  lat!: number;
  @ApiProperty({ minimum: -180, maximum: 180 })
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-180)
  @Max(180)
  lng!: number;
  @ApiProperty() @IsBoolean() enabled!: boolean;
  @ApiPropertyOptional({ type: 'integer', default: 0 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(-2147483648)
  @Max(2147483647)
  sort?: number;
}
export class CountryPatchDto extends PartialType(OmitType(CountryInputDto, ['code'] as const), {
  skipNullProperties: false,
}) {}
export class AdminCountryDto extends DictionaryTranslationDto {
  @ApiProperty() code!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) name!: Record<
    string,
    string
  >;
  @ApiProperty() callingCode!: string;
  @ApiProperty() lat!: number;
  @ApiProperty() lng!: number;
  @ApiProperty() enabled!: boolean;
  @ApiProperty({ type: 'integer' }) sort!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}
