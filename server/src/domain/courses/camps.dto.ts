import { PublicContentQueryDto } from '../content/shared.dto';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { PaginationDto } from '../../common/pagination';

export class CampQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) sectionCode?: string;
  @ApiPropertyOptional({ enum: ['L1', 'L2', 'L3', 'L4'] })
  @IsOptional()
  @IsIn(['L1', 'L2', 'L3', 'L4'])
  level?: string;
  @ApiPropertyOptional({ enum: ['DRAFT', 'OPEN', 'CLOSED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'OPEN', 'CLOSED'])
  status?: string;
}
export class ChallengeQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional({ enum: ['SECTION', 'FESTIVAL', 'CLOUD_BAND'] })
  @IsOptional()
  @IsIn(['SECTION', 'FESTIVAL', 'CLOUD_BAND'])
  kind?: string;
  @ApiPropertyOptional({ enum: ['DRAFT', 'OPEN', 'CLOSED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'OPEN', 'CLOSED'])
  status?: string;
  @ApiPropertyOptional({ enum: ['PLATFORM', 'TEAM', 'SECTION', 'CAMP'] })
  @IsOptional()
  @IsIn(['PLATFORM', 'TEAM', 'SECTION', 'CAMP'])
  scopeType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) scopeId?: string;
}
export class CampEnrollmentPatchDto {
  @ApiProperty({ enum: ['CANCELLED', 'COMPLETED'] })
  @IsIn(['CANCELLED', 'COMPLETED'])
  status!: 'CANCELLED' | 'COMPLETED';
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class CampHeadQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) q?: string;
}
