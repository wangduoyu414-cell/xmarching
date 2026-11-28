import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDefined,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsString,
  Length,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ImageDto } from '../auth/user-response.dto';

export class HomeHeroPointDto {
  @ApiProperty({ minimum: 0 }) @IsNumber() @Min(0) x!: number;
  @ApiProperty({ minimum: 0 }) @IsNumber() @Min(0) y!: number;
}
export class HomeHeroPerformerDto extends HomeHeroPointDto {
  @ApiProperty({ enum: ['d', 'b', 'g'] }) @IsIn(['d', 'b', 'g']) section!: 'd' | 'b' | 'g';
}
export class HomeHeroLensDto extends HomeHeroPointDto {
  @ApiProperty({ minimum: 1, maximum: 8 }) @IsNumber() @Min(1) @Max(8) scale!: number;
  @ApiProperty({ minimum: 0 }) @IsNumber() @Min(0) markX!: number;
  @ApiProperty({ minimum: 0 }) @IsNumber() @Min(0) markY!: number;
}
export class HomeHeroLensesDto {
  @ApiProperty({ type: HomeHeroLensDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => HomeHeroLensDto)
  all!: HomeHeroLensDto;
  @ApiProperty({ type: HomeHeroLensDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => HomeHeroLensDto)
  drums!: HomeHeroLensDto;
  @ApiProperty({ type: HomeHeroLensDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => HomeHeroLensDto)
  brass!: HomeHeroLensDto;
  @ApiProperty({ type: HomeHeroLensDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => HomeHeroLensDto)
  guard!: HomeHeroLensDto;
}
export class HomeHeroSettingDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null uses the built-in website illustration',
  })
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @Length(26, 26)
  imageFileId!: string | null;
  @ApiProperty({
    type: 'integer',
    minimum: 1,
    maximum: 16384,
    description: 'Image pixel width; all coordinates use the original image pixels',
  })
  @IsInt()
  @Min(1)
  @Max(16384)
  width!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 16384 })
  @IsInt()
  @Min(1)
  @Max(16384)
  height!: number;
  @ApiProperty({ type: [HomeHeroPerformerDto], maxItems: 500 })
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => HomeHeroPerformerDto)
  performers!: HomeHeroPerformerDto[];
  @ApiProperty({ type: HomeHeroLensesDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => HomeHeroLensesDto)
  lenses!: HomeHeroLensesDto;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  caption!: Record<string, string>;
}
export class HomeHeroDto extends OmitType(HomeHeroSettingDto, ['imageFileId', 'caption'] as const) {
  @ApiProperty({ type: ImageDto }) image!: ImageDto;
  @ApiPropertyOptional() caption?: string;
}
