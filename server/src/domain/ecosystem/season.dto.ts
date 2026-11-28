import { IsDefined } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsBoolean,
  IsInt,
  Min,
  IsObject,
  IsString,
  MaxLength,
  ValidateNested,
  IsArray,
  ArrayMaxSize,
} from 'class-validator';

export class ResultsInquiryInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  teamId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  registrationId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  item!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  question!: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  evidenceFileIds!: string[];
}

export class ResultsInquiryDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  eventId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  teamId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  submittedBy!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  item!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  question!: string;
  @ApiProperty({ enum: ['SUBMITTED', 'ACCEPTED', 'ANSWERED', 'CLOSED', 'REJECTED'] })
  status!: 'SUBMITTED' | 'ACCEPTED' | 'ANSWERED' | 'CLOSED' | 'REJECTED';
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  answer?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  answeredAt?: string;
  @ApiProperty({ type: 'boolean' })
  publishAnonymized!: boolean;
  @ApiProperty({ type: 'integer', minimum: 0 })
  version!: number;
}

export class InquirySummaryDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  eventId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  total!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  answered!: number;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  items!: string[];
  @ApiProperty({ type: 'boolean' })
  published!: boolean;
}

export class InquiryAnswerInputDto {
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  answer!: string;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  publishAnonymized!: boolean;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class ContentPackItemDto {
  @ApiProperty({ enum: ['NEWS', 'WORK', 'RESULT', 'PARTICIPATION_CARD', 'GALLERY'] })
  @IsIn(['NEWS', 'WORK', 'RESULT', 'PARTICIPATION_CARD', 'GALLERY'])
  type!: 'NEWS' | 'WORK' | 'RESULT' | 'PARTICIPATION_CARD' | 'GALLERY';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  targetId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  sort!: number;
}

export class ContentPackInputDto {
  @ApiProperty({ type: () => ContentPackItemDto, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsDefined()
  @ValidateNested({ each: true })
  @Type(() => ContentPackItemDto)
  items!: ContentPackItemDto[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  newsDrafts!: Record<string, string>;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class ContentPackDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  eventId!: string;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED'] })
  status!: 'DRAFT' | 'PUBLISHED';
  @ApiProperty({ type: () => ContentPackItemDto, isArray: true })
  items!: ContentPackItemDto[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  newsDrafts!: Record<string, string>;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  publishedAt?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  publishedBy?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  version!: number;
}
