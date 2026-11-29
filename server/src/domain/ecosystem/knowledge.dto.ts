import { IsDefined } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  Min,
  IsString,
  MaxLength,
  IsDateString,
  ValidateNested,
  IsArray,
  ArrayMaxSize,
  IsOptional,
} from 'class-validator';
import { PlanRecordDto, PlanAnchorDto } from './shared.dto';

export class KnowledgeCardInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  slug!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  summary!: string;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  keyPoints!: string[];
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  mistakes!: string[];
  @ApiProperty({ type: () => PlanAnchorDto, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsDefined()
  @ValidateNested({ each: true })
  @Type(() => PlanAnchorDto)
  demoAnchors!: PlanAnchorDto[];
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  sourcePostIds!: string[];
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  authorPersonIds!: string[];
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  skillTags!: string[];
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  gearIds!: string[];
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  courseIds!: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsOptional()
  @IsDateString()
  nextReviewAt?: string;
}

export class KnowledgeCardPatchDto extends PartialType(KnowledgeCardInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class KnowledgeCardDto extends PlanRecordDto {
  @ApiPropertyOptional() reviewerUserId?: string;
  @ApiPropertyOptional() aiProvider?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  slug!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  summary!: string;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  keyPoints!: string[];
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  mistakes!: string[];
  @ApiProperty({ type: () => PlanAnchorDto, isArray: true })
  demoAnchors!: PlanAnchorDto[];
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  sourcePostIds!: string[];
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  authorPersonIds!: string[];
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  skillTags!: string[];
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  gearIds!: string[];
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  courseIds!: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  nextReviewAt?: string;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED', 'OFFLINE'] })
  status!: 'DRAFT' | 'PUBLISHED' | 'OFFLINE';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  expertCheckedBy?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  lastCheckedAt?: string;
}

export class TopicItemDto {
  @ApiProperty({ enum: ['CARD', 'COURSE', 'SHOW', 'POST', 'WORK', 'OPPORTUNITY', 'LIVE', 'CAMP'] })
  @IsIn(['CARD', 'COURSE', 'SHOW', 'POST', 'WORK', 'OPPORTUNITY', 'LIVE', 'CAMP'])
  targetType!: 'CARD' | 'COURSE' | 'SHOW' | 'POST' | 'WORK' | 'OPPORTUNITY' | 'LIVE' | 'CAMP';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  targetId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  sort!: number;
}

export class KnowledgeTopicInputDto {
  @ApiPropertyOptional({ enum: ['COLLECTION', 'PRESEASON'] })
  @IsOptional()
  @IsIn(['COLLECTION', 'PRESEASON'])
  kind?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) eventId?: string;
  @ApiPropertyOptional({ format: 'date-time' }) @IsOptional() @IsDateString() publishAt?: string;

  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  slug!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  intro!: string;
  @ApiProperty({ type: () => TopicItemDto, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsDefined()
  @ValidateNested({ each: true })
  @Type(() => TopicItemDto)
  items!: TopicItemDto[];
}

export class KnowledgeTopicPatchDto extends PartialType(KnowledgeTopicInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class KnowledgeTopicDto extends PlanRecordDto {
  @ApiProperty({ enum: ['COLLECTION', 'PRESEASON'] }) kind!: string;
  @ApiPropertyOptional() eventId?: string;
  @ApiPropertyOptional({ format: 'date-time' }) publishAt?: string;

  @ApiProperty({ type: 'string', maxLength: 200 })
  slug!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  intro!: string;
  @ApiProperty({ type: () => TopicItemDto, isArray: true })
  items!: TopicItemDto[];
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED', 'OFFLINE'] })
  status!: 'DRAFT' | 'PUBLISHED' | 'OFFLINE';
}

export class KnowledgeReviewAssignDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiProperty() @IsString() @MaxLength(64) reviewerUserId!: string;
}
export class KnowledgeDraftInputDto {
  @ApiProperty() @IsString() @MaxLength(200) slug!: string;
  @ApiProperty({ type: String, isArray: true })
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  sourcePostIds!: string[];
}

export class KnowledgeReviewerDto {
  @ApiProperty() id!: string;
  @ApiProperty() displayName!: string;
}
