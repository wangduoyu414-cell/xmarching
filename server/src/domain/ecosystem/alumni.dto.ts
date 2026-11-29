import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';
export class AlumniQueryDto extends PaginationDto {
  @ApiPropertyOptional({ type: 'string', maxLength: 10 })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  lang?: string;
}
export class GraduationQueryDto extends AlumniQueryDto {
  @ApiPropertyOptional({ enum: ['CURRENT', 'ALUMNI', 'ALL'], default: 'CURRENT' })
  @IsOptional()
  @IsIn(['CURRENT', 'ALUMNI', 'ALL'])
  state: 'CURRENT' | 'ALUMNI' | 'ALL' = 'CURRENT';
}
export class GraduationMemberVersionDto {
  @ApiProperty({ type: 'string', maxLength: 26 })
  @IsString()
  @MinLength(1)
  @MaxLength(26)
  id!: string;
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}
export class GraduationInputDto {
  @ApiProperty({
    type: () => GraduationMemberVersionDto,
    isArray: true,
    minItems: 1,
    maxItems: 100,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => GraduationMemberVersionDto)
  members!: GraduationMemberVersionDto[];
  @ApiPropertyOptional({ type: 'string', format: 'date-time' })
  @IsOptional()
  @IsDateString()
  graduatedAt?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 26 })
  @IsOptional()
  @IsString()
  @MaxLength(26)
  lastShowId?: string;
  @ApiProperty({ type: 'string', minLength: 1, maxLength: 500 })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;
}
export class GraduationRevokeDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiProperty({ type: 'string', minLength: 1, maxLength: 500 })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;
}
export class GraduationMemberDto {
  @ApiProperty({ type: 'string' }) id!: string;
  @ApiProperty({ type: 'string' }) teamId!: string;
  @ApiProperty({ type: 'string' }) teamName!: string;
  @ApiProperty({ type: 'string' }) displayName!: string;
  @ApiProperty({ type: 'string' }) role!: string;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiPropertyOptional({ type: 'string', format: 'date-time' }) graduatedAt?: string;
  @ApiPropertyOptional({ type: 'string' }) lastShowId?: string;
  @ApiPropertyOptional({ type: 'string' }) lastShowTitle?: string;
}
export class AlumniPreferenceInputDto {
  @ApiProperty({ type: 'boolean', default: false }) @IsBoolean() opportunityDigest!: boolean;
  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) version!: number;
}
export class AlumniPreferenceDto extends AlumniPreferenceInputDto {}
export class AlumniPosterInputDto {
  @ApiPropertyOptional({ type: 'string', maxLength: 10 })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  lang?: string;
}
