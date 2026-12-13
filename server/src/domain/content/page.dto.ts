import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
  OmitType,
} from '@nestjs/swagger';
import { IsBoolean, IsInt, IsObject, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { I18nInfoDto, TranslationMetaDto } from './shared.dto';
export const PAGE_KEYS = [
  'ABOUT_INTRO',
  'MEMBERSHIP_NOTICE',
  'USER_AGREEMENT',
  'PRIVACY_POLICY',
  'LEGAL_NOTICE',
  'ID_INFO_NOTICE',
  'GUARDIAN_NOTICE',
  'COOKIE_POLICY',
] as const;
export class PagePatchDto {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  @IsOptional()
  @IsObject()
  title?: Record<string, string>;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  @IsOptional()
  @IsObject()
  content?: Record<string, string>;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() requiresConsent?: boolean;
}
export class PagePublishDto {
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    description: 'Version reviewed by the publisher; required for restricted daily publishers.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  expectedVersion?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) changeNote?: string;
  @ApiProperty() @IsBoolean() requireReconsent!: boolean;
}
export class PageViewDto extends I18nInfoDto {
  @ApiProperty() key!: string;
  @ApiProperty() title!: string;
  @ApiProperty() content!: string;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty({ type: String, format: 'date-time' }) publishedAt!: Date;
  @ApiProperty() isBindingLocale!: boolean;
  @ApiProperty({ type: [String] }) availableLocales!: string[];
}
@ApiExtraModels(TranslationMetaDto)
export class AdminPageDto {
  @ApiPropertyOptional({ description: 'List only. The current version has a published snapshot.' })
  hasPublishedSnapshot?: boolean;
  @ApiProperty() key!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) title!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) content!: Record<
    string,
    string
  >;
  @ApiProperty() requiresConsent!: boolean;
  @ApiProperty({ type: 'integer' }) currentVersion!: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) publishedAt!: Date | null;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty({
    type: 'object',
    additionalProperties: { $ref: getSchemaPath(TranslationMetaDto) },
    nullable: true,
  })
  translationMeta!: Record<string, TranslationMetaDto> | null;
  @ApiProperty({ type: String, nullable: true }) updatedBy!: string | null;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string', enum: ['MISSING', 'MACHINE', 'REVIEWED', 'OUTDATED'] },
  })
  translationStatus!: Record<string, string>;
  @ApiProperty({ type: String, nullable: true }) createdByName!: string | null;
  @ApiProperty({ type: String, nullable: true }) updatedByName!: string | null;
}
export class PageVersionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty() pageKey!: string;
  @ApiProperty({ type: 'integer' }) versionNo!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) title!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) content!: Record<
    string,
    string
  >;
  @ApiProperty({ type: String, nullable: true }) changeNote!: string | null;
  @ApiProperty() requireReconsent!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) publishedAt!: Date;
  @ApiProperty() publishedBy!: string;
}

export class PagePreviewDto extends OmitType(PageViewDto, ['publishedAt'] as const) {
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) publishedAt!: Date | null;
}
