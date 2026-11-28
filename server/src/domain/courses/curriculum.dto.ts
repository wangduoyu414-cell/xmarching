import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { CourseStageDto } from '../ecosystem/learning.dto';
export const LESSON_KINDS = ['VIDEO', 'AVATAR_3D', 'DRILL_3D', 'LIVE_REPLAY', 'QUIZ'] as const;
export class LessonLearningInputDto {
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
  @ApiProperty() id!: string;
  @ApiProperty({ enum: LESSON_KINDS }) kind!: string;
  @ApiProperty({ type: String, nullable: true }) stageId!: string | null;
  @ApiProperty({ type: 'integer', nullable: true }) durationSec!: number | null;
  @ApiProperty({ type: 'integer' }) version!: number;
}
export class LearnCourseStageDto extends CourseStageDto {
  @ApiProperty() unlocked!: boolean;
}
