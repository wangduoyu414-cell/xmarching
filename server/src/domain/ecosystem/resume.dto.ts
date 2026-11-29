import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';
export const RESUME_VISIBILITY = ['PRIVATE', 'TEAM', 'PUBLIC'] as const;
export class ResumeSourceDto {
  @ApiProperty() type!: string;
  @ApiProperty() id!: string;
  @ApiProperty() label!: string;
  @ApiProperty() path!: string;
  @ApiPropertyOptional() revision?: string;
}
export class ResumeEntryDto {
  @ApiProperty() key!: string;
  @ApiProperty() id!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() title!: string;
  @ApiProperty() year!: number;
  @ApiProperty() subjectId!: string;
  @ApiPropertyOptional() role?: string;
  @ApiPropertyOptional() toYear?: number;
  @ApiProperty({ enum: RESUME_VISIBILITY }) visibility!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ type: () => ResumeSourceDto }) source!: ResumeSourceDto;
}
export class MyResumeDto {
  @ApiProperty() displayName!: string;
  @ApiProperty({ enum: RESUME_VISIBILITY }) maxVisibility!: string;
  @ApiProperty({ type: [ResumeEntryDto] }) items!: ResumeEntryDto[];
}
export class ResumeLanguageDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10) lang?: string;
}
export class ResumePrivacyInputDto {
  @ApiProperty({ enum: RESUME_VISIBILITY }) @IsIn(RESUME_VISIBILITY) visibility!: string;
  @ApiProperty({ minimum: 0 }) @IsInt() @Min(0) version!: number;
}
export class ResumeExportInputDto {
  @ApiProperty({ type: [String], minItems: 1, maxItems: 100 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  itemKeys!: string[];
  @ApiProperty({ enum: ['PDF', 'POSTER'] }) @IsIn(['PDF', 'POSTER']) format!: string;
  @ApiProperty({ enum: RESUME_VISIBILITY }) @IsIn(RESUME_VISIBILITY) visibility!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10) lang?: string;
}
export class ResumeExportDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['PDF', 'POSTER'] }) format!: string;
  @ApiProperty({ enum: RESUME_VISIBILITY }) visibility!: string;
  @ApiProperty() verifyCode!: string;
  @ApiProperty() verifyUrl!: string;
  @ApiProperty() downloadPath!: string;
  @ApiProperty() valid!: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}
export class ResumeCertificateInputDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(26) userId!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(100) sourceKey!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) title!: string;
  @ApiPropertyOptional({ format: 'date-time' }) @IsOptional() @IsDateString() expiresAt?: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(500) reason!: string;
}
export class ResumeCertificateDto {
  @ApiProperty() id!: string;
  @ApiProperty() userId!: string;
  @ApiProperty() sourceKey!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ enum: ['ACTIVE', 'REVOKED'] }) status!: string;
  @ApiProperty() valid!: boolean;
  @ApiProperty() issuedBy!: string;
  @ApiProperty({ format: 'date-time' }) issuedAt!: string;
  @ApiPropertyOptional({ format: 'date-time' }) expiresAt?: string;
  @ApiProperty() version!: number;
}
export class ResumeCertificateQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) userId?: string;
  @ApiPropertyOptional({ enum: ['ACTIVE', 'REVOKED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'REVOKED'])
  status?: string;
}
export class ResumeCertificateRevokeDto {
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(500) reason!: string;
}
