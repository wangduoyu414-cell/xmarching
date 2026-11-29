import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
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
  IsIn,
  IsBoolean,
  Max,
} from 'class-validator';
import { PlanFileDto, PlanListQueryDto, PlanRecordDto, PolicyObjectFieldDto } from './shared.dto';
import { ImageDto } from '../auth/user-response.dto';
import { I18nInfoDto } from '../content/shared.dto';

// Keep existing single-language specification writes readable while the admin edits translations.
export const gearText = (value: unknown): Record<string, string> =>
  (typeof value === 'string' ? { 'zh-CN': value } : value) as Record<string, string>;

export class GearSpecDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string', maxLength: 200 } })
  @Transform(({ value }) => gearText(value))
  @IsObject()
  key!: Record<string, string>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string', maxLength: 200 } })
  @Transform(({ value }) => gearText(value))
  @IsObject()
  value!: Record<string, string>;
}

export class GearQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional({ type: String, maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  orgId?: string;
  @ApiPropertyOptional({ type: String, maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  teamId?: string;
  @ApiPropertyOptional({ type: String, maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  gearModelId?: string;
  @ApiPropertyOptional({ type: String, maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sectionCode?: string;
  @ApiPropertyOptional({ type: String, maxLength: 35 })
  @IsOptional()
  @IsString()
  @MaxLength(35)
  declare lang?: string;
}

export class GearCategoryInputDto {
  @ApiProperty({ type: String, maxLength: 64 }) @IsString() @MaxLength(64) code!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string', maxLength: 200 } })
  @Transform(({ value }) => gearText(value))
  @IsObject()
  name!: Record<string, string>;
  @ApiPropertyOptional({ type: String, maxLength: 64, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  parentCode?: string | null;
  @ApiPropertyOptional({ type: String, maxLength: 64, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sectionCode?: string | null;
  @ApiPropertyOptional({ type: Boolean, default: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}
export class GearCategoryPatchDto extends PartialType(GearCategoryInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}
export class GearCategoryDto extends PlanRecordDto {
  @ApiProperty() code!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string', maxLength: 200 } })
  name!: Record<string, string>;
  @ApiPropertyOptional({ type: String }) parentCode?: string;
  @ApiPropertyOptional({ type: String }) sectionCode?: string;
  @ApiProperty() enabled!: boolean;
}
export class GearOrgRefDto {
  @ApiProperty() orgId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ enum: ['MAKER', 'SELLER', 'REPAIRER'] }) role!: string;
}
export class GearCategoryPublicDto extends IntersectionType(
  OmitType(GearCategoryDto, ['name'] as const),
  I18nInfoDto,
) {
  @ApiProperty() name!: string;
}
export class GearBrandDto {
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
}
export class GearOrgPublicRefDto extends GearBrandDto {
  @ApiProperty({ enum: ['MAKER', 'SELLER', 'REPAIRER'] }) role!: string;
}
export class GearModelFileDto {
  @ApiProperty() url!: string;
}
export class GearOrganizationInputDto {
  @ApiProperty({ type: String, maxLength: 64 }) @IsString() @MaxLength(64) orgId!: string;
  @ApiProperty({ enum: ['SELLER', 'REPAIRER'] }) @IsIn(['SELLER', 'REPAIRER']) role!:
    'SELLER' | 'REPAIRER';
}
export class OrgGearInputDto {
  @ApiProperty({ type: String, maxLength: 64 }) @IsString() @MaxLength(64) gearModelId!: string;
  @ApiProperty({ enum: ['SELLER', 'REPAIRER'] }) @IsIn(['SELLER', 'REPAIRER']) role!:
    'SELLER' | 'REPAIRER';
}
export class GearOrganizationDto extends PlanRecordDto {
  @ApiProperty() gearModelId!: string;
  @ApiProperty() orgId!: string;
  @ApiProperty({ enum: ['SELLER', 'REPAIRER'] }) role!: string;
}

export class GearModelInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  slug!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiPropertyOptional({ type: 'string', maxLength: 64, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  brandOrgId?: string | null;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  categoryCode!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  sectionCode?: string;
  @ApiPropertyOptional({ type: () => GearSpecDto, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => GearSpecDto)
  specs?: GearSpecDto[];
  @ApiPropertyOptional({ type: 'string', maxLength: 64, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  imageFileIds?: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 64, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  model3dFileId?: string | null;
}

export class GearModelPatchDto extends PartialType(GearModelInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class GearModelDto extends PlanRecordDto {
  @ApiProperty({ type: ImageDto, isArray: true }) images!: ImageDto[];
  @ApiPropertyOptional({ type: PlanFileDto }) model3d?: PlanFileDto;
  @ApiProperty({ type: 'integer', minimum: 0 }) teamCount!: number;
  @ApiProperty({ type: GearOrgRefDto, isArray: true }) organizations!: GearOrgRefDto[];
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
  @ApiPropertyOptional({ type: () => GearSpecDto, isArray: true })
  specs?: GearSpecDto[];
  @ApiPropertyOptional({ type: 'string', maxLength: 64, isArray: true })
  imageFileIds?: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  model3dFileId?: string;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED', 'HIDDEN', 'MERGED'] })
  status!: 'DRAFT' | 'PUBLISHED' | 'HIDDEN' | 'MERGED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  mergedIntoId?: string;
}

export class GearModelPublicDto extends IntersectionType(
  OmitType(GearModelDto, [
    'name',
    'brandOrgId',
    'imageFileIds',
    'model3dFileId',
    'model3d',
    'organizations',
    'specs',
  ] as const),
  I18nInfoDto,
) {
  @ApiProperty() name!: string;
  @ApiProperty({ type: GearBrandDto, nullable: true }) brand!: GearBrandDto | null;
  @ApiProperty({ type: GearModelFileDto, nullable: true }) model3d!: GearModelFileDto | null;
  @ApiProperty({ type: GearOrgPublicRefDto, isArray: true }) organizations!: GearOrgPublicRefDto[];
  @ApiProperty({ type: PolicyObjectFieldDto, isArray: true }) specs!: PolicyObjectFieldDto[];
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
  @ApiPropertyOptional({ type: 'integer', minimum: 1900, maximum: 2200 })
  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(2200)
  sinceYear?: number;
}

export class TeamGearPatchDto extends PartialType(TeamGearInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiPropertyOptional({ enum: ['IN_USE', 'RETIRED'] })
  @IsOptional()
  @IsIn(['IN_USE', 'RETIRED'])
  status?: 'IN_USE' | 'RETIRED';
}

export class TeamGearDto extends PlanRecordDto {
  @ApiProperty() gearName!: string;
  @ApiProperty() gearSlug!: string;
  @ApiProperty() teamName!: string;
  @ApiProperty() teamSlug!: string;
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
  @ApiProperty({ type: () => GearModelPublicDto })
  gear!: GearModelPublicDto;
  @ApiProperty({ type: 'integer', minimum: 0 })
  teamCount!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  rank!: number;
}
