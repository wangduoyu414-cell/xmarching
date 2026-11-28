import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsBoolean,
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
import { IdentitySnapshotDto } from './identity.dto';
import { PlanRecordDto, PlanAnchorDto } from './shared.dto';

export class SpaceInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  code!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  name!: string;
  @ApiProperty({
    enum: [
      'SQUARE_SECTION',
      'SCHOOL',
      'TEAM',
      'SECTION',
      'PROJECT',
      'CAMP',
      'TEACHER_CIRCLE',
      'ORG_INTERNAL',
    ],
  })
  @IsIn([
    'SQUARE_SECTION',
    'SCHOOL',
    'TEAM',
    'SECTION',
    'PROJECT',
    'CAMP',
    'TEACHER_CIRCLE',
    'ORG_INTERNAL',
  ])
  kind!:
    | 'SQUARE_SECTION'
    | 'SCHOOL'
    | 'TEAM'
    | 'SECTION'
    | 'PROJECT'
    | 'CAMP'
    | 'TEACHER_CIRCLE'
    | 'ORG_INTERNAL';
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  scopeType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  scopeId!: string;
  @ApiProperty({ enum: ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL'] })
  @IsIn(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL'])
  tier!: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL';
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  sort!: number;
}

export class SpacePatchDto extends PartialType(SpaceInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class SpaceDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  code!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  name!: string;
  @ApiProperty({
    enum: [
      'SQUARE_SECTION',
      'SCHOOL',
      'TEAM',
      'SECTION',
      'PROJECT',
      'CAMP',
      'TEACHER_CIRCLE',
      'ORG_INTERNAL',
    ],
  })
  kind!:
    | 'SQUARE_SECTION'
    | 'SCHOOL'
    | 'TEAM'
    | 'SECTION'
    | 'PROJECT'
    | 'CAMP'
    | 'TEACHER_CIRCLE'
    | 'ORG_INTERNAL';
  @ApiProperty({ type: 'string', maxLength: 200 })
  scopeType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  scopeId!: string;
  @ApiProperty({ enum: ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL'] })
  tier!: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL';
  @ApiProperty({ type: 'integer', minimum: 0 })
  sort!: number;
  @ApiProperty({ enum: ['ACTIVE', 'ARCHIVED', 'MERGED'] })
  status!: 'ACTIVE' | 'ARCHIVED' | 'MERGED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  imGroupId?: string;
}

export class PostStructureDto {
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  sectionCode?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  level?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  scene?: string;
  @ApiPropertyOptional({ type: () => PlanAnchorDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PlanAnchorDto)
  anchor?: PlanAnchorDto;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  skillTags?: string[];
}

export class CommunityPostInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  spaceId!: string;
  @ApiProperty({ enum: ['QUESTION', 'ANSWER', 'ARTICLE', 'UPDATE', 'NOTICE', 'CLINIC'] })
  @IsIn(['QUESTION', 'ANSWER', 'ARTICLE', 'UPDATE', 'NOTICE', 'CLINIC'])
  type!: 'QUESTION' | 'ANSWER' | 'ARTICLE' | 'UPDATE' | 'NOTICE' | 'CLINIC';
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  body!: string;
  @ApiPropertyOptional({ type: () => PostStructureDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PostStructureDto)
  structured?: PostStructureDto;
  @ApiProperty({ enum: ['PUBLIC', 'TEAM', 'PRIVATE'] })
  @IsIn(['PUBLIC', 'TEAM', 'PRIVATE'])
  visibility!: 'PUBLIC' | 'TEAM' | 'PRIVATE';
  @ApiPropertyOptional({ type: 'boolean' })
  @IsOptional()
  @IsBoolean()
  isBrandContent?: boolean;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sponsorOrgId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  locale?: string;
}

export class CommunityPostPatchDto extends PartialType(CommunityPostInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class CommunityPostDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  spaceId!: string;
  @ApiProperty({ enum: ['QUESTION', 'ANSWER', 'ARTICLE', 'UPDATE', 'NOTICE', 'CLINIC'] })
  type!: 'QUESTION' | 'ANSWER' | 'ARTICLE' | 'UPDATE' | 'NOTICE' | 'CLINIC';
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  title?: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  body!: string;
  @ApiPropertyOptional({ type: () => PostStructureDto })
  structured?: PostStructureDto;
  @ApiProperty({ enum: ['PUBLIC', 'TEAM', 'PRIVATE'] })
  visibility!: 'PUBLIC' | 'TEAM' | 'PRIVATE';
  @ApiPropertyOptional({ type: 'boolean' })
  isBrandContent?: boolean;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  sponsorOrgId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  locale?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  parentId?: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  authorUserId!: string;
  @ApiProperty({ type: () => IdentitySnapshotDto })
  personaSnapshot!: IdentitySnapshotDto;
  @ApiProperty({ enum: ['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'HIDDEN', 'REMOVED'] })
  status!: 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED' | 'HIDDEN' | 'REMOVED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  acceptedAnswerId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  expertCheckedBy?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  expertCheckedAt?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  usefulCount!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  answerCount!: number;
}

export class CommunityAnswerInputDto {
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  body!: string;
  @ApiPropertyOptional({ type: () => PostStructureDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PostStructureDto)
  structured?: PostStructureDto;
}

export class CommunityCommentInputDto {
  @ApiProperty({
    enum: ['POST', 'SHOW', 'WORK', 'HOMEWORK_SUBMISSION', 'QUOTE', 'APPLICATION', 'CARD'],
  })
  @IsIn(['POST', 'SHOW', 'WORK', 'HOMEWORK_SUBMISSION', 'QUOTE', 'APPLICATION', 'CARD'])
  targetType!: 'POST' | 'SHOW' | 'WORK' | 'HOMEWORK_SUBMISSION' | 'QUOTE' | 'APPLICATION' | 'CARD';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  targetId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  parentId?: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  body!: string;
  @ApiPropertyOptional({ type: () => PlanAnchorDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PlanAnchorDto)
  anchor?: PlanAnchorDto;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  skillTags?: string[];
  @ApiProperty({ enum: ['PUBLIC', 'TEAM', 'PARTIES', 'EXPERTS'] })
  @IsIn(['PUBLIC', 'TEAM', 'PARTIES', 'EXPERTS'])
  visibility!: 'PUBLIC' | 'TEAM' | 'PARTIES' | 'EXPERTS';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  clinicSessionId?: string;
}

export class CommunityCommentPatchDto extends PartialType(CommunityCommentInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class CommunityCommentDto extends PlanRecordDto {
  @ApiProperty({
    enum: ['POST', 'SHOW', 'WORK', 'HOMEWORK_SUBMISSION', 'QUOTE', 'APPLICATION', 'CARD'],
  })
  targetType!: 'POST' | 'SHOW' | 'WORK' | 'HOMEWORK_SUBMISSION' | 'QUOTE' | 'APPLICATION' | 'CARD';
  @ApiProperty({ type: 'string', maxLength: 64 })
  targetId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  parentId?: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  body!: string;
  @ApiPropertyOptional({ type: () => PlanAnchorDto })
  anchor?: PlanAnchorDto;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, isArray: true })
  skillTags?: string[];
  @ApiProperty({ enum: ['PUBLIC', 'TEAM', 'PARTIES', 'EXPERTS'] })
  visibility!: 'PUBLIC' | 'TEAM' | 'PARTIES' | 'EXPERTS';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  clinicSessionId?: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  authorUserId!: string;
  @ApiProperty({ type: () => IdentitySnapshotDto })
  personaSnapshot!: IdentitySnapshotDto;
  @ApiProperty({ enum: ['PENDING_REVIEW', 'PUBLISHED', 'HIDDEN', 'REMOVED'] })
  status!: 'PENDING_REVIEW' | 'PUBLISHED' | 'HIDDEN' | 'REMOVED';
}

export class ReactionInputDto {
  @ApiProperty({ enum: ['POST', 'COMMENT', 'SHOW', 'WORK', 'CARD'] })
  @IsIn(['POST', 'COMMENT', 'SHOW', 'WORK', 'CARD'])
  targetType!: 'POST' | 'COMMENT' | 'SHOW' | 'WORK' | 'CARD';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  targetId!: string;
  @ApiProperty({ enum: ['USEFUL', 'LIKE', 'EXPERT_ENDORSE'] })
  @IsIn(['USEFUL', 'LIKE', 'EXPERT_ENDORSE'])
  kind!: 'USEFUL' | 'LIKE' | 'EXPERT_ENDORSE';
}

export class ReactionDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  targetType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  targetId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  kind!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  count!: number;
  @ApiProperty({ type: 'boolean' })
  active!: boolean;
}

export class CommunityFeedDto {
  @ApiProperty({ type: () => CommunityPostDto, isArray: true })
  items!: CommunityPostDto[];
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  nextCursor?: string;
  @ApiProperty({ type: 'boolean' })
  hasMore!: boolean;
}

export class CommunityTermInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  term!: string;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  synonyms!: string[];
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  broader!: string[];
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  narrower!: string[];
  @ApiProperty({ enum: ['SECTION', 'GEAR', 'TECHNIQUE', 'OTHER'] })
  @IsIn(['SECTION', 'GEAR', 'TECHNIQUE', 'OTHER'])
  domain!: 'SECTION' | 'GEAR' | 'TECHNIQUE' | 'OTHER';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  glossaryTermId?: string;
}

export class CommunityTermPatchDto extends PartialType(CommunityTermInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class CommunityTermDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  term!: string;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  synonyms!: string[];
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  broader!: string[];
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  narrower!: string[];
  @ApiProperty({ enum: ['SECTION', 'GEAR', 'TECHNIQUE', 'OTHER'] })
  domain!: 'SECTION' | 'GEAR' | 'TECHNIQUE' | 'OTHER';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  glossaryTermId?: string;
}

export class ClinicSessionInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  date!: string;
  @ApiProperty({ enum: ['ASYNC', 'LIVE'] })
  @IsIn(['ASYNC', 'LIVE'])
  mode!: 'ASYNC' | 'LIVE';
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  expertPersonIds!: string[];
  @ApiProperty({ enum: ['EXPERTS_TEACHERS', 'PUBLIC'] })
  @IsIn(['EXPERTS_TEACHERS', 'PUBLIC'])
  audience!: 'EXPERTS_TEACHERS' | 'PUBLIC';
}

export class ClinicSessionPatchDto extends PartialType(ClinicSessionInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class ClinicSessionDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  date!: string;
  @ApiProperty({ enum: ['ASYNC', 'LIVE'] })
  mode!: 'ASYNC' | 'LIVE';
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  expertPersonIds!: string[];
  @ApiProperty({ enum: ['EXPERTS_TEACHERS', 'PUBLIC'] })
  audience!: 'EXPERTS_TEACHERS' | 'PUBLIC';
  @ApiProperty({ enum: ['DRAFT', 'OPEN', 'CLOSED', 'PUBLISHED'] })
  status!: 'DRAFT' | 'OPEN' | 'CLOSED' | 'PUBLISHED';
}

export class ClinicSubmissionInputDto {
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  showId?: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  workId!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  questions!: string;
  @ApiProperty({ enum: ['EXPERTS', 'PUBLIC', 'TEAM'] })
  @IsIn(['EXPERTS', 'PUBLIC', 'TEAM'])
  visibility!: 'EXPERTS' | 'PUBLIC' | 'TEAM';
}

export class ClinicSubmissionDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  sessionId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  workId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  showId?: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  submittedBy!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  questions!: string;
  @ApiProperty({ enum: ['SUBMITTED', 'ACCEPTED', 'REVIEWED', 'PUBLISHED', 'DECLINED'] })
  status!: 'SUBMITTED' | 'ACCEPTED' | 'REVIEWED' | 'PUBLISHED' | 'DECLINED';
  @ApiProperty({ type: 'string', maxLength: 200 })
  visibility!: string;
}

export class ContributionDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  kind!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  points!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  refType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  refId!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  createdAt!: string;
}

export class LearningCreditDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'number', minimum: 0 })
  hours!: number;
  @ApiProperty({ enum: ['COURSE', 'LIVE', 'CLINIC_GUEST', 'MODERATION', 'ANSWER'] })
  source!: 'COURSE' | 'LIVE' | 'CLINIC_GUEST' | 'MODERATION' | 'ANSWER';
  @ApiProperty({ type: 'string', maxLength: 64 })
  refId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  year!: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  approvedBy?: string;
}
