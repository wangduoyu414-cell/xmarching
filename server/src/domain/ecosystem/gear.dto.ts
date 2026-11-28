import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  Min,
  IsObject,
  IsString,
  MaxLength,
  ValidateNested,
  IsArray,
  ArrayMaxSize,
  IsOptional,
} from 'class-validator';
import { PlanRecordDto, PolicyObjectFieldDto } from './shared.dto';

export class GearModelInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  slug!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  brandOrgId?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  categoryCode!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  sectionCode?: string;
  @ApiPropertyOptional({ type: () => PolicyObjectFieldDto, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PolicyObjectFieldDto)
  specs?: PolicyObjectFieldDto[];
  @ApiPropertyOptional({ type: 'string', maxLength: 64, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  imageFileIds?: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  model3dFileId?: string;
}

export class GearModelPatchDto extends PartialType(GearModelInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class GearModelDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  slug!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  name!: Record<string, string>;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  brandOrgId?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  categoryCode!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  sectionCode?: string;
  @ApiPropertyOptional({ type: () => PolicyObjectFieldDto, isArray: true })
  specs?: PolicyObjectFieldDto[];
  @ApiPropertyOptional({ type: 'string', maxLength: 64, isArray: true })
  imageFileIds?: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  model3dFileId?: string;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED', 'HIDDEN', 'MERGED'] })
  status!: 'DRAFT' | 'PUBLISHED' | 'HIDDEN' | 'MERGED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  mergedIntoId?: string;
}

export class TeamGearInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  gearModelId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  sectionCode?: string;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sinceYear?: number;
}

export class TeamGearPatchDto extends PartialType(TeamGearInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class TeamGearDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  gearModelId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  sectionCode?: string;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  sinceYear?: number;
  @ApiProperty({ type: 'string', maxLength: 64 })
  teamId!: string;
  @ApiProperty({ enum: ['IN_USE', 'RETIRED'] })
  status!: 'IN_USE' | 'RETIRED';
  @ApiProperty({ enum: ['TEAM', 'ADMIN', 'DEAL'] })
  source!: 'TEAM' | 'ADMIN' | 'DEAL';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  dealId?: string;
  @ApiProperty({ type: 'boolean' })
  verified!: boolean;
}

export class GearRankingDto {
  @ApiProperty({ type: () => GearModelDto })
  gear!: GearModelDto;
  @ApiProperty({ type: 'integer', minimum: 0 })
  teamCount!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  rank!: number;
}
