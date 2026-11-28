import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
  IsObject,
  IsArray,
  ArrayMaxSize,
  IsString,
  MaxLength,
} from 'class-validator';
import { CourseStageDto } from '../ecosystem/learning.dto';
export const LESSON_KINDS = ['VIDEO', 'AVATAR_3D', 'DRILL_3D', 'LIVE_REPLAY', 'QUIZ'] as const;
export class LessonLearningInputDto {
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  @IsOptional()
  @IsObject()
  summary?: Record<string, string> | null;
  @ApiPropertyOptional({ type: [String], maxItems: 30 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(1000, { each: true })
  tips?: string[];
  @ApiPropertyOptional({ type: [String], maxItems: 30 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(1000, { each: true })
  mistakes?: string[];
  @ApiProperty({ enum: LESSON_KINDS }) @IsIn(LESSON_KINDS) kind!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  stageId?: string | null;
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 86400, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(86400)
  durationSec?: number | null;
  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) version!: number;
}
export class LessonLearningDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  summary!: Record<string, string> | null;
  @ApiProperty({ type: [String] }) tips!: string[];
  @ApiProperty({ type: [String] }) mistakes!: string[];
  @ApiProperty() id!: string;
  @ApiProperty({ enum: LESSON_KINDS }) kind!: string;
  @ApiProperty({ type: String, nullable: true }) stageId!: string | null;
  @ApiProperty({ type: 'integer', nullable: true }) durationSec!: number | null;
  @ApiProperty({ type: 'integer' }) version!: number;
}
export class LearnCourseStageDto extends CourseStageDto {
  @ApiProperty() unlocked!: boolean;
}
