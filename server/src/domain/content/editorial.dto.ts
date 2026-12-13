import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, Length, MaxLength, Min } from 'class-validator';
import { ArticleDraftFieldsDto } from './article.dto';

export class EditorialVersionDto {
  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) expectedVersion!: number;
  @ApiProperty({ type: 'integer', minimum: 0, description: 'Use zero for pages.' })
  @IsInt()
  @Min(0)
  draftVersion!: number;
}
export class EditorialLocaleDto extends EditorialVersionDto {
  @ApiProperty() @IsString() @Length(1, 20) locale!: string;
  @ApiProperty() @IsString() @Length(64, 64) token!: string;
}
export class EditorialReviewDto extends EditorialLocaleDto {
  @ApiProperty() @IsBoolean() approved!: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) note?: string;
}
export class EditorialPagePublishDto extends EditorialLocaleDto {
  @ApiProperty() @IsBoolean() requireReconsent!: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) changeNote?: string;
}
export class EditorialLanguageDto {
  @ApiProperty() locale!: string;
  @ApiProperty() token!: string;
  @ApiProperty() changed!: boolean;
  @ApiProperty() published!: boolean;
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REJECTED', 'LIVE', 'MISSING'] }) status!: string;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty({ type: String, nullable: true }) reviewedBy!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) reviewedAt!: Date | null;
}
export class EditorialStateDto extends EditorialVersionDto {
  @ApiProperty() stale!: boolean;
  @ApiProperty() firstPublication!: boolean;
  @ApiProperty() requiresConsent!: boolean;
  @ApiProperty({ type: ArticleDraftFieldsDto }) fields!: ArticleDraftFieldsDto;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) location!: Record<
    string,
    string
  >;
  @ApiProperty({ type: [EditorialLanguageDto] }) languages!: EditorialLanguageDto[];
}
export class ArticleVersionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty({ type: 'integer' }) draftVersion!: number;
  @ApiProperty() action!: string;
  @ApiProperty() status!: string;
  @ApiProperty() revision!: boolean;
  @ApiProperty({ type: String, nullable: true }) createdBy!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: ArticleDraftFieldsDto }) fields!: ArticleDraftFieldsDto;
}
