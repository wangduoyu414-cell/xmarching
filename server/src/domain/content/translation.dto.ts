import { ApiExtraModels, ApiProperty, ApiPropertyOptional, getSchemaPath } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';
import { TRANSLATABLE, TranslatableType } from './translation-store';
export class TranslationInputDto {
  @ApiProperty({ enum: Object.keys(TRANSLATABLE) })
  @IsIn(Object.keys(TRANSLATABLE))
  entityType!: TranslatableType;
  @ApiProperty() @IsString() @Length(1, 64) entityId!: string;
  @ApiProperty({
    oneOf: [
      { type: 'string', enum: ['ALL_ENABLED'] },
      { type: 'array', items: { type: 'string' }, maxItems: 40 },
    ],
  })
  @ValidateIf((_o, value) => value !== 'ALL_ENABLED')
  @IsArray()
  @ArrayMaxSize(40)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(10, { each: true })
  targetLocales!: string[] | 'ALL_ENABLED';
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  fields?: string[];
  @ApiPropertyOptional({ default: false })
  @ValidateIf((_o, value) => value !== undefined)
  @IsBoolean()
  overwrite?: boolean;
}
export class TranslationReviewDto {
  @ApiProperty({ enum: Object.keys(TRANSLATABLE) })
  @IsIn(Object.keys(TRANSLATABLE))
  entityType!: TranslatableType;
  @ApiProperty() @IsString() @Length(1, 64) entityId!: string;
  @ApiProperty() @IsString() @Length(1, 10) locale!: string;
  @ApiProperty() @IsBoolean() reviewed!: boolean;
}
export class TranslationOverviewQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: Object.keys(TRANSLATABLE) })
  @IsOptional()
  @IsIn(Object.keys(TRANSLATABLE))
  entityType?: TranslatableType;
  @ApiProperty() @IsString() @Length(1, 10) locale!: string;
  @ApiPropertyOptional({ enum: ['MISSING', 'MACHINE', 'OUTDATED'] })
  @IsOptional()
  @IsIn(['MISSING', 'MACHINE', 'OUTDATED'])
  status?: 'MISSING' | 'MACHINE' | 'OUTDATED';
}
export class TranslationOverviewDto {
  @ApiProperty({ enum: Object.keys(TRANSLATABLE) }) entityType!: TranslatableType;
  @ApiProperty() entityId!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ enum: ['MISSING', 'MACHINE', 'OUTDATED'] }) status!: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}
export class TranslationLocaleResultDto {
  @ApiProperty({ enum: ['DONE', 'FAILED', 'SKIPPED'] }) status!: string;
  @ApiProperty({ type: [String] }) fields!: string[];
  @ApiPropertyOptional() reason?: string;
}
@ApiExtraModels(TranslationLocaleResultDto)
export class TranslationTaskDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty() entityType!: string;
  @ApiProperty() entityId!: string;
  @ApiProperty() sourceLocale!: string;
  @ApiProperty({ type: [String] }) targetLocales!: string[];
  @ApiProperty({ type: [String], nullable: true }) fields!: string[] | null;
  @ApiProperty() overwrite!: boolean;
  @ApiProperty({ enum: ['QUEUED', 'RUNNING', 'DONE', 'PARTIAL', 'FAILED'] }) status!: string;
  @ApiProperty({ type: 'integer' }) charCount!: number;
  @ApiProperty({
    type: 'object',
    additionalProperties: { $ref: getSchemaPath(TranslationLocaleResultDto) },
    nullable: true,
  })
  result!: Record<string, TranslationLocaleResultDto> | null;
  @ApiProperty({ type: String, nullable: true }) requestedBy!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) finishedAt!: Date | null;
}
