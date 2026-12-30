import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  Matches,
  Min,
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';
import { FilePurpose } from '../../generated/prisma/client';
export const USER_PURPOSES = [
  'CLOUD_BAND_MEDIA',
  'MARKET_ASSET',
  'ASSESSMENT_AUDIO',
  'IM_MEDIA',
  'OPPORTUNITY_ATTACHMENT',
  'MATCHING_ATTACHMENT',
  'ORG_PRODUCT_IMAGE',
  'COMMUNITY_IMAGE',
  'PRACTICE_VIDEO',
  'HOMEWORK_IMAGE',
  'HOMEWORK_MEDIA',
  'HOMEWORK_FEEDBACK',
  'AVATAR',
  'REGISTRATION_ATTACHMENT',
  'VERIFICATION_EVIDENCE',
  'YEARBOOK_COVER',
] as const;
export const ADMIN_PURPOSES = [
  'OPPORTUNITY_ATTACHMENT',
  'MATCHING_ATTACHMENT',
  'ORG_PRODUCT_IMAGE',
  'ORG_INVOICE',
  'GEAR_MODEL_3D',
  'HOMEWORK_FEEDBACK',
  'YEARBOOK_COVER',
  'CONTENT_IMAGE',
  'BANNER_IMAGE',
  'QR_CODE',
  'DOCUMENT',
  'RESULT_IMPORT',
  'REGISTRATION_DOCUMENT',
] as const;
export class UploadInputDto {
  @ApiProperty() @IsString() @Length(1, 255) fileName!: string;
  @ApiProperty() @IsString() @Length(1, 100) contentType!: string;
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) size!: number;
}
export class UserUploadDto extends UploadInputDto {
  @ApiPropertyOptional({
    description:
      'Required for HOMEWORK_MEDIA and HOMEWORK_FEEDBACK on user uploads. Other purposes must omit it. Completion and assignment use recheck access.',
  })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  homeworkId?: string;
  @ApiProperty({ enum: USER_PURPOSES }) @IsIn(USER_PURPOSES) purpose!: FilePurpose;
}
export class AdminUploadDto extends UploadInputDto {
  @ApiProperty({ enum: ADMIN_PURPOSES }) @IsIn(ADMIN_PURPOSES) purpose!: FilePurpose;
}
export class FileQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: [...USER_PURPOSES, ...ADMIN_PURPOSES, 'SHARE_POSTER'] })
  @IsOptional()
  @IsIn([...USER_PURPOSES, ...ADMIN_PURPOSES, 'SHARE_POSTER'])
  purpose?: FilePurpose;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) q?: string;
}
export class FileAltDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  alt!: Record<string, string>;
}
export class UploadPolicyDto {
  @ApiProperty() fileId!: string;
  @ApiProperty() uploadUrl!: string;
  @ApiProperty({ enum: ['POST'] }) method!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) fields!: Record<
    string,
    string
  >;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: Date;
}
export class FileViewDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) url!: string | null;
  @ApiProperty() name!: string;
  @ApiProperty() mime!: string;
  @ApiProperty({ type: 'integer' }) size!: number;
  @ApiProperty({ type: 'integer', nullable: true }) width!: number | null;
  @ApiProperty({ type: 'integer', nullable: true }) height!: number | null;
}
export class AdminFileViewDto extends FileViewDto {
  @ApiProperty({ enum: [...ADMIN_PURPOSES, 'SHARE_POSTER'] }) purpose!: string;
  @ApiProperty({ enum: ['PUBLIC', 'PRIVATE'] }) visibility!: string;
  @ApiProperty({ enum: ['READY'] }) status!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  alt!: Record<string, string> | null;
}
export class FileUrlDto {
  @ApiProperty() url!: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: Date;
}
