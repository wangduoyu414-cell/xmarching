import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsInt, Min, Max, IsString, MinLength, MaxLength, IsOptional, IsIn } from 'class-validator';
import { PlanRecordDto, PlanVersionDto, PlanListQueryDto } from './shared.dto';
export class IndustryReportInputDto {
  @ApiProperty({ minimum: 1900, maximum: 2200 }) @IsInt() @Min(1900) @Max(2200) year!: number;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) title!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(20000) summary!: string;
  @ApiPropertyOptional({ minimum: 5, maximum: 100, default: 5 })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(100)
  minGroupSize?: number;
}
export class IndustryReportPatchDto extends PartialType(IndustryReportInputDto) {
  @ApiProperty() @IsInt() @Min(1) version!: number;
}
export class IndustryReportStatusDto extends PlanVersionDto {
  @ApiProperty({ enum: ['PUBLISHED', 'OFFLINE'] }) @IsIn(['PUBLISHED', 'OFFLINE']) status!: string;
}
export class IndustryGroupDto {
  @ApiProperty() code!: string;
  @ApiProperty() label!: string;
  @ApiProperty({ type: 'integer', minimum: 0 }) count!: number;
}
export class IndustryReportDto extends PlanRecordDto {
  @ApiProperty() year!: number;
  @ApiProperty() title!: string;
  @ApiProperty() summary!: string;
  @ApiProperty() methodology!: string;
  @ApiProperty({ minimum: 5, maximum: 100 }) minGroupSize!: number;
  @ApiPropertyOptional({ format: 'date-time' }) generatedAt?: string;
  @ApiPropertyOptional({ format: 'date-time' }) publishedAt?: string;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED', 'OFFLINE'] }) status!: string;
  @ApiProperty({ type: 'integer', minimum: 0 }) publicTeams!: number;
  @ApiProperty({ type: 'integer', minimum: 0 }) shows!: number;
  @ApiProperty({ type: () => IndustryGroupDto, isArray: true }) gear!: IndustryGroupDto[];
  @ApiProperty({ type: () => IndustryGroupDto, isArray: true }) requests!: IndustryGroupDto[];
}
export class IndustryReportQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) declare lang?: string;
}
