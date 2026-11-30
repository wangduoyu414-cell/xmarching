import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Matches, MaxLength, Min, MinLength } from 'class-validator';
import { PaginationDto } from '../../common/pagination';
import { PlanRecordDto } from '../ecosystem/shared.dto';

export class TeachingReportTextDto {
  @ApiProperty({ maxLength: 200 }) @IsString() @MinLength(1) @MaxLength(200) title!: string;
  @ApiProperty({ maxLength: 6000 }) @IsString() @MaxLength(6000) summary!: string;
  @ApiProperty({ maxLength: 6000 }) @IsString() @MaxLength(6000) achievements!: string;
  @ApiProperty({ maxLength: 6000 }) @IsString() @MaxLength(6000) nextSteps!: string;
}
export class TeachingReportCreateDto {
  @ApiProperty() @IsString() @Matches(/^[A-Z0-9]{26}$/) teamId!: string;
  @ApiProperty({
    format: 'date',
    description: 'Inclusive Beijing calendar date; range at most 366 days.',
  })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fromDate!: string;
  @ApiProperty({
    format: 'date',
    description: 'Inclusive Beijing calendar date; cannot be in the future.',
  })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  toDate!: string;
}
export class TeachingReportPatchDto extends PartialType(TeachingReportTextDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}
export class TeachingReportQueryDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Required for teachers; optional for administrators.' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z0-9]{26}$/)
  teamId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) lang?: string;
}
export class TeachingReportMetricDto {
  @ApiProperty() key!: string;
  @ApiProperty() label!: string;
  @ApiProperty({ type: Number, nullable: true }) value!: number | null;
}
export class TeachingReportDto extends PlanRecordDto {
  @ApiProperty() teamId!: string;
  @ApiProperty() teamName!: string;
  @ApiProperty({ format: 'date' }) fromDate!: string;
  @ApiProperty({ format: 'date' }) toDate!: string;
  @ApiProperty() title!: string;
  @ApiProperty() summary!: string;
  @ApiProperty() achievements!: string;
  @ApiProperty() nextSteps!: string;
  @ApiProperty({ format: 'date-time' }) generatedAt!: string;
  @ApiProperty() methodology!: string;
  @ApiProperty({ type: TeachingReportMetricDto, isArray: true })
  metrics!: TeachingReportMetricDto[];
}
