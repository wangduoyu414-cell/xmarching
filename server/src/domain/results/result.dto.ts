import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { TeamRefDto, TeamResultEventDto } from '../review/review.dto';
export class ResultCaptionInputDto {
  @ApiProperty() @Matches(/^[A-Za-z0-9_-]{1,30}$/) code!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty({ minimum: 0, maximum: 999.999 })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(999.999)
  score!: number;
}
export class ResultInputDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{0,30}$/)
  divisionCode?: string | null;
  @ApiProperty() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) teamId!: string;
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) @Max(2147483647) place!: number;
  @ApiProperty({ minimum: 0, maximum: 999.999 })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(999.999)
  totalScore!: number;
  @ApiProperty({ type: [ResultCaptionInputDto] })
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique((r: ResultCaptionInputDto) => r.code)
  @ValidateNested({ each: true })
  @Type(() => ResultCaptionInputDto)
  captions!: ResultCaptionInputDto[];
}
export class ReplaceResultsDto {
  @ApiProperty({ type: [ResultInputDto] })
  @IsArray()
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => ResultInputDto)
  items!: ResultInputDto[];
  @ApiProperty() @IsBoolean() published!: boolean;
}
export class AdminResultDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty() eventId!: string;
  @ApiProperty({ type: String, nullable: true }) divisionCode!: string | null;
  @ApiProperty() teamId!: string;
  @ApiProperty({ type: 'integer' }) place!: number;
  @ApiProperty() totalScore!: number;
  @ApiProperty({ type: [ResultCaptionInputDto] }) captions!: ResultCaptionInputDto[];
  @ApiProperty() published!: boolean;
  @ApiProperty({ type: 'integer' }) sort!: number;
}
export class ImportResultsDto {
  @ApiProperty() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) fileId!: string;
}
export class ImportResultErrorDto {
  @ApiProperty({ type: 'integer' }) row!: number;
  @ApiProperty() message!: string;
}
export class ImportResultsResultDto {
  @ApiProperty({ type: 'integer' }) imported!: number;
  @ApiProperty({ type: [ImportResultErrorDto] }) errors!: ImportResultErrorDto[];
}
export class ResultCaptionDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty() score!: number;
}
export class ResultEntryDto {
  @ApiProperty({ type: 'integer' }) place!: number;
  @ApiProperty({ type: TeamRefDto }) team!: TeamRefDto;
  @ApiProperty() totalScore!: number;
  @ApiProperty({ type: [ResultCaptionDto] }) captions!: ResultCaptionDto[];
}
export class ResultDivisionDto {
  @ApiProperty({ type: String, nullable: true }) code!: string | null;
  @ApiProperty() name!: string;
  @ApiProperty({ type: [ResultEntryDto] }) entries!: ResultEntryDto[];
}
export class ResultsViewDto {
  @ApiProperty({ type: TeamResultEventDto }) event!: TeamResultEventDto;
  @ApiProperty({ type: [ResultDivisionDto] }) divisions!: ResultDivisionDto[];
}
