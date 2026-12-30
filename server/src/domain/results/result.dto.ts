import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Matches,
  Max,
  Min,
  ValidateBy,
  ValidateNested,
} from 'class-validator';
import { PublicShowRefDto, TeamRefDto, TeamResultEventDto } from '../review/review.dto';
import { RESULT_AWARDS } from './result-awards';
import { IMPORT_MESSAGES } from './result-import';
const ResultScore = () =>
  ValidateBy({
    name: 'isResultScore',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'number' && Number.isFinite(value) && Number(value.toFixed(3)) === value,
      defaultMessage: () => 'Score must be a number with at most three decimal places',
    },
  });
export class ResultCaptionInputDto {
  @ApiProperty() @Matches(/^[A-Za-z0-9_-]{1,30}$/) code!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty({ minimum: 0, maximum: 999.999 })
  @ResultScore()
  @Min(0)
  @Max(999.999)
  score!: number;
}
export class ResultInputDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '与该队伍、赛事赛季一致的节目档案',
  })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  showId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{0,30}$/)
  divisionCode?: string | null;
  @ApiProperty() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) teamId!: string;
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) @Max(2147483647) place!: number;
  @ApiProperty({ minimum: 0, maximum: 999.999 })
  @ResultScore()
  @Min(0)
  @Max(999.999)
  totalScore!: number;
  @ApiPropertyOptional({
    enum: RESULT_AWARDS,
    nullable: true,
    description: '奖项分档：金/银/铜/优秀/单项奖。国内赛事一档可有多队',
  })
  @IsOptional()
  @IsIn(RESULT_AWARDS)
  award?: (typeof RESULT_AWARDS)[number] | null;
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'string' },
    nullable: true,
    description: '奖项名称，例如“金奖”“最佳视觉奖”；不填按分档显示默认名称',
  })
  @IsOptional()
  @IsObject()
  awardLabel?: Record<string, string> | null;
  @ApiProperty({ type: [ResultCaptionInputDto] })
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique((r: ResultCaptionInputDto) => r?.code)
  @ValidateNested({ each: true })
  @Type(() => ResultCaptionInputDto)
  captions!: ResultCaptionInputDto[];
}
export class ReplaceResultsDto {
  @ApiPropertyOptional({
    maxLength: 400,
    description: 'Public correction notice. Never include private inquiry details.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  correctionReason?: string;
  @ApiPropertyOptional({
    description:
      'Revision returned by the workspace. Includes both current rows and any working draft. A concurrent change returns VERSION_CONFLICT.',
  })
  @IsOptional()
  @Matches(/^[a-f0-9]{64}$/)
  expectedRevision?: string;
  @ApiProperty({ type: [ResultInputDto] })
  @IsArray()
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => ResultInputDto)
  items!: ResultInputDto[];
  @ApiProperty() @IsBoolean() published!: boolean;
}
export class AdminResultDto {
  @ApiProperty({ type: String, nullable: true }) showId!: string | null;
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty() eventId!: string;
  @ApiProperty({ type: String, nullable: true }) divisionCode!: string | null;
  @ApiProperty() teamId!: string;
  @ApiProperty({ type: 'integer' }) place!: number;
  @ApiProperty() totalScore!: number;
  @ApiProperty({ type: String, nullable: true, enum: [...RESULT_AWARDS, null] }) award!:
    string | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  awardLabel!: Record<string, string> | null;
  @ApiProperty({ type: [ResultCaptionInputDto] }) captions!: ResultCaptionInputDto[];
  @ApiProperty() published!: boolean;
  @ApiProperty({ type: 'integer' }) sort!: number;
}
export class ResultRevisionDto {
  @ApiProperty() @Matches(/^[a-f0-9]{64}$/) expectedRevision!: string;
}
export class ImportResultErrorDto {
  @ApiProperty({ type: 'integer' }) row!: number;
  @ApiProperty({ enum: Object.keys(IMPORT_MESSAGES) }) code!: keyof typeof IMPORT_MESSAGES;
  @ApiProperty() message!: string;
}
export class ImportResultsResultDto {
  @ApiProperty({ type: 'integer' }) imported!: number;
  @ApiProperty({ type: [ImportResultErrorDto] }) errors!: ImportResultErrorDto[];
  @ApiProperty() receiptId!: string;
  @ApiProperty() resultRevision!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}
export class ResultImportReceiptDto extends ImportResultsResultDto {}
export class ResultWorkspaceDto {
  @ApiPropertyOptional({
    type: () => ResultImportReceiptDto,
    description: 'Latest import for this revision. Requires result:write.',
  })
  lastImport?: ResultImportReceiptDto;
  @ApiPropertyOptional({
    type: () => ResultImportReceiptDto,
    description: 'Latest import by the current operator for this revision. Requires result:write.',
  })
  myImport?: ResultImportReceiptDto;
  @ApiPropertyOptional({ type: () => [ResultPublicationPreviewDto] })
  publication?: ResultPublicationPreviewDto[];
  @ApiProperty({ type: [AdminResultDto] }) working!: AdminResultDto[];
  @ApiProperty({ type: [AdminResultDto] }) official!: AdminResultDto[];
  @ApiProperty() revision!: string;
  @ApiProperty() hasDraft!: boolean;
}
export class ResultPublicationPreviewDto {
  @ApiProperty() teamId!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  suggestedShowId?: string | null;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) registrationStatus!: string | null;
  @ApiProperty({ enum: ['NONE', 'NAME', 'EXISTING_PROFILE'] }) mode!: string;
  @ApiProperty() visible!: boolean;
  @ApiProperty() hasResult!: boolean;
  @ApiProperty() photoVisible!: boolean;
  @ApiProperty({ type: String, nullable: true }) reference!: string | null;
}
export class ImportResultsDto {
  @ApiPropertyOptional() @IsOptional() @Matches(/^[a-f0-9]{64}$/) expectedRevision?: string;
  @ApiProperty() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) fileId!: string;
}
export class ResultCaptionDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty() score!: number;
}
export class ResultEntryDto {
  @ApiPropertyOptional({ type: PublicShowRefDto }) show?: PublicShowRefDto;
  @ApiProperty({ type: 'integer' }) place!: number;
  @ApiProperty({ type: TeamRefDto }) team!: TeamRefDto;
  @ApiProperty() totalScore!: number;
  @ApiProperty({ type: String, nullable: true, enum: [...RESULT_AWARDS, null] }) award!:
    string | null;
  @ApiProperty({ description: '奖项名称（已按语言解析，未填写时为空字符串）' }) awardLabel!: string;
  @ApiProperty({ type: [ResultCaptionDto] }) captions!: ResultCaptionDto[];
}
export class ResultDivisionDto {
  @ApiProperty({ type: String, nullable: true }) code!: string | null;
  @ApiProperty() name!: string;
  @ApiProperty({ type: [ResultEntryDto] }) entries!: ResultEntryDto[];
}
export class ResultCorrectionDto {
  @ApiProperty({ type: String, format: 'date-time' }) publishedAt!: Date;
  @ApiProperty() reason!: string;
}
export class ResultsViewDto {
  @ApiProperty({ type: [ResultCorrectionDto] }) corrections!: ResultCorrectionDto[];
  @ApiProperty({ type: TeamResultEventDto }) event!: TeamResultEventDto;
  @ApiProperty({ type: [ResultDivisionDto] }) divisions!: ResultDivisionDto[];
}
export class SeasonWinnersDto {
  @ApiProperty({ type: 'integer' }) year!: number;
  @ApiProperty({ type: [ResultsViewDto], description: '本季已公布成绩的赛事，只含获奖或前三名' })
  events!: ResultsViewDto[];
}
