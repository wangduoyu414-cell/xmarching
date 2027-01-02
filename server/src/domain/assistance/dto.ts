import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsISO8601,
  Length,
  IsObject,
  ValidateIf,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { scenes, type Scene } from './catalog';

export class AssistanceCatalogDto {
  @ApiProperty({ enum: scenes, isArray: true }) scenes!: Scene[];
}
export class AssistanceQueryDto {
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 10000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  page?: number;
}
class TargetDto {
  @ApiProperty() @IsString() @Matches(/^[A-Za-z0-9_-]{1,26}$/) id!: string;
  @ApiProperty() @IsString() @Matches(/^[0-9a-f]{64}$/) revision!: string;
}
export class NewDraftDto {
  @ApiProperty() @IsString() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) @Length(3, 80) slug!: string;
  @ApiProperty() @IsString() @Length(1, 160) @Matches(/^[^<>\p{Cc}\p{Cf}]+$/u) title!: string;
  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d\d-\d\dT\d\d:\d\d(Z|[+-]\d\d:\d\d)$/)
  startAt?: string;
  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d\d-\d\dT\d\d:\d\d(Z|[+-]\d\d:\d\d)$/)
  endAt?: string;
}
export class AssistanceSelectionDto {
  @ApiPropertyOptional({ type: [NewDraftDto], minItems: 1, maxItems: 20 })
  @ValidateIf((_, v) => v !== undefined)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique((v?: NewDraftDto) => v?.slug)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => NewDraftDto)
  drafts?: NewDraftDto[];

  @ApiProperty({ type: [TargetDto], minItems: 1, maxItems: 20 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique((v?: TargetDto) => v?.id)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => TargetDto)
  items!: TargetDto[];
}
export class AssistanceRowDto extends TargetDto {
  @ApiProperty() title!: string;
  @ApiProperty() fact!: string;
  @ApiProperty() suggestion!: string;
  @ApiProperty() note!: string;
  @ApiProperty() stale!: boolean;
  @ApiProperty() text!: string;
}
export class AssistancePageDto {
  @ApiProperty({ type: [AssistanceRowDto] }) items!: AssistanceRowDto[];
  @ApiProperty() more!: boolean;
}
export class AssistanceBatchDto {
  @ApiProperty() batch!: string;
  @ApiProperty() expiresAt!: string;
}
class ChangeDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 20 }) @IsInt() @Min(1) @Max(20) row!: number;
  @ApiProperty({ maxLength: 600 })
  @IsString()
  @Matches(/^[^<>\p{Cc}\p{Cf}]+$/u)
  @MaxLength(600)
  value!: string;
}
export class AssistanceSaveDto {
  @ApiProperty() @IsUUID('4') batch!: string;
  @ApiProperty({ type: [ChangeDto], minItems: 1, maxItems: 20 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique((v?: ChangeDto) => v?.row)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ChangeDto)
  changes!: ChangeDto[];
}
export class AssistanceReceiptDto {
  @ApiProperty({ type: [Number] }) saved!: number[];
  @ApiProperty({ type: [Number] }) skipped!: number[];
}
