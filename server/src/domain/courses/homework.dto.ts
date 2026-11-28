import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';
import { PlanAnchorDto, PlanRecordDto, PlanVersionDto } from '../ecosystem/shared.dto';

export class HomeworkQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) campId?: string;
  @ApiPropertyOptional({ enum: ['OPEN', 'CLOSED'] })
  @IsOptional()
  @IsIn(['OPEN', 'CLOSED'])
  status?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) teamId?: string;
}
export class HomeworkSubmissionQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) homeworkId?: string;
  @ApiPropertyOptional({ enum: ['SUBMITTED', 'GRADED', 'RETURNED'] })
  @IsOptional()
  @IsIn(['SUBMITTED', 'GRADED', 'RETURNED'])
  status?: string;
}
export class HomeworkReviewInputDto {
  @ApiProperty({ maxLength: 20000 }) @IsString() @MaxLength(20000) body!: string;
  @ApiPropertyOptional({ type: PlanAnchorDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PlanAnchorDto)
  anchor?: PlanAnchorDto;
  @ApiPropertyOptional({ type: String, isArray: true, maxItems: 30 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  skillTags?: string[];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) audioFileId?: string;
}
export class HomeworkReviewDto extends PlanRecordDto {
  @ApiProperty() body!: string;
  @ApiProperty() authorName!: string;
  @ApiPropertyOptional({ type: PlanAnchorDto }) anchor?: PlanAnchorDto;
  @ApiProperty({ type: String, isArray: true }) skillTags!: string[];
  @ApiPropertyOptional() audioFileId?: string;
  @ApiPropertyOptional() audioUrl?: string;
  @ApiPropertyOptional({ format: 'date-time' }) expiresAt?: string;
}
export class HomeworkMediaDto {
  @ApiProperty() status!: string;
  @ApiProperty() mock!: boolean;
  @ApiPropertyOptional() url?: string;
  @ApiPropertyOptional() hlsUrl?: string;
  @ApiPropertyOptional() mime?: string;
  @ApiPropertyOptional({ format: 'date-time' }) expiresAt?: string;
}

export class HomeworkReturnInputDto extends PlanVersionDto {
  @ApiProperty({ maxLength: 2000 }) @IsString() @MaxLength(2000) reason!: string;
}
