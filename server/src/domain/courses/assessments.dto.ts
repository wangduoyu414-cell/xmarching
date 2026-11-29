import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { PaginationDto } from '../../common/pagination';
export class AssessmentQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) lessonId?: string;
  @ApiPropertyOptional({ enum: ['POSE', 'RHYTHM', 'PITCH'] })
  @IsOptional()
  @IsIn(['POSE', 'RHYTHM', 'PITCH'])
  kind?: string;
}
export class AssessmentConsentInputDto {
  @ApiProperty({ enum: ['CAMERA', 'RAW_AUDIO'] }) @IsIn(['CAMERA', 'RAW_AUDIO']) kind!:
    'CAMERA' | 'RAW_AUDIO';
  @ApiProperty() @IsBoolean() accepted!: boolean;
  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) version!: number;
}
export class AssessmentConsentDto {
  @ApiPropertyOptional() id?: string;
  @ApiProperty({ enum: ['CAMERA', 'RAW_AUDIO'] }) kind!: string;
  @ApiProperty() accepted!: boolean;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty({ type: 'integer' }) noticeVersion!: number;
  @ApiProperty() notice!: string;
  @ApiProperty() enabled!: boolean;
  @ApiProperty() guardianRequired!: boolean;
  @ApiProperty() guardianApproved!: boolean;
  @ApiPropertyOptional({ format: 'date-time' }) updatedAt?: string;
}
